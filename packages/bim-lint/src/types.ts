import { z } from "zod";
import type { Aabb, Convex, P3 } from "./geometry/convex";

export type Severity = "error" | "warning" | "info";

/** The rule packs this release ships. A pack's rules name their own (`zz`, the pack's namespace): an open string. */
export const KNOWN_RULE_PACKS = ["coordination", "placement", "clearance", "systems", "documents", "electrical", "process", "motion"] as const;
export type KnownRulePack = (typeof KNOWN_RULE_PACKS)[number];
/** @deprecated Read `KNOWN_RULE_PACKS`; a rule's `pack` is open. */
export const RULE_PACKS = KNOWN_RULE_PACKS;
export type RulePack = KnownRulePack | (string & {});

export function isKnownRulePack(pack: string): pack is KnownRulePack {
  return (KNOWN_RULE_PACKS as readonly string[]).includes(pack);
}

export const RULESETS = ["default", "coordination", "documents", "issue"] as const;
export type Ruleset = (typeof RULESETS)[number];

export const SNAPSHOT_MODES = ["off", "on_request", "after_edit", "auto_if_vision"] as const;
export type SnapshotMode = (typeof SNAPSHOT_MODES)[number];

/** A linked model element the finding involves (read-only). */
export interface LinkedRef {
  readonly modelId: string;
  readonly globalId: string;
  readonly name: string;
  readonly ifcClass: string;
}

/** One stretch of a part's travel, in the parameter the sweep steps. */
export interface MotionInterval {
  /** The first and last tested values of the stretch (`param`). */
  readonly from: number;
  readonly to: number;
  /** How many tested states it covers. */
  readonly states: number;
  /** The same two ends in the parameter the sweep reads as (`reportAs`), when it names one. */
  readonly reportFrom?: number;
  readonly reportTo?: number;
}

/**
 * What a motion rule measured: a part stepped through one of its type's
 * sweeps against one other body (or against its own bodies). Millimetres
 * and parameter values, beside the sentence in `message`.
 */
export interface FindingMotion {
  /** The travel position swept, and the parameter stepped. */
  readonly position: string;
  readonly param: string;
  readonly from: number;
  readonly to: number;
  /** How many states were tested. */
  readonly states: number;
  /** The parameter the values read as (the sweep's `reportAs`), when it names one. */
  readonly reportAs?: string;
  /** The stretches over which the bodies overlap by more than the tolerance; empty for a near miss. */
  readonly clashes: readonly MotionInterval[];
  /** The stretches over which they are closer than the clearance (or touch) without clashing. */
  readonly near: readonly MotionInterval[];
  /** The placed part whose travel this is: of two moving parts in each other's way, the one said to move. */
  readonly moverElementId: string;
  /** The body of that part that goes deepest (or, with no clash, comes nearest). */
  readonly bodyId: string;
  /** A self-clash: the part's other body. */
  readonly otherBodyId?: string;
  /** The deepest overlap at any tested state, and the value of `param` there; 0 when they never overlap. */
  readonly depthMm: number;
  /** A union of convex pieces gave an upper bound on the separating distance. A bound above tolerance may overstate the clash. */
  readonly depthIsUpperBound?: true;
  readonly depthAt: number | null;
  /** The smallest gap at any tested state where they don't overlap, and where; null when every near state overlaps. */
  readonly gapMm: number | null;
  readonly gapAt: number | null;
  /**
   * The bound on what sampling could miss: between two tested states the body is never further than this from where one
   * of them has it, so nothing untested is deeper or nearer by more. Null when the sweep's bound can't be shown (a joint
   * that turns back, an axis that moves with the driver): the states were measured, and clash-motion-untested says why
   * the stretch between them isn't vouched for.
   */
  readonly missedMm: number | null;
}

/** A resolved first contact on one mover's saved-model travel. */
export type MotionContactResult =
  | {
      readonly status: "resolved";
      readonly moverElementId: string;
      readonly otherElementId?: string;
      readonly positionId: string;
      readonly param: string;
      readonly value: number;
      readonly reportAs?: string;
      readonly reportValue?: number;
      readonly bracket: { readonly before: number; readonly after: number };
      readonly toleranceDriver: number;
      /** Coarse spacing used to establish the first sampled clear-to-overlap bracket. */
      readonly coarseStepDriver: number;
      readonly geometryDetail: "medium";
      readonly bodyId: string;
      readonly otherBodyId?: string;
    }
  | { readonly status: "unresolved"; readonly reason: string };

export interface Finding {
  /** Stable: the rule, the sorted element ids and linked GlobalIds, then the subject when there is one. Acceptances suppress by it. */
  readonly id: string;
  readonly rule: string;
  readonly severity: Severity;
  /** Ours, sorted. */
  readonly elementIds: readonly string[];
  readonly linked?: readonly LinkedRef[];
  /**
   * What the rule reviewed when that is not a model element: a library code,
   * a saved table's edition, a pricing baseline digest ("pricing_baseline:<hash>").
   * Part of the finding id so an acceptance covers this subject only and returns
   * automatically when the reviewed subject changes.
   */
  readonly subject?: string;
  readonly at: { readonly level: string; readonly x_ft: number; readonly y_ft: number; readonly z_ft: number };
  /** Plain words, at most 160 characters. */
  readonly message: string;
  readonly fix?: { readonly tool: string; readonly hint: string };
  /** A motion rule's numbers: the travel swept, the stretches it clashes over, the body, depth, gap and sampling bound. */
  readonly motion?: FindingMotion;
  /** Self-pairs whose travel coverage could not be established, by position and stable body ids. */
  readonly untestedSelfPairs?: readonly { readonly position: string; readonly bodyIds: readonly [string, string] }[];
  /** The rule's version, so a finding is a ledger `FindingRef` (round 11 F11): a decision against another version re-opens. Absent: "1". */
  readonly ruleVersion?: string;
}

/**
 * The session's lint settings, set once (bim_lint_configure or the
 * Coordination panel), never per call. Snake case: this is what the agent
 * and the settings table see.
 */
export const lintConfigSchema = z
  .object({
    ruleset: z.enum(RULESETS).default("default"),
    tolerance_in: z.number().min(0).max(12).default(0.5),
    /**
     * How far two bodies of one moving part may overlap in its travel before clash-motion-self reports it. Tighter than
     * `tolerance_in`: an overlap of two bodies is never deeper than the thinner one, so at 0.5 in. two 8 mm links pass
     * clean through each other unreported. 1/16 in. (1.6 mm) is under any link or plate worth drawing as a body, and
     * over what faces drawn touching overlap by.
     */
    self_clash_tolerance_in: z.number().min(0).max(12).default(0.0625),
    soft_clearance_in: z.number().min(0).max(24).default(1),
    structure_clearance_in: z.number().min(0).max(24).default(2),
    scope_radius_ft: z.number().min(1).max(200).default(10),
    include_linked: z.boolean().default(true),
    max_findings: z.number().int().min(1).max(8).default(8),
    snapshot: z.enum(SNAPSHOT_MODES).default("off"),
    disabled_rules: z.array(z.string().min(1).max(60)).max(40).default([]),
  })
  .strict();
export type LintConfig = z.infer<typeof lintConfigSchema>;

export const DEFAULT_LINT_CONFIG: LintConfig = lintConfigSchema.parse({});

export function readLintConfig(raw: unknown): LintConfig {
  const parsed = lintConfigSchema.safeParse(raw ?? {});
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new Error(`Lint settings aren't readable (${issue ? `${issue.path.join(".") || "settings"}: ${issue.message}` : "invalid"})`);
}

// ---------------------------------------------------------------------------
// Linked models (read-only)

export const LINKED_KINDS = ["slab", "roof", "wall", "column", "beam", "space", "opening", "covering", "stair", "door", "window", "furniture", "mep", "other"] as const;
export type LinkedKind = (typeof LINKED_KINDS)[number];

/** One linked element as the index holds it: box, plan hull, what it is and where. */
export interface LinkedElement {
  readonly globalId: string;
  readonly name: string;
  readonly ifcClass: string;
  readonly kind: LinkedKind;
  /** Storey name it is contained in, or null. */
  readonly storey: string | null;
  /** World mm (host frame): [minX, minY, minZ, maxX, maxY, maxZ]. */
  readonly box: readonly [number, number, number, number, number, number];
  /** Plan convex hull, world mm, flat [x0, y0, x1, y1, …], at most 12 points. Absent: the box's footprint. */
  readonly hull?: readonly number[];
}

export interface LinkedStorey {
  readonly name: string;
  readonly elevationMm: number;
}

/** A linked model version's index: built once per version and placement, cached by content. */
export interface LinkedModelIndex {
  /** Same id the 3D view uses for the linked model. */
  readonly modelId: string;
  /** The link itself, stable across its versions (references to its elements are kept by this). Absent from indexes cached before it was sent. */
  readonly linkId?: string;
  readonly label: string;
  readonly discipline: "architecture" | "structure" | "mep" | "other";
  readonly storeys: readonly LinkedStorey[];
  readonly elements: readonly LinkedElement[];
}

// ---------------------------------------------------------------------------
// Shapes the engine holds per element

/** Ours or linked, as the broad phase and rules see it. */
export interface Body {
  readonly key: string;
  /** Our element id, or null for a linked element. */
  readonly elementId: string | null;
  readonly linked: LinkedRef | null;
  readonly linkedKind: LinkedKind | null;
  readonly box: Aabb;
  /** Built on demand for the narrow phase. */
  pieces(): readonly Convex[];
}

export interface NearItem {
  readonly name: string;
  readonly distanceFt: number;
  readonly direction: string;
}

export interface NearContext {
  readonly level: string | null;
  readonly room: string | null;
  readonly host: string | null;
  readonly within: readonly NearItem[];
}

export type Vec3 = P3;
