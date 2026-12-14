// SPDX-License-Identifier: Apache-2.0
/**
 * Moves 3D, tier K: carried planes (PLAN-3D-JOINTS-2026-12-14.md round 13; REVIEW-3D-JOINTS-ADVERSARIAL §C, §F.1–2).
 *
 * A planar chain, solved and certified unchanged by certifyChain, lives in a plane carried by a moving frame. The
 * frame is a fixed order of declared drivers, outermost first:
 *   slew      a turn by q° about the vertical line through `at` (counter-clockwise seen from above)
 *   tilt      a turn by q° about the horizontal line through `at` along `axis` (right-handed), a luff or a tilt
 *   traverse  a shift by q along `axis` (rails, a trolley), length units
 * and the plane sits in the innermost frame: the plane's point (X, Y) at W along its normal is
 *   origin + X·x + Y·y + W·(x × y).
 * So a world point is p = D1(D2(…Dn(that point))) = A(t)·v + b(t), A a product of rotations. The move is one
 * scripted path: the planar chain runs on `drivers` (t from run.from to run.to, within [0, 1]), and each carrier
 * driver moves with it, q(t) = from + t·(to − from).
 *
 * Each planar sub-loop stays square (2 rows per joint, one per driver: 9 × 9 for a luffing jib with its cylinder)
 * inside the frame, so it reuses the planar Krawczyk and the planar checker unchanged. What the frame adds is one
 * interval rotation per point and the clearance test, in the centred form of the projected scalar
 * (REVIEW §C: box-then-project loses O(h) at long reach):
 *   n·p(t) ∈ n·p(t_m) + [d(n·p)/dt over the cell]·(T − t_m),  ∩ the natural form,
 * with n·p(t_m) from a Krawczyk contraction of the segment's enclosure at the point t_m, and du/dt over the cell
 * enclosed from J_u·u′ = −J_t (u′ = −J_u⁻¹J_t, a Krawczyk-style fixed point with a stored float Y). The
 * carrier's own derivative is in closed form (forward mode in t). Its excess is O(h²) where box-then-project's is
 * O(h): on the 30 m jib below, 1 mm of excess on an oblique axis needs a few hundred cells centred and tens of
 * thousands naive (carriedExcess measures both).
 *
 * The planar R and P rows are restated here for u′ and the contraction (chain.ts keeps its own private); a chain
 * with other joint kinds, couplings or legs is refused (not proven, carried-unsupported).
 *
 * Contact in 3D. A body piece is the convex hull of its plan points (the link's frame; with `hang`, the plane's
 * axes from a point of the link, held plumb: a hook load, no swing, assumption load-hangs-plumb) times a band
 * along the plane's normal; an obstacle piece is a vertical prism in the world (plan points × a z band). Per cell
 * and pair:
 *   Clear    a world axis n with every body vertex's n·p (centred form) strictly below every obstacle vertex's.
 *   Blocked  a world point q strictly inside the obstacle and, at every t in the cell, strictly inside the body
 *            piece (q carried back through the frame and the link's pose by intervals).
 *   Neither down to the resolution: Not proven (contact-possible); the clear prefix is what is verified.
 *
 * The witness (`mutiny.spatial/2`, kind "carried"; the envelope and its digest rule are spatial-schema.ts) keeps the
 * travel (chain, run, carrier, planar segments, the carrier frame and du/dt per segment, a reference pose, an
 * optional stored Y per segment) and its travelDigest apart from the obstacle claims and their obstacleDigest, as
 * the lift tier does; storedDigest seals every number as written. Stored frames, rates and the contact's driver
 * values are written CARRIED_STORE_WIDEN wider, so the checker's own lie inside them with no slack.
 * carried-witness.ts re-checks it without this file. The template's declared geometry (the luff cylinder's start
 * angle, the beam and column corners) uses the portable trig of spatial-schema.ts: the same bytes on every engine.
 */
import { carriedSeals, sealCarried } from "./carried-witness";
import { SLACK as CHAIN_SLACK } from "./chain-witness";
import type { SpatialEnvelope } from "./spatial-schema";
import { portableAtan2Deg, portableSinCosDeg } from "./spatial-schema";
import { certifyChain, type ChainHalt, type ChainRun, type ChainSegment, type P2, type PlanarChain, type Pose } from "./chain";
import { DEG_TO_RAD, ZERO, add, cosI, mid, mul, neg, pt, recip, sinI, sqr, sqrtI, sub, type I } from "./interval";

export const CARRIED_SCHEMA = "mutiny.spatial/2";
/** Stored enclosures are written 2^-40 wider, relative, outward: the checker's own, in its own arithmetic, must lie
 * inside them exactly (carried-witness.ts), with no slack. */
export const CARRIED_STORE_WIDEN = 2 ** -40;
/** The planar u is read grown by chain-witness.ts's SLACK, as the checker reads it (the hull of the chain checker's
 * own enclosure and the stored one), so solver and checker enclose du/dt and the cell's pose over the same box. */
const grownU = (u: readonly I[]): I[] => u.map((y) => [y[0] - CHAIN_SLACK * Math.max(1, Math.abs(y[0])), y[1] + CHAIN_SLACK * Math.max(1, Math.abs(y[1]))] as I);
const outward = (x: I): I => [x[0] - CARRIED_STORE_WIDEN * Math.max(1, Math.abs(x[0])), x[1] + CARRIED_STORE_WIDEN * Math.max(1, Math.abs(x[1]))];
export const CARRIED_ARITHMETIC = "Rump outward rounding for + − × ÷; Math.cos/sin widened by ulps, not ECMA-262 bounded; n·p by the centred form in t about the cell's middle ∩ the natural form";
export const CARRIED_FORM_CENTRED = "centred form of n·p in t (n·p at the cell's middle from a Krawczyk contraction, d(n·p)/dt over the cell from u′ = −J_u⁻¹J_t and the carrier in closed form) ∩ natural form";
export const CARRIED_FORM_NAIVE = "naive: the world point boxed over the cell, then projected (box-then-project)";

export type V3 = readonly [number, number, number];
export interface CarriedAssumption { readonly id: string; readonly statement: string }
export const CARRIED_CONVEX: CarriedAssumption = {
  id: "convex-pieces",
  statement: "Every body piece is the convex hull of its plan points times its band along the plane's normal, every obstacle piece the convex hull of its plan points times its z band; a non-convex part must be sent as convex pieces. Not checked.",
};
export const CARRIER_RIGID: CarriedAssumption = {
  id: "carrier-rigid",
  statement: "The carrier's slew, tilt and traverse follow their declared straight script in t exactly, with no deflection, play or sway in the slew ring, the pins or the rails.",
};
export const LOAD_PLUMB: CarriedAssumption = {
  id: "load-hangs-plumb",
  statement: "A hung piece (a hook load) hangs plumb below its point on the link at a fixed rope length: no swing, no twist.",
};

export type CarrierDriver =
  | { readonly id: string; readonly kind: "slew"; readonly at: P2; readonly from: number; readonly to: number }
  | { readonly id: string; readonly kind: "tilt"; readonly axis: V3; readonly at: V3; readonly from: number; readonly to: number }
  | { readonly id: string; readonly kind: "traverse"; readonly axis: V3; readonly from: number; readonly to: number };
export interface CarrierPlane { readonly origin: V3; readonly x: V3; readonly y: V3 }
export interface Carrier { readonly drivers: readonly CarrierDriver[]; readonly plane: CarrierPlane }
/** A convex prism: plan points and a band (along the plane's normal for a body, along z for an obstacle). */
export interface CarriedPiece { readonly foot: readonly P2[]; readonly band: readonly [number, number] }
/** A body on a moving link. With `hang`, its plan points are offsets in the plane's own axes from that point on the link (held plumb). */
export interface CarriedBody { readonly link: string; readonly hang?: P2; readonly pieces: readonly CarriedPiece[] }
/** A world obstacle: each piece's plan points in world x, y and a z band. */
export interface CarriedObstacle { readonly id: string; readonly pieces: readonly CarriedPiece[] }

export interface CarriedMove {
  /** Driven on `drivers`: the run's from/to are t, within [0, 1]. Only R and P joints, no couplings or legs. */
  readonly chain: PlanarChain;
  readonly run: ChainRun;
  readonly carrier: Carrier;
  readonly bodies: readonly CarriedBody[];
  readonly obstacles: readonly CarriedObstacle[];
  /** Smallest cell in t before a pair with neither separator nor overlap is Not proven. Default span/65536. */
  readonly resolution?: number;
  /** The solver's own clearance form (the checker always uses the centred form ∩ the natural one). Default "centred". */
  readonly form?: "centred" | "naive";
}

export interface CarriedFrame { readonly A: readonly I[]; readonly b: readonly I[] }
export interface CarriedRefPose { readonly x: number; readonly y: number; readonly deg: number }
export interface CarriedTravel {
  readonly chain: PlanarChain;
  readonly driver: { readonly joint: string; readonly unit: "t"; readonly from: number; readonly to: number };
  readonly carrier: Carrier;
  readonly state: "certified" | "halted";
  readonly certifiedTo: number;
  readonly halt?: { readonly reason: ChainHalt | "carried-unsupported"; readonly detail: string };
  readonly segments: readonly ChainSegment[];
  /** Per segment: the carrier frame (A row-major, b) over the whole segment. */
  readonly frames: readonly CarriedFrame[];
  /** Per segment: du/dt over the whole segment (u = x, y, φ rad per moving link). */
  readonly rates: readonly (readonly I[])[];
  /** At driver.from: each moving link's float pose and the carrier frame's floats. */
  readonly reference?: { readonly at: number; readonly poses: Readonly<Record<string, CarriedRefPose>>; readonly frame: { readonly A: readonly number[]; readonly b: readonly number[] } };
  /** Per segment, the float Y used for du/dt (a checker may reuse any Y: the fixed-point test fails for a bad one, Pro §3). */
  readonly precond?: readonly (readonly (readonly number[])[] | null)[];
}
export interface CarriedSeparator { readonly axis: V3 }
export interface CarriedCell {
  readonly from: number;
  readonly to: number;
  readonly seg: number;
  /** One per pair, in pair order (bodies × pieces × obstacles × pieces). */
  readonly sep: readonly CarriedSeparator[];
  /** du/dt over the cell, as the proof enclosed it (the checker re-derives it and requires it held). */
  readonly rate: readonly I[];
}
export interface CarriedContact {
  readonly from: number;
  readonly to: number;
  readonly seg: number;
  /** The body (its index in bodies), its link and piece; the obstacle and its piece. */
  readonly body: number;
  readonly link: string;
  readonly piece: number;
  readonly obstacle: string;
  readonly opiece: number;
  /** A world point strictly inside both at every t in the cell. */
  readonly point: V3;
  /** Where: each driver's value over the cell (carrier drivers by id, the planar drivers by joint). */
  readonly at: Readonly<Record<string, I>>;
  /** The point in the piece's own plan coordinates at the cell's middle (for a jib: how far along it). */
  readonly local: P2;
}
export type CarriedVerdict = "clear" | "blocked" | "not_proven";
export interface CarriedClaims {
  readonly bodies: readonly CarriedBody[];
  readonly obstacles: readonly CarriedObstacle[];
  readonly cells: readonly CarriedCell[];
  readonly clearTo: number;
  readonly contact: CarriedContact | null;
  readonly verdict: CarriedVerdict;
  readonly stop: { readonly reason: string; readonly detail: string } | null;
  readonly form: string;
}
export interface CarriedWitness extends SpatialEnvelope<"carried", CarriedTravel, CarriedClaims> {
  readonly assumes: readonly CarriedAssumption[];
  readonly arithmetic: string;
}
export interface CarriedAnswer {
  readonly verdict: CarriedVerdict;
  readonly requested: { readonly from: number; readonly to: number };
  readonly verified: { readonly travel: readonly [number, number]; readonly clear: readonly [number, number] };
  readonly stop: { readonly reason: string; readonly detail: string } | null;
  readonly contact: CarriedContact | null;
  readonly witness: CarriedWitness;
  readonly ms: { readonly travel: number; readonly obstacles: number };
}

/** The declared digests (spatial-schema.ts); carried-witness.ts holds the stored-path table. */
export const carriedTravelDigestOf = (t: CarriedTravel) => carriedSeals({ travel: t, obstacles: null }).travelDigest;
export const carriedObstacleDigestOf = (o: CarriedClaims) => carriedSeals({ travel: null, obstacles: o }).obstacleDigest;
export const carriedDigestOf = (w: Omit<CarriedWitness, "digest" | "storedDigest">) => carriedSeals(w).digest;
export { sealCarried };

const meet = (a: I, b: I): I => [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
const ok = (x: I) => x[0] <= x[1];
const hullI = (a: I, b: I): I => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];

// --- the planar R and P rows, restated for u′ and the contraction ------------------------------------------------
interface Loop {
  readonly n: number;
  readonly moving: readonly string[];
  readonly index: ReadonlyMap<string, number>;
  readonly scale: readonly number[];
  /** F(u; t), J_u and ∂F/∂t. */
  eval(u: readonly I[], t: I): { F: I[]; J: I[][]; Ft: I[] };
}
export function carriedLoop(chain: PlanarChain): Loop | string {
  const ds = chain.drivers;
  if (!ds || !ds.length) return "the carried tier drives its planar chain along t: give chain.drivers";
  if (chain.couplings?.length || chain.legs?.length) return "couplings and legs are not carried yet";
  if (chain.joints.some((j) => j.kind !== "R" && j.kind !== "P")) return "only R and P joints are carried yet";
  const moving = chain.links.map((l) => l.id).filter((id) => id !== chain.ground);
  const index = new Map(moving.map((id, k) => [id, k]));
  const n = 3 * moving.length;
  const known = (id: string) => id === chain.ground || index.has(id);
  if (chain.joints.some((j) => !known(j.a) || !known(j.b) || j.a === j.b)) return "a joint names an unknown or repeated link";
  if (2 * chain.joints.length + ds.length !== n || ds.some((d) => !chain.joints.some((j) => j.id === d.joint))) return "not square";
  let L = 1;
  for (const j of chain.joints) for (const p of j.kind === "R" ? [j.at.a, j.at.b] : j.kind === "P" ? [j.line.at, j.point] : []) L = Math.max(L, Math.abs(p[0]), Math.abs(p[1]));
  const scale = Array.from({ length: n }, (_, i) => (i % 3 === 2 ? 1 : L));
  const evalF = (u: readonly I[], t: I) => {
    const F: I[] = [], J: I[][] = [], Ft: I[] = [];
    const cs = moving.map((_, k) => [cosI(u[3 * k + 2]!), sinI(u[3 * k + 2]!)] as const);
    const row = () => { const r = Array<I>(n).fill(ZERO); J.push(r); Ft.push(ZERO); return r; };
    /** A point on a link: its world value and ∂/∂φ (∂/∂x = (1, 0), ∂/∂y = (0, 1)). */
    const world = (id: string, p: P2): { X: I; Y: I; dX: I; dY: I; k: number } => {
      const k = index.get(id);
      if (k === undefined) return { X: pt(p[0]), Y: pt(p[1]), dX: ZERO, dY: ZERO, k: -1 };
      const [c, s] = cs[k]!;
      const a = mul(c, pt(p[0])), b = mul(s, pt(p[1])), e = mul(s, pt(p[0])), f = mul(c, pt(p[1]));
      return { X: add(u[3 * k]!, sub(a, b)), Y: add(u[3 * k + 1]!, add(e, f)), dX: neg(add(e, f)), dY: sub(a, b), k };
    };
    const phi = (id: string) => { const k = index.get(id); return k === undefined ? ZERO : u[3 * k + 2]!; };
    const put = (r: I[], k: number, slot: number, v: I) => { if (k >= 0) r[3 * k + slot] = add(r[3 * k + slot]!, v); };
    for (const j of chain.joints) {
      const dv = ds.find((d) => d.joint === j.id);
      const target = dv ? add(pt(dv.from), mul(t, sub(pt(dv.to), pt(dv.from)))) : null;
      const ka = index.get(j.a) ?? -1, kb = index.get(j.b) ?? -1;
      const rel = sub(phi(j.b), phi(j.a));
      if (j.kind === "R") {
        const A = world(j.a, j.at.a), B = world(j.b, j.at.b);
        let r = row(); F.push(sub(A.X, B.X)); put(r, ka, 0, pt(1)); put(r, ka, 2, A.dX); put(r, kb, 0, pt(-1)); put(r, kb, 2, neg(B.dX));
        r = row(); F.push(sub(A.Y, B.Y)); put(r, ka, 1, pt(1)); put(r, ka, 2, A.dY); put(r, kb, 1, pt(-1)); put(r, kb, 2, neg(B.dY));
        if (target) {
          r = row(); F.push(sub(rel, mul(target, DEG_TO_RAD))); put(r, kb, 2, pt(1)); put(r, ka, 2, pt(-1));
          Ft[Ft.length - 1] = neg(mul(sub(pt(dv!.to), pt(dv!.from)), DEG_TO_RAD));
        }
      } else if (j.kind === "P") {
        const len = sqrtI(add(sqr(pt(j.line.dir[0])), sqr(pt(j.line.dir[1])))), inv = recip(len);
        const d0 = mul(pt(j.line.dir[0]), inv), d1 = mul(pt(j.line.dir[1]), inv);
        const [ca, sa] = ka >= 0 ? cs[ka]! : [pt(1), pt(0)] as const;
        const dx = sub(mul(ca, d0), mul(sa, d1)), dy = add(mul(sa, d0), mul(ca, d1));
        const Q = world(j.a, j.line.at), Pp = world(j.b, j.point);
        const vx = sub(Pp.X, Q.X), vy = sub(Pp.Y, Q.Y);
        // cross = dx·vy − dy·vx; ∂d/∂φa = (−dy, dx).
        let r = row(); F.push(sub(mul(dx, vy), mul(dy, vx)));
        put(r, ka, 0, dy); put(r, ka, 1, neg(dx));
        put(r, ka, 2, sub(sub(mul(dy, Q.dX), mul(dx, Q.dY)), add(mul(dx, vx), mul(dy, vy))));
        put(r, kb, 0, neg(dy)); put(r, kb, 1, dx); put(r, kb, 2, sub(mul(dx, Pp.dY), mul(dy, Pp.dX)));
        r = row(); F.push(sub(rel, mul(pt(j.angleDeg ?? 0), DEG_TO_RAD))); put(r, kb, 2, pt(1)); put(r, ka, 2, pt(-1));
        if (target) {
          r = row(); F.push(sub(add(mul(dx, vx), mul(dy, vy)), target));
          put(r, ka, 0, neg(dx)); put(r, ka, 1, neg(dy));
          put(r, ka, 2, sub(sub(mul(dx, vy), mul(dy, vx)), add(mul(dx, Q.dX), mul(dy, Q.dY))));
          put(r, kb, 0, dx); put(r, kb, 1, dy); put(r, kb, 2, add(mul(dx, Pp.dX), mul(dy, Pp.dY)));
          Ft[Ft.length - 1] = neg(sub(pt(dv!.to), pt(dv!.from)));
        }
      }
    }
    return { F, J, Ft };
  };
  return { n, moving, index, scale, eval: evalF };
}

/** A float inverse by Gauss–Jordan with partial pivoting, or null. */
function inverse(M: readonly (readonly number[])[]): number[][] | null {
  const n = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r;
    if (!(Math.abs(A[p]![c]!) > 1e-300)) return null;
    [A[c], A[p]] = [A[p]!, A[c]!];
    const piv = A[c]![c]!;
    for (let k = 0; k < 2 * n; k++) A[c]![k]! /= piv;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = A[r]![c]!;
      if (f !== 0) for (let k = 0; k < 2 * n; k++) A[r]![k]! -= f * A[c]![k]!;
    }
  }
  return A.map((r) => r.slice(n));
}

/** The root at the point t, contracted from a box that holds it (Krawczyk: every root in B lies in K(B)). */
function contract(loop: Loop, K: readonly I[], t: number, passes = 4): I[] | null {
  let B = [...K];
  const n = loop.n;
  for (let it = 0; it < passes; it++) {
    const m = B.map(mid);
    const Fm = loop.eval(m.map(pt), pt(t)).F, JB = loop.eval(B, pt(t)).J;
    const Y = inverse(JB.map((r) => r.map(mid)));
    if (!Y) return B;
    const N: I[] = [];
    for (let i = 0; i < n; i++) {
      let acc: I = pt(m[i]!);
      for (let j = 0; j < n; j++) if (Y[i]![j] !== 0) acc = sub(acc, mul(pt(Y[i]![j]!), Fm[j]!));
      for (let j = 0; j < n; j++) {
        let e: I = pt(i === j ? 1 : 0);
        for (let l = 0; l < n; l++) if (Y[i]![l] !== 0 && (JB[l]![j]![0] !== 0 || JB[l]![j]![1] !== 0)) e = sub(e, mul(pt(Y[i]![l]!), JB[l]![j]!));
        acc = add(acc, mul(e, sub(B[j]!, pt(m[j]!))));
      }
      const x = meet(B[i]!, acc);
      if (!ok(x)) return null;
      N.push(x);
    }
    B = N;
  }
  return B;
}

/** du/dt over a box U of u and an interval T of t: J·u′ = −F_t, as the fixed point u′ = −Y·F_t + (I − Y·J)·u′. */
function rateOver(loop: Loop, U: readonly I[], T: I, Yin?: readonly (readonly number[])[] | null): { V: I[]; Y: number[][] } | null {
  const { J, Ft } = loop.eval(U, T), n = loop.n;
  const Y = Yin ? Yin.map((r) => [...r]) : inverse(J.map((r) => r.map(mid)));
  if (!Y) return null;
  const z: I[] = [], E: I[][] = [];
  for (let i = 0; i < n; i++) {
    let acc: I = ZERO;
    for (let j = 0; j < n; j++) if (Y[i]![j] !== 0 && (Ft[j]![0] !== 0 || Ft[j]![1] !== 0)) acc = sub(acc, mul(pt(Y[i]![j]!), Ft[j]!));
    z.push(acc);
    E.push(Array.from({ length: n }, (_, j) => {
      let e: I = pt(i === j ? 1 : 0);
      for (let l = 0; l < n; l++) if (Y[i]![l] !== 0 && (J[l]![j]![0] !== 0 || J[l]![j]![1] !== 0)) e = sub(e, mul(pt(Y[i]![l]!), J[l]![j]!));
      return e;
    }));
  }
  const w = loop.scale, mag = (x: I) => Math.max(Math.abs(x[0]), Math.abs(x[1]));
  const rho = Math.max(...E.map((row, i) => row.reduce((s, x, j) => s + (mag(x) * w[j]!) / w[i]!, 0))) * (1 + 1e-12) + 1e-300;
  if (!(rho < 1)) return null;
  const R = (Math.max(...z.map((x, i) => mag(x) / w[i]!)) / (1 - rho)) * (1 + 1e-9) + 1e-300;
  let V: I[] = w.map((wi) => [-R * wi, R * wi] as I);
  for (let pass = 0; pass < 6; pass++) {
    V = V.map((v, i) => {
      let acc = z[i]!;
      for (let j = 0; j < n; j++) acc = add(acc, mul(E[i]![j]!, V[j]!));
      return meet(v, acc);
    });
    if (!V.every(ok)) return null;
  }
  return { V, Y };
}

// --- the carrier frame, in forward mode in t ----------------------------------------------------------------------
/** A value over an interval of t and its t-derivative over it. */
interface TD { readonly v: I; readonly d: I }
const tc = (v: I): TD => ({ v, d: ZERO });
const tAdd = (a: TD, b: TD): TD => ({ v: add(a.v, b.v), d: add(a.d, b.d) });
const tSub = (a: TD, b: TD): TD => ({ v: sub(a.v, b.v), d: sub(a.d, b.d) });
const tMul = (a: TD, b: TD): TD => ({ v: mul(a.v, b.v), d: add(mul(a.v, b.d), mul(a.d, b.v)) });
const tK = (k: I, a: TD): TD => ({ v: mul(k, a.v), d: mul(k, a.d) });
interface FrameTD { readonly A: readonly TD[]; readonly b: readonly TD[] }
const unitI = (a: V3): [I, I, I] => {
  const inv = recip(sqrtI(add(add(sqr(pt(a[0])), sqr(pt(a[1]))), sqr(pt(a[2])))));
  return [mul(pt(a[0]), inv), mul(pt(a[1]), inv), mul(pt(a[2]), inv)];
};
/** Each driver's value over T and its rate (degrees or length per unit t). */
export function carrierValue(d: CarrierDriver, T: I): TD {
  const span = sub(pt(d.to), pt(d.from));
  return { v: add(pt(d.from), mul(T, span)), d: span };
}
function rotTD(axis: readonly [I, I, I] | "z", q: TD): TD[] {
  const al = tK(DEG_TO_RAD, q);
  const cv = cosI(al.v), sv = sinI(al.v);
  const c: TD = { v: cv, d: mul(neg(sv), al.d) }, s: TD = { v: sv, d: mul(cv, al.d) };
  if (axis === "z") { const z = tc(ZERO), o = tc(pt(1)); return [c, { v: neg(s.v), d: neg(s.d) }, z, s, c, z, z, z, o]; }
  const a = axis, omc: TD = { v: sub(pt(1), c.v), d: neg(c.d) };
  const R: TD[] = [];
  const eps = (i: number, j: number) => (i === j ? 0 : (j - i + 3) % 3 === 1 ? 1 : -1); // ε_ijk for k the third
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    if (i === j) { const aa = sqr(a[i]!); R.push(tAdd(tc(aa), tK(sub(pt(1), aa), c))); continue; }
    const k = 3 - i - j, e = eps(i, j);
    // R_ij = a_i a_j (1 − c) − ε_ijk a_k s
    R.push(tSub(tK(mul(a[i]!, a[j]!), omc), tK(mul(pt(e), a[k]!), s)));
  }
  return R;
}
const mm3 = (R: readonly TD[], A: readonly TD[]): TD[] => {
  const out: TD[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) out.push(tAdd(tAdd(tMul(R[3 * i]!, A[j]!), tMul(R[3 * i + 1]!, A[3 + j]!)), tMul(R[3 * i + 2]!, A[6 + j]!)));
  return out;
};
const mv3 = (R: readonly TD[], v: readonly TD[]): TD[] => [0, 1, 2].map((i) => tAdd(tAdd(tMul(R[3 * i]!, v[0]!), tMul(R[3 * i + 1]!, v[1]!)), tMul(R[3 * i + 2]!, v[2]!)));
/** The carrier frame over T (with T a point, its value at that t): world = A·v + b. */
export function carrierFrame(c: Carrier, T: I): FrameTD {
  const one = tc(pt(1)), zero = tc(ZERO);
  let A: TD[] = [one, zero, zero, zero, one, zero, zero, zero, one], b: TD[] = [zero, zero, zero];
  for (let k = c.drivers.length - 1; k >= 0; k--) {
    const d = c.drivers[k]!, q = carrierValue(d, T);
    if (d.kind === "traverse") {
      const a = unitI(d.axis);
      b = b.map((x, i) => tAdd(x, tK(a[i]!, q)));
      continue;
    }
    const R = rotTD(d.kind === "slew" ? "z" : unitI(d.axis), q);
    const at: TD[] = d.kind === "slew" ? [tc(pt(d.at[0])), tc(pt(d.at[1])), zero] : d.at.map((x) => tc(pt(x)));
    A = mm3(R, A);
    b = mv3(R, b.map((x, i) => tSub(x, at[i]!))).map((x, i) => tAdd(x, at[i]!));
  }
  return { A, b };
}
/** The plane's axes and normal, as intervals. */
function planeAxes(p: CarrierPlane): { o: I[]; x: I[]; y: I[]; nz: I[] } {
  const x = p.x.map(pt), y = p.y.map(pt);
  const nz = [sub(mul(x[1]!, y[2]!), mul(x[2]!, y[1]!)), sub(mul(x[2]!, y[0]!), mul(x[0]!, y[2]!)), sub(mul(x[0]!, y[1]!), mul(x[1]!, y[0]!))];
  return { o: p.origin.map(pt), x, y, nz };
}

// --- a cell: the planar pose and its rate, the frame ---------------------------------------------------------------
interface CellState {
  readonly T: I; readonly tm: number;
  /** u at t_m (contracted), u over the cell, du/dt over the cell. */
  readonly um: readonly I[]; readonly U: readonly I[]; readonly V: readonly I[];
  readonly F: FrameTD; readonly Fm: FrameTD;
}
interface SegInfo { readonly seg: ChainSegment; readonly V: readonly I[]; readonly Y: number[][] | null }
function cellState(loop: Loop, carrier: Carrier, si: SegInfo, a: number, b: number): CellState | null {
  const T: I = [Math.min(a, b), Math.max(a, b)], tm = T[0] / 2 + T[1] / 2;
  const K = grownU(si.seg.u);
  const um = contract(loop, K, tm);
  if (!um) return null;
  const dt = sub(T, pt(tm));
  const U = K.map((k, i) => { const x = meet(k, add(um[i]!, mul(si.V[i]!, dt))); return ok(x) ? x : k; });
  const r = rateOver(loop, U, T, si.Y);
  const V = r ? r.V.map((v, i) => { const x = meet(v, si.V[i]!); return ok(x) ? x : si.V[i]!; }) : si.V;
  return { T, tm, um, U, V, F: carrierFrame(carrier, T), Fm: carrierFrame(carrier, pt(tm)) };
}

/** A body point's plane coordinates (X, Y) over the cell with its t-derivative, and at t_m. */
function planeOf(loop: Loop, st: CellState, body: CarriedBody, l: P2): { X: TD; Y: TD; Xm: I; Ym: I } {
  const k = loop.index.get(body.link)!;
  const x: TD = { v: st.U[3 * k]!, d: st.V[3 * k]! }, y: TD = { v: st.U[3 * k + 1]!, d: st.V[3 * k + 1]! }, f: TD = { v: st.U[3 * k + 2]!, d: st.V[3 * k + 2]! };
  const cv = cosI(f.v), sv = sinI(f.v), c: TD = { v: cv, d: mul(neg(sv), f.d) }, s: TD = { v: sv, d: mul(cv, f.d) };
  const cm = cosI(st.um[3 * k + 2]!), sm = sinI(st.um[3 * k + 2]!);
  const p = body.hang ?? l, off = body.hang ? l : ([0, 0] as P2);
  const X = tAdd(tAdd(x, tSub(tK(pt(p[0]), c), tK(pt(p[1]), s))), tc(pt(off[0])));
  const Y = tAdd(tAdd(y, tAdd(tK(pt(p[0]), s), tK(pt(p[1]), c))), tc(pt(off[1])));
  const Xm = add(add(st.um[3 * k]!, sub(mul(pt(p[0]), cm), mul(pt(p[1]), sm))), pt(off[0]));
  const Ym = add(add(st.um[3 * k + 1]!, add(mul(pt(p[0]), sm), mul(pt(p[1]), cm))), pt(off[1]));
  return { X, Y, Xm, Ym };
}

/** n·p of body points over the cell: the centred form ∩ the natural form, or box-then-project. */
function projector(st: CellState, pa: ReturnType<typeof planeAxes>, n: V3, form: "centred" | "naive") {
  const N = n.map(pt);
  // m = Aᵀn, nb = n·b: over the cell (forward mode) and at t_m.
  const m = [0, 1, 2].map((i) => tAdd(tAdd(tK(N[0]!, st.F.A[i]!), tK(N[1]!, st.F.A[3 + i]!)), tK(N[2]!, st.F.A[6 + i]!)));
  const nb = tAdd(tAdd(tK(N[0]!, st.F.b[0]!), tK(N[1]!, st.F.b[1]!)), tK(N[2]!, st.F.b[2]!));
  const mm = [0, 1, 2].map((i) => add(add(mul(N[0]!, st.Fm.A[i]!.v), mul(N[1]!, st.Fm.A[3 + i]!.v)), mul(N[2]!, st.Fm.A[6 + i]!.v)));
  const nbm = add(add(mul(N[0]!, st.Fm.b[0]!.v), mul(N[1]!, st.Fm.b[1]!.v)), mul(N[2]!, st.Fm.b[2]!.v));
  const dotT = (u: readonly I[]) => tAdd(tAdd(tK(u[0]!, m[0]!), tK(u[1]!, m[1]!)), tK(u[2]!, m[2]!));
  const dotM = (u: readonly I[]) => add(add(mul(u[0]!, mm[0]!), mul(u[1]!, mm[1]!)), mul(u[2]!, mm[2]!));
  const G0 = tAdd(dotT(pa.o), nb), Gx = dotT(pa.x), Gy = dotT(pa.y), Gn = dotT(pa.nz);
  const G0m = add(dotM(pa.o), nbm), Gxm = dotM(pa.x), Gym = dotM(pa.y), Gnm = dotM(pa.nz);
  const dt = sub(st.T, pt(st.tm));
  return (X: TD, Y: TD, Xm: I, Ym: I, w: number): I => {
    if (form === "naive") {
      const v = [0, 1, 2].map((i) => add(add(add(pa.o[i]!, mul(X.v, pa.x[i]!)), mul(Y.v, pa.y[i]!)), mul(pt(w), pa.nz[i]!)));
      let s: I = ZERO;
      for (let i = 0; i < 3; i++) {
        const p = add(add(add(mul(st.F.A[3 * i]!.v, v[0]!), mul(st.F.A[3 * i + 1]!.v, v[1]!)), mul(st.F.A[3 * i + 2]!.v, v[2]!)), st.F.b[i]!.v);
        s = add(s, mul(N[i]!, p));
      }
      return s;
    }
    const f = tAdd(tAdd(tAdd(G0, tMul(X, Gx)), tMul(Y, Gy)), tK(pt(w), Gn));
    const fm = add(add(add(G0m, mul(Xm, Gxm)), mul(Ym, Gym)), mul(pt(w), Gnm));
    const c = add(fm, mul(f.d, dt));
    const r = meet(f.v, c);
    return ok(r) ? r : f.v;
  };
}

// --- floats at the cell's middle, for picking axes and contact points ----------------------------------------------
type F3 = [number, number, number];
const midF = (x: I) => x[0] / 2 + x[1] / 2;
function floatFrame(F: FrameTD): { A: number[]; b: number[] } { return { A: F.A.map((x) => midF(x.v)), b: F.b.map((x) => midF(x.v)) }; }
function floatWorld(loop: Loop, um: readonly I[], fr: { A: number[]; b: number[] }, plane: CarrierPlane, body: CarriedBody, l: P2, w: number): F3 {
  const k = loop.index.get(body.link)!;
  const x = midF(um[3 * k]!), y = midF(um[3 * k + 1]!), f = midF(um[3 * k + 2]!), c = Math.cos(f), s = Math.sin(f);
  const p = body.hang ?? l, off = body.hang ? l : [0, 0];
  const X = x + c * p[0] - s * p[1] + off[0]!, Y = y + s * p[0] + c * p[1] + off[1]!;
  const nz = cross(plane.x, plane.y);
  const v = [0, 1, 2].map((i) => plane.origin[i]! + X * plane.x[i]! + Y * plane.y[i]! + w * nz[i]!);
  return [0, 1, 2].map((i) => fr.A[3 * i]! * v[0]! + fr.A[3 * i + 1]! * v[1]! + fr.A[3 * i + 2]! * v[2]! + fr.b[i]!) as F3;
}
const cross = (a: readonly number[], b: readonly number[]): F3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const dot3 = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const sub3 = (a: readonly number[], b: readonly number[]): F3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
/** A world point into a body piece's own coordinates (plan l, w) at a float pose. */
function floatLocal(loop: Loop, um: readonly I[], fr: { A: number[]; b: number[] }, plane: CarrierPlane, body: CarriedBody, q: readonly number[]): [number, number, number] {
  const r = sub3(q, fr.b), A = fr.A;
  const v = [0, 1, 2].map((j) => A[j]! * r[0]! + A[3 + j]! * r[1]! + A[6 + j]! * r[2]!);
  const nz = cross(plane.x, plane.y), d = sub3(v, plane.origin);
  const det = dot3(plane.x, cross(plane.y, nz));
  const X = dot3(d, cross(plane.y, nz)) / det, Y = dot3(plane.x, cross(d, nz)) / det, W = dot3(plane.x, cross(plane.y, d)) / det;
  const k = loop.index.get(body.link)!;
  const x = midF(um[3 * k]!), y = midF(um[3 * k + 1]!), f = midF(um[3 * k + 2]!), c = Math.cos(f), s = Math.sin(f);
  if (body.hang) {
    const hx = x + c * body.hang[0] - s * body.hang[1], hy = y + s * body.hang[0] + c * body.hang[1];
    return [X - hx, Y - hy, W];
  }
  return [c * (X - x) + s * (Y - y), -s * (X - x) + c * (Y - y), W];
}

// --- hulls and depths -------------------------------------------------------------------------------------------
export function hull2(pts: readonly P2[]): P2[] {
  const s = [...pts].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cr = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: P2[]) => {
    const h: P2[] = [];
    for (const p of list) { while (h.length >= 2 && cr(h[h.length - 2]!, h[h.length - 1]!, p) <= 0) h.pop(); h.push(p); }
    return h.slice(0, -1);
  };
  return [...half(s), ...half([...s].reverse())];
}
/** Signed depth of a plan point and a height inside a prism (positive inside), in length units. */
function depth(h: readonly P2[], band: readonly [number, number], p: readonly number[], w: number): number {
  let d = Math.min(w - band[0], band[1] - w);
  for (let i = 0; i < h.length; i++) {
    const a = h[i]!, b = h[(i + 1) % h.length]!, ex = b[0] - a[0], ey = b[1] - a[1], L = Math.hypot(ex, ey);
    d = Math.min(d, (ex * (p[1]! - a[1]) - ey * (p[0]! - a[0])) / L);
  }
  return d;
}
const orientI = (a: readonly [I, I], b: readonly [I, I], p: readonly [I, I]) => sub(mul(sub(b[0], a[0]), sub(p[1], a[1])), mul(sub(b[1], a[1]), sub(p[0], a[0])));
const exI = (q: P2): [I, I] => [pt(q[0]), pt(q[1])];
const strictlyIn = (h: readonly P2[], p: readonly [I, I]) => h.length >= 3 && h.every((q, i) => orientI(exI(q), exI(h[(i + 1) % h.length]!), p)[0] > 0);

interface Pair { bi: number; link: string; piece: number; body: CarriedBody; bp: CarriedPiece; obstacle: string; opiece: number; op: CarriedPiece }
const pairsOf = (bodies: readonly CarriedBody[], obstacles: readonly CarriedObstacle[]): Pair[] =>
  bodies.flatMap((b, bi) => b.pieces.flatMap((bp, piece) => obstacles.flatMap((o) => o.pieces.map((op, opiece) => ({ bi, link: b.link, piece, body: b, bp, obstacle: o.id, opiece, op })))));

interface Scene {
  readonly loop: Loop; readonly carrier: Carrier; readonly pa: ReturnType<typeof planeAxes>;
  readonly segs: readonly SegInfo[]; readonly form: "centred" | "naive";
  /** The last axis that held, per pair: tried first in the next cell. */
  readonly lastAxis: Map<number, V3>;
}

/** Every body piece vertex over the cell: n·p's upper end; every obstacle vertex's lower end. */
function axisHolds(sc: Scene, st: CellState, pr: Pair, n: V3, proj?: ReturnType<typeof projector>): boolean {
  if (!(Number.isFinite(n[0]) && Number.isFinite(n[1]) && Number.isFinite(n[2])) || (n[0] === 0 && n[1] === 0 && n[2] === 0)) return false;
  let loB = Infinity;
  const N = n.map(pt);
  for (const q of pr.op.foot) for (const z of pr.op.band) loB = Math.min(loB, add(add(mul(N[0]!, pt(q[0])), mul(N[1]!, pt(q[1]))), mul(N[2]!, pt(z)))[0]);
  const P = proj ?? projector(st, sc.pa, n, sc.form);
  for (const l of pr.bp.foot) {
    const g = planeOf(sc.loop, st, pr.body, l);
    for (const w of pr.bp.band) if (!(P(g.X, g.Y, g.Xm, g.Ym, w)[1] < loB)) return false;
  }
  return true;
}

function bodyVerts(sc: Scene, st: CellState, pr: Pair, fr: { A: number[]; b: number[] }): F3[] {
  return pr.bp.foot.flatMap((l) => pr.bp.band.map((w) => floatWorld(sc.loop, st.um, fr, sc.carrier.plane, pr.body, l, w)));
}
const obsVerts = (op: CarriedPiece): F3[] => op.foot.flatMap((q) => op.band.map((z) => [q[0], q[1], z] as F3));

function separate(sc: Scene, st: CellState, pr: Pair, key: number): CarriedSeparator | null {
  const last = sc.lastAxis.get(key);
  if (last && axisHolds(sc, st, pr, last)) return { axis: last };
  const fr = floatFrame(st.Fm);
  const bv = bodyVerts(sc, st, pr, fr), ov = obsVerts(pr.op);
  const cen = (v: F3[]) => v.reduce<F3>((s, p) => [s[0] + p[0] / v.length, s[1] + p[1] / v.length, s[2] + p[2] / v.length], [0, 0, 0]);
  const axes: F3[] = [sub3(cen(ov), cen(bv)), [0, 0, 1], [0, 0, -1]];
  // Obstacle side faces (inward normals point from the body side), body faces (outward), and edge × edge.
  const oh = hull2(pr.op.foot), bh = hull2(pr.bp.foot);
  const oEdges: F3[] = [[0, 0, 1]], bEdges: F3[] = [];
  oh.forEach((p, i) => { const q = oh[(i + 1) % oh.length]!; axes.push([-(q[1] - p[1]), q[0] - p[0], 0]); oEdges.push([q[0] - p[0], q[1] - p[1], 0]); });
  const bw = (l: P2, w: number) => floatWorld(sc.loop, st.um, fr, sc.carrier.plane, pr.body, l, w);
  const w0 = pr.bp.band[0];
  const bn = sub3(bw(bh[0]!, pr.bp.band[1]), bw(bh[0]!, w0));
  bEdges.push(bn);
  bh.forEach((p, i) => {
    const q = bh[(i + 1) % bh.length]!, e = sub3(bw(q, w0), bw(p, w0));
    bEdges.push(e);
    const f = cross(e, bn);
    axes.push(f, [-f[0], -f[1], -f[2]]);
  });
  axes.push(bn, [-bn[0], -bn[1], -bn[2]]);
  for (const e of bEdges) for (const f of oEdges) { const c = cross(e, f); axes.push(c, [-c[0], -c[1], -c[2]]); }
  const gap = (n: F3) => {
    const L = Math.hypot(n[0], n[1], n[2]);
    if (!(L > 0)) return -Infinity;
    let hi = -Infinity, lo = Infinity;
    for (const p of bv) hi = Math.max(hi, dot3(n, p));
    for (const q of ov) lo = Math.min(lo, dot3(n, q));
    return (lo - hi) / L;
  };
  const ranked = axes.map((n) => ({ n, g: gap(n) })).filter((x) => x.g > 0).sort((a, b) => b.g - a.g);
  for (const { n } of ranked.slice(0, 4)) {
    const L = Math.hypot(n[0], n[1], n[2]), u: V3 = [n[0] / L, n[1] / L, n[2] / L];
    if (axisHolds(sc, st, pr, u)) { sc.lastAxis.set(key, u); return { axis: u }; }
  }
  return null;
}

/** A world point strictly inside both at every t in the cell, or null. */
function overlapPoint(sc: Scene, st: CellState, pr: Pair): { point: V3; local: P2 } | null {
  const fr = floatFrame(st.Fm), plane = sc.carrier.plane;
  const bh = hull2(pr.bp.foot), oh = hull2(pr.op.foot);
  if (bh.length < 3 || oh.length < 3) return null;
  const inObs = (q: readonly number[]) => depth(oh, pr.op.band, q, q[2]!);
  const inBody = (q: readonly number[]) => { const l = floatLocal(sc.loop, st.um, fr, plane, pr.body, q); return depth(bh, pr.bp.band, l, l[2]); };
  const bv = bodyVerts(sc, st, pr, fr), ov = obsVerts(pr.op);
  const cands: F3[] = [...bv, ...ov];
  // Every edge of each prism clipped against the other (two convex solids that overlap with neither holding a
  // vertex of the other have an edge of one through a face of the other): the clipped pieces' middles.
  const ring = (v: F3[]) => { const out: [F3, F3][] = []; const m = v.length / 2; for (let i = 0; i < m; i++) { const j = (i + 1) % m; out.push([v[2 * i]!, v[2 * j]!], [v[2 * i + 1]!, v[2 * j + 1]!], [v[2 * i]!, v[2 * i + 1]!]); } return out; };
  const lin = (h: readonly P2[], band: readonly [number, number], p: readonly number[], w: number): number[] =>
    [w - band[0], band[1] - w, ...h.map((a, i) => { const b = h[(i + 1) % h.length]!; return (b[0] - a[0]) * (p[1]! - a[1]) - (b[1] - a[1]) * (p[0]! - a[0]); })];
  const clip = (g0: number[], g1: number[]): [number, number] | null => {
    let lo = 0, hi = 1;
    for (let i = 0; i < g0.length; i++) {
      const a = g0[i]!, b = g1[i]!;
      if (a < 0 && b < 0) return null;
      if (a < 0) lo = Math.max(lo, a / (a - b)); else if (b < 0) hi = Math.min(hi, a / (a - b));
    }
    return lo < hi ? [lo, hi] : null;
  };
  const at = (a: F3, b: F3, s: number): F3 => [a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1]), a[2] + s * (b[2] - a[2])];
  for (const [a, b] of ring(bv)) { const r = clip(lin(oh, pr.op.band, a, a[2]), lin(oh, pr.op.band, b, b[2])); if (r) cands.push(at(a, b, (r[0] + r[1]) / 2)); }
  for (const [a, b] of ring(ov)) {
    const la = floatLocal(sc.loop, st.um, fr, plane, pr.body, a), lb = floatLocal(sc.loop, st.um, fr, plane, pr.body, b);
    const r = clip(lin(bh, pr.bp.band, la, la[2]), lin(bh, pr.bp.band, lb, lb[2]));
    if (r) cands.push(at(a, b, (r[0] + r[1]) / 2));
  }
  const inside = cands.filter((q) => inObs(q) >= 0 && inBody(q) >= 0);
  if (!inside.length) return null;
  const c = inside.reduce<F3>((s, p) => [s[0] + p[0] / inside.length, s[1] + p[1] / inside.length, s[2] + p[2] / inside.length], [0, 0, 0]);
  const tries: F3[] = [c, ...inside.map((q) => [(q[0] + c[0]) / 2, (q[1] + c[1]) / 2, (q[2] + c[2]) / 2] as F3)];
  tries.sort((p, q) => Math.min(inObs(q), inBody(q)) - Math.min(inObs(p), inBody(p)));
  for (const q of tries.slice(0, 6)) {
    if (!(Math.min(inObs(q), inBody(q)) > 0)) break;
    if (pointInBoth(sc, st, pr, q)) { const l = floatLocal(sc.loop, st.um, fr, plane, pr.body, q); return { point: q, local: [l[0], l[1]] }; }
  }
  return null;
}
/** The certificate itself: q strictly inside the obstacle, and inside the body piece at every t in the cell. */
function pointInBoth(sc: Scene, st: CellState, pr: Pair, q: V3): boolean {
  const oh = hull2(pr.op.foot), bh = hull2(pr.bp.foot);
  if (!(q[2] > pr.op.band[0] && q[2] < pr.op.band[1]) || !strictlyIn(oh, exI([q[0], q[1]]))) return false;
  const l = localOf(sc.loop, st, sc.pa, pr.body, q);
  return l !== null && l.W[0] > pr.bp.band[0] && l.W[1] < pr.bp.band[1] && strictlyIn(bh, [l.l0, l.l1]);
}
/** q carried back through the frame (Aᵀ(q − b)) and the plane (Cramer) into the link's frame, over the cell. */
function localOf(loop: Loop, st: CellState, pa: ReturnType<typeof planeAxes>, body: CarriedBody, q: V3): { l0: I; l1: I; W: I } | null {
  const A = st.F.A.map((x) => x.v), b = st.F.b.map((x) => x.v);
  const r = [0, 1, 2].map((i) => sub(pt(q[i]!), b[i]!));
  const v = [0, 1, 2].map((j) => add(add(mul(A[j]!, r[0]!), mul(A[3 + j]!, r[1]!)), mul(A[6 + j]!, r[2]!)));
  const d = v.map((x, i) => sub(x, pa.o[i]!));
  const crs = (a: readonly I[], c: readonly I[]) => [sub(mul(a[1]!, c[2]!), mul(a[2]!, c[1]!)), sub(mul(a[2]!, c[0]!), mul(a[0]!, c[2]!)), sub(mul(a[0]!, c[1]!), mul(a[1]!, c[0]!))];
  const dt = (a: readonly I[], c: readonly I[]) => add(add(mul(a[0]!, c[0]!), mul(a[1]!, c[1]!)), mul(a[2]!, c[2]!));
  const det = dt(pa.x, crs(pa.y, pa.nz));
  const inv = recip(det);
  if (!Number.isFinite(inv[0]) || !Number.isFinite(inv[1])) return null;
  const X = mul(dt(d, crs(pa.y, pa.nz)), inv), Y = mul(dt(pa.x, crs(d, pa.nz)), inv), W = mul(dt(pa.x, crs(pa.y, d)), inv);
  const k = loop.index.get(body.link)!;
  const c = cosI(st.U[3 * k + 2]!), s = sinI(st.U[3 * k + 2]!), x = st.U[3 * k]!, y = st.U[3 * k + 1]!;
  if (body.hang) {
    const hx = add(x, sub(mul(c, pt(body.hang[0])), mul(s, pt(body.hang[1])))), hy = add(y, add(mul(s, pt(body.hang[0])), mul(c, pt(body.hang[1]))));
    return { l0: sub(X, hx), l1: sub(Y, hy), W };
  }
  const dx = sub(X, x), dy = sub(Y, y);
  return { l0: add(mul(c, dx), mul(s, dy)), l1: sub(mul(c, dy), mul(s, dx)), W };
}

type Cover = { kind: "ok" } | { kind: "contact"; contact: CarriedContact } | { kind: "stuck"; at: number; pair: Pair } | { kind: "bad"; at: number };
function driversAt(sc: Scene, chain: PlanarChain, T: I): Record<string, I> {
  const r: Record<string, I> = {};
  for (const d of sc.carrier.drivers) r[d.id] = outward(carrierValue(d, T).v);
  for (const d of chain.drivers ?? []) r[d.joint] = outward(add(pt(d.from), mul(T, sub(pt(d.to), pt(d.from)))));
  return r;
}
function cover(sc: Scene, chain: PlanarChain, pairs: readonly Pair[], cells: CarriedCell[], k: number, a: number, b: number, res: number): Cover {
  const st = cellState(sc.loop, sc.carrier, sc.segs[k]!, a, b);
  if (!st) return { kind: "bad", at: a };
  const seps: CarriedSeparator[] = [];
  const open: [Pair, number][] = [];
  pairs.forEach((p, i) => { const s = separate(sc, st, p, i); if (s) seps.push(s); else open.push([p, i]); });
  if (!open.length) { cells.push({ from: a, to: b, seg: k, sep: seps, rate: st.V.map(outward) }); return { kind: "ok" }; }
  for (const [p] of open) {
    const hit = overlapPoint(sc, st, p);
    if (hit) return { kind: "contact", contact: { from: a, to: b, seg: k, body: p.bi, link: p.link, piece: p.piece, obstacle: p.obstacle, opiece: p.opiece, point: hit.point, at: driversAt(sc, chain, st.T), local: hit.local } };
  }
  if (Math.abs(b - a) <= res) return { kind: "stuck", at: a, pair: open[0]![0] };
  const m = a + (b - a) / 2;
  const left = cover(sc, chain, pairs, cells, k, a, m, res);
  return left.kind !== "ok" ? left : cover(sc, chain, pairs, cells, k, m, b, res);
}
function seekContact(sc: Scene, chain: PlanarChain, pairs: readonly Pair[], k: number, a: number, b: number, res: number, budget: { n: number }): CarriedContact | null {
  if (budget.n-- <= 0 || a === b) return null;
  const got = cover(sc, chain, pairs, [], k, a, b, Infinity);
  if (got.kind === "contact") return got.contact;
  if (got.kind === "ok" || Math.abs(b - a) <= res) return null;
  const m = a + (b - a) / 2;
  return seekContact(sc, chain, pairs, k, a, m, res, budget) ?? seekContact(sc, chain, pairs, k, m, b, res, budget);
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const fmt = (x: number) => Number(x.toPrecision(5));

function segInfos(loop: Loop, carrier: Carrier, segments: readonly ChainSegment[]): { infos: SegInfo[]; frames: CarriedFrame[]; rates: I[][]; precond: (number[][] | null)[] } | null {
  const infos: SegInfo[] = [], frames: CarriedFrame[] = [], rates: I[][] = [], precond: (number[][] | null)[] = [];
  for (const seg of segments) {
    const T: I = [Math.min(seg.from, seg.to), Math.max(seg.from, seg.to)];
    const r = rateOver(loop, grownU(seg.u), T);
    if (!r) return null;
    infos.push({ seg, V: r.V, Y: r.Y });
    const F = carrierFrame(carrier, T);
    frames.push({ A: F.A.map((x) => outward(x.v)), b: F.b.map((x) => outward(x.v)) });
    rates.push(r.V.map(outward));
    precond.push(r.Y);
  }
  return { infos, frames, rates, precond };
}

/** Prove a carried move: the planar travel (certifyChain, unchanged), the frame and du/dt per segment, then 3D clearance. */
export function checkCarriedMove(move: CarriedMove): CarriedAnswer {
  const t0 = now();
  const { chain, run, carrier } = move;
  const driver = { joint: (chain.drivers ?? []).map((d) => d.joint).join("+") || chain.driver, unit: "t" as const, from: run.from, to: run.to };
  const loop = carriedLoop(chain);
  const proof = typeof loop === "string" ? null : certifyChain(chain, run);
  let segments: readonly ChainSegment[] = proof?.segments ?? [];
  let certified = proof?.state === "certified";
  let halt: CarriedTravel["halt"] = typeof loop === "string" ? { reason: "carried-unsupported", detail: loop } : proof?.state === "not-proven" ? { reason: proof.reason, detail: proof.detail } : undefined;
  let si = typeof loop === "string" ? null : segInfos(loop, carrier, segments);
  if (typeof loop !== "string" && !si) {
    // du/dt could not be enclosed: keep the travel's prefix that can (none here: refuse the whole).
    segments = []; certified = false; halt = { reason: "bind-or-unresolved", detail: "du/dt could not be enclosed over a segment" };
    si = { infos: [], frames: [], rates: [], precond: [] };
  }
  const certifiedTo = certified ? run.to : proof?.state === "not-proven" && segments.length ? proof.certifiedTo : run.from;
  let reference: CarriedTravel["reference"];
  if (typeof loop !== "string" && segments.length) {
    const um = contract(loop, segments[0]!.u, run.from) ?? segments[0]!.u;
    const poses: Record<string, CarriedRefPose> = {};
    loop.moving.forEach((id, k) => { poses[id] = { x: mid(um[3 * k]!), y: mid(um[3 * k + 1]!), deg: (mid(um[3 * k + 2]!) * 180) / Math.PI }; });
    reference = { at: run.from, poses, frame: floatFrame(carrierFrame(carrier, pt(run.from))) };
  }
  const travel: CarriedTravel = {
    chain, driver, carrier, state: certified ? "certified" : "halted", certifiedTo, ...(halt ? { halt } : {}),
    segments, frames: si?.frames ?? [], rates: si?.rates ?? [], ...(reference ? { reference } : {}), ...(si ? { precond: si.precond } : {}),
  };
  const t1 = now();

  const pairs = pairsOf(move.bodies, move.obstacles);
  const cells: CarriedCell[] = [];
  const res = move.resolution ?? Math.abs(run.to - run.from) / 65536;
  let contact: CarriedContact | null = null, stop: CarriedClaims["stop"] = null;
  let outcome: Cover = { kind: "ok" };
  if (typeof loop !== "string" && si) {
    const sc: Scene = { loop, carrier, pa: planeAxes(carrier.plane), segs: si.infos, form: move.form ?? "centred", lastAxis: new Map() };
    for (const [k, seg] of segments.entries()) {
      outcome = cover(sc, chain, pairs, cells, k, seg.from, seg.to, res);
      if (outcome.kind !== "ok") break;
    }
    if (outcome.kind === "stuck" || outcome.kind === "bad") {
      const budget = { n: 4096 }, at = outcome.at;
      let found: CarriedContact | null = null;
      const k0 = Math.max(0, segments.findIndex((sg) => (at - sg.from) * (at - sg.to) <= 0));
      for (let k = k0; k < segments.length && !found; k++) found = seekContact(sc, chain, pairs, k, k === k0 ? at : segments[k]!.from, segments[k]!.to, res, budget);
      if (found) { contact = found; }
    } else if (outcome.kind === "contact") contact = outcome.contact;
  }
  const clearTo = cells.at(-1)?.to ?? run.from;
  let verdict: CarriedVerdict;
  if (contact) {
    verdict = "blocked";
    const at = Object.entries(contact.at).map(([id, v]) => `${id} ${fmt(v[0])}…${fmt(v[1])}`).join(", ");
    stop = { reason: "contact", detail: `${contact.link} (body ${contact.body}) piece ${contact.piece} meets ${contact.obstacle} piece ${contact.opiece} at t ${fmt(contact.from)}–${fmt(contact.to)} (${at}), ${fmt(contact.local[0])} along the piece` };
  } else if (outcome.kind === "stuck") {
    verdict = "not_proven";
    stop = { reason: "contact-possible", detail: `${outcome.pair.link} (body ${outcome.pair.bi}) piece ${outcome.pair.piece} against ${outcome.pair.obstacle} piece ${outcome.pair.opiece}: neither a separating axis nor a witnessed overlap down to the resolution, from t ${fmt(outcome.at)}` };
  } else if (outcome.kind === "bad") {
    verdict = "not_proven";
    stop = { reason: "bind-or-unresolved", detail: `the planar pose could not be contracted at t ${fmt(outcome.at)}` };
  } else if (!certified) {
    verdict = "not_proven";
    stop = { reason: halt?.reason ?? "bind-or-unresolved", detail: halt?.detail ?? "" };
  } else verdict = "clear";
  const claims: CarriedClaims = { bodies: move.bodies, obstacles: move.obstacles, cells, clearTo, contact, verdict, stop, form: move.form === "naive" ? CARRIED_FORM_NAIVE : CARRIED_FORM_CENTRED };
  const assumes = [CARRIED_CONVEX, CARRIER_RIGID, ...(move.bodies.some((b) => b.hang) ? [LOAD_PLUMB] : [])];
  const witness: CarriedWitness = sealCarried({ schema: CARRIED_SCHEMA, kind: "carried" as const, travel, obstacles: claims, assumes, arithmetic: CARRIED_ARITHMETIC });
  const t2 = now();
  return {
    verdict, requested: { from: run.from, to: run.to }, verified: { travel: [run.from, certifiedTo], clear: [run.from, clearTo] },
    stop, contact, witness, ms: { travel: t1 - t0, obstacles: t2 - t1 },
  };
}

// --- naive against centred ----------------------------------------------------------------------------------------
export interface CarriedProbePoint { readonly body: CarriedBody; readonly point: P2; readonly w: number; readonly axis: V3 }
export interface ExcessRow {
  readonly cells: number;
  /** The largest excess over any cell, in length units: the enclosure's width less |n·p(b) − n·p(a)|. */
  readonly naive: number;
  readonly centred: number;
  /** The largest true change over a cell (|n·p(b) − n·p(a)|). */
  readonly change: number;
}
/** n·p of one body point over `cells` equal cells of t, both ways, on a certified travel. */
export function carriedExcess(travel: CarriedTravel, probe: CarriedProbePoint, cells: number): ExcessRow | null {
  const loop = carriedLoop(travel.chain);
  if (typeof loop === "string" || !travel.segments.length) return null;
  const si = segInfos(loop, travel.carrier, travel.segments);
  if (!si) return null;
  const pa = planeAxes(travel.carrier.plane);
  const t0 = travel.driver.from, t1 = travel.certifiedTo;
  const segAt = (t: number) => Math.max(0, travel.segments.findIndex((s) => (t - s.from) * (t - s.to) <= 0));
  const pointAt = (t: number): number => {
    const k = segAt(t), st = cellState(loop, travel.carrier, si.infos[k]!, t, t);
    if (!st) return NaN;
    const g = planeOf(loop, st, probe.body, probe.point);
    return midF(projector(st, pa, probe.axis, "centred")(g.X, g.Y, g.Xm, g.Ym, probe.w));
  };
  let naive = 0, centred = 0, change = 0;
  let fa = pointAt(t0);
  for (let i = 0; i < cells; i++) {
    const a = t0 + ((t1 - t0) * i) / cells, b = i === cells - 1 ? t1 : t0 + ((t1 - t0) * (i + 1)) / cells;
    // Split at segment ends: each piece inside one segment, the cell's enclosure their hull.
    const cuts = [a, ...travel.segments.map((s) => s.to).filter((x) => (x - a) * (x - b) < 0), b].sort((x, y) => (x - y) * Math.sign(b - a));
    let en: I | null = null, ec: I | null = null;
    for (let j = 0; j + 1 < cuts.length; j++) {
      const p = cuts[j]!, q = cuts[j + 1]!, st = cellState(loop, travel.carrier, si.infos[segAt((p + q) / 2)]!, p, q);
      if (!st) return null;
      const g = planeOf(loop, st, probe.body, probe.point);
      const xn = projector(st, pa, probe.axis, "naive")(g.X, g.Y, g.Xm, g.Ym, probe.w), xc = projector(st, pa, probe.axis, "centred")(g.X, g.Y, g.Xm, g.Ym, probe.w);
      en = en ? hullI(en, xn) : xn; ec = ec ? hullI(ec, xc) : xc;
    }
    const fb = pointAt(b), ch = Math.abs(fb - fa);
    naive = Math.max(naive, en![1] - en![0] - ch); centred = Math.max(centred, ec![1] - ec![0] - ch); change = Math.max(change, ch);
    fa = fb;
  }
  return { cells, naive, centred, change };
}
/** n·p of one body point over [a, b] (inside one segment of a certified travel), all three ways. */
export function carriedEnclose(travel: CarriedTravel, probe: CarriedProbePoint, a: number, b: number): { readonly naive: I; readonly centred: I } | null {
  const loop = carriedLoop(travel.chain);
  if (typeof loop === "string") return null;
  const k = travel.segments.findIndex((s) => (a - s.from) * (a - s.to) <= 0 && (b - s.from) * (b - s.to) <= 0);
  const seg = travel.segments[k];
  if (!seg) return null;
  const r = rateOver(loop, grownU(seg.u), [Math.min(seg.from, seg.to), Math.max(seg.from, seg.to)], travel.precond?.[k] ?? null);
  if (!r) return null;
  const st = cellState(loop, travel.carrier, { seg, V: r.V, Y: r.Y }, a, b);
  if (!st) return null;
  const pa = planeAxes(travel.carrier.plane), g = planeOf(loop, st, probe.body, probe.point);
  return { naive: projector(st, pa, probe.axis, "naive")(g.X, g.Y, g.Xm, g.Ym, probe.w), centred: projector(st, pa, probe.axis, "centred")(g.X, g.Y, g.Xm, g.Ym, probe.w) };
}
/** The fewest equal cells (doubling) for an excess under `target`, measured up to `cap`, else extrapolated from the last two (O(h) or O(h²)). */
export function cellsForExcess(travel: CarriedTravel, probe: CarriedProbePoint, target: number, form: "naive" | "centred", cap = 1024): { readonly cells: number; readonly measured: boolean; readonly rows: readonly ExcessRow[] } | null {
  const rows: ExcessRow[] = [];
  for (let n = 4; n <= cap; n *= 2) {
    const r = carriedExcess(travel, probe, n);
    if (!r) return null;
    rows.push(r);
    if (r[form] < target) {
      // Bisect between n/2 and n for the fewest.
      let lo = n / 2, hi = n;
      while (hi - lo > Math.max(1, hi / 64)) { const m = Math.round((lo + hi) / 2), x = carriedExcess(travel, probe, m); if (x && x[form] < target) hi = m; else lo = m; }
      return { cells: hi, measured: true, rows };
    }
  }
  const a = rows.at(-2)!, b = rows.at(-1)!, p = Math.log(a[form] / b[form]) / Math.log(2);
  return { cells: Math.ceil(b.cells * (b[form] / target) ** (1 / Math.max(0.5, p))), measured: false, rows };
}

// --- float poses for drawing ----------------------------------------------------------------------------------------
/** Each body piece's world vertices (bottom ring then top ring) at t, in floats, from a certified travel. */
export function carriedPoseAt(travel: CarriedTravel, bodies: readonly CarriedBody[], t: number): { readonly link: string; readonly piece: number; readonly verts: readonly F3[] }[] | null {
  const loop = carriedLoop(travel.chain);
  if (typeof loop === "string" || !travel.segments.length) return null;
  const k = Math.max(0, travel.segments.findIndex((s) => (t - s.from) * (t - s.to) <= 0));
  const um = contract(loop, travel.segments[k]!.u, t);
  if (!um) return null;
  const fr = floatFrame(carrierFrame(travel.carrier, pt(t)));
  return bodies.flatMap((b) => b.pieces.map((p, piece) => ({ link: b.link, piece, verts: [p.band[0], p.band[1]].flatMap((w) => p.foot.map((l) => floatWorld(loop, um, fr, travel.carrier.plane, b, l, w))) })));
}

// --- the slewing, luffing jib (closed-form fixture) ----------------------------------------------------------------
export interface SlewingJibDims {
  /** Jib length, heel pin to tip, mm. Default 30 000. */
  readonly jib?: number;
  /** Luff angle at t = 0 and t = 1, degrees above horizontal. */
  readonly luffFrom: number; readonly luffTo: number;
  /** Slew at t = 0 and t = 1, degrees. Default −60 → 60. */
  readonly slewFrom?: number; readonly slewTo?: number;
  /** A traverse of the whole crane along world x over the move, mm. Default 0 (none declared). */
  readonly traverse?: number;
  /** Underside of the beam, mm; the beam crosses the slew at `beamAt` degrees, `beamRadius` mm out, ±`beamHalf` mm long. */
  readonly beamZ: number; readonly beamAt?: number; readonly beamRadius?: number; readonly beamHalf?: number;
  /** The column: centre at `columnAt` degrees, `columnRadius` mm out, 800 mm square, `columnTop` mm tall. */
  readonly columnAt?: number; readonly columnRadius: number; readonly columnTop?: number;
  /** Rope from the jib tip to the load's top, mm. Default 6000. */
  readonly rope?: number;
  readonly resolution?: number;
  readonly form?: "centred" | "naive";
}
/** Heel pin (radial, height), the cylinder's base on the deck, and its bracket on the jib (the jib's frame), mm. */
export const JIB_HEEL: P2 = [1500, 2500];
export const JIB_BASE: P2 = [4000, 800];
export const JIB_BRACKET: P2 = [7000, -600];
export function slewingJib(d: SlewingJibDims): CarriedMove {
  const J = d.jib ?? 30000, rope = d.rope ?? 6000;
  const H = JIB_HEEL, B = JIB_BASE, K = JIB_BRACKET;
  const [s, c] = portableSinCosDeg(d.luffFrom);
  const bx = H[0] + c * K[0] - s * K[1], by = H[1] + s * K[0] + c * K[1], cyl = portableAtan2Deg(by - B[1], bx - B[0]);
  const chain: PlanarChain = {
    ground: "deck",
    links: [{ id: "deck" }, { id: "jib", corners: [[0, -350], [J, -350], [J, 350], [0, 350]] }, { id: "barrel" }, { id: "rod" }],
    joints: [
      { id: "heel", kind: "R", a: "deck", b: "jib", at: { a: H, b: [0, 0] } },
      { id: "base", kind: "R", a: "deck", b: "barrel", at: { a: B, b: [0, 0] } },
      { id: "top", kind: "R", a: "jib", b: "rod", at: { a: K, b: [0, 0] } },
      { id: "cyl", kind: "P", a: "barrel", b: "rod", line: { at: [0, 0], dir: [1, 0] }, point: [0, 0] },
    ],
    driver: "heel",
    drivers: [{ joint: "heel", from: d.luffFrom, to: d.luffTo }],
  };
  const start: Record<string, Pose> = { jib: { x: H[0], y: H[1], deg: d.luffFrom }, barrel: { x: B[0], y: B[1], deg: cyl }, rod: { x: bx, y: by, deg: cyl } };
  const drivers: CarrierDriver[] = [];
  if (d.traverse) drivers.push({ id: "traverse", kind: "traverse", axis: [1, 0, 0], from: 0, to: d.traverse });
  drivers.push({ id: "slew", kind: "slew", at: [0, 0], from: d.slewFrom ?? -60, to: d.slewTo ?? 60 });
  const br = d.beamRadius ?? 16000, bh = d.beamHalf ?? 3000, bw = 300;
  const [uy, ux] = portableSinCosDeg(d.beamAt ?? 20), vx = -uy, vy = ux;
  const beam: P2[] = [[ux * (br - bw) + vx * -bh, uy * (br - bw) + vy * -bh], [ux * (br + bw) + vx * -bh, uy * (br + bw) + vy * -bh], [ux * (br + bw) + vx * bh, uy * (br + bw) + vy * bh], [ux * (br - bw) + vx * bh, uy * (br - bw) + vy * bh]];
  const [sa, ca] = portableSinCosDeg(d.columnAt ?? -30), cr = d.columnRadius, cx = ca * cr, cy = sa * cr, cw = 400;
  const column: P2[] = [[cx - cw, cy - cw], [cx + cw, cy - cw], [cx + cw, cy + cw], [cx - cw, cy + cw]];
  return {
    chain, run: { from: 0, to: 1, start },
    carrier: { drivers, plane: { origin: [0, 0, 0], x: [1, 0, 0], y: [0, 0, 1] } },
    bodies: [
      { link: "jib", pieces: [{ foot: [[-500, -350], [J, -350], [J, 350], [-500, 350]], band: [-400, 400] }] },
      { link: "jib", hang: [J, 0], pieces: [
        { foot: [[-40, -rope], [40, -rope], [40, -300], [-40, -300]], band: [-40, 40] },
        { foot: [[-1000, -rope - 1500], [1000, -rope - 1500], [1000, -rope], [-1000, -rope]], band: [-1000, 1000] },
      ] },
    ],
    obstacles: [
      { id: "beam", pieces: [{ foot: beam, band: [d.beamZ, d.beamZ + 900] }] },
      { id: "column", pieces: [{ foot: column, band: [0, d.columnTop ?? 14000] }] },
    ],
    ...(d.resolution !== undefined ? { resolution: d.resolution } : {}),
    ...(d.form ? { form: d.form } : {}),
  };
}
/** The hook at the jib tip, in closed form: (r cos θ + s, r sin θ, z), r = heel + J cos φ, z = heel + J sin φ. */
export function jibHookAt(d: SlewingJibDims, t: number): F3 {
  const J = d.jib ?? 30000, phi = ((d.luffFrom + t * (d.luffTo - d.luffFrom)) * Math.PI) / 180;
  const th = (((d.slewFrom ?? -60) + t * ((d.slewTo ?? 60) - (d.slewFrom ?? -60))) * Math.PI) / 180;
  const r = JIB_HEEL[0] + J * Math.cos(phi), z = JIB_HEEL[1] + J * Math.sin(phi);
  return [r * Math.cos(th) + t * (d.traverse ?? 0), r * Math.sin(th), z];
}
/** The luff cylinder's length by the law of cosines in the slewing plane: L² = a² + b² − 2ab·cos γ. */
export function luffCylinderLength(luffDeg: number): number {
  const a = Math.hypot(JIB_BASE[0] - JIB_HEEL[0], JIB_BASE[1] - JIB_HEEL[1]), b = Math.hypot(JIB_BRACKET[0], JIB_BRACKET[1]);
  const alpha = Math.atan2(JIB_BASE[1] - JIB_HEEL[1], JIB_BASE[0] - JIB_HEEL[0]), beta = Math.atan2(JIB_BRACKET[1], JIB_BRACKET[0]);
  const gamma = (luffDeg * Math.PI) / 180 + beta - alpha;
  return Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(gamma));
}
