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
 */
import { add, cosI, mul, neg, out, pt, recip, sinI, sub, type I } from "./interval";

export interface FollowerSpec {
  /** mm, hitch pin to the follower's axle midpoint (> 0). */
  readonly length: number;
  /** mm, hitch pin behind the leader's reference point (negative: ahead of it). */
  readonly offset: number;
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
  const eiLt = mul(e, iLt);
  /** F(ψ, κ) = Ls·(κ − (sin ψ − eκ cos ψ)/L_t). */
  const F = (Y: I, K: I): I => mul(L, sub(K, mul(sub(sinI(Y), mul(mul(e, K), cosI(Y))), iLt)));
  /** ∂F/∂ψ = −Ls·(cos ψ + eκ sin ψ)/L_t. */
  const Fpsi = (Y: I, K: I): I => neg(mul(L, mul(add(cosI(Y), mul(mul(e, K), sinI(Y))), iLt)));
  /** ∂F/∂κ·dκ/dφ = Ls·(1 + e cos ψ/L_t)·(k1 − k0). */
  const Fk = (Y: I): I => (same ? pt(0) : mul(mul(L, add(pt(1), mul(eiLt, cosI(Y)))), DK));
  let N = 4;
  while (N < 1 << 20 && Math.max(Math.abs(L[0]), Math.abs(L[1])) / N > stepMm) N *= 2;
  const hN = 1 / N;
  /** A priori box over a step of width h (fraction) from Y with curvatures K. */
  const apriori = (Y: I, h: I, K: I): I | null => {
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
  const step = (Y: I, phi0: number, h: I, B: I, K: I): I => {
    const m = pt((Y[0] + Y[1]) / 2), Km = kOf(pt(phi0));
    const D = add(mul(Fpsi(B, K), F(B, K)), Fk(B));
    const Ym = add(add(m, mul(h, F(m, Km))), mul(mul(mul(h, h), pt(0.5)), D));
    const J = expI(mul(h, Fpsi(B, K)));
    const Y1 = add(Ym, mul(J, sub(Y, m)));
    const T = add(Y, mul([0, h[1]], F(B, K)));
    const r = meet(Y1, meet(T, B));
    return r[0] <= r[1] ? r : Y1;
  };
  const nodes: I[] = [Y0], boxes: I[] = [], Ks: I[] = [];
  for (let j = 0; j < N; j++) {
    const K = kOf(out(j * hN, (j + 1) * hN)), h = pt(hN);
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
  const rate = (fa: number, fb: number, Y: I) => F(Y, kOf([fa, fb]));
  const kappa = (fa: number, fb: number) => kOf([fa, fb]);
  return { N, nodes, boxes, at, over, rate, kappa, end: nodes[N]! };
}

/** The hitch angle a constant-κ leader settles to (forward), from sin ψ − eκ cos ψ = κ·L_t, or null
 * when the follower can't settle (|κ|·√(L_t² − e²) ≥ 1 has no such angle). Floats, for reports. */
export function steadyHitch(spec: FollowerSpec, k: number): number | null {
  // sin ψ − eκ cos ψ = ρ sin(ψ − α), ρ = √(1 + e²κ²), tan α = eκ.
  const rho = Math.hypot(1, spec.offset * k), s = (k * spec.length) / rho;
  if (!(Math.abs(s) < 1)) return null;
  return Math.asin(s) + Math.atan(spec.offset * k);
}
