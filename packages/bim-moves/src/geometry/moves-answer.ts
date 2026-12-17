// SPDX-License-Identifier: Apache-2.0
/**
 * One answer shape for every Moves kind (fold, chain, and later gear, cam, roll, flex),
 * fixed by Mike's three roadmap calls of 13 Dec 2026 (WORKSHOP-DESIGN/00-ROADMAP.md):
 *
 *  D1  A Clear may rest on declared assumptions; every one is listed in `assumes`.
 *      An assumption the kind needs that nobody declared fails closed: Not proven.
 *  D2  A roller captured in a track is a plain P or R joint (nothing here to decide).
 *  D3  Blocked means contact only. Clearing with less than the required margin stays
 *      Clear on travel and adds a requirement row whose status is "short".
 *
 * Blocked also needs an exact-graded contact witness: an outer (over-approximate) body
 * can show only that contact is possible, which is Not proven.
 *
 * The witness is `mutiny.witness/1`: kind, params, driver, the stored segments, the
 * state the solver reached, assumptions and the arithmetic caveat, and a digest of its
 * canonical JSON. Since round 12 it also carries `travelDigest`: a digest of the kinematic proof alone (kind, params, driver,
 * state, certified range, halt, segments and kind claims, under "mutiny.travel/1"), apart from the obstacle claims and
 * the assumptions, so editing a wall leaves the travel proof's digest unchanged and only the obstacle claims need
 * re-checking. `digest` still covers every field but `travelDigest` (its bytes are as before the split, so a witness
 * sealed earlier, with no `travelDigest`, verifies unchanged); checkWitness re-derives both. A witness is re-checked by a checker that does not import the solver
 * (fold-witness.ts, chain-witness.ts, latch-witness.ts, path-witness.ts); a kind with no checker
 * reports "unchecked", never "ok". A kind may add `claims` (a latch's dead centre and margins), which
 * its checker re-derives; they are under the digest like every other field. A Clear or Blocked chain
 * witness also carries `obstacles` (obstacle-witness.ts): the bodies, the obstacles, and per pair the
 * separating axis or the witnessed overlap, which checkWitness re-derives and reports under `obstacles`.
 * A paving witness (kind "pave", move-pave.ts) stores a box's cells as its segments and a claim per cell
 * under `obstacles`; chain-witness.ts checkChainPaving re-checks the cells and obstacle-witness.ts
 * checkPaveClaims each cell's claim, reported under `paving`.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import type { ChainHalt, ChainProof, PlanarChain } from "./chain";
import type { FoldLeaves, FoldProof } from "./fold";
import { checkChainPaving, checkChainWitness, type ChainFault, type CheckerCell, type CheckerChain, type CheckerSegment, type PaveFault } from "./chain-witness";
import { checkObstacleClaims, checkPaveClaims, type ObstacleClaims, type ObstacleFault, type ObstacleVerdict, type PaveClaimsVerdict, type PaveObstacleClaims } from "./obstacle-witness";
import { checkFoldWitness, type WitnessFault } from "./fold-witness";
import { checkLatchWitness, type LatchClaims, type LatchFault, type LatchParams } from "./latch-witness";
import { checkPathWitness, type PathFault, type PathWitnessParams, type PathWitnessSegment } from "./path-witness";
import type { I } from "./interval";

export const WITNESS_SCHEMA = "mutiny.witness/1";
/** The recipe of `travelDigest`, hashed inside it: a later recipe gets a new tag, and the checker names the ones it knows. */
export const TRAVEL_SCHEMA = "mutiny.travel/1";
export const ARITHMETIC = "Rump outward rounding for + − × ÷; Math.cos/sin widened by ulps, not ECMA-262 bounded";

export type MoveVerdict = "clear" | "blocked" | "not_proven";
export type MoveKind = "fold" | "chain" | "path" | "latch" | "pave";

/** One reason vocabulary for every kind (the critic found three spellings of a bind). */
export type MoveReason =
  | "certified"
  | "bind-or-unresolved"
  | "driver-turns-back"
  | "branch-not-joined"
  | "end-stop"
  | "wrap-slack-at-stop"
  | "wrap-tension-undeclared"
  | "wrap-off-sheave"
  | "wrap-sign-unproven"
  | "wrap-traction-slip"
  | "wrap-drum-overfull"
  | "wrap-drum-empty"
  | "wrap-run-crosses-sheave"
  | "wrap-sheave-clash"
  | "off-track"
  | "track-kink"
  | "force-closed-contact"
  | "pressure-angle"
  | "cam-lift-off"
  | "cam-jump"
  | "steer-lock-exceeded"
  | "steer-lock-unresolved"
  | "hitch-limit-exceeded"
  | "hitch-limit-unresolved"
  | "pose-drift"
  | "path-invalid"
  | "segment-budget"
  | "start-not-assembled"
  | "not-square"
  | "contact"
  | "contact-possible"
  | "assumption-undeclared";

export interface Assumption {
  /** Stable id a kind can require, e.g. "fold-symmetry", "rope-tension-margin". */
  readonly id: string;
  readonly statement: string;
  readonly source?: string;
}

export type RequirementStatus = "met" | "short" | "not_proven";
export interface RequirementRow {
  readonly id: string;
  readonly requirement: string;
  readonly unit: string;
  readonly required: number;
  /** Enclosure of the achieved value: the least clearance over the certified travel. */
  readonly achieved: I;
  readonly status: RequirementStatus;
}

export interface Contact {
  /** "exact": a witnessed contact on exact geometry. "outer": only an over-approximation overlaps. */
  readonly grade: "exact" | "outer";
  readonly withId: string;
  /** Driver value where contact is witnessed (exact) or first possible (outer). */
  readonly at: number;
}

/** unit "t": several joints driven along a straight path in driver space (the chain's `drivers`); joint names them, "+"-joined. */
export interface MoveDriver { readonly joint: string; readonly unit: "deg" | "len" | "t"; readonly from: number; readonly to: number }

export interface MoveWitness {
  readonly schema: typeof WITNESS_SCHEMA;
  readonly kind: MoveKind;
  readonly params: unknown;
  readonly driver: MoveDriver;
  readonly state: "certified" | "halted";
  /** Where the certified travel stops; equals driver.to when certified. */
  readonly certifiedTo: number;
  readonly halt?: { readonly reason: MoveReason; readonly detail?: string };
  readonly segments: readonly unknown[];
  /** What the kind claims beyond the travel (a latch: dead centre, over-centre, snap, slope pieces). */
  readonly claims?: unknown;
  /** A chain's obstacle claims (obstacle-witness.ts): bodies, obstacles, a separating axis per pair per
   * segment for Clear, the witnessed overlap for Blocked. Absent on other kinds and on Not proven runs. */
  readonly obstacles?: unknown;
  readonly assumes: readonly Assumption[];
  readonly arithmetic: string;
  /** "sha256:" + hex of the canonical JSON of the kinematic proof alone, tagged TRAVEL_SCHEMA (travelDigestOf).
   * Absent on a witness sealed before the split (round 12); the checker accepts both. */
  readonly travelDigest?: string;
  /** "sha256:" + hex of the canonical JSON of every other field but `travelDigest`. */
  readonly digest: string;
}

export interface MoveAnswer {
  readonly verdict: MoveVerdict;
  readonly reasons: readonly { readonly reason: MoveReason; readonly detail?: string }[];
  readonly assumes: readonly Assumption[];
  readonly requirements: readonly RequirementRow[];
  readonly witness: MoveWitness;
}

/** The solver's outcome, normalised across kinds. */
export interface Travel {
  readonly kind: MoveKind;
  readonly params: unknown;
  readonly driver: MoveDriver;
  readonly certified: boolean;
  readonly certifiedTo: number;
  readonly halt?: { readonly reason: MoveReason; readonly detail?: string };
  readonly segments: readonly unknown[];
  readonly claims?: unknown;
  readonly obstacles?: unknown;
}

export function foldTravel(k: FoldLeaves, toDeg: number, proof: FoldProof): Travel {
  const base = { kind: "fold" as const, params: { a: k.a, b: k.b, e: k.e }, driver: { joint: "jamb", unit: "deg" as const, from: 0, to: toDeg }, segments: proof.segments };
  return proof.state === "certified"
    ? { ...base, certified: true, certifiedTo: toDeg }
    : { ...base, certified: false, certifiedTo: proof.certifiedToDeg, halt: { reason: proof.reason } };
}

export function chainTravel(chain: PlanarChain, run: { readonly from: number; readonly to: number }, proof: ChainProof): Travel {
  const d = chain.joints.find((j) => j.id === chain.driver);
  const driver: MoveDriver = chain.drivers ? { joint: chain.drivers.map((x) => x.joint).join("+"), unit: "t", from: run.from, to: run.to }
    : { joint: chain.driver, unit: d?.kind === "P" ? "len" : "deg", from: run.from, to: run.to };
  const base = { kind: "chain" as const, params: chain, driver, segments: proof.segments };
  if (proof.state === "certified") return { ...base, certified: true, certifiedTo: run.to };
  const reason: MoveReason = proof.reason satisfies ChainHalt;
  return { ...base, certified: false, certifiedTo: proof.certifiedTo, halt: { reason, detail: proof.detail } };
}

function finite(v: unknown, path = "witness"): void {
  if (typeof v === "number") { if (!Number.isFinite(v)) throw new Error(`${path} is not finite`); return; }
  if (Array.isArray(v)) { v.forEach((x, i) => finite(x, `${path}[${i}]`)); return; }
  if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) finite(x, `${path}.${k}`);
}

/** The whole-witness digest: every field but `digest` and `travelDigest` (so its bytes are as before the split). */
export function witnessDigest(w: Omit<MoveWitness, "digest">): string {
  const { travelDigest: _t, ...body } = w as Omit<MoveWitness, "digest"> & { digest?: unknown };
  finite(body);
  return `sha256:${sha256HexOf(canonicalJson(body))}`;
}

/** The kinematic proof a witness carries, apart from its obstacle claims and assumptions: what `travelDigest` covers. */
export function travelOf(w: Omit<MoveWitness, "digest" | "travelDigest">) {
  return { travel: TRAVEL_SCHEMA, kind: w.kind, params: w.params, driver: w.driver, state: w.state, certifiedTo: w.certifiedTo,
    ...(w.halt !== undefined ? { halt: w.halt } : {}), segments: w.segments, ...(w.claims !== undefined ? { claims: w.claims } : {}) };
}
/** `travelDigest`: "sha256:" + hex of the canonical JSON of travelOf(w). Editing an obstacle leaves it unchanged. */
export function travelDigestOf(w: Omit<MoveWitness, "digest" | "travelDigest">): string {
  const t = travelOf(w);
  finite(t);
  return `sha256:${sha256HexOf(canonicalJson(t))}`;
}

export interface ComposeInput {
  readonly travel: Travel;
  /** Assumption ids this kind cannot certify without (D1). */
  readonly needs?: readonly string[];
  readonly declared?: readonly Assumption[];
  readonly contact?: Contact;
  readonly requirements?: readonly { readonly id: string; readonly requirement: string; readonly unit: string; readonly required: number; readonly achieved: I }[];
}

const statusOf = (required: number, achieved: I): RequirementStatus =>
  achieved[0] >= required ? "met" : achieved[1] < required ? "short" : "not_proven";

/** Fold a travel proof, a contact finding, assumptions and margins into one answer. */
export function composeAnswer(input: ComposeInput): MoveAnswer {
  const { travel } = input;
  const declared = input.declared ?? [];
  const reasons: { reason: MoveReason; detail?: string }[] = [];
  const missing = (input.needs ?? []).filter((id) => !declared.some((a) => a.id === id));
  let verdict: MoveVerdict;
  // Contact before the solver's halt is the answer; contact after it lies past what was proven.
  const contact = input.contact && (travel.certified || reached(travel, input.contact.at)) ? input.contact : undefined;
  if (contact?.grade === "exact") {
    verdict = "blocked";
    reasons.push({ reason: "contact", detail: `${contact.withId} at ${contact.at}` });
  } else if (contact) {
    verdict = "not_proven";
    reasons.push({ reason: "contact-possible", detail: `${contact.withId} from ${contact.at}` });
  } else if (!travel.certified) {
    verdict = "not_proven";
    reasons.push(travel.halt ?? { reason: "bind-or-unresolved" });
  } else verdict = "clear";
  // An undeclared assumption undercuts a Clear; a Blocked rests on the witnessed contact.
  if (missing.length && verdict === "clear") verdict = "not_proven";
  for (const id of missing) reasons.push({ reason: "assumption-undeclared", detail: id });
  if (verdict === "clear") reasons.unshift({ reason: "certified" });
  const requirements = (input.requirements ?? []).map((r) => ({ ...r, status: verdict === "clear" ? statusOf(r.required, r.achieved) : "not_proven" as const }));
  const body: Omit<MoveWitness, "digest"> = {
    schema: WITNESS_SCHEMA, kind: travel.kind, params: travel.params, driver: travel.driver,
    state: travel.certified ? "certified" : "halted", certifiedTo: travel.certifiedTo,
    ...(travel.halt ? { halt: travel.halt } : {}), segments: travel.segments, ...(travel.claims !== undefined ? { claims: travel.claims } : {}),
    ...(travel.obstacles !== undefined ? { obstacles: travel.obstacles } : {}), assumes: declared, arithmetic: ARITHMETIC,
  };
  return { verdict, reasons, assumes: declared, requirements, witness: { ...body, travelDigest: travelDigestOf(body), digest: witnessDigest(body) } };
}

function reached(t: Travel, at: number): boolean {
  const { from } = t.driver;
  return Math.abs(at - from) <= Math.abs(t.certifiedTo - from);
}

export type WitnessCheck =
  | { readonly status: "ok"; readonly certifiedTo: number;
      /** A chain witness that carries obstacle claims: what obstacle-witness.ts re-derived from them. */
      readonly obstacles?: Omit<Extract<ObstacleVerdict, { ok: true }>, "ok">;
      /** A paving witness: what checkPaveClaims re-derived, cell by cell. */
      readonly paving?: Omit<Extract<PaveClaimsVerdict, { ok: true }>, "ok">;
      /** What the witness states that this check did not re-derive, taken on the sender's word (present only then):
       * a Blocked whose contact no certificate backs. Status "ok" is then the travel and the claims, not the contact. */
      readonly carried?: readonly string[];
      /** "cached": the travel's re-derived digest was in CheckOptions.travel, so only the claims were re-checked (present only then). */
      readonly travel?: "cached" }
  | { readonly status: "rejected"; readonly reason: "schema" | "digest" | "travel-digest" | "obstacle-stale" | "range" | WitnessFault | ChainFault | LatchFault | PathFault | ObstacleFault | PaveFault; readonly segment?: number; readonly detail?: string }
  | { readonly status: "unchecked"; readonly reason: "no-independent-checker"; readonly kind: string };

export interface CheckOptions {
  /** Travel proofs this reader has re-derived before: travelDigest → certifiedTo. A witness whose travel digest, re-derived
   * here from its own fields, is listed has the same travel byte for byte, so its kind's travel checker is skipped and only
   * its claims about obstacles are re-checked. Each witness accepted after a full travel check is added. */
  readonly travel?: Map<string, number>;
  /** The obstacles as they stand now, in the witness's form (ObstacleClaims["obstacles"]): claims about others are stale. */
  readonly obstacles?: unknown;
}

/** Re-check a stored witness: digest first, then the kind's own solver-free checker, then the travel digest. */
export function checkWitness(w: MoveWitness, opts: CheckOptions = {}): WitnessCheck {
  if (w?.schema !== WITNESS_SCHEMA) return { status: "rejected", reason: "schema" };
  const { digest, travelDigest, ...body } = w;
  let again: string, travel: string;
  try { again = witnessDigest(body); } catch { return { status: "rejected", reason: "digest" }; }
  if (again !== digest) return { status: "rejected", reason: "digest" };
  try { travel = travelDigestOf(body); } catch { return { status: "rejected", reason: "travel-digest" }; }
  // A witness sealed before the split has no travel digest: the whole digest above is then its only seal.
  if (travelDigest !== undefined && typeof travelDigest !== "string") return { status: "rejected", reason: "travel-digest" };
  const staleTravel = travelDigest !== undefined && travelDigest !== travel;
  if (opts.obstacles !== undefined && (w.obstacles === null || typeof w.obstacles !== "object"
    || canonicalJson((w.obstacles as { obstacles?: unknown }).obstacles ?? null) !== canonicalJson(opts.obstacles)))
    return { status: "rejected", reason: "obstacle-stale", detail: "the witness's claims are about other obstacles than the scene's now" };
  const cachedTo = staleTravel ? undefined : opts.travel?.get(travel);
  const v = checkWitnessBody(w, cachedTo);
  // Checked last, so a tampered travel resealed without it is still named by the kind's own checker where that catches it.
  if (v.status === "ok" && staleTravel) return { status: "rejected", reason: "travel-digest", detail: "travelDigest is not the digest of this witness's travel" };
  if (v.status !== "ok") return v;
  if (cachedTo !== undefined) return { ...v, travel: "cached" };
  opts.travel?.set(travel, v.certifiedTo);
  return v;
}

/** The kind's own checks. `cachedTo`: the travel was re-derived before (same travel digest), to there: check the claims only. */
function checkWitnessBody(w: MoveWitness, cachedTo: number | undefined): WitnessCheck {
  let to: number;
  let obstacles: Omit<Extract<ObstacleVerdict, { ok: true }>, "ok"> | undefined;
  let carried: string[] | undefined;
  if (w.obstacles !== undefined && w.kind !== "chain" && w.kind !== "pave") return { status: "rejected", reason: "schema" };
  if (w.kind === "pave") return checkPaveWitness(w, cachedTo);
  if (cachedTo !== undefined && w.kind !== "fold" && w.kind !== "chain" && w.kind !== "latch" && w.kind !== "path")
    return { status: "unchecked", reason: "no-independent-checker", kind: String((w as { kind: unknown }).kind) };
  if (cachedTo !== undefined) to = cachedTo;
  else if (w.kind === "fold") {
    if (w.driver.from !== 0) return { status: "rejected", reason: "range" };
    const v = checkFoldWitness(w.params as FoldLeaves, w.segments as Parameters<typeof checkFoldWitness>[1]);
    if (!v.ok) return { status: "rejected", reason: v.reason, segment: v.segment };
    to = v.toDeg;
  } else if (w.kind === "chain") {
    const v = checkChainWitness(w.params as CheckerChain, w.driver, w.segments as readonly CheckerSegment[]);
    if (!v.ok) return { status: "rejected", reason: v.reason, segment: v.segment };
    to = v.to;
  } else if (w.kind === "latch") {
    const v = checkLatchWitness(w.params as LatchParams, w.driver, w.segments as readonly CheckerSegment[], w.claims as LatchClaims);
    if (!v.ok) return { status: "rejected", reason: v.reason, ...(v.segment !== undefined ? { segment: v.segment } : {}) };
    to = v.to;
  } else if (w.kind === "path") {
    const v = checkPathWitness(w.params as PathWitnessParams, w.driver, w.segments as readonly PathWitnessSegment[]);
    if (!v.ok) return { status: "rejected", reason: v.reason, segment: v.segment };
    to = v.to;
  } else return { status: "unchecked", reason: "no-independent-checker", kind: String((w as { kind: unknown }).kind) };
  if (w.kind === "chain") {
    if (w.obstacles !== undefined) {
      // Only the certified travel's segments: a contact or a clearance is read from those alone.
      const o = checkObstacleClaims(w.params as CheckerChain, w.segments as readonly CheckerSegment[], w.obstacles as ObstacleClaims);
      if (!o.ok) return { status: "rejected", reason: o.reason, detail: o.detail };
      if (o.contact && (Math.min(o.contact.at[0], o.contact.at[1]) < Math.min(w.driver.from, to) || Math.max(o.contact.at[0], o.contact.at[1]) > Math.max(w.driver.from, to)))
        return { status: "rejected", reason: "obstacle-contact", detail: "the contact lies past the certified travel" };
      if (o.selfContact && (Math.min(o.selfContact.at[0], o.selfContact.at[1]) < Math.min(w.driver.from, to) || Math.max(o.selfContact.at[0], o.selfContact.at[1]) > Math.max(w.driver.from, to)))
        return { status: "rejected", reason: "obstacle-contact", detail: "the self-contact lies past the certified travel" };
      if (o.carriedContact && (o.carriedContact.at[0] < Math.min(w.driver.from, to) || o.carriedContact.at[1] > Math.max(w.driver.from, to)))
        return { status: "rejected", reason: "obstacle-contact", detail: "the carried contact lies past the certified travel" };
      if (o.carriedContact) carried = [`the ${o.carriedContact.self ? "self-" : ""}contact with ${o.carriedContact.with} over [${o.carriedContact.at[0]}, ${o.carriedContact.at[1]}] (no certificate: the sender's word, not re-derived)`];
      const { ok: _ok, ...rest } = o;
      obstacles = rest;
    }
  }
  // The checker proves the branch up to `to`; the claim must not reach past it.
  if (to !== w.certifiedTo || (w.state === "certified" && to !== w.driver.to)) return { status: "rejected", reason: "range" };
  return obstacles ? { status: "ok", certifiedTo: to, obstacles, ...(carried ? { carried } : {}) } : { status: "ok", certifiedTo: to };
}

/** A paving witness: the cells tile the box and are proven (checkChainPaving, no scene), then each cell's claim. */
function checkPaveWitness(w: MoveWitness, cachedTo: number | undefined): WitnessCheck {
  const d = w.driver;
  if (d?.unit !== "t" || d.from !== 0 || d.to !== 1 || !Array.isArray(w.segments) || w.obstacles === undefined) return { status: "rejected", reason: "range" };
  const cells = w.segments as readonly CheckerCell[];
  if (cachedTo === undefined) {
    const v = checkChainPaving(w.params as CheckerChain, cells);
    if (!v.ok) return { status: "rejected", reason: v.reason, segment: v.cell };
  }
  const to = cells.length > 0 && cells.every((c) => c.state === "certified") ? d.to : d.from;
  if (to !== w.certifiedTo || (w.state === "certified" && to !== d.to)) return { status: "rejected", reason: "range" };
  const o = checkPaveClaims(w.params as CheckerChain, cells, w.obstacles as PaveObstacleClaims);
  if (!o.ok) return { status: "rejected", reason: o.reason, segment: o.cell, detail: o.detail };
  const { ok: _ok, ...paving } = o;
  return { status: "ok", certifiedTo: to, paving };
}
