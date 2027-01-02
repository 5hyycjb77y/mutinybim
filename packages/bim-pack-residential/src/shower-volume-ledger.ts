// SPDX-License-Identifier: Apache-2.0
import type { ShowerPathBinding, ShowerPathExpectation } from "./shower-path-evidence";

/** Declared integer microlitres, not a fluid solver. All times are integer ms. */
export interface ShowerVolumeExpectation extends ShowerPathExpectation {
  readonly drainId: string;
}
export interface ShowerVolumeSpec extends ShowerVolumeExpectation {
  readonly startMs: number;
  readonly initialStockUl: number;
  readonly geometryBasis: "synthetic_declared" | "unverified_native_read";
  readonly drainConnection: "connected" | "disconnected" | "unknown";
  readonly drainConnectionEvidenceId: string;
}
export interface ShowerVolumeAllocation {
  readonly stockUl: number;
  readonly exteriorUl: number;
  readonly unresolvedUl: number;
  readonly basis: "declared_distribution" | "witnessed_transfer";
  readonly evidenceId: string;
}
export type ShowerVolumeSource =
  | { readonly outletId: string; readonly volumeUl: null; readonly missingReason: string }
  | { readonly outletId: string; readonly volumeUl: number; readonly basis: "assumed" | "measured"; readonly evidenceId: string; readonly allocation: ShowerVolumeAllocation | null };
export interface ShowerVolumeEvent extends ShowerPathBinding {
  readonly eventId: string;
  readonly modeId: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly sources: readonly ShowerVolumeSource[];
  readonly drain: {
    readonly id: string;
    /** Requested volume for this interval, never an inferred hydraulic capacity. */
    readonly requestUl: number | null;
    readonly evidenceId: string;
  };
}
export interface ShowerVolumeTotals {
  readonly knownIncomingUl: number;
  readonly stockUl: number;
  readonly removedByDrainUl: number;
  readonly declaredExteriorUl: number;
  readonly witnessedExteriorUl: number;
  readonly unresolvedAllocationUl: number;
  readonly unknownSourceIntervals: number;
}
export interface ShowerVolumeIntervalReceipt {
  readonly eventId: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly stockBeforeUl: number;
  readonly stockAfterUl: number;
  readonly knownIncomingUl: number;
  readonly removedByDrainUl: number;
  readonly declaredExteriorUl: number;
  readonly witnessedExteriorUl: number;
  readonly unresolvedAllocationUl: number;
  readonly unknownOutletIds: readonly string[];
  readonly uncreditedDrainRequestUl: number | null;
  readonly issues: readonly string[];
}
export type ShowerVolumeReceipt =
  | { readonly status: "refused"; readonly reason: string; readonly physicalContainment: "not_proven" }
  | {
    readonly status: "declared_balance" | "incomplete";
    readonly spec: ShowerVolumeSpec;
    /** Normalized accepted events are the restart source of truth; not derived totals from disk. */
    readonly events: readonly ShowerVolumeEvent[];
    readonly intervals: readonly ShowerVolumeIntervalReceipt[];
    readonly totals: ShowerVolumeTotals;
    readonly initialStockUl: number;
    readonly balanceResidualUl: 0;
    readonly nextMs: number;
    readonly physicalContainment: "not_proven";
  };

const MAX_EVENTS = 1024;
const MAX_INPUT_EVENTS = 2048;
const MAX_OUTLETS = 9;
const MAX = Number.MAX_SAFE_INTEGER;
function record(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x) && (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
}
function keys(x: unknown, allowed: readonly string[]): x is Record<string, unknown> {
  return record(x) && Object.keys(x).length === allowed.length && Object.keys(x).every((k) => allowed.includes(k));
}
function id(x: unknown): x is string {
  return typeof x === "string" && x.length > 0 && x.length <= 200 && x.trim() === x && !/[\u0000-\u001f\u007f]/.test(x);
}
function amount(x: unknown): x is number {
  return typeof x === "number" && Number.isSafeInteger(x) && x >= 0 && !Object.is(x, -0);
}
function ids(x: unknown): x is readonly string[] {
  return Array.isArray(x) && x.length > 0 && x.length <= MAX_OUTLETS && Array.from(x).every(id) && new Set(x).size === x.length;
}
const bindingKeys = ["modelId", "revisionId", "configurationId"] as const;
function binding(x: unknown): x is ShowerPathBinding {
  return record(x) && id(x.modelId) && id(x.revisionId) && id(x.configurationId);
}
function sameBinding(a: ShowerPathBinding, b: ShowerPathBinding): boolean {
  return a.modelId === b.modelId && a.revisionId === b.revisionId && a.configurationId === b.configurationId;
}
function mode(x: unknown): x is ShowerPathExpectation["mode"] {
  return keys(x, ["id", "outletIds"]) && id(x.id) && ids(x.outletIds);
}
function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && new Set(a).size === a.length && new Set(b).size === b.length && a.every((k) => b.includes(k));
}
function validSpec(x: unknown): x is ShowerVolumeSpec {
  return keys(x, [...bindingKeys, "mode", "drainId", "startMs", "initialStockUl", "geometryBasis", "drainConnection", "drainConnectionEvidenceId"])
    && binding(x) && mode(x.mode) && id(x.drainId) && amount(x.startMs) && amount(x.initialStockUl)
    && (x.geometryBasis === "synthetic_declared" || x.geometryBasis === "unverified_native_read")
    && (x.drainConnection === "connected" || x.drainConnection === "disconnected" || x.drainConnection === "unknown")
    && id(x.drainConnectionEvidenceId);
}
function add(a: number, b: number): number {
  if (b > MAX - a) throw new Error("Integer volume exceeds exact ledger range.");
  return a + b;
}
function validAllocation(x: unknown, volume: number): x is ShowerVolumeAllocation {
  return keys(x, ["stockUl", "exteriorUl", "unresolvedUl", "basis", "evidenceId"])
    && amount(x.stockUl) && amount(x.exteriorUl) && amount(x.unresolvedUl)
    && (x.basis === "declared_distribution" || x.basis === "witnessed_transfer") && id(x.evidenceId)
    && x.stockUl <= volume && x.exteriorUl <= volume - x.stockUl && x.unresolvedUl === volume - x.stockUl - x.exteriorUl;
}
function validSource(x: unknown): x is ShowerVolumeSource {
  if (!record(x) || !id(x.outletId)) return false;
  if (x.volumeUl === null) return keys(x, ["outletId", "volumeUl", "missingReason"]) && id(x.missingReason);
  return keys(x, ["outletId", "volumeUl", "basis", "evidenceId", "allocation"]) && amount(x.volumeUl)
    && (x.basis === "assumed" || x.basis === "measured") && id(x.evidenceId)
    && (x.allocation === null || validAllocation(x.allocation, x.volumeUl));
}
function validEvent(x: unknown): x is ShowerVolumeEvent {
  return keys(x, [...bindingKeys, "eventId", "modeId", "startMs", "endMs", "sources", "drain"]) && binding(x) && id(x.eventId) && id(x.modeId)
    && amount(x.startMs) && amount(x.endMs) && x.endMs > x.startMs && Array.isArray(x.sources) && x.sources.length <= MAX_OUTLETS && Array.from(x.sources).every(validSource)
    && keys(x.drain, ["id", "requestUl", "evidenceId"]) && id(x.drain.id) && (x.drain.requestUl === null || amount(x.drain.requestUl)) && id(x.drain.evidenceId);
}
function normalizedSource(s: ShowerVolumeSource): ShowerVolumeSource {
  if (s.volumeUl === null) return { outletId: s.outletId, volumeUl: null, missingReason: s.missingReason };
  const a = s.allocation;
  return { outletId: s.outletId, volumeUl: s.volumeUl, basis: s.basis, evidenceId: s.evidenceId,
    allocation: a === null ? null : { stockUl: a.stockUl, exteriorUl: a.exteriorUl, unresolvedUl: a.unresolvedUl, basis: a.basis, evidenceId: a.evidenceId } };
}
function normalizedEvent(e: ShowerVolumeEvent): ShowerVolumeEvent {
  const sources = [...e.sources].sort((a, b) => a.outletId < b.outletId ? -1 : a.outletId > b.outletId ? 1 : 0).map(normalizedSource);
  return { modelId: e.modelId, revisionId: e.revisionId, configurationId: e.configurationId, eventId: e.eventId, modeId: e.modeId, startMs: e.startMs, endMs: e.endMs, sources,
    drain: { id: e.drain.id, requestUl: e.drain.requestUl, evidenceId: e.drain.evidenceId } };
}
function normalizedSpec(x: ShowerVolumeSpec): ShowerVolumeSpec {
  return { modelId: x.modelId, revisionId: x.revisionId, configurationId: x.configurationId, mode: { id: x.mode.id, outletIds: [...x.mode.outletIds].sort() }, drainId: x.drainId,
    startMs: x.startMs, initialStockUl: x.initialStockUl, geometryBasis: x.geometryBasis, drainConnection: x.drainConnection, drainConnectionEvidenceId: x.drainConnectionEvidenceId };
}
function refuse(reason: string): ShowerVolumeReceipt {
  return { status: "refused", reason, physicalContainment: "not_proven" };
}

/** Replay source events in supplied time order; exact idempotent retries may appear anywhere after original acceptance.
 * The expectation is a consistency check supplied by an adapter, not authorization or proof of current native geometry.
 * Only the known subset balances; a null volume can never become a zero-volume fact. */
export function studyShowerVolumes(spec: ShowerVolumeSpec, events: readonly ShowerVolumeEvent[], expected: ShowerVolumeExpectation): ShowerVolumeReceipt {
  if (!validSpec(spec) || !binding(expected) || !mode(expected.mode) || !id(expected.drainId) || !sameBinding(spec, expected)
    || spec.mode.id !== expected.mode.id || !sameIds(spec.mode.outletIds, expected.mode.outletIds) || spec.drainId !== expected.drainId) return refuse("Stale or malformed declared configuration, mode or drain.");
  if (!Array.isArray(events) || events.length > MAX_INPUT_EVENTS) return refuse("Malformed or oversized event log.");
  const declaration = normalizedSpec(spec);
  const admitted: ShowerVolumeEvent[] = [];
  const receipts: ShowerVolumeIntervalReceipt[] = [];
  const seen = new Map<string, string>();
  let stock = spec.initialStockUl;
  let next = spec.startMs;
  let knownIncoming = 0, drained = 0, declared = 0, witnessed = 0, unresolved = 0, unknownIntervals = 0;
  let incomplete = spec.geometryBasis !== "synthetic_declared" || spec.drainConnection === "unknown";
  try {
    for (const raw of events) {
      if (!validEvent(raw) || !sameBinding(raw, spec) || raw.modeId !== spec.mode.id || raw.drain.id !== spec.drainId
        || !sameIds(raw.sources.map((s) => s.outletId), spec.mode.outletIds)) return refuse("Malformed, stale or incomplete event outlet/drain selection.");
      const e = normalizedEvent(raw);
      const signature = JSON.stringify(e);
      const previous = seen.get(e.eventId);
      if (previous !== undefined) {
        if (previous !== signature) return refuse("Changed content for an accepted event id.");
        continue;
      }
      if (admitted.length >= MAX_EVENTS) return refuse("Event receipt limit reached.");
      if (e.startMs !== next) return refuse("Gap, overlap or out-of-order new event.");
      const before = stock;
      let added = 0, lostDeclared = 0, lostWitnessed = 0, unknownAllocation = 0;
      const unknownOutletIds: string[] = [];
      const issues: string[] = [];
      for (const s of e.sources) {
        if (s.volumeUl === null) {
          unknownOutletIds.push(s.outletId);
          issues.push(`Unknown incoming volume at ${s.outletId}: ${s.missingReason}`);
          continue;
        }
        added = add(added, s.volumeUl);
        if (s.allocation === null) {
          unknownAllocation = add(unknownAllocation, s.volumeUl);
          if (s.volumeUl > 0) issues.push(`Allocation missing at ${s.outletId}`);
          continue;
        }
        stock = add(stock, s.allocation.stockUl);
        unknownAllocation = add(unknownAllocation, s.allocation.unresolvedUl);
        if (s.allocation.basis === "witnessed_transfer") lostWitnessed = add(lostWitnessed, s.allocation.exteriorUl);
        else lostDeclared = add(lostDeclared, s.allocation.exteriorUl);
      }
      const requested = e.drain.requestUl;
      let removed = 0;
      if (requested === null) issues.push("Drain interval withdrawal unknown; no credit.");
      else if (spec.drainConnection !== "connected" || spec.geometryBasis !== "synthetic_declared") {
        if (requested > 0) issues.push("Drain connection or native evidence not established; no removal credit.");
      } else {
        // This is an interval bucket model: admitted stock is available before any withdrawal.
        removed = Math.min(stock, requested);
        stock -= removed;
        if (removed < requested) issues.push("Drain request exceeded known stock; capped.");
      }
      const intervalLhs = add(before, added);
      const intervalRhs = add(add(add(add(stock, removed), lostDeclared), lostWitnessed), unknownAllocation);
      if (intervalLhs !== intervalRhs) throw new Error("Internal known-volume imbalance.");
      knownIncoming = add(knownIncoming, added);
      drained = add(drained, removed);
      declared = add(declared, lostDeclared);
      witnessed = add(witnessed, lostWitnessed);
      unresolved = add(unresolved, unknownAllocation);
      unknownIntervals += unknownOutletIds.length;
      incomplete ||= issues.length > 0 || unknownAllocation > 0;
      seen.set(e.eventId, signature);
      admitted.push(e);
      receipts.push({ eventId: e.eventId, startMs: e.startMs, endMs: e.endMs, stockBeforeUl: before, stockAfterUl: stock, knownIncomingUl: added,
        removedByDrainUl: removed, declaredExteriorUl: lostDeclared, witnessedExteriorUl: lostWitnessed, unresolvedAllocationUl: unknownAllocation,
        unknownOutletIds, uncreditedDrainRequestUl: requested === null ? null : requested - removed, issues });
      next = e.endMs;
    }
    const lhs = add(spec.initialStockUl, knownIncoming);
    const rhs = add(add(add(add(stock, drained), declared), witnessed), unresolved);
    if (lhs !== rhs) throw new Error("Internal cumulative known-volume imbalance.");
  } catch (error) {
    return refuse(error instanceof Error ? error.message : "Invalid exact ledger operation.");
  }
  return { status: incomplete ? "incomplete" : "declared_balance", spec: declaration, events: admitted, intervals: receipts,
    totals: { knownIncomingUl: knownIncoming, stockUl: stock, removedByDrainUl: drained, declaredExteriorUl: declared, witnessedExteriorUl: witnessed,
      unresolvedAllocationUl: unresolved, unknownSourceIntervals: unknownIntervals },
    initialStockUl: spec.initialStockUl, balanceResidualUl: 0, nextMs: next, physicalContainment: "not_proven" };
}
