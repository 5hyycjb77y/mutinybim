/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { elementsAabb, savedSliderStatus } from "@permitzip/bim-kernel";
import { SERVER_FEATURES } from "@permitzip/bim-sync";
import { measureIn } from "@permitzip/bim-units";
import { checkStraightMove, isMoveAnswerCurrent, linkedMoveBounds } from "@permitzip/bim-moves";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { Log, twoLevels } from "../../bim-kernel/__tests__/a13a-fixtures";
import roadShow from "../examples/road-show";
import { checks, defineScript, evaluateClashReport, runScript, sliceModel, straightMoveInput, units, type MoveCheckSpec } from "../src";

installFirstPartyAddOns();

test("a server without scripted part support refuses the kit", async () => {
  const log = twoLevels("legacy");
  const slice = sliceModel(log.head, { all: true }, [], []);
  await expect(runScript(roadShow, { slice, scriptHash: "sha256:road-show", values: { step: "build" } }))
    .rejects.toThrow(/older version/);
  expect(log.head.elements["tour-deck-1-1"]).toBeUndefined();
});

test("the editable stage reopens, parks its brace and invalidates lift evidence on undo", async () => {
  const log = twoLevels("tour");
  const slice = sliceModel(log.head, { all: true }, [], SERVER_FEATURES, {}, { moveLinkInventoryComplete: true });
  const output = await runScript(roadShow, { slice, scriptHash: "sha256:road-show", values: { step: "build" } });
  expect(output.report?.[0]?.value).toMatchObject({
    alignment: "aligned", braceTravel: "clear", lift: "blocked", contacts: ["tour-brace"],
  });
  if (output.kind !== "edits") throw Error("Expected native stage edits");
  for (const batch of output.batches) log.ok({ ...batch });
  const reopened = new Log(JSON.parse(JSON.stringify(log.head)));
  const parts = Object.values(reopened.head.elements).filter(e => e.kind === "part");
  expect(parts).toHaveLength(19);
  expect(parts.filter(p => p.typeId === "tour-type-deck")).toHaveLength(12);
  expect(parts.filter(p => p.typeId === "tour-type-tower")).toHaveLength(4);
  expect(savedSliderStatus(reopened.head, "tour-brace").state).toBe("aligned");

  // This fixture contains only the stage and two levels, with no linked models.
  const request: MoveCheckSpec = { partId: "tour-bar", kind: "slide", localAxis: [0, 0, 1], from: units.mm(0), to: units.mm(4020) };
  const lift = straightMoveInput(request);
  const check = () => checkStraightMove(reopened.head, lift, []);
  const verify = async (spec = request) => {
    const bounds = (id: string) => elementsAabb(reopened.head, [id], { solidOnly: true })!;
    const guide = bounds("tour-guide");
    expect(guide.min.x - bounds("tour-tower-WS").max.x).toBeCloseTo(27);
    expect(bounds("tour-brace").min.x - guide.max.x).toBeCloseTo(27);
    expect(-950 - guide.min.y).toBeCloseTo(175);
    expect(guide.max.y - 600).toBeCloseTo(175);
    expect(savedSliderStatus(reopened.head, "tour-brace").state).toBe("aligned");
    const clashes = evaluateClashReport(reopened.head, { scope: "all", detail: "full" });
    expect(clashes.by_severity).toMatchObject({ error: 0, warning: 12 });
    expect(clashes.not_checked ?? []).toEqual([]);
    const answer = await runScript(defineScript({
      kind: "layout", parameters: {}, reads: { all: true },
      async run(ctx) { ctx.report("lift", await checks.move(ctx, spec)); },
    }), {
      slice: sliceModel(reopened.head, { all: true }, [], SERVER_FEATURES, {}, { moveLinkInventoryComplete: true }),
      scriptHash: "sha256:lift", values: {},
    });
    const native = straightMoveInput(spec);
    expect(native.fromMm).toBe(measureIn(spec.from, "mm"));
    expect(native.toMm).toBe(measureIn(spec.to, "mm"));
    expect(answer.report?.[0]?.value).toEqual(checkStraightMove(reopened.head, native, []));
  };
  await verify();
  await verify({ ...request, from: units.mm(4020), to: units.mm(0.125) });
  const changed = straightMoveInput({ ...request, to: units.mm(4020.000001) });
  expect(isMoveAnswerCurrent(check(), checkStraightMove(reopened.head, changed, []))).toBe(false);
  expect(check().firstContactMm).toBeCloseTo(1630);
  const rehearse = (step: string, complete = true) => runScript(roadShow, {
    slice: sliceModel(reopened.head, { all: true }, [], SERVER_FEATURES, {}, complete ? { moveLinkInventoryComplete: true } : {}),
    scriptHash: "sha256:road-show", values: { step },
  });
  await expect(rehearse("backstage", false)).rejects.toThrow(/unproven/);
  const preview = await rehearse("backstage");
  if (preview.kind !== "edits") throw Error("Expected one parking edit");
  expect(preview.batches).toHaveLength(1);
  const commands = preview.batches.flatMap(b => b.commands).filter(c => c.type !== "record_determination");
  expect(commands).toEqual([{ type: "park_straight_slider", childId: "tour-brace", at: "Backstage" }]);
  expect(preview.report?.[0]?.value).toMatchObject({ parked: "Backstage", lift: "clear" });
  expect(check().state).toBe("blocked");
  const park = reopened.ok({ ...preview.batches[0]! });
  expect(await rehearse("check")).toMatchObject({ kind: "edits", steps: 0 });
  expect(await rehearse("backstage")).toMatchObject({ kind: "edits", steps: 0 });
  expect((await rehearse("transport")).report?.[0]?.value).toMatchObject({ parked: "Transport", lift: "blocked" });
  expect(reopened.head.elements["tour-brace"]).toMatchObject({ position: { x: 0, y: 600 } });
  const raised = check();
  await verify();
  expect(raised.state).toBe("clear");
  expect(checkStraightMove(reopened.head, lift, linkedMoveBounds([])).state).toBe("not-proven");
  reopened.ok({ type: "undo", revision: park.revision });
  await verify();
  expect(check().state).toBe("blocked");
  expect(isMoveAnswerCurrent(raised, check())).toBe(false);
  expect(reopened.head.elements["tour-bar"]).toMatchObject({ offsetMm: 1320 });
});
