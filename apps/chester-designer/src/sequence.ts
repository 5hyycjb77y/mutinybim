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
