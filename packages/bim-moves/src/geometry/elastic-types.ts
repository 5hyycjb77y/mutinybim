// SPDX-License-Identifier: Apache-2.0
/**
 * Elastic motion: the shared vocabulary (round 18). Types only, no behaviour.
 *
 * Design: WORKSHOP-DESIGN/ELASTIC-GAP-MAP-2026-12-14.md, with Neon's and Astra's reviews in
 * ELASTIC-REVIEW-2026-12-14/. Where those differ from older text, Astra's pre-round rules win.
 *
 * Units are coherent and exact: mm, N, MPa (1 MPa = 1 N/mm²), s. Angles in radians inside proofs.
 * Every material number is a band with a cited source. Nothing here has a default value: a
 * safety factor, a reversible limit or a notch factor the caller did not declare is a refusal.
 */

/** A closed interval [lo, hi] of finite numbers, lo ≤ hi. */
export type Band = readonly [number, number];

/** A declared number with where it came from (a handbook page, a datasheet, a test report). */
export interface Cited { readonly band: Band; readonly source: string }

/** Fatigue strength: a knee (an endurance limit, infinite life allowed) or a finite S–N point
 *  (no knee: aluminium, beryllium copper, austenitic stainless). A finite record refuses
 *  any "infinite life" claim. */
export type Endurance =
  | { readonly kind: "knee"; readonly Se: Cited }
  | { readonly kind: "finite"; readonly Sf: Cited; readonly cycles: number };

/** How the polished-specimen endurance becomes the component's: declared Marin factors plus a
 *  fatigue notch factor, or a component-level value with its own provenance. Never assumed. */
export type Derating =
  | { readonly kind: "marin"; readonly ka: Cited; readonly kb: Cited; readonly kc: Cited; readonly kd: Cited; readonly ke: Cited; readonly Kf: Cited }
  | { readonly kind: "component"; readonly source: string };

/** A material record (MPa, kg/mm³). `reversibleLimit` is the stress up to which the declared
 *  constitutive model is taken as elastic and retraceable: the model-validity gate, applied with
 *  no safety factor. It is not the yield strength and not a design allowable. */
export interface ElasticMaterial {
  readonly id: string;
  readonly E: Cited;
  readonly nu: Cited;
  readonly Sy: Cited;
  readonly Sut: Cited;
  readonly density: Cited;
  readonly endurance: Endurance;
  readonly derating: Derating;
  readonly reversibleLimit: Cited;
}

/** Declared safety factors, each > 1 or exactly 1, never defaulted. A factor is a decision
 *  input: changing it regrades the same physical path and never changes it. */
export interface SafetyFactors { readonly ny?: number; readonly nf?: number; readonly nb?: number }

/** Signed stress (MPa) at one fixed material point over one declared cycle, in order, each
 *  sample an enclosure. Never rectified: reversal is the information. */
export interface StressHistory {
  readonly point: string;
  readonly convention: string;
  readonly samples: readonly Band[];
  /** Cycles of this history per declared unit of use (per stroke, per input turn). */
  readonly cyclesPerUnit: number;
}

/** The status every requirement row reports. */
export type RowStatus = "met" | "short" | "not_proven";

/** Row ids shared by every elastic proof, so a reader and a page can name them alike. */
export type ElasticRowId =
  | "trace-reach"          // the tip reached the requested end (short only on a proven drive limit)
  | "trace-straightness"   // sideways error over the whole requested stroke, interior included
  | "return-home"          // final tip vs the original mark, same connected root, declared tolerance
  | "model-validity"       // peak stress ≤ reversibleLimit, no factor; failing makes return not_proven
  | "design-margin-yield"  // peak von Mises ≤ Sy / ny
  | "first-cycle-yield"    // Langer: (|σm| + σa) ≤ Sy / ny
  | "fatigue"              // Goodman with σm clamped at 0 when compressive, on the derated endurance
  | "stability"            // reduced Hessian positive definite (stationary is not stable)
  | "contact-holds";       // an imposed contact never needs tension at an unbonded interface

export interface ElasticRow {
  readonly id: ElasticRowId;
  readonly status: RowStatus;
  /** The enclosure the row was judged on, and the limit it was judged against, in the row's unit. */
  readonly value: Band;
  readonly limit: number;
  readonly unit: "mm" | "um" | "MPa" | "cycles" | "ratio";
  /** Why: the witnessed pose or cell for a short, the unresolved one for not_proven. */
  readonly why: string;
  /** Which way the row reads: "le" (value ≤ limit is met: stresses, errors, ratios against 1) or "ge" (value ≥ limit
   *  is met: reach, a stability margin above 0). Absent means "le", as every row was read before the field existed. */
  readonly sense?: "le" | "ge";
  /** Set on a refusal: no allowable could be formed (a missing factor, record or limit), so `limit` is a placeholder
   *  (0) and not an allowable a reader can rely on. Absent means the limit is real. */
  readonly refused?: true;
}
