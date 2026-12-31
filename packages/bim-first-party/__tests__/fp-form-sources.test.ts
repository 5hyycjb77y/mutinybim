/** @jest-environment node */
import { evaluateFormSchedule, formScheduleSupport, traceFormCell, type FormScheduleDef, type ModelState } from "@permitzip/bim-kernel";
import { FP_BALANCED, FP_LOSSES } from "../src/fp-balanced";
import { fpTeeCommand } from "../src/fp-tee";
import { readTree } from "../src/fp-schedule";
import { applyCommand as apply, fixture, run } from "./fp-fixture";

function definition(form: FormScheduleDef) {
  if (!form.template) throw Error("Missing native template");
  return { kind: form.kind, template: form.template, elementId: "s" };
}

function study(level = 0) {
  const base = fixture(level);
  const valve = apply(base, { type: "place_run_accessory", accessoryId: "v", segmentId: "fp-s1", atMm: 1000, family: "pipe.valve.study_gate", params: { valve_state: "open" } });
  const rated = apply(valve, { type: "set_fitting_coefficient", fittingId: "v", role: "body", c: 2, by: "Synthetic V1", at: "2026-01-01T00:00:00Z" });
  return apply(rated, fpTeeCommand(rated, "tee-b-f1", 0.35, 1.25, "Synthetic T1"));
}
const metric = (m: ModelState) => apply(m, { type: "set_model_unit_system", expected: "imperial", unitSystem: "metric" });

function source(m: ModelState, form: FormScheduleDef, ids: readonly string[], field: string) {
  const out = traceFormCell(m, definition(form), { ids, field });
  if ("refused" in out) throw Error(out.refused);
  return out.source;
}

test.each([FP_BALANCED, FP_LOSSES])("every $kind cell traces to the value it prints, in either unit system", form => {
  const us = study();
  for (const m of [us, metric(us)]) {
    const { grid, problem } = evaluateFormSchedule(m, definition(form));
    expect(problem).toBeNull();
    expect(grid.rows.length).toBeGreaterThan(1);
    const { receipt } = run(m) as { receipt: { snapshotDigest: string } };
    grid.rows.forEach((row, i) => formScheduleSupport.templateColumnKeys(definition(form)).forEach((field, j) => {
      const found = source(m, form, grid.rowIds[i]!, field!);
      expect(found.printed).toBe(row[j]);
      expect(found.basis).not.toBe("");
      expect(found.snapshot).toMatch(/^sha512:/);
      expect(found.snapshot).toHaveLength(receipt.snapshotDigest.length);
      for (const r of found.records) expect(m.elements[r.id]).toBeDefined();
    }));
  }
});

test("an outlet's value keeps the solver's number and unit, and the way from the entry", () => {
  const us = study(), si = metric(us);
  const { audit, rows } = readTree(us, "s");
  const head = audit.outlets.find(h => h.id === "QA-2")!;
  const ids = [head.id, rows[head.section]!.runId];
  for (const m of [us, si]) {
    expect(source(m, FP_BALANCED, ids, "flow")).toMatchObject({ value: head.flowGpm, unit: "gpm" });
    expect(source(m, FP_BALANCED, ids, "pressure")).toMatchObject({ value: head.outletPsi, unit: "psi" });
  }
  expect(source(si, FP_BALANCED, ids, "flow").printed).not.toBe(source(us, FP_BALANCED, ids, "flow").printed);
  const at = source(us, FP_BALANCED, ids, "loss");
  const chain: string[] = [];
  for (let i = head.section; i >= 0; i = audit.sections[i]!.parent) chain.unshift(audit.sections[i]!.runId);
  expect(chain.length).toBeGreaterThan(1);
  expect(at.path.map(p => p.id)).toEqual(chain);
  expect(at.records.map(r => r.id)).toEqual(expect.arrayContaining(["s", "QA-2", head.typeId, "v", "tee-b-f1"]));
});

test("a fitting's loss names its coefficient's source and its reference pipe", () => {
  const m = study();
  const { audit } = readTree(m, "s");
  const valve = audit.fittings![0]!, tee = audit.teeLosses!.find(t => t.role === "branch")!;
  expect(source(m, FP_LOSSES, ["v", "fp-s1"], "loss")).toMatchObject({ value: valve.psi, unit: "psi", cite: "Synthetic V1" });
  const branch = source(m, FP_LOSSES, [tee.id, tee.runId, tee.markerId], "factor");
  expect(branch).toMatchObject({ value: 1.25, unit: "1", cite: "Synthetic T1" });
  expect(branch.records.map(r => r.id)).toEqual(expect.arrayContaining([tee.id, tee.markerId, tee.runId]));
});

test.each([FP_BALANCED, FP_LOSSES])("a partial copy of the model traces no $kind cell", form => {
  const m = study();
  const row = evaluateFormSchedule(m, definition(form)).grid.rowIds[0]!;
  const field = form === FP_BALANCED ? "flow" : "loss";
  expect(source(m, form, row, field)).toBeDefined();
  expect(traceFormCell({ ...m, partialRead: true }, definition(form), { ids: row, field }))
    .toEqual({ refused: "INCOMPLETE_SCOPE Complete model and connections required" });
});
