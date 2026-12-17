// SPDX-License-Identifier: Apache-2.0
/**
 * Bridges existing, independently checked fixture families into the general
 * joint-graph declaration. A projection only records the geometry and motion
 * that it can encode. It does not transfer the source solver's verdict.
 */
import type { Band, Body3, GraphRequest, Joint3, JointGraph, Scalar, Shape3, Triple } from "./joint-graph-witness";
import type { PaveChainFixture, PcJoint, PcObstacle } from "./pave-chain";
import type { PaveNdFixture } from "./pave-nd";
import { tierFixture, TIER_MACHINES, type TierMachine } from "./tier-pave-templates";
import type { TierDrive, TierFixture, TierMeasure } from "./tier-pave-witness";

export type BodyPair = readonly [number, number];
export interface GraphPairOptions {
  /** Keep the legacy body's declared links against its declared fixed obstacles. Defaults to true. */
  readonly obstaclePairs?: boolean;
  /** Additional moving-body pairs. Indices address only source moving bodies. */
  readonly bodyPairs?: readonly BodyPair[];
  /** Additional pairs by final graph body index, including appended obstacles. */
  readonly pairs?: readonly BodyPair[];
  readonly excludeAdjacent?: boolean;
}
export interface GraphProjection {
  readonly request: GraphRequest;
  /** False means the graph uses a conservative superset of some source geometry. */
  readonly exactGeometry: boolean;
  readonly source: "tier-pave" | "pave-nd" | "pave-chain";
  readonly limitations: readonly string[];
}
export class GraphProjectionError extends Error {
  constructor(readonly reason: string) { super(reason); this.name = "GraphProjectionError"; }
}

const add = (a: Scalar, b: Scalar): Scalar => ({ op: "+", a, b });
const sub = (a: Scalar, b: Scalar): Scalar => ({ op: "-", a, b });
const mul = (a: Scalar, b: Scalar): Scalar => ({ op: "*", a, b });
const div = (a: Scalar, b: Scalar): Scalar => ({ op: "/", a, b });
const square = (a: Scalar): Scalar => ({ op: "square", a });
const sum = (xs: readonly Scalar[]): Scalar => xs.length ? xs.slice(1).reduce(add, xs[0]!) : 0;
const point = (frame: number, p: Triple, axis: 0 | 1 | 2): Scalar => ({ op: "point", frame, point: p, axis });
const rad = (a: Scalar): Scalar => ({ op: "rad", a });

function driveExpression(d: TierDrive): Scalar {
  const x: Scalar = { d: d.driver };
  switch (d.kind) {
    case "direct": return mul(x, d.factor);
    case "gear": return div(mul(x, d.teethIn * d.sign), d.teethOut);
    case "screw": return div(mul(x, d.lead), 360);
    case "roll": return mul(rad(x), d.radius);
    case "rope": return div(x, d.parts);
    case "linear-cam": return mul(x, d.degPerMetre);
  }
}

function tierJointQ(j: TierFixture["joints"][number]): Scalar {
  // Match tier-pave's accumulation order, including the fixed offset first.
  return sum([j.offset, ...j.terms.map(driveExpression)]);
}

function reading(m: TierMeasure, jointQ: readonly Scalar[]): Scalar {
  if (m.kind === "joint") return jointQ[m.frame]!;
  const xyz = [0, 1, 2] as const;
  if (m.kind === "position") return point(m.frame, m.point, m.axis);
  const end = m.kind === "span2"
    ? xyz.map((axis) => point(m.other, m.end, axis) as Scalar)
    : m.target.map((v) => v as Scalar);
  return sum(xyz.map((axis) => square(sub(point(m.frame, m.point, axis), end[axis]!))));
}

function corners(min: Triple, max: Triple): readonly Triple[] {
  const out: Triple[] = [];
  for (const x of [min[0], max[0]]) for (const y of [min[1], max[1]]) for (const z of [min[2], max[2]]) out.push([x, y, z]);
  return out;
}
function obstacleHull(id: string, min: Triple, max: Triple): Body3 {
  return { id: `obstacle:${id}`, frame: -1, shape: { kind: "hull", vertices: corners(min, max) } };
}
function obstaclePairs(bodyCount: number, obstacleCount: number): BodyPair[] {
  return Array.from({ length: bodyCount }, (_, body) => Array.from({ length: obstacleCount }, (_, obstacle) => [body, bodyCount + obstacle] as const)).flat();
}
function pairsFor(bodyCount: number, obstacleCount: number, options?: GraphPairOptions | readonly BodyPair[]): readonly BodyPair[] {
  const opt: GraphPairOptions = Array.isArray(options) ? { pairs: options as readonly BodyPair[] } : (options as GraphPairOptions | undefined) ?? {};
  for (const p of opt.bodyPairs ?? []) {
    if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isInteger) || p[0] < 0 || p[1] < 0 || p[0] >= bodyCount || p[1] >= bodyCount || p[0] === p[1]) {
      throw new GraphProjectionError("body-pair-index");
    }
  }
  const result = [
    ...(opt.obstaclePairs === false ? [] : obstaclePairs(bodyCount, obstacleCount)),
    ...(opt.bodyPairs ?? []), ...(opt.pairs ?? []),
  ];
  const canonical = new Map<string, BodyPair>();
  for (const p of result) {
    if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isInteger) || p[0] < 0 || p[1] < 0 || p[0] >= bodyCount + obstacleCount || p[1] >= bodyCount + obstacleCount || p[0] === p[1]) {
      throw new GraphProjectionError("pair-index");
    }
    const key = p[0] < p[1] ? `${p[0]}:${p[1]}` : `${p[1]}:${p[0]}`;
    canonical.set(key, p[0] < p[1] ? p : [p[1], p[0]] as const);
  }
  // Put the slab first. Its fixed axes give a tighter projection than
  // rotating a long slab into every moving link's coordinates.
  return [...canonical.values()].map(([a, b]) => b >= bodyCount ? [b, a] as const : [a, b] as const);
}

function finish(
  source: GraphProjection["source"], drivers: JointGraph["drivers"], joints: readonly Joint3[],
  moving: readonly Body3[], obstacles: readonly Body3[], rows: JointGraph["rows"],
  maxDepth: number, maxLeaves: number, options?: GraphPairOptions | readonly BodyPair[], limitations: readonly string[] = [],
): GraphProjection {
  const pairs = pairsFor(moving.length, obstacles.length, options);
  const graph: JointGraph = {
    drivers, joints: [...joints, ...obstacles.map((_, i): Joint3 => ({
      id: `fixed-obstacle-${i}`, parent: -1, at: [0, 0, 0], kind: "fixed", axis: 0, q: [],
    }))],
    seed: [], constraints: [], rows,
    bodies: [...moving, ...obstacles.map((body, i) => ({ ...body, frame: joints.length + i }))], pairs,
    excludeAdjacent: Array.isArray(options) ? false : (options as GraphPairOptions | undefined)?.excludeAdjacent ?? false,
    maxDepth, maxLeaves,
  };
  return {
    source, exactGeometry: limitations.length === 0,
    limitations: [...limitations], request: { graph, motion: { kind: "box" } },
  };
}

/** Tier-pave's analytic R/P/plumb frame tree as one driven joint graph.
 * Default pairs exactly preserve every body/obstacle test. Add bodyPairs to
 * exercise moving links against one another in a new fixture. */
export function tierGraph(f: TierFixture, options?: GraphPairOptions | readonly BodyPair[]): JointGraph {
  const q = f.joints.map(tierJointQ);
  const joints: Joint3[] = f.joints.map((j, i) => ({
    id: j.id, parent: j.parent, at: j.at, kind: j.kind === "plumb" ? "plumb" : j.kind,
    axis: j.axis, q: [q[i]!],
  }));
  const bodies: Body3[] = f.bodies.map((b) => ({
    id: b.id, frame: b.frame, shape: { kind: "box", center: b.center, half: b.half },
  }));
  const fixed = f.obstacles.map((o) => obstacleHull(o.id, o.min, o.max));
  const rows = f.requirements.map((r) => ({ id: r.id, value: reading(r.measure, q), relation: r.relation, limit: r.limit }));
  return finish("tier-pave", f.drivers.map(({ id, range }) => ({ id, range })), joints, bodies, fixed, rows,
    f.maxDepth, f.maxLeaves, options).request.graph;
}

function checkedBand(band: readonly number[] | undefined): band is Band {
  return Array.isArray(band) && band.length === 2 && band.every(Number.isFinite) && band[0]! <= band[1]!;
}
function extrusion(points: readonly (readonly [number, number])[], z: Band): Shape3 {
  if (points.length < 3 || !checkedBand(z)) throw new GraphProjectionError("invalid-prism");
  return { kind: "hull", vertices: [z[0], z[1]].flatMap((height) => points.map(([x, y]): Triple => [x, y, height])) };
}
function sourceJoint(j: PcJoint, i: number): Joint3 {
  let axis: 0 | 1 | 2, factor = 1;
  if (j.kind === "R") axis = 2;
  else if (j.kind === "L") axis = 2;
  else {
    const dir = j.dir;
    if (!dir || (dir[0] !== 0 && dir[1] !== 0) || (dir[0] === 0 && dir[1] === 0)) throw new GraphProjectionError(`non-axis-slide:${j.id}`);
    axis = dir[0] === 0 ? 1 : 0;
    factor = dir[axis] ?? 1;
  }
  return {
    id: j.id, parent: j.parent, at: [j.at[0], j.at[1], 0],
    kind: j.kind === "L" ? "P" : j.kind, axis,
    q: [mul({ d: i }, factor)],
  };
}
function staticObstacle(o: PcObstacle): Body3 {
  const shape: Shape3 = o.kind === "circle"
    ? { kind: "cylinder", center: o.center, radius: o.radius, ...(o.w && { height: o.w }) }
    : { ...extrusion(o.points, o.w ?? [0, 0]), ...(!o.w && { throughZ: true }) };
  return { id: "obstacle:" + o.id, frame: -1, shape };
}
function projectedFixture(source: "pave-nd" | "pave-chain", f: PaveNdFixture | PaveChainFixture,
  options?: GraphPairOptions | readonly BodyPair[]): GraphProjection {
  const joints = f.joints.map((j, i) => sourceJoint(j, i));
  const drivers = f.joints.map((j) => ({ id: j.id, range: j.range }));
  if (source === "pave-nd" && "scissors" in f && f.scissors?.length) {
    for (const scissor of f.scissors) {
      const joint = f.joints[scissor.joint];
      if (!joint || joint.kind !== "L") throw new GraphProjectionError(`scissor-joint:${scissor.joint}`);
      const t: Scalar = { d: scissor.joint };
      const lift = div(mul(mul(2 * scissor.stages, scissor.armLength), t), add(1, square(t)));
      joints[scissor.joint] = { ...joints[scissor.joint]!, q: [lift] };
    }
  }
  const moving = f.pieces.map((p): Body3 => ({ id: p.id, frame: p.joint,
    shape: extrusion(p.points, p.w ?? [0, 0]), ...("envelopeOnly" in p && p.envelopeOnly === true && { envelopeOnly: true }) }));
  // The legacy level counts simultaneous cuts, this tree splits one axis.
  const depth = Math.min(30, f.joints.length * (f.maxLevel + 2));
  const leaves = "maxLeaves" in f ? f.maxLeaves ?? 2048 : 2048;
  return finish(source, drivers, joints, moving, f.obstacles.map(staticObstacle), [], depth, leaves, options);
}

/** Exact prism or circular-cylinder projection, including unbounded height. */
export function paveNdGraph(f: PaveNdFixture, options?: GraphPairOptions | readonly BodyPair[]): GraphProjection {
  return projectedFixture("pave-nd", f, options);
}

/** Projects an existing rotating-chain fixture to the same graph contract. */
export function paveChainGraph(f: PaveChainFixture, options?: GraphPairOptions | readonly BodyPair[]): GraphProjection {
  return projectedFixture("pave-chain", f, options);
}

/** A geometric superset may prove separation. Its overlap cannot prove that
 * the original source parts intersect. */
export function qualifyProjectionVerdict(
  projection: GraphProjection, verdict: "clear" | "blocked" | "not_proven",
): { verdict: "clear" | "blocked" | "not_proven"; reason: string | null } {
  if (verdict === "blocked" && !projection.exactGeometry) return { verdict: "not_proven", reason: "projection-has-conservative-geometry" };
  return { verdict, reason: projection.limitations.length ? projection.limitations.join(",") : null };
}

export function tierProjection(f: TierFixture, options?: GraphPairOptions | readonly BodyPair[]): GraphProjection {
  const graph = tierGraph(f, options);
  return { source: "tier-pave", exactGeometry: true, limitations: [], request: { graph, motion: { kind: "box" } } };
}

export function tierProjectionFor(id: TierMachine, options?: GraphPairOptions | readonly BodyPair[]): GraphProjection {
  return tierProjection(tierFixture(id), options);
}

export const TIER_GRAPH_FIXTURES = TIER_MACHINES;
