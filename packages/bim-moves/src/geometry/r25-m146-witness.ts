// SPDX-License-Identifier: Apache-2.0
/**
 * M146 / the boarding bellows. Zero-import question reader for the native
 * graph + routed-tension readers. Dimensions in m, N and degrees. A traced
 * cable is not a mount: bind all four pin axes, both headers and BOTH load
 * paths to the five drivers before replaying any proposed cell certificates.
 */
type Band = readonly [number, number];
type XYZ = readonly [number, number, number];
type Axis = 0 | 1 | 2;
type Point = { frame: number; point: XYZ };
type Expr = number | { lash: number } | { op: "point"; axis: Axis; frame: number; point: XYZ }
  | { op: "axis"; frame: number; local: Axis; axis: Axis }
  | { op: "+" | "-" | "*"; a: Expr; b: Expr }
  | { op: "sqrt" | "square"; a: Expr };
type Row = { id: string; relation: ">" | ">=" | "<="; value: Expr; limit: number };
export type BoardingInput = {
  maxTunnelM: number;
  motorSweepDeg: number;
  axialStrokeM: Band;
  seamLoadN: Band;
  freeM: Band;
  stiffnessNPerM: Band;
  soffitM: number;
  maxDepth: number;
};
const positive = (v: number, ceiling: number) => Number.isFinite(v) && v > 0 && v <= ceiling;
const band = (v: Band, limit: number) => Array.isArray(v) && v.length === 2 &&
  positive(v[0], limit) && v[0] <= v[1] && positive(v[1], limit);

function valid(f: BoardingInput) {
  return f && Object.keys(f).length === 8 && positive(f.maxTunnelM, 3) && f.maxTunnelM >= 1.25 &&
    positive(f.motorSweepDeg, 80) && band(f.axialStrokeM, 10) && band(f.seamLoadN, 5000) &&
    band(f.freeM, 4) && band(f.stiffnessNPerM, 1000) && positive(f.soffitM, 8) && f.soffitM >= 1.75 &&
    Number.isInteger(f.maxDepth) && f.maxDepth >= 0 && f.maxDepth <= 9;
}
const point = (p: Point, axis: Axis): Expr => ({ op: "point", ...p, axis });
const plus = (a: Expr, b: Expr): Expr => ({ op: "+", a, b });
const minus = (a: Expr, b: Expr): Expr => ({ op: "-", a, b });
const times = (a: Expr, b: Expr): Expr => ({ op: "*", a, b });
const axes = [0, 1, 2] as const;
const datum: XYZ = [0, 0, 0];
const header = (frame: number, id: string, center: XYZ) => ({
  frame, id, shape: { kind: "box", center, half: [0.0625, 0.375, 0.0625] },
} as const);
function eye({ frame, point: [x, y, z] }: Point, id: string) {
  // An integral boss at the outer header face, radius 1/64 m. Model its
  // barrel and rounded ends as a capsule. Load datum is the axis midpoint.
  return { frame, id, shape: { kind: "capsule", a: [x, y, z - 0.03125],
    b: [x, y, z + 0.03125], radius: 0.015625 } } as const;
}

/** Rebuild the mechanical question only. No sampling or verdicts here.
 * World terminal; rolling chassis → 20:40 gear → tilt → tunnel → 10 mm/rev
 * vertical jack. The terminal does NOT translate with the chassis. */
export function boardingModel(f: BoardingInput) {
  if (!valid(f)) throw Error("M146 missing or invalid dimensional or material band");
  const drivers = [
    { id: "Wheel deg", range: [0, 72] }, { id: "Ring motor deg", range: [-f.motorSweepDeg, f.motorSweepDeg] },
    { id: "Tilt deg", range: [-4, 6] }, { id: "Tunnel m", range: [1.25, f.maxTunnelM] },
    { id: "Jack screw deg", range: [0, 720] },
  ] as const;
  const joints = [
    { id: "Wheel travel", parent: -1, at: datum, kind: "P", axis: 0,
      q: [{ op: "*", a: 0.25, b: { op: "rad", a: { d: 0 } } }] },
    { id: "Rotunda", parent: 0, at: [0, 0, 1.5], kind: "R", axis: 2, q: [{ op: "*", a: 0.5, b: { d: 1 } }] },
    { id: "Tilt", parent: 1, at: datum, kind: "R", axis: 1, q: [{ d: 2 }] },
    { id: "Tunnel", parent: 2, at: datum, kind: "P", axis: 0, q: [{ d: 3 }] },
    { id: "Cabin", parent: 3, at: datum, kind: "P", axis: 2,
      q: [{ op: "/", a: { op: "*", a: 0.01, b: { d: 4 } }, b: 360 }] },
  ] as const;
  const bodies: (ReturnType<typeof header> | ReturnType<typeof eye>)[] = [
    header(-1, "Terminal header", [0.0625, 0, 1.625]), header(4, "Cabin header", [-0.0625, 0, 0.125]),
  ];
  const require: Row[] = [], guards: Row[] = [];
  const members = ([-0.3125, 0.3125] as const).map((y, index) => {
    const id = y < 0 ? "Port" : "Starboard";
    const base: Point = { frame: -1, point: [0.125, y, 1.625] };
    const end: Point = { frame: 4, point: [-0.125, y, 0.125] };
    bodies.push(eye(base, id + " terminal pin"), eye(end, id + " cabin pin"));
    const offset = (axis: Axis) => minus(point(end, axis), point(base, axis));
    const length: Expr = { op: "sqrt", a: axes.map((k): Expr => ({ op: "square", a: offset(k) })).reduce(plus) };
    // The load line must leave the front of each mounting plate. The
    // cabin face normal points along -local X; its load direction is -offset.
    const projection = axes.map(axis => times(offset(axis), { op: "axis", frame: 4, local: 0, axis })).reduce(plus);
    require.push(
      { id: id + " terminal departure m", relation: ">", value: offset(0), limit: 0 },
      { id: id + " cabin departure m", relation: ">", value: projection, limit: 0 },
      { id: id + " minimum span m", relation: ">=", value: length, limit: f.axialStrokeM[0] },
      { id: id + " maximum span m", relation: "<=", value: length, limit: f.axialStrokeM[1] });
    // routed-tension appends free length then stiffness for each seam.
    // Positive lower bound is stronger than the native tautness check.
    require.push({ id: id + " preload N", relation: ">=", limit: f.seamLoadN[0],
      value: times(minus(length, { lash: 2 * index }), { lash: 2 * index + 1 }) });
    // A ruled surface between the two straight seams is a convex combination
    // of four points. The whole canopy, including its declared 100 mm
    // displacement allowance, then lies in the same two open half-spaces.
    // Guard only: an outer hull overlap is NOT a material contact witness.
    for (const p of [base, end]) {
      const label = id + (p.frame === -1 ? " terminal" : " cabin");
      guards.push(
        { id: label + " above apron", relation: ">", value: minus(point(p, 2), 0.1), limit: 0 },
        { id: label + " below soffit", relation: ">", value: minus(f.soffitM, plus(point(p, 2), 0.1)), limit: 0 });
    }
    return { id, route: { kind: "eyes", anchors: [base, end] }, freeM: f.freeM,
      stiffnessNPerM: f.stiffnessNPerM, takeUp: { baseM: 0 }, takeUpLimitsM: [0, 0],
      mode: "taut", capN: f.seamLoadN[1] } as const;
  });
  // Terminal versus cabin pairs only; integral pin/header intersections on
  // the same side are intentional. 5 mm additional radial keep-out per body.
  const pairs = [0, 2, 4].flatMap(i => [1, 3, 5].map(j => [i, j] as const));
  return { graph: { drivers, joints, bodies, pairs, guards, excludeAdjacent: false, seed: [], constraints: [],
    rows: [], maxDepth: f.maxDepth, maxLeaves: 128, hooks: {
      require, inflate: bodies.map((_, body) => ({ body, radius: 0.005 })),
    } }, members };
}

function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return Array.from(v, canonical);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map(k =>
    [k, canonical((v as Record<string, unknown>)[k])]));
  if (v !== null && typeof v !== "string" && typeof v !== "boolean" && !Number.isFinite(v)) throw Error("not wire data");
  return v;
}
const same = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

/** This stage checks the mechanical binding, NOT the answer. It is always
 * followed by the independent zero-import routed and G5 graph readers. */
export function readBoardingBinding(f: BoardingInput, route: unknown, expected: BoardingInput = f): boolean {
  try {
    return same(f, expected) && same(boardingModel(f), route);
  } catch {
    return false;
  }
}
