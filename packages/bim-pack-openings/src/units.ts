/**
 * Column units the add-on's saved tables accept. A cell is converted to the unit its rule compares in, so a table
 * written in minutes or metres means what it says; any other unit is refused when the table is saved.
 */
const HOURS: Readonly<Record<string, number>> = { "": 1, h: 1, hr: 1, hrs: 1, hour: 1, hours: 1, min: 1 / 60, mins: 1 / 60, minute: 1 / 60, minutes: 1 / 60 };
const MILLIMETRES: Readonly<Record<string, number>> = { "": 1, mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };

const factor = (table: Readonly<Record<string, number>>, unit: string | undefined): number | null => table[(unit ?? "").trim().toLowerCase()] ?? null;

/** Hours per one of `unit` (none means hours), or null when it isn't a time. */
export const hoursPer = (unit: string | undefined): number | null => factor(HOURS, unit);

/** Millimetres per one of `unit` (none means millimetres), or null when it isn't a length. */
export const millimetresPer = (unit: string | undefined): number | null => factor(MILLIMETRES, unit);

interface Column {
  readonly key: string;
  readonly unit?: string | undefined;
}

/** A problem for each named column whose unit doesn't convert. */
export function unitProblems(columns: readonly Column[], keys: readonly string[], per: (unit: string | undefined) => number | null, words: string): string[] {
  return columns.filter((c) => keys.includes(c.key) && per(c.unit) === null).map((c) => `column ${c.key} is in "${c.unit ?? ""}", which isn't ${words}`);
}
