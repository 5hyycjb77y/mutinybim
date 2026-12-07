/**
 * The override list: a per-element list of the fields allowed to differ between two outcomes, each with a reason.
 * The check fails on any difference no entry lists, and on any entry whose element no longer differs in the fields
 * it lists (a stale entry), so the list can't quietly outgrow what it explains.
 *
 * Origin: Station 9's heavy chain at c4b03d6c, where each element an engine change rebuilds differently is listed with
 * the fields that may differ (benchmarks/station-9/heavy/chain/expected.json:43-93). run-chain.mts reads the list at
 * :91-101 and fails on an unlisted difference (:143-148) or a listed element that builds as before (:156).
 *
 * Fitted to the maintainer's rebase: `checkRebase` compares what the commands did on the base (`base` ->
 * `originalAfter`) with what they did on the new head (`head` -> `rebasedAfter`). A `rebased` result whose outcome
 * differs in a way no entry lists becomes a conflict.
 *
 * Material for review, not kernel code: it lives beside the fixtures as a test helper.
 */
import type { BimElement, ModelState, RebaseCommandsResult } from "../../src";

export interface OverrideEntry {
  readonly elementId: string;
  /** Top-level fields, or `values.<key>` for one value; ADDED / REMOVED when the element itself appears or goes. */
  readonly fields: readonly string[];
  readonly reason: string;
}

/** The element exists only in the actual outcome (Station 9: "added"). */
export const ADDED = "(added)";
/** The element exists only in the expected outcome (Station 9: "not built"). */
export const REMOVED = "(removed)";

export interface OverrideResult {
  readonly ok: boolean;
  /** Differences no entry lists, by element. */
  readonly unexplained: readonly { readonly elementId: string; readonly fields: readonly string[] }[];
  /** Entries whose element no longer differs in any field they list. */
  readonly stale: readonly OverrideEntry[];
  /** Differences an entry covers, with its reason. */
  readonly explained: readonly { readonly elementId: string; readonly fields: readonly string[]; readonly reason: string }[];
}

/** Bookkeeping a merge ignores too (merge.ts IGNORED_MERGE_KEYS). */
const IGNORED = new Set(["version", "authoredRev"]);
/** Stands for a field a command dropped, in an effect. */
const GONE = "(field dropped)";
type Flat = ReadonlyMap<string, unknown>;

/** A record as field -> value, with `values` opened up one level as `values.<key>` (as Station 9's check does). */
function flatten(rec: object): Flat {
  const out = new Map<string, unknown>();
  for (const [k, v] of Object.entries(rec)) {
    if (IGNORED.has(k)) continue;
    if (k === "values" && v && typeof v === "object" && !Array.isArray(v)) {
      for (const [vk, vv] of Object.entries(v)) out.set(`values.${vk}`, vv);
    } else out.set(k, v);
  }
  return out;
}

/** JSON with sorted keys, so key order never counts as a difference. */
function canon(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) =>
    x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x,
  ) ?? "undefined";
}

function differingFlat(a: Flat | null, b: Flat | null): string[] {
  if (a === null && b === null) return [];
  if (a === null) return [ADDED];
  if (b === null) return [REMOVED];
  const fields: string[] = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) if (canon(a.get(k)) !== canon(b.get(k))) fields.push(k);
  return fields.sort();
}

/** The fields that differ between two records of one element (ADDED or REMOVED when one side has none). */
export function differingFields(expected: BimElement | null | undefined, actual: BimElement | null | undefined): string[] {
  return differingFlat(expected ? flatten(expected) : null, actual ? flatten(actual) : null);
}

function judge(differences: ReadonlyMap<string, readonly string[]>, entries: readonly OverrideEntry[]): OverrideResult {
  const byId = new Map<string, OverrideEntry[]>();
  for (const e of entries) byId.set(e.elementId, [...(byId.get(e.elementId) ?? []), e]);
  const unexplained: { elementId: string; fields: string[] }[] = [];
  const explained: { elementId: string; fields: string[]; reason: string }[] = [];
  for (const [elementId, fields] of differences) {
    const listed = byId.get(elementId) ?? [];
    const allowed = new Set(listed.flatMap((e) => e.fields));
    const bad = fields.filter((f) => !allowed.has(f));
    if (bad.length > 0) unexplained.push({ elementId, fields: bad });
    const covered = fields.filter((f) => allowed.has(f));
    if (covered.length > 0) explained.push({ elementId, fields: covered, reason: listed.map((e) => e.reason).join("; ") });
  }
  const stale = entries.filter((e) => !e.fields.some((f) => (differences.get(e.elementId) ?? []).includes(f)));
  return { ok: unexplained.length === 0 && stale.length === 0, unexplained, stale, explained };
}

/**
 * Compare two outcomes element by element (`ids`, or every id in either) and judge the differences against the list.
 * An entry allows its fields to differ; it doesn't require all of them to. It is stale when none of them differ.
 */
export function checkOverrides(
  expected: Readonly<Record<string, BimElement | undefined>>,
  actual: Readonly<Record<string, BimElement | undefined>>,
  entries: readonly OverrideEntry[],
  ids: Iterable<string> = new Set([...Object.keys(expected), ...Object.keys(actual)]),
): OverrideResult {
  const differences = new Map<string, readonly string[]>();
  for (const id of ids) {
    const fields = differingFields(expected[id], actual[id]);
    if (fields.length > 0) differences.set(id, fields);
  }
  return judge(differences, entries);
}

/**
 * What a run of commands did to one element: its whole record when it added it, REMOVED when it removed it, else
 * only the fields it changed, with their new values (GONE for a field it dropped). An untouched element is empty.
 */
function effectOf(before: ModelState, after: ModelState, id: string): Flat {
  const b = before.elements[id];
  const a = after.elements[id];
  if (!a) return new Map(b ? [[REMOVED, true]] : []);
  const fa = flatten(a);
  if (!b) return fa;
  const fb = flatten(b);
  const out = new Map<string, unknown>();
  for (const k of new Set([...fa.keys(), ...fb.keys()])) {
    if (canon(fa.get(k)) !== canon(fb.get(k))) out.set(k, fa.has(k) ? fa.get(k) : GONE);
  }
  return out;
}

export interface RebaseOverrideOutcome {
  /** `rebased` becomes `conflict` when the rebased outcome differs from the original in a way no entry lists. */
  readonly status: RebaseCommandsResult["status"];
  /** Why it is a conflict: the rebase's own refusals, or each unexplained difference and stale entry. */
  readonly reasons: readonly string[];
  /** Null when the rebase itself conflicted (there is no rebased outcome to compare). */
  readonly overrides: OverrideResult | null;
}

/**
 * Judge a `rebaseCommands` result against an override list: compare what the commands did on the base with what they
 * did on the new head, for every element either run touched. A difference Main's own edit explains (the host moved,
 * so the tap moved with it) needs an entry, with the reason a reviewer accepts it.
 */
export function checkRebase(base: ModelState, head: ModelState, result: RebaseCommandsResult, entries: readonly OverrideEntry[]): RebaseOverrideOutcome {
  if (result.status === "conflict" || !result.originalAfter || !result.rebasedAfter) {
    return { status: "conflict", reasons: result.conflicts.map((c) => `step ${c.stepIndex} (${c.commandType}) was refused: ${c.message}`), overrides: null };
  }
  const ids = new Set([...(result.originalDiff?.changedIds ?? []), ...(result.rebasedDiff?.changedIds ?? [])]);
  const differences = new Map<string, readonly string[]>();
  for (const id of ids) {
    const fields = differingFlat(effectOf(base, result.originalAfter, id), effectOf(head, result.rebasedAfter, id));
    if (fields.length > 0) differences.set(id, fields);
  }
  const overrides = judge(differences, entries);
  if (overrides.ok) return { status: result.status, reasons: [], overrides };
  const reasons = [
    ...overrides.unexplained.map((u) => `${u.elementId}: ${u.fields.join(", ")} ${u.fields.length === 1 ? "differs" : "differ"} from the original outcome, and no override lists ${u.fields.length === 1 ? "it" : "them"}`),
    ...overrides.stale.map((s) => `${s.elementId}: an override lists ${s.fields.join(", ")} ("${s.reason}"), but it no longer differs`),
  ];
  return { status: "conflict", reasons, overrides };
}
