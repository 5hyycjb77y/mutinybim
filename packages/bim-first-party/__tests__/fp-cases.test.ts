/** @jest-environment node */
import { asRevision, builtinFormTemplate, canonicalJson, contentDigestOfSync, evaluateFormSchedule, readModelSnapshot, utf8Bytes, type ModelState } from "@permitzip/bim-kernel";
import { PACK_READ_POINT, PackSet, WHOLE_MODEL_READ_SCOPE as whole } from "@permitzip/bim-kernel/packs";
import { FIRST_PARTY_ADDONS } from "../src/index";
import type { compareWetCases } from "../src/fp-cases";
import { readTree } from "../src/fp-schedule";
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

type Result = ReturnType<typeof compareWetCases>;
const pack = PackSet.create(FIRST_PARTY_ADDONS).rowsByPack(PACK_READ_POINT).flatMap(p => p.rows).find(r => r.id === "fire_protection.compare_cases")!;
const compare = (m: ModelState, cases: unknown, more: object = {}, scope: Parameters<typeof pack.run>[2] = whole) =>
  pack.run(m, { systemId: "s", cases, ...more }, scope);
const raise = (minimumPsi: number, label = "Raised", typeId = "QA-2-type") => ({ label, minimums: [{ typeId, minimumPsi }] });

function rowsOf(m: ModelState, cases: unknown, more: object = {}) {
  const result = compare(m, cases, more) as Result | { refused: string };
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
  let rows: ReturnType<typeof rowsOf> = [];
  expect(wholeModelsWritten(() => { rows = rowsOf(before, [raise(15), raise(15, "Near", "QA-1-type")]); })).toBe(3);
  expect(rows.map(r => r.label)).toEqual(["As modeled", "Raised", "Near"]);
  const a = run(before) as ReturnType<typeof solved>["report"], b = readTree(after, "s");
  const first = solved(rows[0]), second = solved(rows[1]);
  expect(first).toEqual({ label: "As modeled", report: a, delta: null, sensitivity: null, withheld: null });
  expect(second.report).toMatchObject({ entryPsi: b.entryPsi, totalGpm: b.totalGpm, rows: b.rows, revision: before.revision });
  expect(second.delta).toEqual({
    entryPsi: b.entryPsi - a.entryPsi, totalGpm: b.totalGpm - a.totalGpm,
    availablePsi: b.audit.supplyCurve!.availablePsi! - a.audit.supplyCurve!.availablePsi!,
    marginPsi: b.audit.supplyCurve!.marginPsi! - a.audit.supplyCurve!.marginPsi!, governingChanged: false,
  });
  expect(second.delta!.entryPsi).toBeGreaterThan(0);
  expect(solved(rows[2]).delta).toMatchObject({ governingChanged: true });
  expect(second.sensitivity).toMatchObject({ headId: "QA-2", typeId: "QA-2-type", fromPsi: 7, toPsi: 15 });
  expect(second.sensitivity!.marginPsiPerPsi! * 8).toBeCloseTo(second.delta!.marginPsi!, 10);
  expect(new Set(rows.map(r => solved(r).report.receipt.snapshotDigest)).size).toBe(3);
  expect(canonicalJson(before)).toBe(untouched);
});

test("a request that isn't plain, or a model that isn't whole, refuses before any case is solved", () => {
  const model = supplied();
  let touched = 0;
  const touch = <T,>(value: T) => { touched++; return value; };
  const good = raise(9);
  const hole = [good, raise(10, "Later")];
  Reflect.deleteProperty(hole, 0);
  const getter = [good];
  Object.defineProperty(getter, 1, { enumerable: true, configurable: true, get: () => touch(raise(10, "Later")) });
  const lists: unknown[] = [
    hole, getter, Object.assign([good], { note: "stray" }), [], {}, null, [good, null], [good, [good]],
    [good, { get label() { return touch("Later"); }, minimums: good.minimums }],
    [{ ...good, hazenC: 150 }], [raise(0)], [{ label: "None", minimums: [] }], Array.from({ length: 13 }, (_, i) => raise(9, "Case " + i)),
  ];
  expect(wholeModelsWritten(() => {
    for (const cases of lists) expect(compare(model, cases)).toEqual({ refused: expect.any(String) });
    expect(compare(model, [good], { snapshotDigest: "md5:abc" })).toEqual({ refused: expect.any(String) });
    expect(compare({ ...model, partialRead: true }, [good])).toEqual({ refused: expect.stringContaining("INCOMPLETE_SCOPE") });
    expect(compare(model, [good], {}, { complete: false, holdsAll: () => true })).toEqual({ refused: expect.stringContaining("INCOMPLETE_SCOPE") });
  })).toBe(0);
  expect(touched).toBe(0);
});

test("the digest of an earlier answer refuses a model that has changed since", () => {
  const model = supplied();
  const first = compare(model, [raise(15)]) as Result;
  const { snapshotDigest } = first;
  expect(snapshotDigest).toBe(pin(model).snapshotDigest);
  expect(compare(readModelSnapshot(canonicalJson(model), "again"), [raise(15)], { snapshotDigest })).toEqual(first);
  const sha384 = contentDigestOfSync(utf8Bytes(canonicalJson(model)), "sha384");
  expect(solved(rowsOf(model, [raise(15)], { snapshotDigest: sha384 })[0]).report.receipt.snapshotDigest).toBe(sha384);
  // Same revision, another minimum.
  expect(compare({ ...saved(model, 9), revision: model.revision }, [raise(15)], { snapshotDigest })).toEqual({ refused: expect.stringContaining("STALE_SNAPSHOT") });
});

test("a case that can't be built refuses its own row and leaves the others", () => {
  const model = supplied();
  const rows = rowsOf(model, [
    raise(9, "Pipe", "fp-s1"), raise(15), raise(9, "None", "absent"),
    { label: "Twice", minimums: [...raise(9).minimums, ...raise(10).minimums] },
    raise(15, " raised "), raise(15, "as MODELED"), raise(15, "Two\nlines"),
  ]);
  expect(rows.map(r => [r.label, "refused" in r ? r.refused.split(" ")[0] : null])).toEqual([
    ["As modeled", null], ["Pipe", "OUTLET_TYPE"], ["Raised", null], ["None", "OUTLET_TYPE"], ["Twice", "OUTLET_TYPE"],
    ["raised", "DUPLICATE_CASE"], ["as MODELED", "DUPLICATE_CASE"], ["Case 7", "INVALID_LABEL"],
  ]);
  for (const row of rows) if ("refused" in row) expect(Object.keys(row).sort()).toEqual(["label", "refused"]);
  expect([rows[0], rows[2]]).toEqual(rowsOf(model, [raise(15)]));
});

test("a shared type or a second change prints its totals without a slope", () => {
  const shared = sharedType(supplied()), base = supplied();
  // Another sprinkler of the type that this system doesn't feed still moves with it.
  const spare = { ...base, elements: { ...base.elements, spare: { ...base.elements["QA-2"], id: "spare", links: {} } } } as unknown as ModelState;
  for (const [model, tried, why] of [
    [shared, raise(9, "Shared", "QA-1-type"), "SHARED_TYPE"],
    [spare, raise(15), "SHARED_TYPE"],
    [base, { label: "Both", minimums: [...raise(15).minimums, ...raise(9, "", "QA-1-type").minimums] }, "SEVERAL_CHANGES"],
    [base, raise(7), "NO_MINIMUM_CHANGED"],
  ] as const) {
    const row = solved(rowsOf(model, [tried])[1]);
    expect(row).toMatchObject({ sensitivity: null, withheld: why });
    expect(row.delta).not.toBeNull();
  }
  expect(solved(rowsOf(shared, [raise(9, "Shared", "QA-1-type")])[1]).report.audit.outlets.map(h => h.minimumPsi)).toEqual([9, 9]);
});

test("a refused reference is not replaced by the next case", () => {
  const rows = rowsOf(saved(supplied(), 1e300), [raise(7, "Same"), raise(15)]);
  expect(rows[0]).toHaveProperty("refused");
  for (const row of rows.slice(1)) expect(solved(row)).toMatchObject({ delta: null, sensitivity: null, withheld: "BASELINE_REFUSED" });
});

test("demand past the tested flow leaves the margin unknown in the row, the change and the slope", () => {
  const demand = readTree(supplied(), "s").totalGpm;
  const row = solved(rowsOf(supplied(demand + 1), [raise(20)])[1]);
  expect(row.report.audit.supplyCurve).toMatchObject({ status: "above_range", marginPsi: null });
  expect(row.delta).toMatchObject({ availablePsi: null, marginPsi: null, entryPsi: expect.any(Number) });
  expect(row.sensitivity).toMatchObject({ marginPsiPerPsi: null, entryPsiPerPsi: expect.any(Number) });
});

test("the solver's last digits are no change, and a step of a ten-millionth of a psi still is one", () => {
  // QA-2 governs, so one more psi at QA-1 moves nothing.
  const slack = solved(rowsOf(saved(supplied(), 12), [raise(8, "Slack", "QA-1-type")])[1]);
  expect(slack.delta).toEqual({ entryPsi: 0, totalGpm: 0, availablePsi: 0, marginPsi: 0, governingChanged: false });
  expect(slack.sensitivity).toMatchObject({ headId: "QA-1", entryPsiPerPsi: 0, gpmPerPsi: 0, marginPsiPerPsi: 0 });

  const model = supplied(), [, small, psi, lost] = rowsOf(model, [raise(7 + 1e-7, "Small"), raise(7.001, "Larger"), raise(7 + 1e-12, "Lost")]).map(solved);
  expect(small!.delta!.entryPsi).toBeGreaterThan(1.5e-7);
  expect(small!.delta!.totalGpm).toBeGreaterThan(0);
  for (const slope of ["entryPsiPerPsi", "gpmPerPsi", "marginPsiPerPsi"] as const)
    expect(small!.sensitivity![slope]! / psi!.sensitivity![slope]!).toBeCloseTo(1, 3);
  // A governing sprinkler can't have a slope of zero. This step is just too small to measure.
  expect(lost).toMatchObject({ delta: { entryPsi: 0, totalGpm: 0 }, sensitivity: null, withheld: "OUT_OF_RANGE" });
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
  expect(shown.notes.join(" ")).toContain(pin(model).snapshotDigest.slice(0, 23));
  expect(form(sharedType(model)).grid.rows.map(r => r.at(-1))).toEqual(["-", "NO"]);
  expect(form(fixture(0)).grid.rows.map(r => r[7])).toEqual(["Unknown", "Unknown", "Unknown"]);
  expect(form({ ...model, partialRead: true }).problem).toContain("INCOMPLETE_SCOPE");
  const metric = form(apply(model, { type: "set_model_unit_system", expected: "imperial", unitSystem: "metric" }));
  expect(metric.grid.headings).toEqual(expect.arrayContaining(["Entry kPa", "Change kPa", "Change L/s", "Supply margin kPa"]));
  expect(form({ ...model, revision: asRevision(model.revision + 1) }).notes.join(" ")).toContain("rev " + (model.revision + 1));
});
