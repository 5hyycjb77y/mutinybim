/** @jest-environment node */
// Batch 8: an optional clear-width deduction column on the exit table (README trade question 5). All values are
// made up; 37 mm matches no code.
import { runPackLint, withPackSet } from "@permitzip/bim-pack";
import { commandSchema, executeCommand, withUpgradePolicy, type BimElement, type ModelState, type Revision } from "@permitzip/bim-kernel";
import { DEFAULT_LINT_CONFIG, LintEngine, lintEdit } from "@permitzip/bim-lint";
import { OCCUPANT_LOAD_KEY, RULE_IDS, exitRow } from "../src";
import { TEST_EXIT_TABLE, saveExitTable, withDeduction } from "./fixtures/exit-table";
import { apply, door, emptyModel, level, openingsSet, refusal, saveSet, setValues, wall, withElement } from "./helpers/model";

const set = openingsSet();
const R = RULE_IDS;
const WIDTH = new Set<string>([R.exitClearWidth, R.exitNotChecked]);

/** One exit door D-1 for 60 occupants (row: 888 mm, swing with egress) that swings with egress; only its width and the table vary. */
function exitDoor(widthMm: number, table: Record<string, unknown> = withDeduction()): ModelState {
  return apply(set, emptyModel("openings-exit-deduction"), [
    level,
    wall("W-1", 0),
    { ...door("D-1", "W-1", { "architecture.door_operation": "SINGLE_SWING_LEFT", [OCCUPANT_LOAD_KEY]: 60, "openings.egress_direction": "INWARD" }, widthMm), side: 1 },
    saveSet("HW-1"),
    setValues(["D-1"], { "openings.hardware_set": "HW-1" }),
    saveExitTable(table),
  ]);
}

const found = (m: ModelState) => runPackLint(m, set).filter((f) => WIDTH.has(f.rule));
const rules = (m: ModelState) => found(m).map((f) => f.rule);

describe("the exit table's clear-width deduction", () => {
  it("is read per row, in millimetres; a table without the column deducts nothing", () => {
    withPackSet(set, () => {
      const row = exitRow(exitDoor(900).elements, 60);
      expect(row.s === "ok" && [row.minWidthMm, row.deductionMm]).toStrictEqual([888, 37]);
      const plain = exitRow(exitDoor(900, TEST_EXIT_TABLE).elements, 60);
      expect(plain.s === "ok" && plain.deductionMm).toBe(0);
    });
  });

  it("converts a deduction given in cm", () => {
    withPackSet(set, () => {
      const row = exitRow(exitDoor(900, withDeduction([3.7, 3.7, 3.7], "cm")).elements, 60);
      expect(row.s).toBe("ok");
      if (row.s === "ok") expect(row.deductionMm).toBeCloseTo(37, 6);
    });
  });

  it("a door whose clear width (nominal less the deduction) is exactly the minimum passes; 1 mm narrower fails", () => {
    expect(rules(exitDoor(925))).toStrictEqual([]);
    expect(rules(exitDoor(924))).toStrictEqual([R.exitClearWidth]);
    expect(rules(exitDoor(924, withDeduction([3.7, 3.7, 3.7], "cm")))).toStrictEqual([R.exitClearWidth]);
  });

  it("without the column, the check is on nominal width, as before", () => {
    expect(rules(exitDoor(888, TEST_EXIT_TABLE))).toStrictEqual([]);
    expect(rules(exitDoor(888))).toStrictEqual([R.exitClearWidth]);
  });

  it("names the clear width, the nominal width and the deduction, outcome first", () => {
    const msg = found(exitDoor(900))[0]!.message;
    expect(msg).toMatch(/^D-1: \S.* clear \(\S.* wide, less \S.*\), \S.* short of the \S.* that 60 occupants need \(Test-only exit table\)\.$/);
    expect(msg).not.toMatch(/\d mm\b/);
  });

  it("with no deduction, the message is the one it always was", () => {
    expect(found(exitDoor(800, TEST_EXIT_TABLE))[0]!.message).toMatch(/^D-1: \S.* wide, \S.* short of the \S.* that 60 occupants need \(Test-only exit table\)\.$/);
  });

  it("a deduction at least as wide as the door leaves no clear width, and the door is flagged", () => {
    expect(rules(exitDoor(900, withDeduction([950, 950, 950])))).toStrictEqual([R.exitClearWidth]);
  });

  it("rows for one count that differ only in their deduction disagree", () => {
    const t = withDeduction();
    const rows = [...(t.rows as unknown[][]), [35, 888, 1, 40]];
    expect(rules(exitDoor(950, { ...t, rows }))).toStrictEqual([R.exitNotChecked]);
    expect(found(exitDoor(950, { ...t, rows }))[0]!.message).toMatch(/rows from 35 occupants disagree/);
  });

  it("a long table name leaves the outcome visible", () => {
    const msg = found(exitDoor(900, { ...withDeduction(), name: "Synthetic exit table ".repeat(8).trim() }))[0]!.message;
    expect(msg.length).toBeLessThanOrEqual(160);
    expect(msg).toMatch(/^D-1: \S.* clear \(\S.* wide, less \S.*\), \S.* short of the /);
  });
});

describe("refused when the table is saved, naming the column", () => {
  const base = exitDoor(900, TEST_EXIT_TABLE);

  it("a unit that isn't a length", () => {
    expect(refusal(set, base, saveExitTable(withDeduction([37, 37, 37], "paces")))).toMatch(/clear_width_deduction_mm is in \\?"paces\\?", which isn't a length/);
  });

  it("a cell that isn't a number", () => {
    expect(refusal(set, base, saveExitTable(withDeduction([37, "lots", 37])))).toMatch(/clear_width_deduction_mm/);
  });

  it("a negative cell", () => {
    expect(refusal(set, base, saveExitTable(withDeduction([37, -5, 37])))).toMatch(/clear_width_deduction_mm/);
  });

  it("a stored table with a negative deduction (written by hand) stops the check rather than widening the door", () => {
    const m = exitDoor(900);
    const stored = Object.values(m.elements).find((el) => el.kind === "service_catalog" && el.entry.type === TEST_EXIT_TABLE.type);
    if (stored?.kind !== "service_catalog") throw new Error("no stored exit table");
    const t = withDeduction([37, -5, 37]);
    const bad = withElement(m, { ...stored, entry: { ...stored.entry, rows: t.rows } } as BimElement);
    expect(rules(bad)).toStrictEqual([R.exitNotChecked]);
  });
});

describe("per edit", () => {
  it("adding the deduction column to a saved table raises the width finding on a door that passed", () => {
    const before = exitDoor(900, TEST_EXIT_TABLE);
    expect(rules(before)).toStrictEqual([]);
    const block = withPackSet(set, () =>
      withUpgradePolicy(() => true, () => {
        const engine = new LintEngine();
        engine.build(before);
        const res = executeCommand(before, commandSchema.parse({ type: "save_catalog_entry", entry: withDeduction(), replaces: TEST_EXIT_TABLE.id }));
        if (!res.ok) throw new Error(res.error.message);
        const after = { ...res.model, revision: (before.revision + 1) as Revision };
        return lintEdit(engine, { before, after, changedIds: [...res.changedIds, ...res.removedIds].map(String), options: { config: DEFAULT_LINT_CONFIG } });
      }),
    );
    expect(block.status).toBe("ok");
    expect(block.new.map((f) => f.rule)).toStrictEqual([R.exitClearWidth]);
  });
});
