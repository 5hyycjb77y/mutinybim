/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { PROTOCOL_FEATURES } from "@permitzip/bim-sync";
import example from "../examples/check-lift-duty";
import { building, checks, defineScript, equipment, kitDeclarations, kitExample, lintScript, parts, runScript, searchReference, sliceModel, units, type LiftDutySpec, type ScriptContext } from "../src";
import { typeCheck } from "./support/type-check";

installFirstPartyAddOns();
const empty: ModelState = { modelId: "lift-duty", revision: 1 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS };
const slice = (complete = true) => sliceModel(empty, { all: true }, [], Object.values(PROTOCOL_FEATURES), {}, complete ? { moveLinkInventoryComplete: true } : {});
const { mm, of } = units;

/** Run `ask` with a 500 kg cube, turned 30 degrees, that nothing is near. */
async function withBlock(ask: (ctx: ScriptContext, spec: LiftDutySpec) => Promise<void>): Promise<void> {
  const script = defineScript({
    kind: "layout", reads: { all: true }, parameters: {},
    async run(ctx) {
      const level = building.level(ctx, { name: "Lift", elevation: mm(0) });
      const cube = parts.part("Cube", { type: "Test", category: "generic" });
      cube.box({ length: mm(100), width: mm(100), height: mm(100) });
      ctx.edit({ type: "save_part_types", types: [{ typeId: "test.cube", definition: cube.build() }] });
      const { id } = equipment.place(ctx, { level, type: "test.cube", at: { x: mm(0), y: mm(0) }, height: mm(0), rotationDeg: 30 });
      await ask(ctx, { lift: { partId: id, kind: "slide", localAxis: [0, 0, 1], from: mm(0), to: mm(1200) }, mass: of("mass", 500, "kg"), time: of("time", 20, "s"), motorEfficiency: 0.9 });
      ctx.report("asked", true);
    },
  });
  const out = await runScript(script, { slice: slice(), values: {}, scriptHash: "sha256:lift" });
  expect(out.report?.[0]?.value).toBe(true);
}

it("runs the example: a duty, the motor's heat in the room, and none under a beam", async () => {
  expect(searchReference("how big a motor to lift", 3).map((entry) => entry.name)).toContain("checks.liftDuty");
  const { source = "" } = kitExample("check-lift-duty") ?? {};
  expect(lintScript(source)).toEqual([]);
  expect(typeCheck(new Map([["/kit/bim-script.d.ts", kitDeclarations()], ["/ex/check-lift-duty.ts", source]]))).toEqual([]);
  const out = await runScript(example, { slice: slice(), values: {}, scriptHash: "sha256:lift-example" });
  const [raised, room, blocked] = out.report?.map((row) => row.value as Record<string, unknown>) ?? [];
  expect(raised).toMatchObject({ way: "clear", riseMm: 1200 });
  // The 5,884 J held by the block is nowhere in the room's heat.
  expect(room?.roomGainW).toBeCloseTo(32.7, 1);
  expect(blocked).toEqual({ way: "blocked", reason: "Something is in the way of this lift." });
  // Where links can't be read the power still holds, and the way isn't called clear.
  const unread = await runScript(example, { slice: slice(false), values: {}, scriptHash: "sha256:lift-unread" });
  expect(unread.report?.[0]?.value).toEqual({ ...raised, way: "not-proven" });
});

it("counts only the rise of a slope, and gives nothing for a level or lowering move", async () => {
  await withBlock(async (ctx, spec) => {
    const along = async (localAxis: readonly [number, number, number]) => checks.liftDuty(ctx, { ...spec, lift: { ...spec.lift, localAxis } });
    // 3 along for 4 up: 960 mm of rise in 1,200.
    expect((await along([3, 0, 4])).duty?.riseMm).toBeCloseTo(960, 6);
    for (const flat of [[1, 0, 0], [1, 1, 0], [0, 0, -1]] as const) expect(await along(flat)).toMatchObject({ duty: null, reason: "The load doesn't go up." });
    // Down from a height, along an axis that points up.
    expect(await checks.liftDuty(ctx, { ...spec, lift: { ...spec.lift, from: mm(1200), to: mm(0) } })).toMatchObject({ duty: null, reason: "The load doesn't go up." });
  });
});

it("takes ranges, and refuses what it can't use", async () => {
  await withBlock(async (ctx, spec) => {
    const { duty } = await checks.liftDuty(ctx, { ...spec, mass: [of("mass", 400, "kg"), of("mass", 500, "kg")] });
    expect(duty?.shaftW?.map(Math.round)).toEqual([235, 294]);
    const { time: _, ...untimed } = spec;
    expect((await checks.liftDuty(ctx, untimed)).duty?.shaftW).toBeNull();
    for (const bad of [{ mass: of("length", 500, "mm") }, { mass: 500 }, { mass: of("mass", 0, "kg") }, { mass: [of("mass", 500, "kg"), of("mass", 400, "kg")] }, { mass: [of("mass", 500, "kg")] },
      { time: of("time", 0, "s") }, { motorEfficiency: 90 }, { driveEfficiency: [0.5] }, { lift: { ...spec.lift, kind: "turn" } }, { effciency: 0.9 }, { lift: { ...spec.lift, axis: [0, 0, 1] } }])
      await expect(checks.liftDuty(ctx, { ...spec, ...bad } as unknown as LiftDutySpec)).rejects.toThrow(/checks\.liftDuty/);
  });
});
