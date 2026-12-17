// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import type { Reading3, Scalar } from "./joint-graph-witness";
import { add, sub, mul, recip, pt, sqr, type I } from "./interval";

export type CapturedGuide = {
  halfWidthMm: number; endsMm: I; pinRadiusMm: number; headRadiusMm: number;
  unloadedOffsetMm: I; normalLoadN: I; lateralStiffnessNPerMm: I;
};
export type LoadedYoke = {
  range: I; radiusMm: number; guide: CapturedGuide; preloadN: I; rateNPerMm: I;
  strokeMm: I; axialResistanceN: I; friction: I; maxReturnTorqueNm: number; maxDepth: number;
};
const keys = ["left-gap", "right-gap", "lower-end-gap", "upper-end-gap", "retainer-overlap",
  "stroke-lower", "stroke-upper", "positive-return", "torque-headroom"] as const;
type Key = typeof keys[number];
type Failure = { q: number; row: Key };
type Stop = "unsupported-input" | "budget" | "witnessed-limit";
const finite = (x: number) => Number.isFinite(x) && Math.abs(x) <= 1e8;
const band = (x: I) => Array.isArray(x) && x.length === 2 && x.every(finite) && x[0] <= x[1];
const nonneg = (x: I) => band(x) && x[0] >= 0;
const positive = (x: number) => finite(x) && x > 0;
const absI = ([l, h]: I): I => [l <= 0 && h >= 0 ? 0 : Math.min(Math.abs(l), Math.abs(h)), Math.max(Math.abs(l), Math.abs(h))];
const strictly = (i: number) => i < 5 || i === 7;
const sha = (x: unknown) => `sha256:${sha256HexOf(canonicalJson(x))}`;
function validGuide(s: CapturedGuide) {
  return positive(s.halfWidthMm) && positive(s.pinRadiusMm) && positive(s.headRadiusMm)
    && band(s.endsMm) && s.endsMm[0] < s.endsMm[1] && band(s.unloadedOffsetMm) && band(s.normalLoadN)
    && nonneg(s.lateralStiffnessNPerMm) && s.lateralStiffnessNPerMm[0] >= 1e-5;
}
/** Two-sided section, in its own track chart. Tangent input is millimetres
 * of local pin centre measured against the declared closed ends. The shank is
 * circular; a circular coaxial head overlaps both continuous keeper lips.
 * A guide bearing, NOT the slot walls, reacts the tangential-plane normal
 * load, translated into a signed eccentricity by the declared stiffness.
 * This function does not certify the chart/roller transform or cap strength.
 */
export function capturedTrackRows(s: CapturedGuide, tangentMm: I): readonly I[] | null {
  if (!validGuide(s) || !band(tangentMm)) return null;
  const e = add(s.unloadedOffsetMm, mul(s.normalLoadN, recip(s.lateralStiffnessNPerMm)));
  const shankSlack = sub(pt(s.halfWidthMm), pt(s.pinRadiusMm));
  return [add(shankSlack, e), sub(shankSlack, e),
    sub(sub(tangentMm, pt(s.endsMm[0])), pt(s.pinRadiusMm)),
    sub(sub(pt(s.endsMm[1]), tangentMm), pt(s.pinRadiusMm)),
    sub(sub(pt(s.headRadiusMm), pt(s.halfWidthMm)), absI(e))];
}
/**
 * Native G5 requirement builder for a caller's independently validated local
 * track chart. Supply frame-derived tangent/normal coordinates, not sampled
 * centre points. Any alleged curved-chart geometry must be established by
 * the caller's graph; this adapter proves only margins in that local chart.
 */
export function captureG5Requirements(id: string, guide: CapturedGuide, tangentMm: Scalar,
    unloadedOffsetMm: Scalar, normalLoadN: Scalar, stiffnessNPerMm: Scalar): readonly Reading3[] {
  if (!validGuide(guide)) throw new TypeError("unsupported track guide");
  const minus = (a: Scalar, b: Scalar): Scalar => ({ op: "-", a, b });
  const plus = (a: Scalar, b: Scalar): Scalar => ({ op: "+", a, b });
  const offset = plus(unloadedOffsetMm, { op: "/", a: normalLoadN, b: stiffnessNPerMm });
  const shank = minus(guide.halfWidthMm, guide.pinRadiusMm);
  const lip = minus(guide.headRadiusMm, guide.halfWidthMm);
  const rows: Reading3[] = [];
  const bound = (name: string, value: Scalar, range: I) => {
    rows.push({ id: id + " " + name + " lower", value, relation: ">=", limit: range[0] },
      { id: id + " " + name + " upper", value, relation: "<=", limit: range[1] });
  };
  bound("unloaded offset", unloadedOffsetMm, guide.unloadedOffsetMm);
  bound("normal load", normalLoadN, guide.normalLoadN);
  bound("guide stiffness", stiffnessNPerMm, guide.lateralStiffnessNPerMm);
  for (const [name, value] of [
    ["left gap", plus(shank, offset)], ["right gap", minus(shank, offset)],
    ["lower end", minus(minus(tangentMm, guide.endsMm[0]), guide.pinRadiusMm)],
    ["upper end", minus(minus(guide.endsMm[1], tangentMm), guide.pinRadiusMm)],
    ["left keeper", plus(lip, offset)], ["right keeper", minus(lip, offset)],
  ] as const) rows.push({ id: id + " " + name, value, relation: ">", limit: 0 });
  return rows;
}
function valid(v: LoadedYoke) {
  return band(v.range) && v.range[0] >= 0 && v.range[1] <= 1 && v.range[0] < v.range[1]
    && positive(v.radiusMm) && validGuide(v.guide) && nonneg(v.preloadN) && nonneg(v.rateNPerMm)
    && band(v.strokeMm) && nonneg(v.axialResistanceN) && nonneg(v.friction) && positive(v.maxReturnTorqueNm)
    && Number.isInteger(v.maxDepth) && v.maxDepth >= 0 && v.maxDepth <= 12;
}
function xy(r: number, t: number): [I, I] {
  if (t === 0) return [pt(r), pt(0)];
  if (t === 1) return [pt(0), pt(r)];
  const t2 = sqr(pt(t)), inv = recip(add(pt(1), t2));
  return [mul(pt(r), mul(sub(pt(1), t2), inv)), mul(pt(r), mul(pt(2 * t), inv))];
}
/** Native Scotch-yoke crank chart t=tan(theta/2), 0 <= t <= 1.
 * Work balance: net return = ((spring - axialResistance)*R*sin(theta)
 *   - friction*|normalLoad|*R*cos(theta))/1000 [N·m].
 * Friction is an explicitly declared extra guided-pin drag allowance, not a
 * wall reaction inferred from flank clearance. Spring force does not close
 * the constraint. No bearing stress, dynamics, wear or safety rating.
 */
export function loadedYokeRows(v: LoadedYoke, q: I): readonly I[] | null {
  if (!valid(v) || !band(q) || q[0] < v.range[0] || q[1] > v.range[1]) return null;
  const lo = xy(v.radiusMm, q[0]), hi = xy(v.radiusMm, q[1]);
  const x: I = [Math.max(0, hi[0][0]), Math.min(lo[0][1], v.radiusMm)];
  const y: I = [Math.max(0, lo[1][0]), Math.min(hi[1][1], v.radiusMm)];
  const capture = capturedTrackRows(v.guide, y);
  if (!capture) return null;
  const spring = add(v.preloadN, mul(v.rateNPerMm, x));
  const net = mul(sub(mul(sub(spring, v.axialResistanceN), y), mul(mul(v.friction, absI(v.guide.normalLoadN)), x)), recip(pt(1000)));
  const rows = [...capture, sub(x, pt(v.strokeMm[0])), sub(pt(v.strokeMm[1]), x), net, sub(pt(v.maxReturnTorqueNm), net)];
  return rows.every(p => p.every(Number.isFinite) && p[0] <= p[1]) ? rows : null;
}

export function solveLoadedYoke(source: LoadedYoke) {
  const input = structuredClone(source);
  const cells: { range: I; bounds: readonly I[] }[] = [];
  let failure: Failure | null = null;
  function walk(range: I, depth: number): Stop | null {
    const bounds = loadedYokeRows(input, range);
    if (!bounds) return "unsupported-input";
    if (bounds.every((b, i) => strictly(i) ? b[0] > 0 : b[0] >= 0)) {
      cells.push({ range, bounds }); return null;
    }
    const mid = range[0] + (range[1] - range[0]) / 2;
    for (const q of [range[0], mid, range[1]]) {
      const p = loadedYokeRows(input, [q, q]);
      if (!p) return "unsupported-input";
      const i = p.findIndex((b, j) => strictly(j) ? b[1] <= 0 : b[1] < 0);
      if (i >= 0) { failure = { q, row: keys[i]! }; return "witnessed-limit"; }
    }
    if (depth >= input.maxDepth || mid <= range[0] || mid >= range[1]) return "budget";
    return walk([range[0], mid], depth + 1) ?? walk([mid, range[1]], depth + 1);
  }
  const stop = valid(input) ? walk(input.range, 0) : "unsupported-input";
  const verifiedRange: I | null = cells.length ? [input.range[0], cells[cells.length - 1]!.range[1]] : null;
  const verdict = stop === null ? "met" : stop === "witnessed-limit" ? "short" : "not proven";
  const hit = failure as Failure | null;
  const rows = keys.map((key, i) => ({ key, relation: strictly(i) ? ">" : "≥", limit: 0,
    units: i >= 7 ? "N·m" : "mm", status: verdict === "met" ? verdict : hit?.row === key ? "short" : "not proven" }));
  const head = { schema: "mutiny.spatial/2", kind: "loaded-captured-yoke", input, verdict, stop, verifiedRange, failure: hit, rows };
  const body = { ...head, digest: sha(head), cells };
  return { ...body, storedDigest: sha(body) };
}
