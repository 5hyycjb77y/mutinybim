// SPDX-License-Identifier: Apache-2.0
/** Separate load cases for moving-pair replay. Test collars have synthetic
 * dimensions and are intentionally absent from the catalog comparisons. */
import { strict as assert } from "node:assert";
import { loopGraph } from "../../packages/bim-moves/src/geometry/joint-graph-fixtures";
import { tierProjectionFor } from "../../packages/bim-moves/src/geometry/joint-graph-atlas";
import { readGraph, type Body3, type Triple } from "../../packages/bim-moves/src/geometry/joint-graph-witness";
import { solveGraph } from "../../packages/bim-moves/src/geometry/joint-graph";

const zero: Triple = [0, 0, 0];
const collar = (frame: number, a: Triple = zero): Body3 =>
  ({ id: "collar " + frame, frame, shape: { kind: "capsule", a, b: a, radius: 0.01 } });
const cases = [
  ["sarrus", collar(1), collar(4)],
  ["origami", collar(1, [0.2, 0, 0]), collar(5, [0, 0.5, 0])],
  ["rzeppa", collar(0), collar(3)],
  ["delta", collar(4, [0.2, 0, 0]), collar(6, [0.2, 0, 0])],
  ["stewart", collar(2), collar(3, [0.3, 0, 0])],
  ["M246", collar(1), collar(5)],
] as const;
const lines = ["# Moving pair check", "",
  "Two extra spherical collars of radius 10 mm on separate moving frames. The only collision question is this pair. Existing graph constraints and readings remain in force. These test pieces are synthetic. This benchmark does not extend any catalog claim.",
  "", "| Fixture | Frames | Verdict | Leaves | JSON bytes | Solve ms | Replay ms |", "| --- | --- | --- | ---: | ---: | ---: | ---: |"];
for (const [name, a, b] of cases) {
  const graph = name === "M246" ? tierProjectionFor(name).request.graph : loopGraph(name);
  graph.bodies = [a,b];
  graph.pairs = [[0,1]];
  graph.excludeAdjacent = false;
  const request = { graph, motion: { kind: "box" as const } };
  const start = performance.now(), receipt = solveGraph(request), solved = performance.now();
  const json = JSON.stringify(receipt), result = readGraph(JSON.parse(json), request), checked = performance.now();
  assert.equal(result.status, "ok");
  assert.equal(receipt.summary.verdict, "clear", name + " " + receipt.summary.stop);
  lines.push(`| ${name} | ${a.frame}, ${b.frame} | ${receipt.summary.verdict} | ${receipt.summary.leaves} | ${Buffer.byteLength(json)} | ${(solved-start).toFixed(2)} | ${(checked-solved).toFixed(2)} |`);
  const interferes = structuredClone(receipt);
  // The submitted separating plane cannot survive a collar swallowing its partner.
  interferes.request.graph.bodies = [a, { ...b, shape: { kind: "capsule", a: zero, b: zero, radius: 10 } }];
  assert.equal(readGraph(interferes).status, "rejected");
}
console.log(lines.join("\n"));
