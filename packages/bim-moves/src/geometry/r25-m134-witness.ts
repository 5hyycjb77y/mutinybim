// SPDX-License-Identifier: Apache-2.0
/**
 * M134: zero-import binding reader. Rebuild the exact graph from the authored
 * physical inputs; the native zero-import joint-graph-witness then replays it.
 * This binding alone is NOT a certificate. SI units; angles in degrees.
 */
type Band = readonly [number, number];
export interface M134Fixture {
  /** Origin directly below hinge. Lift from horizontal, +X toward lip, +Z up. */
  liftDeg: number;
  deckStopDeg: number;
  hingeHeightM: number;
  deckLengthM: number;
  deckWidthM: number;
  deckWeightN: number;
  deckCogM: number;
  /** Independently held lip, relative to deck; quantify over the whole band. */
  lipDeg: Band;
  lipLengthM: number;
  lipWeightN: number;
  lipCogM: number;
  /** World X extents of a fixed plumb, laterally centred rectangular bag. */
  patchXM: Band;
  patchWidthM: number;
  rimTravelM: Band;
  bulgeAllowanceM: number;
  /** Available regulated gauge pressure at each of two centre heights.
   * The lower & upper limits vary linearly; no extrapolation permitted. */
  chartHeightM: Band;
  lowAtEndsPa: Band;
  highAtEndsPa: Band;
  maxHingeShearN: number;
  maxHingeBearingN: number;
  maxDepth: number;
}
type Expr = number | { d: number } | { lash: number }
  | { op: "point"; frame: number; point: readonly [number, number, number]; axis: 0 | 2 }
  | { op: "axis"; frame: number; local: 0; axis: 0 | 2 }
  | { op: "+" | "-" | "*" | "/"; a: Expr; b: Expr };
type Reading = { id: string; value: Expr; relation: ">" | ">=" | "<="; limit: number };
const op = (op: "+" | "-" | "*" | "/") => (a: Expr, b: Expr): Expr => ({ op, a, b });
const add = op("+"), sub = op("-"), mul = op("*"), div = op("/");
const point = (frame: number, offset: number, axis: 0 | 2): Expr => ({ op: "point", frame, point: [offset, 0, 0], axis });
const pair = (v: Band) => Array.isArray(v) && v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const fit = (x: number, a: number, b: number) => Number.isFinite(x) && a <= x && x <= b;
const length = (x: number) => fit(x, 0.0001, 100);
const span = (v: Band) => pair(v) && length(v[0]) && length(v[1]) && v[1] - v[0] >= 0.0001;
function validate(f: M134Fixture) {
  if (!f || Object.keys(f).length !== 21 ||
    !fit(f.liftDeg, 0, 45) || !fit(f.deckStopDeg, 0, 45) ||
    ![f.hingeHeightM, f.deckLengthM, f.deckWidthM, f.deckCogM, f.lipLengthM, f.lipCogM, f.patchWidthM].every(length) ||
    f.deckCogM > f.deckLengthM || f.lipCogM > f.lipLengthM ||
    ![f.deckWeightN, f.lipWeightN, f.maxHingeShearN, f.maxHingeBearingN].every(v => fit(v, .001, 1e8)) ||
    !pair(f.lipDeg) || !fit(f.lipDeg[0], -90, f.lipDeg[1]) || f.lipDeg[1] > 30 ||
    !span(f.patchXM) || !span(f.rimTravelM) || !span(f.chartHeightM) || !fit(f.bulgeAllowanceM, 0, 10) ||
    !pair(f.lowAtEndsPa) || !pair(f.highAtEndsPa) ||
    ![0, 1].every(k => fit(f.lowAtEndsPa[k]!, 0, f.highAtEndsPa[k]!) && f.highAtEndsPa[k]! <= 1e8) ||
    !Number.isInteger(f.maxDepth) || !fit(f.maxDepth, 0, 10)) throw Error("invalid M134 fixture");
}

/** A centred, laterally restrained bag with a conforming planar top shoe.
 * Uniform normal pressure p on inclined true area A/c, A = projected area.
 * Fz = p A, Fx = -Fz tan(q). At centre (x, x tan(q)) about the hinge the
 * moment arm for normal force is x/c. Thus Fz = M_gravity c² / x.
 * Balance is analytic at each pose; interval overlap is NOT equilibrium.
 * The lip holding couple is internal to the combined deck+lip free body. */
export function m134Question(f: M134Fixture) {
  validate(f);
  const [near, far] = f.patchXM, centre = div(add(near, far), 2);
  const c: Expr = { op: "axis", frame: 0, local: 0, axis: 0 };
  const s: Expr = { op: "axis", frame: 0, local: 0, axis: 2 };
  const tangent = div(s, c);
  const height = (x: Expr) => add(point(0, 0, 2), mul(x, tangent));
  const centreM = height(centre), nearM = height(near), farM = height(far);
  const chartFraction = div(sub(centreM, f.chartHeightM[0]), sub(f.chartHeightM[1], f.chartHeightM[0]));
  const interpolate = ([a,b]: Band) => add(a, mul(sub(b, a), chartFraction));
  const floorPa = interpolate(f.lowAtEndsPa), ceilingPa = interpolate(f.highAtEndsPa);
  const momentNm = add(mul(f.deckWeightN, point(0, f.deckCogM, 0)), mul(f.lipWeightN, point(1, f.lipCogM, 0)));
  const normalN = div(mul(momentNm, c), centre);
  const projectedAreaM2 = mul(sub(far, near), f.patchWidthM);
  const areaM2 = div(projectedAreaM2, c), pressurePa = div(normalN, areaM2);
  const verticalN = mul(normalN, c), shearN = mul(normalN, s);
  const bearingN = sub(add(f.deckWeightN, f.lipWeightN), verticalN);
  const row = (id: string, value: Expr, relation: Reading["relation"], limit: number): Reading => ({ id, value, relation, limit });
  const guards = [
    row("chart start m", centreM, ">=", f.chartHeightM[0]),
    row("chart end m", centreM, "<=", f.chartHeightM[1]),
  ];
  const required = [
    row("deck stop °", { d: 0 }, "<=", f.deckStopDeg),
    row("lip tip above floor m", point(1, f.lipLengthM, 2), ">", 0),
    row("patch width m", f.patchWidthM, "<=", f.deckWidthM),
    // For q ∈ [0,45°], the far edge has the longest deck coordinate and
    // highest rim, the near edge the lowest rim. Both are strictly forward.
    row("far edge on deck m", div(far, c), "<=", f.deckLengthM),
    row("near rim height m", nearM, ">=", f.rimTravelM[0]),
    row("far rim height m", farM, "<=", f.rimTravelM[1]),
    row("compressive contact N", normalN, ">", 0),
    row("pressure above floor Pa", sub(pressurePa, floorPa), ">=", 0),
    row("pressure reserve Pa", sub(ceilingPa, pressurePa), ">=", 0),
    row("hinge bearing N", bearingN, ">=", 0),
    row("hinge bearing cap N", bearingN, "<=", f.maxHingeBearingN),
    row("hinge shear N", shearN, "<=", f.maxHingeShearN),
  ];
  const request = {
    motion: { kind: "box" }, graph: {
      drivers: [{ id: "deck lift °", range: [0, f.liftDeg] }],
      joints: [
        { id: "deck", parent: -1, kind: "R", at: [0, 0, f.hingeHeightM], axis: 1, q: [sub(0, { d: 0 })] },
        { id: "held lip", parent: 0, kind: "R", at: [f.deckLengthM, 0, 0], axis: 1, q: [sub(0, { lash: 0 })] },
      ],
      seed: [], constraints: [], lash: [f.lipDeg], guards, rows: [], bodies: [], pairs: [], excludeAdjacent: false,
      hooks: { inflate: [], require: required }, maxDepth: f.maxDepth, maxLeaves: 128,
    },
  } as const;
  return { request, readings: { nearM, farM, centreM, areaM2, momentNm, normalN, verticalN, shearN, bearingN,
    floorPa, pressurePa, ceilingPa } };
}

/** Strict JSON comparison; a re-sealed question cannot swap a force law,
 * flip an axis, change a dimension or drop a row. The G5 reader is still
 * mandatory: equality of a question says nothing about its answer. */
export function sameM134Value(a: unknown, b: unknown): boolean {
  if (typeof a === "number") return Number.isFinite(a) && a === b;
  if (a === null || typeof a === "string" || typeof a === "boolean") return a === b;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" ||
      Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (Array.isArray(a) && (keys.length !== a.length || a.length !== (b as unknown[]).length)) return false;
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b, k) &&
    sameM134Value((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
export function readM134Binding(f: M134Fixture, request: unknown): boolean {
  try { return sameM134Value(m134Question(f).request, request); } catch { return false; }
}
