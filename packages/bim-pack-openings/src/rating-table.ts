/**
 * OP-2: the rating table record. Lint has no firm or project library, so the rule reads only rating tables
 * saved in the model as catalog records; firm vs project comes from each record's `scope`. The add-on ships
 * no numbers of its own and never falls back to any.
 */
import { catalogRecords, type BimElement, type CatalogEntryTypeRow } from "@permitzip/bim-kernel";
import { lookupTableProblems, lookupTableSchema } from "@permitzip/bim-pack/runtime";
import { z } from "zod";
import { RATING_TABLE_DOOR_COLUMN, RATING_TABLE_PREFIX, RATING_TABLE_SLOT, RATING_TABLE_TYPE, RATING_TABLE_WALL_COLUMN } from "./ids";

export const RATING_TABLE_SCHEMA = lookupTableSchema
  .extend({
    type: z.literal(RATING_TABLE_TYPE),
    id: z.string().trim().min(1).max(80),
    slot: z.literal(RATING_TABLE_SLOT),
    scope: z.enum(["project", "firm"]).default("project"),
  })
  .strict()
  .superRefine((t, ctx) => {
    for (const message of lookupTableProblems(t)) ctx.addIssue({ code: "custom", message });
  });

export type RatingTableEntry = z.infer<typeof RATING_TABLE_SCHEMA>;

declare module "@permitzip/bim-kernel" {
  interface CatalogEntryTypes {
    "openings.rating_table": RatingTableEntry;
  }
}

export const RATING_TABLE_ROW: CatalogEntryTypeRow = {
  type: RATING_TABLE_TYPE,
  idPrefix: RATING_TABLE_PREFIX,
  label: "Rating table",
  schema: RATING_TABLE_SCHEMA,
  nameOf: (entry) => {
    const v = Reflect.get(entry, "id");
    return typeof v === "string" ? v : "";
  },
};

export const RATING_TABLE_ROWS: readonly CatalogEntryTypeRow[] = [RATING_TABLE_ROW];

export type TableLookup =
  | { readonly s: "none" }
  | { readonly s: "duplicates"; readonly scope: "project" | "firm"; readonly ids: readonly string[] }
  | { readonly s: "bad"; readonly name: string; readonly problem: string }
  | { readonly s: "no_row"; readonly name: string }
  | { readonly s: "ok"; readonly name: string; readonly minHours: number };

interface ParsedTables {
  readonly project: readonly RatingTableEntry[];
  readonly firm: readonly RatingTableEntry[];
}

type Elements = Readonly<Record<string, BimElement>>;

/** Parsed tables per model state (keyed by the elements record, so severity overrides share it). */
const parsedCache = new WeakMap<Elements, ParsedTables>();

function tablesOf(elements: Elements): ParsedTables {
  const known = parsedCache.get(elements);
  if (known) return known;
  const project: RatingTableEntry[] = [];
  const firm: RatingTableEntry[] = [];
  for (const rec of catalogRecords({ elements }, RATING_TABLE_TYPE)) {
    const parsed = RATING_TABLE_SCHEMA.safeParse(rec.entry);
    if (!parsed.success) continue;
    (parsed.data.scope === "firm" ? firm : project).push(parsed.data);
  }
  const out = { project, firm };
  parsedCache.set(elements, out);
  return out;
}

const SAME = 1e-6;

/** The minimum door rating, in hours, the one applicable table gives a wall of `wallHours`. */
export function minDoorRating(elements: Elements, wallHours: number): TableLookup {
  const { project, firm } = tablesOf(elements);
  const scope = project.length > 0 ? "project" : "firm";
  const pool = scope === "project" ? project : firm;
  if (pool.length === 0) return { s: "none" };
  if (pool.length > 1) return { s: "duplicates", scope, ids: pool.map((t) => t.id) };
  const table = pool[0]!;
  const problems = lookupTableProblems(table);
  if (problems.length > 0) return { s: "bad", name: table.name, problem: problems[0]! };
  const wi = table.columns.findIndex((c) => c.key === RATING_TABLE_WALL_COLUMN);
  const di = table.columns.findIndex((c) => c.key === RATING_TABLE_DOOR_COLUMN);
  if (wi < 0) return { s: "bad", name: table.name, problem: `no ${RATING_TABLE_WALL_COLUMN} column` };
  if (di < 0) return { s: "bad", name: table.name, problem: `no ${RATING_TABLE_DOOR_COLUMN} column` };
  const mins: unknown[] = [];
  for (const row of table.rows) {
    const w = row[wi];
    if (typeof w === "number" && Math.abs(w - wallHours) <= SAME) mins.push(row[di]);
  }
  if (mins.length === 0) return { s: "no_row", name: table.name };
  const first = mins[0];
  if (typeof first !== "number" || !Number.isFinite(first) || first < 0) return { s: "bad", name: table.name, problem: `the minimum door rating for a ${wallHours} h wall isn't a number` };
  if (mins.some((m) => typeof m !== "number" || Math.abs(m - first) > SAME)) return { s: "bad", name: table.name, problem: `rows for a ${wallHours} h wall disagree` };
  return { s: "ok", name: table.name, minHours: first };
}
