// SPDX-License-Identifier: Apache-2.0
/**
 * M276 • zero-import physical binding. Rebuild every G2 cylinder and G5
 * expression from the declared conveyor, then require native /3 proof replay
 * by joint-graph-witness as well. No caller-supplied wrap or traction result.
 */
type Band = readonly [number, number];
type Four<T> = readonly [T, T, T, T];
type E = number | { d: number } | { lash: number } | { op: "rad"; a: number }
  | { op: "+" | "-" | "*" | "/"; a: E; b: E }
  | { op: "point"; frame: number; point: readonly [number, number, number]; axis: 0 | 1 };
type Row = { id: string; value: E; relation: ">" | ">=" | "<="; limit: number };

export interface Conveyor276 {
  /** Pitch plane XY, shaft axis Z. Clockwise from the fixed drive. */
  radiiM: Four<number>;
  /** Signed usable axial interval on each roller, in the same Z datum. */
  landsM: Four<Band>;
  widthM: number;
  depthM: number;
  travelM: number;
  takeUpStopM: number;
  /** Inextensible belt made to the exact neutral perimeter. Stock capacity range. */
  stockM: Band;
  beltWidthM: number;
  slackSideN: Band;
  resistanceN: Band;
  addedDragNPerM: Band;
  tightLimitN: number;
  torqueLimitNm: number;
  mu: Band | null;
  /** Common synchronised side guides: z = datum + (bias + slope*q)/k. */
  guideDatumM: Band;
  biasN: Band;
  sideNPerM: Band;
  centeringNPerM: Band;
  sideLimitN: number;
}

const plus = (a: E, b: E): E => ({ op: "+", a, b });
const minus = (a: E, b: E): E => ({ op: "-", a, b });
const times = (a: E, b: E): E => ({ op: "*", a, b });
const div = (a: E, b: E): E => ({ op: "/", a, b });
const at = (frame: number, axis: 0 | 1): E => ({ op: "point", frame, point: [0,0,0], axis });
const quarter: E = { op: "rad", a: 90 };
const slot = (lash: number): E => ({ lash });
const ids = ["drive", "nose", "idler", "return"] as const;
const finite = (n: number, lo: number, hi: number) => Number.isFinite(n) && lo <= n && n <= hi;
const band = (v: Band, lo: number, hi: number) => Array.isArray(v) && v.length === 2 &&
  finite(v[0], lo, hi) && finite(v[1], v[0], hi);
const four = <T>(v: Four<T>, test: (x: T) => boolean) => Array.isArray(v) && v.length === 4 &&
  ids.every((_, i) => Object.hasOwn(v, i) && test(v[i]!));
const fields = "addedDragNPerM beltWidthM biasN centeringNPerM depthM guideDatumM landsM mu radiiM resistanceN sideLimitN sideNPerM slackSideN stockM takeUpStopM tightLimitN torqueLimitNm travelM widthM";
export function valid276(f: Conveyor276): boolean {
  return !!f && Object.keys(f).sort().join(" ") === fields &&
    four(f.radiiM, x => finite(x, 0.005, 0.25)) && four(f.landsM, x => band(x,-1,1) && x[1] > x[0]) &&
    finite(f.widthM, 0.25, 8) && finite(f.depthM, 0.25, 4) && finite(f.travelM, 0, 4) &&
    finite(f.takeUpStopM, 0, 4) && band(f.stockM, 0.1, 30) && finite(f.beltWidthM, 0.01, 1.5) &&
    band(f.slackSideN, 0.1, 1e5) && band(f.resistanceN, 0, 1e5) && band(f.addedDragNPerM, 0, 1e5) &&
    finite(f.tightLimitN, 1, 1e6) && finite(f.torqueLimitNm, 0, 1e5) && (f.mu === null || band(f.mu, 0, 0.6)) &&
    band(f.guideDatumM,-1,1) && band(f.biasN,-1e4,1e4) && band(f.sideNPerM,-1e4,1e4) &&
    band(f.centeringNPerM,1,1e7) && finite(f.sideLimitN,0,1e5);
}

/** Euler–Eytelwein: F <= S (exp(mu*theta)-1). With mu <= 0.6 and
 * theta = pi/2, x < 1. Positive terms through n=13 plus [0, 2/14!]
 * widened to [0, 3e-11] rigorously enclose the tail (ratio <= 1/15).
 * Every product/division and rad(90) is an outward G5 operation. */
function capstanReserve(drag: E) {
  const x = times(slot(0), quarter);
  let h: E = 1;
  for (let n = 13; n >= 2; n--) h = plus(1, times(div(x, n), h));
  return minus(times(slot(1), plus(times(x, h), slot(8))), drag);
}

export function conveyorQuestion(f: Conveyor276) {
  if (!valid276(f)) throw Error("invalid M276 declaration");
  if (f.mu === null) return null;
  const q: E = { d: 0 }, [a,b,c,d] = f.radiiM;
  const W = at(0,0), H = minus(0,at(1,1));
  // Outer support lines x=0, x=W, y=0, y=-H. A centre sits one radius
  // inside each of its two lines. The shared support lines are therefore
  // external tangents *even when all radii differ*. Strict W,H > 4r_max
  // keeps the four corner squares disjoint and every tangent unobstructed.
  const centers = [[a,-a], [-b,-b], [-c,c], [d,d]] as const;
  const frames = [-1,0,2,1] as const;
  const bodies = ids.map((id,i) => ({ id, frame: frames[i]!, shape: { kind: "cylinder" as const,
    center: centers[i]!, radius: f.radiiM[i]!, height: f.landsM[i]! } }));
  const clearance = 4 * Math.max(a,b,c,d); // exact power-of-two scale
  const guards: Row[] = [
    { id: "horizontal tangent domain", value: W, relation: ">", limit: clearance },
    { id: "vertical tangent domain", value: H, relation: ">", limit: clearance },
  ];
  // Four straights W-a-b,H-b-c,W-c-d,H-d-a. Four arcs of 90 degrees.
  // W+H = width+depth symbolically: the two take-up P joints rise by q.
  // Cancel q before interval evaluation, never subtract two independent q's.
  const length = minus(times(2,plus(f.widthM,f.depthM)),times(minus(2,quarter),plus(plus(a,b),plus(c,d))));
  const drag = plus(slot(2),times(slot(3),q));
  const side = plus(slot(5),times(slot(6),q));
  const z = plus(slot(4),div(side,slot(7)));
  const rows: Row[] = [
    { id: "return stroke m", value: q, relation: "<=", limit: f.takeUpStopM },
    { id: "minimum stock m", value: length, relation: ">=", limit: f.stockM[0] },
    { id: "maximum stock m", value: length, relation: "<=", limit: f.stockM[1] },
    { id: "tight strand N", value: plus(slot(1),drag), relation: "<=", limit: f.tightLimitN },
    { id: "drive torque Nm", value: times(a,drag), relation: "<=", limit: f.torqueLimitNm },
    { id: "traction reserve N", value: capstanReserve(drag), relation: ">=", limit: 0 },
    { id: "guide load + N", value: side, relation: "<=", limit: f.sideLimitN },
    { id: "guide load - N", value: side, relation: ">=", limit: -f.sideLimitN },
  ];
  // A common side carriage constrains the whole belt in a translated
  // plane. Both edges on *each* wrap, not ABS(z) against the widest face.
  ids.forEach((id,i) => {
    const [left,right] = f.landsM[i]!;
    rows.push({ id: id + " left edge m", value: minus(z, f.beltWidthM/2), relation: ">=", limit: left },
      { id: id + " right edge m", value: plus(z, f.beltWidthM/2), relation: "<=", limit: right });
  });
  return {
    graph: {
      drivers: [{ id: "extension m", range: [0,f.travelM] }],
      joints: [
        { id: "nose slide", kind:"P", parent:-1, at:[f.widthM,0,0], axis:0, q:[q] },
        { id: "take-up", kind:"P", parent:-1, at:[0,-f.depthM,0], axis:1, q:[q] },
        { id: "travelling return", kind:"P", parent:0, at:[0,-f.depthM,0], axis:1, q:[q] },
      ],
      lash: [f.mu,f.slackSideN,f.resistanceN,f.addedDragNPerM,f.guideDatumM,f.biasN,f.sideNPerM,
        f.centeringNPerM,[0,3e-11]],
      guards, bodies, pairs: [[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]],
      rows: [], hooks: { require: rows, inflate: [] }, seed: [], constraints: [],
      excludeAdjacent: false, maxDepth: 5, maxLeaves: 32,
    }, motion: { kind:"box" },
  } as const;
}
function same(x: unknown, y: unknown): boolean {
  if (typeof x === "number" && !Number.isFinite(x)) return false;
  if (!x || !y || typeof x !== "object" || typeof y !== "object") return x === y;
  if (Array.isArray(x) !== Array.isArray(y) || (Array.isArray(x) && x.length !== (y as unknown[]).length)) return false;
  return Object.keys(x).length === Object.keys(y).length && Object.entries(x).every(([k, v]) =>
    Object.hasOwn(y,k) && same(v,(y as Record<string,unknown>)[k]));
}
/** Reconstruct the physical question without relying on a self-reported ID.
 * readConveyor276 additionally replays every leaf and recomputes the answer. */
export function readConveyorBinding(f: Conveyor276, request: unknown, expected?: Conveyor276) {
  try {
    return valid276(f) && (expected === undefined || same(f,expected)) && same(conveyorQuestion(f),request);
  } catch { return false; }
}

// Independent enclosure as a cross-check on the G5 expression compiler.
// Rebuild straight spans + arcs directly at q=0 (take-up cancellation),
// evaluate exp(x/4) by direct summation then square twice, and bound the
// tracking edge at both stroke ends. Never infer a pass from overlap:
// all rows and the prefix must still be proved by the /3 interval reader.
const one = (x: number): Band => [x,x];
const up = (x: number) => x + (Math.abs(x)*Number.EPSILON + Number.MIN_VALUE);
const out = (l: number,h: number): Band => [-up(-l),up(h)];
const add = (u: Band,v: Band) => out(u[0]+v[0],u[1]+v[1]);
const sub = (u: Band,v: Band) => out(u[0]-v[1],u[1]-v[0]);
const inv = (u: Band) => out(1/u[1],1/u[0]); // positive inputs only
function mul(u: Band,v: Band) {
  const c = [u[0]*v[0],u[0]*v[1],u[1]*v[0],u[1]*v[1]];
  return out(Math.min(...c),Math.max(...c));
}
const theta: Band = [1.5707963267948965,1.5707963267948968];
function headroom(mu: Band) {
  const x = mul(mul(mu,theta),one(0.25));
  let t = one(1), sum = one(1);
  for (let k = 1; k <= 12; k++) {
    t = mul(mul(t,x),inv(one(k)));
    sum = add(sum,t);
  }
  // 0 <= x <= 1/4; tail <= 2 (1/4)^13 / 13! < 5e-18.
  const y = add(sum,[0,5e-18]), z = mul(y,y);
  return sub(mul(z,z),one(1));
}

export function conveyorPhysicalRows(f: Conveyor276, q: Band) {
  if (!valid276(f) || !f.mu || !band(q,0,f.travelM)) throw Error("unsupported M276 cell");
  const values = new Map<string,Band>();
  const [a,b,c,d] = f.radiiM, w = one(f.widthM), h = one(f.depthM);
  const span = (v: Band,i: number,j: number) => sub(sub(v,one(i)),one(j));
  const straight = add(add(span(w,a,b),span(h,b,c)),add(span(w,c,d),span(h,d,a)));
  const arc = f.radiiM.reduce<Band>((s,r) => add(s,mul(theta,one(r))),one(0));
  const length = add(straight,arc);
  const drag = add(f.resistanceN,mul(f.addedDragNPerM,q));
  values.set("return stroke m",q);
  values.set("minimum stock m",length);
  values.set("maximum stock m",length);
  values.set("tight strand N",add(drag,f.slackSideN));
  values.set("drive torque Nm",mul(drag,one(a)));
  values.set("traction reserve N",sub(mul(headroom(f.mu),f.slackSideN),drag));
  const side = add(f.biasN,mul(f.sideNPerM,q));
  values.set("guide load + N",side);
  values.set("guide load - N",side);
  const center = add(f.guideDatumM,mul(side,inv(f.centeringNPerM)));
  for (const id of ids) {
    values.set(id+" left edge m",sub(center,one(f.beltWidthM/2)));
    values.set(id+" right edge m",add(center,one(f.beltWidthM/2)));
  }
  return values;
}

export function conveyorSameAnswer(actual: unknown, expected: unknown) {
  return same(actual,expected);
}
