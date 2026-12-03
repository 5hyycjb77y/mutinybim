/** @jest-environment node */
import { asRevision, catalogElementId, commandSchema, DEFAULT_SETTINGS, evaluateFormSchedule, executeCommand, withUpgradePolicy } from "@permitzip/bim-kernel";
import { CATALOG_ENTRY_POINT, FORM_SCHEDULE_POINT, PACK_READ_POINT, PackSet, withPackSet, type ModelState } from "@permitzip/bim-pack";
import { buildSecuritySchedules, SECURITY_PACK, type SecurityRecord } from "@permitzip/bim-pack-security";

const records = [
  { type: "security.device", id: "D", name: "Fixture indicator", openingId: "O", panelId: "P", point: "Q" },
  { type: "security.zone", id: "Z", name: "Zone sample" },
  { type: "security.opening", id: "O", name: "Opening sample", zoneId: "Z" },
  { type: "security.panel", id: "P", name: "Panel sample", supplyId: "S" },
  { type: "security.supply", id: "S", name: "Supply sample" },
] as const satisfies readonly SecurityRecord[];
const fresh = (): ModelState => ({
  modelId: "synthetic-security", revision: asRevision(0), elements: {}, connections: [], settings: DEFAULT_SETTINGS,
});
const enabled = PackSet.create([SECURITY_PACK]);

test("graph joins both tables by stable ids independent of insertion order", () => {
  const result = buildSecuritySchedules(records);
  expect(result.ok).toBe(true);
  expect(result.hardware).toEqual([{ device: "D", name: "Fixture indicator", opening: "O", zone: "Z" }]);
  expect(result.terminations).toEqual([{ device: "D", panel: "P", point: "Q", supply: "S" }]);
  expect(buildSecuritySchedules([...records].reverse())).toEqual(result);
});

test("incomplete or ambiguous graphs give counts and withhold tables", () => {
  for (const [candidate, expected] of [
    [[...records, records[4]], { duplicateIds: 1 }],
    [records.filter(x => x.id !== "S"), { missingReferences: 1 }],
    [[...records.slice(1), { ...records[0], openingId: "Z" }], { wrongKindReferences: 1 }],
    [[...records, { ...records[0], id: "E" }], { conflictingPoints: 1 }],
    [[{ type: "security.device", id: "X" }], { invalidRecords: 1 }],
  ] as const) {
    expect(buildSecuritySchedules(candidate)).toMatchObject({ ok: false, diagnostics: expected, hardware: [], terminations: [] });
  }
});

test("the edit spine creates the synthetic inventory atomically and both native forms read it", () => {
  withPackSet(enabled, () => withUpgradePolicy(() => true, () => {
    const blank = fresh();
    const raw = { type: "batch_edits", commands: records.map(entry => ({ type: "save_catalog_entry", entry })) };
    const result = executeCommand(blank, commandSchema.parse(raw));
    if (!result.ok) throw new Error(result.error.message);
    expect(Object.keys(blank.elements)).toHaveLength(0);
    const model = result.model;
    expect(commandSchema.safeParse({ type: "save_catalog_entry", entry: { ...records[4], extra: true } }).success).toBe(false);
    const kinds = enabled.items(CATALOG_ENTRY_POINT).filter(row => row.type.startsWith("security."));
    expect(kinds).toHaveLength(5);
    expect(buildSecuritySchedules([{ ...records[0], futureAnnotation: true }, ...records.slice(1)])).toEqual(buildSecuritySchedules(records));
    const rename = executeCommand(model, commandSchema.parse({
      type: "save_catalog_entry", replaces: "O", entry: { ...records[2], id: "O2" },
    }));
    if (!rename.ok) throw new Error(rename.error.message);
    const deleted = executeCommand(model, commandSchema.parse({ type: "delete_catalog_entry", entryType: "security.zone", name: "Z" }));
    expect(deleted.ok).toBe(false);
    const read = enabled.items(PACK_READ_POINT).find(x => x.id === "security.schedules")!;
    expect(read.run(model, {})).toEqual(buildSecuritySchedules(records));
    expect(read.run(rename.model, {})).toMatchObject({ ok: true, hardware: [{ opening: "O2" }] });
    for (const [kind, cells] of [
      ["security.hardware", ["D", "Fixture indicator", "O", "Z"]],
      ["security.terminations", ["P", "Q", "D", "S"]],
    ] as const) {
      const template = enabled.items(FORM_SCHEDULE_POINT).find(x => x.kind === kind)?.template;
      if (!template) throw new Error("Missing native form template");
      const form = evaluateFormSchedule(model, { kind, template });
      expect(form.problem).toBeNull();
      expect(form.grid.rows).toEqual([cells]);
      expect(form.grid.rowIds).toEqual([[catalogElementId("security.device", "D")]]);
    }
  }));
  expect(PackSet.create([]).items(FORM_SCHEDULE_POINT).some(x => x.kind.startsWith("security."))).toBe(false);
});
