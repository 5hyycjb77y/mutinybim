// SPDX-License-Identifier: Apache-2.0
import type { ModelState } from "@permitzip/bim-kernel";

export type TargetMode = "opening.width" | "opening.height" | "wall.length" | "space.x" | "space.y" | "space.ceiling" | "ceiling.height";
export type Target = { elementId: string; dimension: TargetMode; anchor?: string };
/** Read a simple explicit room outline, not an auto-traced room, L-shape, or bounding box of multiple rooms. */
export function roomExtent(model: ModelState, target: Target) {
  const el = model.elements[target.elementId];
  if (el?.kind !== "space" || el.bounds.kind !== "outline" || el.origin.kind !== "drawn") {
    throw new Error("Room dimensions require a manually drawn Space outline. Do not replace a wall-derived room boundary.");
  }
  const { outline } = el.bounds;
  const xs = [...new Set(outline.map(p => p.x))].sort((a, b) => a - b);
  const ys = [...new Set(outline.map(p => p.y))].sort((a, b) => a - b);
  if (outline.length !== 4 || xs.length !== 2 || ys.length !== 2 || new Set(outline.map(p => p.x + "," + p.y)).size !== 4) {
    throw new Error("The Space is not an axis-aligned rectangle; this tape reading does not identify the edge to move.");
  }
  const axis: "x" | "y" = target.dimension === "space.x" ? "x" : "y";
  const [min, max] = (axis === "x" ? xs : ys) as [number, number];
  return { outline, axis, min, max };
}

export function valueAt(model: ModelState, target: Target): number | null {
  const el = model.elements[target.elementId];
  switch (target.dimension) {
    case "opening.width":
    case "opening.height":
      if (el?.kind !== "opening" || model.elements[el.hostId]?.kind !== "wall") throw new Error("The target is not an opening hosted by a native wall.");
      return target.dimension === "opening.width" ? el.width : el.height;
    case "wall.length":
      if (el?.kind !== "wall") throw new Error("Wall length requires a straight native wall measured along its axis.");
      return Math.hypot(el.end.x - el.start.x, el.end.y - el.start.y);
    case "space.x":
    case "space.y": {
      const { min, max } = roomExtent(model, target);
      return max - min;
    }
    case "space.ceiling":
      if (el?.kind !== "space") throw new Error("The target is not a Space with a ceiling-height parameter.");
      return el.ceilingHeightMm ?? null;
    case "ceiling.height":
      if (el?.kind !== "ceiling" || el.form !== "flat" || el.slope !== undefined) {
        throw new Error("A single height cannot set a sloped or non-flat ceiling.");
      }
      return el.heightMm;
  }
}


export interface AppliedTape extends Target {
  modelId: string;
  beforeMm: number | null;
  afterMm: number;
  observedAt: string;
  revision: number;
}

export const dimensionName: Record<TargetMode, string> = {
  "opening.width": "Opening width", "opening.height": "Opening height", "wall.length": "Wall length",
  "space.x": "Room width", "space.y": "Room depth", "space.ceiling": "Room ceiling", "ceiling.height": "Ceiling height",
};

/** Exporting observations isn't applying them. Also discard receipts after a revert or resize. */
export function checkedTape(base: ModelState, now: ModelState, rows?: readonly AppliedTape[]): AppliedTape[] {
  if (!Array.isArray(rows) || base.modelId !== now.modelId) return [];
  const seen = new Map<string, AppliedTape>();
  for (const r of rows) {
    if (r?.modelId !== now.modelId || typeof r.elementId !== "string" || !Object.hasOwn(dimensionName, r.dimension)
      || !Number.isFinite(r.afterMm) || r.afterMm <= 0 || !Number.isSafeInteger(r.revision)
      || r.revision > now.revision || r.revision < 1 || !Number.isFinite(Date.parse(r.observedAt))) continue;
    try {
      if (valueAt(base, r) === r.beforeMm && r.beforeMm !== r.afterMm && valueAt(now, r) === r.afterMm) {
        seen.set(JSON.stringify([r.elementId, r.dimension]), r);
      }
    } catch { /* Foreign, deleted or no longer the same kind of target. */ }
  }
  return [...seen.values()];
}
