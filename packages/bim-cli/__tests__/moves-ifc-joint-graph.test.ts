/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { twoLevels } from "../../bim-kernel/__tests__/a13a-fixtures";
import { exportIfc, readMoveProofs } from "../../bim-ifc/src";
import { graphProofRecord, recheckImportedGraph } from "../../bim-moves/src/moves-ifc";
import { solveGraph } from "../../bim-moves/src/geometry/joint-graph";
import { lanternCrossing } from "../../bim-moves/src/geometry/joint-graph-fixtures";

it("binds graph, host, moving and fixed 3D solids on a real STEP round trip", () => {
  const model = twoLevels("spatial-proof");
  model.ok({ type: "create_elements", idPrefix: "wall", kind: "wall", levelId: "L1",
    size: { thicknessMm: 200, heightMm: 3000 }, points: [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }] });
  const question = lanternCrossing();
  question.graph.bodies = question.graph.bodies.map((b, i) => ({ ...b, id: "wall-" + (i + 1) }));
  const witness = solveGraph(question);
  const record = graphProofRecord("wall-1", witness);
  const out = exportIfc({ model: model.head, project: { id: "spatial-proof", name: "Synthetic carriers" },
    timeStamp: "2026-12-15T00:00:00", moveProofs: [record] });
  const proof = readMoveProofs(out.text)[0]!;
  expect(proof.verdict).toBe("not_proven");
  const globalIds = out.report.globalIds;
  // Independent receiving geometry, in world mm at the first pose.
  const drawn = (x: number, a: number, b: number, c: number) => [-a, a].flatMap(dx =>
    [-b, b].flatMap(y => [-c, c].map(z => ({ x: x + dx, y, z }))));
  const load = drawn(-2500, 200, 200, 200), tower = drawn(0, 600, 1000, 1000);
  const receiver = { question, globalIds, hostGlobalId: globalIds["wall-1"]!, toleranceMm: 0.001,
    byGlobalId: (globalId: string) => ({ globalId, id: "local", solids: [globalId === globalIds["wall-1"] ? load : tower] }) };
  expect(recheckImportedGraph(proof, receiver)).toMatchObject({ status: "rechecked", verdict: "clear" });
  const incomplete = JSON.parse(JSON.stringify({ ...receiver, question: undefined }));
  expect(recheckImportedGraph(proof, { ...incomplete, byGlobalId: receiver.byGlobalId }))
    .toMatchObject({ status: "refused", reason: "receiving-question-missing" });
  expect(recheckImportedGraph(proof, { ...receiver, globalIds: { ...globalIds, "wall-2": globalIds["wall-1"]! } }))
    .toMatchObject({ status: "refused", reason: "GlobalId mismatch" });
  expect(recheckImportedGraph(proof, { ...receiver, hostGlobalId: "another" }).status).toBe("refused");
  expect(recheckImportedGraph(proof, { ...receiver, question: lanternCrossing(2) }).status).toBe("refused");
  load[0]!.z += 10;
  expect(recheckImportedGraph(proof, receiver)).toMatchObject({ status: "refused", reason: "model-mismatch: wall-1" });
});
