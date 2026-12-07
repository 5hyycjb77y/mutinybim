import { ALL_RULES, inspectLintRules, LintEngine, readLintConfig, withPlacedParts, type Finding, type Ruleset, type Severity } from "@permitzip/bim-lint";
import {
  buildHistoryGraph,
  elementValues,
  rebaseCommands as kernelRebaseCommands,
  resolveThreeWayMerge,
  threeWayMerge,
  type BimElement,
  type BuildHistoryGraphInput,
  type Command,
  type ElementId,
  type HistoryGraph,
  type MergeResolution,
  type ModelState,
  type RebaseCommandsResult,
  type ThreeWayMerge,
} from "@permitzip/bim-kernel";
import { measureIn, type Measure } from "@permitzip/bim-units";
import type { ScriptContext } from "./context";
import { ScriptReadError } from "./slice";
import { onCompleteWorking, onWorkingWithTouched } from "./working";

/**
 * `checks`: the coordination check (clashes, clearances, documents) on the
 * model as the script has it so far, the same engine and rules the
 * Coordination panel and bim_lint_check run. Read only: a script decides
 * what to move and sends it with `ctx.edit`. Linked models are the host's,
 * so their clashes are not here.
 */

export const CLASH_TYPES = ["hard", "self", "soft", "clearance", "dedicated_space", "ceiling", "placement", "connectors", "junctions", "motion"] as const;
export type ClashType = (typeof CLASH_TYPES)[number];

export const CLASH_DETAIL_LEVELS = ["summary", "compact", "full"] as const;
export type ClashDetailLevel = (typeof CLASH_DETAIL_LEVELS)[number];

export const CLASH_SCOPES = ["touched", "level", "all"] as const;
export type ClashScope = (typeof CLASH_SCOPES)[number];

const RULES_FOR_TYPE: Readonly<Record<ClashType, readonly string[]>> = {
  hard: ["clash-hard"],
  self: ["clash-self"],
  soft: ["clash-soft"],
  clearance: ["clearance-intrusion"],
  dedicated_space: ["dedicated-space-intrusion"],
  ceiling: ["duct-ceiling-clearance"],
  placement: ["outside-building", "floating-equipment", "buried-equipment", "no-host"],
  junctions: ["wall-junction-target", "wall-junction-coverage", "wall-junction-base-target"],
  connectors: ["connector-touching-not-joined", "connector-shape-size-mismatch", "connector-end-type-mismatch", "connector-service-mismatch"],
  // A part that moves, stepped through its travel: each finding carries `motion` (where in the travel, the body, depth, gap, sampling bound).
  // clash-motion-untested says what of a travel couldn't be checked.
  motion: ["clash-motion", "clash-motion-near", "clash-motion-self", "clash-motion-untested"],
};

const SEVERITY_RANK: Readonly<Record<Severity, number>> = { error: 0, warning: 1, info: 2 };

export interface ClashCheckSpec {
  /** "coordination" (default: hard and soft clashes, clearances), "default", "documents" or "issue". */
  readonly ruleset?: Ruleset;
  /** Filter findings to specific clash categories ("hard", "self", "soft", "clearance", "dedicated_space", "ceiling", "placement", "connectors", "junctions", "motion"). */
  readonly types?: readonly ClashType[];
  /** Minimum severity to include ("error", "warning", or "info"). */
  readonly minSeverity?: Severity;
  /** "touched" (only elements this script created or edited), "level", or "all" (default for checks.clashes). */
  readonly scope?: ClashScope;
  /** One level's findings only (its name). */
  readonly level?: string;
  /** Only findings near these elements. */
  readonly ids?: readonly string[];
  /** Overlap smaller than this is not a hard clash (default 1/2"). */
  readonly tolerance?: Measure;
  /** Minimum clearance between MEP services (default 1"). */
  readonly softClearance?: Measure;
  /** Minimum clearance to architecture/structure (default 2"). */
  readonly structureClearance?: Measure;
  /** Maximum findings to return (default 20, max 100). */
  readonly maxFindings?: number;
  /** Rules to leave out. */
  readonly skipRules?: readonly string[];
}

export interface ClashReportSpec extends ClashCheckSpec {
  /** Response verbosity: "summary" (counts only), "compact" (rule/severity/elements/level/message), or "full" (adds coordinates & fix hints). Default "compact". */
  readonly detail?: ClashDetailLevel;
}

export interface RawClashReportOptions {
  readonly scope?: ClashScope;
  readonly ruleset?: Ruleset;
  readonly types?: readonly ClashType[];
  readonly minSeverity?: Severity;
  readonly detail?: ClashDetailLevel;
  readonly level?: string;
  readonly ids?: readonly string[];
  readonly toleranceIn?: number;
  readonly softClearanceIn?: number;
  readonly structureClearanceIn?: number;
  readonly maxFindings?: number;
  readonly skipRules?: readonly string[];
}

export interface CompactClashFinding {
  readonly rule: string;
  readonly severity: Severity;
  readonly elements: readonly string[];
  readonly level: string;
  readonly message: string;
  /** What the rule reviewed when that is not a model element (a library code, a saved table, a pricing baseline); part of the finding's id. */
  readonly subject?: string;
  /** A motion finding's numbers (a moving part through its travel); `detail: "full"` carries them on the finding itself. */
  readonly motion?: Finding["motion"];
}

export interface ClashReport {
  readonly scope: ClashScope;
  readonly detail: ClashDetailLevel;
  readonly total: number;
  readonly shown: number;
  readonly by_severity: { readonly error: number; readonly warning: number; readonly info: number };
  readonly by_rule: Readonly<Record<string, number>>;
  readonly findings?: readonly (CompactClashFinding | Finding)[];
  /** What couldn't be checked here, and why: clash rules asked for that couldn't run (no geometry engine for a moving part's travel), and a moving part's travel that couldn't be checked or vouched for (with the elements it concerns), whatever the severity filter. A total of 0 doesn't mean clear for them. Absent when everything ran. */
  readonly not_checked?: readonly ClashNotChecked[];
}

/** One thing a clash check couldn't check, and why (`ClashReport.not_checked`). */
export interface ClashNotChecked {
  readonly rule: string;
  readonly reason: string;
  /** The elements it concerns, when it is about some (a moving part, and an obstacle it couldn't be checked against). */
  readonly elements?: readonly string[];
  readonly untestedSelfPairs?: Finding["untestedSelfPairs"];
}

/** An in-process list. Direct JSON retains incomplete coverage. Use ClashReport to retain coverage when transforming findings. */
export type ClashFindings = readonly Finding[] & { readonly not_checked?: readonly ClashNotChecked[] };

const IN_PER_MM = 1 / 25.4;

function inches(m: Measure, what: string): number {
  if (m.kind !== "length") throw new Error(`${what} is a length; the value given is a ${m.kind}.`);
  return measureIn(m, "mm") * IN_PER_MM;
}

function allowedRules(types: readonly ClashType[] | undefined): ReadonlySet<string> | null {
  if (!types || types.length === 0) return null;
  const out = new Set<string>();
  for (const t of types) {
    const list = RULES_FOR_TYPE[t];
    if (list) for (const r of list) out.add(r);
  }
  return out;
}

/** Runs `@permitzip/bim-lint` on `model` with configurable clash types, severity, scope, tolerances and cap; what couldn't be checked rides on the array as `not_checked`. */
export function evaluateClashes(model: ModelState, options: RawClashReportOptions = {}, touchedIds: readonly string[] = []): ClashFindings {
  const { findings, notChecked } = runClashes(model, options, touchedIds);
  return notChecked.length ? coveredFindings(findings, findings, notChecked, options) : findings;
}

function coveredFindings(all: readonly Finding[], shown: readonly Finding[], notChecked: readonly ClashNotChecked[], options: RawClashReportOptions): ClashFindings {
  return withCoverage(shown, notChecked, () => formatReport(all, notChecked, { ...options, detail: "full" }, shown.length));
}

function withCoverage<T>(items: readonly T[], notChecked: readonly ClashNotChecked[], serialize?: () => unknown) {
  const list = Object.assign([...items], { not_checked: notChecked });
  Object.defineProperties(list, {
    toJSON: { value: serialize ?? (() => ({ total: list.length, findings: [...list], not_checked: notChecked })) },
    map: { value: <U>(callback: (value: T, index: number, array: T[]) => U, thisArg?: unknown) =>
      withCoverage(Array.prototype.map.call(list, callback, thisArg) as U[], notChecked) },
    slice: { value: (start?: number, end?: number) => withCoverage(Array.prototype.slice.call(list, start, end) as T[], notChecked) },
    filter: { value: (callback: (value: T, index: number, array: T[]) => unknown, thisArg?: unknown) =>
      withCoverage(Array.prototype.filter.call(list, callback, thisArg) as T[], notChecked) },
  });
  return list;
}

const CLASH_RULES: ReadonlySet<string> = new Set(Object.values(RULES_FOR_TYPE).flat());

/** The findings, and the clash rules asked for that couldn't run here and why. */
function runClashes(model: ModelState, options: RawClashReportOptions, touchedIds: readonly string[]): { readonly findings: readonly Finding[]; readonly notChecked: readonly ClashNotChecked[] } {
  const scope: ClashScope = options.scope ?? "all";
  const ids =
    options.ids && options.ids.length > 0
      ? options.ids
      : scope === "touched"
        ? touchedIds
        : undefined;
  // A clash type left out isn't run at all, not run and dropped: a part's travel is stepped only when motion is asked for.
  const rules = allowedRules(options.types);
  const notChecked: ClashNotChecked[] = [];
  const notAsked = rules ? Object.values(RULES_FOR_TYPE).flatMap((list) => list.filter((r) => !rules.has(r))) : [];
  const disabled = [...(options.skipRules ?? []), ...notAsked];
  const config = readLintConfig({
    ruleset: options.ruleset ?? "coordination",
    include_linked: false,
    ...(options.toleranceIn !== undefined ? { tolerance_in: options.toleranceIn } : {}),
    ...(options.softClearanceIn !== undefined ? { soft_clearance_in: options.softClearanceIn } : {}),
    ...(options.structureClearanceIn !== undefined ? { structure_clearance_in: options.structureClearanceIn } : {}),
    ...(disabled.length > 0 ? { disabled_rules: disabled } : {}),
  });
  for (const rule of inspectLintRules(ALL_RULES, config)) {
    if (rule.pack !== "motion" || rule.enabled || (rules && !rules.has(rule.id))) continue;
    const reason = options.skipRules?.includes(rule.id) ? "This motion rule was disabled by skipRules." : `The ${config.ruleset} ruleset does not include this motion rule.`;
    notChecked.push({ rule: rule.id, reason });
  }
  if (scope === "touched" && (!ids || ids.length === 0)) return { findings: [], notChecked };

  const levelQuery = options.level?.trim().toLowerCase();
  const level = levelQuery ? elementValues(model.elements).find(
    (el) => el.kind === "level" && (el.id.toLowerCase() === levelQuery || el.name.toLowerCase() === levelQuery),
  ) : undefined;
  const wantedLevel = level?.kind === "level" ? level.name : levelQuery;
  const engine = new LintEngine();
  engine.build(model);
  const raw = engine.check({
    config,
    ...(wantedLevel ? { level: wantedLevel } : {}),
    ...(ids && ids.length > 0 ? { ids } : {}),
  });
  for (const a of engine.availability(config)) {
    if (!a.available && CLASH_RULES.has(a.rule) && (!rules || rules.has(a.rule))) notChecked.push({ rule: a.rule, reason: a.reason ?? "" });
  }

  const minRank = options.minSeverity ? SEVERITY_RANK[options.minSeverity] : 2;
  // A part type has no body of its own: its findings name the parts placed from it, as the engine's scope does.
  const idSet = ids && ids.length > 0 ? new Set(withPlacedParts(ids, model)) : null;
  const inScope = (f: Finding): boolean => {
    if (rules && !rules.has(f.rule)) return false;
    return !(scope === "touched" && idSet && !f.elementIds.some((id) => idSet.has(id)));
  };
  const findings = raw.filter((f) => inScope(f) && SEVERITY_RANK[f.severity] <= minRank);
  // What a travel couldn't check is coverage, not a finding to filter by severity: it is said whatever the filter.
  for (const f of raw) if (f.rule === "clash-motion-untested" && inScope(f)) {
    notChecked.push({ rule: f.rule, reason: f.message, elements: f.elementIds, ...(f.untestedSelfPairs ? { untestedSelfPairs: f.untestedSelfPairs } : {}) });
  }
  return { findings, notChecked };
}

/** A finding as the compact report lists it. */
export function compactClashFinding(f: Finding): CompactClashFinding {
  return { rule: f.rule, severity: f.severity, elements: f.elementIds, level: f.at.level, message: f.message, ...(f.subject ? { subject: f.subject } : {}), ...(f.motion ? { motion: f.motion } : {}) };
}

/** Formats clash findings into a summary, compact, or full report for scripts and `bim_run_script`. */
export function evaluateClashReport(model: ModelState, options: RawClashReportOptions = {}, touchedIds: readonly string[] = []): ClashReport {
  const { findings, notChecked } = runClashes(model, options, touchedIds);
  const max = Math.max(1, Math.min(100, Math.round(options.maxFindings ?? 20)));
  return formatReport(findings, notChecked, options, max);
}

function formatReport(all: readonly Finding[], notChecked: readonly ClashNotChecked[], options: RawClashReportOptions, maxFindings: number): ClashReport {
  const scope: ClashScope = options.scope ?? "all";
  const detail: ClashDetailLevel = options.detail ?? "compact";
  const coverage = notChecked.length > 0 ? { not_checked: notChecked } : {};
  const bySeverity = { error: 0, warning: 0, info: 0 };
  const byRule: Record<string, number> = {};
  for (const f of all) {
    bySeverity[f.severity] += 1;
    byRule[f.rule] = (byRule[f.rule] ?? 0) + 1;
  }
  if (detail === "summary") {
    return { scope, detail, total: all.length, shown: 0, by_severity: bySeverity, by_rule: byRule, ...coverage };
  }
  const sliced = all.slice(0, maxFindings);
  const findings = detail === "full" ? sliced : sliced.map(compactClashFinding);
  return { scope, detail, total: all.length, shown: findings.length, by_severity: bySeverity, by_rule: byRule, findings, ...coverage };
}

function toRawOptions(spec: ClashCheckSpec & { readonly detail?: ClashDetailLevel }): RawClashReportOptions {
  return {
    ...(spec.scope ? { scope: spec.scope } : {}),
    ...(spec.ruleset ? { ruleset: spec.ruleset } : {}),
    ...(spec.types ? { types: spec.types } : {}),
    ...(spec.minSeverity ? { minSeverity: spec.minSeverity } : {}),
    ...(spec.detail ? { detail: spec.detail } : {}),
    ...(spec.level ? { level: spec.level } : {}),
    ...(spec.ids ? { ids: spec.ids } : {}),
    ...(spec.tolerance ? { toleranceIn: inches(spec.tolerance, "Tolerance") } : {}),
    ...(spec.softClearance ? { softClearanceIn: inches(spec.softClearance, "Soft clearance") } : {}),
    ...(spec.structureClearance ? { structureClearanceIn: inches(spec.structureClearance, "Structure clearance") } : {}),
    ...(spec.maxFindings !== undefined ? { maxFindings: spec.maxFindings } : {}),
    ...(spec.skipRules ? { skipRules: spec.skipRules } : {}),
  };
}

export type ElementSnapshotMap = Readonly<Record<string, BimElement | null | undefined>>;

export interface MergeBranchesSpec {
  /** Common ancestor element map (or ModelState). */
  readonly base: ModelState | ElementSnapshotMap;
  /** Target side ("ours") element map; defaults to the live working model. */
  readonly ours?: ModelState | ElementSnapshotMap;
  /** Incoming branch ("theirs") element map (or ModelState). */
  readonly theirs: ModelState | ElementSnapshotMap;
  /** Optional explicit element IDs changed on `theirs` (inferred automatically when omitted). */
  readonly changedOnTheirs?: readonly string[];
  /** Optional explicit element IDs changed on `ours` (inferred automatically when omitted). */
  readonly changedOnOurs?: readonly string[];
  /** Optional per-element or per-field conflict resolutions supplied by the agent or reviewer. */
  readonly resolutions?: readonly MergeResolution[];
}

export interface MergeBranchesReport extends ThreeWayMerge {
  readonly clean: boolean;
}

export interface RebaseCommandsSpec {
  /** Base model snapshot the commands were originally authored against. */
  readonly base: ModelState;
  /** Optional explicit target head model snapshot; defaults to the live working model (requires a complete read). */
  readonly head?: ModelState;
  /** Ordered commands to replay onto the target head. */
  readonly commands: readonly Command[];
  /** Optional governing determination IDs explicitly acknowledged during rebase. */
  readonly overrideDeterminationIds?: readonly string[];
}

function assertNotPartialSlice(src: unknown, label: string, helper: string): void {
  if (
    src &&
    typeof src === "object" &&
    "reads" in src &&
    "elements" in src &&
    (src as { complete?: unknown }).complete !== true
  ) {
    throw new ScriptReadError(`${helper} cannot use an incomplete model slice for ${label}. Set reads: { all: true } or pass a complete snapshot.`);
  }
}

function asElementMap(src: ModelState | ElementSnapshotMap, label: string, helper: string): ElementSnapshotMap {
  assertNotPartialSlice(src, label, helper);
  return "elements" in src && typeof (src as ModelState).revision === "number"
    ? (src as ModelState).elements
    : (src as ElementSnapshotMap);
}

function inferChangedIds(base: ElementSnapshotMap, side: ElementSnapshotMap): ElementId[] {
  const keys = new Set<string>([...Object.keys(base), ...Object.keys(side)]);
  const changed: ElementId[] = [];
  for (const id of keys) {
    const a = base[id] ?? null;
    const b = side[id] ?? null;
    if (a === b) continue;
    if (JSON.stringify(a) !== JSON.stringify(b)) changed.push(id as ElementId);
  }
  return changed;
}

export const checks = {
  /** Every matching finding (worst first): rule, elements, location and fix hint. Supports filtering by `types`, `minSeverity`, `scope`, tolerances, and `maxFindings`. */
  clashes(ctx: ScriptContext, spec: ClashCheckSpec = {}): ClashFindings {
    const raw = toRawOptions(spec);
    return onWorkingWithTouched(ctx, "checks.clashes", (model, touchedIds) => {
      const all = evaluateClashes(model, raw, touchedIds);
      if (spec.maxFindings === undefined) return all;
      const shown = all.slice(0, Math.max(1, Math.min(100, Math.round(spec.maxFindings))));
      return all.not_checked ? coveredFindings(all, shown, all.not_checked, raw) : shown;
    });
  },
  /** Configurable clash & clearance report (`detail: "summary" | "compact" | "full"`) with counts by severity and rule. */
  clashReport(ctx: ScriptContext, spec: ClashReportSpec = {}): ClashReport {
    const raw = toRawOptions(spec);
    return onWorkingWithTouched(ctx, "checks.clashReport", (model, touchedIds) => evaluateClashReport(model, raw, touchedIds));
  },
  /** Field-level 3-way branch merge & conflict inspection/resolution: auto-merges disjoint field edits and returns structured per-field conflicts (`base / ours / theirs`) for agents or reviewers to resolve. */
  mergeBranches(ctx: ScriptContext, spec: MergeBranchesSpec): MergeBranchesReport {
    const runMerge = (model: ModelState): MergeBranchesReport => {
      const baseMap = asElementMap(spec.base, "base", "checks.mergeBranches");
      const oursMap = spec.ours !== undefined ? asElementMap(spec.ours, "ours", "checks.mergeBranches") : model.elements;
      const theirsMap = asElementMap(spec.theirs, "theirs", "checks.mergeBranches");
      const at = (m: ElementSnapshotMap) => (id: ElementId): BimElement | null => m[id] ?? null;
      const onTheirs = (spec.changedOnTheirs ?? inferChangedIds(baseMap, theirsMap)) as ElementId[];
      const onOurs = (spec.changedOnOurs ?? inferChangedIds(baseMap, oursMap)) as ElementId[];
      const merged =
        spec.resolutions && spec.resolutions.length > 0
          ? resolveThreeWayMerge(at(baseMap), at(oursMap), at(theirsMap), onTheirs, onOurs, spec.resolutions)
          : threeWayMerge(at(baseMap), at(oursMap), at(theirsMap), onTheirs, onOurs);
      return { ...merged, clean: merged.conflicts.length === 0 };
    };
    // A partial read can omit an existing record; that is not a deletion.
    return spec.ours === undefined
      ? onCompleteWorking(
          ctx,
          "checks.mergeBranches",
          runMerge,
          "checks.mergeBranches needs a complete working model when ours is omitted. Set reads: { all: true } or supply the full ours snapshot.",
        )
      : onWorkingWithTouched(ctx, "checks.mergeBranches", runMerge);
  },
  /** Rebase a command batch authored against an earlier `base` model onto the live working head (or an explicit `head` snapshot); preserves `originalDiff` even on conflict and surfaces structured `conflicts` + `blockingDeterminationIds`. */
  rebaseCommands(ctx: ScriptContext, spec: RebaseCommandsSpec): RebaseCommandsResult {
    assertNotPartialSlice(spec.base, "base", "checks.rebaseCommands");
    if (spec.head !== undefined) assertNotPartialSlice(spec.head, "head", "checks.rebaseCommands");
    const runRebase = (model: ModelState): RebaseCommandsResult =>
      kernelRebaseCommands(spec.base, spec.head ?? model, spec.commands, {
        ...(spec.overrideDeterminationIds ? { overrideDeterminationIds: spec.overrideDeterminationIds } : {}),
      });
    // A partial read can hide existing records or active governing determinations on head.
    return spec.head === undefined
      ? onCompleteWorking(
          ctx,
          "checks.rebaseCommands",
          runRebase,
          "checks.rebaseCommands needs a complete working model when head is omitted. Set reads: { all: true } or supply the full head snapshot.",
        )
      : onWorkingWithTouched(ctx, "checks.rebaseCommands", runRebase);
  },
  /** Build a deterministic Git-style branch, commit & version DAG (`lanes`, `nodes`, `edges`, ahead/behind counts) from Main + branch history. */
  historyGraph(_ctx: ScriptContext, spec: BuildHistoryGraphInput): HistoryGraph {
    return buildHistoryGraph(spec);
  },
};
