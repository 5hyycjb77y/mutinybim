// SPDX-License-Identifier: Apache-2.0
import type { Command, LoadReportSection } from "@permitzip/bim-kernel";
import { showcaseTable } from "./showcase-table";

/**
 * M-310: the load calculation report of the whole building, in three live
 * tables: the summary with each unit at its own peak hour, every room, and
 * what to confirm. The same report `mechanical.loadCalculationReport` returns
 * and `mechanical.placeLoadReport` places. Units with no known outdoor air path
 * and rooms with no saved loads show how the report says what is missing.
 */
export const LOAD_REPORT_SHEET = "sheet-m310";

const TITLES: Record<LoadReportSection, string> = {
  summary: "LOAD CALCULATION REPORT: SUMMARY",
  rooms: "LOAD CALCULATION REPORT: ROOMS",
  assumptions: "LOAD CALCULATION REPORT: CONFIRM BEFORE USE",
};

/** What check-lift-duty answers, in whole watts and joules. A range is rounded outward, so it still holds the true value. This package runs no checks, so bim-script's lift-duty test runs the script and fails when one of these is off. */
export const SHOWCASE_LIFT = {
  byHand: { shaftW: [347, 347], driveLossW: [38, 38], electricalW: [462, 462], motorLossW: [116, 116], storedJ: [6178, 6178], heatJ: [3067, 3067] },
  ranges: { shaftW: [328, 368], driveLossW: [19, 59], electricalW: [386, 525], motorLossW: [57, 158], storedJ: [6178, 6178], heatJ: [1550, 4311] },
  leftOut: ["resistance from guides, rollers and air", "acceleration", "the brake coil", "the drive electronics and controls", "power at standstill", "a counterweight", "how often it lifts"],
} as const;

/** One lift, from the motor's shaft to the heat in the room. */
function liftTable(): Command {
  const { byHand, ranges, leftOut } = SHOWCASE_LIFT;
  const n = (value: number) => value.toLocaleString("en-US");
  const span = ([low, high]: readonly [number, number], unit: string) => `${low === high ? n(low) : `${n(low)} to ${n(high)}`} ${unit}`;
  const row = (label: string, key: keyof typeof ranges, unit: string, sum: string) => `${label} | ${span(byHand[key], unit)} | ${span(ranges[key], unit)} | ${sum}`;
  return showcaseTable(LOAD_REPORT_SHEET, "blk-m310-lift", 2.4, 45, 345, 340, "A MADE-UP HOIST: 525 KG RAISED 1.2 M IN 20 S", [
    "What | Gears 0.90, motor 0.75 | Gears 0.85 to 0.95, motor 0.70 to 0.85 | By hand, first column",
    row("Motor shaft", "shaftW", "W", "525 x 9.80665 x 1.2 / 20 = 308.9, / (0.99 x 0.90)"),
    row("Lost in gears and ropes", "driveLossW", "W", "346.7 - 308.9"),
    row("Electricity", "electricalW", "W", "346.7 / 0.75"),
    row("Lost in the motor", "motorLossW", "W", "462.3 - 346.7"),
    row("Held by the raised load, not heat", "storedJ", "J", "525 x 9.80665 x 1.2"),
    row("Heat over the whole lift", "heatJ", "J", "462.3 x 20 - 6,178"),
    "",
    `Two falls of rope over 0.98 sheaves pass on 1.98 / 2 = 0.99. Ranges are rounded outward. Not counted: ${leftOut.join(", ")}.`,
    "Run check-lift-duty. It gives no power unless the way up is proven clear. Lowering isn't worked out yet.",
  ]);
}

const table = (section: LoadReportSection, at: { x: number; y: number }): Command => ({
  type: "add_field_block",
  itemId: `blk-m310-${section}`,
  sheetId: LOAD_REPORT_SHEET,
  at,
  block: { template: TITLES[section], title: TITLES[section], ...(section === "rooms" ? {} : { graphics: { maxWidthMm: 340 } }), table: { kind: "mech.load_report_table", scope: { kind: "model" }, section } },
});

export function showcaseLoadReportSheet(): readonly Command[] {
  return [
    { type: "create_sheet", sheetId: LOAD_REPORT_SHEET, number: "M-310", name: "LOAD CALCULATION REPORT", discipline: "mechanical", group: "Mechanical", sortOrder: 410 },
    { type: "create_text_note", itemId: "note-m310-motor-heat-balance", ownerId: LOAD_REPORT_SHEET, at: { x: 45, y: 25 }, width: 244, textSize: 2.8,
      paragraphs: [{ runs: [{ text: "Motor losses    motor-heat-balance traces shaft work and casing heat." }] }] },
    liftTable(),
    { type: "create_text_note", itemId: "note-m310-rack-heat-balance", ownerId: LOAD_REPORT_SHEET, at: { x: 45, y: 34 }, width: 244, textSize: 2.8,
      paragraphs: [{ runs: [{ text: "Refrigeration    rack-heat-balance adds up the heat a condenser gives off." }] }] },
    table("summary", { x: 45, y: 45 }),
    { type: "create_text_note", itemId: "note-m310-hood-tracer-balance", ownerId: LOAD_REPORT_SHEET, at: { x: 302, y: 25 }, width: 244, textSize: 2.8,
      paragraphs: [{ runs: [{ text: "Hood capture    hood-tracer-balance checks spill and storage using gross tracer mass." }] }] },
    table("rooms", { x: 422, y: 45 }),
    { type: "create_text_note", itemId: "note-m310-seating-gains", ownerId: LOAD_REPORT_SHEET, at: { x: 422, y: 34 }, width: 244, textSize: 2.8,
      paragraphs: [{ runs: [{ text: "Seating    seating-gains divides one room allowance and retains the unassigned load." }] }] },
    table("assumptions", { x: 422, y: 230 }),
  ];
}
