/** @jest-environment node */
// Batch 10: the builder's own tests for the fixes to the batch 4–6 verify pass (REVIEW-OPENINGS-B4-6.md). The
// reviewer's own red cases are in astra-followup*.test.ts. All values are made up and match no code.
import { runPackLint } from "@permitzip/bim-pack";
import type { BimElement, ModelState } from "@permitzip/bim-kernel";
import { EGRESS_DIRECTION_KEY, OCCUPANT_LOAD_KEY, RULE_IDS } from "../src";
import { hoursPer, millimetresPer } from "../src/units";
import { TEST_EXIT_TABLE, saveExitTable } from "./fixtures/exit-table";
import { TEST_RATING_TABLE, saveTable } from "./fixtures/rating-table";
import { apply, door, emptyModel, level, openingsSet, refusal, wall, withElement } from "./helpers/model";

const set = openingsSet();
const R = RULE_IDS;

/** Door D (800 mm, 20 min, outward exit for 35) in a 1 h wall W; both test tables saved. */
const base = apply(set, emptyModel("openings-review-b4-6"), [
  level,
  wall("W", 0, { values: { "arch.fire_resistance": 1 } }),
  door("D", "W", { [OCCUPANT_LOAD_KEY]: 35, [EGRESS_DIRECTION_KEY]: "OUTWARD", "arch.fire_rating": "20 min" }, 800),
  saveTable(),
  saveExitTable(),
]);

const onD = (m: ModelState) => runPackLint(m, set).filter((f) => f.rule.startsWith("openings.") && f.elementIds.includes("D"));

/** The model with the stored table of `type` rewritten by hand, skipping the save check. */
function storedRows(type: string, rows: readonly (readonly unknown[])[]): ModelState {
  const el = Object.values(base.elements).find((e) => e.kind === "service_catalog" && e.entry.type === type);
  if (el?.kind !== "service_catalog") throw new Error(`no stored ${type}`);
  return withElement(base, { ...el, entry: { ...el.entry, rows } } as BimElement);
}

describe("high: a table's lookup column holds numbers only", () => {
  it("the base model raises both exit findings and the rating finding on D", () => {
    expect(onD(base).map((f) => f.rule).sort()).toStrictEqual([R.doorRatingMismatch, R.exitClearWidth, R.exitSwingDirection].sort());
  });

  it("an exit table whose min_occupants cell is text is refused at save, naming the column and row", () => {
    const bad = { ...TEST_EXIT_TABLE, rows: [[1, 777, 0], ["35", 888, 1], [140, 1666, 1]] };
    expect(refusal(set, base, saveExitTable(bad))).toMatch(/min_occupants, row 2: the occupant count must be a number of 0 or more/);
  });

  it("a negative or blank min_occupants cell is refused too", () => {
    expect(refusal(set, base, saveExitTable({ ...TEST_EXIT_TABLE, rows: [[-1, 777, 0], [35, 888, 1]] }))).toMatch(/row 1/);
    expect(refusal(set, base, saveExitTable({ ...TEST_EXIT_TABLE, rows: [[1, 777, 0], [null, 888, 1]] }))).toMatch(/row 2/);
  });

  it("a stored exit table with a text min_occupants cell stops the exit check and says which row", () => {
    const m = storedRows(TEST_EXIT_TABLE.type, [[1, 777, 0], ["35", 888, 1], [140, 1666, 1]]);
    const exit = onD(m).filter((f) => f.rule.startsWith("openings.exit_"));
    expect(exit.map((f) => f.rule)).toStrictEqual([R.exitNotChecked]);
    expect(exit[0]!.message).toMatch(/can't be read \(column min_occupants, row 2/);
  });

  it("a rating table whose wall_rating_hr cell is text is refused at save", () => {
    const bad = { ...TEST_RATING_TABLE, rows: [["1", 0.6], [2, 1.25]] };
    expect(refusal(set, base, saveTable(bad))).toMatch(/wall_rating_hr, row 1: the wall rating must be a number of 0 or more/);
  });

  it("a stored rating table with a text wall_rating_hr cell stops the rating check instead of saying there's no row", () => {
    const m = storedRows(TEST_RATING_TABLE.type, [["1", 0.6], [2, 1.25]]);
    const rating = onD(m).filter((f) => f.rule === R.doorRatingMismatch || f.rule === R.ratingNotChecked);
    expect(rating.map((f) => f.rule)).toStrictEqual([R.ratingNotChecked]);
    expect(rating[0]!.message).toMatch(/can't be read \(column wall_rating_hr, row 1/);
  });
});

describe("medium: a unit name is looked up as the table's own entry only", () => {
  const INHERITED = ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"];

  it.each(INHERITED)("unit %s doesn't convert as a time or a length", (unit) => {
    expect(hoursPer(unit)).toBeNull();
    expect(millimetresPer(unit)).toBeNull();
  });

  it.each(INHERITED)("a rating table in %s is refused at save", (unit) => {
    const table = { ...TEST_RATING_TABLE, columns: [TEST_RATING_TABLE.columns[0], { ...TEST_RATING_TABLE.columns[1], unit }] };
    expect(refusal(set, base, saveTable(table))).toMatch(/min_door_rating_hr is in/);
  });

  it.each(INHERITED)("an exit table whose width is in %s is refused at save", (unit) => {
    const table = { ...TEST_EXIT_TABLE, columns: [TEST_EXIT_TABLE.columns[0], { ...TEST_EXIT_TABLE.columns[1], unit }, TEST_EXIT_TABLE.columns[2]] };
    expect(refusal(set, base, saveExitTable(table))).toMatch(/min_clear_width_mm is in/);
  });

  it("the documented spellings still convert", () => {
    expect([hoursPer(undefined), hoursPer(" Minutes "), millimetresPer("FT"), millimetresPer("")]).toStrictEqual([1, 1 / 60, 304.8, 1]);
  });
});

describe("medium: tables saved only for other stages aren't reported as absent", () => {
  const stage = (currentStageId: string) => ({ type: "set_stage_plan", stageSetId: "default", stageSetVersion: "1", currentStageId });
  const onlyAt = (...stages: string[]) => [saveTable({ ...TEST_RATING_TABLE, stages }), saveExitTable({ ...TEST_EXIT_TABLE, stages })];
  const bare = apply(set, emptyModel("openings-review-b4-6-stages"), [
    level,
    wall("W", 0, { values: { "arch.fire_resistance": 1 } }),
    door("D", "W", { [OCCUPANT_LOAD_KEY]: 35, [EGRESS_DIRECTION_KEY]: "OUTWARD", "arch.fire_rating": "20 min" }, 800),
  ]);
  const why = (m: ModelState) => onD(m).filter((f) => f.rule === R.ratingNotChecked || f.rule === R.exitNotChecked).map((f) => f.message).sort();

  it("says no table applies at the current stage, and how many are saved for others", () => {
    const m = apply(set, bare, [...onlyAt("occupancy"), stage("construction_documents")]);
    expect(why(m)).toStrictEqual([
      "D: exit door not checked; no exit table applies at stage construction_documents (1 saved for other stages).",
      "D: fire rating not checked; no rating table applies at stage construction_documents (1 saved for other stages).",
    ]);
  });

  it("with no table saved at all, still says none is saved", () => {
    expect(why(apply(set, bare, [stage("construction_documents")]))).toStrictEqual([
      "D: exit door not checked; no exit table is saved in this model.",
      "D: fire rating not checked; no rating table is saved in this model for the 1-hour wall W.",
    ]);
  });
});
