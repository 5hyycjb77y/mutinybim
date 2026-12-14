// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for a carried-plane witness (`mutiny.spatial/2`, kind "carried"; carried.ts makes them).
 *
 * It imports nothing from the solver: from chain-witness.ts only its public verdict checkChainWitness, which
 * re-proves the planar travel; from the kernel only canonical JSON and SHA-256. Its own interval arithmetic:
 * each result rounded to nearest, then stepped one float outward; cos and sin widened by 2^-50 absolute, with
 * ±1 wherever a peak may lie (ECMA-262 bounds neither, real engines are within an ulp). Its own R and P rows.
 *
 *  1. Digests (spatial-schema.ts): travelDigest over the travel's declared view (CARRIED_TRAVEL_STORED left out),
 *     obstacleDigest over the obstacle part's, digest over the envelope's head, storedDigest over every number as
 *     written. All from the witness as written; this file never hashes a number it computed. Read as "legacy
 *     schema": `mutiny.spatial/1` (round 14: digest and travelDigest over every number, no obstacleDigest).
 *  2. Travel: checkChainWitness accepts the planar segments; it stops at certifiedTo; the state says so.
 *     chain-witness.ts confirms its own u inside the stored u within its SLACK (2^-40 relative), so everywhere
 *     below this file reads a segment's u as the stored u grown by that SLACK: the hull of its own and the stored
 *     one. A stored u narrowed by less than that SLACK can never make this file more optimistic.
 *  3. Carrier: the drivers well formed, in the declared order. Per segment the checker's own frame (A, b over
 *     the segment, composed in that order) lies in the stored one, exactly (the solver writes it 2^-40 wider): a
 *     forged order, a forged rotation or a stored frame narrowed past the checker's own fails here. Its own du/dt
 *     over the segment (J·u′ = −F_t as a fixed point, with the stored Y if any, which must pass the contraction
 *     test) lies in the stored rate, exactly: a narrowed derivative bound fails.
 *     Clearance and contact (5) are decided from the checker's own frame and rates, never the stored ones: the
 *     stored numbers are claims it confirms, so they can only make it refuse, never make it more optimistic.
 *     (A round-14 witness's stored numbers were written unwidened: for it the containment keeps the old 2^-36
 *     slack, and the decisions are still the checker's own.)
 *  4. Reference pose: each link's float pose and the frame's floats inside the checker's own at driver.from.
 *  5. Obstacles: the cells run from driver.from without gaps, in travel order, each inside its segment; per cell
 *     the checker contracts u at the cell's middle, encloses u and du/dt over the cell (its rate held by the
 *     stored one) and per pair re-proves the separating axis with n·p in the centred form ∩ the natural form.
 *     A contact re-derives its point strictly inside the obstacle and, at every t in its cell, strictly inside
 *     the body piece, and lies at or past the clear prefix, inside the certified travel.
 *  6. The verdict is re-derived (Blocked: a contact; Clear: the whole travel certified and cleared; else Not
 *     proven) and must equal the stated one. No Blocked or Not proven can be restated as Clear without cells
 *     that hold.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { checkChainWitness, SLACK as CHAIN_SLACK, type CheckerChain, type CheckerSegment } from "./chain-witness";

type Iv = readonly [number, number];
type Q2 = readonly [number, number];
type Q3 = readonly [number, number, number];
export type CarriedFault = "schema" | "digest" | "travel-digest" | "obstacle-digest" | "stored-digest" | "travel" | "range" | "carrier" | "frame" | "rate" | "reference" | "precond" | "scene" | "cells" | "separator" | "contact" | "verdict";
export type CarriedCheck =
  | { readonly status: "ok"; readonly verdict: "clear" | "blocked" | "not_proven";
      readonly verified: { readonly travel: Iv; readonly clear: Iv };
      readonly contact: { readonly at: Iv; readonly body: number; readonly link: string; readonly obstacle: string; readonly drivers: Readonly<Record<string, Iv>>; readonly local: readonly [Iv, Iv] } | null;
      readonly cells: number; readonly pairs: number;
      /** Set for a witness under an older schema. */
      readonly legacy?: string }
  | { readonly status: "rejected"; readonly reason: CarriedFault; readonly detail?: string };

// --- the checker's own interval arithmetic --------------------------------------------------------------------
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function up(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x; u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const down = (x: number) => -up(-x);
const iv = (lo: number, hi: number): Iv => [down(lo), up(hi)];
const P = (x: number): Iv => [x, x];
const Z: Iv = [0, 0];
const add = (x: Iv, y: Iv) => iv(x[0] + y[0], x[1] + y[1]);
const sub = (x: Iv, y: Iv) => iv(x[0] - y[1], x[1] - y[0]);
const neg = (x: Iv): Iv => [-x[1], -x[0]];
function mul(x: Iv, y: Iv): Iv {
  if ((x[0] === 0 && x[1] === 0) || (y[0] === 0 && y[1] === 0)) return Z;
  const a = x[0] * y[0], b = x[0] * y[1], c = x[1] * y[0], d = x[1] * y[1];
  return iv(Math.min(a, b, c, d), Math.max(a, b, c, d));
}
const inv = (y: Iv): Iv => (y[0] > 0 || y[1] < 0 ? iv(1 / y[1], 1 / y[0]) : [-Infinity, Infinity]);
const sqrtL = (x: Iv): Iv => [Math.max(0, down(Math.sqrt(Math.max(0, x[0])))), up(Math.sqrt(Math.max(0, x[1])))];
const sq = (x: Iv): Iv => (x[0] >= 0 ? mul(x, x) : x[1] <= 0 ? mul(x, x) : [0, up(Math.max(x[0] * x[0], x[1] * x[1]))]);
const TRIG = 2 ** -50;
function cosL(t: Iv): Iv {
  const [a, b] = t;
  if (!(b - a < 6) || !(Math.abs(a) <= 2 ** 40 && Math.abs(b) <= 2 ** 40)) return [-1, 1];
  let lo = Math.min(Math.cos(a), Math.cos(b)) - TRIG, hi = Math.max(Math.cos(a), Math.cos(b)) + TRIG;
  for (let k = Math.floor(a / Math.PI) - 1; k <= Math.ceil(b / Math.PI) + 1; k++) {
    const c = k * Math.PI, e = 1e-12 * Math.max(1, Math.abs(c));
    if (c + e >= a && c - e <= b) { if (k % 2 === 0) hi = 1; else lo = -1; }
  }
  return [Math.max(-1, lo), Math.min(1, hi)];
}
const sinL = (t: Iv): Iv => cosL(sub(t, iv(Math.PI / 2, Math.PI / 2)));
/** π/180 to within one ulp each way. */
const RAD: Iv = [down(Math.PI / 180), up(Math.PI / 180)];
/** Round 14's slack on stored frames and rates (legacy witnesses only). */
const SLACK = 2 ** -36;
const loose = (y: Iv): Iv => [y[0] - SLACK * Math.max(1, Math.abs(y[0])), y[1] + SLACK * Math.max(1, Math.abs(y[1]))];
/** A stored planar u grown by chain-witness.ts's SLACK, its own formula: it holds the chain checker's own u. */
const grownU = (u: readonly Iv[]): Iv[] => u.map((y) => [y[0] - CHAIN_SLACK * Math.max(1, Math.abs(y[0])), y[1] + CHAIN_SLACK * Math.max(1, Math.abs(y[1]))] as Iv);
const within = (x: Iv, y: Iv) => x[0] <= x[1] && x[0] >= y[0] && x[1] <= y[1];
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const finIv = (x: unknown): x is Iv => Array.isArray(x) && x.length === 2 && fin(x[0]) && fin(x[1]) && x[0] <= x[1];
const finQ = (q: unknown): q is Q2 => Array.isArray(q) && q.length === 2 && fin(q[0]) && fin(q[1]);
const finQ3 = (q: unknown): q is Q3 => Array.isArray(q) && q.length === 3 && fin(q[0]) && fin(q[1]) && fin(q[2]);
const meet = (a: Iv, b: Iv): Iv => [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
const nonEmpty = (x: Iv) => x[0] <= x[1];
const midOf = (x: Iv) => x[0] / 2 + x[1] / 2;
const mag = (x: Iv) => Math.max(Math.abs(x[0]), Math.abs(x[1]));

// --- the witness, restated ------------------------------------------------------------------------------------
type Driver = { id: string; kind: "slew" | "tilt" | "traverse"; at?: readonly number[]; axis?: readonly number[]; from: number; to: number };
type Plane = { origin: Q3; x: Q3; y: Q3 };
type Piece = { foot: readonly Q2[]; band: Iv };
type Body = { link: string; hang?: Q2; pieces: readonly Piece[] };
type Cell = { from: number; to: number; seg: number; sep: readonly { axis: Q3 }[]; rate: readonly Iv[] };
type Contact = { from: number; to: number; seg: number; body: number; link: string; piece: number; obstacle: string; opiece: number; point: Q3; at: Record<string, Iv>; local: Q2 };
interface Travel {
  chain: CheckerChain; driver: { joint: string; unit: string; from: number; to: number }; carrier: { drivers: readonly Driver[]; plane: Plane };
  state: string; certifiedTo: number; halt?: { reason: string; detail: string }; segments: readonly CheckerSegment[];
  frames: readonly { A: readonly Iv[]; b: readonly Iv[] }[]; rates: readonly (readonly Iv[])[];
  reference?: { at: number; poses: Record<string, { x: number; y: number; deg: number }>; frame: { A: readonly number[]; b: readonly number[] } };
  precond?: readonly (readonly (readonly number[])[] | null)[];
}
interface Claims {
  bodies: readonly Body[]; obstacles: readonly { id: string; pieces: readonly Piece[] }[];
  cells: readonly Cell[]; clearTo: number; contact: Contact | null; verdict: string; stop: unknown; form: unknown;
}
export interface CarriedWitnessIn { schema: string; kind: string; travel: Travel; travelDigest: string; obstacles: Claims; obstacleDigest?: string; storedDigest?: string; assumes: unknown; arithmetic: unknown; digest: string }

const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
/** Stored paths (spatial-schema.ts): the proof's layout, numbers that come through engine trig, free text that may quote them. */
export const CARRIED_TRAVEL_STORED: readonly string[] = ["segments", "frames", "rates", "reference.poses", "reference.frame", "precond", "halt.detail"];
export const CARRIED_OBSTACLES_STORED: readonly string[] = ["cells", "contact.from", "contact.to", "contact.seg", "contact.point", "contact.at", "contact.local", "stop.detail"];
function declaredView(v: unknown, stored: readonly string[], p = ""): unknown {
  if (Array.isArray(v)) return v.map((x) => declaredView(x, stored, `${p}[]`));
  if (v !== null && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) { const q = p ? `${p}.${k}` : k; if (!stored.includes(q)) o[k] = declaredView(x, stored, q); }
    return o;
  }
  return v;
}
/** The four digests of a `mutiny.spatial/2` carried witness, from the witness as written (its own digests ignored). */
export function carriedSeals(w: { travel: unknown; obstacles: unknown; digest?: unknown; storedDigest?: unknown }): { travelDigest: string; obstacleDigest: string; storedDigest: string; digest: string } {
  const { digest: _d, storedDigest: _s, ...body } = w;
  const { travel: _t, obstacles: _o, ...head } = body;
  return { travelDigest: sha(declaredView(w.travel, CARRIED_TRAVEL_STORED)), obstacleDigest: sha(declaredView(w.obstacles, CARRIED_OBSTACLES_STORED)), storedDigest: sha(body), digest: sha(head) };
}
/** A carried witness with every digest written afresh. */
export function sealCarried<W extends { travel: unknown; obstacles: unknown }>(w: W): W & { travelDigest: string; obstacleDigest: string; storedDigest: string; digest: string } {
  const a = carriedSeals(w), x = { ...w, travelDigest: a.travelDigest, obstacleDigest: a.obstacleDigest }, b = carriedSeals(x);
  return { ...x, storedDigest: b.storedDigest, digest: b.digest };
}
function allFinite(v: unknown): boolean {
  if (typeof v === "number") return Number.isFinite(v);
  if (Array.isArray(v)) return v.every(allFinite);
  if (v && typeof v === "object") return Object.values(v).every(allFinite);
  return true;
}

// --- the planar R and P rows ------------------------------------------------------------------------------------
interface Rows { n: number; moving: string[]; index: Map<string, number>; w: number[]; at(u: readonly Iv[], t: Iv): { F: Iv[]; J: Iv[][]; Ft: Iv[] } }
function rowsOf(ch: CheckerChain): Rows | null {
  const c = ch as unknown as { ground: string; links: readonly { id: string }[]; joints: readonly any[]; drivers?: readonly { joint: string; from: number; to: number }[]; couplings?: readonly unknown[]; legs?: readonly unknown[] };
  const ds = c.drivers;
  if (!Array.isArray(ds) || !ds.length || c.couplings?.length || c.legs?.length || !Array.isArray(c.joints) || c.joints.some((j) => j?.kind !== "R" && j?.kind !== "P")) return null;
  const moving = c.links.map((l) => l.id).filter((id) => id !== c.ground);
  const index = new Map(moving.map((id, k) => [id, k]));
  const n = 3 * moving.length;
  if (2 * c.joints.length + ds.length !== n) return null;
  let L = 1;
  for (const j of c.joints) for (const p of j.kind === "R" ? [j.at.a, j.at.b] : [j.line.at, j.point]) { if (!finQ(p)) return null; L = Math.max(L, Math.abs(p[0]), Math.abs(p[1])); }
  const w = Array.from({ length: n }, (_, i) => (i % 3 === 2 ? 1 : L));
  return {
    n, moving, index, w,
    at(u, t) {
      const F: Iv[] = [], J: Iv[][] = [], Ft: Iv[] = [];
      const row = () => { const r = Array<Iv>(n).fill(Z); J.push(r); Ft.push(Z); return r; };
      const pose = (id: string) => { const k = index.get(id); if (k === undefined) return null; const f = u[3 * k + 2]!; return { k, x: u[3 * k]!, y: u[3 * k + 1]!, f, c: cosL(f), s: sinL(f) }; };
      const pt = (id: string, p: Q2) => {
        const o = pose(id);
        if (!o) return { X: P(p[0]), Y: P(p[1]), dX: Z, dY: Z, k: -1 };
        const a = mul(o.c, P(p[0])), b = mul(o.s, P(p[1])), e = mul(o.s, P(p[0])), g = mul(o.c, P(p[1]));
        return { X: add(o.x, sub(a, b)), Y: add(o.y, add(e, g)), dX: neg(add(e, g)), dY: sub(a, b), k: o.k };
      };
      const phi = (id: string) => pose(id)?.f ?? Z;
      const put = (r: Iv[], k: number, s: number, v: Iv) => { if (k >= 0) r[3 * k + s] = add(r[3 * k + s]!, v); };
      for (const j of c.joints) {
        const dv = ds.find((d) => d.joint === j.id);
        const span = dv ? sub(P(dv.to), P(dv.from)) : Z, target = dv ? add(P(dv.from), mul(t, span)) : null;
        const ka = index.get(j.a) ?? -1, kb = index.get(j.b) ?? -1, rel = sub(phi(j.b), phi(j.a));
        if (j.kind === "R") {
          const A = pt(j.a, j.at.a), B = pt(j.b, j.at.b);
          let r = row(); F.push(sub(A.X, B.X)); put(r, ka, 0, P(1)); put(r, ka, 2, A.dX); put(r, kb, 0, P(-1)); put(r, kb, 2, neg(B.dX));
          r = row(); F.push(sub(A.Y, B.Y)); put(r, ka, 1, P(1)); put(r, ka, 2, A.dY); put(r, kb, 1, P(-1)); put(r, kb, 2, neg(B.dY));
          if (target) { r = row(); F.push(sub(rel, mul(target, RAD))); put(r, kb, 2, P(1)); put(r, ka, 2, P(-1)); Ft[Ft.length - 1] = neg(mul(span, RAD)); }
        } else {
          if (!finQ(j.line.dir) || (j.line.dir[0] === 0 && j.line.dir[1] === 0)) return { F: [], J: [], Ft: [] };
          const il = inv(sqrtL(add(sq(P(j.line.dir[0])), sq(P(j.line.dir[1]))))), d0 = mul(P(j.line.dir[0]), il), d1 = mul(P(j.line.dir[1]), il);
          const oa = pose(j.a), ca = oa?.c ?? P(1), sa = oa?.s ?? Z;
          const dx = sub(mul(ca, d0), mul(sa, d1)), dy = add(mul(sa, d0), mul(ca, d1));
          const Q = pt(j.a, j.line.at), Pp = pt(j.b, j.point), vx = sub(Pp.X, Q.X), vy = sub(Pp.Y, Q.Y);
          let r = row(); F.push(sub(mul(dx, vy), mul(dy, vx)));
          put(r, ka, 0, dy); put(r, ka, 1, neg(dx)); put(r, ka, 2, sub(sub(mul(dy, Q.dX), mul(dx, Q.dY)), add(mul(dx, vx), mul(dy, vy))));
          put(r, kb, 0, neg(dy)); put(r, kb, 1, dx); put(r, kb, 2, sub(mul(dx, Pp.dY), mul(dy, Pp.dX)));
          r = row(); F.push(sub(rel, mul(P(fin(j.angleDeg) ? j.angleDeg : 0), RAD))); put(r, kb, 2, P(1)); put(r, ka, 2, P(-1));
          if (target) {
            r = row(); F.push(sub(add(mul(dx, vx), mul(dy, vy)), target));
            put(r, ka, 0, neg(dx)); put(r, ka, 1, neg(dy)); put(r, ka, 2, sub(sub(mul(dx, vy), mul(dy, vx)), add(mul(dx, Q.dX), mul(dy, Q.dY))));
            put(r, kb, 0, dx); put(r, kb, 1, dy); put(r, kb, 2, add(mul(dx, Pp.dX), mul(dy, Pp.dY)));
            Ft[Ft.length - 1] = neg(span);
          }
        }
      }
      return { F, J, Ft };
    },
  };
}
function invert(M: readonly (readonly number[])[]): number[][] | null {
  const n = M.length, A = M.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r;
    if (!(Math.abs(A[p]![c]!) > 1e-300)) return null;
    [A[c], A[p]] = [A[p]!, A[c]!];
    const d = A[c]![c]!;
    for (let k = 0; k < 2 * n; k++) A[c]![k]! /= d;
    for (let r = 0; r < n; r++) { if (r === c) continue; const f = A[r]![c]!; if (f !== 0) for (let k = 0; k < 2 * n; k++) A[r]![k]! -= f * A[c]![k]!; }
  }
  return A.map((r) => r.slice(n));
}
/** Every root in B at the point t lies in B ∩ K(B) (Krawczyk), passes times. Null: no root in B. */
function contract(R: Rows, K: readonly Iv[], t: number): Iv[] | null {
  let B = [...K];
  for (let it = 0; it < 4; it++) {
    const m = B.map(midOf), Fm = R.at(m.map(P), P(t)).F, JB = R.at(B, P(t)).J;
    const Y = invert(JB.map((r) => r.map(midOf)));
    if (!Y) return B;
    const N: Iv[] = [];
    for (let i = 0; i < R.n; i++) {
      let acc = P(m[i]!);
      for (let j = 0; j < R.n; j++) acc = sub(acc, mul(P(Y[i]![j]!), Fm[j]!));
      for (let j = 0; j < R.n; j++) {
        let e = P(i === j ? 1 : 0);
        for (let l = 0; l < R.n; l++) e = sub(e, mul(P(Y[i]![l]!), JB[l]![j]!));
        acc = add(acc, mul(e, sub(B[j]!, P(m[j]!))));
      }
      const x = meet(B[i]!, acc);
      if (!nonEmpty(x)) return null;
      N.push(x);
    }
    B = N;
  }
  return B;
}
/** du/dt over U and T, from J·u′ = −F_t, as a fixed point with Y (stored or the checker's own). */
function rate(R: Rows, U: readonly Iv[], T: Iv, Yin: readonly (readonly number[])[] | null): Iv[] | null {
  const { J, Ft } = R.at(U, T), n = R.n;
  const Y = Yin ?? invert(J.map((r) => r.map(midOf)));
  if (!Y || Y.length !== n) return null;
  const z: Iv[] = [], E: Iv[][] = [];
  for (let i = 0; i < n; i++) {
    let acc = Z;
    for (let j = 0; j < n; j++) acc = sub(acc, mul(P(Y[i]![j]!), Ft[j]!));
    z.push(acc);
    E.push(Array.from({ length: n }, (_, j) => { let e = P(i === j ? 1 : 0); for (let l = 0; l < n; l++) e = sub(e, mul(P(Y[i]![l]!), J[l]![j]!)); return e; }));
  }
  const w = R.w;
  let rho = 0;
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < n; j++) s = up(s + up((mag(E[i]![j]!) * w[j]!) / w[i]!)); rho = Math.max(rho, s); }
  if (!(rho < 1)) return null;
  let zmax = 0;
  for (let i = 0; i < n; i++) zmax = Math.max(zmax, up(mag(z[i]!) / w[i]!));
  const r0 = up(zmax / down(1 - rho)) * (1 + 1e-9);
  let V: Iv[] = w.map((wi) => [-up(r0 * wi), up(r0 * wi)] as Iv);
  for (let pass = 0; pass < 6; pass++) {
    V = V.map((v, i) => { let acc = z[i]!; for (let j = 0; j < n; j++) acc = add(acc, mul(E[i]![j]!, V[j]!)); return meet(v, acc); });
    if (!V.every(nonEmpty)) return null;
  }
  return V;
}

// --- the carrier ------------------------------------------------------------------------------------------------
interface TD { v: Iv; d: Iv }
const tc = (v: Iv): TD => ({ v, d: Z });
const tA = (a: TD, b: TD): TD => ({ v: add(a.v, b.v), d: add(a.d, b.d) });
const tS = (a: TD, b: TD): TD => ({ v: sub(a.v, b.v), d: sub(a.d, b.d) });
const tM = (a: TD, b: TD): TD => ({ v: mul(a.v, b.v), d: add(mul(a.v, b.d), mul(a.d, b.v)) });
const tK = (k: Iv, a: TD): TD => ({ v: mul(k, a.v), d: mul(k, a.d) });
const unit3 = (a: readonly number[]): Iv[] => { const r = inv(sqrtL(add(add(sq(P(a[0]!)), sq(P(a[1]!))), sq(P(a[2]!))))); return [0, 1, 2].map((i) => mul(P(a[i]!), r)); };
function driverOk(d: Driver): boolean {
  if (!d || typeof d.id !== "string" || !fin(d.from) || !fin(d.to)) return false;
  if (d.kind === "slew") return finQ(d.at) && d.axis === undefined;
  if (d.kind === "tilt") return finQ3(d.axis) && d.axis[2] === 0 && (d.axis[0] !== 0 || d.axis[1] !== 0) && finQ3(d.at);
  if (d.kind === "traverse") return finQ3(d.axis) && (d.axis[0] !== 0 || d.axis[1] !== 0 || d.axis[2] !== 0) && d.at === undefined;
  return false;
}
/** The frame over T, composed innermost first: world = D1(D2(…Dn(v))). */
function frameOf(ds: readonly Driver[], T: Iv): { A: TD[]; b: TD[] } {
  const one = tc(P(1)), zero = tc(Z);
  let A: TD[] = [one, zero, zero, zero, one, zero, zero, zero, one], b: TD[] = [zero, zero, zero];
  for (let k = ds.length - 1; k >= 0; k--) {
    const d = ds[k]!, span = sub(P(d.to), P(d.from)), q: TD = { v: add(P(d.from), mul(T, span)), d: span };
    if (d.kind === "traverse") { const a = unit3(d.axis!); b = b.map((x, i) => tA(x, tK(a[i]!, q))); continue; }
    const al = tK(RAD, q), cv = cosL(al.v), sv = sinL(al.v);
    const c: TD = { v: cv, d: mul(neg(sv), al.d) }, s: TD = { v: sv, d: mul(cv, al.d) };
    let R: TD[];
    if (d.kind === "slew") R = [c, { v: neg(s.v), d: neg(s.d) }, zero, s, c, zero, zero, zero, one];
    else {
      const a = unit3(d.axis!), omc: TD = { v: sub(P(1), c.v), d: neg(c.d) };
      R = [];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        if (i === j) { const aa = sq(a[i]!); R.push(tA(tc(aa), tK(sub(P(1), aa), c))); continue; }
        const kk = 3 - i - j, e = (j - i + 3) % 3 === 1 ? 1 : -1;
        R.push(tS(tK(mul(a[i]!, a[j]!), omc), tK(mul(P(e), a[kk]!), s)));
      }
    }
    const at: TD[] = d.kind === "slew" ? [tc(P(d.at![0]!)), tc(P(d.at![1]!)), zero] : d.at!.map((x) => tc(P(x)));
    const RA: TD[] = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) RA.push(tA(tA(tM(R[3 * i]!, A[j]!), tM(R[3 * i + 1]!, A[3 + j]!)), tM(R[3 * i + 2]!, A[6 + j]!)));
    const bc = b.map((x, i) => tS(x, at[i]!));
    b = [0, 1, 2].map((i) => tA(tA(tA(tM(R[3 * i]!, bc[0]!), tM(R[3 * i + 1]!, bc[1]!)), tM(R[3 * i + 2]!, bc[2]!)), at[i]!));
    A = RA;
  }
  return { A, b };
}

// --- a cell ------------------------------------------------------------------------------------------------------
interface State { T: Iv; tm: number; um: Iv[]; U: Iv[]; V: Iv[]; F: { A: TD[]; b: TD[] }; Fm: { A: TD[]; b: TD[] } }
function stateOf(R: Rows, ds: readonly Driver[], K: readonly Iv[], Vseg: readonly Iv[], Y: readonly (readonly number[])[] | null, a: number, b: number): State | null {
  const T: Iv = [Math.min(a, b), Math.max(a, b)], tm = T[0] / 2 + T[1] / 2;
  const um = contract(R, K, tm);
  if (!um) return null;
  const dt = sub(T, P(tm));
  const U = K.map((k, i) => { const x = meet(k, add(um[i]!, mul(Vseg[i]!, dt))); return nonEmpty(x) ? x : k; });
  const r = rate(R, U, T, Y);
  const V = r ? r.map((v, i) => { const x = meet(v, Vseg[i]!); return nonEmpty(x) ? x : Vseg[i]!; }) : [...Vseg];
  return { T, tm, um, U, V, F: frameOf(ds, T), Fm: frameOf(ds, P(tm)) };
}
type PlaneI = { o: Iv[]; x: Iv[]; y: Iv[]; nz: Iv[] };
function planeOf(p: Plane): PlaneI {
  const x = p.x.map(P), y = p.y.map(P);
  return { o: p.origin.map(P), x, y, nz: [sub(mul(x[1]!, y[2]!), mul(x[2]!, y[1]!)), sub(mul(x[2]!, y[0]!), mul(x[0]!, y[2]!)), sub(mul(x[0]!, y[1]!), mul(x[1]!, y[0]!))] };
}
/** A body point's plane coordinates over the cell (forward mode in t) and at t_m. */
function planar(R: Rows, st: State, body: Body, l: Q2) {
  const k = R.index.get(body.link)!;
  const x: TD = { v: st.U[3 * k]!, d: st.V[3 * k]! }, y: TD = { v: st.U[3 * k + 1]!, d: st.V[3 * k + 1]! }, f: TD = { v: st.U[3 * k + 2]!, d: st.V[3 * k + 2]! };
  const cv = cosL(f.v), sv = sinL(f.v), c: TD = { v: cv, d: mul(neg(sv), f.d) }, s: TD = { v: sv, d: mul(cv, f.d) };
  const cm = cosL(st.um[3 * k + 2]!), sm = sinL(st.um[3 * k + 2]!);
  const p = body.hang ?? l, off = body.hang ? l : ([0, 0] as Q2);
  return {
    X: tA(tA(x, tS(tK(P(p[0]), c), tK(P(p[1]), s))), tc(P(off[0]))),
    Y: tA(tA(y, tA(tK(P(p[0]), s), tK(P(p[1]), c))), tc(P(off[1]))),
    Xm: add(add(st.um[3 * k]!, sub(mul(P(p[0]), cm), mul(P(p[1]), sm))), P(off[0])),
    Ym: add(add(st.um[3 * k + 1]!, add(mul(P(p[0]), sm), mul(P(p[1]), cm))), P(off[1])),
  };
}
/** n·p over the cell: the centred form about t_m ∩ the natural form. */
function proj(st: State, pl: PlaneI, n: Q3) {
  const N = n.map(P);
  const m = [0, 1, 2].map((i) => tA(tA(tK(N[0]!, st.F.A[i]!), tK(N[1]!, st.F.A[3 + i]!)), tK(N[2]!, st.F.A[6 + i]!)));
  const nb = tA(tA(tK(N[0]!, st.F.b[0]!), tK(N[1]!, st.F.b[1]!)), tK(N[2]!, st.F.b[2]!));
  const mm = [0, 1, 2].map((i) => add(add(mul(N[0]!, st.Fm.A[i]!.v), mul(N[1]!, st.Fm.A[3 + i]!.v)), mul(N[2]!, st.Fm.A[6 + i]!.v)));
  const nbm = add(add(mul(N[0]!, st.Fm.b[0]!.v), mul(N[1]!, st.Fm.b[1]!.v)), mul(N[2]!, st.Fm.b[2]!.v));
  const dT = (u: readonly Iv[]) => tA(tA(tK(u[0]!, m[0]!), tK(u[1]!, m[1]!)), tK(u[2]!, m[2]!));
  const dM = (u: readonly Iv[]) => add(add(mul(u[0]!, mm[0]!), mul(u[1]!, mm[1]!)), mul(u[2]!, mm[2]!));
  const G0 = tA(dT(pl.o), nb), Gx = dT(pl.x), Gy = dT(pl.y), Gn = dT(pl.nz);
  const G0m = add(dM(pl.o), nbm), Gxm = dM(pl.x), Gym = dM(pl.y), Gnm = dM(pl.nz), dt = sub(st.T, P(st.tm));
  return (g: ReturnType<typeof planar>, w: number): Iv => {
    const f = tA(tA(tA(G0, tM(g.X, Gx)), tM(g.Y, Gy)), tK(P(w), Gn));
    const c = add(add(add(add(G0m, mul(g.Xm, Gxm)), mul(g.Ym, Gym)), mul(P(w), Gnm)), mul(f.d, dt));
    const r = meet(f.v, c);
    return nonEmpty(r) ? r : f.v;
  };
}
function hull(pts: readonly Q2[]): Q2[] {
  const s = [...pts].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cr = (o: Q2, a: Q2, b: Q2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Q2[]) => { const h: Q2[] = []; for (const p of list) { while (h.length >= 2 && cr(h[h.length - 2]!, h[h.length - 1]!, p) <= 0) h.pop(); h.push(p); } return h.slice(0, -1); };
  return [...half(s), ...half([...s].reverse())];
}
const orient = (a: readonly [Iv, Iv], b: readonly [Iv, Iv], p: readonly [Iv, Iv]) => sub(mul(sub(b[0], a[0]), sub(p[1], a[1])), mul(sub(b[1], a[1]), sub(p[0], a[0])));
const ex = (q: Q2): [Iv, Iv] => [P(q[0]), P(q[1])];
/** Strictly left of every edge of a closed chain of the set's points: inside the hull (sound for a float hull). */
const strictlyIn = (h: readonly Q2[], p: readonly [Iv, Iv]) => h.length >= 3 && h.every((q, i) => orient(ex(q), ex(h[(i + 1) % h.length]!), p)[0] > 0);
/** A world point carried back into a body piece's own coordinates over the cell. */
function local(R: Rows, st: State, pl: PlaneI, body: Body, q: Q3): { l0: Iv; l1: Iv; W: Iv } | null {
  const A = st.F.A.map((x) => x.v), b = st.F.b.map((x) => x.v), r = [0, 1, 2].map((i) => sub(P(q[i]!), b[i]!));
  const v = [0, 1, 2].map((j) => add(add(mul(A[j]!, r[0]!), mul(A[3 + j]!, r[1]!)), mul(A[6 + j]!, r[2]!)));
  const d = v.map((x, i) => sub(x, pl.o[i]!));
  const crs = (a: readonly Iv[], c: readonly Iv[]) => [sub(mul(a[1]!, c[2]!), mul(a[2]!, c[1]!)), sub(mul(a[2]!, c[0]!), mul(a[0]!, c[2]!)), sub(mul(a[0]!, c[1]!), mul(a[1]!, c[0]!))];
  const dt = (a: readonly Iv[], c: readonly Iv[]) => add(add(mul(a[0]!, c[0]!), mul(a[1]!, c[1]!)), mul(a[2]!, c[2]!));
  const id = inv(dt(pl.x, crs(pl.y, pl.nz)));
  if (!fin(id[0]) || !fin(id[1])) return null;
  const X = mul(dt(d, crs(pl.y, pl.nz)), id), Y = mul(dt(pl.x, crs(d, pl.nz)), id), W = mul(dt(pl.x, crs(pl.y, d)), id);
  const k = R.index.get(body.link)!, c = cosL(st.U[3 * k + 2]!), s = sinL(st.U[3 * k + 2]!), x = st.U[3 * k]!, y = st.U[3 * k + 1]!;
  if (body.hang) return { l0: sub(X, add(x, sub(mul(c, P(body.hang[0])), mul(s, P(body.hang[1]))))), l1: sub(Y, add(y, add(mul(s, P(body.hang[0])), mul(c, P(body.hang[1]))))), W };
  const dx = sub(X, x), dy = sub(Y, y);
  return { l0: add(mul(c, dx), mul(s, dy)), l1: sub(mul(c, dy), mul(s, dx)), W };
}

const reject = (reason: CarriedFault, detail?: string): CarriedCheck => ({ status: "rejected", reason, ...(detail ? { detail } : {}) });
const pieceOk = (p: Piece | undefined) => !!p && Array.isArray(p.foot) && p.foot.length >= 3 && p.foot.every(finQ) && finIv(p.band) && p.band[0] < p.band[1];
const span = (a: number, b: number): Iv => [Math.min(a, b), Math.max(a, b)];

/** Re-check a carried-plane witness. */
export function checkCarriedWitness(w: CarriedWitnessIn): CarriedCheck {
  if ((w?.schema !== "mutiny.spatial/2" && w?.schema !== "mutiny.spatial/1") || w.kind !== "carried" || !w.travel || !w.obstacles) return reject("schema");
  if (!allFinite(w)) return reject("digest", "a number is not finite");
  const t = w.travel, legacy = w.schema === "mutiny.spatial/1" ? "legacy schema: mutiny.spatial/1 (round 14: digests over engine trig, stored numbers unwidened)" : undefined;
  if (!legacy) {
    const s = carriedSeals(w);
    if (s.travelDigest !== w.travelDigest) return reject("travel-digest");
    if (s.obstacleDigest !== w.obstacleDigest) return reject("obstacle-digest");
    if (s.storedDigest !== w.storedDigest) return reject("stored-digest");
    if (s.digest !== w.digest) return reject("digest");
  } else {
    const { digest, ...body } = w;
    if (sha(body) !== digest) return reject("digest");
    if (sha(t) !== w.travelDigest) return reject("travel-digest");
  }
  /** A stored enclosure confirmed: it holds the checker's own exactly (round 14's within 2^-36). */
  const held = (own: Iv, stored: Iv) => within(own, legacy ? loose(stored) : stored);

  // 2. The planar travel.
  const ch = t.chain, drv = t.driver;
  if (!ch || !drv || drv.unit !== "t" || !Array.isArray(t.segments) || !fin(drv.from) || !fin(drv.to) || !(drv.from >= 0 && drv.from <= 1 && drv.to >= 0 && drv.to <= 1)) return reject("travel", "malformed");
  const R = rowsOf(ch);
  if (!R) {
    if (t.segments.length || t.state !== "halted" || t.halt?.reason !== "carried-unsupported") return reject("travel", "the chain is not one the carried tier proves");
  }
  const v = checkChainWitness(ch, drv, t.segments);
  if (!v.ok) return reject("travel", `${v.reason} at segment ${v.segment}`);
  const T1 = t.segments.length ? v.to : drv.from;
  if (T1 !== t.certifiedTo || (t.state === "certified") !== (T1 === drv.to && !!R) || (t.state !== "certified" && t.state !== "halted") || (t.state === "halted") !== (t.halt !== undefined))
    return reject("range");

  // 3. The carrier, the frames and the rates.
  const cr = t.carrier;
  if (!cr || !Array.isArray(cr.drivers) || !cr.drivers.every(driverOk) || new Set(cr.drivers.map((d) => d.id)).size !== cr.drivers.length) return reject("carrier", "drivers");
  const pl0 = cr.plane;
  if (!pl0 || !finQ3(pl0.origin) || !finQ3(pl0.x) || !finQ3(pl0.y)) return reject("carrier", "plane");
  const pl = planeOf(pl0);
  if (pl.nz.every((x) => x[0] <= 0 && x[1] >= 0)) return reject("carrier", "the plane's axes are parallel");
  const nSeg = t.segments.length;
  if (!Array.isArray(t.frames) || t.frames.length !== nSeg || !Array.isArray(t.rates) || t.rates.length !== nSeg) return reject("frame", "one frame and one rate per segment");
  if (t.precond !== undefined && (!Array.isArray(t.precond) || t.precond.length !== nSeg)) return reject("precond");
  const Ys: (readonly (readonly number[])[] | null)[] = [], Vs: Iv[][] = [];
  for (const [k, seg] of t.segments.entries()) {
    const T = span(seg.from, seg.to), F = frameOf(cr.drivers, T), st = t.frames[k];
    if (!st || !Array.isArray(st.A) || st.A.length !== 9 || !Array.isArray(st.b) || st.b.length !== 3 || !st.A.every(finIv) || !st.b.every(finIv)) return reject("frame", `segment ${k}`);
    for (let i = 0; i < 9; i++) if (!held(F.A[i]!.v, st.A[i]!)) return reject("frame", `segment ${k}: A[${i}]`);
    for (let i = 0; i < 3; i++) if (!held(F.b[i]!.v, st.b[i]!)) return reject("frame", `segment ${k}: b[${i}]`);
    const y = t.precond?.[k] ?? null;
    if (y !== null && (!Array.isArray(y) || y.length !== R!.n || !y.every((row) => Array.isArray(row) && row.length === R!.n && row.every(fin)))) return reject("precond", `segment ${k}`);
    const V = rate(R!, grownU(seg.u as Iv[]), T, y);
    if (!V) return reject(y ? "precond" : "rate", `segment ${k}: du/dt not enclosed${y ? " with the stored Y" : ""}`);
    const sr = t.rates[k];
    if (!Array.isArray(sr) || sr.length !== R!.n || !sr.every(finIv) || !V.every((x, i) => held(x, sr[i]!))) return reject("rate", `segment ${k}`);
    Ys.push(y); Vs.push(V);
  }

  // 4. Reference pose.
  if (t.reference !== undefined) {
    const r = t.reference, seg0 = t.segments[0];
    if (!seg0 || r.at !== drv.from || !r.poses || !r.frame || !Array.isArray(r.frame.A) || r.frame.A.length !== 9 || !Array.isArray(r.frame.b) || r.frame.b.length !== 3) return reject("reference");
    const um = contract(R!, grownU(seg0.u as Iv[]), drv.from);
    if (!um) return reject("reference", "no root at the start");
    const tol = (x: Iv): Iv => { const e = 1e-9 * Math.max(1, Math.abs(x[0]), Math.abs(x[1])); return [x[0] - e, x[1] + e]; };
    for (const [k, id] of R!.moving.entries()) {
      const p = r.poses[id];
      if (!p || !fin(p.x) || !fin(p.y) || !fin(p.deg)) return reject("reference", id);
      if (!within(P(p.x), tol(um[3 * k]!)) || !within(P(p.y), tol(um[3 * k + 1]!)) || !within(mul(P(p.deg), RAD), tol(um[3 * k + 2]!))) return reject("reference", id);
    }
    const F0 = frameOf(cr.drivers, P(drv.from));
    if (!F0.A.every((x, i) => fin(r.frame.A[i]) && within(P(r.frame.A[i]!), tol(x.v))) || !F0.b.every((x, i) => fin(r.frame.b[i]) && within(P(r.frame.b[i]!), tol(x.v)))) return reject("reference", "frame");
  } else if (nSeg) return reject("reference", "missing");

  // 5. The obstacle claims.
  const o = w.obstacles;
  if (!Array.isArray(o.bodies) || !Array.isArray(o.obstacles) || !Array.isArray(o.cells)) return reject("scene");
  if (!o.bodies.every((b) => b && R?.index.has(b.link) && (b.hang === undefined || finQ(b.hang)) && Array.isArray(b.pieces) && b.pieces.every(pieceOk))
    || !o.obstacles.every((b) => b && typeof b.id === "string" && Array.isArray(b.pieces) && b.pieces.every(pieceOk))) {
    if (R || o.bodies.length) return reject("scene");
  }
  const pairs = o.bodies.flatMap((b, bi) => b.pieces.flatMap((bp: Piece, piece: number) => o.obstacles.flatMap((ob) => ob.pieces.map((op, opiece) => ({ bi, b, piece, bp, obstacle: ob.id, opiece, op })))));
  const dir = Math.sign(drv.to - drv.from);
  let at = drv.from, kk = 0;
  for (const [i, c] of o.cells.entries()) {
    if (!R || !c || !fin(c.from) || !fin(c.to) || !Number.isInteger(c.seg) || !Array.isArray(c.sep) || c.sep.length !== pairs.length || !Array.isArray(c.rate) || c.rate.length !== R.n || !c.rate.every(finIv))
      return reject("cells", `cell ${i}`);
    if (c.from !== at || dir === 0 || Math.sign(c.to - c.from) !== dir || c.seg < kk) return reject("cells", `cell ${i}: not contiguous`);
    const seg = t.segments[c.seg];
    if (!seg || Math.min(c.from, c.to) < Math.min(seg.from, seg.to) || Math.max(c.from, c.to) > Math.max(seg.from, seg.to)) return reject("cells", `cell ${i}: outside its segment`);
    kk = c.seg; at = c.to;
    const st = stateOf(R, cr.drivers, grownU(seg.u as Iv[]), Vs[c.seg]!, Ys[c.seg]!, c.from, c.to);
    if (!st) return reject("cells", `cell ${i}: no root at its middle`);
    if (!st.V.every((x, j) => held(x, c.rate[j]!))) return reject("rate", `cell ${i}: du/dt`);
    for (const [p, pr] of pairs.entries()) {
      const n = c.sep[p]?.axis;
      if (!finQ3(n) || (n[0] === 0 && n[1] === 0 && n[2] === 0)) return reject("separator", `cell ${i}, pair ${p}: no axis`);
      const N = n.map(P);
      let loB = Infinity, hiA = -Infinity;
      for (const q of pr.op.foot) for (const z of pr.op.band) loB = Math.min(loB, add(add(mul(N[0]!, P(q[0])), mul(N[1]!, P(q[1]))), mul(N[2]!, P(z)))[0]);
      const f = proj(st, pl, n);
      for (const l of pr.bp.foot) { const g = planar(R, st, pr.b, l); for (const wv of pr.bp.band) hiA = Math.max(hiA, f(g, wv)[1]); }
      if (!(hiA < loB)) return reject("separator", `cell ${i}, body ${pr.bi}.${pr.piece} / ${pr.obstacle}.${pr.opiece}`);
    }
  }
  if (o.clearTo !== at) return reject("cells", "clearTo is not where the cells end");

  let contact: Extract<CarriedCheck, { status: "ok" }>["contact"] = null;
  if (o.contact !== null) {
    const c = o.contact;
    if (!R || !c || !fin(c.from) || !fin(c.to) || !Number.isInteger(c.seg) || !finQ3(c.point) || !finQ(c.local) || !c.at || typeof c.at !== "object") return reject("contact", "malformed");
    const pr = pairs.find((x) => x.bi === c.body && x.b.link === c.link && x.piece === c.piece && x.obstacle === c.obstacle && x.opiece === c.opiece);
    if (!pr) return reject("contact", "no such pair");
    const seg = t.segments[c.seg];
    if (!seg || dir === 0 || Math.sign(c.to - c.from) !== dir || (c.from - at) * dir < 0 || Math.min(c.from, c.to) < Math.min(seg.from, seg.to) || Math.max(c.from, c.to) > Math.max(seg.from, seg.to))
      return reject("contact", "outside the certified travel or before the clear prefix");
    const st = stateOf(R, cr.drivers, grownU(seg.u as Iv[]), Vs[c.seg]!, Ys[c.seg]!, c.from, c.to);
    if (!st) return reject("contact", "no root at its middle");
    const q = c.point;
    if (!(q[2] > pr.op.band[0] && q[2] < pr.op.band[1]) || !strictlyIn(hull(pr.op.foot), ex([q[0], q[1]]))) return reject("contact", "the point is not inside the obstacle");
    const l = local(R, st, pl, pr.b, q);
    if (!l || !(l.W[0] > pr.bp.band[0] && l.W[1] < pr.bp.band[1]) || !strictlyIn(hull(pr.bp.foot), [l.l0, l.l1])) return reject("contact", "the point is not inside the body piece over the whole cell");
    // Where: each driver's value over the cell; the point in the piece's coordinates.
    const T = span(c.from, c.to), drivers: Record<string, Iv> = {};
    for (const d of cr.drivers) drivers[d.id] = add(P(d.from), mul(T, sub(P(d.to), P(d.from))));
    for (const d of (ch as unknown as { drivers: readonly { joint: string; from: number; to: number }[] }).drivers) drivers[d.joint] = add(P(d.from), mul(T, sub(P(d.to), P(d.from))));
    if (Object.keys(c.at).length !== Object.keys(drivers).length || !Object.entries(drivers).every(([id, x]) => finIv(c.at[id]) && held(x, c.at[id]!))) return reject("contact", "where: the drivers' values");
    const tol = 1e-6 * Math.max(1, ...R.w);
    if (!(c.local[0] >= l.l0[0] - tol && c.local[0] <= l.l0[1] + tol && c.local[1] >= l.l1[0] - tol && c.local[1] <= l.l1[1] + tol)) return reject("contact", "where: the point on the piece");
    contact = { at: T, body: c.body, link: c.link, obstacle: c.obstacle, drivers, local: [l.l0, l.l1] };
  }

  // 6. The verdict, re-derived.
  const verdict = contact ? "blocked" : T1 === drv.to && at === drv.to && !!R ? "clear" : "not_proven";
  if (o.verdict !== verdict) return reject("verdict", `stated ${o.verdict}, re-derived ${verdict}`);
  return { status: "ok", verdict, verified: { travel: [drv.from, T1], clear: [drv.from, at] }, contact, cells: o.cells.length, pairs: pairs.length, ...(legacy ? { legacy } : {}) };
}
