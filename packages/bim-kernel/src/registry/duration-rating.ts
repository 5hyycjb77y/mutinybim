// SPDX-License-Identifier: Apache-2.0
import { readDurationText } from "@permitzip/bim-units";
import { elementValueSource } from "../elements/types";
import { isLiveElement } from "../store";
import type { BimElement } from "../types";

/** What a rating is often written with: "1 hour shaft", "wall: 1-1/2 hr", "2-hour shaft enclosure". */
const LABEL_BEFORE = /^(?:shaft|wall|floor|ceiling|assembly|fire rating|rated)\s*:?\s+/i;
const LABEL_AFTER = /(?:\s+(?:rated|shaft|wall|floor|ceiling|assembly|enclosure|barrier|partition))+$/i;
const MAX_LABELLED = 120;

/**
 * The one reading of a written rating. It takes one explicit time, alone or with a construction label. Ranges,
 * negations and two times stay unread. A bare number stands only alone, and needs a maximum in the rating system's own scale.
 */
export function durationRatingHours(text: string, maximumBareHours: number | null): number | null {
  const duration = readDurationText(text);
  if (duration.s === "unreadable" && text.length <= MAX_LABELLED) {
    const inside = readDurationText(text.trim().replace(LABEL_BEFORE, "").replace(LABEL_AFTER, ""));
    return inside.s === "minutes" ? inside.minutes / 60 : null;
  }
  if (duration.s === "minutes") return duration.minutes / 60;
  return duration.s === "no_unit" && maximumBareHours !== null && duration.number <= maximumBareHours + 1e-9 ? duration.number : null;
}

const NOT_RATED = /^(?:-|n\/?r|n\/?a|none|no|(?:un|non[- ]?|not )rated)$/i;

/** Whether a value says there is no rating: "NR", "Not rated", "N/A", "0 min" or 0. A blank says nothing, so it is false. */
export function saysNotRated(value: unknown): boolean {
  if (typeof value === "string" && NOT_RATED.test(value.trim())) return true;
  const time = readDurationText(value);
  return time.s === "minutes" ? time.minutes === 0 : time.s === "no_unit" && time.number === 0;
}

export interface DurationRating {
  readonly hours: number | null;
  readonly raw: string;
  readonly from: "type" | "instance";
  readonly numeric: boolean;
}

/**
 * Resolve separate numeric hours and written duration parameters on a live element.
 * A valid numeric parameter has priority, including when inherited. Unknown wording
 * stays visible so listings and schedules can distinguish it from an unrated assembly.
 * A time written in the numeric parameter ("1 HR") reads as that time.
 * For exchange preserve even explicit unrated wording ("NR") on the text
 * parameter, but never export a numeric parameter that doesn't read as a rating.
 */
export function durationRatingSource(
  elements: Readonly<Record<string, BimElement>>,
  el: BimElement,
  hoursKey: string,
  textKey: string,
  maximumBareHours: number,
  use: "review" | "exchange" = "review",
): DurationRating | null {
  if (!isLiveElement(el)) return null;
  function live(key: string) {
    const { value, from } = elementValueSource(elements, el, key);
    if (!from || (from === "type" && !("typeId" in el && typeof el.typeId === "string" && isLiveElement(elements[el.typeId])))) return null;
    return { value, from };
  }
  const numeric = live(hoursKey);
  if (numeric && typeof numeric.value === "number" && Number.isFinite(numeric.value) && numeric.value > 0) {
    return { hours: numeric.value, raw: String(numeric.value), from: numeric.from, numeric: true };
  }
  for (const source of [live(textKey), numeric]) {
    if (!source || (typeof source.value !== "string" && typeof source.value !== "number")) continue;
    if (use === "exchange" && typeof source.value !== "string") continue;
    const raw = String(source.value).trim();
    if (!raw || (use === "review" && saysNotRated(raw))) continue;
    const read = typeof source.value === "string" ? durationRatingHours(raw, maximumBareHours) : null, hours = read !== null && read > 0 ? read : null;
    if (use === "exchange" && source === numeric && hours === null) continue;
    return { hours, raw, from: source.from, numeric: false };
  }
  return null;
}
