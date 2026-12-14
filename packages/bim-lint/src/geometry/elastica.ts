// SPDX-License-Identifier: Apache-2.0
/**
 * The validated planar elastica (round 18): a large-deflection beam solved with rigorous error bounds.
 *
 * The ODE, on normalized arc length s ∈ [0, 1] (lengths over L, curvature times L, loads times L²/EI):
 *     θ′ = κ,   κ′ = −α cos θ − β sin θ,   x′ = cos θ,   y′ = sin θ.
 * α is the tip force along +y (sideways) and β the tip force along −x (along the unbent beam, toward the root):
 * β > 0 is COMPRESSION. With α = 0 the straight beam buckles at β = +π²/4 (Astra's §2: linearize to θ″ + βθ = 0,
 * θ(0) = 0, θ′(1) = 0, so cos √β = 0). β < 0 is tension and never buckles.
 *
 * Method: multiple shooting on a stored mesh of M segments (M a power of two, so the step h = 1/M is exact). The
 * unknowns are the node states (κ0, θ1, κ1, …, θM) for a cantilever; each segment's flow is an order-n Taylor
 * polynomial whose Lagrange remainder is taken over a rough enclosure proved by a Picard inclusion. The matching
 * conditions are solved by a parametric Krawczyk test, K(X; P) = m − Y·F(m; P) + (I − Y·J(X; P))(X − m) ⊂ int X,
 * with a stored float preconditioner Y: for every load in the band P there is exactly one root in X. The Jacobian
 * is the variational flow, again Taylor + remainder over a Picard-proved rough box. Trig is our own: a Taylor series
 * in + − × ÷ after reducing by an enclosure of π/2, with its remainder bound, so no engine libm is trusted and every
 * stored number is the same on every engine.
 *
 * Load bands are tiled by a k-d tree of sub-bands (the solver splits where Krawczyk fails; the checker never
 * searches). Two sub-bands that touch must hold the same root on their common face: the image K(Xa; face) of one
 * lies inside the other's box Xb, where its root is unique. Overlapping boxes alone are not enough.
 *
 * Peak curvature: the lower bound is Astra's rule (for each sub-band the largest certified node minimum
 * max(0, a, −b), then the least of those across sub-bands), with the winning node and band kept; the upper bound is
 * the largest |κ| over every segment's Taylor range.
 *
 * Stability (second variation). With dead loads the energy is Π = ∫ ½θ′² − α sin θ + β cos θ ds and its second
 * variation is Q[η] = ∫ η′² + q(s) η² ds, q = α sin θ − β cos θ, on η(0) = 0. q is exactly the coefficient of the
 * variational equation, so the Jacobi field v (v(0) = 0, v′(0) = 1) is the κ0-column of the flow's Jacobian. For
 * the free tip, Q is positive definite iff v > 0 on (0, 1] and v′(1) > 0 (write η = v·w: Q = ∫ v²w′² + v(1)v′(1)w(1)²).
 * It is unstable when v′(1) < 0 with v > 0 (take η = v: Q = v(1)v′(1) < 0) or when v changes sign (a conjugate
 * point). The checker proves v > 0 on every segment from the stored rough variational boxes, not only at nodes, and
 * the first segment from v′ > 0. Stationary is not stable: the straight column past π²/4 is a certified root whose
 * stability row reads short.
 *
 * Validity gates (outside them the answer is not_proven: model-out-of-range): slenderness L/t ≥ 20 (shear neglected),
 * |α|, |β| ≤ 100 (the stated load-ratio range), and axial strain β·(t/L)²/12 ≤ 10⁻³ (extensibility neglected).
 * Follower loads are refused (Beck's column flutters; the static elastica cannot see it).
 */
import { add, mid, mul, neg, out, pt, recip, scale, sqr, sub, type I } from "./interval";
import type { Band, ElasticRow, RowStatus } from "./elastic-types";
import type { Assumption } from "./moves-answer";
import { elasticaSha } from "./elastica-witness";

export const ELASTICA_SCHEMA = "mutiny.elastica/1" as const;
export const SLENDER_MIN = 20;
export const MAX_LOAD_RATIO = 100;
export const EXT_MAX = 1e-3;

const ZERO: I = [0, 0];
const ONE: I = [1, 1];
const { abs, max, min, round, floor, ceil } = Math;
const hull = (a: I, b: I): I => [min(a[0], b[0]), max(a[1], b[1])];
const wid = (a: I) => a[1] - a[0];
const mag = (a: I) => max(abs(a[0]), abs(a[1]));
const mig = (a: I) => max(0, a[0], -a[1]);
const inside = (a: I, b: I) => a[0] > b[0] && a[1] < b[1];
const divk = (x: I, k: number): I => out(x[0] / k, x[1] / k);
const meet = (a: I, b: I): I => [max(a[0], b[0]), min(a[1], b[1])];
const div = (a: I, b: I): I => mul(a, recip(b));
/** Stored summaries are widened by 2^-38 of their size (readings.ts:37), so a checker's own is never wider. */
export const slack = (v: I, unit = 1): I => { const d = 3.637978807091713e-12 * (unit + mag(v)); return [v[0] - d, v[1] + d]; }; // 3.6e-12 = 2^-38
// `unit` is the scale a value was multiplied up by: a small difference of order-one quantities (an error in µm) keeps
// the slack of its inputs, not of its own size.

// ------------------------------------------------------------------ trig from + − × ÷ (a series with its remainder)
// π ∈ [Math.PI, Math.PI + 2^-51]; halving is exact.
const PI_I: I = [3.141592653589793, 3.1415926535897936];
const HALF_PI_I: I = [PI_I[0] / 2, PI_I[1] / 2];
const NT = 12;
function sinCosSmall(r: I): [I, I] {
  const r2 = sqr(r);
  let s: I = ONE, c: I = ONE;
  for (let j = NT; j >= 1; j--) {
    s = sub(ONE, mul(divk(r2, 2 * j * (2 * j + 1)), s));
    c = sub(ONE, mul(divk(r2, (2 * j - 1) * (2 * j)), c));
  }
  s = mul(r, s);
  // Lagrange remainders: |r|^(2NT+3)/(2NT+3)! for sin, |r|^(2NT+2)/(2NT+2)! for cos.
  const rm: I = [mag(r), mag(r)];
  let p: I = ONE;
  for (let k = 1; k <= 2 * NT + 2; k++) p = divk(mul(p, rm), k);
  const ec = p[1], es = divk(mul(p, rm), 2 * NT + 3)[1];
  return [[s[0] - es, s[1] + es], [c[0] - ec, c[1] + ec]];
}
const clamp1 = (x: I): I => [max(-1, x[0]), min(1, x[1])];
/** [sin x, cos x] for one float x: reduce by k·π/2 with π's enclosure, then the series. */
function sinCosPt(x: number): [I, I] {
  if (!(abs(x) <= 2 ** 20)) return [[-1, 1], [-1, 1]];
  const k = round(x / HALF_PI_I[0]);
  const r = sub(pt(x), mul(pt(k), HALF_PI_I));
  const [s, c] = sinCosSmall(r);
  const q = (((k % 4) + 4) % 4) | 0;
  const pair: [I, I] = q === 0 ? [s, c] : q === 1 ? [c, neg(s)] : q === 2 ? [neg(s), neg(c)] : [neg(c), s];
  return [clamp1(pair[0]), clamp1(pair[1])];
}
/** Whether some at + 2kπ may lie in t (a "no" is proved with π's enclosure). */
function mayHit(t: I, at: I): boolean {
  const k0 = floor((t[0] - at[1]) / (2 * PI_I[0])) - 1, k1 = ceil((t[1] - at[0]) / (2 * PI_I[0])) + 1;
  if (!(k1 - k0 < 16)) return true;
  for (let k = k0; k <= k1; k++) {
    const p = add(at, mul(pt(2 * k), PI_I));
    if (p[1] >= t[0] && p[0] <= t[1]) return true;
  }
  return false;
}
const NEG_HALF_PI: I = [-HALF_PI_I[1], -HALF_PI_I[0]];
/** [sin t, cos t] over an interval: the ends (each piece is monotone), plus ±1 where a peak may fall inside. */
export function sinCosI(t: I): [I, I] {
  if (!(t[1] - t[0] < 6) || !(abs(t[0]) <= 2 ** 20 && abs(t[1]) <= 2 ** 20)) return [[-1, 1], [-1, 1]];
  const [sa, ca] = sinCosPt(t[0]);
  if (t[0] === t[1]) return [sa, ca];
  const [sb, cb] = sinCosPt(t[1]);
  const s: I = [mayHit(t, NEG_HALF_PI) ? -1 : min(sa[0], sb[0]), mayHit(t, HALF_PI_I) ? 1 : max(sa[1], sb[1])];
  const c: I = [mayHit(t, PI_I) ? -1 : min(ca[0], cb[0]), mayHit(t, ZERO) ? 1 : max(ca[1], cb[1])];
  return [clamp1(s), clamp1(c)];
}

// ------------------------------------------------------------------ Taylor jets of the elastica
interface Seed { readonly th: I; readonly ka: I; readonly al: I; readonly be: I }
interface Tan { th: I[]; ka: I[]; c: I[]; s: I[]; readonly al: I; readonly be: I }
interface Jet { th: I[]; ka: I[]; c: I[]; s: I[]; d: Tan[] }
/** Normalized Taylor coefficients (f^(k)/k!) to order n of θ, κ, cos θ, sin θ, and their derivatives along seeds. */
function jet(th0: I, ka0: I, al: I, be: I, n: number, seeds: readonly Seed[]): Jet {
  const [s0, c0] = sinCosI(th0);
  const th = [th0], ka = [ka0], c = [c0], s = [s0];
  const d: Tan[] = seeds.map((q) => ({ th: [q.th], ka: [q.ka], c: [mul(neg(s0), q.th)], s: [mul(c0, q.th)], al: q.al, be: q.be }));
  for (let k = 0; k < n; k++) {
    const K = k + 1;
    th[K] = divk(ka[k]!, K);
    ka[K] = divk(neg(add(mul(al, c[k]!), mul(be, s[k]!))), K);
    for (const t of d) {
      t.th[K] = divk(t.ka[k]!, K);
      t.ka[K] = divk(neg(add(add(mul(t.al, c[k]!), mul(al, t.c[k]!)), add(mul(t.be, s[k]!), mul(be, t.s[k]!)))), K);
    }
    let ss: I = ZERO, cc: I = ZERO;
    for (let j = 1; j <= K; j++) {
      const jt = scale(j, th[j]!);
      ss = add(ss, mul(jt, c[K - j]!));
      cc = add(cc, mul(jt, s[K - j]!));
    }
    s[K] = divk(ss, K);
    c[K] = divk(neg(cc), K);
    for (const t of d) {
      let ds: I = ZERO, dc: I = ZERO;
      for (let j = 1; j <= K; j++) {
        const jt = scale(j, th[j]!), jd = scale(j, t.th[j]!);
        ds = add(ds, add(mul(jd, c[K - j]!), mul(jt, t.c[K - j]!)));
        dc = add(dc, add(mul(jd, s[K - j]!), mul(jt, t.s[K - j]!)));
      }
      t.s[K] = divk(ds, K);
      t.c[K] = divk(neg(dc), K);
    }
  }
  return { th, ka, c, s, d };
}
/** h^k by repeated multiplication: exact for h a power of two (`**` is implementation-approximated in ECMA-262). */
const powk = (h: number, k: number) => { let r = 1; for (let i = 0; i < k; i++) r *= h; return r; };
/** Σ_{k=0}^{n} a_k h^k (h a power of two, so h^k is exact). */
function poly(a: readonly I[], h: number, n: number, from = 0): I {
  let acc: I = ZERO, hk = 1;
  for (let k = 0; k < from; k++) hk *= h;
  for (let k = from; k <= n; k++) { acc = add(acc, scale(hk, a[k]!)); hk *= h; }
  return acc;
}
/** Σ_{k=1}^{n} (a_{k−1}/k) h^k: the position series from cos θ or sin θ. */
function posPoly(a: readonly I[], h: number, n: number): I {
  let acc: I = ZERO, hk = h;
  for (let k = 1; k <= n; k++) { acc = add(acc, scale(hk, divk(a[k - 1]!, k))); hk *= h; }
  return acc;
}
export interface Rough { readonly T: I; readonly K: I }
export interface Flow { readonly th: I; readonly ka: I; readonly dx: I; readonly dy: I }
/** One segment's flow over the step h from (θ0, κ0): the Taylor polynomial plus the remainder over `rough`. */
export function segFlow(th0: I, ka0: I, al: I, be: I, h: number, n: number, rough: Rough | null): Flow {
  const J = jet(th0, ka0, al, be, n, []);
  let th = poly(J.th, h, n), ka = poly(J.ka, h, n), dx = posPoly(J.c, h, n), dy = posPoly(J.s, h, n);
  if (rough) {
    const R = jet(rough.T, rough.K, al, be, n, []);
    const hn = powk(h, n + 1), k1 = n + 1;
    th = add(th, scale(hn, divk(R.ka[n]!, k1)));
    ka = add(ka, scale(hn, divk(neg(add(mul(al, R.c[n]!), mul(be, R.s[n]!))), k1)));
    dx = add(dx, scale(hn, divk(R.c[n]!, k1)));
    dy = add(dy, scale(hn, divk(R.s[n]!, k1)));
  }
  return { th, ka, dx, dy };
}
/** κ over the whole segment t ∈ [0, h]: the polynomial on [0, h^k] plus its remainder, met with the rough box. */
export function segKappa(th0: I, ka0: I, al: I, be: I, h: number, n: number, rough: Rough): I {
  const J = jet(th0, ka0, al, be, n, []);
  const R = jet(rough.T, rough.K, al, be, n, []);
  let acc: I = ka0, hk = h;
  for (let k = 1; k <= n; k++) { acc = add(acc, mul(J.ka[k]!, [0, hk])); hk *= h; }
  acc = add(acc, mul(divk(neg(add(mul(al, R.c[n]!), mul(be, R.s[n]!))), n + 1), [0, hk]));
  const m = meet(acc, rough.K);
  return m[0] <= m[1] ? m : rough.K;
}
const unitSeed = (d: number): Seed => ({ th: d === 0 ? ONE : ZERO, ka: d === 1 ? ONE : ZERO, al: d === 2 ? ONE : ZERO, be: d === 3 ? ONE : ZERO });
export interface VarFlow { readonly S: I[][]; readonly SX: I[]; readonly SY: I[] }
/** The variational flow over one step: ∂(θ, κ, x, y)(h)/∂(θ0, κ0[, α, β]), Taylor plus remainder over (rough, W). */
export function segVar(th0: I, ka0: I, al: I, be: I, h: number, n: number, D: number, rough: Rough | null, W: readonly (readonly I[])[] | null): VarFlow {
  const seeds = Array.from({ length: D }, (_, d) => unitSeed(d));
  const J = jet(th0, ka0, al, be, n, seeds);
  const S: I[][] = [[], []], SX: I[] = [], SY: I[] = [];
  for (let d = 0; d < D; d++) {
    const t = J.d[d]!;
    S[0]![d] = poly(t.th, h, n); S[1]![d] = poly(t.ka, h, n); SX[d] = posPoly(t.c, h, n); SY[d] = posPoly(t.s, h, n);
  }
  if (rough && W) {
    const rs: Seed[] = Array.from({ length: D }, (_, d) => ({ th: W[0]![d]!, ka: W[1]![d]!, al: d === 2 ? ONE : ZERO, be: d === 3 ? ONE : ZERO }));
    const R = jet(rough.T, rough.K, al, be, n, rs);
    const hn = powk(h, n + 1), k1 = n + 1;
    for (let d = 0; d < D; d++) {
      const t = R.d[d]!;
      S[0]![d] = add(S[0]![d]!, scale(hn, divk(t.ka[n]!, k1)));
      S[1]![d] = add(S[1]![d]!, scale(hn, divk(neg(add(add(mul(t.al, R.c[n]!), mul(al, t.c[n]!)), add(mul(t.be, R.s[n]!), mul(be, t.s[n]!)))), k1)));
      SX[d] = add(SX[d]!, scale(hn, divk(t.c[n]!, k1)));
      SY[d] = add(SY[d]!, scale(hn, divk(t.s[n]!, k1)));
    }
  }
  return { S, SX, SY };
}
/** Strictly inside with a margin, so a checker's own rounding (a different library) still finds the image inside. */
const insideM = (a: I, b: I) => { const e = 1e-12 * wid(b) + 1e-15 * (1 + mag(b)); return a[0] > b[0] + e && a[1] < b[1] - e; };
const grow = (x: I, f: number): I => { const p = f * wid(x) + 1e-12 * (1 + mag(x)); return [x[0] - p, x[1] + p]; };
/** A rough state box over [0, h]: θ0 + [0,h]·K ⊂ int T and κ0 + [0,h]·κ′(T) ⊂ int K (Picard). */
export function picardState(th0: I, ka0: I, al: I, be: I, h: number): Rough | null {
  const H: I = [0, h];
  let T = grow(th0, 0), K = grow(ka0, 0);
  for (let it = 0; it < 60; it++) {
    const [sT, cT] = sinCosI(T);
    const nT = add(th0, mul(H, K)), nK = add(ka0, mul(H, neg(add(mul(al, cT), mul(be, sT)))));
    const okT = insideM(nT, T), okK = insideM(nK, K);
    if (okT && okK) return { T, K };
    // inflate only what failed: growing a box that already holds its image pushes the others' images out
    if (!okT) T = grow(hull(T, nT), 0.25);
    if (!okK) K = grow(hull(K, nK), 0.25);
    if (!(wid(T) < 4)) return null;
  }
  return null;
}
/** A rough variational box W (2 × D) over [0, h] along any state in (T, K): W0 + [0,h]·(A(T)·W + B(T)) ⊂ int W. */
export function picardVar(T: I, al: I, be: I, h: number, D: number): I[][] | null {
  const H: I = [0, h];
  const [sT, cT] = sinCosI(T);
  const fth = sub(mul(al, sT), mul(be, cT));
  const W0 = (r: number, d: number): I => (r === d ? ONE : ZERO);
  let W: I[][] = [0, 1].map((r) => Array.from({ length: D }, (_, d) => grow(W0(r, d), 0)));
  for (let it = 0; it < 60; it++) {
    const nW: I[][] = [[], []];
    let ok = true;
    for (let d = 0; d < D; d++) {
      const forcing: I = d === 2 ? neg(cT) : d === 3 ? neg(sT) : ZERO;
      nW[0]![d] = add(W0(0, d), mul(H, W[1]![d]!));
      nW[1]![d] = add(W0(1, d), mul(H, add(mul(fth, W[0]![d]!), forcing)));
      if (!insideM(nW[0]![d]!, W[0]![d]!) || !insideM(nW[1]![d]!, W[1]![d]!)) ok = false;
    }
    if (ok) return W;
    W = [0, 1].map((r) => Array.from({ length: D }, (_, d) => (insideM(nW[r]![d]!, W[r]![d]!) ? W[r]![d]! : grow(hull(W[r]![d]!, nW[r]![d]!), 0.25))));
  }
  return null;
}

// ------------------------------------------------------------------ the shooting system
export type ElasticaKind = "cantilever" | "leaf-stage";
/** Unknown layout. Cantilever: (κ0, θ1, κ1, …, θ_{M−1}, κ_{M−1}, θM), κM = 0. Leaf stage, per leaf (2M + 3):
 *  (κ0, θ1, κ1, …, θM, κM, α, β); the stage rotation is φ = θM of leaf 0. Rows: each segment's θ and κ matching,
 *  then (stage) θM equal, the rigid tip spacing (x, y), force balance (α, β) and moment balance. */
export interface Layout {
  readonly kind: ElasticaKind;
  readonly M: number;
  readonly n: number;
  readonly D: number;
  readonly leaves: number;
  readonly leafSize: number;
  readonly dim: number;
  /** Stage only, normalized by L: leaf spacing, base y of each leaf, load point and pen in the stage frame. */
  readonly w: number;
  readonly yb: readonly [number, number];
  readonly a: readonly [number, number];
  /** Stage only: the applied force is q·fd, q the path parameter (force·L²/EI). */
  readonly fd: readonly [number, number];
}
export function layoutOf(kind: ElasticaKind, M: number, n: number, stage?: { w: number; a: readonly [number, number]; fd: readonly [number, number] }): Layout {
  if (kind === "cantilever") return { kind, M, n, D: 2, leaves: 1, leafSize: 2 * M, dim: 2 * M, w: 0, yb: [0, 0], a: [0, 0], fd: [0, 0] };
  const w = stage!.w;
  return { kind, M, n, D: 4, leaves: 2, leafSize: 2 * M + 3, dim: 2 * (2 * M + 3), w, yb: [-w / 2, w / 2], a: stage!.a, fd: stage!.fd };
}
const offOf = (L: Layout, l: number) => l * L.leafSize;
export const thCol = (L: Layout, l: number, i: number) => (i === 0 ? -1 : offOf(L, l) + 2 * i - 1);
export function kaCol(L: Layout, l: number, i: number): number {
  if (i === 0) return offOf(L, l);
  if (i < L.M) return offOf(L, l) + 2 * i;
  return L.kind === "leaf-stage" ? offOf(L, l) + 2 * L.M : -1;
}
export const alCol = (L: Layout, l: number) => (L.kind === "leaf-stage" ? offOf(L, l) + 2 * L.M + 1 : -1);
export const beCol = (L: Layout, l: number) => (L.kind === "leaf-stage" ? offOf(L, l) + 2 * L.M + 2 : -1);
const at = (u: readonly I[], c: number): I => (c < 0 ? ZERO : u[c]!);
function loads(L: Layout, u: readonly I[], P: readonly I[], l: number): [I, I] {
  return L.kind === "cantilever" ? [P[0]!, P[1]!] : [u[alCol(L, l)]!, u[beCol(L, l)]!];
}
const h0 = (L: Layout) => 1 / L.M;
/** The mismatch F(u; P). `rough` per leaf and segment: the remainder box (null: the truncated float model). */
export function evalF(L: Layout, u: readonly I[], P: readonly I[], rough: readonly (readonly (Rough | null)[])[]): I[] {
  const F: I[] = new Array(L.dim);
  const h = h0(L), pos: { X: I; Y: I }[] = [];
  for (let l = 0; l < L.leaves; l++) {
    const o = offOf(L, l), [al, be] = loads(L, u, P, l);
    let X: I = ZERO, Y: I = ZERO;
    for (let i = 0; i < L.M; i++) {
      const f = segFlow(at(u, thCol(L, l, i)), at(u, kaCol(L, l, i)), al, be, h, L.n, rough[l]![i]!);
      F[o + 2 * i] = sub(f.th, at(u, thCol(L, l, i + 1)));
      F[o + 2 * i + 1] = sub(f.ka, at(u, kaCol(L, l, i + 1)));
      X = add(X, f.dx); Y = add(Y, f.dy);
    }
    pos.push({ X, Y });
  }
  if (L.kind === "leaf-stage") stageRows(L, u, P[0]!, pos, F);
  return F;
}
function stageRows(L: Layout, u: readonly I[], q: I, pos: readonly { X: I; Y: I }[], F: I[]): void {
  const M = L.M, r = [offOf(L, 0) + 2 * M, offOf(L, 1) + 2 * M];
  const phi = u[thCol(L, 0, M)]!, [sp, cp] = sinCosI(phi), w = L.w;
  F[r[0]!] = sub(u[thCol(L, 1, M)]!, phi);
  F[r[0]! + 1] = add(sub(pos[1]!.X, pos[0]!.X), scale(w, sp));
  F[r[0]! + 2] = sub(sub(pos[1]!.Y, pos[0]!.Y), scale(w, sub(cp, ONE)));
  // f_app = q·fd = (−β_app, α_app): α1 + α2 = q·fd_y and β1 + β2 = −q·fd_x.
  F[r[1]!] = sub(add(u[alCol(L, 0)]!, u[alCol(L, 1)]!), scale(L.fd[1], q));
  F[r[1]! + 1] = add(add(u[beCol(L, 0)]!, u[beCol(L, 1)]!), scale(L.fd[0], q));
  // −(R(φ)a) × f_app + Σ (R(φ)b̃ℓ) × fℓ + Σ κℓ(1), f = (−β, α), b̃ℓ = (0, yℓ), a × f = a_x f_y − a_y f_x.
  const rax = sub(scale(L.a[0], cp), scale(L.a[1], sp)), ray = add(scale(L.a[0], sp), scale(L.a[1], cp));
  let mom = neg(mul(sub(scale(L.fd[1], rax), scale(L.fd[0], ray)), q));
  for (let l = 0; l < 2; l++) {
    const y = L.yb[l]!;
    mom = add(mom, add(scale(-y, mul(sp, u[alCol(L, l)]!)), scale(y, mul(cp, u[beCol(L, l)]!))));
    mom = add(mom, u[kaCol(L, l, M)]!);
  }
  F[r[1]! + 2] = mom;
}
export interface JacOut {
  /** Sparse rows: column → entry. */
  readonly rows: Map<number, I>[];
  /** Per leaf and segment, the step's 2 × 2 state block ∂(θ, κ)(h)/∂(θ0, κ0). */
  readonly S: I[][][][];
}
const put = (rows: Map<number, I>[], r: number, c: number, v: I) => { if (c < 0) return; const p = rows[r]!.get(c); rows[r]!.set(c, p ? add(p, v) : v); };
/** J(X; P): the variational flow over X with remainders over (roughBox, roughVar), or truncated when those are null. */
export function evalJ(L: Layout, X: readonly I[], P: readonly I[], roughBox: readonly (readonly (Rough | null)[])[], roughVar: readonly (readonly (I[][] | null)[])[]): JacOut {
  const rows = Array.from({ length: L.dim }, () => new Map<number, I>());
  const h = h0(L), S: I[][][][] = [];
  const dX: Map<number, I>[] = [], dY: Map<number, I>[] = [];
  for (let l = 0; l < L.leaves; l++) {
    const o = offOf(L, l), [al, be] = loads(L, X, P, l);
    const mx = new Map<number, I>(), my = new Map<number, I>(), Sl: I[][][] = [];
    for (let i = 0; i < L.M; i++) {
      const v = segVar(at(X, thCol(L, l, i)), at(X, kaCol(L, l, i)), al, be, h, L.n, L.D, roughBox[l]![i]!, roughVar[l]![i]!);
      const cols = [thCol(L, l, i), kaCol(L, l, i), alCol(L, l), beCol(L, l)];
      for (let d = 0; d < L.D; d++) {
        put(rows, o + 2 * i, cols[d]!, v.S[0]![d]!);
        put(rows, o + 2 * i + 1, cols[d]!, v.S[1]![d]!);
        const c = cols[d]!;
        if (c >= 0) { mx.set(c, mx.has(c) ? add(mx.get(c)!, v.SX[d]!) : v.SX[d]!); my.set(c, my.has(c) ? add(my.get(c)!, v.SY[d]!) : v.SY[d]!); }
      }
      put(rows, o + 2 * i, thCol(L, l, i + 1), [-1, -1]);
      put(rows, o + 2 * i + 1, kaCol(L, l, i + 1), [-1, -1]);
      Sl.push([[v.S[0]![0]!, v.S[0]![1]!], [v.S[1]![0]!, v.S[1]![1]!]]);
    }
    S.push(Sl); dX.push(mx); dY.push(my);
  }
  if (L.kind === "leaf-stage") {
    const M = L.M, r0 = offOf(L, 0) + 2 * M, r1 = offOf(L, 1) + 2 * M, w = L.w, q = P[0]!;
    const pc = thCol(L, 0, M), phi = X[pc]!, [sp, cp] = sinCosI(phi);
    put(rows, r0, thCol(L, 1, M), ONE); put(rows, r0, pc, [-1, -1]);
    for (const [c, v] of dX[1]!) put(rows, r0 + 1, c, v);
    for (const [c, v] of dX[0]!) put(rows, r0 + 1, c, neg(v));
    put(rows, r0 + 1, pc, scale(w, cp));
    for (const [c, v] of dY[1]!) put(rows, r0 + 2, c, v);
    for (const [c, v] of dY[0]!) put(rows, r0 + 2, c, neg(v));
    put(rows, r0 + 2, pc, scale(w, sp));
    put(rows, r1, alCol(L, 0), ONE); put(rows, r1, alCol(L, 1), ONE);
    put(rows, r1 + 1, beCol(L, 0), ONE); put(rows, r1 + 1, beCol(L, 1), ONE);
    // ∂/∂φ of −((Ra)_x fd_y − (Ra)_y fd_x)·q is ((Ra)_y fd_y + (Ra)_x fd_x)·q.
    const rax = sub(scale(L.a[0], cp), scale(L.a[1], sp)), ray = add(scale(L.a[0], sp), scale(L.a[1], cp));
    let dphi = mul(add(scale(L.fd[1], ray), scale(L.fd[0], rax)), q);
    for (let l = 0; l < 2; l++) {
      const y = L.yb[l]!, al = X[alCol(L, l)]!, be = X[beCol(L, l)]!;
      dphi = add(dphi, add(scale(-y, mul(cp, al)), scale(-y, mul(sp, be))));
      put(rows, r1 + 2, alCol(L, l), scale(-y, sp));
      put(rows, r1 + 2, beCol(L, l), scale(y, cp));
      put(rows, r1 + 2, kaCol(L, l, M), ONE);
    }
    put(rows, r1 + 2, pc, dphi);
  }
  return { rows, S };
}

// ------------------------------------------------------------------ float Newton, inverse
function solveDense(A: number[][], b: number[]): number[] | null {
  const n = b.length, a = A.map((r, i) => [...r, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (abs(a[r]![c]!) > abs(a[p]![c]!)) p = r;
    [a[c], a[p]] = [a[p]!, a[c]!];
    const d = a[c]![c]!;
    if (!(abs(d) > 1e-300)) return null;
    for (let r = c + 1; r < n; r++) {
      const f = a[r]![c]! / d;
      if (f !== 0) for (let k = c; k <= n; k++) a[r]![k] = a[r]![k]! - f * a[c]![k]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = a[r]![n]!;
    for (let k = r + 1; k < n; k++) s -= a[r]![k]! * x[k]!;
    x[r] = s / a[r]![r]!;
  }
  return x;
}
function invert(A: number[][]): number[][] | null {
  const n = A.length, a = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (abs(a[r]![c]!) > abs(a[p]![c]!)) p = r;
    [a[c], a[p]] = [a[p]!, a[c]!];
    const d = a[c]![c]!;
    if (!(abs(d) > 1e-300)) return null;
    for (let k = 0; k < 2 * n; k++) a[c]![k] = a[c]![k]! / d;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r]![c]!;
      if (f !== 0) for (let k = 0; k < 2 * n; k++) a[r]![k] = a[r]![k]! - f * a[c]![k]!;
    }
  }
  return a.map((r) => r.slice(n));
}
const nulls = (L: Layout) => Array.from({ length: L.leaves }, () => new Array<null>(L.M).fill(null));
function denseJ(L: Layout, u: readonly number[], P: readonly number[]): number[][] {
  const { rows } = evalJ(L, u.map(pt), P.map(pt), nulls(L), nulls(L));
  return rows.map((r) => { const v = new Array<number>(L.dim).fill(0); for (const [c, x] of r) v[c] = mid(x); return v; });
}
/** Newton on the truncated float model (the starting point only; nothing here is trusted). */
export function newton(L: Layout, u0: readonly number[], P: readonly number[], maxStep = Infinity): number[] | null {
  let u = [...u0];
  for (let it = 0; it < 40; it++) {
    const F = evalF(L, u.map(pt), P.map(pt), nulls(L)).map(mid);
    const d = solveDense(denseJ(L, u, P), F);
    if (!d) return null;
    const dn = max(...d.map(abs));
    if (!(dn <= maxStep)) return null;
    u = u.map((x, i) => x - d[i]!);
    if (dn < 1e-14 * (1 + max(...u.map(abs)))) return u;
  }
  return null;
}

// ------------------------------------------------------------------ Krawczyk on one band
export interface BandCert {
  readonly P: I[];
  readonly m: number[];
  readonly X: I[];
  readonly Y: number[][];
  readonly roughMid: Rough[][];
  readonly roughBox: Rough[][];
  readonly roughVar: I[][][][];
  /** (I − Y·J(X; P))·(X − m): kept so K(X; Q) for any Q ⊆ P costs one F. */
  readonly CX: I[];
  readonly S: I[][][][];
}
function mulYF(Y: readonly (readonly number[])[], F: readonly I[]): I[] {
  return Y.map((row) => { let s: I = ZERO; for (let c = 0; c < row.length; c++) s = add(s, scale(row[c]!, F[c]!)); return s; });
}
/** (I − Y·J)(X − m), row by row, J sparse. */
function cTimes(L: Layout, Y: readonly (readonly number[])[], rows: readonly Map<number, I>[], X: readonly I[], m: readonly number[]): I[] {
  const cols: { k: number; v: I }[][] = Array.from({ length: L.dim }, () => []);
  rows.forEach((r, k) => { for (const [c, v] of r) cols[c]!.push({ k, v }); });
  const dx = X.map((x, i) => sub(x, pt(m[i]!)));
  return Y.map((yr, r) => {
    let acc: I = ZERO;
    for (let c = 0; c < L.dim; c++) {
      let yj: I = ZERO;
      for (const e of cols[c]!) yj = add(yj, scale(yr[e.k]!, e.v));
      acc = add(acc, mul(sub(r === c ? ONE : ZERO, yj), dx[c]!));
    }
    return acc;
  });
}
function roughAll(L: Layout, u: readonly I[], P: readonly I[], withVar: boolean): { box: Rough[][]; vr: I[][][][] } | null {
  const h = h0(L), box: Rough[][] = [], vr: I[][][][] = [];
  for (let l = 0; l < L.leaves; l++) {
    const [al, be] = loads(L, u, P, l), bl: Rough[] = [], vl: I[][][] = [];
    for (let i = 0; i < L.M; i++) {
      const r = picardState(at(u, thCol(L, l, i)), at(u, kaCol(L, l, i)), al, be, h);
      if (!r) return null;
      bl.push(r);
      if (withVar) { const v = picardVar(r.T, al, be, h, L.D); if (!v) return null; vl.push(v); }
    }
    box.push(bl); vr.push(vl);
  }
  return { box, vr };
}
/** K(X; Q) for Q ⊆ P: m − Y·F(m; Q) + CX, met with X (the root lies in both). */
export function kAt(L: Layout, b: BandCert, Q: readonly I[]): I[] {
  const YF = mulYF(b.Y, evalF(L, b.m.map(pt), Q, b.roughMid));
  return b.X.map((x, r) => { const k = add(sub(pt(b.m[r]!), YF[r]!), b.CX[r]!); const g = meet(k, x); return g[0] <= g[1] ? g : k; });
}
/** Certify one band: Newton at its centre from `guess`, then ε-inflation until K(X) ⊂ int X. `target`: a box X
 *  must contain (a neighbour's face image, so the two are linked as one branch). */
export function certifyBand(L: Layout, P: readonly I[], guess: readonly number[], target?: readonly I[], maxStep = Infinity): BandCert | null {
  const Pm = P.map(mid);
  const m = newton(L, guess, Pm, maxStep);
  if (!m) return null;
  const Y = invert(denseJ(L, m, Pm));
  if (!Y) return null;
  const mI = m.map(pt);
  const rm = roughAll(L, mI, P, false);
  if (!rm) return null;
  const YF = mulYF(Y, evalF(L, mI, P, rm.box));
  const big = max(1e-13, ...YF.map(mag));
  let X: I[] = m.map((v, r) => { const rad = 2 * mag(YF[r]!) + 0.05 * big + 1e-12 * (1 + abs(v)); return [v - rad, v + rad]; });
  const cover = (x: I[]) => (target ? x.map((v, r) => grow(hull(v, target[r]!), 0.05)) : x);
  X = cover(X);
  const attempt = (Xa: I[]): { cert: BandCert | null; K: I[] | null } => {
    const rb = roughAll(L, Xa, P, true);
    if (!rb) return { cert: null, K: null };
    const J = evalJ(L, Xa, P, rb.box, rb.vr);
    const CX = cTimes(L, Y, J.rows, Xa, m);
    const K = Xa.map((_, r) => add(sub(pt(m[r]!), YF[r]!), CX[r]!));
    const ok = K.every((k, r) => inside(k, Xa[r]!));
    return { cert: ok ? { P: [...P], m, X: Xa, Y, roughMid: rm.box, roughBox: rb.box, roughVar: rb.vr, CX, S: J.S } : null, K };
  };
  let best: BandCert | null = null, lastK: I[] | null = null;
  for (let i = 0; i < 10 && !best; i++) {
    const r = attempt(X);
    if (r.cert) { best = r.cert; lastK = r.K; break; }
    if (!r.K) return null;
    X = cover(r.K.map((k, j) => { const g = grow(hull(k, pt(m[j]!)), 0.2); const p = 0.05 * wid(X[j]!); return [g[0] - p, g[1] + p] as I; }));
    if (!X.every((x) => wid(x) < 10)) return null;
  }
  // Tighten: a box just around K(X) usually contracts too, and holds the same unique root.
  for (let i = 0; i < 4 && best && lastK; i++) {
    const Xt = cover(lastK.map((k, j) => grow(hull(k, pt(m[j]!)), 0.02)));
    const r = attempt(Xt);
    if (!r.cert) break;
    const w0 = best.X.reduce((s, x) => s + wid(x), 0), w1 = r.cert.X.reduce((s, x) => s + wid(x), 0);
    if (!(w1 < 0.9 * w0)) { if (w1 < w0) best = r.cert; break; }
    best = r.cert; lastK = r.K;
  }
  return best;
}
/** Two touching bands hold one root on their common face: K(Xa; face) ⊆ Xb or K(Xb; face) ⊆ Xa. */
export function linked(L: Layout, a: BandCert, b: BandCert): boolean {
  const face = a.P.map((p, i) => meet(p, b.P[i]!));
  if (face.some((f) => f[0] > f[1])) return true;
  const sub_ = (x: readonly I[], y: readonly I[]) => x.every((v, i) => { const e = 1e-9 * wid(y[i]!) + 1e-15 * (1 + mag(y[i]!)); return v[0] >= y[i]![0] + e && v[1] <= y[i]![1] - e; });
  return sub_(kAt(L, a, face), b.X) || sub_(kAt(L, b, face), a.X);
}
export const faceImage = (L: Layout, a: BandCert, P: readonly I[]): I[] => kAt(L, a, a.P.map((p, i) => meet(p, P[i]!)));

// ------------------------------------------------------------------ summaries a checker re-derives
export interface PeakNode { readonly v: number; readonly node: number }
/** Astra's lower bound for one leaf on one band: the largest certified node minimum |κ|. */
export function peakLow(L: Layout, X: readonly I[], l: number): PeakNode {
  let best: PeakNode = { v: 0, node: 0 };
  for (let i = 0; i <= L.M; i++) { const v = mig(at(X, kaCol(L, l, i))); if (v > best.v) best = { v, node: i }; }
  return best;
}
export function peakHigh(L: Layout, b: BandCert, l: number): number {
  const h = h0(L), [al, be] = loads(L, b.X, b.P, l);
  let hi = 0;
  for (let i = 0; i < L.M; i++) hi = max(hi, mag(segKappa(at(b.X, thCol(L, l, i)), at(b.X, kaCol(L, l, i)), al, be, h, L.n, b.roughBox[l]![i]!)));
  return hi;
}
export function tipPos(L: Layout, X: readonly I[], P: readonly I[], roughBox: readonly (readonly Rough[])[], l: number): { X: I; Y: I } {
  const h = h0(L), [al, be] = loads(L, X, P, l);
  let x: I = ZERO, y: I = ZERO;
  for (let i = 0; i < L.M; i++) {
    const f = segFlow(at(X, thCol(L, l, i)), at(X, kaCol(L, l, i)), al, be, h, L.n, roughBox[l]![i]!);
    x = add(x, f.dx); y = add(y, f.dy);
  }
  return { X: x, Y: y };
}
export interface Jacobi { readonly pos: boolean; readonly crossed: boolean; readonly crossedBy: number; readonly v1: I; readonly vp1: I }
/** A decision margin the solver keeps so the checker, rounding a few ulps differently, reaches the same verdict. */
export const SAFE = 1e-12;
/** The Jacobi field v (v(0) = 0, v′(0) = 1) of one leaf: v > 0 on every segment (the first by v′ > 0), and (v, v′)(1). */
export function jacobi(L: Layout, b: BandCert, l: number): Jacobi {
  let v: I = ZERO, vp: I = ONE, pos = true, crossed = false, crossedBy = 0;
  for (let i = 0; i < L.M; i++) {
    const W = b.roughVar[l]![i]!;
    // The solver asks for a margin (SAFE) the checker's own arithmetic, a few ulps apart, cannot erase.
    if (i === 0) { if (!(W[1]![1]![0] > SAFE)) pos = false; }
    else if (!(add(mul(W[0]![0]!, v), mul(W[0]![1]!, vp))[0] > SAFE)) pos = false;
    const S = b.S[l]![i]!;
    [v, vp] = [add(mul(S[0]![0]!, v), mul(S[0]![1]!, vp)), add(mul(S[1]![0]!, v), mul(S[1]![1]!, vp))];
    if (v[1] < 0) { crossed = true; crossedBy = min(crossedBy, v[1]); }
  }
  return { pos, crossed, crossedBy, v1: v, vp1: vp };
}
export type StabVerdict = "stable" | "unstable" | "open";
export const cantileverVerdict = (j: Jacobi): StabVerdict =>
  j.pos && j.vp1[0] > SAFE ? "stable" : (j.pos && j.vp1[1] < -SAFE) || (j.crossed && j.crossedBy < -SAFE) ? "unstable" : "open";

// ------------------------------------------------------------------ the cantilever problem and its witness
export type CantileverLoad =
  | { readonly kind: "force"; readonly Fy: Band; readonly P: Band; readonly follower?: boolean }
  | { readonly kind: "ratio"; readonly alpha: Band; readonly beta: Band; readonly follower?: boolean };
export interface CantileverProblem {
  readonly kind: "cantilever";
  /** mm, mm, mm, MPa. Rectangular section b × t; I = b·t³/12. With a "ratio" load only L/t matters (t a band). */
  readonly beam: { readonly L: number; readonly t: Band; readonly b: Band; readonly E: Band };
  readonly load: CantileverLoad;
  readonly ends: { readonly base: "clamped"; readonly tip: "free" };
  /** The declared branch: a starting κ(0)·L for the float solve. Absent: continuation from the unloaded beam. */
  readonly seed?: { readonly kappa0: number };
}
export const ELASTICA_ASSUMES: readonly Assumption[] = [
  { id: "elastica-planar-euler-bernoulli", statement: "Planar bending of a uniform rectangular strip; plane sections stay plane and shear deformation is neglected (gated on L/t ≥ 20)." },
  { id: "elastica-inextensible", statement: "The centreline does not stretch: axial strain β·(t/L)²/12 is neglected (gated at 10⁻³)." },
  { id: "elastica-linear-moment", statement: "Moment = E·I·κ with E and the section declared as bands: large rotation, small strain. The material's own validity (stress below its reversible limit) is the material rows' gate." },
  { id: "elastica-dead-loads", statement: "Tip loads keep their direction as the beam bends (conservative). Follower loads are refused: a static elastica cannot see flutter (Beck's column)." },
  { id: "elastica-quasi-static", statement: "Equilibrium only: no inertia and no dynamics." },
  { id: "elastica-one-branch", statement: "The certificate names one root by its box (unique there for every load in the band). It does not claim that no other equilibrium exists elsewhere." },
];
export interface CantileverBandClaims {
  readonly tipAngle: I; readonly tipX: I; readonly tipY: I;
  readonly kLo: PeakNode; readonly kHi: number;
  readonly stab: { readonly verdict: StabVerdict; readonly v1: I; readonly vp1: I };
}
export interface StoredBand {
  readonly P: I[]; readonly m: number[]; readonly X: I[]; readonly Y: number[][];
  readonly roughMid: Rough[][]; readonly roughBox: Rough[][]; readonly roughVar: I[][][][];
}
export type Tree = { readonly leaf: number } | { readonly axis: number; readonly at: number; readonly lo: Tree; readonly hi: Tree };
export interface CantileverClaims {
  readonly status: "certified" | "not_proven";
  readonly reason: string;
  readonly alpha: I; readonly beta: I;
  readonly tipAngle: I; readonly tipX: I; readonly tipY: I;
  /** Normalized |κ|·L: lower by Astra's rule (band and node kept), upper over every segment. */
  readonly peak: { readonly lower: number; readonly upper: number; readonly band: number; readonly node: number };
  readonly rows: readonly ElasticRow[];
}
export interface CantileverWitness {
  readonly schema: typeof ELASTICA_SCHEMA;
  readonly kind: "cantilever";
  readonly problem: CantileverProblem;
  readonly assumes: readonly Assumption[];
  readonly proof: {
    readonly M: number; readonly order: number;
    /** The load box (α, β) the tree tiles: holds the declared one. */
    readonly root: I[];
    readonly tree: Tree | null;
    readonly bands: readonly (StoredBand & { readonly claims: CantileverBandClaims })[];
  };
  readonly claims: CantileverClaims;
  readonly digest: string;
  readonly storedDigest: string;
}
export interface CantileverAnswer extends CantileverClaims {
  readonly kind: "cantilever";
  readonly witness: CantileverWitness;
  readonly ms: number;
  readonly bandCount: number;
}
export interface SolveOptions { readonly M?: number; readonly order?: number; readonly maxBands?: number }

/** Load ratios from the declared beam and load: α = 12·Fy·L²/(E·b·t³), β likewise from P. */
export function cantileverRatios(p: CantileverProblem): { alpha: I; beta: I; slender: I } {
  const t: I = [p.beam.t[0], p.beam.t[1]];
  const slender = div(pt(p.beam.L), t);
  if (p.load.kind === "ratio") return { alpha: [p.load.alpha[0], p.load.alpha[1]], beta: [p.load.beta[0], p.load.beta[1]], slender };
  const den = mul(mul([p.beam.E[0], p.beam.E[1]], [p.beam.b[0], p.beam.b[1]]), mul(t, sqr(t)));
  const k = scale(12, sqr(pt(p.beam.L)));
  return { alpha: div(mul(k, [p.load.Fy[0], p.load.Fy[1]]), den), beta: div(mul(k, [p.load.P[0], p.load.P[1]]), den), slender };
}
/** The stated model range; null when inside. */
export function cantileverGate(p: CantileverProblem, r: { alpha: I; beta: I; slender: I }): string | null {
  if (p.load.follower) return "follower-load-not-modelled: a follower (tangential) tip load is not a dead load; refused";
  if (p.ends.base !== "clamped" || p.ends.tip !== "free") return "model-out-of-range: only a clamped root with a free tip is modelled";
  if (!(r.slender[0] >= SLENDER_MIN)) return `model-out-of-range: slenderness L/t ≥ ${SLENDER_MIN} not shown (shear neglected)`;
  if (!(mag(r.alpha) <= MAX_LOAD_RATIO && mag(r.beta) <= MAX_LOAD_RATIO)) return `model-out-of-range: load ratios |α|, |β| ≤ ${MAX_LOAD_RATIO}`;
  const ext = div(pt(mag(r.beta)), scale(12, sqr(r.slender)));
  if (!(ext[1] <= EXT_MAX)) return `model-out-of-range: axial strain β(t/L)²/12 ≤ ${EXT_MAX} not shown (extensibility neglected)`;
  return null;
}
/** Float RK4 from the root with κ0 (fills the node guess for a declared branch). */
function shootGuess(L: Layout, k0: number, al: number, be: number): number[] {
  const u = new Array<number>(L.dim).fill(0), sub_ = 64, h = 1 / (L.M * sub_);
  let th = 0, ka = k0;
  // Our own series trig (midpoints), not the engine's: every stored number stays the same on every engine.
  const f = (t: number, k: number) => { const [sn, cs] = sinCosPt(t); return [k, -al * mid(cs) - be * mid(sn)] as const; };
  u[0] = k0;
  for (let i = 1; i <= L.M; i++) {
    for (let j = 0; j < sub_; j++) {
      const a = f(th, ka), b = f(th + (h / 2) * a[0], ka + (h / 2) * a[1]), c = f(th + (h / 2) * b[0], ka + (h / 2) * b[1]), d = f(th + h * c[0], ka + h * c[1]);
      th += (h / 6) * (a[0] + 2 * b[0] + 2 * c[0] + d[0]); ka += (h / 6) * (a[1] + 2 * b[1] + 2 * c[1] + d[1]);
    }
    u[thCol(L, 0, i)] = th;
    if (kaCol(L, 0, i) >= 0) u[kaCol(L, 0, i)] = ka;
  }
  return u;
}
/** Continuation from the unloaded beam along the ray λ·(α, β), λ: 0 → 1, small steps (no branch jumping). */
function continueFromRest(L: Layout, P: readonly number[]): number[] | null {
  let u = new Array<number>(L.dim).fill(0), lam = 0, step = 0.05;
  while (lam < 1) {
    const next = min(1, lam + step);
    const v = newton(L, u, P.map((p) => p * next), 0.25);
    if (v && max(...v.map((x, i) => abs(x - u[i]!))) <= 0.3) { u = v; lam = next; step = min(0.2, step * 1.5); }
    else { step /= 2; if (step < 1e-4) return null; }
  }
  return u;
}
export function cantileverBandClaims(L: Layout, b: BandCert): CantileverBandClaims {
  const tp = tipPos(L, b.X, b.P, b.roughBox, 0), j = jacobi(L, b, 0);
  return {
    tipAngle: slack(b.X[thCol(L, 0, L.M)]!), tipX: slack(tp.X), tipY: slack(tp.Y),
    kLo: peakLow(L, b.X, 0), kHi: slack([0, peakHigh(L, b, 0)])[1],
    stab: { verdict: cantileverVerdict(j), v1: slack(j.v1), vp1: slack(j.vp1) },
  };
}
export const storeBand = (b: BandCert): StoredBand => ({ P: b.P, m: b.m, X: b.X, Y: b.Y, roughMid: b.roughMid, roughBox: b.roughBox, roughVar: b.roughVar });
const touching = (a: readonly I[], b: readonly I[]) => a.every((p, i) => p[0] <= b[i]![1] && b[i]![0] <= p[1]);

/** Solve the cantilever over its whole declared load box, or say why not. */
export function solveCantilever(p: CantileverProblem, opts: SolveOptions = {}): CantileverAnswer {
  const t0 = performance.now();
  const M = opts.M ?? 16, n = opts.order ?? 10, maxBands = opts.maxBands ?? 64;
  if (!(M >= 2 && (M & (M - 1)) === 0 && M <= 128)) throw new Error("M must be a power of two in [2, 128]");
  const L = layoutOf("cantilever", M, n);
  const r0 = cantileverRatios(p);
  const r = { alpha: slack(r0.alpha), beta: slack(r0.beta), slender: r0.slender };
  const root: I[] = [r.alpha, r.beta];
  let reason = cantileverGate(p, r) ?? "";
  const certs: BandCert[] = [];
  let tree: Tree | null = null;
  if (!reason) {
    const centre = root.map(mid);
    const guess = p.seed ? newton(L, shootGuess(L, p.seed.kappa0, centre[0]!, centre[1]!), centre) : continueFromRest(L, centre);
    if (!guess) reason = "no-start: the float solve found no root on the declared branch";
    else {
      // Follow the root from the parent's centre to this box's in small steps (never a jump to another branch).
      const track = (u: readonly number[], from: readonly number[], to: readonly number[]): number[] | null => {
        let v: number[] | null = [...u];
        for (let k = 1; k <= 4 && v; k++) v = newton(L, v, from.map((f, i) => f + ((to[i]! - f) * k) / 4), 0.3);
        return v;
      };
      const solveBox = (P: I[], g0: readonly number[], from: readonly number[], depth: number): Tree | null => {
        const g = track(g0, from, P.map(mid));
        const b = g ? certifyBand(L, P, g, undefined, 0.5) : null;
        if (b) { certs.push(b); return { leaf: certs.length - 1 }; }
        if (depth >= 8 || certs.length >= maxBands) return null;
        const axis = wid(P[0]!) / (1 + mag(P[0]!)) >= wid(P[1]!) / (1 + mag(P[1]!)) ? 0 : 1;
        const cut = mid(P[axis]!);
        if (!(cut > P[axis]![0] && cut < P[axis]![1])) return null;
        const lo = P.map((x, i) => (i === axis ? [x[0], cut] : x) as I), hi = P.map((x, i) => (i === axis ? [cut, x[1]] : x) as I);
        if (!g) return null;
        const tl = solveBox(lo, g, P.map(mid), depth + 1);
        if (!tl) return null;
        const th = solveBox(hi, certs[certs.length - 1]!.m, certs[certs.length - 1]!.P.map(mid), depth + 1);
        return th ? { axis, at: cut, lo: tl, hi: th } : null;
      };
      tree = solveBox(root, guess, centre, 0);
      if (!tree) reason = "not-certified: Krawczyk did not contract within the band budget (a fold, a bifurcation or a load past the mesh)";
      else {
        // Every touching pair must hold one root on its face; re-certify the later band to cover the earlier one's image.
        for (let round_ = 0; round_ < 3 && !reason; round_++) {
          let bad = false;
          for (let a = 0; a < certs.length; a++) for (let b = a + 1; b < certs.length; b++) {
            if (!touching(certs[a]!.P, certs[b]!.P) || linked(L, certs[a]!, certs[b]!)) continue;
            bad = true;
            const fix = certifyBand(L, certs[b]!.P, certs[b]!.m, faceImage(L, certs[a]!, certs[b]!.P));
            if (fix) certs[b] = fix;
          }
          if (!bad) break;
          if (round_ === 2) reason = "branch-link: two touching sub-bands could not be shown to hold the same root";
        }
      }
    }
  }
  const ok = !reason && tree !== null;
  const bands = ok ? certs.map((b) => ({ ...storeBand(b), claims: cantileverBandClaims(L, b) })) : [];
  const claims = cantileverClaims(ok, reason, r, bands.map((b) => b.claims));
  const body = { schema: ELASTICA_SCHEMA, kind: "cantilever" as const, problem: p, assumes: ELASTICA_ASSUMES, proof: { M, order: n, root, tree: ok ? tree : null, bands }, claims };
  const witness: CantileverWitness = { ...body, ...sealElastica(body) };
  return { kind: "cantilever", ...claims, witness, ms: performance.now() - t0, bandCount: bands.length };
}
/** Claims from the stored (slackened) band claims only, so the checker reaches the same bytes. */
export function cantileverClaims(ok: boolean, reason: string, r: { alpha: I; beta: I }, bc: readonly CantileverBandClaims[]): CantileverClaims {
  const nil: I = [0, 0];
  if (!ok || bc.length === 0) {
    return { status: "not_proven", reason: reason || "not-certified", alpha: r.alpha, beta: r.beta, tipAngle: nil, tipX: nil, tipY: nil, peak: { lower: 0, upper: 0, band: -1, node: -1 },
      rows: [{ id: "stability", status: "not_proven", value: nil, limit: 0, unit: "ratio", why: reason || "not certified" }] };
  }
  let tipAngle = bc[0]!.tipAngle, tipX = bc[0]!.tipX, tipY = bc[0]!.tipY, lower = Infinity, upper = 0, band = -1, node = -1, vp: I = bc[0]!.stab.vp1;
  bc.forEach((c, i) => {
    tipAngle = hull(tipAngle, c.tipAngle); tipX = hull(tipX, c.tipX); tipY = hull(tipY, c.tipY); vp = hull(vp, c.stab.vp1);
    if (c.kLo.v < lower) { lower = c.kLo.v; band = i; node = c.kLo.node; }
    upper = max(upper, c.kHi);
  });
  const verdicts = bc.map((c) => c.stab.verdict);
  const st: RowStatus = verdicts.some((v) => v === "unstable") ? "short" : verdicts.every((v) => v === "stable") ? "met" : "not_proven";
  const unstableAt = verdicts.indexOf("unstable");
  const why = st === "met" ? "v > 0 on (0, 1] and v′(1) > 0 on every sub-band: the second variation is positive definite"
    : st === "short" ? `sub-band ${unstableAt}: ${bc[unstableAt]!.stab.vp1[1] < 0 ? "v′(1) < 0" : "the Jacobi field changes sign (a conjugate point)"}: a stationary, unstable equilibrium`
    : "the Jacobi test did not decide on some sub-band";
  return { status: "certified", reason: "", alpha: r.alpha, beta: r.beta, tipAngle, tipX, tipY, peak: { lower, upper, band, node },
    rows: [{ id: "stability", status: st, value: vp, limit: 0, unit: "ratio", why }] };
}
/** digest: the declared view (schema, kind, problem, assumes, claims); storedDigest: everything as written. */
export function sealElastica(body: { readonly proof: unknown } & Record<string, unknown>): { digest: string; storedDigest: string } {
  const { proof, ...declared } = body;
  void proof;
  return { digest: elasticaSha(declared), storedDigest: elasticaSha(body) };
}
