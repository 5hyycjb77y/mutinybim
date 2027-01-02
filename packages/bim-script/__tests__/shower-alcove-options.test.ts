// SPDX-License-Identifier: Apache-2.0
/** @jest-environment node */
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { buildSheetSceneFor, readModelSnapshot, sceneToSvg, DEFAULT_SETTINGS, withUpgradePolicy, type ModelState, type Revision } from "@permitzip/bim-kernel";
import { serverProtocol } from "@permitzip/bim-sync";
import example from "../examples/shower-alcove-options";
import { Log } from "../../bim-kernel/__tests__/a13a-fixtures";
import { defineScript, equipment, runScript, sliceModel } from "../src";

beforeAll(() => installFirstPartyAddOns());
it("changes the anchored screen without changing membrane evidence, and distinguishes unknown from uncovered", async () => {
  const model: ModelState = { modelId: "synthetic-alcove", revision: 0 as Revision, elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  const result = await withUpgradePolicy(() => true, () => runScript(example, { slice: sliceModel(model, example.manifest.reads, [], serverProtocol().features), values: {}, scriptHash: "sha256:shower-alcove-options" }));
  if (result.kind !== "edits") throw Error("Expected native edits");
  const r = new Map(result.report?.map(x => [x.label, x.value]));
  expect(r.get("Initial geometry")).toEqual({screenId:"alcove-screen",widthMm:900,minXmm:0,maxXmm:900,nominalEntryMm:600});
  expect(r.get("Changed geometry")).toEqual({screenId:"alcove-screen",widthMm:800,minXmm:0,maxXmm:800,nominalEntryMm:700});
  expect(r.get("After screen edit: membrane evidence unchanged")).toEqual(r.get("Missing membrane evidence"));
  const area = (status:string, uncovered:number|null, wallStatus:string) => ({areas:[expect.objectContaining({
    status,
    walls: expect.arrayContaining([expect.objectContaining({wallId:"alcove-left-1",status:wallStatus,uncoveredM2:uncovered})]),
    floor: expect.objectContaining({status:"covered",neededM2:1.35,uncoveredM2:0}),
    review: expect.arrayContaining([expect.objectContaining({kind:"open_edge"}),expect.objectContaining({kind:"no_document"})]),
  })]});
  expect(r.get("Missing membrane evidence")).toEqual(area("uncovered",1.71,"uncovered"));
  expect(r.get("Unknown wall assembly")).toEqual(area("not_known",null,"not_known"));
  expect(r.get("After modeled membrane added")).toEqual(area("covered",0,"covered"));
});

async function reopenAlcove() {
  const log = new Log({ modelId: "alcove-replay", revision: 0 as Revision, elements: {}, connections: [], settings: DEFAULT_SETTINGS });
  const slice = sliceModel(log.head, example.manifest.reads, [], serverProtocol().features);
  const result = await withUpgradePolicy(() => true, () => runScript(example, { slice, values: {}, scriptHash: "alcove-replay" }));
  if (result.kind !== "edits") throw Error("No alcove edits");
  withUpgradePolicy(() => true, () => { for (const batch of result.batches) log.ok(batch); });
  const saved = JSON.stringify(log.head);
  const model = readModelSnapshot(saved, "alcove");
  expect(JSON.stringify(model)).toBe(saved);
  return model;
}

it("keeps the same screen and the open threshold on the reopened sheet", async () => {
  const model = await reopenAlcove();
  expect(model.elements["alcove-screen"]).toMatchObject({ typeId: "example.alcove-screen-800" });
  const sheet = Object.values(model.elements).find(e => e.kind === "sheet" && e.number === "A-1900");
  if (!sheet) throw Error("Missing A-1900");
  const svg = sceneToSvg(buildSheetSceneFor(model, sheet.id, { projectName: "Alcove" }));
  expect(svg.match(/>COVERED<\/text>/g)).toHaveLength(4);
  for (const label of ["OPEN EDGES", "JOINTS", "NO DETAIL NAMED"]) expect(svg).toContain(label);
});

it.each([
  ["alcove-screen", "missing-screen-type"],
  ["missing-screen", "example.alcove-screen-900"],
  ["alcove-left-1", "example.alcove-screen-900"],
])("rejects an invalid screen edit on %s with %s without changing the saved revision", async (id, type) => {
  const model = await reopenAlcove();
  const saved = JSON.stringify(model);
  const script = defineScript({
    kind: "layout", reads: { all: true }, parameters: {},
    run(ctx) {
      equipment.changeType(ctx, { parts: "alcove-screen", type: "example.alcove-screen-900" });
      equipment.changeType(ctx, { parts: id, type });
    },
  });
  const slice = sliceModel(model, script.manifest.reads, [], serverProtocol().features);
  const preview = async () => withUpgradePolicy(() => true, () => runScript(script, { slice, values: {}, scriptHash: "bad-screen" }));
  await expect(preview()).rejects.toThrow(/part|type|screen/i);
  expect(JSON.stringify(model)).toBe(saved);
});
