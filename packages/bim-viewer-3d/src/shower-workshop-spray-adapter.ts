// SPDX-License-Identifier: Apache-2.0
import type { Object3D } from "three";
import { SHOWER_VISUAL_BUDGET, ShowerWorkshopSpray, type ShowerVisualBinding, type ShowerVisualPath,
  type ShowerVisualReceipt, type ShowerVisualResult } from "./shower-workshop-spray";
import type { Vec3Tuple } from "./coords";

/** Explicit native-workshop host input. The host must freshly evaluate the
 * residential configuration and supply the independently selected boundary.
 * Plain data received from that read only; this is a structural consistency
 * check, not an authorization, attestation, or proof of actual containment. */
export interface CurrentShowerVisualRead {
  readonly configuration: unknown;
  readonly boundaryPartId: string;
}
type Plain = Record<string, unknown>;
type Read = {
  readonly binding: ShowerVisualBinding;
  readonly nativeByOutlet: ReadonlyMap<string, string>;
};
type Adapted =
  | { readonly status: "refused"; readonly reason: string }
  | { readonly status: "bound"; readonly receipt: ShowerVisualReceipt };

const MAX_BLOCKERS = 128;
const MAX_DECLARED_OUTLETS = 9;
const MAX_COORD_MM = 1e7;
const NATIVE_RAY_LIMIT_MM = 4000;
const NATIVE_GRID_SAMPLES = 49;
const TOLERANCE_MM = 1e-4;
function object(v: unknown): v is Plain {
  return !!v && typeof v === "object" && !Array.isArray(v) &&
    (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
}
function id(v: unknown): v is string {
  return typeof v === "string" && v.length > 0 && v.length <= 200 && v === v.trim() &&
    [...v].every(c => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127);
}
function ids(v: unknown, max: number): v is string[] {
  return Array.isArray(v) && v.length <= max && Array.from(v).every(id) && new Set(v).size === v.length;
}
function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && new Set(a).size === a.length && new Set(b).size === b.length && a.every(x => b.includes(x));
}
function empty(v: unknown): boolean { return Array.isArray(v) && v.length === 0; }
function tuple(v: unknown, max = MAX_COORD_MM): v is Vec3Tuple {
  return Array.isArray(v) && v.length === 3 && Array.from(v).every(x => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= max);
}
function bindingMatches(v: unknown, b: ShowerVisualBinding): boolean {
  return object(v) && v.modelId === b.modelId && v.revisionId === b.revisionId && v.configurationId === b.configurationId;
}
function modeMatches(v: unknown, b: ShowerVisualBinding): boolean {
  return object(v) && v.id === b.modeId && ids(v.outletIds, SHOWER_VISUAL_BUDGET.outlets) && sameIds(v.outletIds, b.outletIds);
}
function readCurrent(raw: CurrentShowerVisualRead): Read | null {
  if (!raw || !id(raw.boundaryPartId)) return null;
  const v = raw.configuration;
  if (!object(v) || v.status !== "ready" || v.sourceCoverage !== "complete" ||
      v.declaredSourceCoverage !== "complete" || !empty(v.issues) || !empty(v.commands) ||
      v.externalSourcesVerified !== false || v.engineeringApproval !== false ||
      (v.revisionBasis !== "saved_snapshot" && v.revisionBasis !== "working_snapshot") ||
      !id(v.modelId) || !id(v.revisionId) || v.revisionId === "unproven" || !id(v.configurationId) ||
      !object(v.effective) || !object(v.effective.mode) ||
      !id(v.effective.mode.id) || v.requestedModeId !== v.effective.mode.id ||
      !ids(v.effective.mode.outletIds, SHOWER_VISUAL_BUDGET.outlets) || !v.effective.mode.outletIds.length ||
      !Array.isArray(v.effective.outlets) || v.effective.outlets.length !== v.effective.mode.outletIds.length) return null;
  const nativeByOutlet = new Map<string, string>();
  for (const outlet of v.effective.outlets) {
    if (!object(outlet) || !id(outlet.id) || !id(outlet.nativePartId) ||
        nativeByOutlet.has(outlet.id) || [...nativeByOutlet.values()].includes(outlet.nativePartId)) return null;
    nativeByOutlet.set(outlet.id, outlet.nativePartId);
  }
  if (!sameIds([...nativeByOutlet.keys()], v.effective.mode.outletIds)) return null;
  return { binding: {
    modelId: v.modelId, revisionId: v.revisionId, configurationId: v.configurationId,
    modeId: v.effective.mode.id, outletIds: [...v.effective.mode.outletIds],
    // PR2 revisionId hashes current model records. Boundary selection is a
    // separate host choice, so include it to invalidate on a same-model switch.
    geometryRevision: JSON.stringify([v.revisionId, raw.boundaryPartId]),
  }, nativeByOutlet };
}
function sameNative(a: Read, b: Read): boolean {
  return bindingMatches(a.binding, b.binding) && a.binding.geometryRevision === b.binding.geometryRevision &&
    a.binding.modeId === b.binding.modeId && sameIds(a.binding.outletIds, b.binding.outletIds) &&
    [...a.nativeByOutlet].every(([key, val]) => b.nativeByOutlet.get(key) === val);
}
function refusal(reason: string): Adapted { return { status: "refused", reason }; }

/** PR2/3 structural bridge. This intentionally accepts only complete native
 * WorkshopPathPreview output, with current one-origin 7x7 sampler. No synthetic
 * fixture proof, unresolved sample, invented endpoint, or density as flow.
 * Native host retains the responsibility to evaluate the geometry and supply
 * freshly read values; this cannot authenticate a caller's JSON. */
export function adaptShowerWorkshopVisual(current: CurrentShowerVisualRead, raw: unknown): Adapted {
  const c = readCurrent(current);
  if (!c) return refusal("Fresh ready native configuration and boundary required.");
  const b = c.binding;
  if (!object(raw) || raw.status !== "sampled_declared_geometry" || raw.geometryComplete !== true ||
      raw.basis !== "native_model_records_only" || raw.physicalContainment !== "not_proven" ||
      raw.nativeBoundaryId !== current.boundaryPartId || raw.reason !== null) return refusal("Native path geometry is incomplete or boundary has changed.");
  const previous = readCurrent({ configuration: raw.preview, boundaryPartId: current.boundaryPartId });
  if (!previous || !sameNative(c, previous)) return refusal("Native path preview does not match current configuration.");
  const trace = raw.trace;
  if (!object(trace) || trace.status !== "sampled_declared_geometry" || trace.physicalContainment !== "not_proven" ||
      !bindingMatches(trace.binding, b) || !modeMatches(trace.mode, b) || !object(trace.coverage)) return refusal("Native trace is stale, partial or not a selected mode.");
  const coverage = trace.coverage;
  if (coverage.kind !== "verified_native_model_scope" || !bindingMatches(coverage.binding, b) ||
      coverage.sourceId !== current.boundaryPartId || !empty(coverage.unresolvedBlockerIds) ||
      !ids(coverage.outletIds, MAX_DECLARED_OUTLETS) || !ids(coverage.blockerIds, MAX_BLOCKERS) ||
      !coverage.blockerIds.length) return refusal("Verified native model scope and exact coverage required.");
  if (!Array.isArray(raw.nativeOutlets) || raw.nativeOutlets.length !== coverage.outletIds.length ||
      !Array.isArray(raw.nativeBlockers) || raw.nativeBlockers.length > MAX_BLOCKERS) return refusal("Native inventory missing.");
  const allOutlets = new Map<string, string>();
  const allSources = new Set<string>();
  for (const row of raw.nativeOutlets) {
    if (!object(row) || !id(row.outletId) || !id(row.nativeId) || allOutlets.has(row.outletId) || allSources.has(row.nativeId))
      return refusal("Ambiguous native outlet inventory.");
    allOutlets.set(row.outletId, row.nativeId); allSources.add(row.nativeId);
  }
  if (!sameIds([...allOutlets.keys()], coverage.outletIds) ||
      [...c.nativeByOutlet].some(([key, val]) => allOutlets.get(key) !== val)) return refusal("Selected outlet bindings or coverage do not agree.");
  const blockerIds: string[] = [];
  const nativeIds = new Set<string>();
  for (const row of raw.nativeBlockers) {
    if (!object(row) || !id(row.nativeId) || nativeIds.has(row.nativeId) || !ids(row.blockerIds, MAX_BLOCKERS) || !row.blockerIds.length)
      return refusal("Ambiguous native blocker inventory.");
    nativeIds.add(row.nativeId); blockerIds.push(...row.blockerIds);
    if (blockerIds.length > MAX_BLOCKERS) return refusal("Blocker inventory exceeds preview limit.");
  }
  if (!sameIds(blockerIds, coverage.blockerIds) || !nativeIds.has(current.boundaryPartId) ||
      [...allSources].some(source => !nativeIds.has(source))) return refusal("Native blocker coverage does not reconcile.");
  const samples = trace.paths, counts = trace.counts;
  const expected = NATIVE_GRID_SAMPLES * b.outletIds.length;
  if (!Array.isArray(samples) || samples.length !== expected || !object(counts) ||
      counts.samples !== expected || counts.hits !== expected || counts.noHit !== 0 || counts.exteriorUnresolved !== 0 ||
      typeof counts.exteriorBeforeHit !== "number" || !Number.isInteger(counts.exteriorBeforeHit))
    return refusal("Complete native one-origin sample inventory required.");
  const seen = new Set<string>();
  const origins = new Map<string, Vec3Tuple>();
  const paths: ShowerVisualPath[] = [];
  let beforeHit = 0;
  for (const p of samples) {
    if (!object(p) || !id(p.outletId) || !b.outletIds.includes(p.outletId) || typeof p.sampleId !== "string" ||
        p.sampleId.length > 256 || seen.has(p.sampleId) || !tuple(p.originMm) || !tuple(p.direction, 1.000000001) ||
        Math.abs(Math.hypot(...p.direction) - 1) > 1e-9 || !object(p.hit) || !tuple(p.hit.pointMm) ||
        !ids(p.hit.blockerIds, MAX_BLOCKERS) || !p.hit.blockerIds.length ||
        p.hit.blockerIds.some(key => !blockerIds.includes(key)) ||
        typeof p.hit.distanceMm !== "number" || !Number.isFinite(p.hit.distanceMm) ||
        p.hit.distanceMm < 5 || p.hit.distanceMm > NATIVE_RAY_LIMIT_MM || !object(p.exteriorCrossing)) return refusal("Missing or malformed first-hit endpoint.");
    let parsed: unknown;
    try { parsed = JSON.parse(p.sampleId); } catch { return refusal("Invalid native sample ID."); }
    if (!Array.isArray(parsed) || parsed.length !== 4 || parsed[0] !== p.outletId || parsed[1] !== 0 ||
        ![parsed[2], parsed[3]].every(x => Number.isInteger(x) && x >= -3 && x <= 3) ||
        JSON.stringify(parsed) !== p.sampleId) return refusal("Native sample grid identity mismatch.");
    const origin = p.originMm, dir = p.direction, end = p.hit.pointMm, distance = p.hit.distanceMm;
    const old = origins.get(p.outletId);
    if (old && ([0, 1, 2] as const).some(i => Math.abs(old[i] - origin[i]) > TOLERANCE_MM)) return refusal("Native source origins disagree.");
    origins.set(p.outletId, origin);
    const onRay = (point: Vec3Tuple, d: number) => Math.hypot(
      point[0] - origin[0] - dir[0] * d, point[1] - origin[1] - dir[1] * d, point[2] - origin[2] - dir[2] * d,
    ) <= TOLERANCE_MM;
    if (!onRay(end, distance)) return refusal("First-hit endpoint does not lie on its declared ray.");
    const crossing = p.exteriorCrossing;
    if (crossing.kind === "before_hit") {
      if (!tuple(crossing.pointMm)) return refusal("Exterior crossing point missing.");
      const d = (crossing.pointMm[0] - origin[0]) * dir[0] + (crossing.pointMm[1] - origin[1]) * dir[1] + (crossing.pointMm[2] - origin[2]) * dir[2];
      if (d <= 0 || d >= distance || !onRay(crossing.pointMm, d)) return refusal("Exterior crossing does not reconcile.");
      beforeHit++;
    } else if (crossing.kind !== "not_seen" || crossing.pointMm !== undefined) return refusal("Unresolved or malformed exterior crossing.");
    seen.add(p.sampleId);
    paths.push({ outletId: p.outletId, sampleId: p.sampleId, originMm: [...origin], hitMm: [...end] });
  }
  if (beforeHit !== counts.exteriorBeforeHit) return refusal("Exterior crossing inventory does not reconcile.");
  // Explicit per-outlet exact grid, so no unselected/missing emitter can hide
  // behind balanced totals. Never fabricate a sample to fill a gap.
  for (const outletId of b.outletIds) {
    for (let x = -3; x <= 3; x++) for (let y = -3; y <= 3; y++)
      if (!seen.has(JSON.stringify([outletId, 0, x, y]))) return refusal("Native outlet sample inventory is incomplete.");
  }
  return { status: "bound", receipt: { binding: b, geometryComplete: true, paths } };
}

function refused(reason: string): ShowerVisualResult {
  return { status: "refused", reason: "Water visualization unavailable: " + reason, omittedPaths: 0, draws: 0, streaks: 0, triangles: 0 };
}
/** Explicit optional host controller. No timer or read implementation, accepts
 * freshly evaluated native results from host and clears all meshes on changes. */
export class NativeShowerWorkshopVisual {
  private readonly spray: ShowerWorkshopSpray;
  private current: Read | null = null;
  private state: ShowerVisualResult;
  constructor(world: Object3D) {
    this.spray = new ShowerWorkshopSpray(world);
    this.state = this.spray.result;
  }
  /** Host displays this reason, including persistent unavailable state, instead
   * of implying a dry room is a completed preview. Explicit Stop clears it. */
  get result(): ShowerVisualResult { return { ...this.state }; }
  start(current: CurrentShowerVisualRead, native: unknown, seed: number): ShowerVisualResult {
    this.stop();
    const next = adaptShowerWorkshopVisual(current, native);
    if (next.status === "refused") {
      this.state = refused(next.reason); return this.result;
    }
    const result = this.spray.start(next.receipt.binding, next.receipt, seed);
    if (result.status !== "refused") this.current = readCurrent(current);
    this.state = result.status === "refused" ? refused(result.reason) : result;
    return this.result;
  }
  step(elapsedSeconds: number, current: CurrentShowerVisualRead): ShowerVisualResult {
    if (!this.current) return this.result;
    const next = readCurrent(current);
    if (!next || !sameNative(this.current, next)) {
      this.stop();
      this.state = refused("Current native model, mode, outlet, configuration or boundary changed.");
      return this.result;
    }
    const result = this.spray.step(elapsedSeconds, next.binding);
    if (result.status === "refused") this.current = null;
    this.state = result.status === "refused" ? refused(result.reason) : result;
    return this.result;
  }
  stop(): void {
    this.current = null; this.spray.stop(); this.state = this.spray.result;
  }
  dispose(): void { this.stop(); }
}
