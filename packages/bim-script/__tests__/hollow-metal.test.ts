/**
 * @jest-environment node
 *
 * building.hollowMetalFrame: one set of inputs makes the opening, the frame drawn apart and the flat steel, and calling
 * it again with the same id changes what is already placed.
 */
// SPDX-License-Identifier: Apache-2.0
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { DEFAULT_SETTINGS, executeCommand, withUpgradePolicy, type Command, type ModelState, type PartInstance, type PartTypeElement, type Revision } from "@permitzip/bim-kernel";
import { openScheduleWithFallback } from "@permitzip/bim-kernel/schedules";
import { readHollowMetal } from "@permitzip/bim-pack-architecture";
import { building, defineScript, equipment, resolveValues, runScript, searchReference, sliceModel, units, type HollowMetalFrameInfo, type HollowMetalFrameSpec, type ScriptContext, type ScriptDefinition, type ScriptOutput } from "@permitzip/bim-script";
import { serverProtocol } from "@permitzip/bim-sync";
import frameExample from "../examples/hollow-metal-opening";

installFirstPartyAddOns();

const { mm } = units;
const inMm = (m: HollowMetalFrameInfo["throat"]) => units.in_(m, "mm");
const empty = (): ModelState => ({ modelId: "hollow-metal", revision: 0 as Revision, elements: {}, connections: [], settings: DEFAULT_SETTINGS });

function apply(start: ModelState, commands: readonly Command[]): ModelState {
  return withUpgradePolicy(() => true, () => commands.reduce((model, command) => {
    const result = executeCommand(model, command);
    if (!result.ok) throw new Error(`${command.type}: ${result.error.message}`);
    return { ...result.model, revision: (model.revision + 1) as Revision };
  }, start));
}
async function exec(model: ModelState, script: ScriptDefinition, values: Parameters<typeof resolveValues>[1] = {}): Promise<{ readonly output: ScriptOutput; readonly model: ModelState }> {
  const slice = sliceModel(model, script.manifest.reads, [], serverProtocol().features);
  const output = await withUpgradePolicy(() => true, () => runScript(script, { slice, values: resolveValues(script.manifest, values), scriptHash: "sha256:hollow-metal" }));
  return { output, model: output.kind === "edits" ? apply(model, output.batches) : model };
}
const layout = (run: (ctx: ScriptContext, level: string) => void) => defineScript({
  kind: "layout", parameters: {}, reads: { levels: true, kinds: ["wall", "opening", "part", "part_type"] },
  run(ctx) { run(ctx, building.level(ctx, { id: "L1", name: "Level 1", elevation: mm(0) })); },
});
const metric = (): ModelState => ({ ...empty(), settings: { ...DEFAULT_SETTINGS, unitSystem: "metric" } });
const refusal = async (spec: HollowMetalFrameSpec, model = metric()): Promise<string> =>
  exec(model, layout((ctx) => { building.hollowMetalFrame(ctx, spec); })).then(() => "", (error: unknown) => (error instanceof Error ? error.message : String(error)));
const typesOf = (model: ModelState) => Object.values(model.elements).filter((e): e is PartTypeElement => e.kind === "part_type");
const partsOf = (model: ModelState) => Object.values(model.elements).filter((e): e is PartInstance => e.kind === "part");
const openingIn = (model: ModelState, id: string) => {
  const type = model.elements[id];
  if (type?.kind !== "part_type") throw new Error(`${id} isn't a part type`);
  const read = readHollowMetal(type.definition);
  if (!read.ok) throw new Error(read.problems.join(" "));
  return read.detail;
};

it("makes the opening, the frame apart and a flat type for every piece, in one edit", async () => {
  let info: HollowMetalFrameInfo | undefined;
  const { output, model } = await exec(empty(), layout((ctx) => { info = building.hollowMetalFrame(ctx, { id: "hm", mark: "HM-1" }); }));
  expect(JSON.stringify(output.kind === "edits" ? output.batches : []).split('"save_part_types"')).toHaveLength(2);
  expect(info).toMatchObject({ opening: "hm", apart: "hm-apart", notes: expect.arrayContaining(["Sizes, bend radius and k-factor are typical. Check them with the shop.", expect.stringMatching(/^The hinge and strike plates stand .* off the back of the rabbet on shims/)]) });
  expect([info!.depth, info!.throat, info!.holeWidth, info!.holeHeight, info!.wallCenter].map((m) => +inMm(m).toFixed(6))).toEqual([154, 128, 991, 2182, 77]);
  expect(inMm(info!.blankWidth)).toBeCloseTo(295.75, 2);
  expect(info!.pieces.map((p) => [p.mark, p.qty, p.type])).toEqual([
    ["HM-1-HJ", 1, "hm-hj"], ["HM-1-SJ", 1, "hm-sj"], ["HM-1-HD", 1, "hm-hd"], ["HM-1-P1", 3, "hm-p1"], ["HM-1-P2", 1, "hm-p2"], ["HM-1-P3", 1, "hm-p3"], ["HM-1-S1", 6, "hm-s1"], ["HM-1-S2", 2, "hm-s2"], ["HM-1-A1", 8, "hm-a1"], ["HM-1-A2", 2, "hm-a2"],
  ]);
  expect(typesOf(model).map((t) => t.id).sort()).toEqual(["hm", "hm-apart", ...info!.pieces.map((p) => p.type)].sort());
});

it("reads the inputs in any unit, and turns the hand", async () => {
  const { model } = await exec(empty(), layout((ctx) => {
    building.hollowMetalFrame(ctx, { id: "a", mark: "A", hand: "RHR", wall: units.in(4.875), face: units.in(2), steel: mm(1.2) });
    building.hollowMetalFrame(ctx, { id: "b", mark: "B", throat: mm(150), wallKind: "masonry" });
    building.hollowMetalFrame(ctx, { id: "c", mark: "C", depth: mm(176) });
  }));
  const [a, b, c] = ["a", "b", "c"].map((id) => openingIn(model, id));
  expect(a).toMatchObject({ h: -1, opening: { wall: { thicknessMm: 123.825 }, profile: { faceMm: 50.8 }, steel: { thicknessMm: 1.2, insideRadiusMm: 1.2 } } });
  expect([b!.size.depth, c!.size.depth, b!.opening.wall.kind]).toEqual([176, 176, "masonry"]);
});

it("changes what is placed when it is called again with the same id, and does nothing when nothing changed", async () => {
  const frame = (wall: number, place: boolean) => layout((ctx, level) => {
    const made = building.hollowMetalFrame(ctx, { id: "hm", mark: "HM-1", wall: mm(wall) });
    if (place) equipment.place(ctx, { level, type: made.opening, mark: "HM-1", at: { x: mm(0), y: mm(0) } });
  });
  const first = await exec(empty(), frame(124, true));
  await expect(exec(first.model, frame(124, false))).rejects.toThrow("The script made no edits");
  const next = await exec(first.model, frame(190, false));
  expect(partsOf(next.model)).toEqual(partsOf(first.model));
  const [before, after] = [openingIn(first.model, "hm"), openingIn(next.model, "hm")];
  expect([before.size.depth, after.size.depth]).toEqual([154, 220]);
  expect(after.members.HJ.preps.map((p) => p.cut)).toEqual(before.members.HJ.preps.map((p) => p.cut));
});

it("refuses in words", async () => {
  expect(await refusal({ mark: "HM-1", depth: mm(150), wall: mm(130) })).toMatch(/building\.hollowMetalFrame: HM-1 can't be made\. The throat is 124 mm, and a 130 mm wall needs 134 mm .* Make the frame 10 mm deeper or the wall 10 mm thinner\./);
  // A model in feet and inches hears it in inches.
  expect(await refusal({ mark: "HM-1", depth: mm(150), wall: mm(130) }, empty())).toContain('Make the frame 0.394" deeper or the wall 0.394" thinner.');
  expect(await refusal({ mark: "HM-1", depth: mm(150), throat: mm(130) })).toMatch(/give the frame's `depth` or its `throat`, not both/);
  // A thin wall leaves no flat steel for the closer's plate. Leaving the plate out is the way on.
  expect(await refusal({ mark: "HM-1", wall: mm(92) })).toMatch(/closer plate is 56 mm wide/);
  expect(await refusal({ mark: "HM-1", wall: mm(92), closer: false })).toBe("");
  expect(await refusal({ mark: "HM-1", wall: units.of("force", 3, "lbf") })).toMatch(/wall is a length such as units\.mm\(124\)/);
  expect(await refusal({ mark: "HM-1", thickness: mm(3) } as HollowMetalFrameSpec)).toMatch(/thickness/);
});

it("runs the example: one change moves the door, the frame apart and the steel to cut", async () => {
  const { output, model } = await exec(empty(), frameExample);
  expect(output.report?.find((r) => r.label.startsWith("One change"))?.value).toEqual({
    before: { depth: 154, throat: 128, blank: 295.75, hole: "991 x 2182" }, after: { depth: 220, throat: 194, blank: 361.75, hole: "991 x 2182" },
  });
  const reported = (label: string) => output.report?.find((r) => r.label.startsWith(label))?.value;
  expect(reported("Profile")).toEqual(["Return, pull side: 13", "Face, pull side: 50", "Rabbet, leaf side: 47", "Stop, leaf side: 16", "Soffit: 135", "Stop, far side: 16", "Rabbet, far side: 38", "Face, push side: 50", "Return, push side: 13"]);
  expect(reported("Preps in mm")).toHaveLength(13);
  expect(reported("Preps in mm")).toEqual(expect.arrayContaining([expect.objectContaining({ prep: "HJ-hinge-3", up_from_floor: 1900, height: 114, across_flat: "56.97 to 99.34" }), expect.objectContaining({ prep: "SJ-silencer-1", across_flat: "108.91 to 114.91" })]));
  expect(reported("Preps that moved")).toEqual([]);
  expect(openingIn(model, "example-hollow-metal").opening.wall.thicknessMm).toBe(190);
  expect(partsOf(model)).toHaveLength(28);
  const view = Object.values(model.elements).find((e) => e.kind === "view" && e.name === "Cut list, EX-HM7");
  if (view?.kind !== "view" || !view.props?.scheduleV2) throw new Error("No cut list");
  const rows = openScheduleWithFallback(model, view.props.scheduleV2, { viewId: view.id, revision: model.revision }).rows();
  const cells = (heading: RegExp) => Array.from<unknown>(rows.values.get(rows.columns.find((c) => heading.test(c.heading))?.id ?? "")?.values ?? []);
  expect(cells(/mark/i)).toEqual(["A1", "A2", "HD", "HJ", "P1", "P2", "P3", "S1", "S2", "SJ"].map((tail) => `EX-HM7-${tail}`));
  expect(rows.rowElementIds?.map((ids) => ids.length)).toEqual([8, 2, 1, 1, 3, 1, 1, 6, 2, 1]);
  expect([cells(/width/i)[3], cells(/length/i)[3]]).toEqual([361.75, 2197]);
});

it("runs the example with other inputs", async () => {
  const { output, model } = await exec(empty(), frameExample, { hand: "RHR", wall: 0.15, changed_wall: 0.15, face: 0.06 });
  expect(openingIn(model, "example-hollow-metal")).toMatchObject({ h: -1, size: { depth: 180, frameWidth: 1041 }, opening: { hand: "RHR", profile: { faceMm: 60 } } });
  expect(output.report?.[0]?.label).toBe("One change, a 150 mm wall to 150 mm");
});

it.each(["hollow metal frame", "door frame shop drawing", "flat blank bend allowance"])("is found by asking for: %s", (query) => {
  expect(searchReference(query, 5).map((hit) => hit.name)).toContain("building.hollowMetalFrame");
});
