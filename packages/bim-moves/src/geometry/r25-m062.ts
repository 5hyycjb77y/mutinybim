// SPDX-License-Identifier: Apache-2.0
/** M062 · Sectional door in a synthetic 2-D side section. The cable runs in
 * a parallel frictionless conduit following the bottom roller's path. Positive
 * q (mm of arc length, zero at lower tangent) winds cable and unloads torsion.
 * Two identical rigid 200 mm chords, one shared hinge, 12 mm-thick panel slabs
 * trimmed 12 mm back from each pin. No play, roller dynamics, head interference
 * with buildings, drum build-up, or claims about installation or spring sizing.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { add, mul, pt, recip, scale, sqr, sqrtI, sub, type I } from "./interval";
import { steerCos, steerSin } from "./steer-sweep";
import { solveRollerChart, type RollerChart } from "./r25-m005-track";
import { checkRollerChart } from "./r25-m005-track-witness";
import { solveGraph } from "./joint-graph";
import { readGraph, type GraphRequest, type Scalar } from "./joint-graph-witness";
import { replaySectionalCells, sectionalLeafConfirmed } from "./r25-m062-witness";

export interface SectionalInput {
  rangeMm: I;
  rollerRadiusMm: number;
  minHingeCos: number;
  panelWeightN: I;
  torqueAtStartNm: I;
  stiffnessNmPerRad: I;
  tensionWindowN: I;
  maxResidualN: number;
  maxDepth: number;
}
export const sectionalFixture: SectionalInput = {
  rangeMm: [-400, 340], rollerRadiusMm: 10, minHingeCos: .3, panelWeightN: [99, 101],
  torqueAtStartNm: [10.1, 10.2], stiffnessNmPerRad: [.64, .65], tensionWindowN: [2, 220],
  maxResidualN: 40, maxDepth: 9,
};
type XY = readonly [I, I];
type Pins = readonly [I, I]; // hinge, lead, both in track coordinate x+y (mm)
type Cell = { q: I; left: Pins; right: Pins };
const R = 200;
const TAU_QUARTER: I = [1.5707963267948966, 1.5707963267948968];
const bend = scale(R, TAU_QUARTER);
const chart = (f: SectionalInput): RollerChart => ({
  rxMm: R, ryMm: R, entryMm: 500, exitMm: 600, insideMm: 12, outsideMm: 12,
  rollerRadiusMm: f.rollerRadiusMm, registrationMm: 0, throatMm: 16,
});
const validBand = (b: I) => Array.isArray(b) && b.length === 2 && b.every(Number.isFinite)
  && b[0] > 0 && b[1] <= 1e4 && b[0] <= b[1];
function valid(f: SectionalInput) {
  return Array.isArray(f.rangeMm) && f.rangeMm.length === 2 && f.rangeMm.every(Number.isFinite)
    && f.rangeMm[0] >= -400 && f.rangeMm[1] <= 340 && f.rangeMm[0] < f.rangeMm[1]
    && Number.isFinite(f.rollerRadiusMm) && f.rollerRadiusMm >= 5 && f.rollerRadiusMm <= 15
    && Number.isFinite(f.minHingeCos) && f.minHingeCos >= 0 && f.minHingeCos <= 1
    && [f.panelWeightN, f.torqueAtStartNm, f.stiffnessNmPerRad, f.tensionWindowN].every(validBand)
    && Number.isFinite(f.maxResidualN) && f.maxResidualN > 0 && f.maxResidualN < 1e4
    && Number.isInteger(f.maxDepth) && f.maxDepth >= 0 && f.maxDepth <= 10;
}
function bottom(s: number): XY {
  if (s <= 0) return [pt(0), pt(s)];
  if (s > bend[1]) return [add(pt(R), sub(pt(s), bend)), pt(R)];
  const angle = mul(pt(s), recip(pt(R)));
  const x = scale(R, sub(pt(1), steerCos(angle))), y = scale(R, steerSin(angle));
  return s < bend[0] ? [x, y] : [[R - 1e-10, R + 1e-10], [R - 1e-10, R]];
}
// x+y is strictly increasing. On the arc, (x-R)^2+y^2=R^2
// fixes the branch uniquely. Both coordinates are nondecreasing.
function rail(t: number): XY {
  if (t <= 0) return [pt(0), pt(t)];
  if (t >= 400) return [sub(pt(t), pt(R)), pt(R)];
  const a = sub(pt(t), pt(R));
  const y = scale(.5, add(a, sqrtI(sub(pt(80000), sqr(a)))));
  return [sub(pt(t), y), y];
}
const span = (a: XY, b: XY): XY => [[a[0][0], b[0][1]], [a[1][0], b[1][1]]];
const delta = (a: XY, b: XY): XY => [sub(b[0], a[0]), sub(b[1], a[1])];
const dot = (a: XY, b: XY) => add(mul(a[0], b[0]), mul(a[1], b[1]));
const tan = ([x, y]: XY): XY => [
  scale(1/R, [Math.max(0, y[0]), Math.max(0, y[1])]),
  scale(1/R, sub(pt(R), [Math.min(R, x[0]), Math.min(R, x[1])])),
];
// A search only proposes the two brackets. Independent endpoint distance
// inequalities prove their existence; neither tolerance nor samples are proof.
function pins(q: number): Pins {
  let a = bottom(q);
  function ahead(pad: number): I {
    const t = add(a[0], a[1]);
    let lo = t[0] + 190, hi = t[1] + 290;
    for (let i = 0; i < 38; i++) {
      const m = (lo + hi) / 2, v = delta(a, rail(m));
      if (dot(v, v)[1] < 40000) lo = m; else hi = m;
    }
    const range: I = [lo - pad, hi + pad];
    a = span(rail(range[0]), rail(range[1]));
    return range;
  }
  return [ahead(1e-7), ahead(3e-6)];
}
function chained(a: XY, p: Pins) {
  for (const t of p) {
    const low = rail(t[0]), high = rail(t[1]);
    const l = delta(a, low), h = delta(a, high);
    if (t[0] <= add(a[0], a[1])[1] || t[1] >= 1000 || dot(l, l)[1] >= 40000 || dot(h, h)[0] <= 40000) return false;
    a = span(low, high);
  }
  return true;
}
export function sectionalPose(q: number) {
  if (!Number.isFinite(q) || q < -400 || q > 340) throw new RangeError("outside declared rail");
  const a = bottom(q), [b, c] = pins(q);
  if (!chained(a, [b, c])) throw new Error("unresolved chord");
  return [a, span(rail(b[0]), rail(b[1])), span(rail(c[0]), rail(c[1]))] as const;
}
const keys = ["hinge cosine", "tension floor", "tension ceiling", "opening assist", "closing restraint"] as const;
function margins(f: SectionalInput, cell: Cell) {
  const { q, left, right } = cell;
  if (!chained(bottom(q[0]), left) || !chained(bottom(q[1]), right)) return null;
  const a = span(bottom(q[0]), bottom(q[1])), b = span(rail(left[0][0]), rail(right[0][1])),
    c = span(rail(left[1][0]), rail(right[1][1]));
  const u = delta(a, b), v = delta(b, c), ta = tan(a), tb = tan(b), tc = tan(c);
  // Differentiate |B−A|²=L²: dS_B/dS_A=(B−A)·T_A / ((B−A)·T_B).
  if ([dot(u, ta), dot(u, tb), dot(v, tb), dot(v, tc)].some(d => d[0] <= 0)) return null;
  const h = mul(dot(u, ta), recip(dot(u, tb))), k = mul(h, mul(dot(v, tb), recip(dot(v, tc))));
  // Both centres of mass at their midpoints. Force conjugate to q from dU/dq.
  const rise = add(add(ta[1], scale(2, mul(h, tb[1]))), mul(k, tc[1]));
  const load = scale(.5, mul(f.panelWeightN, rise));
  const wound = mul(sub(q, pt(f.rangeMm[0])), recip(pt(50)));
  const tension = scale(20, sub(f.torqueAtStartNm, mul(f.stiffnessNmPerRad, wound)));
  const force = sub(load, tension);
  return [sub(mul(dot(u, v), recip(pt(40000))), pt(f.minHingeCos)),
    sub(tension, pt(f.tensionWindowN[0])), sub(pt(f.tensionWindowN[1]), tension),
    sub(pt(f.maxResidualN), force), add(pt(f.maxResidualN), force)];
}
// G5 hook checks the same tension window over the entire opening, independent
// of the local chord proof. q is expressed as a numerical reading in mm.
export function sectionalDrumGraph(f: SectionalInput): GraphRequest {
  const angle: Scalar = { op: "/", a: { op: "-", a: { d: 0 }, b: f.rangeMm[0] }, b: 50 };
  const torque: Scalar = { op: "-", a: { d: 1 }, b: { op: "*", a: { d: 2 }, b: angle } };
  const force: Scalar = { op: "*", a: 20, b: torque };
  return { motion: { kind: "box" }, graph: {
    drivers: [{ id: "arc mm", range: f.rangeMm }, { id: "spring Nm", range: f.torqueAtStartNm },
      { id: "rate Nm per rad", range: f.stiffnessNmPerRad }],
    joints: [], seed: [], constraints: [], rows: [], bodies: [], pairs: [], excludeAdjacent: false,
    hooks: { inflate: [], require: [
      { id: "taut", value: force, relation: ">=", limit: f.tensionWindowN[0] },
      { id: "within", value: force, relation: "<=", limit: f.tensionWindowN[1] },
    ] }, maxDepth: 4, maxLeaves: 32 } };
}
const sha = (s: unknown) => "sha256:" + sha256HexOf(canonicalJson(s));
export function solveSectionalDoor(source: SectionalInput) {
  const input = structuredClone(source);
  if (!valid(input) || Object.keys(input).length !== 9) throw new TypeError("Malformed M062 synthetic fixture");
  const guide = solveRollerChart(chart(input));
  const cells: Cell[] = [];
  type Failure = { q: number; pins: Pins; row: string; margin: I };
  let failure: Failure | null = null, unresolved: Cell | null = null;
  const cache = new Map<number, Pins>();
  function at(s: number) {
    if (!cache.has(s)) cache.set(s, pins(s));
    return cache.get(s)!;
  }
  function walk(q: I, depth: number): string | null {
    const cell = { q, left: at(q[0]), right: at(q[1]) };
    const m = margins(input, cell);
    // Independent enclosures may be wider near zero. Split instead of
    // publishing a pass which the second reader cannot reproduce.
    if (m?.every(v => v[0] >= 0) && sectionalLeafConfirmed(input,cell)) { cells.push(cell); return null; }
    const mid = (q[0] + q[1]) / 2;
    for (const x of [q[0], mid, q[1]]) {
      const p = at(x), values = margins(input, { q: pt(x), left: p, right: p });
      const i = values?.findIndex(v => v[1] < -1e-7) ?? -1;
      if (i >= 0 && values) {
        failure = { q: x, pins: p, row: keys[i]!, margin: [values[i]![0] - 1e-7, values[i]![1] + 1e-7] };
        return "witnessed limit";
      }
    }
    if (depth === input.maxDepth || mid === q[0] || mid === q[1]) {
      unresolved = cell; return "subdivision budget";
    }
    return walk([q[0], mid], depth + 1) ?? walk([mid, q[1]], depth + 1);
  }
  const blocked = guide.status !== "met";
  const stop = blocked ? "roller chart: " + guide.status : walk(input.rangeMm, 0);
  const verdict = blocked ? guide.status : stop === null ? "met" : failure ? "short" : "not proven";
  const verifiedRange: I | null = cells.length ? [input.rangeMm[0], cells.at(-1)!.q[1]] : null;
  const hit = failure as Failure | null;
  const rows = ["roller capture", ...keys].map((key, i) => ({
    key, status: i === 0 ? guide.status : verdict === "met" ? "met" : hit?.row === key ? "short" : "not proven",
  }));
  const head = { schema: "mutiny.spatial/2", kind: "M062-sectional", input, verdict, stop, verifiedRange, failure: hit, rows };
  const drum = verdict === "met" ? solveGraph(sectionalDrumGraph(input)) : null;
  const body = { ...head, digest: sha(head), cells, unresolved: unresolved as Cell | null, guide, drum };
  return { ...body, storedDigest: sha(body) };
}
export function checkSectionalDoor(value: unknown, expected?: SectionalInput): boolean {
  try {
    const r = value as ReturnType<typeof solveSectionalDoor>;
    return (!expected || canonicalJson(expected) === canonicalJson(r.input)) && checkRollerChart(r.guide) && replaySectionalCells(r)
      && (r.verdict === "met" ? readGraph(r.drum, sectionalDrumGraph(r.input)).status === "ok"
        && r.drum?.summary.verdict === "clear" : r.drum === null);
  } catch { return false; }
}
