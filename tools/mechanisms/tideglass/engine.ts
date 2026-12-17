// SPDX-License-Identifier: Apache-2.0
import { sampleGraph, solveGraph } from "../../../packages/bim-moves/src/geometry/joint-graph";
import { inspectGraph, readGraph, type GraphRequest } from "../../../packages/bim-moves/src/geometry/joint-graph-witness";
import { lanternCrossing, loopGraph, quayCrane, tideCam } from "../../../packages/bim-moves/src/geometry/joint-graph-fixtures";
import { tierProjectionFor } from "../../../packages/bim-moves/src/geometry/joint-graph-atlas";

export const stations = [
  { title: "The paired lift", knob: "Deck ceiling", unit: "m", min: 0.4, max: 1.1, step: 0.001, settings: [0.95, 0.70, 0.866],
    relation: "≤", help: "Fold from 30° to 60°. Both hinge packs must bring the deck to the same height." },
  { title: "The saltglass wrist", knob: "Raised floor", unit: "m", min: 0.5, max: 2, step: 0.01, settings: [0.6, 1.8, 1.25],
    relation: ">", help: "Check all six links against the raised floor along a geared arm sweep. The third case has no subdivision budget." },
  { title: "The singing barrel", knob: "Stroke limit", unit: "m", min: 0.5, max: 1.2, step: 0.01, settings: [1.05, 0.8, 1],
    relation: "≤", help: "The follower rises, holds, returns and rests. A shared slope joins each profile segment." },
  { title: "The night crossing", knob: "Tower half-height", unit: "m", min: 0.2, max: 3, step: 0.05, settings: [1, 1, 3],
    relation: ">", help: "Find a route for the lantern with a 20 mm tolerance tube. The failure case adds a mooring post at departure." },
  { title: "The high-water crane", knob: "Load allowance", unit: "m", min: 0, max: 0.45, step: 0.01, settings: [0.02, 0.4, 0.04],
    relation: "≤", help: "Drive straight, park and lift. The load envelope and the 0.35 m guide limit are declared inputs. No force or flex analysis." },
].map(s => ({ ...s, description: s.help }));

export function problem(index: number, preset: number, value = stations[index]!.settings[preset]!): GraphRequest {
  if (index === 0) {
    const graph = loopGraph("sarrus");
    graph.rows = graph.rows.map(r => r.relation === "<=" ? { ...r, limit: value } : r);
    return { graph, motion: { kind: "box" } };
  }
  if (index === 1) {
    const { graph } = tierProjectionFor("M246").request;
    graph.bodies = [...graph.bodies.slice(0, 6), { id: "floor", frame: -1, shape: {
      kind: "box", center: [1.375, 0, value / 2], half: [0.625, 1, value / 2],
    } }];
    graph.joints = [...graph.joints.slice(0, 6), { id: "tool tip", kind: "fixed", axis: 0, parent: 5, at: [0.15, 0.04, 0], q: [] }];
    if (preset === 2) graph.maxDepth = 0;
    return { graph, motion: { kind: "path", segments: [[[-30, -30, -30, 30, -30, -30], [0, 5, 10, 0, 0, 0], [30, 30, 30, -30, 30, 30]]], tube: [0, 0, 0, 0, 0, 0] } };
  }
  if (index === 2) return { graph: tideCam(value), motion: { kind: "box" } };
  if (index === 3) {
    const q = lanternCrossing(value);
    if (preset === 1) {
      q.graph.bodies = [...q.graph.bodies, { id: "post", frame: -1, shape: { kind: "box", center: [-2.5, 0, 0], half: [0.4, 0.4, 1] } }];
      q.graph.pairs = [[0, 1], [0, 2]];
    }
    return q;
  }
  return quayCrane(value);
}
export function run(request: GraphRequest) {
  const witness = solveGraph(request);
  const reader = readGraph(JSON.parse(JSON.stringify(witness)), request);
  if (reader.status === "rejected") throw Error(reader.reason);
  return { witness, reader: reader.status, rows: inspectGraph(witness).rows };
}
export const sample = sampleGraph;
