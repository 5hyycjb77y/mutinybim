/**
 * OP-7: exit door rules, for exit doors: a supplied occupant load, or (batch 12) Designated exit (Openings): Yes. A
 * door designated No isn't checked. One claim per finding: the door swings
 * against egress when the exit table says it must swing with it; the door is narrower than the table's clear
 * width; or the check couldn't run, and why.
 *
 * Batch 13 (P5): the width and swing findings name the exit table's record as well as the door, so another table gives
 * a new id (F1). A width that isn't a length above 0 (F6), an operation that isn't text (F4) and a current stage that
 * can't be read while a table names stages (F2) are said, not passed.
 */
import { fineLengthText, lengthText, unitSystemOf, type LengthRounding } from "@permitzip/bim-kernel";
import type { RuleContext, RuleDef } from "@permitzip/bim-pack/runtime";
import { doorName, doorOf, type Door } from "../door-facts";
import { doorSwing, egressDirection, exitDesignation, exitRow, isExitDoor, occupantLoad, type ExitLookup } from "../exit";
import { PACK_ID, RULE_IDS } from "../ids";
import { clip, quoted, tableName } from "../text";
import { STAGE_PLAN_READ } from "./reads";
import { feetOf } from "../units";

type Severity = RuleDef["severity"];

function emit(ctx: RuleContext, rule: string, severity: Severity, el: Door, message: string, ids: readonly string[] = [el.id]): void {
  ctx.emit({ rule, severity, elementIds: ids, at: { level: ctx.levelNameOf(el), x_ft: feetOf(el.position.x), y_ft: feetOf(el.position.y), z_ft: 0 }, message: clip(message) });
}

/**
 * How far short of the minimum, as "N short of": rounded up (widening by what it says is enough) when it's at least
 * the display step, given finely when it's less, and "just short of" when even the fine text shows nothing.
 */
function shortBy(mm: number, units: ReturnType<typeof unitSystemOf>): string {
  if (lengthText(mm, units, { round: "down" }) !== lengthText(0, units)) return `${lengthText(mm, units, { round: "up" })} short of`;
  const fine = fineLengthText(mm, units);
  return fine === fineLengthText(0, units) ? "just short of" : `${fine} short of`;
}

/**
 * Batch 13 (P5 F6): the door's nominal width when it is a length above 0. The kernel's element reader takes any number
 * (bim-kernel/src/elements/read.ts:67, `width: z.number()`), so 0 or a negative width can reach a rule; a door stored
 * by hand can carry anything.
 */
function widthOf(door: Door): number | null {
  const w: unknown = door.width;
  return typeof w === "number" && Number.isFinite(w) && w > 0 ? w : null;
}

interface ExitFacts {
  readonly door: Door;
  readonly name: string;
  readonly occupants: number;
  readonly row: Extract<ExitLookup, { s: "ok" }>;
}

/** The exit door's load and table row; null when the door isn't an exit door or the check can't run. */
function facts(ctx: RuleContext, el: Parameters<RuleDef["run"]>[1]): ExitFacts | null {
  const door = doorOf(el);
  // Batch 12: a door designated No isn't an exit door, and one whose designation doesn't read isn't checked here.
  if (!door || !isExitDoor(door) || exitDesignation(door).s === "bad") return null;
  const load = occupantLoad(door);
  if (load.s !== "ok") return null;
  const row = exitRow(ctx.model.elements, load.occupants);
  return row.s === "ok" ? { door, name: doorName(ctx, door), occupants: load.occupants, row } : null;
}

// A stage change can change which exit table applies (the stage plan is a `stage_plan` record).
const READS: RuleDef["reads"] = ["element_type", "service_catalog", STAGE_PLAN_READ];

const exitSwingDirection: RuleDef = {
  id: RULE_IDS.exitSwingDirection,
  // Batch 13: the finding names the exit table's record (P5 F1).
  version: 3, // Batch 14 (F2): a damaged stage plan stops it.
  pack: PACK_ID,
  severity: "error",
  title: "Exit door swings against its egress direction",
  scope: "element",
  kinds: ["opening"],
  reads: READS,
  run(ctx, el) {
    const f = facts(ctx, el);
    if (!f || !f.row.swingWithEgress) return;
    const egress = egressDirection(f.door);
    const swing = doorSwing(ctx.model.elements, f.door);
    if (egress.s !== "ok" || swing.s !== "one_way" || swing.side === egress.dir) return;
    emit(ctx, RULE_IDS.exitSwingDirection, "error", f.door, `${f.name}: swings ${swing.side}, against its egress direction (${egress.dir}); ${f.occupants} occupants need it to swing with egress (${tableName(f.row.name)}).`, [f.door.id, f.row.recordId]);
  },
};

const exitClearWidth: RuleDef = {
  id: RULE_IDS.exitClearWidth,
  // Batch 13: a width that doesn't read isn't checked (P5 F6), and the finding names the exit table's record (F1).
  version: 3, // Batch 14 (F2): a damaged stage plan stops it.
  pack: PACK_ID,
  severity: "error",
  title: "Exit door narrower than its occupant load needs",
  scope: "element",
  kinds: ["opening"],
  reads: READS,
  run(ctx, el) {
    const f = facts(ctx, el);
    if (!f) return;
    const w = widthOf(f.door);
    if (w === null) return;
    // Batch 8: the clear width is the nominal width less the table row's deduction (0 without the column).
    const clear = Math.max(0, w - f.row.deductionMm);
    if (clear + 1e-6 >= f.row.minWidthMm) return;
    // Batch 11: the widths the door has round down, the width it needs and the deduction round up. So the shown
    // subtraction is never more than the shown clear width, which is under the shown minimum: nothing displayed reads
    // as a pass ("888 mm clear, under the 888 mm"). The shortfall says by how much (finely under the display step),
    // and a deduction that takes the whole width says so rather than showing a negative subtraction as 0.
    const units = unitSystemOf(ctx.model);
    const len = (mm: number, round: LengthRounding = "nearest") => lengthText(mm, units, { round });
    const d = f.row.deductionMm;
    const what =
      d <= 0
        ? `${len(w, "down")} wide`
        : d >= w
          ? `${len(0)} clear (the ${len(d, "up")} deduction ${d > w ? "exceeds" : "equals"} the ${len(w, "down")} width)`
          : `${len(clear, "down")} clear (${len(w, "down")} wide, less ${len(d, "up")})`;
    emit(ctx, RULE_IDS.exitClearWidth, "error", f.door, `${f.name}: ${what}, ${shortBy(f.row.minWidthMm - clear, units)} the ${len(f.row.minWidthMm, "up")} that ${f.occupants} occupants need (${tableName(f.row.name)}).`, [f.door.id, f.row.recordId]);
  },
};

const exitNotChecked: RuleDef = {
  id: RULE_IDS.exitNotChecked,
  // Batch 13: new reasons for a stage that can't be read (P5 F2), an operation that isn't text (F4) and a width (F6).
  version: 3, // Batch 14 (F2): a damaged stage plan stops it.
  pack: PACK_ID,
  severity: "info",
  title: "Exit door can't be checked against an exit table",
  scope: "element",
  kinds: ["opening"],
  reads: READS,
  run(ctx, el) {
    const door = doorOf(el);
    if (!door) return;
    const load = occupantLoad(door);
    const say = (why: string) => emit(ctx, RULE_IDS.exitNotChecked, "info", door, `${doorName(ctx, door)}: exit door not checked; ${why}`);
    // Batch 12: the designation first. One that doesn't read stops the table checks; No with a load is said, not passed.
    const designated = exitDesignation(door);
    if (designated.s === "bad") return say(`Designated exit (Openings) reads "${quoted(designated.raw)}", not Yes or No.`);
    if (designated.s === "ok" && !designated.exit) {
      if (load.s !== "unset") emit(ctx, RULE_IDS.exitNotChecked, "info", door, `${doorName(ctx, door)}: not checked as an exit; it's marked No (Designated exit (Openings)), though an occupant load is supplied.`);
      return;
    }
    if (!isExitDoor(door)) return;
    if (load.s === "unset") return say("no occupant load (Occupant load served (Openings)), so width and swing aren't checked.");
    if (load.s === "bad") return say(`occupant load "${quoted(load.raw)}" isn't a positive number.`);
    const row = exitRow(ctx.model.elements, load.occupants);
    if (row.s === "none") return say("no exit table is saved in this model.");
    if (row.s === "off_stage") return say(`no exit table applies at stage ${quoted(row.stage, 24)} (${row.saved} saved for other stages).`);
    if (row.s === "stage_unreadable") return say("the model's current stage can't be read, and a saved exit table names its stages.");
    if (row.s === "duplicates") return say(`${row.ids.length} ${row.scope} exit tables apply (${row.ids.join(", ")}); keep one.`);
    if (row.s === "no_row") return say(`exit table ${tableName(row.name)} has no row for ${load.occupants} occupants.`);
    if (row.s === "bad") return say(`exit table ${tableName(row.name)}: ${row.problem}.`);
    if (widthOf(door) === null) return say(`its width "${quoted(String(door.width as unknown), 24)}" isn't a length above 0.`);
    if (!row.swingWithEgress) return;
    // A door that swings both ways needs no egress direction; a door that doesn't swing can't be checked at all.
    const swing = doorSwing(ctx.model.elements, door);
    if (swing.s === "both_ways") return;
    if (swing.s === "opposite") return say(`operation ${swing.op} swings its two leaves opposite ways, so check by hand which leaf serves egress.`);
    if (swing.s === "not_swinging") return say(`operation ${swing.op} isn't a swinging door, so its swing can't be checked.`);
    if (swing.s === "op_unreadable") return say(`operation "${quoted(swing.raw, 32)}" isn't text, so its swing can't be checked.`);
    if (swing.s === "op_unknown") return say(`operation ${quoted(swing.op, 32)} doesn't say how the door moves, so its swing can't be checked.`);
    const egress = egressDirection(door);
    if (egress.s === "unset") return say("no egress direction is set (Egress direction (Openings)).");
    if (egress.s === "bad") return say(`egress direction "${quoted(egress.raw)}" isn't INWARD or OUTWARD.`);
    if (swing.s === "unknown") return say("its swing side can't be read.");
  },
};

export const EXIT_RULES: readonly RuleDef[] = [exitSwingDirection, exitClearWidth, exitNotChecked];
