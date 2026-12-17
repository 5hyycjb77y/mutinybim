// SPDX-License-Identifier: Apache-2.0
/** Five declarations for regression against spatial/2. No assembly names enter the solver. */
import { spatialLoopFixture, type SpatialLoopModel } from "./spatial-loop";
import type { Axis3, Band, Constraint3, Joint3, JointGraph, Reading3, Scalar, Triple } from "./joint-graph-witness";

const o: Triple = [0, 0, 0];
const d = (d: number): Scalar => ({ d });
const x = (x: number): Scalar => ({ x });
const mul = (a: Scalar, b: Scalar): Scalar => ({ op: "*", a, b });
const sin = (a: Scalar): Scalar => ({ op: "sin", a });
const cos = (a: Scalar): Scalar => ({ op: "cos", a });
const sq = (a: Scalar): Scalar => ({ op: "square", a });
const z = (frame: number, point: Triple = o): Scalar => ({ op: "point", frame, point, axis: 2 });
const around = (v: number, r: number): Band => [v - r, v + r];

export function loopGraph(kind: SpatialLoopModel["kind"]): JointGraph {
  const { model: m, drivers, limits } = spatialLoopFixture(kind);
  const joints: Joint3[] = [], constraints: Constraint3[] = [], rows: Reading3[] = [], guards: Reading3[] = [];
  let seed: readonly Band[] = [];
  function joint(kind: Joint3["kind"], parent: number, axis: Axis3, q: Scalar[], at = o) {
    return joints.push({ kind, id: "frame " + joints.length, parent, at, axis, q }) - 1;
  }
  function measured(name: string, value: Scalar) {
    rows.push({ id: name + " minimum", value, relation: ">=", limit: limits[0] },
      { id: name + " maximum", value, relation: "<=", limit: limits[1] });
  }
  if (m.kind === "sarrus" || m.kind === "origami") {
    guards.push({ id: "flat branch", value: d(0), relation: ">", limit: 0 },
      { id: "folded toggle", value: mul(-1, d(0)), relation: ">", limit: -90 });
  }
  if (m.kind === "sarrus") {
    const a = joint("R", -1, 1, [mul(-1, d(0))]);
    const b = joint("R", a, 1, [x(0)], [m.arm, 0, 0]);
    const c = joint("R", b, 1, [x(1)], [-m.arm, 0, 0]);
    const u = joint("R", -1, 0, [x(2)]);
    const v = joint("R", u, 0, [x(3)], [0, m.arm, 0]);
    const w = joint("R", v, 0, [x(4)], [0, -m.arm, 0]);
    seed = [60, -30, 30, -60, 30].map(t => around(t, 0.5));
    constraints.push({ kind: "planar-pack", a: c, b: w, normal: 1, otherNormal: 0 });
    measured("height", z(c));
  } else if (m.kind === "origami") {
    // Four concurrent creases. Half of the driven dihedral is on each
    // side of the reference plane. Sector angles sum to one full turn.
    const root = joint("R", -1, 0, [mul(-1, d(0))]);
    let f = joint("R", root, 0, [mul(2, d(0))]);
    const tip = f;
    for (const [i, angle] of [m.sector, 180 - m.sector, 180 - m.sector, m.sector].entries()) {
      f = joint("R", f, 2, [angle]);
      if (i < 3) f = joint("R", f, 0, [x(i)]);
    }
    constraints.push({ kind: "SO3", a: root, b: f });
    seed = [-56.37357086, -30, -56.37357086].map(t => around(t, 0.15));
    measured("fold depth", mul(m.panel, mul(sin(m.sector), z(tip, [0, 1, 0]))));
  } else if (m.kind === "delta" || m.kind === "stewart") {
    const a = joint("P", -1, 0, [x(0)]), b = joint("P", a, 1, [x(1)]), c = joint("P", b, 2, [x(2)]);
    measured("platform z", z(c));
    if (m.kind === "delta") {
      seed = m.assembly;
      for (const i of [0, 1, 2]) {
        const radial = joint("R", -1, 2, [120 * i]);
        const crank = joint("R", radial, 1, [d(i)], [m.offset, 0, 0]);
        constraints.push({ kind: "distance", a: crank, from: [m.crank, 0, 0], b: c, to: o, length: m.rod });
      }
    } else {
      const deck = joint("S", c, 0, [x(3), x(4), x(5)]);
      seed = [...m.assembly.slice(0, 3), ...[0, 1, 2].map(() => around(0, 0.25))];
      m.base.forEach((from, i) => constraints.push({ kind: "distance", a: -1, from, b: deck, to: m.top[i]!, length: d(i) }));
    }
  } else {
    // Higher pair. Both groove planes contain the same projected radial
    // ray in the bisector plane. A positive scale fixes each pitch circle.
    const half = m.bend / 2;
    seed = Array.from({ length: 6 }, () => [0.045, 0.056] as Band);
    for (let i = 0; i < 6; i++) {
      const phase: Scalar = { op: "+", a: d(0), b: i * 60 };
      const ray: Scalar = { op: "-", a: 1, b: sq(mul(sin(half), sin(phase))) };
      constraints.push({ kind: "zero", value: { op: "-", a: mul(sq(x(i)), ray), b: sq(m.radius) } });
      guards.push({ id: "positive groove " + i, value: x(i), relation: ">", limit: 0 });
      const ball = joint("E", -1, 2, [mul(x(i), cos(phase)), mul(x(i), mul(cos(half), sin(phase))), 0]);
      measured("plunge " + i, mul(sin(half), { op: "point", frame: ball, point: o, axis: 0 }));
    }
  }
  return { drivers: drivers.map((range, i) => ({ id: "drive " + i, range })), joints, constraints, seed, rows, guards,
    bodies: [], pairs: [], excludeAdjacent: false, maxDepth: 10, maxLeaves: 256 };
}

/** A lantern travelling in the quay plane. Increasing the tower height
 * closes both side passages. The search may fail without proving a cut. */
export function lanternCrossing(halfHeight = 1, attempts = 12): import("./joint-graph-witness").GraphRequest {
  const graph: JointGraph = {
    drivers: ["east", "north"].map(id => ({ id, range: [-3, 3] })),
    joints: [{ id: "carriage", parent: -1, at: o, kind: "E", axis: 2, q: [d(0), d(1), 0] }],
    seed: [], constraints: [], rows: [], pairs: [[0, 1]], excludeAdjacent: false,
    bodies: [
      { id: "lantern", frame: 0, shape: { kind: "box", center: o, half: [0.2, 0.2, 0.2] } },
      { id: "tower", frame: -1, shape: { kind: "box", center: o, half: [0.6, halfHeight, 1] } },
    ],
    maxDepth: 8, maxLeaves: 64,
  };
  return { graph, motion: { kind: "reach", from: [-2.5, 0], to: [2.5, 0], tube: [0.02, 0.02], attempts } };
}

/** A C¹ rise, dwell, return and low dwell. Shared knot slopes are per degree. */
export function tideCam(limit = 1.05): JointGraph {
  const cam: Scalar = { op: "cam", driver: 0, knots: [[0, 0, 0], [120, 1, 0], [180, 1, 0], [300, 0, 0], [360, 0, 0]] };
  return {
    drivers: [{ id: "drum", range: [0, 360] }],
    joints: [{ id: "shaft", kind: "R", axis: 2, parent: -1, at: o, q: [d(0)] },
      { id: "follower", kind: "P", axis: 2, parent: -1, at: o, q: [x(0)] }],
    seed: [[-0.1, 0.1]], constraints: [{ kind: "zero", value: { op: "-", a: x(0), b: cam } }],
    rows: [{ id: "stroke", value: z(1), relation: "<=", limit }],
    bodies: [], pairs: [], excludeAdjacent: false, maxDepth: 9, maxLeaves: 64,
  };
}

/** Composition seam. The base is restricted to a forward straight program.
 * The external hold reserve and isotropic allowance are declared stubs.
 * They do not compute forces, tire dynamics, reactions or elastic deflection. */
export function quayCrane(flex = 0.02): import("./joint-graph-witness").GraphRequest {
  const graph: JointGraph = {
    drivers: [{ id: "chassis x", range: [-2, 0] }, { id: "luff motor", range: [30, 110] }],
    joints: [
      { id: "truck", parent: -1, at: o, kind: "P", axis: 0, q: [d(0)] },
      { id: "heel", parent: 0, at: [0, 0, 1.5], kind: "R", axis: 1, q: [x(0)] },
      { id: "head", parent: 1, at: [2, 0, 0], kind: "fixed", axis: 0, q: [] },
      { id: "fall", parent: 2, at: o, kind: "plumb", axis: 2, q: [0.6] },
    ],
    seed: [[-16, -14]], constraints: [{ kind: "bevel", input: d(1), output: x(0), factor: -0.5 }],
    rows: [{ id: "head height", value: z(2), relation: "<=", limit: 3.2 }],
    bodies: [
      { id: "load", frame: 3, shape: { kind: "box", center: o, half: [0.18, 0.18, 0.15] } },
      { id: "quay", frame: -1, shape: { kind: "box", center: [2, 0, 0.5], half: [1, 2, 0.5] } },
      { id: "boom", frame: 1, shape: { kind: "capsule", a: o, b: [2, 0, 0], radius: 0.07 } },
    ], pairs: [[0, 1], [2, 1], [0, 2]], excludeAdjacent: false,
    hooks: { inflate: [{ body: 0, radius: flex }], require: [
      { id: "held guide travel (stub)", value: flex, relation: "<=", limit: 0.35 },
    ] }, maxDepth: 8, maxLeaves: 96,
  };
  return { graph, motion: { kind: "path", segments: [[[-2, 30], [0, 30]], [[0, 30], [0, 70], [0, 110]]], tube: [0, 0] } };
}
