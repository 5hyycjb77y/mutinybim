/** @jest-environment node */
import { asRevision, builtinFormTemplate, canonicalJson, evaluateFormSchedule, readModelSnapshot, type ModelState } from "@permitzip/bim-kernel";
import { PACK_READ_POINT, PackSet, WHOLE_MODEL_READ_SCOPE as whole } from "@permitzip/bim-kernel/packs";
import { FIRST_PARTY_ADDONS } from "../src/index";
import { compareWetCases, withMinimums, type WetCase } from "../src/fp-cases";
import { liveStudy, readTree } from "../src/fp-schedule";
import { fpSupplyCommand } from "../src/fp-supply";
import { fpTeeCommand } from "../src/fp-tee";
import { applyCommand as apply, fixture, pin, run } from "./fp-fixture";

function supplied(residualGpm = 100): ModelState {
  const m = fixture(0);
  const tee = apply(m, fpTeeCommand(m, "tee-b-f1", 0.35, 1.25, "Synthetic T1"));
  return apply(tee, fpSupplyCommand(tee, "s", { staticPsi: 80, residualPsi: 40, residualGpm, source: "Synthetic A" }));
}

/** The same edit a person saves: the type's version and the revision move with it. */
const saved = (m: ModelState, minimumPsi: number, typeId = "QA-2-type") =>
  apply(m, { type: "set_parameters", id: typeId.slice(0, -5), scope: "type", values: { fp_min_psi: minimumPsi } });

/** Both sprinklers on one type, the second turned to face its pipe. */
function sharedType(m: ModelState): ModelState {
  const head = m.elements["QA-2"], type = m.elements["QA-1-type"];
  if (head?.kind !== "part" || !type) throw Error("Missing fixture head");
  const { ["QA-2-type"]: _unused, ...elements } = m.elements;
  return { ...m, elements: { ...elements, "QA-2": { ...head, typeId: type.id, rotationDeg: 90 } } } as ModelState;
}

function rowsOf(cases: readonly WetCase[], systemId = "s") {
  const result = compareWetCases(systemId, cases);
  if ("refused" in result) throw Error(result.refused);
  return result.rows;
}

/** How many times `act` writes out a whole model, which is what a digest costs. */
function wholeModelsWritten(act: () => void): number {
  const write = jest.spyOn(JSON, "stringify");
  act();
  const count = write.mock.calls.filter(([value]) => value !== null && typeof value === "object" && "elements" in value && "settings" in value).length;
  write.mockRestore();
  return count;
}

function solved(row: ReturnType<typeof rowsOf>[number] | undefined) {
  if (!row || !("report" in row)) throw Error(row ? row.refused : "Missing row");
  return row;
}

test("a changed minimum matches two direct reads, and the slope is one sprinkler's", () => {
  const before = supplied(), after = saved(before, 15);
  const untouched = canonicalJson(before);
  const rows = rowsOf([{ label: "Now", model: before }, { label: "Raised", model: after }]);
  const [a, b] = [run(before), run(after)] as ReturnType<typeof liveStudy>[];
  const first = solved(rows[0]), second = solved(rows[1]);
  expect(first.report).toEqual(a);
  expect(second.report).toEqual(b);
  expect(first.delta).toBeNull();
  expect(second.delta).toEqual({
    entryPsi: b!.entryPsi - a!.entryPsi, totalGpm: b!.totalGpm - a!.totalGpm,
    availablePsi: b!.audit.supplyCurve!.availablePsi! - a!.audit.supplyCurve!.availablePsi!,
    marginPsi: b!.audit.supplyCurve!.marginPsi! - a!.audit.supplyCurve!.marginPsi!, governingChanged: false,
  });
  expect(second.delta!.entryPsi).toBeGreaterThan(0);
  expect(solved(rowsOf([{ label: "Now", model: before }, { label: "Near", model: saved(before, 15, "QA-1-type") }])[1]).delta).toMatchObject({ governingChanged: true });
  expect(second.sensitivity).toMatchObject({ headId: "QA-2", fromPsi: 7, toPsi: 15 });
  expect(second.sensitivity!.marginPsiPerPsi! * 8).toBeCloseTo(second.delta!.marginPsi!, 10);
  expect(canonicalJson(before)).toBe(untouched);
});

test("holes, getters and stray fields refuse the whole list before any case is solved", () => {
  const model = supplied();
  let touched = 0;
  const touch = <T,>(value: T) => { touched++; return value; };
  const good = { label: "Now", model };
  const hole = [good, good];
  Reflect.deleteProperty(hole, 1);
  const outer = [good];
  Object.defineProperty(outer, 1, { enumerable: true, configurable: true, get: () => touch(good) });
  const head = model.elements["QA-2"]!;
  const lists: unknown[] = [
    hole, outer, Object.assign([good], { note: "stray" }), [], {}, null,
    [good, null], [good, [good]], [good, { label: "Extra", model, extra: 1 }],
    [good, { get label() { return touch("Later"); }, model }],
    [good, { label: "Later", get model() { return touch(model); } }],
    [good, { label: "Later", model: { ...model, get connections() { return touch(model.connections); } } }],
    [good, { label: "Later", model: { ...model, elements: { ...model.elements, "QA-2": { ...head, get mark() { return touch("QA-2"); } } } } }],
    [good, { label: "Later", model: { ...model, settings: { ...model.settings, toJSON: () => touch({}) } } }],
  ];
  let answers: unknown[] = [];
  expect(wholeModelsWritten(() => { answers = lists.map(list => compareWetCases("s", list as WetCase[])); })).toBe(0);
  expect(answers).toEqual(lists.map(() => ({ refused: expect.stringContaining("INVALID_CASES") })));
  expect(touched).toBe(0);
});

test("a stale digest, a partial model, another model and a repeated label each refuse only their own row", () => {
  const model = supplied(), changed = saved(model, 15);
  const digest = pin(model).snapshotDigest;
  const cut: Partial<ModelState> = { ...model };
  Reflect.deleteProperty(cut, "connections");
  const rows = rowsOf([
    { label: "Now", model, expectedSnapshotDigest: digest },
    { label: "Stale", model: { ...changed, revision: model.revision }, expectedSnapshotDigest: digest },
    { label: "Weak digest", model, expectedSnapshotDigest: "md5:abc" },
    { label: "Area", model: { ...model, partialRead: true } },
    { label: "Cut", model: cut as ModelState },
    { label: "Elsewhere", model: { ...changed, modelId: "other" } },
    { label: " now ", model: changed },
    { label: "", model },
    { label: "Reopened", model: readModelSnapshot(canonicalJson(model), "case"), expectedSnapshotDigest: digest },
  ]);
  expect(rows.map(r => "refused" in r ? r.refused.split(" ")[0] : r.withheld)).toEqual([
    null, "STALE_SNAPSHOT", "Invalid", "INCOMPLETE_SCOPE", "INCOMPLETE_SCOPE", "DIFFERENT_MODEL", "DUPLICATE_CASE", "INVALID_LABEL", "NO_MINIMUM_CHANGED",
  ]);
  for (const row of rows) if ("refused" in row) expect(Object.keys(row).sort()).toEqual(["label", "refused"]);
  expect(solved(rows[8]).report.receipt).toEqual(solved(rows[0]).report.receipt);
  expect(rowsOf([{ label: "No system", model }], "missing")[0]).toHaveProperty("refused");
});

test("a shared type or a second change prints its totals without a slope", () => {
  const before = sharedType(supplied());
  const shared = solved(rowsOf([{ label: "Now", model: before }, { label: "Raised", model: withMinimums(before, "s", [{ typeId: "QA-1-type", minimumPsi: 9 }]) }])[1]);
  expect(shared.report.audit.outlets.map(h => h.minimumPsi)).toEqual([9, 9]);
  expect(shared).toMatchObject({ sensitivity: null, withheld: "SHARED_TYPE", delta: { entryPsi: expect.any(Number) } });

  const base = supplied(), one = saved(base, 15);
  const relabelled = { ...one, elements: { ...one.elements, "QA-1": { ...one.elements["QA-1"], mark: "Moved" } } } as ModelState;
  // Another sprinkler of the type that this system doesn't feed still moves with it.
  const spare = (m: ModelState) => ({ ...m, elements: { ...m.elements, spare: { ...m.elements["QA-2"], id: "spare", links: {} } } }) as unknown as ModelState;
  for (const [label, from, to, why] of [
    ["two minimums", base, saved(one, 9, "QA-1-type"), "SEVERAL_CHANGES"],
    ["a mark as well", base, relabelled, "SEVERAL_CHANGES"],
    ["pipe C as well", base, apply(one, { type: "set_system_design", systemId: "s", design: { pipe: { hazenC: 100, frictionMethod: "hazen_williams" } } }), "SEVERAL_CHANGES"],
    ["a setting as well", base, { ...one, settings: { ...one.settings, projectNumber: "2" } } as ModelState, "SEVERAL_CHANGES"],
    ["a spare on the type", spare(base), spare(one), "SHARED_TYPE"],
  ] as const) {
    const row = solved(rowsOf([{ label: "Now", model: from }, { label, model: to }])[1]);
    expect(row).toMatchObject({ label, sensitivity: null, withheld: why });
    expect(row.delta).not.toBeNull();
  }
});

test("a refused reference is not replaced by the next case", () => {
  const model = supplied();
  const rows = rowsOf([{ label: "Now", model: { ...model, partialRead: true } }, { label: "Same", model }, { label: "Raised", model: saved(model, 15) }]);
  expect(rows[0]).toHaveProperty("refused");
  for (const row of rows.slice(1)) expect(solved(row)).toMatchObject({ delta: null, sensitivity: null, withheld: "BASELINE_REFUSED" });
});

test("demand past the tested flow leaves the margin unknown in the row, the change and the slope", () => {
  const demand = readTree(supplied(), "s").totalGpm;
  const model = supplied(demand + 1);
  const row = solved(rowsOf([{ label: "Now", model }, { label: "Raised", model: saved(model, 20) }])[1]);
  expect(row.report.audit.supplyCurve).toMatchObject({ status: "above_range", marginPsi: null });
  expect(row.delta).toMatchObject({ availablePsi: null, marginPsi: null, entryPsi: expect.any(Number) });
  expect(row.sensitivity).toMatchObject({ marginPsiPerPsi: null, entryPsiPerPsi: expect.any(Number) });
});

const read = PackSet.create(FIRST_PARTY_ADDONS).rowsByPack(PACK_READ_POINT).flatMap(p => p.rows).find(r => r.id === "fire_protection.compare_cases")!;
const raise = (minimumPsi: number, label = "Raised", typeId = "QA-2-type") => ({ label, minimums: [{ typeId, minimumPsi }] });

test("the read solves unsaved copies, digests each once and leaves the model alone", () => {
  const model = supplied(), untouched = canonicalJson(model);
  let result = { rows: [] as ReturnType<typeof rowsOf> };
  expect(wholeModelsWritten(() => {
    result = read.run(model, { systemId: "s", cases: [raise(15), raise(9, "Lower", "QA-1-type")] }, whole) as typeof result;
  })).toBe(3);
  expect(result.rows.map(r => r.label)).toEqual(["As modeled", "Raised", "Lower"]);
  const direct = readTree(saved(model, 15), "s");
  expect(solved(result.rows[1]).report).toMatchObject({ entryPsi: direct.entryPsi, totalGpm: direct.totalGpm, revision: model.revision });
  expect(solved(result.rows[1]).sensitivity).toMatchObject({ headId: "QA-2" });
  expect(new Set(result.rows.map(r => solved(r).report.receipt.snapshotDigest)).size).toBe(3);
  expect(canonicalJson(model)).toBe(untouched);
  for (const cases of [[], [raise(0)], [raise(9, "Pipe", "fp-s1")], [raise(9, "None", "absent")], [{ label: "Twice", minimums: [...raise(9).minimums, ...raise(10).minimums] }],
    [{ label: "Extra", minimums: raise(9).minimums, hazenC: 150 }], Array.from({ length: 13 }, (_, i) => raise(9, "Case " + i))])
    expect(read.run(model, { systemId: "s", cases }, whole)).toEqual({ refused: expect.any(String) });
  expect(read.run(model, { systemId: "s", cases: [raise(15)] })).toMatchObject({ refused: expect.stringContaining("INCOMPLETE_SCOPE") });
});

const kind = "fire_protection.minimum_cases";
const form = (m: ModelState) => evaluateFormSchedule(m, { kind, elementId: "s", template: builtinFormTemplate(kind) });

test("the live form prints the solved cases and says which rows are one sprinkler's", () => {
  const model = supplied();
  const shown = form(model);
  expect(shown.problem).toBeNull();
  const now = readTree(model, "s"), raised = readTree(saved(model, 8), "s");
  expect(shown.grid.rows).toHaveLength(3);
  expect(shown.grid.rows[0]?.slice(0, 4)).toEqual(["AS MODELED", "2", "-", now.entryPsi.toFixed(3)]);
  expect(shown.grid.rows[2]).toEqual(["QA-2-type", "1", "8.00", raised.entryPsi.toFixed(3), (raised.entryPsi - now.entryPsi).toFixed(3),
    raised.totalGpm.toFixed(3), (raised.totalGpm - now.totalGpm).toFixed(3), raised.audit.supplyCurve!.marginPsi!.toFixed(3),
    raised.audit.criticalPaths.map(p => p.headId).join(", "), "YES"]);
  // QA-2 governs, so one more psi at QA-1 is no change, not the solver's last digit.
  const slack = apply(model, { type: "set_parameters", id: "QA-2", scope: "type", values: { fp_min_psi: 12 } });
  expect(form(slack).grid.rows[1]?.slice(4, 7)).toEqual(["0.000", readTree(slack, "s").totalGpm.toFixed(3), "0.000"]);
  expect(shown.notes.join(" ")).toContain(liveStudy(model, "s").receipt.snapshotDigest.slice(0, 23));
  expect(form(sharedType(model)).grid.rows.map(r => r.at(-1))).toEqual(["-", "NO"]);
  expect(form(fixture(0)).grid.rows.map(r => r[7])).toEqual(["Unknown", "Unknown", "Unknown"]);
  expect(form({ ...model, partialRead: true }).problem).toContain("INCOMPLETE_SCOPE");
  const metric = form(apply(model, { type: "set_model_unit_system", expected: "imperial", unitSystem: "metric" }));
  expect(metric.grid.headings).toEqual(expect.arrayContaining(["Entry kPa", "Change kPa", "Change L/s", "Supply margin kPa"]));
  expect(form({ ...model, revision: asRevision(model.revision + 1) }).notes.join(" ")).toContain("rev " + (model.revision + 1));
});
