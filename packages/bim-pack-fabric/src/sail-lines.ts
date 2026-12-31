/**
 * The sail as lines on a chart (`fabric.sail_lines`), solved from the same
 * block that prints the numbers. Edit that block and the drawing follows, so
 * the two can't disagree.
 */
import { defineChartSource, elementsOfKind, type ModelState } from "@permitzip/bim-kernel";
import { z } from "zod";
import type { SailToGround } from "./ground";
import { sailUnits, solveSailBlock } from "./ground-sheet";
import { FABRIC_CHART_SOURCE, FABRIC_SHEET } from "./ids";
import type { CableNetSolution, Vec3 } from "./solver";

export const SAIL_LINES_DRAW = ["net", "masts", "stays", "ground"] as const;

const paramsSchema = z.object({
  /** The calculation block that holds the sail. */
  block: z.string({ error: "Pick a sail calculation" }).min(1, "Pick a sail calculation"),
  draw: z.enum(SAIL_LINES_DRAW),
  view: z.enum(["plan", "elevation"]),
  /** Elevation only: which way is across, in degrees from x toward y. */
  turn_deg: z.number().finite().optional(),
});

interface Row {
  readonly at: Vec3;
  readonly line: string;
  readonly label?: string;
}

/**
 * Every cable as one unbroken pen stroke for each connected piece of the net,
 * going back over cables where it has to. A chart line has no way to lift.
 */
export function traceNet(net: CableNetSolution): readonly (readonly string[])[] {
  const from = new Map<string, { readonly to: string; readonly cable: number }[]>();
  net.branches.forEach((b, cable) => {
    for (const [a, to] of [[b.from, b.to], [b.to, b.from]] as const) {
      const list = from.get(a);
      if (list) list.push({ to, cable });
      else from.set(a, [{ to, cable }]);
    }
  });
  const drawn = new Set<number>();
  const strokes: string[][] = [];
  for (const start of from.keys()) {
    if (!from.get(start)?.some((c) => !drawn.has(c.cable))) continue;
    const stroke = [start];
    const back = [start];
    while (back.length) {
      const here = back[back.length - 1] ?? start;
      const next = from.get(here)?.find((c) => !drawn.has(c.cable));
      if (next) {
        drawn.add(next.cable);
        back.push(next.to);
        stroke.push(next.to);
      } else {
        back.pop();
        const last = back[back.length - 1];
        // Stop where the last new cable ends: no need to walk home.
        if (last !== undefined && drawn.size < net.branches.length) stroke.push(last);
        if (drawn.size === net.branches.length) break;
      }
    }
    strokes.push(stroke);
  }
  return strokes;
}

function rowsOf(g: SailToGround, draw: (typeof SAIL_LINES_DRAW)[number], force: (kN: number) => string): readonly Row[] {
  switch (draw) {
    case "net":
      return traceNet(g.net).flatMap((stroke, i) => stroke.map((node): Row => ({ at: g.net.nodes_m[node] ?? [Number.NaN, Number.NaN, Number.NaN], line: `Net ${i + 1}` })));
    case "masts":
      return g.masts.flatMap((m): Row[] => [{ at: m.top_m, line: m.id }, { at: m.base_m, line: m.id }]);
    case "stays":
// One stroke a mast: up one stay and down the other.
      return g.masts.flatMap((m): Row[] => m.stays.flatMap((s, i): Row[] => {
        const ends: Row[] = [{ at: s.ground_m, line: `${m.id} stays` }, { at: m.top_m, line: `${m.id} stays` }];
        return i === 0 ? ends : ends.slice(0, 1);
      }));
    case "ground":
      return g.ground.map((p) => ({ at: p.at_m, line: "Ground", label: `${p.id}: ${force(Math.hypot(...p.force_kN))}` }));
  }
}

export const FABRIC_SAIL_LINES = defineChartSource({
  id: FABRIC_CHART_SOURCE.sailLines,
  label: "Sail, masts and stays",
  params: paramsSchema,
  choices: (model: ModelState) =>
    elementsOfKind(model.elements, "drawing_item")
      .filter((e) => e.block?.calc?.template === FABRIC_SHEET.sailToGround)
      .map((e) => ({ label: e.block?.title ?? "Sail", params: { block: e.id, draw: "net" as const, view: "plan" as const } })),
  read: (model, { block, draw, view, turn_deg }) => {
    const reads = { ids: [block] };
    const el = model.elements[block];
    const calc = el?.kind === "drawing_item" ? el.block?.calc : undefined;
    if (calc?.template !== FABRIC_SHEET.sailToGround) return { refused: "The sail calculation this drawing reads isn't there. Pick another one.", reads };
    const g = solveSailBlock(model, calc.options);
    if ("refused" in g) return { refused: g.refused, reads };
    const u = sailUnits(model);
    const rows = rowsOf(g, draw, (kN) => `${u.force(kN).toFixed(2)} ${u.forceUnit}`);
    const turn = ((turn_deg ?? 0) * Math.PI) / 180;
    const flat = (p: Vec3) => (view === "plan" ? [p[0], p[1]] : [p[0] * Math.cos(turn) + p[1] * Math.sin(turn), p[2]]);
    const lengths = (pick: (p: Vec3) => number | undefined) => ({ type: "quantity" as const, kind: "length" as const, values: Float64Array.from(rows, (r) => pick(r.at) ?? Number.NaN) });
    return {
      rowCount: rows.length,
      columns: [
        { id: "across", label: "Across", unit: "m" as const, values: lengths((p) => flat(p)[0]) },
        { id: "up", label: view === "plan" ? "Along" : "Height", unit: "m" as const, values: lengths((p) => flat(p)[1]) },
        { id: "line", label: "Line", values: { type: "text" as const, values: rows.map((r) => r.line) } },
        { id: "label", label: "Label", values: { type: "text" as const, values: rows.map((r) => r.label ?? null) } },
      ],
      status: { kind: "live" as const },
      reads,
    };
  },
});
