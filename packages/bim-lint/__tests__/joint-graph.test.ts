/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from "node:fs";
import { sampleGraph, solveGraph } from "../src/geometry/joint-graph";
import { inspectGraph } from "../src/geometry/joint-graph-witness";
import { lanternCrossing, loopGraph, quayCrane, tideCam } from "../src/geometry/joint-graph-fixtures";
import { readGraph, type GraphRequest, type JointGraph, type GraphTree, type Motion3 } from "../src/geometry/joint-graph-witness";
import { checkSpatialLoop, spatialLoopFixture } from "../src/geometry/spatial-loop";

const blank: JointGraph = {
  drivers: [{ id: "position", range: [0, 1] }], seed: [], joints: [], constraints: [], rows: [],
  bodies: [], pairs: [], excludeAdjacent: false, maxLeaves: 64, maxDepth: 8,
};
function prove(graph: JointGraph, motion: Motion3 = { kind: "box" }) {
  const request: GraphRequest = { graph, motion };
  const w = solveGraph(request);
  expect(readGraph(JSON.parse(JSON.stringify(w)), request)).toEqual({ status: "ok", summary: w.summary });
  return w;
}
function first(t: GraphTree): Exclude<GraphTree, { split: number }> { return "split" in t ? first(t.left) : t; }
it("keeps an independent portable replay entry point", () => {
  const file = readFileSync(require.resolve("../src/geometry/joint-graph-witness"), "utf8");
  expect(file).not.toMatch(/\bimport\s*(?:[{"'*]|type|\()|\brequire\(|Math\.(?:sin|cos|asin|acos|tan|atan|sqrt|exp|log|hypot)\b/);
});
it.each(["sarrus", "origami", "delta", "stewart", "rzeppa"] as const)("proves the old %s window and an impossible reading", kind => {
  const graph = loopGraph(kind), old = checkSpatialLoop(spatialLoopFixture(kind));
  const w = prove(graph);
  expect(w.summary.verdict).toBe("clear");
  expect(w.summary.verified).toEqual(old.verified);
  expect(w.summary.verdict).toEqual(old.verdict);
  const rows = graph.rows.map(r => ({ ...r, limit: r.relation === ">=" ? 2 : 3 }));
  expect(prove({ ...graph, rows }).summary.verdict).toBe("blocked");
  const bad = structuredClone(w);
  const l = first(bad.proof[0]!);
  l.inclusion = { ...l.inclusion!, inverse: graph.seed.map(() => graph.seed.map(() => 0)) };
  expect(readGraph(bad)).toMatchObject({ status: "rejected", reason: expect.stringContaining("Krawczyk") });
});
it("refuses unproved dropped equations, missing partition children and singular folds", () => {
  for (const kind of ["origami", "sarrus"] as const) {
    const g = loopGraph(kind);
    const joints = g.joints.map((j, i) => i === 1 ? { ...j, at: [0, 1, 1] as const } : j);
    expect(() => solveGraph({ graph: { ...g, joints }, motion: { kind: "box" } })).toThrow(/invariant|concurrent/);
  }
  const g = loopGraph("sarrus"), w = prove(g);
  expect(readGraph({ ...w, proof: [{ ...w.proof[0], right: undefined }] }).status).toBe("rejected");
  expect(prove({ ...g, drivers: [{ id: "toggle", range: [0, 0] }] }).summary.verdict).toBe("not_proven");
});
it("refuses a branch jump even when each local root is unique", () => {
  const g: JointGraph = { ...blank, seed: [[0.9, 1.1]], constraints: [{ kind: "zero", value: { op: "-", a: { op: "square", a: { x: 0 } }, b: 1 } }] };
  const good = prove(g), other = prove({ ...g, seed: [[-1.1, -0.9]] });
  const w = { ...good, proof: [{ split: 0, cut: 0.5, left: good.proof[0], right: other.proof[0] }], summary: { ...good.summary, prefix: 2, leaves: 2 } };
  expect(readGraph(w).status).toBe("rejected");
  expect(readGraph({ ...w, summary: { verdict: "not_proven", stop: "branch face not certified", failure: null, leaves: 2, prefix: 1, verified: [[0, 0.5]] } }).status).toBe("ok");
});
it("tracks two independent loops through an absolute half-turn and checks a cone", () => {
  const g: JointGraph = { ...blank, drivers: [{ id: "half turn", range: [179, 181] }],
    joints: [0, 1].map((_, i) => ({ id: "axis " + i, parent: -1, at: [0, 0, 0], kind: "R", axis: 1, q: [{ x: i }] })),
    constraints: [0, 1].map(x => ({ kind: "zero", value: { op: "-", a: { x }, b: { d: 0 } } })),
    seed: [[178, 180], [178, 180]],
    rows: [{ id: "cone", value: { op: "axis", frame: 1, local: 2, axis: 2 }, relation: "<=", limit: -0.99 }] };
  expect(prove(g).summary.verdict).toBe("clear");
});

const fork: JointGraph = { ...blank, drivers: [{ id: "turntable", range: [-360, 360] }],
  joints: [
    { id: "carry", parent: -1, at: [1000, 50, 10], kind: "R", axis: 2, q: [{ d: 0 }] },
    { id: "left", parent: 0, at: [2, 0, 0], kind: "fixed", axis: 0, q: [] },
    { id: "right", parent: 0, at: [3, 0, 0], kind: "fixed", axis: 0, q: [] },
  ],
  bodies: [
    { id: "link", frame: 1, shape: { kind: "capsule", a: [0, 0, -1], b: [0, 0, 1], radius: 0.2 } },
    { id: "hand", frame: 2, shape: { kind: "box", center: [0, 0, 0], half: [0.2, 0.2, 0.2] } },
  ], pairs: [[0, 1]], maxDepth: 0,
};
it("cancels the moving common ancestor and rejects a substituted plane", () => {
  const w = prove(fork);
  expect(w.summary).toMatchObject({ verdict: "clear", leaves: 1 });
  first(w.proof[0]!).planes = [[0, 0, 1]];
  expect(readGraph(w)).toMatchObject({ status: "rejected", reason: expect.stringContaining("plane") });
});
it("requires strict common interior, including for an inscribed tetrahedron", () => {
  const close = { ...fork, joints: fork.joints.map((j, i) => i === 2 ? { ...j, at: [2, 0, 0] as const } : j) };
  const w = prove(close);
  expect(w.summary.verdict).toBe("blocked");
  first(w.proof[0]!).contact!.point = [0.3, 0, 0];
  expect(readGraph(w).status).toBe("rejected");
  const hull: JointGraph = { ...close, bodies: [fork.bodies[0]!, { id: "pyramid", frame: 2,
    shape: { kind: "hull", vertices: [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]] } }] };
  expect(prove(hull).summary.verdict).toBe("blocked");
  expect(prove({ ...hull, joints: fork.joints.map((j, i) => i === 2 ? { ...j, at: [4, 0, 0] } : j) }).summary.verdict).toBe("clear");
});
it("leaves grazing and swept-only overlap unresolved, and records exclusion policy", () => {
  const grazing = { ...fork, joints: fork.joints.map((j, i) => i === 2 ? { ...j, at: [2.4, 0, 0] as const } : j) };
  expect(prove(grazing).summary.verdict).toBe("not_proven");
  const free: JointGraph = { ...fork, joints: fork.joints.map((j, i) => i ? { ...j, parent: -1, kind: "P", q: [{ d: 0 }] } : j) };
  expect(prove(free).summary.verdict).toBe("not_proven");
  const adjacent: JointGraph = { ...fork, joints: fork.joints.map((j, i) => i === 2 ? { ...j, parent: 1, at: [0, 0, 0] } : j) };
  expect(prove(adjacent).summary.verdict).toBe("blocked");
  const w = prove({ ...adjacent, excludeAdjacent: true });
  expect(w.summary.verdict).toBe("clear");
  expect(readGraph(w, { graph: adjacent, motion: { kind: "box" } }).status).toBe("rejected");
});

it("finds a corridor when the direct segment collides and refuses missing links", () => {
  const { graph, motion } = lanternCrossing();
  const clear = prove(graph, motion);
  expect(clear.summary.verdict).toBe("clear");
  expect(clear.route.length).toBeGreaterThan(1);
  expect(readGraph({ ...clear, route: clear.route.slice(1) }).status).toBe("rejected");
  expect(prove(graph, lanternCrossing(1, 0).motion).summary.verdict).toBe("not_proven");
  expect(prove(lanternCrossing(3).graph, motion).summary.verdict).toBe("not_proven");
  if (motion.kind !== "reach") throw Error();
  expect(prove(graph, { ...motion, from: [0, 0] }).summary.verdict).toBe("blocked");
  expect(prove(graph, { ...motion, to: [0, 0] }).summary.verdict).toBe("blocked");
});
it("proves a curved Bernstein tube, not its Cartesian hull, and preserves the stopped prefix", () => {
  const { graph } = lanternCrossing(0.65);
  const path: Motion3 = { kind: "path", segments: [[[-2.5, 0], [0, 2.8], [2.5, 0]]], tube: [0.01, 0.02] };
  expect(prove(graph, path).summary.verdict).toBe("clear");
  const wide = prove(graph, { ...path, tube: [0.01, 0.2], segments: [[[-2.5, 0], [0, 1.8], [2.5, 0]]] });
  expect(wide.summary.verdict).toBe("not_proven");
  expect(wide.summary.prefix).toBeGreaterThan(0);
  const cut = prove({ ...graph, maxLeaves: 1 }, path);
  expect(cut.summary).toMatchObject({ verdict: "not_proven", verified: null, prefix: 0 });
  expect(cut.summary.stop).toMatch(/leaf-budget/);
});
it("joins a closed assembly across consecutive path segments", () => {
  const graph = loopGraph("delta");
  const m: Motion3 = { kind: "path", tube: [0.01, 0.01, 0.01],
    segments: [[[-0.8, 0, 0], [0, 0, 0]], [[0, 0, 0], [0.8, 0.1, 0.1]]] };
  expect(prove(graph, m).summary).toMatchObject({ verdict: "clear", verified: [[0, 2]] });
});

it("splits at each cam knot, including dwell, and refuses ambiguous limits", () => {
  expect(prove(tideCam()).summary).toMatchObject({ verdict: "clear", leaves: 4 });
  expect(prove(tideCam(0.8)).summary.verdict).toBe("blocked");
  expect(prove({ ...tideCam(1), maxDepth: 4 }).summary.verdict).toBe("not_proven");
  const w = prove(tideCam());
  expect(readGraph({ ...w, proof: [first(w.proof[0]!)] })).toMatchObject({ status: "rejected", reason: expect.stringContaining("knot") });
});
it("uses the entire backlash interval inside an implicit chain on a carried axis", () => {
  const g: JointGraph = { ...blank, drivers: [{ id: "input", range: [0, 90] }], lash: [[-1, 1], [-0.001, 0.001]],
    seed: [[-2, 2], [-2, 2], [-0.1, 0.1], [-0.1, 0.1]],
    constraints: [
      { kind: "bevel", input: { d: 0 }, output: { x: 0 }, factor: -0.5, lash: 0 },
      { kind: "gear", input: { x: 0 }, output: { x: 1 }, factor: -1 },
      { kind: "screw", input: { x: 1 }, output: { x: 2 }, factor: 0.08, lash: 1 },
      { kind: "roll", input: { x: 1 }, output: { x: 3 }, factor: 0.3 },
    ],
    joints: [
      { id: "slew", parent: -1, at: [0, 0, 1], kind: "C", axis: 2, q: [{ d: 0 }, { x: 2 }] },
      { id: "nut", parent: 0, at: [0, 0, 0], kind: "H", axis: 0, q: [{ x: 1 }], lead: 0.08 },
      { id: "wrist", parent: 1, at: [0, 0, 0], kind: "U", axis: 1, q: [{ x: 0 }, { x: 1 }] },
    ],
    rows: [{ id: "stroke", value: { x: 2 }, relation: "<=", limit: 0.012 },
      { id: "track", value: { x: 3 }, relation: "<=", limit: 0.25 }],
  };
  expect(prove(g).summary.verdict).toBe("clear");
  expect(prove({ ...g, lash: [[-1, 1], [-0.02, 0.02]], maxDepth: 2 }).summary.verdict).toBe("not_proven");
});
it("rederives unequal sheave tangent spans, wrap lengths and tension guards", () => {
  const graph: JointGraph = { ...blank, drivers: [{ id: "span", range: [2, 2.1] }], seed: [[5, 7]],
    constraints: [{ kind: "zero", value: { op: "-", a: { x: 0 },
      b: { op: "sheaves", span: { d: 0 }, radius: 0.4, secondRadius: 0.1, tension: [1, 10] } } }],
    rows: [{ id: "belt", value: { x: 0 }, relation: "<=", limit: 5.85 }] };
  expect(prove(graph).summary.verdict).toBe("clear");
  const slack = JSON.parse(JSON.stringify(graph));
  slack.constraints[0].value.b.tension = [0, 4];
  expect(prove({ ...slack, maxDepth: 1 }).summary.verdict).toBe("not_proven");
});

it("composes a staged chassis, spatial boom and external hold and envelope declarations", () => {
  const q = quayCrane(), clear = prove(q.graph, q.motion);
  expect(clear.summary.verdict).toBe("clear");
  expect(prove(quayCrane(0.4).graph, q.motion).summary).toMatchObject({ verdict: "blocked", failure: "held guide travel (stub)" });
  expect(prove(quayCrane(0.30).graph, q.motion).summary.verdict).toBe("not_proven");
  expect(readGraph({ ...clear, request: quayCrane(0.4) }).status).toBe("rejected");
});

it("separates the displayed motion from the verified extent and reading bounds", () => {
  const graph = tideCam(0.8), w = prove(graph);
  const view = inspectGraph(w);
  expect(view.cells.length).toBe(w.summary.prefix);
  expect(view.rows[0]!.status).toBe("short");
  expect(sampleGraph(w, 0).known).toBe(true);
  expect(sampleGraph(w, 1).known).toBe(false);
  expect(sampleGraph(w, 0.5).origins[1]![2]).toBeCloseTo(1, 8);
  const { graph: g, motion } = lanternCrossing();
  expect(sampleGraph(prove(g, motion), 0.5).drivers[1]).not.toBe(0);
});

it.each(["SE3", "SO3"] as const)("certifies a moving %s closure across an absolute half-turn", kind => {
  const full = kind === "SE3", offset = full ? 3 : 0;
  const g: JointGraph = { ...blank, drivers: [{ id: "angle", range: [179, 181] }],
    joints: [
      { id: "reference", parent: -1, at: [0, 0, 0], kind: "R", axis: 1, q: [{ d: 0 }] },
      ...([0, 1, 2] as const).slice(0, offset).map((axis, i) => ({
        id: "slide " + i, parent: i ? i : -1, at: [0, 0, 0] as const, kind: "P" as const, axis, q: [{ x: i }],
      })),
      { id: "wrist", parent: full ? 3 : -1, at: [0, 0, 0], kind: "S", axis: 0, q: [0, 1, 2].map(i => ({ x: offset + i })) },
    ],
    constraints: [{ kind, a: 0, b: offset + 1 }],
    seed: [...Array(offset).fill(0), 0, 179, 0].map(t => [t - .1, t + .1]),
    rows: [{ id: "cone", value: { op: "axis", frame: offset + 1, local: 2, axis: 2 }, relation: "<=", limit: -0.99 }] };
  const w = prove(g);
  expect(w.summary.verdict).toBe("clear");
  expect(readGraph({ ...w, request: { ...w.request, graph: { ...g, constraints: [{ ...g.constraints[0], input: 0 }] } } }).status).toBe("rejected");
});

it("rejects sparse JavaScript proofs and non-finite claims before serialization", () => {
  const w = prove(blank);
  expect(readGraph({ ...w, proof: Array(1) }).status).toBe("rejected");
  expect(readGraph({ ...w, summary: { ...w.summary, stop: NaN } }).status).toBe("rejected");
});

it("checks analytic cam strokes, including a law substitution with the same endpoints", () => {
  const value = { op: "cam", driver: 0, knots: [[0, 0, 0], [1, 1, 0]], law: "cycloidal", at: 0.25 } as const;
  const g: JointGraph = { ...blank, rows: [{ id: "quarter lift", value, relation: "<=", limit: 0.1 }] };
  const w = prove(g);
  expect(w.summary.verdict).toBe("clear");
  const other = { ...g, rows: g.rows.map(r => ({ ...r, value: { ...value, law: "harmonic" as const } })) };
  expect(prove(other).summary.verdict).toBe("blocked");
  expect(readGraph({ ...w, request: { ...w.request, graph: other } }).status).toBe("rejected");
  expect(() => prove({ ...g, rows: g.rows.map(r => ({ ...r, value: { ...value, at: 2 } })) })).toThrow(/outside driver/);
});
