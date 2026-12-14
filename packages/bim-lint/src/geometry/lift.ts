// SPDX-License-Identifier: Apache-2.0
/**
 * Moves 3D, tier W: lift along the plane's normal (PLAN-3D-JOINTS-2026-12-14.md, round 13).
 *
 * The planar chain (chain.ts) is proven unchanged: its segments, digests and checker are the planar ones,
 * byte for byte. On top of it each link may carry a lift w along the plane's normal:
 *
 *   lead   w = base + rate·(q − at)      q the value of a joint (degrees for R and H, length for P and C):
 *          a rising-butt hinge (rate = h/90 per degree), a helical groove, a lead screw lifting a part
 *   own    w = from + (to − from)·τ      τ = (θ − run.from)/(run.to − run.from), its own declared driver
 *          running with the move
 *   hold   after the planar travel, with the plan pose held at run.to: w = w(run.to) + from + (to − from)·τ,
 *          τ from 0 to 1 (a swing clamp's straight clamping stroke after its swing)
 *
 * No new loop unknowns: w is explicit in q, so it needs no Krawczyk; it is enclosed per segment.
 *
 * Contact in 3D. Every body piece and obstacle piece is a convex prism along the normal: the convex hull of its
 * plan points times a height band (declared: `convex-pieces`). A link's piece at a pose stands over its plan
 * footprint, and over the band shifted by w. Two such prisms are apart when their plan footprints are, or their
 * height bands are; they overlap (with volume) when both overlap. So per cell of driver values and per pair:
 *   Clear    a separator over the whole cell: "below" (body top + w < obstacle bottom), "above", or "plan" with an
 *            axis n in the plane, every body point's n·p strictly below every obstacle point's.
 *   Blocked  a witnessed overlap in both at every driver value in the cell: a plan certificate (a body vertex
 *            strictly inside the obstacle's hull, an obstacle vertex strictly inside the body's, or two edges
 *            crossing properly) and the height bands overlapping strictly for every w in the cell's enclosure.
 *   Neither, down to the resolution: Not proven (contact-possible), and the clear prefix is what is verified.
 *
 * The projected scalar n·p. A link hinged to the ground by the driver (an R joint, one driver) has its pose in
 * closed form in θ: p = G + R(σθ)(l − L), G and L the hinge's points on the ground and on the link. Then
 * n·p = n·G + A·cos φ + B·sin φ, and its enclosure is the centred (mean-value) form about the cell's midpoint,
 *   f(φm) + f′(Φ)·(Φ − φm),  f′ = −A·sin φ + B·cos φ,
 * intersected with the natural form. Its excess is O(h²) in the cell width h where the natural form's is O(h).
 * Other links read their pose from the segment's root enclosure u (natural form). w is affine in q, so its
 * natural interval is already exact up to rounding.
 *
 * The witness (`mutiny.spatial/2`, kind "lift"; the envelope and its digest rule are spatial-schema.ts) keeps two
 * parts apart, as the planar digest split does:
 *   travel        the kinematic proof only (chain, driver, lift laws, planar segments, each segment's lift
 *                 enclosures, the reference pose, an optional stored preconditioner Y per segment) and
 *                 travelDigest, the sha256 of its declared view. Editing an obstacle leaves it unchanged.
 *   obstacles     bodies, obstacles, cells with a separator per pair, the contact, clearTo, verdict and stop, and
 *                 obstacleDigest, the sha256 of its declared view.
 * `digest` names the whole by its declared parts and `storedDigest` seals every number as written (the stored-path
 * table is lift-witness.ts's). lift-witness.ts re-checks it without importing this file.
 */
import { liftSeals, sealLift } from "./lift-witness";
import { certifyChain, type ChainHalt, type ChainRun, type ChainSegment, type P2, type PlanarChain } from "./chain";
import { DEG_TO_RAD, add, cosI, mul, pt, recip, sinI, sub, type I } from "./interval";
import { SPATIAL_SCHEMA, type SpatialEnvelope } from "./spatial-schema";

export { SPATIAL_SCHEMA };
export const LIFT_ARITHMETIC = "Rump outward rounding for + − × ÷; Math.cos/sin widened by ulps, not ECMA-262 bounded; n·p by the centred form about the cell's middle ∩ the natural form for a link hinged to the ground by the driver, natural form from u otherwise";
export const LIFT_FORM = "centred form of n·p in the hinge angle (mean value about the cell's middle) ∩ natural form; natural form from u for other links; w affine in q";

export interface LiftAssumption { readonly id: string; readonly statement: string }
export const CONVEX_PIECES: LiftAssumption = {
  id: "convex-pieces",
  statement: "Every body and obstacle piece is the convex hull of its plan points times its height band (a prism along the plane's normal); a non-convex part must be sent as convex pieces. Not checked.",
};
export const LIFT_RIGID: LiftAssumption = {
  id: "lift-law-rigid",
  statement: "Each declared lift law holds exactly: no play in the rising butt's helix, the groove or the screw.",
};

export type LiftLaw =
  | { readonly link: string; readonly lead: { readonly joint: string; readonly rate: number; readonly at?: number }; readonly base?: number }
  | { readonly link: string; readonly own: { readonly from: number; readonly to: number } };
export interface LiftHold { readonly lifts: readonly { readonly link: string; readonly from: number; readonly to: number }[] }
/** A convex prism: plan points (the link's frame for a body, the plane for an obstacle) and a height band along the normal. */
export interface LiftPiece { readonly foot: readonly P2[]; readonly band: readonly [number, number] }
export interface LiftBody { readonly link: string; readonly pieces: readonly LiftPiece[] }
export interface LiftObstacle { readonly id: string; readonly pieces: readonly LiftPiece[] }

export interface LiftMove {
  readonly chain: PlanarChain;
  readonly run: ChainRun;
  readonly lifts: readonly LiftLaw[];
  readonly hold?: LiftHold;
  readonly bodies: readonly LiftBody[];
  readonly obstacles: readonly LiftObstacle[];
  /** Smallest cell, in driver units, before a pair with neither separator nor overlap is Not proven. Default span/65536. */
  readonly resolution?: number;
  /** The same for the hold, in τ. Default 1/65536. */
  readonly holdResolution?: number;
}

export interface LiftDriver { readonly joint: string; readonly unit: "deg" | "len" | "t"; readonly from: number; readonly to: number }
export interface LiftRefPose { readonly x: number; readonly y: number; readonly deg: number; readonly w: number }
export interface LiftTravel {
  readonly chain: PlanarChain;
  readonly driver: LiftDriver;
  readonly lifts: readonly LiftLaw[];
  readonly hold?: LiftHold;
  readonly state: "certified" | "halted";
  readonly certifiedTo: number;
  readonly halt?: { readonly reason: ChainHalt; readonly detail: string };
  readonly segments: readonly ChainSegment[];
  /** Per segment, each lifted link's w over the whole segment. */
  readonly lift: readonly Readonly<Record<string, I>>[];
  /** The pose of every moving link at driver.from (the solver's float root), and its lift. */
  readonly reference?: { readonly at: number; readonly poses: Readonly<Record<string, LiftRefPose>> };
  /** A stored float preconditioner Y per segment (or null). Optional: a strict Krawczyk test accepts any Y only if it
   * is valid (Pro §3), so a checker may reuse it. Not written by this solver yet. */
  readonly precond?: readonly (readonly (readonly number[])[] | null)[];
}

export type LiftSeparator = { readonly by: "below" } | { readonly by: "above" } | { readonly by: "plan"; readonly axis: P2 };
export interface LiftCell {
  readonly phase: "travel" | "hold";
  /** Driver values (travel) or τ (hold), in travel order. */
  readonly from: number;
  readonly to: number;
  /** The travel segment the cell lies in (the last one, for the hold). */
  readonly seg: number;
  /** One per pair, in pair order (bodies × pieces × obstacles × pieces). */
  readonly sep: readonly LiftSeparator[];
  /** Each body link's lift over the cell, as the proof enclosed it (the checker re-derives it and requires it held). */
  readonly w: Readonly<Record<string, I>>;
}
export type LiftPlanCert =
  | { readonly kind: "body-vertex"; readonly i: number }
  | { readonly kind: "obstacle-vertex"; readonly j: number }
  | { readonly kind: "edges"; readonly a: readonly [number, number]; readonly b: readonly [number, number] };
export interface LiftContact {
  readonly phase: "travel" | "hold";
  readonly from: number;
  readonly to: number;
  readonly seg: number;
  readonly link: string;
  readonly piece: number;
  readonly obstacle: string;
  readonly opiece: number;
  readonly plan: LiftPlanCert;
  /** The body piece's band with its lift over the cell, and the obstacle's band: where they meet. */
  readonly height: { readonly body: I; readonly obstacle: readonly [number, number] };
}
export type LiftVerdict = "clear" | "blocked" | "not_proven";
export interface LiftClaims {
  readonly bodies: readonly LiftBody[];
  readonly obstacles: readonly LiftObstacle[];
  readonly cells: readonly LiftCell[];
  /** The travel is clear from driver.from to here. */
  readonly clearTo: number;
  /** The hold is clear from τ = 0 to here (with a hold). */
  readonly holdClearTo?: number;
  readonly contact: LiftContact | null;
  readonly verdict: LiftVerdict;
  readonly stop: { readonly reason: string; readonly detail: string } | null;
  readonly form: string;
}
export interface LiftWitness extends SpatialEnvelope<"lift", LiftTravel, LiftClaims> {
  readonly assumes: readonly LiftAssumption[];
  readonly arithmetic: string;
}
export interface LiftAnswer {
  readonly verdict: LiftVerdict;
  readonly requested: { readonly from: number; readonly to: number; readonly hold?: readonly [number, number] };
  /** What the proof covers: the planar travel, the clear prefix of it, and the hold's clear prefix. */
  readonly verified: { readonly travel: readonly [number, number]; readonly clear: readonly [number, number]; readonly hold?: readonly [number, number] };
  readonly stop: { readonly reason: string; readonly detail: string } | null;
  readonly contact: LiftContact | null;
  readonly witness: LiftWitness;
  readonly ms: { readonly travel: number; readonly obstacles: number };
}

/** The declared digests (spatial-schema.ts); lift-witness.ts holds the stored-path table. */
export const travelDigestOf = (t: LiftTravel) => liftSeals({ travel: t, obstacles: null }).travelDigest;
export const obstacleDigestOf = (o: LiftClaims) => liftSeals({ travel: null, obstacles: o }).obstacleDigest;
/** The envelope's declared digest and its seal over every number as written. */
export const liftDigestOf = (w: Omit<LiftWitness, "digest" | "storedDigest">) => liftSeals(w).digest;
export const liftStoredDigestOf = (w: Omit<LiftWitness, "digest" | "storedDigest">) => liftSeals(w).storedDigest;
export { sealLift };

// --- poses and lifts over a cell -------------------------------------------------------------------------------
const meet = (a: I, b: I): I => [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
const dot2 = (n: readonly [I, I], p: readonly [I, I]) => add(mul(n[0], p[0]), mul(n[1], p[1]));
interface Placer {
  place(l: P2): [I, I];
  /** A plane point q into the link's frame. */
  unplace(q: P2): [I, I];
  proj(n: P2, l: P2): I;
  /** A float pose at the cell's middle, for picking certificates. */
  float(l: P2): [number, number];
}

/** The driver's ground hinge for `link`, when the chain has one driver, an R joint between the ground and link. */
export function groundHinge(chain: PlanarChain, link: string): { readonly G: P2; readonly L: P2; readonly sign: 1 | -1 } | null {
  if (chain.drivers) return null;
  const j = chain.joints.find((x) => x.id === chain.driver);
  if (!j || j.kind !== "R") return null;
  if (j.a === chain.ground && j.b === link) return { G: j.at.a, L: j.at.b, sign: 1 };
  if (j.b === chain.ground && j.a === link) return { G: j.at.b, L: j.at.a, sign: -1 };
  return null;
}

function hingePlacer(h: { G: P2; L: P2; sign: 1 | -1 }, theta: I): Placer {
  const radOf = (t: I): I => mul(mul(t, DEG_TO_RAD), pt(h.sign));
  const PHI = radOf(theta), c = cosI(PHI), s = sinI(PHI);
  const tm = (theta[0] + theta[1]) / 2, PHM = radOf(pt(tm)), cm = cosI(PHM), sm = sinI(PHM);
  const G: [I, I] = [pt(h.G[0]), pt(h.G[1])];
  const d = (l: P2): [I, I] => [sub(pt(l[0]), pt(h.L[0])), sub(pt(l[1]), pt(h.L[1]))];
  const rot = (cc: I, ss: I, v: readonly [I, I]): [I, I] => [sub(mul(cc, v[0]), mul(ss, v[1])), add(mul(ss, v[0]), mul(cc, v[1]))];
  const fm = Math.cos(h.sign * tm * Math.PI / 180), gm = Math.sin(h.sign * tm * Math.PI / 180);
  return {
    place: (l) => { const r = rot(c, s, d(l)); return [add(G[0], r[0]), add(G[1], r[1])]; },
    unplace: (q) => {
      const v: [I, I] = [sub(pt(q[0]), G[0]), sub(pt(q[1]), G[1])];
      const r = rot(c, [-s[1], -s[0]], v);
      return [add(pt(h.L[0]), r[0]), add(pt(h.L[1]), r[1])];
    },
    proj: (n, l) => {
      const N: [I, I] = [pt(n[0]), pt(n[1])], dl = d(l);
      const natural = add(dot2(N, G), dot2(N, rot(c, s, dl)));
      const A = add(mul(N[0], dl[0]), mul(N[1], dl[1])), B = sub(mul(N[1], dl[0]), mul(N[0], dl[1]));
      const fAt = add(dot2(N, G), add(mul(A, cm), mul(B, sm)));
      const slope = add(mul(A, [-s[1], -s[0]]), mul(B, c));
      const centred = add(fAt, mul(slope, sub(PHI, PHM)));
      const m = meet(natural, centred);
      return m[0] <= m[1] ? m : natural;
    },
    float: (l) => { const dx = l[0] - h.L[0], dy = l[1] - h.L[1]; return [h.G[0] + fm * dx - gm * dy, h.G[1] + gm * dx + fm * dy]; },
  };
}

function uPlacer(u: readonly I[], k: number): Placer {
  const x = u[3 * k]!, y = u[3 * k + 1]!, f = u[3 * k + 2]!, c = cosI(f), s = sinI(f);
  const xm = (x[0] + x[1]) / 2, ym = (y[0] + y[1]) / 2, fmid = (f[0] + f[1]) / 2;
  const place = (l: P2): [I, I] => [add(x, sub(mul(c, pt(l[0])), mul(s, pt(l[1])))), add(y, add(mul(s, pt(l[0])), mul(c, pt(l[1]))))];
  return {
    place,
    unplace: (q) => { const du = sub(pt(q[0]), x), dv = sub(pt(q[1]), y); return [add(mul(c, du), mul(s, dv)), sub(mul(c, dv), mul(s, du))]; },
    proj: (n, l) => dot2([pt(n[0]), pt(n[1])], place(l)),
    float: (l) => [xm + Math.cos(fmid) * l[0] - Math.sin(fmid) * l[1], ym + Math.sin(fmid) * l[0] + Math.cos(fmid) * l[1]],
  };
}

const movingIndex = (chain: PlanarChain, link: string) => chain.links.filter((l) => l.id !== chain.ground).findIndex((l) => l.id === link);

/** w over driver values Θ (in segment `seg`), for one law. */
function lawLift(chain: PlanarChain, run: { from: number; to: number }, law: LiftLaw, theta: I, seg: ChainSegment): I {
  if ("own" in law) {
    const tau = mul(sub(theta, pt(run.from)), recip(sub(pt(run.to), pt(run.from))));
    return add(pt(law.own.from), mul(sub(pt(law.own.to), pt(law.own.from)), tau));
  }
  const q = !chain.drivers && law.lead.joint === chain.driver ? theta : seg.joints[law.lead.joint] ?? [-Infinity, Infinity];
  return add(pt(law.base ?? 0), mul(pt(law.lead.rate), sub(q, pt(law.lead.at ?? 0))));
}

interface Scene {
  readonly chain: PlanarChain;
  readonly run: { from: number; to: number };
  readonly lifts: readonly LiftLaw[];
  readonly hold?: LiftHold;
  readonly segments: readonly ChainSegment[];
}
/** The placer and lift of a link over a cell. */
function cellState(sc: Scene, phase: "travel" | "hold", a: number, b: number, segIx: number, link: string): { place: Placer; w: I } | null {
  const seg = sc.segments[segIx]!;
  const theta: I = phase === "travel" ? [Math.min(a, b), Math.max(a, b)] : pt(sc.run.to);
  const h = groundHinge(sc.chain, link);
  let place: Placer;
  if (h) place = hingePlacer(h, theta);
  else {
    const k = movingIndex(sc.chain, link);
    if (k < 0) return null;
    place = uPlacer(phase === "travel" ? seg.u : seg.end, k);
  }
  const law = sc.lifts.find((l) => l.link === link);
  let w: I = law ? lawLift(sc.chain, sc.run, law, theta, seg) : pt(0);
  if (phase === "hold") {
    const hl = sc.hold?.lifts.find((l) => l.link === link);
    if (hl) w = add(w, add(pt(hl.from), mul(sub(pt(hl.to), pt(hl.from)), [Math.min(a, b), Math.max(a, b)])));
  }
  return { place, w };
}

// --- certificates ---------------------------------------------------------------------------------------------
function hull(pts: readonly P2[]): P2[] {
  const s = [...pts].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: P2[]) => {
    const h: P2[] = [];
    for (const p of list) { while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, p) <= 0) h.pop(); h.push(p); }
    return h.slice(0, -1);
  };
  return [...half(s), ...half([...s].reverse())];
}
const orient = (a: readonly [I, I], b: readonly [I, I], p: readonly [I, I]) => sub(mul(sub(b[0], a[0]), sub(p[1], a[1])), mul(sub(b[1], a[1]), sub(p[0], a[0])));
const ex = (q: P2): [I, I] => [pt(q[0]), pt(q[1])];
const strictlyIn = (h: readonly P2[], p: readonly [I, I]) => h.length >= 3 && h.every((q, i) => orient(ex(q), ex(h[(i + 1) % h.length]!), p)[0] > 0);
const sgn = (x: I) => (x[0] > 0 ? 1 : x[1] < 0 ? -1 : 0);

function bandOf(piece: LiftPiece, w: I): I { return [add(pt(piece.band[0]), w)[0], add(pt(piece.band[1]), w)[1]]; }

function separate(st: { place: Placer; w: I }, body: LiftPiece, ob: LiftPiece): LiftSeparator | null {
  const band = bandOf(body, st.w);
  if (band[1] < ob.band[0]) return { by: "below" };
  if (band[0] > ob.band[1]) return { by: "above" };
  // Candidate axes: the outward edge normals of both hulls at the cell's middle, and the line between centroids.
  const bf = hull(body.foot.map((l) => st.place.float(l))), of = hull(ob.foot);
  const axes: P2[] = [];
  const normals = (h: P2[], out: 1 | -1) => h.forEach((p, i) => { const q = h[(i + 1) % h.length]!; axes.push([out * (q[1] - p[1]), -out * (q[0] - p[0])]); });
  normals(bf, 1); normals(of, -1);
  const cen = (h: P2[]) => h.reduce<[number, number]>((s, p) => [s[0] + p[0] / h.length, s[1] + p[1] / h.length], [0, 0]);
  const cb = cen(bf), co = cen(of);
  axes.push([co[0] - cb[0], co[1] - cb[1]]);
  for (const n of axes) {
    if (!(Number.isFinite(n[0]) && Number.isFinite(n[1])) || (n[0] === 0 && n[1] === 0)) continue;
    if (planClears(st.place, body, ob, n)) return { by: "plan", axis: n };
  }
  return null;
}
function planClears(place: Placer, body: LiftPiece, ob: LiftPiece, n: P2): boolean {
  let hiA = -Infinity, loB = Infinity;
  for (const l of body.foot) hiA = Math.max(hiA, place.proj(n, l)[1]);
  for (const q of ob.foot) loB = Math.min(loB, dot2([pt(n[0]), pt(n[1])], ex(q))[0]);
  return hiA < loB;
}

function contactOf(st: { place: Placer; w: I }, body: LiftPiece, ob: LiftPiece): LiftPlanCert | null {
  // The bands overlap at every w: body bottom at its highest under the obstacle top, body top at its lowest over its bottom.
  if (!(add(pt(body.band[0]), st.w)[1] < ob.band[1] && ob.band[0] < add(pt(body.band[1]), st.w)[0])) return null;
  const oh = hull(ob.foot), bh = hull(body.foot);
  for (let i = 0; i < body.foot.length; i++) if (strictlyIn(oh, st.place.place(body.foot[i]!))) return { kind: "body-vertex", i };
  for (let j = 0; j < ob.foot.length; j++) if (strictlyIn(bh, st.place.unplace(ob.foot[j]!))) return { kind: "obstacle-vertex", j };
  for (let i = 0; i < body.foot.length; i++) {
    const i2 = (i + 1) % body.foot.length, A1 = st.place.place(body.foot[i]!), A2 = st.place.place(body.foot[i2]!);
    for (let j = 0; j < ob.foot.length; j++) {
      const j2 = (j + 1) % ob.foot.length, B1 = ex(ob.foot[j]!), B2 = ex(ob.foot[j2]!);
      if (sgn(orient(B1, B2, A1)) * sgn(orient(B1, B2, A2)) === -1 && sgn(orient(A1, A2, B1)) * sgn(orient(A1, A2, B2)) === -1)
        return { kind: "edges", a: [i, i2], b: [j, j2] };
    }
  }
  return null;
}

interface Pair { link: string; piece: number; body: LiftPiece; obstacle: string; opiece: number; ob: LiftPiece }
const pairsOf = (bodies: readonly LiftBody[], obstacles: readonly LiftObstacle[]): Pair[] =>
  bodies.flatMap((b) => b.pieces.flatMap((body, piece) => obstacles.flatMap((o) => o.pieces.map((ob, opiece) => ({ link: b.link, piece, body, obstacle: o.id, opiece, ob })))));

type Cover = { kind: "ok" } | { kind: "contact"; contact: LiftContact } | { kind: "stuck"; phase: "travel" | "hold"; at: number; pair: Pair };
function cover(sc: Scene, pairs: readonly Pair[], cells: LiftCell[], phase: "travel" | "hold", segIx: number, a: number, b: number, res: number): Cover {
  const states = new Map<string, { place: Placer; w: I } | null>();
  const stateOf = (link: string) => { if (!states.has(link)) states.set(link, cellState(sc, phase, a, b, segIx, link)); return states.get(link)!; };
  const seps: LiftSeparator[] = [];
  const open: Pair[] = [];
  for (const p of pairs) {
    const st = stateOf(p.link);
    const s = st && separate(st, p.body, p.ob);
    if (s) seps.push(s); else open.push(p);
  }
  if (!open.length) {
    const w: Record<string, I> = {};
    for (const [link, st] of states) if (st) w[link] = st.w;
    cells.push({ phase, from: a, to: b, seg: segIx, sep: seps, w });
    return { kind: "ok" };
  }
  for (const p of open) {
    const st = stateOf(p.link);
    const plan = st && contactOf(st, p.body, p.ob);
    if (st && plan) {
      return { kind: "contact", contact: { phase, from: a, to: b, seg: segIx, link: p.link, piece: p.piece, obstacle: p.obstacle, opiece: p.opiece, plan,
        height: { body: bandOf(p.body, st.w), obstacle: p.ob.band } } };
    }
  }
  if (Math.abs(b - a) <= res) return { kind: "stuck", phase, at: a, pair: open[0]! };
  const m = a + (b - a) / 2;
  const left = cover(sc, pairs, cells, phase, segIx, a, m, res);
  return left.kind !== "ok" ? left : cover(sc, pairs, cells, phase, segIx, m, b, res);
}

/**
 * Past a stuck cell the clear prefix ends, but a contact further on still decides Blocked. Bisect what is left
 * for a cell where some pair overlaps throughout, pruning every cell where all pairs separate. Budgeted.
 */
function seekContact(sc: Scene, pairs: readonly Pair[], phase: "travel" | "hold", segIx: number, a: number, b: number, res: number, budget: { n: number }): LiftContact | null {
  if (budget.n-- <= 0 || a === b) return null;
  const sink: LiftCell[] = [];
  const got = cover(sc, pairs, sink, phase, segIx, a, b, Infinity);
  if (got.kind === "contact") return got.contact;
  if (got.kind === "ok" || Math.abs(b - a) <= res) return null;
  const m = a + (b - a) / 2;
  return seekContact(sc, pairs, phase, segIx, a, m, res, budget) ?? seekContact(sc, pairs, phase, segIx, m, b, res, budget);
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const fmt = (x: number) => Number(x.toPrecision(6));

/** Prove a lift move: the planar travel (certifyChain, unchanged), the lift per segment, then clearance or contact in 3D. */
export function checkLiftMove(move: LiftMove): LiftAnswer {
  const t0 = now();
  const { chain, run } = move;
  const proof = certifyChain(chain, run);
  const d = chain.joints.find((j) => j.id === chain.driver);
  const driver: LiftDriver = chain.drivers ? { joint: chain.drivers.map((x) => x.joint).join("+"), unit: "t", from: run.from, to: run.to }
    : { joint: chain.driver, unit: d?.kind === "P" || d?.kind === "C" ? "len" : "deg", from: run.from, to: run.to };
  const certified = proof.state === "certified";
  const certifiedTo = certified ? run.to : proof.certifiedTo;
  const segments = proof.segments;
  const sc: Scene = { chain, run, lifts: move.lifts, segments, ...(move.hold ? { hold: move.hold } : {}) };
  const lift = segments.map((seg) => {
    const r: Record<string, I> = {};
    for (const law of move.lifts) r[law.link] = lawLift(chain, run, law, [Math.min(seg.from, seg.to), Math.max(seg.from, seg.to)], seg);
    return r;
  });
  let reference: LiftTravel["reference"];
  if (segments.length) {
    const poses: Record<string, LiftRefPose> = {};
    const u0 = segments[0]!.u;
    chain.links.filter((l) => l.id !== chain.ground).forEach((l, k) => {
      const st = cellState(sc, "travel", run.from, run.from, 0, l.id);
      const mid = (x: I) => (x[0] + x[1]) / 2;
      poses[l.id] = { x: mid(u0[3 * k]!), y: mid(u0[3 * k + 1]!), deg: (mid(u0[3 * k + 2]!) * 180) / Math.PI, w: st ? mid(st.w) : 0 };
    });
    reference = { at: run.from, poses };
  }
  const travel: LiftTravel = {
    chain, driver, lifts: move.lifts, ...(move.hold ? { hold: move.hold } : {}),
    state: certified ? "certified" : "halted", certifiedTo,
    ...(proof.state === "not-proven" ? { halt: { reason: proof.reason, detail: proof.detail } } : {}),
    segments, lift, ...(reference ? { reference } : {}),
  };
  const t1 = now();

  const pairs = pairsOf(move.bodies, move.obstacles);
  const cells: LiftCell[] = [];
  const res = move.resolution ?? Math.abs(run.to - run.from) / 65536;
  let clearTo = run.from, contact: LiftContact | null = null, stop: LiftClaims["stop"] = null, holdClearTo: number | undefined;
  let outcome: Cover = { kind: "ok" };
  for (const [k, seg] of segments.entries()) {
    outcome = cover(sc, pairs, cells, "travel", k, seg.from, seg.to, res);
    if (outcome.kind !== "ok") break;
    clearTo = seg.to;
  }
  if (outcome.kind === "ok" && certified && move.hold && segments.length) {
    holdClearTo = 0;
    outcome = cover(sc, pairs, cells, "hold", segments.length - 1, 0, 1, move.holdResolution ?? 1 / 65536);
    if (outcome.kind === "ok") holdClearTo = 1;
  }
  // Stuck: the clear prefix stops there; look past it for a witnessed contact (Blocked), else Not proven.
  if (outcome.kind === "stuck") {
    const budget = { n: 4096 }, st = outcome;
    let found: LiftContact | null = null;
    if (st.phase === "travel") {
      const inSeg = (sg: ChainSegment) => (st.at - sg.from) * (st.at - sg.to) <= 0;
      const k0 = Math.max(0, segments.findIndex(inSeg));
      for (let k = k0; k < segments.length && !found; k++) found = seekContact(sc, pairs, "travel", k, k === k0 ? st.at : segments[k]!.from, segments[k]!.to, res, budget);
    } else found = seekContact(sc, pairs, "hold", segments.length - 1, st.at, 1, move.holdResolution ?? 1 / 65536, budget);
    if (found) outcome = { kind: "contact", contact: found };
  }
  const travelCells = cells.filter((c) => c.phase === "travel"), holdCells = cells.filter((c) => c.phase === "hold");
  clearTo = travelCells.at(-1)?.to ?? run.from;
  if (move.hold && holdClearTo !== undefined) holdClearTo = holdCells.at(-1)?.to ?? 0;
  const unit = driver.unit === "deg" ? "°" : driver.unit === "len" ? " mm" : "";
  let verdict: LiftVerdict;
  if (outcome.kind === "contact") {
    contact = outcome.contact;
    verdict = "blocked";
    const where = contact.phase === "travel" ? `${fmt(Math.min(contact.from, contact.to))}–${fmt(Math.max(contact.from, contact.to))}${unit}` : `the hold at τ ${fmt(contact.from)}–${fmt(contact.to)}`;
    stop = { reason: "contact", detail: `${contact.link} piece ${contact.piece} meets ${contact.obstacle} piece ${contact.opiece} at ${where}: its band ${fmt(contact.height.body[0])}…${fmt(contact.height.body[1])} mm against ${fmt(contact.height.obstacle[0])}…${fmt(contact.height.obstacle[1])} mm` };
  } else if (outcome.kind === "stuck") {
    verdict = "not_proven";
    const where = outcome.phase === "hold" ? `the hold at τ ${fmt(outcome.at)}` : `${fmt(outcome.at)}${unit}`;
    stop = { reason: "contact-possible", detail: `${outcome.pair.link} piece ${outcome.pair.piece} against ${outcome.pair.obstacle} piece ${outcome.pair.opiece}: neither a separator nor a witnessed overlap down to the resolution, from ${where}` };
  } else if (!certified) {
    verdict = "not_proven";
    stop = { reason: proof.state === "not-proven" ? proof.reason : "bind-or-unresolved", detail: proof.state === "not-proven" ? proof.detail : "" };
  } else verdict = "clear";
  const claims: LiftClaims = { bodies: move.bodies, obstacles: move.obstacles, cells, clearTo, ...(holdClearTo !== undefined ? { holdClearTo } : {}), contact, verdict, stop, form: LIFT_FORM };
  const witness: LiftWitness = sealLift({ schema: SPATIAL_SCHEMA, kind: "lift" as const, travel, obstacles: claims, assumes: [CONVEX_PIECES, LIFT_RIGID], arithmetic: LIFT_ARITHMETIC });
  const t2 = now();
  return {
    verdict,
    requested: { from: run.from, to: run.to, ...(move.hold ? { hold: [0, 1] as const } : {}) },
    verified: { travel: [run.from, certifiedTo], clear: [run.from, clearTo], ...(holdClearTo !== undefined ? { hold: [0, holdClearTo] as const } : {}) },
    stop, contact, witness, ms: { travel: t1 - t0, obstacles: t2 - t1 },
  };
}

/** The lift a law gives at a driver value, in floats (for drawing and closed-form tests). */
export function liftAt(law: LiftLaw, run: { from: number; to: number }, q: number): number {
  if ("own" in law) return law.own.from + ((law.own.to - law.own.from) * (q - run.from)) / (run.to - run.from);
  return (law.base ?? 0) + law.lead.rate * (q - (law.lead.at ?? 0));
}

// --- closed-form fixtures ---------------------------------------------------------------------------------------
/** A door on a rising-butt hinge (M021) over a carpet at the threshold. Plane: x along the closed door, y into the room. */
export interface RisingButtDims {
  /** Rise at 90°, mm: lift = h·φ/90°. */
  readonly rise: number;
  /** Carpet height above the floor, mm. */
  readonly carpet: number;
  /** Door bottom above the floor when closed, mm. */
  readonly gap: number;
  readonly width?: number;
  readonly thickness?: number;
  /** Where the carpet starts, measured into the room from the door's face, mm. */
  readonly carpetFrom?: number;
  readonly to?: number;
  readonly resolution?: number;
}
export function risingButt(dims: RisingButtDims): LiftMove {
  const W = dims.width ?? 900, T = dims.thickness ?? 40, c = dims.carpetFrom ?? 150;
  const chain: PlanarChain = {
    ground: "frame",
    links: [{ id: "frame" }, { id: "leaf", corners: [[W, 0], [W, -T]] }],
    joints: [{ id: "hinge", kind: "R", a: "frame", b: "leaf", at: { a: [0, 0], b: [0, 0] }, stops: { min: -1, max: 181 } }],
    driver: "hinge",
  };
  return {
    chain, run: { from: 0, to: dims.to ?? 90, start: { leaf: { x: 0, y: 0, deg: 0 } } },
    lifts: [{ link: "leaf", lead: { joint: "hinge", rate: dims.rise / 90 } }],
    bodies: [{ link: "leaf", pieces: [{ foot: [[0, -T], [W, -T], [W, 0], [0, 0]], band: [dims.gap, dims.gap + 2040] }] }],
    obstacles: [{ id: "carpet", pieces: [{ foot: [[-300, c], [W + 300, c], [W + 300, W + 300], [-300, W + 300]], band: [0, dims.carpet] }] }],
    ...(dims.resolution !== undefined ? { resolution: dims.resolution } : {}),
  };
}
/** The angle the door's free edge reaches the carpet, and the margin there (closed form). */
export function risingButtMargin(dims: RisingButtDims): { readonly enterDeg: number; readonly margin: number; readonly criticalRise: number } {
  const W = dims.width ?? 900, c = dims.carpetFrom ?? 150;
  const enterDeg = (Math.asin(c / W) * 180) / Math.PI;
  return { enterDeg, margin: dims.gap + (dims.rise * enterDeg) / 90 - dims.carpet, criticalRise: ((dims.carpet - dims.gap) * 90) / enterDeg };
}

/** A swing clamp (M269): the arm turns 90° while its plunger strokes 20 mm down, then clamps 15 mm straight down. */
export interface SwingClampDims { readonly swing?: number; readonly turnStroke?: number; readonly clampStroke?: number; readonly armHeight?: number; readonly post?: number; readonly part?: number }
export function swingClamp(dims: SwingClampDims = {}): LiftMove {
  const swing = dims.swing ?? 90, s1 = dims.turnStroke ?? 20, s2 = dims.clampStroke ?? 15, z = dims.armHeight ?? 40;
  const chain: PlanarChain = {
    ground: "body",
    links: [{ id: "body" }, { id: "arm", corners: [[60, 8], [60, -8]] }],
    joints: [{ id: "swing", kind: "R", a: "body", b: "arm", at: { a: [0, 0], b: [0, 0] } }],
    driver: "swing",
  };
  return {
    chain, run: { from: 0, to: swing, start: { arm: { x: 0, y: 0, deg: 0 } } },
    lifts: [{ link: "arm", lead: { joint: "swing", rate: -s1 / swing } }],
    hold: { lifts: [{ link: "arm", from: 0, to: -s2 }] },
    bodies: [{ link: "arm", pieces: [{ foot: [[-10, -8], [60, -8], [60, 8], [-10, 8]], band: [z, z + 12] }] }],
    obstacles: [
      // A locating post the arm passes over at mid-swing, and the part it clamps.
      { id: "post", pieces: [{ foot: [[27, 27], [37, 27], [37, 37], [27, 37]], band: [0, dims.post ?? 25] }] },
      { id: "part", pieces: [{ foot: [[-15, 30], [15, 30], [15, 75], [-15, 75]], band: [0, dims.part ?? z - s1 - s2 - 0.5] }] },
    ],
  };
}
/** The arm's exact height: −s1·φ/swing over the swing, then −s1 − s2·τ over the clamp. */
export function swingClampHeight(dims: SwingClampDims, phase: "swing" | "clamp", x: number): number {
  const swing = dims.swing ?? 90, s1 = dims.turnStroke ?? 20, s2 = dims.clampStroke ?? 15;
  return phase === "swing" ? (-s1 * x) / swing : -s1 - s2 * x;
}
