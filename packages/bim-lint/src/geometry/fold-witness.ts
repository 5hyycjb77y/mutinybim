// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for fold proofs: the small trusted kernel (Neon's graph report §3,
 * after McConnell et al. 2011). It re-verifies a fold proof's stored witness without
 * importing the solver, and with its own interval arithmetic: every result is rounded to
 * nearest and then stepped one float outward (nextUp / nextDown on the bit pattern), where
 * the solver widens by Rump's bound instead. The geometry is restated here from the toy's
 * docstring: jamb leaf a turns by θ about the origin, leaf b's far edge rides the track y = e,
 *
 *   F(s, θ) = (s − a cos θ)² + (e − a sin θ)² − b²,   ∂F/∂s = 2(s − a cos θ).
 *
 * For each segment it checks, over the whole driver interval Θ = [from, to]:
 *  1. Krawczyk: K(X) ⊂ int X, with its own m = mid X and its own Y = 1/∂F/∂s(m, mid Θ).
 *     This proves one root in X for every θ ∈ Θ and ∂F/∂s ≠ 0 there: no bind.
 *  2. The stored enclosure `far` holds that root: two contracting steps Z ← K(Z) ∩ Z from X
 *     keep the root and must land inside `far`.
 *  3. Its own enclosure of the root at θ = to (contracting steps from X at that one angle).
 *     The stored `end` must lie in X and meet it; the stored `end` is the solver's, often
 *     tighter than this arithmetic resolves, so it is checked for consistency only.
 * Across segments: the first starts at 0°, each starts where the last stopped (exactly), and
 * the checker's own end enclosure lies inside the next box, where the root is unique, so the
 * whole proof is one branch.
 * Math.cos and Math.sin carry no ECMA-262 error bound; they are widened by 8 ulps each way.
 */

export type Iv = readonly [number, number];
export interface WitnessLeaves { a: number; b: number; e: number }
export interface WitnessSegment { fromDeg: number; toDeg: number; far: Iv; box: Iv; end: Iv }
export type WitnessFault = "bad-input" | "start" | "gap" | "krawczyk" | "far" | "end" | "join" | "domain";
export type WitnessVerdict = { ok: true; toDeg: number; segments: number } | { ok: false; segment: number; reason: WitnessFault };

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
const pt = (x: number): Iv => [x, x];
const add = (x: Iv, y: Iv) => iv(x[0] + y[0], x[1] + y[1]);
const sub = (x: Iv, y: Iv) => iv(x[0] - y[1], x[1] - y[0]);
function mul(x: Iv, y: Iv): Iv {
  const p = [x[0] * y[0], x[0] * y[1], x[1] * y[0], x[1] * y[1]];
  return iv(Math.min(...p), Math.max(...p));
}
function sqr(x: Iv): Iv {
  if (x[0] >= 0) return iv(x[0] * x[0], x[1] * x[1]);
  if (x[1] <= 0) return iv(x[1] * x[1], x[0] * x[0]);
  return [0, nextUp(Math.max(x[0] * x[0], x[1] * x[1]))];
}
const inside = (x: Iv, y: Iv) => x[0] > y[0] && x[1] < y[1];
const within = (x: Iv, y: Iv) => x[0] >= y[0] && x[1] <= y[1];
const meet = (x: Iv, y: Iv): Iv => [Math.max(x[0], y[0]), Math.min(x[1], y[1])];

function widen(v: number, n = 8): Iv {
  let lo = v, hi = v;
  for (let i = 0; i < n; i++) { lo = nextDown(lo); hi = nextUp(hi); }
  return [lo, hi];
}
/** Degrees → radians as an enclosure (π/180 and the product both rounded). */
const rad = (d: Iv): Iv => [widen(d[0] * (Math.PI / 180), 4)[0], widen(d[1] * (Math.PI / 180), 4)[1]];
/** Monotone pieces only: cos on [−1, 3] (rises to 0, then falls; π > 3), sin on [−1.5, 3] (rises to π/2,
 * then falls; Math.PI / 2 is just below π/2). Each takes 1 where its peak may be inside, both ends for the
 * low side once past a peak, and [−1, 1] outside these ranges. On [0°, 90°] it is the monotone formula. */
const HALF_PI = Math.PI / 2;
const cosI = (t: Iv): Iv => !(t[0] >= -1 && t[1] <= 3) ? [-1, 1]
  : [Math.max(-1, Math.min(widen(Math.cos(t[1]))[0], t[0] < 0 ? widen(Math.cos(t[0]))[0] : 1)), t[0] <= 0 ? 1 : Math.min(1, widen(Math.cos(t[0]))[1])];
const sinI = (t: Iv): Iv => !(t[0] >= -1.5 && t[1] <= 3) ? [-1, 1]
  : [Math.max(-1, Math.min(widen(Math.sin(t[0]))[0], t[1] > HALF_PI ? widen(Math.sin(t[1]))[0] : 1)), t[1] >= HALF_PI ? 1 : Math.min(1, widen(Math.sin(t[1]))[1])];
/** The checker's own cos and sin, for tests. */
export const checkerTrig = { cos: cosI, sin: sinI };

const F = (k: WitnessLeaves, s: Iv, c: Iv, sn: Iv) =>
  sub(add(sqr(sub(s, mul(pt(k.a), c))), sqr(sub(pt(k.e), mul(pt(k.a), sn)))), sqr(pt(k.b)));
const dF = (k: WitnessLeaves, s: Iv, c: Iv) => mul(pt(2), sub(s, mul(pt(k.a), c)));

/** K(Z) for all θ in Θ, or null when the preconditioner is unusable. */
function krawczyk(k: WitnessLeaves, z: Iv, c: Iv, sn: Iv, cMid: number): Iv | null {
  const m = z[0] / 2 + z[1] / 2, jm = 2 * (m - k.a * cMid);
  if (!(Math.abs(jm) > 0) || !Number.isFinite(1 / jm)) return null;
  const Y = pt(1 / jm), M = pt(m);
  return add(sub(M, mul(Y, F(k, M, c, sn))), mul(sub(pt(1), mul(Y, dF(k, z, c))), sub(z, M)));
}

/** Contract Z ← K(Z) ∩ Z; every root in the start box stays inside. */
function contract(k: WitnessLeaves, z: Iv, c: Iv, sn: Iv, cMid: number, steps: number): Iv {
  for (let i = 0; i < steps; i++) {
    const next = krawczyk(k, z, c, sn, cMid);
    if (next) z = meet(next, z);
  }
  return z;
}

function checkSegment(k: WitnessLeaves, s: WitnessSegment): WitnessFault | Iv {
  if (!(s.fromDeg >= 0 && s.toDeg <= 90 && s.fromDeg < s.toDeg)) return "domain";
  const t = rad([s.fromDeg, s.toDeg]), c = cosI(t), sn = sinI(t);
  const cMid = Math.cos((s.fromDeg + s.toDeg) / 2 * (Math.PI / 180));
  const K = krawczyk(k, s.box, c, sn, cMid);
  if (!K || !inside(K, s.box)) return "krawczyk";
  if (!within(contract(k, meet(K, s.box), c, sn, cMid, 2), s.far)) return "far";
  // The unique root at θ = to: the checker's own enclosure, which the stored `end` must meet.
  const te = rad([s.toDeg, s.toDeg]);
  const end = contract(k, s.box, cosI(te), sinI(te), Math.cos(s.toDeg * (Math.PI / 180)), 6);
  if (!within(s.end, s.box) || s.end[0] > end[1] || s.end[1] < end[0]) return "end";
  return end;
}

/** Re-verify a fold proof's segments. Accepts only a witness of one unbinding branch from 0°. */
export function checkFoldWitness(k: WitnessLeaves, segments: readonly WitnessSegment[]): WitnessVerdict {
  const finite = (x: Iv) => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite) && x[0] <= x[1];
  if (![k.a, k.b, k.e].every(Number.isFinite) || !(k.a > 0 && k.b > 0)) return { ok: false, segment: -1, reason: "bad-input" };
  let prevEnd: Iv | null = null;
  for (const [i, s] of segments.entries()) {
    if (!finite(s.box) || !finite(s.far) || !finite(s.end) || !Number.isFinite(s.fromDeg) || !Number.isFinite(s.toDeg)) {
      return { ok: false, segment: i, reason: "bad-input" };
    }
    const prev = segments[i - 1];
    if (!prev && s.fromDeg !== 0) return { ok: false, segment: i, reason: "start" };
    if (prev && s.fromDeg !== prev.toDeg) return { ok: false, segment: i, reason: "gap" };
    const end = checkSegment(k, s);
    if (typeof end === "string") return { ok: false, segment: i, reason: end };
    if (prevEnd && !inside(prevEnd, s.box)) return { ok: false, segment: i, reason: "join" };
    prevEnd = end;
  }
  return { ok: true, toDeg: segments.at(-1)?.toDeg ?? 0, segments: segments.length };
}
