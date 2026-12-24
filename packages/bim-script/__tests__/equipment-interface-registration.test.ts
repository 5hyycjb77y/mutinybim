/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { DEFAULT_SETTINGS, type BimElement, type ModelState, type Revision, executeCommand, withUpgradePolicy } from "@permitzip/bim-kernel";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { PROTOCOL_FEATURES } from "@permitzip/bim-sync";
import { parts, runScript, sliceModel, units } from "../src";
import review from "../examples/equipment-interface-registration";

const base: ModelState = {
  modelId: "synthetic-equipment-registration", revision: 1 as Revision,
  elements: { L2: { id: "L2", version: 1, authoredRev: {}, kind: "level", name: "Level 2", elevationMm: 3048 } as unknown as BimElement },
  connections: [], settings: DEFAULT_SETTINGS,
};
function fixture(boardTurn = 0, hostTurn = 0, hostShift = 0, omitHost = false): ModelState {
  let model = base;
  for (const [id, rotationDeg] of [["equipment", boardTurn], ["host", hostTurn]] as const) {
    if (id === "host" && omitHost) continue;
    // Plain synthetic bodies, no circuit or private fixture. The host body is
    // an interface reference marker, not a model of physical enclosure walls.
    const builder = parts.part("Synthetic interface " + id, { category: "generic", type: "Reference" });
    builder.box({ length: units.mm(68), width: units.mm(40), height: units.mm(4) });
    builder.connectorAt({ id: "interface", label: "Outward reference", domain: "electrical", systemKind: "power", shape: "none",
      at: [units.mm(34), units.mm(12), units.mm(2)], facing: [1, 0, 0] });
    const result = withUpgradePolicy(() => true, () => executeCommand(model, {
      type: "place_part", partId: id, typeId: id + "-type", partType: builder.build(),
      levelId: "L2", position: { x: 5000 + (id === "host" ? hostShift : 0), y: 4000 }, offsetMm: 10, rotationDeg,
    }));
    if (!result.ok) throw new Error(result.error.message);
    model = result.model;
  }
  return model;
}
const values = { equipment_id: "equipment", equipment_interface: "interface", host_id: "host", host_interface: "interface" };
async function check(model: ModelState, args = values) {
  const saved = JSON.stringify(model);
  const out = await runScript(review, {
    slice: sliceModel(model, review.manifest.reads, [], Object.values(PROTOCOL_FEATURES)),
    values: args, scriptHash: "sha256:" + "a".repeat(64),
  });
  expect(JSON.stringify(model)).toBe(saved);
  expect(out).toMatchObject({ kind: "edits", steps: 0, batches: [] });
  return out.report?.find(row => row.label === "Interface registration")?.value;
}

beforeAll(() => installFirstPartyAddOns());

test("native coordinate frames align at the declared reference only", async () => {
  expect(await check(fixture())).toMatchObject({
    status: "pass", separationMm: 0, outwardDot: 1,
    equipment: { pointMm: [5034, 4012, 3060], outward: [1, 0, 0] },
  });
});
test("board-only half-turn has 72.111 mm mismatch and opposing outward direction", async () => {
  const out = await check(fixture(180));
  expect(out).toMatchObject({ status: "fail", separationMm: expect.closeTo(Math.sqrt(68 ** 2 + 24 ** 2), 5), outwardDot: expect.closeTo(-1, 5) });
});
test("turn both references about the same insertion point: registration invariant", async () => {
  expect(await check(fixture(180, 180))).toMatchObject({ status: "pass", separationMm: 0, outwardDot: 1 });
});
test("report remains unknown on missing host and on rounded tolerance boundary", async () => {
  expect(await check(fixture(0, 0, 0, true))).toMatchObject({ status: "unknown" });
  expect(await check(fixture(0, 0, 0.1))).toMatchObject({ status: "unknown" });
});
test("same exact input content retains the receipt after JSON round-trip, not a native save/open proof", async () => {
  const m = fixture();
  expect(await check(JSON.parse(JSON.stringify(m)) as ModelState)).toEqual(await check(m));
  expect(await check(fixture(180))).not.toEqual(await check(m));
});
test("does not pair a part to itself or infer a missing interface by name", async () => {
  expect(await check(fixture(), { ...values, host_id: "equipment" })).toMatchObject({ status: "unknown" });
  expect(await check(fixture(), { ...values, host_interface: "absent" })).toMatchObject({ status: "unknown" });
});
