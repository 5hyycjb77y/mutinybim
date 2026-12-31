/** @jest-environment node */
import { evaluateFormSchedule, formScheduleSupport, traceFormCell, type FormScheduleDef, type ModelState } from "@permitzip/bim-kernel";
import { FP_BALANCED, FP_LOSSES } from "../src/fp-balanced";
import { fpTeeCommand } from "../src/fp-tee";
import { readTree } from "../src/fp-schedule";
import { applyCommand as apply, fixture, run } from "./fp-fixture";
import { wetMain } from "./fp-route-fixture";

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
  expect(at.paths).toEqual([{ to: head.id, steps: chain.map(id => expect.objectContaining({ id })) }]);
  expect(at.records.map(r => r.id)).toEqual(expect.arrayContaining(["s", "QA-2", head.typeId, "v", "tee-b-f1"]));
});

/** H0 at the end of the main governs. H1 and H2 don't. */
const uneven = () => wetMain(0, 9000, [{ at: 3000, side: 2000 }, { at: 6000, side: 2000 }]);
const rowOf = (m: ModelState, head: string) => evaluateFormSchedule(m, definition(FP_BALANCED)).grid.rowIds.find(ids => ids[0] === head)!;
const ids = (from: readonly { id: string }[]) => from.map(r => r.id);
/** The same model with one outlet type asking for another minimum. */
function withMinimum(m: ModelState, typeId: string, psi: number): ModelState {
  const type = m.elements[typeId];
  if (type?.kind !== "part_type" || typeof type.definition.typeValues.fp_min_psi !== "number") throw Error("Missing rated type " + typeId);
  const definition = { ...type.definition, typeValues: { ...type.definition.typeValues, fp_min_psi: psi } };
  return { ...m, elements: { ...m.elements, [typeId]: { ...type, definition } } };
}

test.each(["H0", "H1", "H2"])("the entry pressure in row %s traces to the outlet that sets it, and its path", head => {
  const m = uneven();
  expect(readTree(m, "s").audit.criticalPaths.map(p => p.headId)).toEqual(["H0"]);
  const entry = source(m, FP_BALANCED, rowOf(m, head), "entry");
  expect(ids(entry.records).slice(0, 3)).toEqual(["s", "H0", "H0-type"]);
  expect(ids(entry.records)).not.toEqual(expect.arrayContaining([expect.stringMatching(/^H[12]/)]));
  expect(entry.records[1]!.role).toMatch(/sets the entry pressure/);
  expect(entry.paths.map(p => [p.to, ids(p.steps)])).toEqual([["H0", ["main-s1", "main-s1", "main-s1"]]]);
  expect(entry.basis).toMatch(/H0/);
});

test("only the minimum of a named outlet type moves the entry pressure, until another outlet governs", () => {
  const m = uneven(), row = rowOf(m, "H1");
  const entry = source(m, FP_BALANCED, row, "entry"), was = Number(entry.value);
  for (const h of readTree(m, "s").audit.outlets) {
    const named = ids(entry.records).includes(h.typeId);
    expect(named).toBe(h.id === "H0");
    // Another outlet can ask for more, up to its margin, before it is the one that sets the entry pressure.
    const within = source(withMinimum(m, h.typeId, h.minimumPsi + (named ? 0.3 : h.marginPsi / 2)), FP_BALANCED, row, "entry");
    if (named) expect(within.value).toBeGreaterThan(was + 0.1);
    else expect(within.value).toBeCloseTo(was, 9);
    expect(within.paths.map(p => p.to)).toEqual(["H0"]);
    if (named) continue;
    const past = source(withMinimum(m, h.typeId, h.minimumPsi + h.marginPsi + 0.3), FP_BALANCED, row, "entry");
    expect(past.value).toBeGreaterThan(was + 0.1);
    expect(past.paths.map(p => p.to)).toEqual([h.id]);
    expect(ids(past.records)).toEqual(expect.arrayContaining([h.id, h.typeId]));
    expect(ids(past.records)).not.toContain("H0");
  }
});

test("tied outlets are all named, each with its own path", () => {
  const m = wetMain(0, 6000, [{ at: 3000, side: 3000 }]);
  const entry = source(m, FP_BALANCED, rowOf(m, "H1"), "entry");
  expect(ids(entry.records)).toEqual(expect.arrayContaining(["H0", "H0-type", "H1", "H1-type"]));
  expect(entry.paths.map(p => [p.to, ids(p.steps)])).toEqual([["H0", ["main-s1", "main-s1"]], ["H1", ["main-s1", "arm1-s1"]]]);
  expect(entry.basis).toMatch(/H0 and H1 set it/);
});

test.each(["H0", "H1"])("the total flow in row %s traces to every outlet it adds, and to no one path", head => {
  const m = uneven(), { audit } = readTree(m, "s");
  const total = source(m, FP_BALANCED, rowOf(m, head), "total");
  expect(ids(total.records)).toEqual(expect.arrayContaining(["H0", "H0-type", "H1", "H1-type", "H2", "H2-type"]));
  expect(total.paths).toEqual([]);
  expect(total.basis).toMatch(/all 3 outlet flows/i);
  expect(audit.outlets.reduce((sum, h) => sum + h.flowGpm, 0)).toBeCloseTo(Number(total.value), 6);
});

test("a solved value of another outlet names its own path, and what sets the pressure behind it", () => {
  const m = uneven();
  for (const field of ["flow", "pressure", "margin", "loss"]) {
    const at = source(m, FP_BALANCED, rowOf(m, "H1"), field);
    expect(at.paths.map(p => [p.to, ids(p.steps)])).toEqual([["H1", ["main-s1", "arm1-s1"]]]);
    expect(at.records.find(r => r.id === "H0")?.role).toMatch(/sets the entry pressure/);
    expect(ids(at.records)).toEqual(expect.arrayContaining(["s", "H1", "H1-type", "H0-type"]));
  }
});

test("a stored value names only the records that hold it", () => {
  const m = uneven(), row = rowOf(m, "H1");
  expect(source(m, FP_BALANCED, row, "head")).toMatchObject({ paths: [], records: [{ id: "H1" }] });
  const minimum = source(m, FP_BALANCED, row, "minimum");
  expect([ids(minimum.records), minimum.paths]).toEqual([["H1", "H1-type"], []]);
  const s = study(), factor = source(s, FP_LOSSES, ["v", "fp-s1"], "factor");
  expect([ids(factor.records), factor.paths]).toEqual([["v"], []]);
});

test("a metric cell gives the unrounded number in its own unit, and the solved one", () => {
  const us = study(), si = metric(us);
  const { grid } = evaluateFormSchedule(si, definition(FP_BALANCED));
  const flow = source(si, FP_BALANCED, grid.rowIds[0]!, "flow");
  expect(flow.unit).toBe("gpm");
  expect(flow.shown?.unit).toBe("L/s");
  expect(flow.shown?.value.toFixed(3)).toBe(flow.printed);
  expect(source(si, FP_BALANCED, grid.rowIds[0]!, "entry").shown?.unit).toBe("kPa");
  expect(source(us, FP_BALANCED, grid.rowIds[0]!, "flow").shown).toBeUndefined();
  expect(source(si, FP_LOSSES, ["v", "fp-s1"], "bore").shown?.unit).toBe("mm");
  expect(source(si, FP_LOSSES, ["v", "fp-s1"], "factor").shown).toBeUndefined();
});

test("a fitting's loss names its coefficient's source and its reference pipe", () => {
  const m = study();
  const { audit } = readTree(m, "s");
  const valve = audit.fittings![0]!, tee = audit.teeLosses!.find(t => t.role === "branch")!;
  expect(source(m, FP_LOSSES, ["v", "fp-s1"], "loss")).toMatchObject({ value: valve.psi, unit: "psi", cite: "Synthetic V1" });
  const branch = source(m, FP_LOSSES, [tee.id, tee.runId, tee.markerId], "factor");
  expect(source(m, FP_LOSSES, ["v", "fp-s1"], "loss").paths).toMatchObject([{ to: "fp-s1" }]);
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
