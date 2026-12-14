// SPDX-License-Identifier: Apache-2.0
/**
 * Outward-rounded interval arithmetic for the chain certifiers (fold.ts, chain.ts).
 *
 * Every operation widens its round-to-nearest result by u(1+2u)|c| + η (Rump's
 * fixed-rounding enclosure), so the true result of the real operation on any reals
 * inside the inputs lies inside the output. Math.cos and Math.sin are also widened by
 * 4 ulps each way. That hardens them, but ECMA-262 bounds neither: the trig enclosures
 * are as good as the engine's libm, no better.
 */
export type I = readonly [number, number];
const U = 2 ** -53, ETA = 2 ** -1074, PHI = U * (1 + 2 * U);
export const out = (lo: number, hi: number): I => [lo - (PHI * Math.abs(lo) + ETA), hi + (PHI * Math.abs(hi) + ETA)];
export const pt = (x: number): I => [x, x];
export const ZERO: I = [0, 0];
export const add = (x: I, y: I) => out(x[0] + y[0], x[1] + y[1]);
export const sub = (x: I, y: I) => out(x[0] - y[1], x[1] - y[0]);
export const neg = (x: I): I => [-x[1], -x[0]];
export const mid = (x: I) => (x[0] + x[1]) / 2;
export function mul(x: I, y: I): I {
  const p = [x[0] * y[0], x[0] * y[1], x[1] * y[0], x[1] * y[1]];
  return out(Math.min(...p), Math.max(...p));
}
export function sqr(x: I): I {
  const [lo, hi] = x[0] >= 0 ? [x[0] * x[0], x[1] * x[1]] : x[1] <= 0 ? [x[1] * x[1], x[0] * x[0]] : [0, Math.max(x[0] * x[0], x[1] * x[1])];
  return out(lo, hi);
}
/** √x over x ∩ [0, ∞). Math.sqrt is correctly rounded (IEEE 754), and `out` steps outward. */
export const sqrtI = (x: I): I => out(Math.sqrt(Math.max(0, x[0])), Math.sqrt(Math.max(0, x[1])));
/** 1/y for y clear of zero; otherwise the whole line. */
export function recip(y: I): I {
  if (!(y[0] > 0 || y[1] < 0)) return [-Infinity, Infinity];
  return out(1 / y[1], 1 / y[0]);
}
/** Strictly inside: a ⊂ int b. */
export const inside = (a: I, b: I) => a[0] > b[0] && a[1] < b[1];

const trig = (f: (t: number) => number, t: number): I => {
  const v = f(t), w = 4 * (Math.abs(v) * Number.EPSILON + ETA) + 2 * U * 2 ** -40;
  return [v - w, v + w];
};
const TAU = 2 * Math.PI;
/** Whether some at + 2kπ may lie in t. Errs towards yes, which only widens the result. */
const reaches = (t: I, at: number) => Math.floor((t[1] - at) / TAU + 1e-9) >= Math.ceil((t[0] - at) / TAU - 1e-9);
function periodic(f: (t: number) => number, t: I, maxAt: number, minAt: number): I {
  if (!(t[1] - t[0] < TAU)) return [-1, 1];
  const a = trig(f, t[0]), b = trig(f, t[1]);
  const lo = reaches(t, minAt) ? -1 : Math.min(a[0], b[0]);
  const hi = reaches(t, maxAt) ? 1 : Math.max(a[1], b[1]);
  return [Math.max(-1, lo), Math.min(1, hi)];
}
/** cos over any interval of radians: the endpoints, plus ±1 where a peak may fall inside. */
export const cosI = (t: I): I => periodic(Math.cos, t, 0, Math.PI);
/** sin over any interval of radians. */
export const sinI = (t: I): I => periodic(Math.sin, t, Math.PI / 2, -Math.PI / 2);

/** π/180 and 180/π as intervals that hold the real constants (Math.PI is within 1.3e-16 of π). */
export const DEG_TO_RAD: I = [(Math.PI / 180) * (1 - 4e-16), (Math.PI / 180) * (1 + 4e-16)];
export const RAD_TO_DEG: I = [(180 / Math.PI) * (1 - 4e-16), (180 / Math.PI) * (1 + 4e-16)];
/** π as an interval that holds it. */
export const PI_I: I = out(Math.PI, Math.PI);
/** atan over any interval: it is increasing, so the ends, each widened by 4 ulps (Math.atan is not correctly rounded). */
export const atanI = (t: I): I => {
  const lo = Math.atan(t[0]), hi = Math.atan(t[1]);
  return [lo - 4 * (Math.abs(lo) * Number.EPSILON + ETA), hi + 4 * (Math.abs(hi) * Number.EPSILON + ETA)];
};
