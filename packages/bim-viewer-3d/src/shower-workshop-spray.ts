// SPDX-License-Identifier: Apache-2.0
import * as THREE from "three";
import { kernelToScene, type Vec3Tuple } from "./coords";
import { createWalkWaterMaterial } from "./walk-water";

/** Optional renderer-only input; full model world coordinates, native mm/Z-up.
 * A host must adapt its evaluated trace to these fields. No receipt here certifies
 * containment, flow, pressure, coverage, slip, or hydraulic performance. */
export interface ShowerVisualBinding {
  readonly modelId: string;
  readonly revisionId: string;
  readonly geometryRevision: string;
  readonly configurationId: string;
  readonly modeId: string;
  readonly outletIds: readonly string[];
}
export interface ShowerVisualPath {
  readonly outletId: string;
  readonly sampleId: string;
  readonly originMm: Vec3Tuple;
  /** Confirmed first-hit endpoint. Null means unresolved/missed, never invented. */
  readonly hitMm: Vec3Tuple | null;
}
export interface ShowerVisualReceipt {
  readonly binding: ShowerVisualBinding;
  readonly geometryComplete: boolean;
  readonly paths: readonly ShowerVisualPath[];
}

const MAX_OUTLETS = 5;
const MAX_INPUT_PATHS = 4096;
const MAX_PATHS_PER_OUTLET = 64;
const STREAKS_PER_PATH = 2;
const MAX_SCENE_COORD_MM = 100_000_000;
const MAX_PATH_M = 10;
const MAX_VISUAL_TIME_S = 24 * 3600;
const TRIANGLES_PER_STREAK = 4;
export const SHOWER_VISUAL_BUDGET = Object.freeze({
  outlets: MAX_OUTLETS, acceptedInputPaths: MAX_INPUT_PATHS,
  pathsPerOutlet: MAX_PATHS_PER_OUTLET,
  streaks: MAX_OUTLETS * MAX_PATHS_PER_OUTLET * STREAKS_PER_PATH,
  triangles: MAX_OUTLETS * MAX_PATHS_PER_OUTLET * STREAKS_PER_PATH * TRIANGLES_PER_STREAK,
  draws: MAX_OUTLETS,
});
export interface ShowerVisualResult {
  readonly status: "active" | "partial" | "refused" | "off";
  readonly reason: string;
  readonly omittedPaths: number;
  readonly draws: number;
  readonly streaks: number;
  readonly triangles: number;
}

interface Segment {
  readonly from: THREE.Vector3;
  readonly delta: THREE.Vector3;
  readonly right: THREE.Vector3;
  readonly cross: THREE.Vector3;
  readonly length: number;
  readonly phase: number;
}
interface Batch {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  readonly segments: readonly Segment[];
}

function identity(s: unknown): s is string {
  return typeof s === "string" && s.length > 0 && s.length <= 512;
}
function validBinding(b: ShowerVisualBinding): boolean {
  return b !== null && typeof b === "object" &&
    [b.modelId, b.revisionId, b.geometryRevision, b.configurationId, b.modeId].every(identity) &&
    Array.isArray(b.outletIds) && b.outletIds.length > 0 && b.outletIds.length <= MAX_OUTLETS &&
    Array.from<unknown>(b.outletIds).every(identity) && new Set(b.outletIds).size === b.outletIds.length;
}
function sameBinding(a: ShowerVisualBinding, b: ShowerVisualBinding): boolean {
  return validBinding(a) && validBinding(b) && a.modelId === b.modelId && a.revisionId === b.revisionId &&
    a.geometryRevision === b.geometryRevision && a.configurationId === b.configurationId &&
    a.modeId === b.modeId && a.outletIds.length === b.outletIds.length &&
    a.outletIds.every(id => b.outletIds.includes(id));
}
function withinPathBudget(paths: unknown): boolean {
  return Array.isArray(paths) && paths.length <= MAX_INPUT_PATHS;
}
function validPoint(p: unknown): p is Vec3Tuple {
  return Array.isArray(p) && p.length === 3 &&
    [p[0], p[1], p[2]].every(x => typeof x === "number" && Number.isFinite(x) && Math.abs(x) <= MAX_SCENE_COORD_MM);
}
function phaseFor(seed: number, key: string): number {
  let h = seed >>> 0;
  for (let i = 0; i < key.length; ++i) h = Math.imul(h ^ key.charCodeAt(i), 16777619) >>> 0;
  return h / 4294967296;
}
function scenePoint(mm: Vec3Tuple): THREE.Vector3 {
  return new THREE.Vector3(...kernelToScene(...mm));
}
function segment(path: ShowerVisualPath, seed: number): Segment | null {
  if (!validPoint(path.originMm) || !validPoint(path.hitMm)) return null;
  const from = scenePoint(path.originMm), delta = scenePoint(path.hitMm).sub(from);
  const length = delta.length();
  if (length < 0.005 || length > MAX_PATH_M) return null;
  const along = delta.clone().normalize();
  const ref = Math.abs(along.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(along, ref).normalize();
  const cross = new THREE.Vector3().crossVectors(along, right).normalize();
  return { from, delta, length, right, cross, phase: phaseFor(seed, path.sampleId) };
}

function createBatch(outletId: string, segments: readonly Segment[]): Batch {
  const count = segments.length * STREAKS_PER_PATH;
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(count * 8 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const normals = new THREE.BufferAttribute(new Float32Array(count * 8 * 3), 3);
  const colours = new THREE.BufferAttribute(new Float32Array(count * 8 * 3), 3);
  const indices = new Uint16Array(count * 12);
  let v = 0, i = 0;
  for (const s of segments) {
    for (let j = 0; j < STREAKS_PER_PATH; j++) {
      for (let k = 0; k < 2; k++) {
        const n = k === 0 ? s.cross : s.right;
        for (let c = 0; c < 4; c++) {
          normals.setXYZ(v + c, n.x, n.y, n.z);
          const tip = c >= 2 ? 0.24 : 0.52;
          colours.setXYZ(v + c, tip * 0.7, tip * 0.86, tip);
        }
        indices.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], i);
        v += 4; i += 6;
      }
    }
  }
  geometry.setAttribute("position", positions);
  geometry.setAttribute("normal", normals);
  geometry.setAttribute("color", colours);
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  const material = createWalkWaterMaterial();
  material.opacity = 0.7;
  material.side = THREE.DoubleSide;
  material.forceSinglePass = true;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "shower-workshop-spray:" + outletId;
  mesh.raycast = () => {};
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // Conservative static bounds contain every future streak. No per-frame bounds
  // recomputation or disabling culling; only exact renderer receipt paths are used.
  const bounds = new THREE.Box3();
  for (const s of segments) bounds.expandByPoint(s.from).expandByPoint(s.from.clone().add(s.delta));
  bounds.expandByScalar(0.002);
  geometry.boundingBox = bounds;
  geometry.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
  return { mesh, segments };
}

function update(batch: Batch, elapsedSeconds: number): void {
  const pos = batch.mesh.geometry.getAttribute("position");
  let v = 0;
  for (const s of batch.segments) {
    // Artist-chosen 4m/s apparent rate and 75mm streak, not engineering values.
    const travel = elapsedSeconds * 4 / s.length;
    const tailFraction = Math.min(0.075 / s.length, 0.45);
    for (let j = 0; j < STREAKS_PER_PATH; j++) {
      const head = (travel + s.phase + j / STREAKS_PER_PATH) % 1;
      const tail = Math.max(0, head - tailFraction);
      // At a confirmed contact stop the streak exactly at its endpoint. A
      // linear receipt is never bent into a ballistic arc beyond its evidence.
      for (let a = 0; a < 2; a++) {
        const axis = a === 0 ? s.right : s.cross;
        for (let k = 0; k < 4; k++) {
          const u = k < 2 ? tail : head;
          const width = (k % 2 === 0 ? -1 : 1) * (k < 2 ? 0.0012 : 0.00045);
          pos.setXYZ(v++, s.from.x + s.delta.x * u + axis.x * width,
            s.from.y + s.delta.y * u + axis.y * width, s.from.z + s.delta.z * u + axis.z * width);
        }
      }
    }
  }
  pos.needsUpdate = true;
}

/** Explicit workshop load only. Caller attaches to a world-coordinate scene root,
 * supplies current binding each update, and renders through its existing viewer.
 * This class has no timers, listeners, model writes, surface material edits,
 * new dependencies, nor inferred collision. It cannot turn any result green. */
export class ShowerWorkshopSpray {
  private batches: Batch[] = [];
  private binding: ShowerVisualBinding | null = null;
  private state: ShowerVisualResult = this.empty("off", "Visual effect is off.");

  constructor(private readonly root: THREE.Object3D) {}

  private empty(status: "off" | "refused", reason: string): ShowerVisualResult {
    return { status, reason, omittedPaths: 0, draws: 0, streaks: 0, triangles: 0 };
  }

  get result(): ShowerVisualResult { return { ...this.state }; }

  start(current: ShowerVisualBinding, receipt: ShowerVisualReceipt, seed: number): ShowerVisualResult {
    this.stop();
    const refuse = (reason: string): ShowerVisualResult => {
      this.state = this.empty("refused", reason);
      return this.result;
    };
    if (!receipt || !sameBinding(current, receipt.binding) || receipt.geometryComplete !== true)
      return refuse("Current complete trace binding required; visual evidence is unresolved.");
    const paths: readonly ShowerVisualPath[] = receipt.paths;
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff || !withinPathBudget(paths))
      return refuse("Invalid visual seed or path budget.");
    const seen = new Set<string>();
    const grouped = new Map<string, { id: string; value: Segment }[]>();
    let omitted = 0;
    for (const p of paths) {
      if (!p || !identity(p.sampleId) || !current.outletIds.includes(p.outletId) || seen.has(p.sampleId))
        return refuse("Invalid, duplicate, or unselected path identity.");
      seen.add(p.sampleId);
      const s = segment(p, seed);
      if (!s) { omitted++; continue; }
      const entries = grouped.get(p.outletId) ?? [];
      entries.push({ id: p.sampleId, value: s });
      grouped.set(p.outletId, entries);
    }
    // Stable lexicographic path IDs; input order doesn't change which rays
    // survive. Uniform stride retains the broad fan instead of taking one side.
    const next: Batch[] = [];
    for (const outletId of [...current.outletIds].sort()) {
      const entries = grouped.get(outletId) ?? [];
      entries.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      const count = Math.min(MAX_PATHS_PER_OUTLET, entries.length);
      if (!count) continue;
      const selected: (typeof entries)[number]["value"][] = [];
      for (let i = 0; i < count; i++) {
        const entry = entries[Math.floor(i * entries.length / count)];
        if (!entry) return refuse("Missing sampled path.");
        selected.push(entry.value);
      }
      omitted += entries.length - selected.length;
      next.push(createBatch(outletId, selected));
    }
    if (!next.length) return refuse("No supported first-hit paths.");
    for (const b of next) { update(b, 0); this.root.add(b.mesh); }
    this.batches = next;
    this.binding = { ...current, outletIds: [...current.outletIds] };
    const streaks = next.reduce((n, b) => n + b.segments.length * STREAKS_PER_PATH, 0);
    this.state = {
      status: omitted > 0 || next.length < current.outletIds.length ? "partial" : "active",
      reason: "Illustrative streaks on confirmed linear paths only; omitted paths and drawing density are not physical water evidence.",
      omittedPaths: omitted, draws: next.length, streaks, triangles: streaks * TRIANGLES_PER_STREAK,
    };
    return this.result;
  }

  /** Absolute visual age from explicit start, so replay ignores frame subdivision.
   * Unknown time or changed revision/mode/geometry removes every stale resource. */
  step(elapsedSeconds: number, current: ShowerVisualBinding): ShowerVisualResult {
    if (!this.binding) return this.result;
    if (!sameBinding(this.binding, current) || !Number.isFinite(elapsedSeconds) ||
        elapsedSeconds < 0 || elapsedSeconds > MAX_VISUAL_TIME_S) {
      this.stop();
      this.state = this.empty("refused", "Visual receipt expired or visual clock invalid.");
      return this.result;
    }
    for (const b of this.batches) update(b, elapsedSeconds);
    return this.result;
  }

  stop(): void {
    for (const b of this.batches) {
      b.mesh.removeFromParent();
      b.mesh.geometry.dispose();
      b.mesh.material.dispose();
    }
    this.batches = [];
    this.binding = null;
    this.state = this.empty("off", "Visual effect is off.");
  }

  dispose(): void { this.stop(); }
}
