// SPDX-License-Identifier: Apache-2.0
/**
 * A sound enclosure for the follower ODE (workshop: ROLL.md §4, "Articulated trailer"). A trailer's
 * axle midpoint is dragged by a hitch pin that sits `offset` mm behind the leader's reference point
 * (the tractor's rear-axle midpoint; negative: ahead of it, a fifth wheel). With the hitch angle
 * ψ = leader heading − trailer heading (+ when the leader has turned left of the trailer), the
 * no-slip condition on the trailer axle gives, along the leader's signed path length s,
 *
 *   dψ/ds = κ − (sin ψ − e·κ·cos ψ) / L_t        (e = offset, L_t = hitch to trailer axle)
 *
 * a tractrix with no closed form once κ varies. The constraint is linear in the velocities, so the
 * same equation holds reversing (s decreasing), where it is unstable: the jackknife.
 *
 * Over a leader segment of signed length Ls with κ linear in the fraction φ ∈ [0, 1] (straight: 0,
 * arc: ±1/R, clothoid: k0 → k1) this runs in φ: ψ' = F(ψ, φ) = Ls·(κ(φ) − (sin ψ − eκ cos ψ)/L_t).
 * Validated integration, all in outward-rounded intervals (interval.ts), on a power-of-two grid:
 *  1. A priori enclosure (Picard–Lindelöf): a box B with Y₀ + [0, h]·F(B, κ(step)) ⊆ B holds ψ over
 *     the whole step for every start in Y₀. B is found by inflation and kept as T = Y₀ + [0, h]·F(B).
 *  2. A second-order Taylor step from the midpoint m of Y₀, with its Lagrange remainder over B:
 *     ψ(h; m) ∈ m + h·F(m, φ₀) + h²/2·F'(B), F' = F_ψ·F + F_κ·κ', and
 *  3. the mean value theorem in the start value: ψ(h; ψ₀) − ψ(h; m) = J·(ψ₀ − m), where the
 *     variational solution J = exp(∫ F_ψ) lies in exp(h·F_ψ(B)). So towing forward (F_ψ < 0)
 *     contracts the enclosure, as the real trailer does, instead of wrapping it wider.
 * exp, like cos and sin, is Math.exp widened by 4 ulps each way: hardened, not proven.
 * If no a priori box is found the run returns null (the caller fails closed).
 *
 * A tiller (a rear-steered trailer: the ladder truck's tillerman) steers the follower's axle by the
 * declared law δ = −g·ψ (g the gain; + left, so the rear swings out of the turn). The axle then rolls
 * along its own heading turned by δ: the pin and axle share their speed along the trailer, σ = cos ψ +
 * eκ sin ψ per unit of leader path, and across it the pin moves sin ψ − eκ cos ψ while the axle moves
 * σ·tan δ, so the trailer turns at (sin ψ − eκ cos ψ + σ·tan gψ)/L_t, which folds to
 *
 *   dψ/ds = κ − (sin mψ − eκ cos mψ) / (L_t·cos gψ),   m = 1 + g,
 *
 * the untillered equation at g = 0. Same integrator; cos gψ must stay positive (|gψ| < 90°: the caller
 * bounds it), else F is unbounded and the run returns null.
 */
import { DEG_TO_RAD, add, cosI, mul, neg, out, pt, recip, sinI, sqr, sub, type I } from "./interval";

export interface FollowerSpec {
  /** mm, hitch pin to the follower's axle midpoint (> 0). */
  readonly length: number;
  /** mm, hitch pin behind the leader's reference point (negative: ahead of it). */
  readonly offset: number;
  /** A tillerman's gain g: the follower's axle steers δ = −g·ψ (absent or 0: unsteered). */
  readonly tiller?: number;
}
export interface FollowerRun {
  /** Grid steps over the segment (a power of two). */
  readonly N: number;
  /** ψ at φ = j/N, j = 0…N. */
  readonly nodes: readonly I[];
  /** ψ over every φ in [j/N, (j+1)/N], j = 0…N−1 (the a priori boxes). */
  readonly boxes: readonly I[];
  /** ψ at the fraction f. */
  at(f: number): I;
  /** ψ over every fraction in [fa, fb]. */
  over(fa: number, fb: number): I;
  /** dψ/dφ over [fa, fb], for hitch angles in Y. */
  rate(fa: number, fb: number, Y: I): I;
  /** The leader's curvature over [fa, fb] (1/mm, + left). */
  kappa(fa: number, fb: number): I;
  readonly end: I;
}

const U = 2 ** -53, ETA = 2 ** -1074;
/** exp over an interval, widened by 4 ulps each way (hardened like cosI and sinI). */
export function expI(x: I): I {
  const a = Math.exp(x[0]), b = Math.exp(x[1]);
  return [Math.max(0, a - 4 * (a * Number.EPSILON) - ETA), b + 4 * (b * Number.EPSILON) + ETA + U * b];
}
const hull = (a: I, b: I): I => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
const meet = (a: I, b: I): I => [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
const within = (a: I, b: I) => a[0] >= b[0] && a[1] <= b[1];

/** Longest grid step along the leader, mm. */
export const FOLLOWER_STEP_MM = 5;

/**
 * Enclose ψ over one leader segment: signed length Ls (mm), curvature k0 → k1 over it (equal for an
 * arc or a straight), from the hitch angles Y0 (radians) at its start. Each may be an interval (an
 * arc's length and 1/R are not floats).
 */
export function followerRun(spec: FollowerSpec, Ls: number | I, k0: number | I, k1: number | I, Y0: I, stepMm = FOLLOWER_STEP_MM): FollowerRun | null {
  const L: I = typeof Ls === "number" ? pt(Ls) : Ls, K0: I = typeof k0 === "number" ? pt(k0) : k0, K1: I = typeof k1 === "number" ? pt(k1) : k1;
  if (!(spec.length > 0) || !Number.isFinite(spec.length) || !Number.isFinite(spec.offset) || ![...L, ...K0, ...K1, ...Y0].every(Number.isFinite)) return null;
  const iLt = recip(pt(spec.length)), e = pt(spec.offset), same = K0[0] === K1[0] && K0[1] === K1[1], DK = same ? pt(0) : sub(K1, K0);
  const kOf = (F: I): I => (same ? K0 : add(K0, mul(DK, F)));
  const eiLt = mul(e, iLt), g = spec.tiller ?? 0;
  if (!(Number.isFinite(g) && g >= 0)) return null;
  /** F(ψ, κ) = Ls·(κ − (sin ψ − eκ cos ψ)/L_t). */
  let F = (Y: I, K: I): I => mul(L, sub(K, mul(sub(sinI(Y), mul(mul(e, K), cosI(Y))), iLt)));
  /** ∂F/∂ψ = −Ls·(cos ψ + eκ sin ψ)/L_t. */
  let Fpsi = (Y: I, K: I): I => neg(mul(L, mul(add(cosI(Y), mul(mul(e, K), sinI(Y))), iLt)));
  /** ∂F/∂κ·dκ/dφ = Ls·(1 + e cos ψ/L_t)·(k1 − k0). */
  let Fk = (Y: I): I => (same ? pt(0) : mul(mul(L, add(pt(1), mul(eiLt, cosI(Y)))), DK));
  if (g > 0) {
    const G = pt(g), M = add(pt(1), G);
    /** With a tiller: F = Ls·(κ − (sin mψ − eκ cos mψ)/(L_t cos gψ)). */
    F = (Y, K) => { const mY = mul(M, Y); return mul(L, sub(K, mul(mul(sub(sinI(mY), mul(mul(e, K), cosI(mY))), iLt), recip(cosI(mul(G, Y)))))); };
    /** ∂F/∂ψ = −Ls·(m(cos mψ + eκ sin mψ)·cos gψ + g(sin mψ − eκ cos mψ)·sin gψ)/(L_t cos² gψ). */
    Fpsi = (Y, K) => {
      const mY = mul(M, Y), gY = mul(G, Y), eK = mul(e, K), cg = cosI(gY);
      const num = add(mul(mul(M, add(cosI(mY), mul(eK, sinI(mY)))), cg), mul(mul(G, sub(sinI(mY), mul(eK, cosI(mY)))), sinI(gY)));
      return neg(mul(L, mul(mul(num, iLt), recip(sqr(cg)))));
    };
    /** ∂F/∂κ·dκ/dφ = Ls·(1 + e cos mψ/(L_t cos gψ))·(k1 − k0). */
    Fk = (Y) => (same ? pt(0) : mul(mul(L, add(pt(1), mul(mul(eiLt, cosI(mul(M, Y))), recip(cosI(mul(G, Y)))))), DK));
  }
  const run = runCore(L, (Y, K: I) => F(Y, K), (Y, K: I) => Fpsi(Y, K), (Y) => Fk(Y), (j, hN) => kOf(out(j * hN, (j + 1) * hN)), (phi) => kOf(pt(phi)), (fa, fb) => kOf([fa, fb]), Y0, stepMm);
  return run && { ...run, kappa: (fa: number, fb: number) => kOf([fa, fb]) };
}

/**
 * The validated integrator shared by every follower run: ψ' = F(ψ, C) on a power-of-two grid in the
 * fraction φ over a leader of signed length L, where C carries what the leader does over a step (its
 * curvature, or a driven leader's speed and turn rate), from stepCtx (step j of N), pointCtx (at φ)
 * and rangeCtx (over [fa, fb]); Fpsi = ∂F/∂ψ and Fphi = ∂F/∂φ through C. Null: no a priori box.
 */
function runCore<C>(L: I, F: (Y: I, C: C) => I, Fpsi: (Y: I, C: C) => I, Fphi: (Y: I, C: C) => I, stepCtx: (j: number, hN: number) => C, pointCtx: (phi: number) => C, rangeCtx: (fa: number, fb: number) => C, Y0: I, stepMm: number): Omit<FollowerRun, "kappa"> | null {
  let N = 4;
  while (N < 1 << 20 && Math.max(Math.abs(L[0]), Math.abs(L[1])) / N > stepMm) N *= 2;
  const hN = 1 / N;
  /** A priori box over a step of width h (fraction) from Y with curvatures K. */
  const apriori = (Y: I, h: I, K: C): I | null => {
    const H: I = [0, h[1]];
    let B = add(Y, mul(H, F(Y, K)));
    for (let it = 0; it < 30; it++) {
      const w = B[1] - B[0], g = 0.1 * w + 1e-12 * (1 + Math.abs(B[0]) + Math.abs(B[1]));
      const Bw: I = [B[0] - g, B[1] + g];
      const T = add(Y, mul(H, F(Bw, K)));
      if (within(T, Bw)) return hull(T, Y);
      B = hull(T, Bw);
    }
    return null;
  };
  /** One validated step of width h from Y at φ0, with a priori box B over it. */
  const step = (Y: I, phi0: number, h: I, B: I, K: C): I => {
    const m = pt((Y[0] + Y[1]) / 2), Km = pointCtx(phi0);
    const D = add(mul(Fpsi(B, K), F(B, K)), Fphi(B, K));
    const Ym = add(add(m, mul(h, F(m, Km))), mul(mul(mul(h, h), pt(0.5)), D));
    const J = expI(mul(h, Fpsi(B, K)));
    const Y1 = add(Ym, mul(J, sub(Y, m)));
    const T = add(Y, mul([0, h[1]], F(B, K)));
    const r = meet(Y1, meet(T, B));
    return r[0] <= r[1] ? r : Y1;
  };
  const nodes: I[] = [Y0], boxes: I[] = [], Ks: C[] = [];
  for (let j = 0; j < N; j++) {
    const K = stepCtx(j, hN), h = pt(hN);
    const B = apriori(nodes[j]!, h, K);
    if (!B) return null;
    boxes.push(B); Ks.push(K);
    nodes.push(step(nodes[j]!, j * hN, h, B, K));
  }
  const cell = (f: number) => Math.min(N - 1, Math.max(0, Math.floor(f * N)));
  const at = (f: number): I => {
    const j = cell(f);
    if (f === j * hN) return nodes[j]!;
    if (f >= 1) return nodes[N]!;
    const h = sub(pt(f), pt(j * hN));
    return step(nodes[j]!, j * hN, [Math.max(0, h[0]), h[1]], boxes[j]!, Ks[j]!);
  };
  /** ψ over [fa, fb] inside step j: from ψ(fa), plus [0, fb − fa] times F over the step's box. */
  const inStep = (j: number, fa: number, fb: number): I => {
    const Y = fa === j * hN ? nodes[j]! : step(nodes[j]!, j * hN, [Math.max(0, sub(pt(fa), pt(j * hN))[0]), sub(pt(fa), pt(j * hN))[1]], boxes[j]!, Ks[j]!);
    return meet(add(Y, mul([0, sub(pt(fb), pt(fa))[1]], F(boxes[j]!, Ks[j]!))), boxes[j]!);
  };
  const over = (fa: number, fb: number): I => {
    const ja = cell(fa), jb = cell(fb);
    if (fa === fb) return at(fa);
    if (ja === jb) return inStep(ja, fa, fb);
    let r = inStep(ja, fa, (ja + 1) * hN);
    for (let j = ja + 1; j < jb; j++) r = hull(r, boxes[j]!);
    return hull(r, inStep(jb, jb * hN, fb));
  };
  const rate = (fa: number, fb: number, Y: I) => F(Y, rangeCtx(fa, fb));
  return { N, nodes, boxes, at, over, rate, end: nodes[N]! };
}

/**
 * A follower whose leader is itself a follower (a cascade): a trailer behind a tractor whose front axle
 * drives the path while its body follows (geometry/swept-path.ts: front-axle clothoids). The leader's
 * reference point then rolls at v = Ls·cos δ and turns at ω = Ls·sin δ / W per unit fraction (δ the
 * steering angle, enclosed by `steer`, a run over the same front path of signed length Ls; W the
 * wheelbase), so its curvature is tan δ / W and, multiplying the κ form through by v,
 *
 *   dψ/dφ = ω − (v·sin mψ − e·ω·cos mψ) / (L_t·cos gψ)     (m = 1 + g; g = 0 untillered)
 *
 * with ∂/∂φ through v' = −Ls·sin δ·δ', ω' = Ls·cos δ·δ'/W, δ' the steering run's own rate over the
 * step. Same integrator and grid rule as followerRun; kappa reports tan δ / W. Null: no a priori box.
 */
export function drivenRun(spec: FollowerSpec, Ls: number, steer: FollowerRun, wheelbase: number, Y0: I, stepMm = FOLLOWER_STEP_MM, sched?: SteerSchedule): FollowerRun | null {
  if (!(spec.length > 0) || !Number.isFinite(spec.length) || !Number.isFinite(spec.offset) || !(wheelbase > 0) || !Number.isFinite(wheelbase) || ![Ls, ...Y0].every(Number.isFinite)) return null;
  const g = spec.tiller ?? 0;
  if (!(Number.isFinite(g) && g >= 0)) return null;
  const L = pt(Ls), iLt = recip(pt(spec.length)), iW = recip(pt(wheelbase)), e = pt(spec.offset), G = pt(g), M = add(pt(1), G);
  type Lead = { v: I; w: I; dv: I; dw: I };
  const lead = (D: I, dD: I): Lead => {
    const c = cosI(D), s = sinI(D);
    return { v: mul(L, c), w: mul(mul(L, s), iW), dv: neg(mul(mul(L, s), dD)), dw: mul(mul(mul(L, c), dD), iW) };
  };
  const ZERO = pt(0);
  /** The pin's sideways speed over the axle's, and the trailer's turn rate (per unit fraction). */
  const S = (Y: I, v: I, w: I): I => { const mY = mul(M, Y); return sub(mul(v, sinI(mY)), mul(mul(e, w), cosI(mY))); };
  const ic = (Y: I): I => (g > 0 ? recip(cosI(mul(G, Y))) : pt(1));
  const F = (Y: I, C: Lead): I => sub(C.w, mul(mul(S(Y, C.v, C.w), iLt), ic(Y)));
  /** ∂F/∂ψ = −(m(v cos mψ + eω sin mψ)·cos gψ + g(v sin mψ − eω cos mψ)·sin gψ)/(L_t cos² gψ). */
  const Fpsi = (Y: I, C: Lead): I => {
    const mY = mul(M, Y), gY = mul(G, Y), q = ic(Y);
    const num = add(mul(mul(M, add(mul(C.v, cosI(mY)), mul(mul(e, C.w), sinI(mY)))), cosI(gY)), mul(mul(G, S(Y, C.v, C.w)), sinI(gY)));
    return neg(mul(mul(num, iLt), sqr(q)));
  };
  /** ∂F/∂φ = ω' − (v' sin mψ − eω' cos mψ)/(L_t cos gψ). */
  const Fphi = (Y: I, C: Lead): I => sub(C.dw, mul(mul(S(Y, C.dv, C.dw), iLt), ic(Y)));
  const stepCtx = (j: number, hN: number): Lead => { const fa = j * hN, fb = (j + 1) * hN, D = steer.over(fa, fb); return lead(D, steer.rate(fa, fb, D)); };
  const pointCtx = (phi: number): Lead => lead(steer.at(phi), ZERO);
  const rangeCtx = (fa: number, fb: number): Lead => { const D = steer.over(fa, fb); return lead(D, steer.rate(fa, fb, D)); };
  const kappa = (fa: number, fb: number) => { const D = steer.over(fa, fb); return mul(mul(sinI(D), recip(cosI(D))), iW); };
  if (sched) {
    // A scheduled tiller δt(φ) (u = ψ − δt): F = ω − (v sin u − eω cos u)/(L_t cos δt), F_ψ = −(v cos u + eω sin u)/(L_t cos δt),
    // F_φ = ω' − (v' sin u − eω' cos u)/(L_t cos δt) + δt'·(v cos ψ + eω sin ψ)/(L_t cos² δt).
    type SL = Lead & { d: I; dd: I };
    const Fs = (Y: I, C: SL): I => { const u = sub(Y, C.d); return sub(C.w, mul(mul(sub(mul(C.v, sinI(u)), mul(mul(e, C.w), cosI(u))), iLt), recip(cosI(C.d)))); };
    const Fspsi = (Y: I, C: SL): I => { const u = sub(Y, C.d); return neg(mul(mul(add(mul(C.v, cosI(u)), mul(mul(e, C.w), sinI(u))), iLt), recip(cosI(C.d)))); };
    const Fsphi = (Y: I, C: SL): I => {
      const u = sub(Y, C.d), ic = recip(cosI(C.d));
      return add(sub(C.dw, mul(mul(sub(mul(C.dv, sinI(u)), mul(mul(e, C.dw), cosI(u))), iLt), ic)), mul(mul(mul(C.dd, add(mul(C.v, cosI(Y)), mul(mul(e, C.w), sinI(Y)))), iLt), sqr(ic)));
    };
    const at = (fa: number, fb: number): SL => ({ ...rangeCtx(fa, fb), d: sched.over(fa, fb), dd: sched.rate(fa, fb) });
    const run = runCore(L, Fs, Fspsi, Fsphi, (j, hN) => at(j * hN, (j + 1) * hN), (phi) => ({ ...pointCtx(phi), d: sched.over(phi, phi), dd: ZERO }), at, Y0, stepMm);
    return run && { ...run, kappa };
  }
  const run = runCore(L, F, Fpsi, Fphi, stepCtx, pointCtx, rangeCtx, Y0, stepMm);
  return run && { ...run, kappa };
}

/** A tiller's steering schedule over one segment: the axle's angle δt (radians, + left) and its rate per
 * unit fraction, enclosed over a fraction range. */
export interface SteerSchedule { over(fa: number, fb: number): I; rate(fa: number, fb: number): I }
/** A knot of a tiller schedule: at route length `at` (mm) the axle is steered `deg` (+ left). */
export interface TillerKnot { readonly at: number; readonly deg: number }
/**
 * The schedule δt(s), piecewise linear in route length s between knots (constant before the first and
 * after the last), over a segment of route length `len` starting at `at`: s = at + len·φ. Over a fraction
 * range: the hull, over the pieces it meets, of each piece's line on the clipped span; the rate: the hull
 * of those pieces' slopes times len (both one-sided slopes at a knot), so a Taylor remainder over a step
 * holds across a kink (ψ' stays continuous, ψ'' is bounded by them).
 */
export function scheduleOn(knots: readonly TillerKnot[], at: number, len: number): SteerSchedule {
  const S = knots.map((k) => pt(k.at)), D = knots.map((k) => mul(pt(k.deg), DEG_TO_RAD)), n = knots.length, Lp = pt(len);
  const slope = (k: number): I => mul(sub(D[k + 1]!, D[k]!), recip(sub(S[k + 1]!, S[k]!)));
  const span = (fa: number, fb: number): I => add(pt(at), mul(Lp, [fa, fb]));
  const hullN = (r: I | null, x: I): I => (r ? [Math.min(r[0], x[0]), Math.max(r[1], x[1])] : x);
  const over = (fa: number, fb: number): I => {
    const s = span(fa, fb);
    let r: I | null = null;
    if (s[0] <= knots[0]!.at) r = hullN(r, D[0]!);
    if (s[1] >= knots[n - 1]!.at) r = hullN(r, D[n - 1]!);
    for (let k = 0; k < n - 1; k++) {
      const lo = Math.max(s[0], knots[k]!.at), hi = Math.min(s[1], knots[k + 1]!.at);
      if (lo <= hi) r = hullN(r, add(D[k]!, mul(sub([lo, hi], S[k]!), slope(k))));
    }
    return r!;
  };
  const rate = (fa: number, fb: number): I => {
    const s = span(fa, fb);
    let r: I | null = null;
    if (s[0] <= knots[0]!.at || s[1] >= knots[n - 1]!.at) r = pt(0);
    for (let k = 0; k < n - 1; k++) if (Math.max(s[0], knots[k]!.at) <= Math.min(s[1], knots[k + 1]!.at)) r = hullN(r, mul(slope(k), Lp));
    return r!;
  };
  return { over, rate };
}

/**
 * A follower whose axle is steered by a schedule δt(φ) instead of the gain law (u = ψ − δt):
 *
 *   dψ/dφ = Ls·(κ − (sin u − eκ cos u) / (L_t·cos δt))
 *
 * (the gain law is δt = −gψ: u = mψ); F_ψ = −Ls·(cos u + eκ sin u)/(L_t cos δt), and through φ, F_φ =
 * Ls·(κ'·(1 + e cos u/(L_t cos δt)) + δt'·(cos ψ + eκ sin ψ)/(L_t cos² δt)). The caller holds |δt| < 90°.
 */
export function scheduledRun(spec: FollowerSpec, Ls: number | I, k0: number | I, k1: number | I, Y0: I, sched: SteerSchedule, stepMm = FOLLOWER_STEP_MM): FollowerRun | null {
  const L: I = typeof Ls === "number" ? pt(Ls) : Ls, K0: I = typeof k0 === "number" ? pt(k0) : k0, K1: I = typeof k1 === "number" ? pt(k1) : k1;
  if (!(spec.length > 0) || !Number.isFinite(spec.length) || !Number.isFinite(spec.offset) || ![...L, ...K0, ...K1, ...Y0].every(Number.isFinite)) return null;
  const iLt = recip(pt(spec.length)), e = pt(spec.offset), DK = sub(K1, K0), kOf = (F: I): I => add(K0, mul(DK, F));
  type C = { K: I; d: I; dd: I };
  const F = (Y: I, c: C): I => { const u = sub(Y, c.d); return mul(L, sub(c.K, mul(mul(sub(sinI(u), mul(mul(e, c.K), cosI(u))), iLt), recip(cosI(c.d))))); };
  const Fpsi = (Y: I, c: C): I => { const u = sub(Y, c.d); return neg(mul(L, mul(mul(add(cosI(u), mul(mul(e, c.K), sinI(u))), iLt), recip(cosI(c.d))))); };
  const Fphi = (Y: I, c: C): I => {
    const u = sub(Y, c.d), ic = recip(cosI(c.d));
    return mul(L, add(mul(DK, add(pt(1), mul(mul(mul(e, cosI(u)), iLt), ic))), mul(mul(mul(c.dd, add(cosI(Y), mul(mul(e, c.K), sinI(Y)))), iLt), sqr(ic))));
  };
  const range = (fa: number, fb: number): C => ({ K: kOf([fa, fb]), d: sched.over(fa, fb), dd: sched.rate(fa, fb) });
  const run = runCore(L, F, Fpsi, Fphi, (j, hN) => ({ K: kOf(out(j * hN, (j + 1) * hN)), d: sched.over(j * hN, (j + 1) * hN), dd: sched.rate(j * hN, (j + 1) * hN) }), (phi) => ({ K: kOf(pt(phi)), d: sched.over(phi, phi), dd: pt(0) }), range, Y0, stepMm);
  return run && { ...run, kappa: (fa: number, fb: number) => kOf([fa, fb]) };
}

/** The hitch angle a constant-κ leader settles to (forward), from sin ψ − eκ cos ψ = κ·L_t, or null
 * when the follower can't settle (|κ|·√(L_t² − e²) ≥ 1 has no such angle). Floats, for reports. */
export function steadyHitch(spec: FollowerSpec, k: number): number | null {
  // sin ψ − eκ cos ψ = ρ sin(ψ − α), ρ = √(1 + e²κ²), tan α = eκ.
  const rho = Math.hypot(1, spec.offset * k), s = (k * spec.length) / rho;
  if (!(Math.abs(s) < 1)) return null;
  return Math.asin(s) + Math.atan(spec.offset * k);
}

/** With a tiller (gain g > 0): the forward steady angle on a constant-κ leader, from sin mψ − eκ cos mψ =
 * κ·L_t·cos gψ (m = 1 + g), the root nearest 0 with |gψ| < 90°, found by bisection in floats (reported),
 * or null when there is none. Closed form at e = 0, g = 1: sin ψ = κ·L_t/2. */
export function steadyTillerHitch(spec: FollowerSpec, k: number): number | null {
  const g = spec.tiller ?? 0, m = 1 + g, e = spec.offset, Lt = spec.length;
  if (!(g > 0)) return steadyHitch(spec, k);
  const f = (p: number) => Math.sin(m * p) - e * k * Math.cos(m * p) - k * Lt * Math.cos(g * p);
  const top = Math.min(Math.PI / 2 / g, Math.PI) * Math.sign(k || 1) * (1 - 1e-9);
  const n = 2000;
  let a = 0, fa = f(0);
  if (fa === 0) return 0;
  for (let i = 1; i <= n; i++) {
    const b = top * i / n, fb = f(b);
    if (fa * fb <= 0) {
      let lo = a, hi = b;
      for (let it = 0; it < 200; it++) { const c = (lo + hi) / 2; if (f(lo) * f(c) <= 0) hi = c; else lo = c; }
      return (lo + hi) / 2;
    }
    a = b; fa = fb;
  }
  return null;
}

/** What a leader's reference point does per unit fraction of a segment, enclosed over a fraction range:
 * its speed v along its own heading, its turn rate ω, and their rates v', ω' (per unit fraction). A
 * tractor on a rear-axle path of signed length Ls and curvature κ: v = Ls, ω = Ls·κ, v' = 0, ω' = Ls·κ';
 * behind a front-axle clothoid: v = Ls·cos δ, ω = Ls·sin δ / W (drivenRun's leader). */
export interface Lead { readonly v: I; readonly w: I; readonly dv: I; readonly dw: I;
  /** A sideways speed of the reference point (+ left of its heading, per unit fraction) and its rate: a tillered
   * trailer's steered axle, which does not roll straight along its own heading. Absent: none. */
  readonly u?: I; readonly du?: I }

/**
 * An (untillered) trailer's axle midpoint as the leader of a second trailer (a B-train, a dolly train).
 * With the tractor's lead (v, ω) and the first hitch angle ψ₁ (and its rate ψ₁'), the axle rolls along the
 * trailer's own heading at v₁ = v cos ψ₁ + e₁ω sin ψ₁ and the trailer turns at ω₁ = (v sin ψ₁ − e₁ω cos ψ₁)/L₁
 * (the hitch angle's own equation, ψ₁' = ω − ω₁), so by the chain rule
 *   v₁' = v' cos ψ₁ − v sin ψ₁·ψ₁' + e₁(ω' sin ψ₁ + ω cos ψ₁·ψ₁'),
 *   ω₁' = (v' sin ψ₁ + v cos ψ₁·ψ₁' − e₁(ω' cos ψ₁ − ω sin ψ₁·ψ₁'))/L₁.
 * The axle has no sideways speed (no tiller): that is what lets it lead the next follower like a tractor. Its own
 * leader may move sideways (u: a tillered trailer's axle ahead of a dolly), which adds −u sin ψ₁ to v₁ and u cos ψ₁/L₁ to ω₁.
 */
export function trailerLead(spec: FollowerSpec, tractor: Lead, Y: I, dY: I): Lead {
  if ((spec.tiller ?? 0) > 0) return tilleredLead(spec, tractor, Y, dY);
  const e = pt(spec.offset), iL = recip(pt(spec.length)), c = cosI(Y), s = sinI(Y);
  const v = add(mul(tractor.v, c), mul(mul(e, tractor.w), s));
  const w = mul(sub(mul(tractor.v, s), mul(mul(e, tractor.w), c)), iL);
  const dv = add(sub(mul(tractor.dv, c), mul(mul(tractor.v, s), dY)), mul(e, add(mul(tractor.dw, s), mul(mul(tractor.w, c), dY))));
  const dw = mul(sub(add(mul(tractor.dv, s), mul(mul(tractor.v, c), dY)), mul(e, sub(mul(tractor.dw, c), mul(mul(tractor.w, s), dY)))), iL);
  if (!tractor.u) return { v, w, dv, dw };
  // A leader that moves sideways at u (a tillered trailer's axle, leading a dolly): its pin moves (v, u − eω) in the
  // leader's frame, so along this unit less u sin ψ, across it more u cos ψ: v₁ −= u sin ψ, ω₁ += u cos ψ / L, and
  // v₁' −= u' sin ψ + u cos ψ·ψ', ω₁' += (u' cos ψ − u sin ψ·ψ')/L.
  const u = tractor.u, du = tractor.du ?? pt(0);
  return { v: sub(v, mul(u, s)), w: add(w, mul(mul(u, c), iL)), dv: sub(dv, add(mul(du, s), mul(mul(u, c), dY))), dw: add(dw, mul(sub(mul(du, c), mul(mul(u, s), dY)), iL)) };
}

/**
 * A TILLERED trailer's axle midpoint as a leader (its axle steered δ = −gψ₁ by the tillerman's gain law, m = 1 + g):
 * the pin and the axle share their speed along the trailer, σ = v cos ψ₁ + e₁ω sin ψ₁, and the steered axle also
 * moves sideways at u = σ·tan δ = −σ·tan gψ₁, while the trailer turns at ω₁ = (v sin mψ₁ − e₁ω cos mψ₁)/(L₁ cos gψ₁)
 * (ω − ψ₁', the tillered hitch equation). By the chain rule, with c = cos gψ₁,
 *   σ' = v' cos ψ₁ − v sin ψ₁·ψ₁' + e₁(ω' sin ψ₁ + ω cos ψ₁·ψ₁'),   u' = −σ'·tan gψ₁ − σ·g·ψ₁'/c²,
 *   ω₁' = (v' sin mψ₁ + m v cos mψ₁·ψ₁' − e₁(ω' cos mψ₁ − m ω sin mψ₁·ψ₁'))/(L₁ c) + ω₁·g·tan gψ₁·ψ₁'.
 * The tractor has no sideways speed. The caller holds |gψ₁| < 90°.
 */
export function tilleredLead(spec: FollowerSpec, tractor: Lead, Y: I, dY: I): Lead {
  const e = pt(spec.offset), iL = recip(pt(spec.length)), G = pt(spec.tiller ?? 0), M = add(pt(1), G), c = cosI(Y), s = sinI(Y);
  const mY = mul(M, Y), cm = cosI(mY), sm = sinI(mY), gY = mul(G, Y), ic = recip(cosI(gY)), tg = mul(sinI(gY), ic);
  const v = add(mul(tractor.v, c), mul(mul(e, tractor.w), s));
  const dv = add(sub(mul(tractor.dv, c), mul(mul(tractor.v, s), dY)), mul(e, add(mul(tractor.dw, s), mul(mul(tractor.w, c), dY))));
  const w = mul(mul(sub(mul(tractor.v, sm), mul(mul(e, tractor.w), cm)), iL), ic);
  const dS = sub(add(mul(tractor.dv, sm), mul(mul(mul(M, tractor.v), cm), dY)), mul(e, sub(mul(tractor.dw, cm), mul(mul(mul(M, tractor.w), sm), dY))));
  const dw = add(mul(mul(dS, iL), ic), mul(mul(mul(w, G), tg), dY));
  return { v, w, dv, dw, u: neg(mul(v, tg)), du: neg(add(mul(dv, tg), mul(mul(mul(v, G), dY), sqr(ic)))) };
}

/**
 * A follower behind a leader given by its lead (Lead) over each step, at a point and over a range: the
 * second trailer of a B-train, whose leader is the first trailer's axle (trailerLead of the first run). As
 * in drivenRun (untillered), per unit fraction
 *
 *   dψ/dφ = ω − (v sin ψ − e ω cos ψ) / L_t,   F_ψ = −(v cos ψ + e ω sin ψ)/L_t,   F_φ = ω' − (v' sin ψ − e ω' cos ψ)/L_t.
 *
 * The leader is one true (unknown) motion inside its enclosures, so the same validated step holds: the a
 * priori box, the Taylor remainder over it and the Jacobian in the start value all take the leader as an
 * interval. Ls only sets the grid (|Ls| / stepMm steps, a power of two, as every run). kappa reports ω/v (the
 * whole line where v may vanish). Null: no a priori box.
 */
export function chainedRun(spec: FollowerSpec, Ls: number | I, step: (fa: number, fb: number) => Lead, atPoint: (phi: number) => Lead, Y0: I, stepMm = FOLLOWER_STEP_MM): FollowerRun | null {
  const L: I = typeof Ls === "number" ? pt(Ls) : Ls;
  if (!(spec.length > 0) || !Number.isFinite(spec.length) || !Number.isFinite(spec.offset) || (spec.tiller ?? 0) !== 0 || ![...L, ...Y0].every(Number.isFinite)) return null;
  const iLt = recip(pt(spec.length)), e = pt(spec.offset);
  // A leader with a sideways speed u (a tillered trailer's axle) adds u cos ψ to the pin's sideways speed:
  // F = ω − (v sin ψ − eω cos ψ + u cos ψ)/L_t, F_ψ = −(v cos ψ + eω sin ψ − u sin ψ)/L_t, F_φ likewise with u'.
  const S = (Y: I, v: I, w: I, u?: I): I => (u ? add(sub(mul(v, sinI(Y)), mul(mul(e, w), cosI(Y))), mul(u, cosI(Y))) : sub(mul(v, sinI(Y)), mul(mul(e, w), cosI(Y))));
  const F = (Y: I, C: Lead): I => sub(C.w, mul(S(Y, C.v, C.w, C.u), iLt));
  const Fpsi = (Y: I, C: Lead): I => neg(mul(C.u ? sub(add(mul(C.v, cosI(Y)), mul(mul(e, C.w), sinI(Y))), mul(C.u, sinI(Y))) : add(mul(C.v, cosI(Y)), mul(mul(e, C.w), sinI(Y))), iLt));
  const Fphi = (Y: I, C: Lead): I => sub(C.dw, mul(S(Y, C.dv, C.dw, C.du), iLt));
  const kappa = (fa: number, fb: number): I => { const C = step(fa, fb); return C.v[0] > 0 || C.v[1] < 0 ? mul(C.w, recip(C.v)) : [-Infinity, Infinity]; };
  const run = runCore(L, F, Fpsi, Fphi, (j, hN) => step(j * hN, (j + 1) * hN), atPoint, step, Y0, stepMm);
  return run && { ...run, kappa };
}

/** The steady hitch angle on a constant-κ leader for a trailer whose axle is held at a fixed steer δt
 * (+ left; a scheduled tiller constant over the segment): sin(ψ − δt) − eκ cos(ψ − δt) = κ·L_t·cos δt, so
 * ψ = δt + asin(κ·L_t·cos δt / √(1 + e²κ²)) + atan(eκ), or null when it has no such angle. Floats, for reports. */
export function steadySteeredHitch(spec: FollowerSpec, k: number, deltaRad: number): number | null {
  const rho = Math.hypot(1, spec.offset * k), s = (k * spec.length * Math.cos(deltaRad)) / rho;
  if (!(Math.abs(s) < 1)) return null;
  return deltaRad + Math.asin(s) + Math.atan(spec.offset * k);
}
