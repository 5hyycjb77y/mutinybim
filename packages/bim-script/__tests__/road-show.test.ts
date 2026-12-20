/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { savedSliderStatus } from "@permitzip/bim-kernel";
import { checkStraightMove, isMoveAnswerCurrent, linkedMoveBounds, type StraightMove } from "@permitzip/bim-moves";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { Log, twoLevels } from "../../bim-kernel/__tests__/a13a-fixtures";
import roadShow from "../examples/road-show";
import { runScript, sliceModel } from "../src";

installFirstPartyAddOns();

test("the editable stage reopens, parks its brace and invalidates lift evidence on undo", async () => {
  const log = twoLevels("tour");
  const slice = sliceModel(log.head, { all: true }, [], [], {}, { moveLinkInventoryComplete: true });
  const output = await runScript(roadShow, { slice, scriptHash: "sha256:road-show", values: { step: "build" } });
  expect(output.report?.[0]?.value).toMatchObject({
    alignment: "aligned", braceTravel: "clear", lift: "blocked", contacts: ["tour-brace"],
  });
  if (output.kind !== "edits") throw Error("Expected native stage edits");
  for (const batch of output.batches) for (const command of batch.commands) log.ok({ ...command });
  const reopened = new Log(JSON.parse(JSON.stringify(log.head)));
  const parts = Object.values(reopened.head.elements).filter(e => e.kind === "part");
  expect(parts).toHaveLength(19);
  expect(parts.filter(p => p.typeId === "tour-type-deck")).toHaveLength(12);
  expect(parts.filter(p => p.typeId === "tour-type-tower")).toHaveLength(4);
  expect(savedSliderStatus(reopened.head, "tour-brace").state).toBe("aligned");

  // This fixture contains only the stage and two levels, with no linked models.
  const lift: StraightMove = { partId: "tour-bar", kind: "slide", localAxis: [0, 0, 1], fromMm: 0, toMm: 4020 };
  const check = () => checkStraightMove(reopened.head, lift, []);
  expect(check().firstContactMm).toBeCloseTo(1630);
  const rehearse = (step: string, complete = true) => runScript(roadShow, {
    slice: sliceModel(reopened.head, { all: true }, [], [], {}, complete ? { moveLinkInventoryComplete: true } : {}),
    scriptHash: "sha256:road-show", values: { step },
  });
  await expect(rehearse("backstage", false)).rejects.toThrow(/unproven/);
  const preview = await rehearse("backstage");
  if (preview.kind !== "edits") throw Error("Expected one parking edit");
  const commands = preview.batches.flatMap(b => b.commands);
  expect(commands).toEqual([{ type: "park_straight_slider", childId: "tour-brace", at: "Backstage" }]);
  expect(preview.report?.[0]?.value).toMatchObject({ parked: "Backstage", lift: "clear" });
  expect(check().state).toBe("blocked");
  const park = reopened.ok({ ...commands[0]! });
  expect(await rehearse("check")).toMatchObject({ kind: "edits", steps: 0 });
  expect(await rehearse("backstage")).toMatchObject({ kind: "edits", steps: 0 });
  expect((await rehearse("transport")).report?.[0]?.value).toMatchObject({ parked: "Transport", lift: "blocked" });
  expect(reopened.head.elements["tour-brace"]).toMatchObject({ position: { x: 0, y: 600 } });
  const raised = check();
  expect(raised.state).toBe("clear");
  expect(checkStraightMove(reopened.head, lift, linkedMoveBounds([])).state).toBe("not-proven");
  reopened.ok({ type: "undo", revision: park.revision });
  expect(check().state).toBe("blocked");
  expect(isMoveAnswerCurrent(raised, check())).toBe(false);
  expect(reopened.head.elements["tour-bar"]).toMatchObject({ offsetMm: 1320 });
});
