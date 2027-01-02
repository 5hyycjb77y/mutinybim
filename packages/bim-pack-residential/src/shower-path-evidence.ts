// SPDX-License-Identifier: Apache-2.0

/** Illustrative first-hit sampling of declared boxes, not liquid transport or a wet/dry check. */
export type ShowerVector3 = readonly [number, number, number];
export interface ShowerPathBinding {
  readonly modelId: string;
  readonly revisionId: string;
  readonly configurationId: string;
}
export interface ShowerPathMode {
  readonly id: string;
  readonly outletIds: readonly string[];
}
export interface ShowerPathExpectation extends ShowerPathBinding {
  readonly mode: ShowerPathMode;
}
export interface ShowerPathSource {
  readonly id: string;
  /** One to five declared nozzle positions, in model-world mm. */
  readonly originsMm: readonly ShowerVector3[];
  /** Orthonormal directions; either handedness is supported. */
  readonly forward: ShowerVector3;
  readonly across: ShowerVector3;
  readonly up: ShowerVector3;
  /** Square fan half-angle, not measured spray distribution. */
  readonly coneDeg: number;
}
export interface ShowerPathBlocker {
  readonly id: string;
  readonly centerMm: ShowerVector3;
  readonly axes: readonly [ShowerVector3, ShowerVector3, ShowerVector3];
  readonly halfSizeMm: ShowerVector3;
}
export interface ShowerPathInput extends ShowerPathBinding {
  readonly requestedModeId: string;
  readonly mode: ShowerPathMode;
  readonly sources: readonly ShowerPathSource[];
  readonly blockers: readonly ShowerPathBlocker[];
  readonly coverage: {
    readonly binding: ShowerPathBinding;
    /** Verified native scope is assigned only by the internal residential adapter. Pure caller input is not authorization. */
    readonly kind: "synthetic_fixture" | "verified_native_model_scope" | "unverified_native_read";
    readonly sourceId: string;
    readonly outletIds: readonly string[];
    readonly blockerIds: readonly string[];
    readonly unresolvedBlockerIds: readonly string[];
  };
  /** A declared boundary plane, not the complete enclosure. */
  readonly exteriorPlane: { readonly pointMm: ShowerVector3; readonly outward: ShowerVector3 };
  readonly maxDistanceMm: number;
}
export interface ShowerPathSample {
  readonly outletId: string;
  readonly sampleId: string;
  readonly originMm: ShowerVector3;
  readonly direction: ShowerVector3;
  readonly hit: {
    /** All nearest hits within the declared distance tolerance, in stable order. */
    readonly blockerIds: readonly string[];
    readonly distanceMm: number;
    readonly pointMm: ShowerVector3;
  } | null;
  readonly exteriorCrossing: { readonly kind: "before_hit" | "not_seen" | "unresolved"; readonly pointMm?: ShowerVector3 };
}
export type ShowerPathReceipt =
  | { readonly status: "refused"; readonly reason: string; readonly physicalContainment: "not_proven"; readonly paths: readonly [] }
  | {
    readonly status: "sampled_declared_geometry" | "incomplete";
    readonly binding: ShowerPathBinding;
    readonly mode: ShowerPathMode;
    readonly coverage: ShowerPathInput["coverage"];
    readonly physicalContainment: "not_proven";
    readonly paths: readonly ShowerPathSample[];
    readonly counts: { readonly samples: number; readonly hits: number; readonly noHit: number; readonly exteriorBeforeHit: number; readonly exteriorUnresolved: number };
  };

const MAX_COORD_MM = 1e7;
const MAX_DISTANCE_MM = 1e5;
const MAX_OUTLETS = 9;
const MAX_BLOCKERS = 128;
const AXIS_EPS = 1e-10;
const DIST_EPS_MM = 1e-6;
const DIR_EPS = 1e-14;
const dot = (a: ShowerVector3, b: ShowerVector3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: ShowerVector3, b: ShowerVector3): ShowerVector3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const advance = (a: ShowerVector3, b: ShowerVector3, t: number): ShowerVector3 => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t];
const normalize = (v: ShowerVector3): ShowerVector3 => { const n = Math.hypot(...v); return [v[0] / n, v[1] / n, v[2] / n]; };
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
function id(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 200 && value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value);
}
function tuple(value: unknown, bound = MAX_COORD_MM): value is ShowerVector3 {
  return Array.isArray(value) && value.length === 3 && [0, 1, 2].every((i) => typeof value[i] === "number" && Number.isFinite(value[i]) && Math.abs(value[i]) <= bound);
}
function unit(value: unknown): value is ShowerVector3 {
  return tuple(value, 1 + AXIS_EPS) && Math.abs(dot(value, value) - 1) <= AXIS_EPS;
}
function orthogonal(a: unknown, b: unknown, c: unknown): boolean {
  return unit(a) && unit(b) && unit(c) && Math.abs(dot(a, b)) <= AXIS_EPS && Math.abs(dot(a, c)) <= AXIS_EPS && Math.abs(dot(b, c)) <= AXIS_EPS;
}
function ids(value: unknown, max: number): value is readonly string[] {
  return Array.isArray(value) && value.length <= max && Array.from(value).every(id) && new Set(value).size === value.length;
}
function binding(value: unknown): value is ShowerPathBinding {
  return object(value) && id(value.modelId) && id(value.revisionId) && id(value.configurationId);
}
function sameBinding(a: ShowerPathBinding, b: ShowerPathBinding): boolean {
  return a.modelId === b.modelId && a.revisionId === b.revisionId && a.configurationId === b.configurationId;
}
function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && new Set(a).size === a.length && new Set(b).size === b.length && a.every((key) => b.includes(key));
}
function geometryList<T>(value: unknown, limit: number, valid: (item: unknown) => item is T): value is readonly T[] {
  // Array.from visits sparse slots so a missing item fails validation.
  return Array.isArray(value) && value.length <= limit && Array.from(value).every(valid);
}
function source(value: unknown): value is ShowerPathSource {
  return object(value) && id(value.id) && Array.isArray(value.originsMm) && value.originsMm.length > 0 && value.originsMm.length <= 5
    && Array.from(value.originsMm).every((p) => tuple(p))
    && orthogonal(value.forward, value.across, value.up)
    && typeof value.coneDeg === "number" && Number.isFinite(value.coneDeg) && value.coneDeg > 0 && value.coneDeg <= 45;
}
function blocker(value: unknown): value is ShowerPathBlocker {
  return object(value) && id(value.id) && tuple(value.centerMm) && Array.isArray(value.axes) && value.axes.length === 3
    && orthogonal(value.axes[0], value.axes[1], value.axes[2]) && tuple(value.halfSizeMm)
    && value.halfSizeMm.every((v) => v >= DIST_EPS_MM);
}
function refuse(reason: string): ShowerPathReceipt {
  return { status: "refused", reason, physicalContainment: "not_proven", paths: [] };
}
/** The closed interval inside a declared oriented solid; origins inside are immediate hits. */
function intersect(origin: ShowerVector3, direction: ShowerVector3, box: ShowerPathBlocker, max: number): number | null {
  const offset = sub(origin, box.centerMm);
  let near = 0;
  let far = max;
  for (const i of [0, 1, 2] as const) {
    const p = dot(offset, box.axes[i]);
    const d = dot(direction, box.axes[i]);
    const h = box.halfSizeMm[i];
    if (Math.abs(d) <= DIR_EPS) {
      if (Math.abs(p) > h) return null;
      continue;
    }
    const a = (-h - p) / d;
    const b = (h - p) / d;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return null;
  }
  return near;
}
/** Pure bounded preview; caller binding is a consistency check, not authorization or independently observed native state. */
export function traceShowerPaths(input: ShowerPathInput, expected: ShowerPathExpectation): ShowerPathReceipt {
  if (!binding(input) || !binding(expected) || !sameBinding(input, expected)) return refuse("Stale or unknown model, revision or configuration.");
  if (!object(input.mode) || !id(input.requestedModeId) || input.requestedModeId !== input.mode.id || !ids(input.mode.outletIds, MAX_OUTLETS) || input.mode.outletIds.length === 0) return refuse("Unknown, empty or mismatched effective outlet mode.");
  if (!object(expected.mode) || !id(expected.mode.id) || !ids(expected.mode.outletIds, MAX_OUTLETS) || expected.mode.id !== input.mode.id || !sameIds(expected.mode.outletIds, input.mode.outletIds)) return refuse("Outlet selection does not match the current effective mode.");
  const c = input.coverage;
  if (!object(c) || !binding(c.binding) || !sameBinding(input, c.binding) || !id(c.sourceId) || (c.kind !== "synthetic_fixture" && c.kind !== "verified_native_model_scope" && c.kind !== "unverified_native_read")
    || !ids(c.outletIds, MAX_OUTLETS) || !ids(c.blockerIds, MAX_BLOCKERS) || !ids(c.unresolvedBlockerIds, MAX_BLOCKERS)
    || c.unresolvedBlockerIds.some((key) => !c.blockerIds.includes(key))) return refuse("Missing, stale or malformed geometry coverage.");
  if (!geometryList(input.sources, MAX_OUTLETS, source) || !ids(input.sources.map((s) => s.id), MAX_OUTLETS)
    || !sameIds(input.sources.map((s) => s.id), c.outletIds) || input.mode.outletIds.some((key) => !c.outletIds.includes(key))) return refuse("Unknown, duplicate, stale or missing outlet geometry.");
  if (!geometryList(input.blockers, MAX_BLOCKERS, blocker) || !ids(input.blockers.map((b) => b.id), MAX_BLOCKERS)
    || !sameIds([...input.blockers.map((b) => b.id), ...c.unresolvedBlockerIds], c.blockerIds)) return refuse("Unknown, duplicate or unsupported blocker geometry.");
  if (!object(input.exteriorPlane) || !tuple(input.exteriorPlane.pointMm) || !unit(input.exteriorPlane.outward) || !Number.isFinite(input.maxDistanceMm)
    || input.maxDistanceMm <= DIST_EPS_MM || input.maxDistanceMm > MAX_DISTANCE_MM) return refuse("Unsupported boundary plane or ray limit.");

  const paths: ShowerPathSample[] = [];
  const selectedIds = [...input.mode.outletIds].sort();
  const unresolvedGeometry = c.kind === "unverified_native_read" || c.unresolvedBlockerIds.length !== 0;
  for (const outletId of selectedIds) {
    const s = input.sources.find((candidate) => candidate.id === outletId);
    if (!s) return refuse("Missing selected source geometry.");
    const spread = Math.tan(s.coneDeg * Math.PI / 180);
    for (const [originIndex, originMm] of s.originsMm.entries()) {
      for (let x = -3; x <= 3; x++) {
        for (let y = -3; y <= 3; y++) {
          const direction = normalize(advance(advance(s.forward, s.across, spread * x / 3), s.up, spread * y / 3));
          const candidates: Array<{ id: string; distance: number }> = [];
          for (const b of input.blockers) {
            const distance = intersect(originMm, direction, b, input.maxDistanceMm);
            if (distance !== null) candidates.push({ id: b.id, distance });
          }
          const nearest = candidates.length ? Math.min(...candidates.map((b) => b.distance)) : null;
          const hit = nearest === null ? null : {
            blockerIds: candidates.filter((b) => Math.abs(b.distance - nearest) <= DIST_EPS_MM).map((b) => b.id).sort(),
            distanceMm: nearest,
            pointMm: advance(originMm, direction, nearest),
          };
          const fromPlane = dot(sub(originMm, input.exteriorPlane.pointMm), input.exteriorPlane.outward);
          const towards = dot(direction, input.exteriorPlane.outward);
          const crossing = towards > DIR_EPS ? -fromPlane / towards : Infinity;
          let exteriorCrossing: ShowerPathSample["exteriorCrossing"];
          // A crossing beyond a missing hit horizon remains unresolved. An already exterior or boundary origin is not a containment check.
          if (fromPlane >= -DIST_EPS_MM || unresolvedGeometry || (hit !== null && Math.abs(crossing - hit.distanceMm) <= DIST_EPS_MM)) {
            exteriorCrossing = { kind: "unresolved" };
          } else if (crossing > 0 && crossing < (hit?.distanceMm ?? input.maxDistanceMm) - DIST_EPS_MM) {
            exteriorCrossing = { kind: "before_hit", pointMm: advance(originMm, direction, crossing) };
          } else {
            exteriorCrossing = { kind: hit === null ? "unresolved" : "not_seen" };
          }
          paths.push({ outletId, sampleId: JSON.stringify([outletId, originIndex, x, y]), originMm: [originMm[0], originMm[1], originMm[2]], direction, hit, exteriorCrossing });
        }
      }
    }
  }
  const hits = paths.filter((p) => p.hit !== null).length;
  const exteriorUnresolved = paths.filter((p) => p.exteriorCrossing.kind === "unresolved").length;
  const bindingValue = { modelId: input.modelId, revisionId: input.revisionId, configurationId: input.configurationId };
  return {
    status: unresolvedGeometry || hits !== paths.length || exteriorUnresolved ? "incomplete" : "sampled_declared_geometry",
    binding: bindingValue, mode: { id: input.mode.id, outletIds: selectedIds },
    coverage: { binding: { ...bindingValue }, kind: c.kind, sourceId: c.sourceId, outletIds: [...c.outletIds].sort(), blockerIds: [...c.blockerIds].sort(), unresolvedBlockerIds: [...c.unresolvedBlockerIds].sort() },
    physicalContainment: "not_proven", paths,
    counts: { samples: paths.length, hits, noHit: paths.length - hits, exteriorBeforeHit: paths.filter((p) => p.exteriorCrossing.kind === "before_hit").length, exteriorUnresolved },
  };
}
