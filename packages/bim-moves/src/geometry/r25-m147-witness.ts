// SPDX-License-Identifier: Apache-2.0
/**
 * Zero-import M147 binding and answer reader. This is one half of a two-reader
 * proof: readSkid also requires independent replay by joint-graph-witness.
 * An unverified collection of G5 scalars, or a smaller graph that happens to
 * be Clear, is never a certificate for this skid.
 */
type Range = readonly [number, number];
type Expr = number | { lash: number }
  | { op: "*" | "+" | "-"; a: Expr; b: Expr }
  | { op: "point"; frame: number; point: readonly [number, number, number]; axis: 0 | 1 | 2 };
type Row = { id: string; relation: ">" | ">=" | "<="; limit: number; value: Expr };
export interface SkidInput {
  /** Level uninterrupted rectangle about the world origin. No gaps, joints or slope. */
  floor: { topM: number; halfM: Range } | null;
  /** Underside elevation of the rigid plate. */
  datumM: number;
  /** Pressure available to four equal area pads; effective force is regulated. */
  supplyKPa: Range;
  loadN: Range;
  /** Synthetic envelope dilation at working pressure (m/kPa). */
  compliance: Range;
  dragMu: Range;
  availablePullN: Range;
  stopXY: Range;
}
export type SkidStatus = "met" | "short" | "not proven";
export interface SkidAnswer {
  status: SkidStatus;
  reason: string | null;
  /** Whole-box answer only: do not call a single G5 cell a prefix in R^3. */
  fullBox: boolean;
}
type Summary = { verdict: "clear" | "blocked" | "not_proven"; failure: string | null; stop: string | null };

const finite = (x: number) => Number.isFinite(x) && Math.abs(x) <= 1e6;
function pair(v: Range): boolean {
  return Array.isArray(v) && v.length === 2 && finite(v[0]) && finite(v[1]);
}
function band(v: Range, lo: number, hi: number): boolean {
  return pair(v) && lo <= v[0] && v[0] <= v[1] && v[1] <= hi;
}
function keys(v: object, names: string) {
  return v !== null && typeof v === "object" && Object.keys(v).sort().join(" ") === names;
}
export function validSkid(f: SkidInput): boolean {
  return keys(f, "availablePullN compliance datumM dragMu floor loadN stopXY supplyKPa") &&
    band(f.supplyKPa, 1, 200) && band(f.loadN, 1, 100000) &&
    band(f.compliance, 0, 0.00005) && band(f.dragMu, 0, 1) && band(f.availablePullN, 0, 100000) &&
    finite(f.datumM) && f.datumM >= 0.02 && f.datumM <= 0.1 && pair(f.stopXY) &&
    (f.floor === null || (keys(f.floor, "halfM topM") && pair(f.floor.halfM) &&
      f.floor.halfM.every(x => x > 0 && x <= 10) && finite(f.floor.topM) && Math.abs(f.floor.topM) <= 0.02));
}
const times = (a: Expr, b: Expr): Expr => ({ op: "*", a, b });
const minus = (a: Expr, b: Expr): Expr => ({ op: "-", a, b });
const at = (frame: number, axis: 0 | 1 | 2, x = 0, y = 0, z = 0): Expr =>
  ({ op: "point", frame, point: [x, y, z], axis });
const skidDomain = [
  { id: "X m", range: [-0.1, 0.1] },
  { id: "Y m", range: [-0.1, 0.1] },
  { id: "Yaw deg", range: [-12, 12] },
] as const;

/**
 * Recover the exact question, not just the graph schema. In the skid frame
 * z=0 is the mounting face. The rectangular skirt extends downward 28 mm.
 * Its pressure-dependent bulge is bounded by a spherical dilation, clipped
 * by the mount above (G5 retains the larger uncut envelope for clearance).
 * The ideal model prescribes the lowest tip at -28 mm minus that same
 * dilation. Gap limits describe the declared operating band, not a collision
 * guessed from overlap of conservative envelopes.
 */
export function skidQuestion(f: SkidInput) {
  if (!validSkid(f)) throw Error("Invalid M147 fixture");
  if (!f.floor) return null;
  const { topM, halfM } = f.floor;
  const origin = [0, 0, 0] as const;
  const p = { lash: 0 }, load = { lash: 1 }, dilation = times(p, { lash: 2 });
  const capacity = times(times(p, 1000), times(4, times(0.125, 0.125)));
  const film = minus(minus(at(2, 2, 0, 0, -0.028), dilation), at(3, 2));
  const requireRows: Row[] = [
    { id: "lift reserve N", value: minus(capacity, load), relation: ">=", limit: 0 },
    { id: "skirt film m", value: film, relation: ">", limit: 0.001 },
    { id: "bearing reach m", value: film, relation: "<=", limit: 0.006 },
    { id: "pull reserve N", value: minus({ lash: 4 }, times({ lash: 3 }, load)), relation: ">=", limit: 0 },
  ];
  const pads = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const id = "bag " + (sx < 0 ? "W" : "E") + (sy < 0 ? "S" : "N");
    // Binary-exact plan dimensions. Convex hull of the four outermost
    // corners contains all four skirt boxes; expand each side by dilation.
    pads.push({ id, frame: 2, envelopeOnly: true, shape: {
      kind: "box", center: [sx * 0.296875, sy * 0.140625, -0.014], half: [0.078125, 0.078125, 0.014],
    } } as const);
    for (const axis of [0, 1] as const) for (const direction of [-1, 1]) {
      const projection = times(direction, at(2, axis, sx * 0.375, sy * 0.21875));
      requireRows.push({ id: id + " edge " + (axis ? "Y" : "X") + (direction < 0 ? "-" : "+"),
        value: minus(minus(halfM[axis], projection), dilation), relation: ">=", limit: 0 });
    }
  }
  const bodies = [
    { id: "plate", frame: 2, shape: { kind: "box", center: [0, 0, 0.04], half: [0.45, 0.25, 0.04] } },
    ...pads,
    { id: "floor", frame: 3, shape: { kind: "box", center: [0, 0, -0.05], half: [halfM[0], halfM[1], 0.05] } },
    { id: "stop", frame: -1, shape: { kind: "cylinder", center: f.stopXY, radius: 0.06, height: [-0.02, 0.15] } },
  ] as const;
  return {
    graph: {
      drivers: skidDomain.map(({ id, range }) => ({ id, range: [range[0], range[1]] as const })),
      joints: [
        { id: "rail X", kind: "P", parent: -1, at: [0, 0, f.datumM], axis: 0, q: [{ d: 0 }] },
        { id: "rail Y", kind: "P", parent: 0, at: origin, axis: 1, q: [{ d: 1 }] },
        { id: "skid", kind: "R", parent: 1, at: origin, axis: 2, q: [{ d: 2 }] },
        { id: "receiving plane", kind: "fixed", parent: -1, at: [0, 0, topM], axis: 2, q: [] },
      ],
      lash: [f.supplyKPa, f.loadN, f.compliance, f.dragMu, f.availablePullN],
      bodies, pairs: [0, 1, 2, 3, 4].flatMap(i => [[i, 5] as const, [i, 6] as const]),
      hooks: { require: requireRows, inflate: pads.map((_, i) => ({ body: i + 1, radius: dilation })) },
      rows: [], constraints: [], seed: [], excludeAdjacent: false, maxDepth: 3, maxLeaves: 8,
    },
    motion: { kind: "box" },
  } as const;
}
function same(x: unknown, y: unknown): boolean {
  if (typeof x === "number" && !Number.isFinite(x)) return false;
  if (!x || !y || typeof x !== "object" || typeof y !== "object") return x === y;
  if (Array.isArray(x) !== Array.isArray(y) || (Array.isArray(x) && x.length !== (y as unknown[]).length)) return false;
  return Object.keys(x).length === Object.keys(y).length && Object.entries(x).every(([k, v]) =>
    Object.hasOwn(y, k) && same(v, (y as Record<string, unknown>)[k]));
}
export function skidAnswer(summary: Summary | null): SkidAnswer {
  if (!summary) return { status: "not proven", reason: "missing receiving floor", fullBox: false };
  if (summary.verdict === "clear") return { status: "met", reason: null, fullBox: true };
  if (summary.verdict === "blocked") return { status: "short", reason: summary.failure, fullBox: false };
  return { status: "not proven", reason: summary.stop, fullBox: false };
}
// Exact dyadic cross-check of load, gap and drag at the monotone extremes.
// Scaling by 2^1074 puts all finite binary64 values onto one integer lattice.
// This reader does not use the solver's scalar expressions or intervals.
const unit = 1n << 1074n;
function exact(v: number) {
  const b = new DataView(new ArrayBuffer(8));
  b.setFloat64(0, v);
  const raw = b.getBigUint64(0), exponent = Number((raw >> 52n) & 2047n);
  const fraction = raw & ((1n << 52n) - 1n);
  const n = exponent ? ((1n << 52n) + fraction) << BigInt(exponent - 1) : fraction;
  return v < 0 ? -n : n;
}
function physicalCheck(f: SkidInput, summary: Summary) {
  if (!f.floor) return false;
  const gap = (i: 0 | 1) => (exact(f.datumM) - exact(f.floor!.topM) - exact(0.028)) * unit -
    exact(f.compliance[i]) * exact(f.supplyKPa[i]);
  const lift = (i: 0 | 1) => 125n * exact(f.supplyKPa[i]) - 2n * exact(f.loadN[i ? 0 : 1]);
  const pull = (i: 0 | 1) => exact(f.availablePullN[i]) * unit -
    exact(f.dragMu[i ? 0 : 1]) * exact(f.loadN[i ? 0 : 1]);
  const min = exact(0.001) * unit, max = exact(0.006) * unit;
  if (summary.verdict === "clear") return lift(0) >= 0 && gap(1) > min && gap(0) <= max && pull(0) >= 0;
  if (summary.verdict === "blocked") {
    switch (summary.failure) {
      case "lift reserve N": return lift(1) < 0;
      case "skirt film m": return gap(0) <= min;
      case "bearing reach m": return gap(1) > max;
      case "pull reserve N": return pull(1) < 0;
    }
  }
  return true; // Native G5 reader checks contacts, edge violations and stopped cells.
}
/** Binding only. A non-null graph MUST also pass the native G5 reader. */
export function readSkidBinding(input: unknown, expected?: SkidInput): boolean {
  try {
    const w = input as { model: string; fixture: SkidInput; witness: { request: unknown; summary: Summary } | null; answer: SkidAnswer };
    if (!keys(w, "answer fixture model witness") || w.model !== "r25-m147/v1" || !validSkid(w.fixture) ||
        (expected !== undefined && !same(expected, w.fixture))) return false;
    const q = skidQuestion(w.fixture);
    if (!q) return w.witness === null && same(w.answer, skidAnswer(null));
    return !!w.witness && same(q, w.witness.request) && physicalCheck(w.fixture, w.witness.summary) &&
      same(w.answer, skidAnswer(w.witness.summary));
  } catch { return false; }
}
