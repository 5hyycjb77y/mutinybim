/**
 * Durations as people write them on ratings and schedules ("60 min", "1 h", "1-hour", "1-1/2 hr", "90-minute"),
 * read into minutes while keeping the text as written. A number with no unit is never guessed as hours or minutes:
 * it reads as `no_unit`, so "90" can't pass for 90 minutes or 90 hours.
 */

export type DurationReading =
  /** Read: the minutes, the text as written and the unit it was written in. */
  | { readonly s: "minutes"; readonly minutes: number; readonly source: string; readonly unit: "min" | "h" }
  /** A number with no unit (a bare cell or a numeric value): the number, not a duration. */
  | { readonly s: "no_unit"; readonly number: number; readonly source: string }
  /** Nothing written. */
  | { readonly s: "blank" }
  /** Text that doesn't read as a duration. */
  | { readonly s: "unreadable"; readonly source: string };

// A whole or decimal number, then an optional fraction ("1-1/2", "1 1/2", "1/2"), then an optional unit.
const NUMBER = String.raw`(?:(\d+(?:\.\d+)?|\.\d+)(?:(?:\s+|-)(\d+)\/(\d+))?|(\d+)\/(\d+))`;
const UNIT = String.raw`\s*(?:-\s*)?(min|mins|minutes?|h|hr|hrs|hours?)`;
const DURATION = new RegExp(String.raw`^${NUMBER}(?:${UNIT}\.?)?$`, "i");

/** One written duration in minutes, with the text kept. */
export function readDurationText(value: unknown): DurationReading {
  if (value === undefined || value === null) return { s: "blank" };
  if (typeof value === "number") return Number.isFinite(value) ? { s: "no_unit", number: value, source: String(value) } : { s: "unreadable", source: String(value) };
  // A structured cell may have no string conversion or even a field named toString.
  if (typeof value !== "string") return { s: "unreadable", source: typeof value === "object" ? "[object]" : String(value) };
  const source = value;
  const text = value.trim();
  if (text === "") return { s: "blank" };
  const m = DURATION.exec(text);
  if (!m) return { s: "unreadable", source };
  const den = Number(m[3] ?? m[5] ?? 1);
  if (!Number.isFinite(den) || den === 0 || (m[2] !== undefined && m[1]?.includes("."))) return { s: "unreadable", source };
  const number = m[4] !== undefined ? Number(m[4]) / den : Number(m[1]) + (m[2] !== undefined ? Number(m[2]) / den : 0);
  // A nonzero decimal too small to represent must not read as a zero-minute rating.
  if (!Number.isFinite(number) || (number === 0 && /[1-9]/.test(m[1] ?? ""))) return { s: "unreadable", source };
  const unit = m[6]?.toLowerCase();
  if (unit === undefined) return { s: "no_unit", number, source };
  const hours = unit.startsWith("h");
  const minutes = hours ? number * 60 : number;
  if (!Number.isFinite(minutes)) return { s: "unreadable", source };
  return { s: "minutes", minutes, source, unit: hours ? "h" : "min" };
}

// The same number and unit inside longer text, never cut out of a longer number or word ("1,5 hr", "U415 hr", "2 hose").
const WITHIN = new RegExp(String.raw`(?<![\w.,/\u2044])${NUMBER}${UNIT}(?!\w)`, "gi");
const WORDS = ["one", "two", "three", "four"];
const BARE = String.raw`(\d+(?:\.\d+)?(?:(?:\s+|-)\d+\/\d+)?|\d+\/\d+|\.\d+|${WORDS.join("|")})`;
const JOIN = String.raw`(?:\s*(?:and\/or|and(?:\s+an?)?|to|or|[-\u2013\u2014/&+,])\s*|\s+)`;
/** A number with no unit of its own joined to a duration: the 1 of "1 to 2 hr", the 30 of "1 hr 30". */
const JOINED_BEFORE = new RegExp(String.raw`(?:^|[\s(])${BARE}${JOIN}$`, "i");
const JOINED_AFTER = new RegExp(String.raw`^\.?${JOIN}${BARE}(?=\s*(?:$|[,;)]|\.(?!\d)))`, "i");
const DAY = 24 * 60;

/**
 * The one duration in text that may say more ("2-hour shaft enclosure", "rated 1-1/2 hr", "2 hr per UL U415").
 * Text that is only a duration reads as `readDurationText` reads it. Longer text reads as `unreadable` when it holds
 * two different durations ("1 hr walls, 2 hr shaft", "1 to 2 hr", "1 hr 30 min"), one over a day, or a number that
 * can't be told whole. "min" also shortens "minimum" there, so it counts as time only beside "rated", "rating" or
 * "fire", or beside the same duration in another unit. A number over a day in the duration's unit ("UL 263, 2 hr")
 * is a name, not a second duration.
 */
export function findDurationText(value: unknown): DurationReading {
  const whole = readDurationText(value);
  if (whole.s !== "unreadable" || typeof value !== "string") return whole;
  let found: Extract<DurationReading, { s: "minutes" }> | null = null;
  let isTime = false;
  for (const m of value.matchAll(WITHIN)) {
    const read = readDurationText(m[0]);
    const before = value.slice(0, m.index);
    const after = value.slice(m.index + m[0].length);
    if (read.s !== "minutes" || read.minutes > DAY || /^\s*[-\u2013\u2212]$/.test(before)) return whole;
    const inUnit = read.unit === "h" ? 60 : 1;
    // What follows hours may be minutes: the 30 of "1 hr 30".
    for (const [text, units] of [[JOINED_BEFORE.exec(before)?.[1], [inUnit]], [JOINED_AFTER.exec(after)?.[1], [inUnit, 1]]] as const) {
      if (text === undefined) continue;
      const beside = readDurationText(text);
      const n = beside.s === "no_unit" ? beside.number : WORDS.indexOf(text.toLowerCase()) + 1;
      const other = units.map((u) => n * u).filter((x) => x <= DAY);
      if (other.length > 0 && !other.some((x) => Math.abs(x - read.minutes) <= 1e-9)) return whole;
    }
    if (found && Math.abs(found.minutes - read.minutes) > 1e-9) return whole;
    found ??= { ...read, source: value };
    isTime ||= !/^mins?$/i.test(m[6] ?? "") || /\brat(?:ed|ing)\W*$/i.test(before) || /^\W*(?:fire|rat(?:ed|ing))\b/i.test(after);
  }
  return found && isTime ? found : whole;
}
