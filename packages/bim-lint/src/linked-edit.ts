import { linkedElementKey } from "@permitzip/bim-kernel";
import { p3, type Aabb } from "./geometry/convex";
import type { LinkedElement, LinkedModelIndex } from "./types";

function same(a: LinkedElement, b: LinkedElement): boolean {
  return a === b || (a.kind === b.kind && a.ifcClass === b.ifcClass && a.name === b.name &&
    a.storey === b.storey && a.box.every((v, i) => v === b.box[i]) &&
    a.hull?.length === b.hull?.length && (!a.hull || a.hull.every((v, i) => v === b.hull?.[i])));
}

function box(e: LinkedElement): Aabb {
  const [x, y, z, X, Y, Z] = e.box;
  return { min: p3(x, y, z), max: p3(X, Y, Z) };
}

/** Link indexes are immutable and already in host coordinates. Compare by source, never STEP number or label.
 * Null: the current finding IDs (GlobalId alone) cannot disambiguate this inventory. */
export function linkedEditBoxes(before: readonly LinkedModelIndex[], after: readonly LinkedModelIndex[]): Aabb[] | null {
  if (before === after) return [];
  const prior = new Map<string, { key: string; element: LinkedElement }>();
  const ids = new Set<string>();
  const boxes: Aabb[] = [];
  for (const models of [before, after]) {
    ids.clear();
    for (const model of models) {
      const sourceId = model.linkId ?? model.modelId;
      for (const el of model.elements) {
        if (!sourceId || !el.globalId || ids.has(el.globalId)) return null;
        ids.add(el.globalId);
        const key = linkedElementKey({ sourceId, globalId: el.globalId });
        if (models === before) {
          prior.set(el.globalId, { key, element: el });
          continue;
        }
        const old = prior.get(el.globalId);
        // A change of source must not transfer the old finding to another link with the same GlobalId.
        if (old && old.key !== key) return null;
        prior.delete(el.globalId);
        if (old && same(old.element, el)) continue;
        if (old) boxes.push(box(old.element));
        boxes.push(box(el));
      }
    }
  }
  for (const old of prior.values()) boxes.push(box(old.element));
  return boxes;
}
