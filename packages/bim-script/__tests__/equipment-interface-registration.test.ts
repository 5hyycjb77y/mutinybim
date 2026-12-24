/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { DEFAULT_SETTINGS, type BimElement, type ModelState, type Revision, executeCommand, withUpgradePolicy } from "@permitzip/bim-kernel";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { SHOWCASE_PLUG_CHECK, showcasePlugRows } from "@permitzip/bim-first-party/seed";
import { PROTOCOL_FEATURES } from "@permitzip/bim-sync";
import { withShowcaseFixture } from "../../bim-first-party/testing/showcase";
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
const values = { equipment_id: "equipment", equipment_connectors: "interface", host_id: "host", host_connectors: "interface" };
async function report(model: ModelState, args: Partial<typeof values> = {}) {
  const saved = JSON.stringify(model);
  const out = await runScript(review, {
    slice: sliceModel(model, review.manifest.reads, [], Object.values(PROTOCOL_FEATURES)),
    values: { equipment_connectors: "power, network, sensors", host_connectors: "power, network, sensors", equipment_id: "", host_id: "", ...args }, scriptHash: "sha256:" + "a".repeat(64),
  });
  // It only reads.
  expect(JSON.stringify(model)).toBe(saved);
  expect(out).toMatchObject({ kind: "edits", steps: 0, batches: [] });
  return out.report ?? [];
}
const check = async (model: ModelState, args = values) => (await report(model, args))[0]?.value;

beforeAll(() => installFirstPartyAddOns());

test("a plug on its place passes, measured in the model with its level's height", async () => {
  expect(await check(fixture())).toMatchObject({ result: "pass", offByMm: 0, turnedDeg: 0, landsAtMm: [5034, 4012, 3060], faces: [1, 0, 0] });
});
test("a board turned around lands 72.111 mm away and faces the other way", async () => {
  expect(await check(fixture(180))).toMatchObject({ result: "fail", offByMm: expect.closeTo(Math.hypot(68, 24), 5), turnedDeg: expect.closeTo(180, 3) });
});
test("a plug can be on its place and still face the wrong way, or face the right way and be off", async () => {
  // Turned about the plug itself: the plug stays where it was.
  const turned = fixture(90), part = turned.elements["equipment"];
  if (part?.kind !== "part") throw new Error("Missing equipment");
  const about: ModelState = { ...turned, elements: { ...turned.elements, equipment: { ...part, position: { x: 5000 + 34 + 12, y: 4000 + 12 - 34 } } } };
  expect(await check(about)).toMatchObject({ result: "fail", offByMm: expect.closeTo(0, 5), turnedDeg: expect.closeTo(90, 5) });
  expect(await check(fixture(0, 0, 0.5))).toMatchObject({ result: "fail", offByMm: expect.closeTo(0.5, 5), turnedDeg: 0 });
});
test("turning the board and its box together changes nothing", async () => {
  expect(await check(fixture(180, 180))).toMatchObject({ result: "pass", offByMm: 0, turnedDeg: 0 });
});
test("a missing enclosure, or a distance right on the limit, is unknown", async () => {
  expect(await check(fixture(0, 0, 0, true))).toMatchObject({ result: "unknown", reason: expect.stringContaining("host") });
  expect(await check(fixture(0, 0, 0.1))).toMatchObject({ result: "unknown" });
  expect(await check(fixture(0, 0, 0.09))).toMatchObject({ result: "pass" });
});
test("a saved and reopened copy gives the same answer", async () => {
  const m = fixture(180);
  expect(await report(JSON.parse(JSON.stringify(m)) as ModelState, values)).toEqual(await report(m, values));
});
test("it never pairs a part with itself, or guesses at a connector", async () => {
  expect(await check(fixture(), { ...values, host_id: "equipment" })).toMatchObject({ result: "unknown" });
  expect(await check(fixture(), { ...values, host_connectors: "absent" })).toMatchObject({ result: "unknown" });
  expect(await report(fixture(), { ...values, host_connectors: "interface, interface" })).toMatchObject([{ label: "Nothing checked" }]);
  expect(await report(fixture(), { ...values, equipment_connectors: " , ", host_connectors: "" })).toMatchObject([{ label: "Nothing checked" }]);
});
test("with no parts named and no Showcase, it says to open it", async () => {
  expect(await report(base)).toMatchObject([{ label: "Open Showcase" }]);
});

describe("Showcase sheet G-457", () => {
  const freshShowcase = withShowcaseFixture();
  const [a, b] = SHOWCASE_PLUG_CHECK.pairs;

  it("prints what the script answers, and what the board's own sizes give", async () => {
    const model = freshShowcase(), rows = showcasePlugRows(model), answers = await report(model);
    expect(answers.slice(0, 6).map(({ label }) => label)).toEqual(rows.map(({ board, connector }) => `${board} ${connector}`));
    // Half a turn puts each plug as far the other side of the middle: twice its own distance from there.
    const off = [[12, 34], [10, 34], [6, 34]].map(([x = 0, y = 0]) => 2 * Math.hypot(x, y));
    rows.forEach((row, i) => {
      const turned = i >= 3;
      expect(row.offByMm).toBeCloseTo(turned ? off[i - 3] ?? NaN : 0, 5);
      expect(answers[i]?.value).toMatchObject({ result: row.passes ? "pass" : "fail", offByMm: expect.closeTo(row.offByMm, 3), turnedDeg: expect.closeTo(row.turnedDeg, 3) });
      expect(row.passes).toBe(!turned);
    });
    const table = model.elements["note-g457-answers"];
    for (const said of ["BOARD-A power | 12, -34, 12 | 12, -34, 12 | 0.0 mm | Front | 0 degrees | Pass", "BOARD-B power | -12, 34, 12 | 12, -34, 12 | 72.1 mm | Back | 180 degrees | Fail"]) expect(JSON.stringify(table)).toContain(said);
  }, 120_000);

  it("passes once BOARD-B is turned back, as the sheet says", async () => {
    const model = freshShowcase(), part = model.elements[b.board];
    if (part?.kind !== "part") throw new Error("Missing BOARD-B");
    const back: ModelState = { ...model, elements: { ...model.elements, [b.board]: { ...part, rotationDeg: 0 } } };
    expect((await report(back)).slice(0, 6).map(({ value }) => (value as { result?: string }).result)).toEqual(Array(6).fill("pass"));
  }, 120_000);

  it("keeps each part small enough for every reader", () => {
    const types = Object.values(freshShowcase().elements).flatMap((el) => (el.kind === "part_type" && el.definition.familyName === "Plug check" ? [el.definition] : []));
    expect(types).toHaveLength(3);
    for (const { typeName, geometry } of types) expect([typeName, geometry.length <= 64]).toEqual([typeName, true]);
  });

  it("draws each opening round its place, so a plug on it goes through", () => {
    const { elements } = freshShowcase(), placed = elements[a.box], type = placed?.kind === "part" ? elements[placed.typeId] : undefined;
    if (type?.kind !== "part_type") throw new Error("Missing the box");
    for (const { position: [x, y, z], id } of type.definition.connectors) {
      // No solid of the box has the middle of an opening in it, a hair into the wall from the place.
      const inWall = Number(y) + Math.sign(Number(y)) * 1;
      const hit = type.definition.geometry.filter((s) => s.kind === "box" && [Number(x), inWall, Number(z)].every((v, k) => Math.abs(v - Number(s.center[k])) < Number(s.size[k]) / 2));
      expect([id, hit]).toEqual([id, []]);
    }
  });
});
