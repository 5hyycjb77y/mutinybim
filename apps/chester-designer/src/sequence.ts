// SPDX-License-Identifier: Apache-2.0
import type { ModelState } from "@permitzip/bim-kernel";
import type { Change } from "./design-changes";

interface Task { id: string; after: readonly string[]; days: number }
export interface Step extends Task {
  title: string;
  trade: string;
  changes: Change[];
}

/** Small draft DAG. Half-open day ranges; simultaneous starts share a column.
 * Stable tie-breaks are step keys, never the order the edits were made in. */
export function schedule<T extends Task>(steps: readonly T[]) {
  const pending = new Map<string, T>();
  for (const step of steps) {
    if (pending.has(step.id)) throw new Error("Duplicate task: " + step.id);
    if (!Number.isInteger(step.days) || step.days < 1 || step.days > 365) {
      throw new Error("Use 1–365 whole days for " + step.id);
    }
    pending.set(step.id, step);
  }
  for (const step of steps) for (const id of step.after) {
    if (!pending.has(id)) throw new Error("Missing dependency: " + id);
  }
  const ends = new Map<string, number>();
  const result: (T & { start: number; end: number })[] = [];
  while (pending.size) {
    const keys = [...pending.keys()].sort();
    const ready = keys.filter(k => pending.get(k)!.after.every(id => ends.has(id)));
    if (!ready.length) throw new Error("Dependency cycle; waiting tasks: " + keys.join(", "));
    for (const key of ready) {
      const step = pending.get(key)!;
      const start = Math.max(0, ...step.after.map(id => ends.get(id)!));
      const end = start + step.days;
      result.push({ ...step, start, end });
      ends.set(key, end);
      pending.delete(key);
    }
  }
  return result;
}

/** Resolve again at click time. A removed element stays in the draft for context only. */
export function liveIds(rows: readonly Change[], now: ModelState): string[] {
  return [...new Set(rows.flatMap(({ id }) => id && Object.hasOwn(now.elements, id)
    && now.elements[id]?.id === id ? [id] : []))].sort();
}

/** Use the card’s rows verbatim. Classify by model identity and typed geometry,
 * not copy such as “Removed”, and never manufacture ids for circuit notes.
 * Wall, ceiling and kitchen scope prompts a check with each rough-in trade,
 * not a prediction that every trade will be needed. */
export function draftSteps(rows: Change[], base: ModelState, now: ModelState): Step[] {
  const review: Change[] = [], walls: Change[] = [], ceiling: Change[] = [], demo: Change[] = [];
  const close: Change[] = [], finish: Change[] = [], books: Change[] = [];
  const electrical: Change[] = [], plumbing: Change[] = [], hvac: Change[] = [];
  for (const row of rows) {
    const old = row.id ? base.elements[row.id] : undefined;
    const current = row.id ? now.elements[row.id] : undefined;
    const element = current ?? old;
    if (row.group === "Applied tape") { review.push(row); continue; }
    if (row.group === "Breakers") { electrical.push(row); continue; }
    if (row.id && !element) { review.push(row); continue; }
    const wall = row.group === "Walls";
    const lid = element?.kind === "ceiling";
    // A changed finish or dimension is not evidence of demolition.
    if (old && !current) {
      (wall ? walls : lid ? ceiling : demo).push(row);
      if (!wall && !lid) continue;
    }
    if (row.group === "Bookcases") { books.push(row); continue; }
    if (wall || lid || row.group === "Kitchen") {
      electrical.push(row); plumbing.push(row); hvac.push(row);
      close.push(row); finish.push(row);
      continue;
    }
    const type = current?.kind === "part" ? now.elements[current.typeId] : undefined;
    const domain = current?.kind === "run_segment" || current?.kind === "run_fitting"
      ? current.domain : type?.kind === "part_type" ? type.definition.category : "";
    switch (domain) {
      case "electrical_equipment": case "electrical_device": case "lighting_fixture": case "conduit":
        electrical.push(row); break;
      case "plumbing_fixture": case "pipe_accessory": case "pipe":
        plumbing.push(row); break;
      case "duct_accessory": case "mechanical_equipment": case "air_terminal": case "duct":
        hvac.push(row); break;
      default:
        if (row.group === "Other geometry") { review.push(row); continue; }
    }
    finish.push(row);
  }

  const steps: Step[] = [];
  // Omit empty stages and bridge across them, preserving parallel rough-ins.
  let prior: string[] = [];
  function stage(...items: [string, string, string, Change[]][]) {
    const next: string[] = [];
    for (const [id, title, trade, changes] of items) {
      if (!changes.length) continue;
      steps.push({ id, title, trade, changes, after: prior, days: 1 });
      next.push(id);
    }
    if (next.length) prior = next;
  }
  stage(["review", "Verify scope", "Site lead", review]);
  stage(["walls", "Demo · walls", "Demolition", walls], ["demo", "Demo · removals", "Demolition", demo]);
  stage(["ceiling", "Demo · ceiling", "Demolition", ceiling]);
  stage(["electrical", "Rough-in · power", "Electrician", electrical],
    ["plumbing", "Rough-in · water", "Plumber", plumbing], ["hvac", "Rough-in · HVAC", "HVAC", hvac]);
  stage(["inspect", "Inspections (placeholder)", "Site lead + inspectors", [...new Set([...electrical, ...plumbing, ...hvac])]]);
  stage(["close", "Close-up · drywall", "Drywall crew", close]);
  stage(["finish", "Finish", "Finish trades", finish]);
  stage(["bookcases", "Bookcases", "Cabinetmaker", books]);
  return steps;
}
