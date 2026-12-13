// SPDX-License-Identifier: Apache-2.0
/**
 * Toy: one closed chain, certified over a whole driver range.
 *
 * One side of a four-fold door seen in plan. The jamb leaf (length a) turns about the
 * jamb hinge at the origin by the driver angle θ. The second leaf (length b) hangs from
 * its free edge, and its far edge rides an overhead track on the line y = e. With s the
 * far edge's position along the track, the loop closes when
 *
 *   F(s, θ) = (s − a cos θ)² + (e − a sin θ)² − b² = 0.
 *
 * Over each driver interval Θ, a 1D parametric Krawczyk test (Neon's report, after
 * Martin et al. 2013) proves at once that the far edge has exactly one position in a box
 * X for every θ in Θ, and that ∂F/∂s never vanishes there, so the linkage doesn't bind.
 * Consecutive boxes must share that position at their common angle, so the proof is one
 * continuous branch. Arithmetic is outward-rounded (Rump's fixed-rounding enclosure:
 * widen each round-to-nearest result by u(1+2u)|c| + η). Math.cos and Math.sin are
 * also widened by 4 ulps each way. That hardens them, but ECMA-262 bounds neither.
 */
type I = readonly [number, number];
const U = 2 ** -53, ETA = 2 ** -1074, PHI = U * (1 + 2 * U);
const out = (lo: number, hi: number): I => [lo - (PHI * Math.abs(lo) + ETA), hi + (PHI * Math.abs(hi) + ETA)];
const pt = (x: number): I => [x, x];
const add = (x: I, y: I) => out(x[0] + y[0], x[1] + y[1]);
const sub = (x: I, y: I) => out(x[0] - y[1], x[1] - y[0]);
function mul(x: I, y: I): I {
  const p = [x[0] * y[0], x[0] * y[1], x[1] * y[0], x[1] * y[1]];
  return out(Math.min(...p), Math.max(...p));
}
function sqr(x: I): I {
  const [lo, hi] = x[0] >= 0 ? [x[0] * x[0], x[1] * x[1]] : x[1] <= 0 ? [x[1] * x[1], x[0] * x[0]] : [0, Math.max(x[0] * x[0], x[1] * x[1])];
  return out(lo, hi);
}
const trig = (f: (t: number) => number, t: number): I => {
  const v = f(t), w = 4 * (Math.abs(v) * Number.EPSILON + ETA) + 2 * U * 2 ** -40;
  return [v - w, v + w];
};
/** Driver angles in radians, restricted to [0, π/2], where cos falls and sin rises. */
function cosI(t: I): I { return [trig(Math.cos, t[1])[0], trig(Math.cos, t[0])[1]]; }
function sinI(t: I): I { return [trig(Math.sin, t[0])[0], trig(Math.sin, t[1])[1]]; }

export interface FoldLeaves { a: number; b: number; e: number }
export interface FoldSegment { fromDeg: number; toDeg: number; far: I; box: I; end: I }
export type FoldProof =
  | { state: "certified"; segments: FoldSegment[] }
  | { state: "not-proven"; reason: "bind-or-unresolved" | "segment-budget"; certifiedToDeg: number; segments: FoldSegment[] };

const RAD = Math.PI / 180;
const F = (k: FoldLeaves, s: I, c: I, sn: I) => sub(add(sqr(sub(s, mul(pt(k.a), c))), sqr(sub(pt(k.e), mul(pt(k.a), sn)))), sqr(pt(k.b)));
const J = (k: FoldLeaves, s: I, c: I) => mul(pt(2), sub(s, mul(pt(k.a), c)));

/** Untrusted float Newton, warm-started on the branch. Only the Krawczyk test is trusted. */
function newton(k: FoldLeaves, t: number, s: number): number {
  for (let i = 0; i < 40; i++) {
    const dx = s - k.a * Math.cos(t), dy = k.e - k.a * Math.sin(t);
    const step = (dx * dx + dy * dy - k.b * k.b) / (2 * dx);
    if (!Number.isFinite(step)) return NaN;
    s -= step;
    if (Math.abs(step) < 1e-15 * Math.max(1, Math.abs(s))) break;
  }
  return s;
}

/** K(X, Θ) = m − Y·F(m, Θ) + (1 − Y·J(X, Θ))(X − m) ⊂ int X proves existence, uniqueness and no bind. */
function krawczyk(k: FoldLeaves, t: I, m: number, joinAt?: I) {
  const tm = (t[0] + t[1]) / 2;
  const jm = 2 * (m - k.a * Math.cos(tm));
  if (!(Math.abs(jm) > 0)) return null;
  const Y = pt(1 / jm), c = cosI(t), sn = sinI(t), M = pt(m);
  for (let r = 1e-9; r < 0.5; r *= 4) {
    const X: I = [m - r, m + r];
    const K = add(sub(M, mul(Y, F(k, M, c, sn))), mul(sub(pt(1), mul(Y, J(k, X, c))), sub(X, M)));
    const holds = !joinAt || (joinAt[0] > X[0] && joinAt[1] < X[1]);
    if (K[0] > X[0] && K[1] < X[1] && holds) {
      // Re-certify the root at the stop angle in a tiny box inside X. The root is unique in X,
      // so this is the same branch, and the next segment joins on a narrow enclosure.
      const end = pointRoot(k, t[1], newton(k, t[1], m), X);
      if (end) return { box: X, far: K, end };
    }
  }
  return null;
}

function pointRoot(k: FoldLeaves, t: number, m: number, within: I): I | null {
  if (!Number.isFinite(m)) return null;
  const jm = 2 * (m - k.a * Math.cos(t));
  if (!(Math.abs(jm) > 0)) return null;
  const Y = pt(1 / jm), c = cosI([t, t]), sn = sinI([t, t]), M = pt(m);
  for (let r = 1e-12; r < 1e-3; r *= 4) {
    const X: I = [m - r, m + r];
    if (X[0] <= within[0] || X[1] >= within[1]) return null;
    const K = add(sub(M, mul(Y, F(k, M, c, sn))), mul(sub(pt(1), mul(Y, J(k, X, c))), sub(X, M)));
    if (K[0] > X[0] && K[1] < X[1]) return K;
  }
  return null;
}

/** Certify the branch that starts closed (far edge near a + b) from 0° to the stop angle. */
export function certifyFold(k: FoldLeaves, toDeg: number, minStepDeg = 1e-3, budget = 4096): FoldProof {
  const segments: FoldSegment[] = [];
  let s = newton(k, 0, k.a + k.b), from = 0, step = toDeg;
  while (from < toDeg) {
    if (segments.length >= budget) return { state: "not-proven", reason: "segment-budget", certifiedToDeg: from, segments };
    const to = Math.min(toDeg, from + step);
    const m = newton(k, (from + to) / 2 * RAD, s);
    const prev = segments.at(-1);
    const got = Number.isFinite(m) ? krawczyk(k, [from * RAD, to * RAD], m, prev?.end) : null;
    // Same branch: the previous root at the shared angle must lie in this box, where the root is unique.
    const joined = got && (!prev || (prev.end[0] > got.box[0] && prev.end[1] < got.box[1]));
    if (!got || !joined) {
      if (step / 2 < minStepDeg) return { state: "not-proven", reason: "bind-or-unresolved", certifiedToDeg: from, segments };
      step /= 2;
      continue;
    }
    segments.push({ fromDeg: from, toDeg: to, ...got });
    s = m;
    from = to;
    step *= 2;
  }
  return { state: "certified", segments };
}

/** Furthest either leaf reaches into the opening over each segment, plus a fixed margin. */
export function intrusionBound(k: FoldLeaves, seg: FoldSegment, margin: number): number {
  const c = cosI([seg.fromDeg * RAD, seg.toDeg * RAD]);
  return add(pt(Math.max(mul(pt(k.a), c)[1], seg.far[1])), pt(margin))[1];
}
