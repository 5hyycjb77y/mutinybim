// SPDX-License-Identifier: Apache-2.0
import { hostVoidsOf } from "../hosting/voids";
import { wallLength } from "../model";
import { isLiveElement } from "../store";
import type { ModelState } from "../types";

/**
 * One length measured on site, checked against the same length in the model.
 *
 * A reading only means something with what it was taken between: a door leaf
 * is smaller than the hole it hangs in, and a wall's face is not its
 * centreline. So a reading says its basis, and one the model doesn't hold is
 * not compared, whatever the numbers. Nothing is stored or changed.
 */
export type FieldReadingTarget =
  /** The model holds a wall's length along its centreline, end to end. */
  | { readonly of: "wall_length"; readonly elementId: string; readonly basis: "centerline" | "face" }
  /** The model holds the hole a door, window or opening cuts in its wall: its rough opening. */
  | { readonly of: "opening_width" | "opening_height"; readonly elementId: string; readonly basis: "rough_opening" | "frame" | "leaf" | "clear" }
  /** Between two levels' elevations. */
  | { readonly of: "level_height"; readonly from: string; readonly to: string };

export interface FieldReading {
  readonly target: FieldReadingTarget;
  readonly readingMm: number;
  /** How far off the reading itself may be, mm. */
  readonly toleranceMm: number;
}

export interface FieldReadingComparison {
  /** agrees: within the reading's tolerance. not_comparable: the model doesn't hold what was measured; `reason` says why. */
  readonly status: "agrees" | "differs" | "not_comparable";
  readonly readingMm: number;
  readonly toleranceMm: number;
  readonly modelMm: number | null;
  /** Reading minus model. */
  readonly differenceMm: number | null;
  readonly reason: string | null;
}

const BASIS_WORDS = { frame: "frame", leaf: "leaf", clear: "clear opening" } as const;

/** The model's own length for `target`, mm, or why it has none to compare. */
function modelLength(elements: ModelState["elements"], target: FieldReadingTarget): number | string {
  const missing = (id: string) => `There is no ${id} in the model.`;
  if (target.of === "level_height") {
    if (target.from === target.to) return "Give two different levels.";
    const heights: number[] = [];
    for (const id of [target.from, target.to]) {
      const level = elements[id];
      if (!isLiveElement(level)) return missing(id);
      if (level.kind !== "level") return `${id} is not a level.`;
      heights.push(level.elevationMm);
    }
    return Math.abs((heights[1] ?? 0) - (heights[0] ?? 0));
  }
  const id = target.elementId;
  const el = elements[id];
  if (!isLiveElement(el)) return missing(id);
  if (target.of === "wall_length") {
    if (el.kind !== "wall") return `${id} is not a wall.`;
    return target.basis === "centerline" ? wallLength(el) : "The model holds a wall's length along its centreline. A face is shorter or longer where walls meet, so it isn't compared.";
  }
  if (el.kind !== "opening") return `${id} is not a door, window or opening.`;
  if (target.basis !== "rough_opening") return `The model holds the rough opening. A reading of the ${BASIS_WORDS[target.basis]} is smaller by the frame and its gaps, so it isn't compared.`;
  if (!isLiveElement(elements[el.hostId])) return missing(el.hostId);
  const hole = hostVoidsOf(elements, el.hostId).find((v) => v.elementId === el.id)?.profile;
  if (!hole) return `${id} cuts no hole in its wall.`;
  const along = hole.map((p) => (target.of === "opening_width" ? p.x : p.y));
  return Math.max(...along) - Math.min(...along);
}

export function compareFieldReading(model: Pick<ModelState, "elements">, reading: FieldReading): FieldReadingComparison {
  const { target, readingMm, toleranceMm } = reading;
  if (!(Number.isFinite(readingMm) && readingMm > 0)) throw new Error("Give the reading as a length above 0.");
  if (!(Number.isFinite(toleranceMm) && toleranceMm >= 0)) throw new Error("Give the reading's tolerance as a length of 0 or more.");
  const held = modelLength(model.elements, target);
  if (typeof held === "string") return { status: "not_comparable", readingMm, toleranceMm, modelMm: null, differenceMm: null, reason: held };
  const difference = readingMm - held;
  const agrees = Math.abs(difference) <= toleranceMm + 1e-6;
  const tenth = Math.round(held * 10) / 10;
  // Where a tenth would round the difference away, give both in full.
  const fine = !agrees && Math.round(difference * 10) === 0;
  return { status: agrees ? "agrees" : "differs", readingMm, toleranceMm, modelMm: fine ? held : tenth, differenceMm: fine ? difference : Math.round(difference * 10) / 10 + 0, reason: null };
}
