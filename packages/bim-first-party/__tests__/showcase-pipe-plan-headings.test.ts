// SPDX-License-Identifier: Apache-2.0
/** @jest-environment node */
import { buildSheetSceneFor, sceneToSvg, sheetProof, scheduleV2Paper, validateModel, type ModelState } from "@permitzip/bim-kernel";
import { createShowcaseDemoModel } from "../src/seed";
import { validateScheduleDefinition } from "@permitzip/bim-kernel/schedules";
import { EXCLUDE_SHOWCASE_STUDIES, SHOWCASE_STUDY_GROUPS, isShowcaseStudyGroup } from "../src/seed/showcase-takeoff";
import { PIPE_PLAN_HEADINGS_GROUP, PIPE_PLAN_HEADINGS_SYSTEM } from "../src/seed/showcase-pipe-plan-headings";

let model: ModelState;
beforeAll(() => { model = createShowcaseDemoModel("showcase-pipe-plan-headings"); }, 300_000);

it("keeps the actual native skewed segments valid at the saved working angle", () => {
  expect(model.elements[PIPE_PLAN_HEADINGS_SYSTEM]).toMatchObject({ design: { pipe: { planHeadings: "any" } } });
  expect(model.elements["sheet-p140"]).toMatchObject({ kind: "sheet", number: "P-140" });
  for (const i of [1, 2, 3]) expect(model.elements[`p140-spoke-${i}-s1`]).toMatchObject({ kind: "run_segment", systemId: PIPE_PLAN_HEADINGS_SYSTEM, groupId: PIPE_PLAN_HEADINGS_GROUP });
  expect(isShowcaseStudyGroup(PIPE_PLAN_HEADINGS_GROUP)).toBe(true);
  expect(validateModel(model).filter((issue) => issue.elementIds.some((id) => String(id).startsWith("p140-")))).toEqual([]);
});

it("prints the measured headings with no title overflow or drawing interference", () => {
  const scene = buildSheetSceneFor(model, "sheet-p140", { projectName: "Showcase" });
  expect(scene.titleBlockFits?.find((f) => f.field === "sheet_title")).toBeUndefined();
  const svg = sceneToSvg(scene);
  for (const label of ["10 DEG", "15 DEG", "21.3 DEG", "SKEWED PIPE HEADINGS"]) expect(svg).toContain(label);
  expect(Object.values(sheetProof(model, "sheet-p140").counts).every((n) => n === 0)).toBe(true);
});

it("keeps every isolated study group in the bounded campus filter and opens all three campus schedules", () => {
  const all = [...new Set(SHOWCASE_STUDY_GROUPS)];
  expect(all).toContain(PIPE_PLAN_HEADINGS_GROUP);
  expect(EXCLUDE_SHOWCASE_STUDIES.flatMap(f => f.value)).toEqual(all);
  expect(EXCLUDE_SHOWCASE_STUDIES.every(f => f.op === "not_in" && f.value.length <= 100)).toBe(true);
  for (const id of ["view-sched-walls", "view-sched-campus-takeoff", "view-quantity-handoff"]) {
    const view = model.elements[id];
    if (view?.kind !== "view" || !view.props?.scheduleV2) throw new Error(`Missing campus schedule ${id}`);
    const def = view.props.scheduleV2;
    expect(validateScheduleDefinition(model, def, { viewId: id, revision: model.revision })).toEqual([]);
    const paper = scheduleV2Paper(model, def);
    if (paper.kind !== "list") throw new Error(`Expected list schedule ${id}`);
    const measured = paper.table.evaluated.elementIds.flat();
    expect(measured.length).toBeGreaterThan(0);
    if (id !== "view-sched-walls") expect(measured).toContain("rtu-1");
    expect(measured.filter(member => member.startsWith("p140-"))).toEqual([]);
  }
});
