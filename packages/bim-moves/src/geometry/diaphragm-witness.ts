// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for diaphragm answers (diaphragm.ts, diaphragm-regulator.ts; witness `mutiny.diaphragm/1`).
 *
 * ZERO IMPORTS. Its own interval arithmetic (each result rounded to nearest, then stepped one float outward through a
 * BigUint64Array view, as elastica-witness.ts), its own dual intervals (value plus derivatives along seeds), its own
 * Taylor jets of the axisymmetric von Kármán plate, its own monotone enclosure of a declared curve. It never searches:
 * it reads the stored cells (boxes X, midpoints m, preconditioners Y) and verifies, in its own arithmetic:
 *
 *  1. The fixture: every declared band is a finite [lo, hi]; the gates (thin plate t/a ≤ the declared limit, a flat
 *     isotropic plate, never corrugated) or, for a rubber diaphragm, the declared curve's own fields.
 *  2. The tiling: the cells run from the open stop to the seat, each starting where the last stopped.
 *  3. Per metal cell, two parametric Krawczyk tests on the scaled problem (parameters ν, W0 = s/h and Fh; E and h
 *     leave the ODE; the unknown is r = 2πa²p/F, so p = r·F/(2πa²) with no λ): the outlet pressure that balances the range spring at
 *     this stroke, and the stem force that holds the bare diaphragm at this stroke, K(X; P) ⊂ int X, with the
 *     parameters in centred form (Y·∂G/∂P)(P − Pc). Multiple shooting (K segments of M steps; interior node states
 *     are unknowns too), with Lohner-style derivative propagation inside each segment. Every segment's rough box is a Picard
 *     inclusion, y0 + [0, h]·f(B) ⊂ int B, made by a fixed recipe (no search), and the Lagrange remainder is the
 *     order n+1 jet over B. Then the links: Krawczyk on each cell's own box with the stroke pinned to the shared edge
 *     lands inside the next cell's box, so the two unique roots there are one, and the balance is one continuous
 *     branch over the whole travel.
 *  4. The claims re-derived and compared (stored must equal the checker's own within 2^-30 relative): the balancing
 *     outlet pressure, the bare-diaphragm force, the effective area A = (F_spring − F_bare)/p, the slope gate, and the
 *     signed radial and hoop stresses (via strain: σ* = E·(h/a)²/(1 − ν²) times dimensionless strain combinations),
 *     combined by von Mises at the clamp and the boss edge, both faces, plus the whole-plate envelope.
 *  5. The regulator: per inlet piece, which cells are consistent with the declared flow law; existence (the open stop
 *     passes more than the demand, the seat passes none, and the branch is continuous); met / short (a witnessed
 *     corner) / not proven; the verified prefix; the rows and the verdict.
 *
 * The plate, in normalized radius ρ = r/a ∈ [β, 1] (β = b/a, the rigid boss), slope Φ = dw/dr·(a/h), stress function
 * T = ρ·N_r·a²/D, R = 1/ρ, x = ρ, V = ∫Φ dρ:
 *     Φ' = P,   P' = −R·P + R²·Φ + (Q/2)·x − Fh·R + R·T·Φ,   T' = Tp,   Tp' = −R·Tp + R²·T − c·R·Φ²,
 *     R' = −R²,   x' = 1,   V' = Φ,
 * with Q = λ·p, Fh = λ·F/(2πa²), λ = 12(1 − ν²)a⁴/(E·h⁴), c = 6(1 − ν²). Boundary conditions: at the boss Φ = 0 and
 * u = 0 (Tp = ν·T/β); at the clamp Φ = 0 and u = 0 (Tp = ν·T); and the stroke V(1) = −w0/h. These are Timoshenko and
 * Woinowsky-Krieger's axisymmetric large-deflection equations (Theory of Plates and Shells, 2nd ed., §96–97), with the
 * point-load term −F/(2πr) of the stem on the boss.
 */
type Iv = readonly [number, number];
export type DiaphragmFault = "schema" | "fixture" | "tiling" | "krawczyk" | "link" | "claims" | "curve" | "pieces" | "rows";
export type DiaphragmCheck =
  | { readonly ok: true; readonly kind: string; readonly cells: number; readonly verdict: string; readonly verified: readonly [number, number] | null; readonly rows: readonly { id: string; status: string }[] }
  | { readonly ok: false; readonly fault: DiaphragmFault; readonly detail: string };

// ---------------------------------------------------------------- own interval arithmetic
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const nextDown = (x: number) => -nextUp(-x);
const iv = (lo: number, hi: number): Iv => [nextDown(lo), nextUp(hi)];
const P0 = (x: number): Iv => [x, x];
const Z: Iv = [0, 0], ONE: Iv = [1, 1];
const add = (a: Iv, b: Iv): Iv => iv(a[0] + b[0], a[1] + b[1]);
const sub = (a: Iv, b: Iv): Iv => iv(a[0] - b[1], a[1] - b[0]);
const neg = (a: Iv): Iv => [-a[1], -a[0]];
function mul(a: Iv, b: Iv): Iv {
  if ((a[0] === 0 && a[1] === 0) || (b[0] === 0 && b[1] === 0)) return Z;
  const p0 = a[0] * b[0], p1 = a[0] * b[1], p2 = a[1] * b[0], p3 = a[1] * b[1];
  return iv(Math.min(p0, p1, p2, p3), Math.max(p0, p1, p2, p3));
}
const sc = (s: number, a: Iv): Iv => mul([s, s], a);
const dk = (a: Iv, k: number): Iv => iv(a[0] / k, a[1] / k);
function div(a: Iv, b: Iv): Iv {
  if (!(b[0] > 0 || b[1] < 0)) return [-Infinity, Infinity];
  const p = [a[0] / b[0], a[0] / b[1], a[1] / b[0], a[1] / b[1]];
  return iv(Math.min(...p), Math.max(...p));
}
const sq = (a: Iv): Iv => (a[0] >= 0 ? iv(a[0] * a[0], a[1] * a[1]) : a[1] <= 0 ? iv(a[1] * a[1], a[0] * a[0]) : [0, nextUp(Math.max(a[0] * a[0], a[1] * a[1]))]);
const sqrtC = (a: Iv): Iv => iv(Math.sqrt(Math.max(0, a[0])), Math.sqrt(Math.max(0, a[1])));
const mag = (a: Iv) => Math.max(Math.abs(a[0]), Math.abs(a[1]));
const hullI = (a: Iv, b: Iv): Iv => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
const inner = (a: Iv, b: Iv) => a[0] <= a[1] && a[0] > b[0] && a[1] < b[1];
const within = (a: Iv, b: Iv) => b[0] <= a[0] && a[1] <= b[1];
const meets = (a: Iv, b: Iv) => a[0] <= b[1] && b[0] <= a[1];
const isIv = (x: unknown): x is Iv => Array.isArray(x) && x.length === 2 && Number.isFinite(x[0]) && Number.isFinite(x[1]) && (x[0] as number) <= (x[1] as number);
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
/** π ∈ [Math.PI, Math.PI + 2^-51]. */
const PI_C: Iv = [3.141592653589793, 3.1415926535897936];
/** Stored claims carry the solver's numbers; the checker's own must agree to 2^-30 relative (same arithmetic, same order). */
const same = (a: Iv, b: Iv) => isIv(a) && Math.abs(a[0] - b[0]) <= 2 ** -30 * (1 + Math.abs(b[0])) && Math.abs(a[1] - b[1]) <= 2 ** -30 * (1 + Math.abs(b[1]));

// ---------------------------------------------------------------- dual intervals: a value and its derivatives along the seeds
export interface Dv { readonly v: Iv; readonly d: readonly Iv[] }
const dc = (v: Iv, n: number): Dv => ({ v, d: new Array<Iv>(n).fill(Z) });
const seed = (v: Iv, i: number, n: number): Dv => ({ v, d: Array.from({ length: n }, (_, j) => (j === i ? ONE : Z)) });
const dadd = (a: Dv, b: Dv): Dv => ({ v: add(a.v, b.v), d: a.d.map((x, i) => add(x, b.d[i]!)) });
const dsub = (a: Dv, b: Dv): Dv => ({ v: sub(a.v, b.v), d: a.d.map((x, i) => sub(x, b.d[i]!)) });
const dneg = (a: Dv): Dv => ({ v: neg(a.v), d: a.d.map(neg) });
const dmul = (a: Dv, b: Dv): Dv => ({ v: mul(a.v, b.v), d: a.d.map((x, i) => add(mul(x, b.v), mul(a.v, b.d[i]!))) });
const dsc = (k: number, a: Dv): Dv => ({ v: sc(k, a.v), d: a.d.map((x) => sc(k, x)) });
const dmulI = (a: Dv, k: Iv): Dv => ({ v: mul(a.v, k), d: a.d.map((x) => mul(x, k)) });
const ddk = (a: Dv, k: number): Dv => ({ v: dk(a.v, k), d: a.d.map((x) => dk(x, k)) });
function drecip(a: Dv): Dv {
  const r = div(ONE, a.v), r2 = neg(sq(r));
  return { v: r, d: a.d.map((x) => mul(x, r2)) };
}
const dhull = (a: Dv, b: Dv): Dv => ({ v: hullI(a.v, b.v), d: a.d.map((x, i) => hullI(x, b.d[i]!)) });
const dinner = (a: Dv, b: Dv) => inner(a.v, b.v) && a.d.every((x, i) => inner(x, b.d[i]!));
function dinflate(a: Dv): Dv {
  const f = (x: Iv): Iv => { const w = x[1] - x[0], e = 0.1 * w + 1e-12 * (1 + mag(x)); return iv(x[0] - e, x[1] + e); };
  return { v: f(a.v), d: a.d.map(f) };
}

// ---------------------------------------------------------------- Taylor jets of the plate
/** The state: [Φ, P, T, Tp, R, x, V] and the constants carried as states (derivative zero), so derivatives along them
 *  flow through the same jets: [Q, Fh, c, ν, w0/h]. */
export const NZ = 12;
/** Normalized Taylor coefficients (y^(k)/k!) to order n of the state. */
export function plateJets(y0: readonly Dv[], n: number): Dv[][] {
  const N = y0[0]!.d.length, Zd = dc(Z, N);
  const Y: Dv[][] = y0.map((v) => [v]);
  const [Ph, P, T, Tp, R, X, V] = Y as [Dv[], Dv[], Dv[], Dv[], Dv[], Dv[], Dv[]];
  const halfQ = dsc(0.5, y0[7]!), Fh = y0[8]!, c = y0[9]!;
  const RR: Dv[] = [], RT: Dv[] = [], RPh: Dv[] = [];
  const conv = (A: readonly Dv[], B: readonly Dv[], k: number) => { let s = Zd; for (let j = 0; j <= k; j++) s = dadd(s, dmul(A[j]!, B[k - j]!)); return s; };
  for (let k = 0; k < n; k++) {
    RR[k] = conv(R, R, k); RT[k] = conv(R, T, k); RPh[k] = conv(R, Ph, k);
    const RP = conv(R, P, k), RRPh = conv(RR, Ph, k), RTPh = conv(RT, Ph, k), RTp = conv(R, Tp, k), RRT = conv(RR, T, k), RPhPh = conv(RPh, Ph, k);
    const K = k + 1;
    Ph[K] = ddk(P[k]!, K);
    P[K] = ddk(dadd(dsub(dadd(dsub(RRPh, RP), dmul(halfQ, X[k]!)), dmul(Fh, R[k]!)), RTPh), K);
    T[K] = ddk(Tp[k]!, K);
    Tp[K] = ddk(dsub(dsub(RRT, RTp), dmul(c, RPhPh)), K);
    R[K] = ddk(dneg(RR[k]!), K);
    X[K] = k === 0 ? dc(ONE, N) : Zd;
    V[K] = ddk(Ph[k]!, K);
    for (let i = 7; i < NZ; i++) Y[i]![K] = Zd;
  }
  return Y;
}
/** One segment of interval length h: the order-n Taylor polynomial at h plus the Lagrange remainder over a rough box B
 *  that a Picard inclusion proves holds the solution on [0, h]. The recipe for B is fixed (no search). */
export function plateStep(y0: readonly Dv[], h: Iv, n: number): { y1: Dv[]; B: Dv[] } | null {
  const H: Iv = [0, h[1]];
  const f = (b: readonly Dv[]) => plateJets(b, 1).map((c) => c[1]!);
  const image = (b: readonly Dv[]) => { const fb = f(b); return y0.map((c, i) => dadd(c, dmulI(fb[i]!, H))); };
  // ε-inflation: B ← inflate(N(B)), from the hull of y0 and its first image, until N(B) ⊂ int B (at most 16 rounds).
  let B = image(y0).map((c, i) => dinflate(dhull(c, y0[i]!)));
  let ok = false;
  for (let it = 0; it < 16 && !ok; it++) {
    const Nb = image(B);
    if (Nb.every((c, i) => dinner(c, B[i]!))) ok = true;
    else B = Nb.map(dinflate);
  }
  if (!ok) return null;
  const a = plateJets(y0, n), b = plateJets(B, n + 1);
  let hp: Iv = ONE;
  for (let k = 0; k <= n; k++) hp = mul(hp, [0, h[1]]);
  const y1 = a.map((cs, i) => {
    let s = cs[n]!;
    for (let k = n - 1; k >= 0; k--) s = dadd(cs[k]!, dmulI(s, h));
    return dadd(s, dmulI(b[i]![n + 1]!, hp));
  });
  return { y1, B };
}
/** Integrate from ρ = ρ0 to ρ = 1 in M equal segments; every node kept. */
export function plateIntegrate(y0: readonly Dv[], rho0: Iv, M: number, n: number): { nodes: Dv[][]; boxes: Dv[][] } | null {
  const h = dk(sub(ONE, rho0), M), boxes: Dv[][] = [], nodes: Dv[][] = [y0.slice()];
  for (let i = 0; i < M; i++) {
    const s = plateStep(nodes[i]!, h, n);
    if (!s) return null;
    boxes.push(s.B);
    nodes.push(s.y1);
  }
  return { nodes, boxes };
}
export const DUAL = { dc, seed, dadd, dsub, dneg, dmul, dsc, dmulI, ddk, drecip, iv, add, sub, mul, sc, dk, div, sq, sqrtC, neg, PI_C, ONE, Z };

// ---------------------------------------------------------------- the annular plate problem
/** A metal diaphragm as the checker reads it: radii (mm) exact, thickness, E, ν bands. */
export interface PlateDeclC { readonly a: number; readonly b: number; readonly h: Iv; readonly E: Iv; readonly nu: Iv }
/** "balance": the unknown is the outlet pressure p (MPa) that balances the stem force F0 + k·s; parameters
 *  [E, h, ν, F0, k, s]. "bare": the unknown is the stem force F (N) holding the unpressurized diaphragm at stroke s;
 *  parameters [E, h, ν, s]. Unknowns are always [P(β), T(β), p or F]. */
export type SolveKind = "balance" | "bare" | "nd" | "ndbare";
/** "nd" and "ndbare" are the same problem in its own variables, so E and h leave the ODE and enter by exact scaling:
 *  "nd" has parameters [ν, W0 = s/h, Fh] and unknown r = Q/Fh = 2πa²·p/F (so p = r·F/(2πa²), and λ cancels exactly);
 *  "ndbare" has parameters [ν, W0] and unknown Fh (F = 2πa²·Fh/λ), with λ = 12(1 − ν²)a⁴/(E h⁴). */
export const PLATE_ORDER = 14;
/** The initial state at the boss (ρ = β) from the unknowns and the primitive parameters, as duals over their seeds. */
function initial(kind: SolveKind, g: PlateDeclC, u: readonly Dv[], pr: readonly Dv[]): Dv[] {
  const nd = u[0]!.d.length;
  if (kind === "nd" || kind === "ndbare") {
    const nu = pr[0]!, omn = dsub(dc(ONE, nd), dmul(nu, nu)), R0 = div(P0(g.a), P0(g.b)), beta = div(P0(g.b), P0(g.a));
    const Q = kind === "nd" ? dmul(u[2]!, pr[2]!) : dc(Z, nd), Fh = kind === "nd" ? pr[2]! : u[2]!;
    return [dc(Z, nd), u[0]!, u[1]!, dmulI(dmul(nu, u[1]!), R0), dc(R0, nd), dc(beta, nd), dc(Z, nd), Q, Fh, dsc(6, omn), nu, pr[1]!];
  }
  const [E, h, nu] = pr as [Dv, Dv, Dv];
  const one = dc(ONE, nd), a2 = sq(P0(g.a)), a4 = sq(a2);
  const omn = dsub(one, dmul(nu, nu)), h2 = dmul(h, h);
  const lam = dmul(dmulI(omn, sc(12, a4)), drecip(dmul(E, dmul(h2, h2))));
  const inv2PiA2 = div(ONE, sc(2, mul(PI_C, a2)));
  let Q: Dv, Fh: Dv, s: Dv;
  if (kind === "balance") { s = pr[5]!; Q = dmul(lam, u[2]!); Fh = dmul(lam, dmulI(dadd(pr[3]!, dmul(pr[4]!, s)), inv2PiA2)); }
  else { s = pr[3]!; Q = dc(Z, nd); Fh = dmul(lam, dmulI(u[2]!, inv2PiA2)); }
  const beta = div(P0(g.b), P0(g.a)), R0 = div(P0(g.a), P0(g.b));
  return [dc(Z, nd), u[0]!, u[1]!, dmulI(dmul(nu, u[1]!), R0), dc(R0, nd), dc(beta, nd), dc(Z, nd), Q, Fh, dsc(6, omn), nu, dmul(s, drecip(h))];
}
/** G = [Φ(1), Tp(1) − ν·T(1), V(1) + w0/h] and its derivative along the state. */
const resid = (z: readonly Iv[]): Iv[] => [z[0]!, sub(z[3]!, mul(z[10]!, z[2]!)), add(z[6]!, z[11]!)];
function dResid(z: readonly Iv[]): Iv[][] {
  const r: Iv[][] = [0, 1, 2].map(() => new Array<Iv>(NZ).fill(Z));
  r[0]![0] = ONE; r[1]![3] = ONE; r[1]![2] = neg(z[10]!); r[1]![10] = neg(z[2]!); r[2]![6] = ONE; r[2]![11] = ONE;
  return r;
}
/** Multiple shooting: K shooting segments of M Taylor steps each. The unknowns are [P(β), T(β), p or F] and, per
 *  interior node j = 1..K−1 at ρ_j = β + j(1 − β)/K, [Φ, P, T, Tp, V] there. */
export const unknownsOf = (K: number) => 3 + 5 * (K - 1);
const MATCH = [0, 1, 2, 3, 6] as const;
function nodeStart(kind: SolveKind, g: PlateDeclC, K: number, j: number, u: readonly Dv[], pr: readonly Dv[]): Dv[] {
  const z0 = initial(kind, g, u.slice(0, 3), pr);
  if (j === 0) return z0;
  const beta = div(P0(g.b), P0(g.a)), rho = add(beta, mul(dk(sub(ONE, beta), K), P0(j))), nd = u[0]!.d.length, o = 3 + 5 * (j - 1);
  return [u[o]!, u[o + 1]!, u[o + 2]!, u[o + 3]!, dc(div(ONE, rho), nd), dc(rho, nd), u[o + 4]!, ...z0.slice(7)];
}
const stepOf = (g: PlateDeclC, K: number, M: number) => dk(dk(sub(ONE, div(P0(g.b), P0(g.a))), K), M);
function integrateH(y0: readonly Dv[], h: Iv, M: number, n: number): { nodes: Dv[][]; boxes: Dv[][] } | null {
  const boxes: Dv[][] = [], nodes: Dv[][] = [y0.slice()];
  for (let i = 0; i < M; i++) {
    const st = plateStep(nodes[i]!, h, n);
    if (!st) return null;
    boxes.push(st.B);
    nodes.push(st.y1);
  }
  return { nodes, boxes };
}
/** The centre run: unknowns m and parameters Pc as points; returns G(m; Pc) and every segment's nodes. */
export function plateThin(kind: SolveKind, g: PlateDeclC, m: readonly number[], Pc: readonly number[], K: number, M: number, n = PLATE_ORDER) {
  const u = m.map((x) => dc(P0(x), 0)), pr = Pc.map((x) => dc(P0(x), 0)), h = stepOf(g, K, M);
  const G: Iv[] = [], segs: Iv[][][] = [];
  for (let j = 0; j < K; j++) {
    const r = integrateH(nodeStart(kind, g, K, j, u, pr), h, M, n);
    if (!r) return null;
    const nodes = r.nodes.map((z) => z.map((d) => d.v)), e = nodes[M]!;
    segs.push(nodes);
    if (j < K - 1) { const nx = nodeStart(kind, g, K, j + 1, u, pr).map((d) => d.v); for (const c of MATCH) G.push(sub(e[c]!, nx[c]!)); }
    else G.push(...resid(e));
  }
  return { G, segs };
}
export interface PlateRun { readonly G: Iv[]; readonly S: Iv[][]; readonly end: Iv[]; readonly boxes: Iv[][] }
/**
 * Lohner-style derivative propagation over the box (X, P), per shooting segment: with Δ = (u − m, p − Pc), every node's
 * state lies in z_c + C·Δ where z_c is the centre run's node and C encloses dz/dΔ over the whole box (C₀ from the seeded
 * start; C_{i+1} = J_i·C_i with J_i the step map's Jacobian over the node's box, from a step seeded on all 12 state
 * components). So S encloses ∂G/∂(u, p) everywhere in the box: a true derivative enclosure, which gives Krawczyk
 * uniqueness as well as existence. Naive interval shooting wraps a thousandfold here; this does not.
 */
export function plateRun(kind: SolveKind, g: PlateDeclC, X: readonly Iv[], P: readonly Iv[], m: readonly number[], Pc: readonly number[], segs: readonly (readonly (readonly Iv[])[])[], K: number, M: number, n = PLATE_ORDER): PlateRun | null {
  const nU = X.length, nd = nU + P.length, h = stepOf(g, K, M);
  const u = X.map((x, i) => seed(x, i, nd)), pr = P.map((x, i) => seed(x, nU + i, nd));
  const D: Iv[] = [...X.map((x, i) => sub(x, P0(m[i]!))), ...P.map((x, l) => sub(x, P0(Pc[l]!)))];
  const G: Iv[] = [], S: Iv[][] = [], boxes: Iv[][] = [];
  let end: Iv[] = [];
  for (let j = 0; j < K; j++) {
    const r = lohner(nodeStart(kind, g, K, j, u, pr), D, segs[j]!, h, M, n);
    if (!r) return null;
    boxes.push(...r.boxes);
    if (j < K - 1) {
      const nx = nodeStart(kind, g, K, j + 1, u, pr);
      for (const c of MATCH) {
        G.push(sub(r.end[c]!, nx[c]!.v));
        S.push(r.C[c]!.map((x, q) => sub(x, nx[c]!.d[q]!)));
      }
    } else {
      end = r.end;
      G.push(...resid(r.end));
      for (const row of dResid(r.end)) S.push(Array.from({ length: nd }, (_, q) => { let s: Iv = Z; for (let k = 0; k < NZ; k++) s = add(s, mul(row[k]!, r.C[k]![q]!)); return s; }));
    }
  }
  return { G, S, end, boxes };
}
/** The propagation itself, for any seeded initial state z0 (seeds = the components of Δ) and centre nodes. */
export function lohner(z0: readonly Dv[], D: readonly Iv[], nodes: readonly (readonly Iv[])[], h: Iv, M: number, n = PLATE_ORDER): { C: Iv[][]; end: Iv[]; boxes: Iv[][] } | null {
  const nd = D.length;
  let C: Iv[][] = z0.map((d) => d.d.slice());
  const at = (zc: readonly Iv[], Cm: readonly (readonly Iv[])[]) => zc.map((c, k) => { let s = c; for (let j = 0; j < nd; j++) s = add(s, mul(Cm[k]![j]!, D[j]!)); return s; });
  const boxes: Iv[][] = [];
  for (let i = 0; i < M; i++) {
    const Zi = at(nodes[i]!, C);
    const st = plateStep(Zi.map((x, k) => seed(x, k, NZ)), h, n);
    if (!st) return null;
    boxes.push(st.B.map((d) => d.v));
    const J = st.y1.map((d) => d.d);
    C = J.map((row) => Array.from({ length: nd }, (_, j) => { let s: Iv = Z; for (let k = 0; k < NZ; k++) s = add(s, mul(row[k]!, C[k]![j]!)); return s; }));
  }
  return { C, end: at(nodes[M]!, C), boxes };
}
export { resid as plateResid, dResid as plateDResid, integrateH as plateIntegrateH };
/** The parametric Krawczyk test in centred form, K(X; P) = m − Y·G(m; Pc) − (Y·S_P)(P − Pc) + (I − Y·S_X)(X − m). */
export function plateKrawczyk(kind: SolveKind, g: PlateDeclC, X: readonly Iv[], m: readonly number[], Y: readonly (readonly number[])[], P: readonly Iv[], Pc: readonly number[], K: number, M: number):
  { ok: true; K: Iv[]; run: PlateRun } | { ok: false; why: string; K?: Iv[] } {
  if (!(Number.isInteger(K) && K >= 1 && K <= 16 && Number.isInteger(M) && M >= 2 && M <= 128)) return { ok: false, why: "the mesh must have 1 to 16 shooting segments of 2 to 128 steps" };
  const nU = unknownsOf(K);
  if (!(X.length === nU && X.every(isIv) && m.length === nU && m.every(fin) && Y.length === nU && Y.every((r) => Array.isArray(r) && r.length === nU && r.every(fin)))) return { ok: false, why: "malformed box, midpoint or preconditioner" };
  if (!m.every((x, i) => X[i]![0] <= x && x <= X[i]![1])) return { ok: false, why: "midpoint outside its box" };
  const thin = plateThin(kind, g, m, Pc, K, M);
  if (!thin) return { ok: false, why: "a Picard inclusion failed on the centre run" };
  const box = plateRun(kind, g, X, P, m, Pc, thin.segs, K, M);
  if (!box) return { ok: false, why: "a Picard inclusion failed on some segment" };
  const np = P.length, Ks: Iv[] = [];
  for (let i = 0; i < nU; i++) {
    let k: Iv = P0(m[i]!);
    for (let j = 0; j < nU; j++) k = sub(k, sc(Y[i]![j]!, thin.G[j]!));
    for (let l = 0; l < np; l++) {
      let yg: Iv = Z;
      for (let j = 0; j < nU; j++) yg = add(yg, sc(Y[i]![j]!, box.S[j]![nU + l]!));
      k = sub(k, mul(yg, sub(P[l]!, P0(Pc[l]!))));
    }
    for (let j = 0; j < nU; j++) {
      let c: Iv = P0(i === j ? 1 : 0);
      for (let q = 0; q < nU; q++) c = sub(c, sc(Y[i]![q]!, box.S[q]![j]!));
      k = add(k, mul(c, sub(X[j]!, P0(m[j]!))));
    }
    Ks.push(k);
  }
  const bad = Ks.findIndex((k, i) => !inner(k, X[i]!));
  if (bad >= 0) return { ok: false, why: `K(X) not inside X (component ${bad})`, K: Ks };
  return { ok: true, K: Ks, run: box };
}

// ---------------------------------------------------------------- stresses (via strain), von Mises, signed
export interface PointStress { readonly point: string; readonly radial: Iv; readonly hoop: Iv; readonly vm: Iv; readonly signed: Iv }
/** σ* = E(h/a)²/(1 − ν²); σr = σ*(T/(12ρ) ± (ρP + νΦ)/(2ρ)), σθ = σ*(Tp/12 ± (Φ + νρP)/(2ρ)); + is the pressure face. */
export function plateStresses(where: string, rho: Iv, Ph: Iv, P: Iv, T: Iv, Tp: Iv, g: PlateDeclC): PointStress[] {
  const ha = div(g.h, P0(g.a)), s0 = div(mul(g.E, sq(ha)), sub(ONE, sq(g.nu)));
  const rP = mul(rho, P), memR = div(T, sc(12, rho)), memT = dk(Tp, 12);
  const benR = div(add(rP, mul(g.nu, Ph)), sc(2, rho)), benT = div(add(Ph, mul(g.nu, rP)), sc(2, rho));
  const out: PointStress[] = [];
  for (const [face, sg] of [["pressure-face", 1], ["far-face", -1]] as const) {
    const radial = mul(s0, add(memR, sc(sg, benR))), hoop = mul(s0, add(memT, sc(sg, benT)));
    const vm = sqrtC(add(sq(sub(radial, dk(hoop, 2))), sc(0.75, sq(hoop))));
    const tr = add(radial, hoop);
    const signed: Iv = tr[0] > 0 ? vm : tr[1] < 0 ? neg(vm) : [-vm[1], vm[1]];
    out.push({ point: `${where}-${face}`, radial, hoop, vm, signed });
  }
  return out;
}
/** The scaled problem's parameters for one stroke cell: λ = 12(1 − ν²)a⁴/(E h⁴), W0 = s/h, Fh = λ(F0 + k s)/(2πa²).
 *  "nd" takes [ν, W0, Fh] (unknown Q = λp), "ndbare" takes [ν, W0] (unknown Fh of the stem alone). */
export function metalParams(g: PlateDeclC, F0: Iv, k: Iv, s: Iv): { lam: Iv; Fspr: Iv; bal: Iv[]; bare: Iv[] } {
  const h2 = sq(g.h), lam = div(mul(sc(12, sq(sq(P0(g.a)))), sub(ONE, sq(g.nu))), mul(g.E, sq(h2)));
  const Fspr = add(F0, mul(k, s)), W0 = div(s, g.h), Fh = div(mul(lam, Fspr), sc(2, mul(PI_C, sq(P0(g.a)))));
  return { lam, Fspr, bal: [g.nu, W0, Fh], bare: [g.nu, W0] };
}
/** The link between neighbouring metal cells: at the shared stroke s*, Krawczyk on cell i's own box (its m, Y) with
 *  the stroke pinned to s* encloses cell i's root there; if that enclosure lies inside cell i+1's box, cell i+1's
 *  unique root at s* is the same root, so the balance is one continuous branch across both cells. */
export function metalLink(g: PlateDeclC, F0: Iv, k: Iv, a: any, b: any): boolean {
  const sStar = a?.s?.[1];
  if (!fin(sStar) || b?.s?.[0] !== sStar) return false;
  const P = metalParams(g, F0, k, P0(sStar)).bal, A = a.balance, B = b.balance;
  if (!A || !B || A.shoots !== B.shoots || !Array.isArray(B.X)) return false;
  const kk = plateKrawczyk("nd", g, A.X ?? [], A.m ?? [], A.Y ?? [], P, P.map((x) => (x[0] + x[1]) / 2), A.shoots, A.steps);
  return kk.ok && kk.K.length === B.X.length && kk.K.every((x, j) => isIv(B.X[j]) && within(x, B.X[j]));
}
/** Claims of one metal cell, re-derived from its two checked Krawczyk runs. */
export interface MetalCellClaims { readonly pOut: Iv; readonly Fbare: Iv; readonly Aeff: Iv; readonly slope: Iv; readonly stress: readonly PointStress[]; readonly envelopeVm: number }
export function metalCellClaims(g: PlateDeclC, s: Iv, F0: Iv, k: Iv, bal: { K: Iv[]; run: PlateRun }, bare: { K: Iv[] }): MetalCellClaims {
  const mp = metalParams(g, F0, k, s), Fspr = mp.Fspr, A0 = sc(2, mul(PI_C, sq(P0(g.a))));
  const r = bal.K[2]!, pOut = div(mul(r, Fspr), A0), Fbare = div(mul(bare.K[2]!, A0), mp.lam);
  // A = (F_spring − F_bare)/p = 2πa²(1 − Fh_bare/Fh)/r: λ cancels, so E and h tolerances are not counted twice.
  const Aeff = div(mul(A0, sub(ONE, div(bare.K[2]!, mp.bal[2]!))), r);
  const beta = div(P0(g.b), P0(g.a)), e = bal.run.end;
  const stress = [
    ...plateStresses("boss", beta, Z, bal.K[0]!, bal.K[1]!, div(mul(g.nu, bal.K[1]!), beta), g),
    ...plateStresses("clamp", ONE, e[0]!, e[1]!, e[2]!, e[3]!, g),
  ];
  let slope = 0, env = 0;
  for (const b of bal.run.boxes) {
    slope = Math.max(slope, mag(b[0]!));
    for (const p of plateStresses("span", b[5]!, b[0]!, b[1]!, b[2]!, b[3]!, g)) env = Math.max(env, p.vm[1]);
  }
  for (const p of stress) env = Math.max(env, p.vm[1]);
  return { pOut, Fbare, Aeff, slope: mul(div(g.h, P0(g.a)), [0, slope]), stress, envelopeVm: env };
}

// ---------------------------------------------------------------- declared curves (class C), own reading
interface CurvePt { readonly x: number; readonly y: Iv }
/** The monotone enclosure of a declared curve over [x0, x1]: the hull of the bands from the last point at or below x0 to
 *  the first at or above x1. Outside the points: refused (null). Monotone in the declared direction is checked. */
export function curveOver(points: readonly CurvePt[], dir: string, x: Iv): Iv | null {
  if (!Array.isArray(points) || points.length < 2) return null;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    if (!fin(p?.x) || !isIv(p.y)) return null;
    if (i > 0) {
      const q = points[i - 1]!;
      if (!(p.x > q.x)) return null;
      if (dir === "nondecreasing" ? !(p.y[0] >= q.y[0] && p.y[1] >= q.y[1]) : dir === "nonincreasing" ? !(p.y[0] <= q.y[0] && p.y[1] <= q.y[1]) : true) return null;
    }
  }
  if (!(dir === "nondecreasing" || dir === "nonincreasing")) return null;
  if (!(x[0] >= points[0]!.x && x[1] <= points[points.length - 1]!.x)) return null;
  let i0 = 0, i1 = points.length - 1;
  for (let i = 0; i < points.length; i++) if (points[i]!.x <= x[0]) i0 = i;
  for (let i = points.length - 1; i >= 0; i--) if (points[i]!.x >= x[1]) i1 = i;
  let y = points[i0]!.y;
  for (let i = i0; i <= i1; i++) y = hullI(y, points[i]!.y);
  return y;
}

/** A rubber stroke cell on declared data: the force and area enclosures (every curve of each quantity, both
 *  directions) and the balancing outlet pressure p = (F_spring + F_diaphragm)/A. A string when a curve would extrapolate. */
export interface RubberCellClaims { readonly pOut: Iv; readonly Fbare: Iv; readonly Aeff: Iv }
export function rubberCell(rec: any, F0: Iv, k: Iv, s: Iv): RubberCellClaims | string {
  const force = (rec?.curves ?? []).filter((c: any) => c?.quantity === "force"), area = (rec?.curves ?? []).filter((c: any) => c?.quantity === "effective-area");
  if (!force.length || !area.length) return "the record needs a force curve and an effective-area curve";
  let F: Iv | null = null, A: Iv | null = null;
  for (const cv of force) { const y = curveOver(cv.points, cv.monotone, s); if (!y) return "a force curve cannot enclose the cell (outside its points, or not monotone)"; F = F ? hullI(F, y) : y; }
  for (const cv of area) { const y = curveOver(cv.points, cv.monotone, s); if (!y) return "an area curve cannot enclose the cell"; A = A ? hullI(A, y) : y; }
  if (!(A![0] > 0)) return "a declared effective area must be above zero";
  return { pOut: div(add(add(F0, mul(k, s)), F!), A!), Fbare: neg(F!), Aeff: A! };
}

// ---------------------------------------------------------------- the regulator's classification (shared with the solver)
export interface RegCell { readonly s: Iv; readonly pOut: Iv }
export interface RegDecl { readonly F0: Iv; readonly k: Iv; readonly kv: Iv; readonly seat: number; readonly open: number; readonly band: readonly [number, number] }
export type PieceStatus = "met" | "short" | "not_proven";
export interface PieceVerdict {
  readonly inlet: Iv; readonly status: PieceStatus; readonly outlet: Iv | null;
  readonly witness: { readonly inlet: number; readonly flow: number; readonly regime: "equilibrium" | "open-stop"; readonly outlet: Iv } | null;
  readonly why: string;
}
const lift = (r: RegDecl, s: Iv): Iv => { const L = sub(P0(r.seat), s); return [Math.max(0, L[0]), Math.max(0, L[1])]; };
const flowAt = (r: RegDecl, s: Iv, pin: Iv, pout: Iv): Iv => mul(mul(r.kv, lift(r, s)), sqrtC(sub(pin, pout)));
/** Cells where an equilibrium at (pin, flow) may lie: the flow law's enclosure meets the demand. */
export function consistentCells(r: RegDecl, cells: readonly RegCell[], pin: Iv, flow: Iv): number[] {
  const out: number[] = [];
  cells.forEach((c, i) => { if (sub(pin, c.pOut)[1] > 0 && meets(flowAt(r, c.s, pin, c.pOut), flow)) out.push(i); });
  return out;
}
/** The open stop passes more than any demand in the box: k_v·L_max·√(pin − p(s_open)) > flow (so an equilibrium exists). */
const openPasses = (r: RegDecl, cells: readonly RegCell[], pin: Iv, flow: Iv) => { const q = flowAt(r, P0(r.open), pin, cells[0]!.pOut); return q[0] > flow[1] && sub(pin, cells[0]!.pOut)[0] > 0; };
const openStarves = (r: RegDecl, cells: readonly RegCell[], pin: Iv, flow: Iv) => flowAt(r, P0(r.open), pin, cells[0]!.pOut)[1] < flow[0];
/** Classify one inlet piece over the whole flow range. `linked`: the balance branch is one continuous root over the travel. */
export function classifyPiece(r: RegDecl, cells: readonly RegCell[], pin: Iv, flow: Iv, linked: boolean): PieceVerdict {
  const [lo, hi] = r.band;
  if (!(flow[0] > 0)) return { inlet: pin, status: "not_proven", outlet: null, witness: null, why: "the demand must be above zero (lock-up is not modelled)" };
  const cs = consistentCells(r, cells, pin, flow);
  const hullOf = (ix: number[]) => ix.reduce<Iv | null>((h, i) => (h ? hullI(h, cells[i]!.pOut) : cells[i]!.pOut), null);
  const outlet = hullOf(cs);
  if (linked && openPasses(r, cells, pin, flow) && outlet && within(outlet, [lo, hi])) return { inlet: pin, status: "met", outlet, witness: null, why: `every equilibrium lies in ${cs.length} cell(s), outlet within the band; one exists for every inlet and demand (the open stop passes more, the seat none)` };
  // A witnessed failure: try the corners.
  for (const pinx of [pin[0], pin[1]]) for (const q of [flow[1], flow[0]]) {
    const pt = P0(pinx), fq = P0(q), cx = consistentCells(r, cells, pt, fq), ox = hullOf(cx);
    if (linked && openPasses(r, cells, pt, fq) && ox && (ox[1] < lo || ox[0] > hi))
      return { inlet: pin, status: "short", outlet, witness: { inlet: pinx, flow: q, regime: "equilibrium", outlet: ox }, why: `at inlet ${pinx} MPa and ${q} L/min an equilibrium exists and every one has the outlet ${ox[1] < lo ? "below" : "above"} the band` };
    if (cx.length === 0 && openStarves(r, cells, pt, fq)) {
      const Lm = lift(r, P0(r.open)), w = div(fq, mul(r.kv, Lm)), po = sub(pt, sq(w));
      if (po[1] < lo) return { inlet: pin, status: "short", outlet, witness: { inlet: pinx, flow: q, regime: "open-stop", outlet: po }, why: `at inlet ${pinx} MPa and ${q} L/min no equilibrium lies in the travel and the wide-open valve passes less than the demand: the diaphragm rests on its open stop and the outlet falls below the band` };
    }
  }
  return { inlet: pin, status: "not_proven", outlet, witness: null, why: !linked ? "the branch is not shown continuous across cells" : !openPasses(r, cells, pin, flow) ? "existence not shown: the open stop may pass less than the demand" : "an equilibrium's outlet may lie outside the band at the resolution" };
}
/** The pieces of a requested inlet range, from the top down (the verified range is a prefix from the top). */
export function inletPieces(inlet: Iv, n: number): Iv[] {
  const out: Iv[] = [];
  for (let i = 0; i < n; i++) out.push([inlet[1] - ((i + 1) * (inlet[1] - inlet[0])) / n, inlet[1] - (i * (inlet[1] - inlet[0])) / n]);
  out[n - 1] = [inlet[0], out[n - 1]![1]];
  return out;
}

// ---------------------------------------------------------------- the reader
class Refuse extends Error { constructor(readonly fault: DiaphragmFault, readonly detail: string) { super(detail); } }
const no = (f: DiaphragmFault, d: string): never => { throw new Refuse(f, d); };
const want = (c: boolean, f: DiaphragmFault, d: string) => { if (!c) no(f, d); };

export const DIAPHRAGM_SCHEMA_C = "mutiny.diaphragm/1";
/** Check a regulator witness. Everything is re-derived from the declared fixture and the stored boxes. */
export function checkDiaphragmWitness(w: any): DiaphragmCheck {
  try { return read(w); } catch (e) { if (e instanceof Refuse) return { ok: false, fault: e.fault, detail: e.detail }; return { ok: false, fault: "schema", detail: String((e as Error)?.message ?? e) }; }
}
function read(w: any): DiaphragmCheck {
  want(!!w && w.schema === DIAPHRAGM_SCHEMA_C && w.kind === "regulator", "schema", "not a mutiny.diaphragm/1 regulator witness");
  const fx = w.fixture;
  want(!!fx && typeof fx === "object", "fixture", "no fixture");
  const sp = fx.spring, va = fx.valve;
  want(!!sp && isIv(sp.preload) && isIv(sp.rate), "fixture", "the range spring's preload and rate are bands");
  const open = va?.openStop, seat = va?.seatStroke;
  want(fin(open) && fin(seat) && open < seat, "fixture", "the travel runs from the open stop up to the seat");
  const kind = fx.diaphragm?.kind;
  want(kind === "metal" || kind === "rubber", "fixture", "the diaphragm is metal or rubber");
  const gate: string | null = w.gate ?? null;
  const rows0: any[] = Array.isArray(w.rows) ? w.rows : [];
  // ---- cells: tiling and per-cell claims
  const cells: any[] = Array.isArray(w.cells) ? w.cells : [];
  const regCells: RegCell[] = [];
  let linked = true;
  let peakEnv = 0;
  if (gate === null) {
    want(cells.length > 0, "tiling", "no cells");
    want(cells[0].s?.[0] === open && cells[cells.length - 1].s?.[1] === seat, "tiling", "the cells must span the travel from the open stop to the seat");
    cells.forEach((c, i) => { want(isIv(c.s) && c.s[0] < c.s[1] && (i === 0 || c.s[0] === cells[i - 1].s[1]), "tiling", `cell ${i} does not start where the last stopped`); });
  }
  if (gate === null && kind === "metal") {
    const pl = fx.diaphragm;
    want(pl.form === "flat" && pl.isotropic === true, "fixture", "only a flat isotropic plate is in the model");
    want(fin(pl.a) && fin(pl.b) && pl.b > 0 && pl.b < pl.a && isIv(pl.h) && pl.h[0] > 0, "fixture", "radii and thickness");
    const mat = pl.material;
    want(isIv(mat?.E?.band) && isIv(mat?.nu?.band) && mat.E.band[0] > 0, "fixture", "material E and ν bands");
    const thin = pl.validity?.thinMax?.value, slopeMax = pl.validity?.slopeMax?.value;
    want(fin(thin) && fin(slopeMax), "fixture", "the thin-plate and slope limits are declared");
    want(pl.h[1] / pl.a <= thin, "fixture", "the plate is thicker than the declared thin limit but the answer did not refuse it");
    want(w.label === "physics", "claims", "a metal plate answer is physics");
    const g: PlateDeclC = { a: pl.a, b: pl.b, h: pl.h, E: mat.E.band, nu: mat.nu.band };
    const mid = (x: Iv) => (x[0] + x[1]) / 2;
    const Ks: Iv[][] = [], Xs: Iv[][] = [];
    cells.forEach((c, i) => {
      want(isIv(c.s), "tiling", `cell ${i} stroke`);
      const mp = metalParams(g, sp.preload, sp.rate, c.s), P = mp.bal, Pb = mp.bare;
      const kb = plateKrawczyk("nd", g, c.balance?.X ?? [], c.balance?.m ?? [], c.balance?.Y ?? [], P, P.map(mid), c.balance?.shoots, c.balance?.steps);
      if (!kb.ok) no("krawczyk", `cell ${i} balance: ${kb.why}`);
      const kd = plateKrawczyk("ndbare", g, c.bare?.X ?? [], c.bare?.m ?? [], c.bare?.Y ?? [], Pb, Pb.map(mid), c.bare?.shoots, c.bare?.steps);
      if (!kd.ok) no("krawczyk", `cell ${i} bare: ${kd.why}`);
      const b1 = kb as { ok: true; K: Iv[]; run: PlateRun }, b2 = kd as { ok: true; K: Iv[]; run: PlateRun };
      Ks.push(b1.K); Xs.push(c.balance.X);
      const cl = metalCellClaims(g, c.s, sp.preload, sp.rate, b1, b2), st = c.claims;
      want(!!st && same(st.pOut, cl.pOut) && same(st.Fbare, cl.Fbare) && same(st.Aeff, cl.Aeff) && same(st.slope, cl.slope), "claims", `cell ${i}: a stored outlet pressure, bare force, effective area or slope is not the checker's own`);
      want(Array.isArray(st.stress) && st.stress.length === cl.stress.length && cl.stress.every((p, j) => st.stress[j]?.point === p.point && same(st.stress[j].radial, p.radial) && same(st.stress[j].hoop, p.hoop) && same(st.stress[j].vm, p.vm) && same(st.stress[j].signed, p.signed)), "claims", `cell ${i}: a stored stress is not the checker's own`);
      want(fin(st.envelopeVm) && Math.abs(st.envelopeVm - cl.envelopeVm) <= 2 ** -30 * (1 + cl.envelopeVm), "claims", `cell ${i}: the stored whole-plate envelope is not the checker's own`);
      want(cl.slope[1] <= slopeMax, "claims", `cell ${i}: the slope ${cl.slope[1]} passes the declared limit ${slopeMax} but the answer did not refuse it`);
      peakEnv = Math.max(peakEnv, cl.envelopeVm);
      regCells.push({ s: c.s, pOut: cl.pOut });
    });
    for (let i = 0; i + 1 < cells.length && linked; i++) linked = metalLink(g, sp.preload, sp.rate, cells[i], cells[i + 1]);
    want(w.linked === linked, "link", `the stored continuity (${w.linked}) is not the checker's (${linked})`);
  } else if (gate === null) {
    const rec = fx.diaphragm.record, temp = fx.diaphragm.temperature;
    want(!!rec && Array.isArray(rec.curves), "curve", "a rubber diaphragm carries a declared-curve record");
    want(isIv(rec.domain?.band) && open >= rec.domain.band[0] && seat <= rec.domain.band[1], "curve", "the travel leaves the declared curve's domain but the answer did not refuse it");
    want(isIv(temp) && isIv(rec.temperature?.band) && within(temp, rec.temperature.band), "curve", "the operating temperature leaves the record's but the answer did not refuse it");
    const force = rec.curves.filter((c: any) => c?.quantity === "force"), area = rec.curves.filter((c: any) => c?.quantity === "effective-area");
    want(force.length >= 1 && area.length >= 1, "curve", "the record needs a force curve and an effective-area curve");
    cells.forEach((c, i) => {
      const rc = rubberCell(rec, sp.preload, sp.rate, c.s);
      if (typeof rc === "string") no("curve", `cell ${i}: ${rc}`);
      const cl = rc as RubberCellClaims, st = c.claims;
      want(!!st && same(st.pOut, cl.pOut) && same(st.Fbare, cl.Fbare) && same(st.Aeff, cl.Aeff), "claims", `cell ${i}: a stored outlet pressure, diaphragm force or effective area is not the checker's own`);
      regCells.push({ s: c.s, pOut: cl.pOut });
    });
    // Return home: never on a loading-only record; otherwise the spring's rest force must beat the unloading force.
    const rh = rows0.find((r: any) => r?.id === "return-home");
    if (rh) {
      let ok = rec.loadingDirection?.value === "loading-and-unloading";
      if (ok) for (const c of cells) {
        const un = rec.curves.filter((cv: any) => cv?.quantity === "force" && cv.direction === "unloading");
        if (!un.length) { ok = false; break; }
        for (const cv of un) { const y = curveOver(cv.points, cv.monotone, c.s); if (!y || !(sp.preload[0] + y[0] > 0)) ok = false; }
      }
      want(rh.status === (ok ? "met" : "not_proven"), "curve", ok ? "return-home is covered on the declared unloading curve" : "a loading-only record (or one whose unloading force may hold the stem) cannot claim return home");
    }
    want(w.label === "covered on declared data", "curve", "a rubber answer is labelled covered on declared data, never physics");
    const ids = new Set((Array.isArray(w.defeaters) ? w.defeaters : []).map((x: any) => x?.id));
    want(["hysteresis-mullins", "creep-relaxation", "fluid-swell", "temperature", "age"].every((x) => ids.has(x)), "curve", "a rubber answer lists its defeaters");
    want(w.linked === true, "link", "a declared monotone curve's balance is continuous by its interpolation rule");
  }
  // ---- the answer
  const rows: any[] = Array.isArray(w.rows) ? w.rows : [];
  const rowOf = (id: string) => rows.find((r) => r?.id === id);
  if (gate !== null) {
    want(w.verdict === "not_proven" && w.verified === null, "rows", "a gated answer is not proven with nothing verified");
    for (const id of ["outlet-in-band", "stroke-in-domain"]) want(rowOf(id)?.status === "not_proven", "rows", `${id} must be not proven when the model is out of range`);
    return { ok: true, kind: w.kind, cells: 0, verdict: "not_proven", verified: null, rows: rows.map((r) => ({ id: r.id, status: r.status })) };
  }
  if (kind === "metal") {
    const lim = fx.diaphragm.material?.reversibleLimit?.band;
    const vr = rowOf("model-validity");
    if (isIv(lim)) {
      const status = peakEnv <= lim[0] ? "met" : "not_proven";
      want(vr?.status === status || (status === "not_proven" && vr?.status === "short"), "rows", `model-validity is ${vr?.status}, the checker's envelope gives ${status}`);
    }
  }
  const validityMet = kind !== "metal" || rowOf("model-validity")?.status === "met";
  const reg: RegDecl = { F0: sp.preload, k: sp.rate, kv: va.kv?.band, seat, open, band: fx.outletBand };
  want(isIv(reg.kv) && reg.kv[0] > 0 && isIv(fx.outletBand) && isIv(fx.inlet) && isIv(fx.flow), "fixture", "the valve law, outlet band, inlet and flow ranges are bands");
  const n = fx.pieces ?? 4;
  want(Number.isInteger(n) && n >= 1 && n <= 64, "fixture", "pieces");
  const pieces = inletPieces(fx.inlet, n).map((pin) => classifyPiece(reg, regCells, pin, fx.flow, linked));
  const sp2: any[] = Array.isArray(w.pieces) ? w.pieces : [];
  want(sp2.length === pieces.length && pieces.every((p, i) => sp2[i]?.status === p.status && JSON.stringify(sp2[i].inlet) === JSON.stringify(p.inlet) && JSON.stringify(sp2[i].witness) === JSON.stringify(p.witness)), "pieces", "a stored inlet piece's status or witness is not the checker's own");
  const status: PieceStatus = !validityMet ? "not_proven" : pieces.some((p) => p.status === "short") ? "short" : pieces.every((p) => p.status === "met") ? "met" : "not_proven";
  want(rowOf("outlet-in-band")?.status === status, "rows", `outlet-in-band is ${rowOf("outlet-in-band")?.status}, the checker's ${status}`);
  want(rowOf("stroke-in-domain")?.status === (validityMet ? "met" : "not_proven"), "rows", validityMet ? "the whole travel was solved inside the model's domain, so stroke-in-domain is met" : "the plate passes its reversible limit inside the travel, so stroke-in-domain is not proven");
  let k = 0;
  if (validityMet) while (k < pieces.length && pieces[k]!.status === "met") k++;
  const verified: [number, number] | null = k === 0 ? null : [pieces[k - 1]!.inlet[0], fx.inlet[1]];
  want(JSON.stringify(w.verified) === JSON.stringify(verified), "rows", "the stored verified inlet range is not the checker's own prefix");
  const verdict = status === "met" && rows.every((r) => r.status === "met") ? "clear" : status === "short" ? "blocked" : "not_proven";
  want(w.verdict === verdict, "rows", `the verdict ${w.verdict} is not the checker's ${verdict}`);
  return { ok: true, kind: w.kind, cells: regCells.length, verdict, verified, rows: rows.map((r) => ({ id: r.id, status: r.status })) };
}
