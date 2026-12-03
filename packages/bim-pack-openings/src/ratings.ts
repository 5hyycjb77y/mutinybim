/**
 * One rating classifier for doors and walls, on the "fire_resistance" rating kind (the Architecture
 * add-on registers it). Five states: the kind is missing, rated, unrated, text that doesn't read as a
 * time, and a value that reads but is beyond the kind's top level ("90" read as 90 hours).
 */
import { elementTypeValue, type BimElement } from "@permitzip/bim-kernel";
import { ratingKindRow, ratingOf, type RatingKindRow } from "@permitzip/bim-kernel/rated-routes";
import { FIRE_RESISTANCE_KIND } from "./ids";

export type RatingState =
  | { readonly s: "missing" }
  | { readonly s: "rated"; readonly hours: number }
  | { readonly s: "unrated" }
  | { readonly s: "unreadable"; readonly key: string; readonly raw: string }
  | { readonly s: "implausible"; readonly key: string; readonly raw: string; readonly hours: number };

type Elements = Readonly<Record<string, BimElement>>;

const UNRATED_WORDS = new Set(["", "nr", "n/a", "na", "none", "non-rated", "unrated", "-"]);
const ZERO_TIME = /^0+(?:\.0+)?\s*(?:min|minutes?|h|hr|hrs|hours?)?$/;

/** Values that mean "no rating" rather than a rating that doesn't read. */
export function isUnratedLike(v: unknown): boolean {
  if (v === undefined || v === null || v === false) return true;
  if (typeof v === "number") return Number.isFinite(v) && v <= 0;
  if (typeof v === "string") {
    const t = v.trim().toLowerCase();
    return UNRATED_WORDS.has(t) || ZERO_TIME.test(t);
  }
  return false;
}

/** The rating kind row in force, or null. Call inside a rule run, never at module load. */
export function fireResistanceRow(): RatingKindRow | null {
  return ratingKindRow(FIRE_RESISTANCE_KIND);
}

export function ratingState(elements: Elements, el: BimElement): RatingState {
  const row = fireResistanceRow();
  if (!row) return { s: "missing" };
  const hours = ratingOf(elements, el, FIRE_RESISTANCE_KIND);
  if (hours !== null) {
    const levels = row.levels ?? [];
    if (levels.length > 0 && hours > Math.max(...levels) + 1e-9) {
      for (const key of row.parameterKeys) {
        const v = elementTypeValue(elements, el, key);
        if (!isUnratedLike(v)) return { s: "implausible", key, raw: String(v), hours };
      }
      return { s: "implausible", key: row.parameterKeys[0] ?? "", raw: String(hours), hours };
    }
    return { s: "rated", hours };
  }
  for (const key of row.parameterKeys) {
    const v = elementTypeValue(elements, el, key);
    if (!isUnratedLike(v)) return { s: "unreadable", key, raw: String(v) };
  }
  return { s: "unrated" };
}
