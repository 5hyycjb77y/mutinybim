/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { readFileSync } from "node:fs";
import { solveGraph } from "../src/geometry/joint-graph";
import { loopGraph } from "../src/geometry/joint-graph-fixtures";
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
