import type { ConvexPieces, Mat4Tuple, SolidProgram, TriangleMesh } from "@permitzip/bim-geometry";
import { canonicalJson } from "../canonical";
import { modelShapeParams, paramValue, resolveDim, type PartTypeDefinition } from "../parts";
import type { ParamValue } from "../types";
import { IDENTITY_MAT4, meshBounds } from "./mat4";
import { bodiesMeshKey, modelMeshKey, partMeshProvider as provider, registerPartMeshProvider, type PartMeshProvider } from "./mesh-provider";
import { resolvePartModel, type ResolvedBody } from "./resolve";
import { apply } from "./resolve-2";
import type { DetailLevel } from "./schema";
import { GROUND_BODY, isPartModel3, type AnyPartModel, type PartModel3 } from "./schema-3";

export type { PartMeshProvider } from "./mesh-provider";

export class PartGeometryUnavailableError extends Error {
  constructor() {
    super("Modeled parts need the geometry engine, and it isn't loaded yet; call initPartGeometry() first");
    this.name = "PartGeometryUnavailableError";
  }
}

export class PartModelError extends Error {
  constructor(
    message: string,
    readonly field: string,
  ) {
    super(message);
    this.name = "PartModelError";
  }
}

export function setPartMeshProvider(next: PartMeshProvider | null): void {
  registerPartMeshProvider(next);
  posedMeshes.clear();
  posedPieces.clear();
}

export function partGeometryReady(): boolean {
  return provider !== null;
}

/** Everything a modeled part's mesh depends on, as one string. Parts of the same size share it. */
export function partMeshKey(def: PartTypeDefinition, values: Readonly<Record<string, ParamValue>>, detail: DetailLevel): string {
  const model = def.model;
  if (!model) throw new PartModelError(`${def.typeName} has no model`, "model");
  const resolved: Record<string, ParamValue | null> = {};
  for (const p of [...def.typeParams, ...def.instanceParams]) {
    if (p.kind === "text" || p.kind === "choice" || p.kind === "material") continue;
    resolved[p.name] = paramValue(def, values, p.name) ?? null;
  }
  return `${detail}|${modelMeshKey(model, detail)}|${canonicalJson(resolved)}`;
}

/** The modeled part's triangles in its local frame (millimetres). */
export function partMesh(def: PartTypeDefinition, values: Readonly<Record<string, ParamValue>> = {}, detail: DetailLevel = "fine"): TriangleMesh {
  const model = def.model;
  if (!model) throw new PartModelError(`${def.typeName} has no model`, "model");
  if (!provider) throw new PartGeometryUnavailableError();
  const key = partMeshKey(def, values, detail);
  if (!isPartModel3(model)) return provider.get(key, () => programOf(def, model, values, detail));
  const hit = recent(posedMeshes, key);
  if (hit) return hit;
  return remember(posedMeshes, key, joinedMesh(partBodyMeshes(def, values, detail).map((b) => b.mesh)));
}

/** One rigid piece of a part, as triangles where the part's joints now put it (the part's local frame, millimetres). */
export interface PartBodyMesh {
  /** The body's id; `ground` for the part's fixed piece, and for the whole of a part that doesn't move. */
  readonly id: string;
  readonly name: string;
  readonly mesh: TriangleMesh;
}

/** Meshes in the posed part frame, in body order with the fixed piece first. */
export function partBodyMeshes(def: PartTypeDefinition, values: Readonly<Record<string, ParamValue>> = {}, detail: DetailLevel = "fine"): PartBodyMesh[] {
  const model = def.model;
  if (!model) throw new PartModelError(`${def.typeName} has no model`, "model");
  if (!provider) throw new PartGeometryUnavailableError();
  if (!isPartModel3(model)) return [{ id: GROUND_BODY, name: def.typeName, mesh: partMesh(def, values, detail) }];
  const out: PartBodyMesh[] = [];
  for (const { body, key } of bodySolids(def, model, values, detail)) {
    out.push({ id: body.id, name: body.name, mesh: movedMesh(provider.get(key, () => body.program), body.transform) });
  }
  return out;
}

/** One rigid piece of a part as convex pieces where it was drawn (every joint at 0), in the part's local frame (millimetres). */
export interface PartBodyPieces {
  readonly id: string;
  readonly name: string;
  /** The body's solid as drawn. Moved by the body's place at any state (`partBodyPoses`, `partSweep`), it is the body there: a rigid move keeps a convex piece convex. */
  readonly pieces: ConvexPieces;
}

/** Convex pieces in each body's drawn frame. Joint values leave these solids unchanged. */
export function partBodyPieces(def: PartTypeDefinition, values: Readonly<Record<string, ParamValue>> = {}, detail: DetailLevel = "fine"): PartBodyPieces[] {
  const model = def.model;
  if (!model) throw new PartModelError(`${def.typeName} has no model`, "model");
  if (!provider) throw new PartGeometryUnavailableError();
  if (!isPartModel3(model)) return [];
  const out: PartBodyPieces[] = [];
  for (const { body, key } of bodySolids(def, model, values, detail)) {
    out.push({ id: body.id, name: body.name, pieces: provider.pieces(key, () => body.program) });
  }
  return out;
}

function programOf(def: PartTypeDefinition, model: AnyPartModel, values: Readonly<Record<string, ParamValue>>, detail: DetailLevel): SolidProgram {
  const resolved = resolvePartModel(model, (d) => resolveDim(def, values, d), { detail });
  const first = resolved.issues[0] ?? resolved.unloaded?.[0];
  if (first) throw new PartModelError(`${def.typeName}: ${first.message}`, first.field);
  return resolved.program;
}

/**
 * The modeled part's solid as convex pieces in its local frame (millimetres):
 * what clash reads, so something passing through a hollow body is clear. One
 * set per type + size + detail level, built only when clash asks.
 */
export function partConvexPieces(def: PartTypeDefinition, values: Readonly<Record<string, ParamValue>> = {}, detail: DetailLevel = "fine"): ConvexPieces {
  const model = def.model;
  if (!model) throw new PartModelError(`${def.typeName} has no model`, "model");
  if (!provider) throw new PartGeometryUnavailableError();
  const key = partMeshKey(def, values, detail);
  if (!isPartModel3(model)) return provider.pieces(key, () => programOf(def, model, values, detail));
  const hit = recent(posedPieces, key);
  if (hit) return hit;
  const pieces: Array<{ positions: Float32Array; indices: Uint32Array }> = [];
  let cellMm = 0;
  const bodies = posedBodies(def, model, values, detail);
  for (const { body, key: bodyKey } of bodySolids(def, model, values, detail, bodies)) {
    const drawn = provider.pieces(bodyKey, () => body.program);
    cellMm = Math.max(cellMm, drawn.cellMm);
    for (const piece of drawn.pieces) pieces.push({ positions: movedPositions(piece.positions, body.transform), indices: piece.indices });
  }
  return remember(posedPieces, key, { pieces, cellMm });
}

// ------------------------------------------------------------------ parts that move (schema 3)

/** Posed results kept per size and joint values, so drawing a placed part again costs nothing. Small: a body's own solid lives in the provider. */
const POSED_CAPACITY = 256;
const posedMeshes = new Map<string, TriangleMesh>();
const posedPieces = new Map<string, ConvexPieces>();

function recent<T>(map: Map<string, T>, key: string): T | undefined {
  const hit = map.get(key);
  if (hit === undefined) return undefined;
  map.delete(key);
  map.set(key, hit);
  return hit;
}

function remember<T>(map: Map<string, T>, key: string, value: T): T {
  map.set(key, value);
  if (map.size > POSED_CAPACITY) {
    const oldest = map.keys().next();
    if (!oldest.done) map.delete(oldest.value);
  }
  return value;
}

/** Resolve rigid body transforms and drawn bounds without building solids. */
export function partBodyPoses(def: PartTypeDefinition, values: Readonly<Record<string, ParamValue>> = {}, detail: DetailLevel = "fine"): readonly ResolvedBody[] {
  const model = def.model;
  if (!model || !isPartModel3(model)) return [];
  return posedBodies(def, model, values, detail);
}

/** The model's bodies where its joints now put them. Throws like `programOf` when the model has an issue (a joint past its limit, an open closure). */
function posedBodies(def: PartTypeDefinition, model: PartModel3, values: Readonly<Record<string, ParamValue>>, detail: DetailLevel): readonly ResolvedBody[] {
  const resolved = resolvePartModel(model, (d) => resolveDim(def, values, d), { detail });
  const first = resolved.issues[0] ?? resolved.unloaded?.[0];
  if (first) throw new PartModelError(`${def.typeName}: ${first.message}`, first.field);
  return resolved.bodies ?? [];
}

/** Everything the bodies' drawn solids depend on, as one string (each body adds its id): never a joint's value. */
function bodiesKey(def: PartTypeDefinition, model: PartModel3, values: Readonly<Record<string, ParamValue>>, detail: DetailLevel): string {
  const resolved: Record<string, ParamValue | null> = {};
  for (const name of modelShapeParams(def)) resolved[name] = paramValue(def, values, name) ?? null;
  return bodiesMeshKey(model, detail, resolved);
}

function* bodySolids(def: PartTypeDefinition, model: PartModel3, values: Readonly<Record<string, ParamValue>>, detail: DetailLevel, bodies?: readonly ResolvedBody[]) {
  const drawnKey = bodiesKey(def, model, values, detail);
  for (const body of bodies ?? posedBodies(def, model, values, detail)) {
    if (body.program.steps.length) yield { body, key: `${drawnKey}|body:${body.id}` };
  }
}

function isIdentity(m: Mat4Tuple): boolean {
  return m.every((v, i) => v === IDENTITY_MAT4[i]);
}

/** Positions moved by a rigid transform: worked in doubles, stored as the mesh stores them. */
function movedPositions(positions: Float32Array, m: Mat4Tuple): Float32Array {
  if (isIdentity(m)) return positions;
  const out = new Float32Array(positions.length);
  for (let i = 0; i + 2 < positions.length; i += 3) out.set(apply(m, [positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0]), i);
  return out;
}

function movedMesh(mesh: TriangleMesh, m: Mat4Tuple): TriangleMesh {
  if (isIdentity(m)) return mesh;
  const positions = movedPositions(mesh.positions, m);
  return { positions, indices: mesh.indices, triangleCount: mesh.triangleCount, bounds: meshBounds(positions) };
}

/** Several bodies' triangles as one mesh, in body order (the bodies stay separate solids). */
function joinedMesh(meshes: readonly TriangleMesh[]): TriangleMesh {
  const live = meshes.filter((m) => m.triangleCount > 0);
  if (live.length === 1 && live[0]) return live[0];
  const positions = new Float32Array(live.reduce((n, m) => n + m.positions.length, 0));
  const indices = new Uint32Array(live.reduce((n, m) => n + m.indices.length, 0));
  let pOff = 0;
  let iOff = 0;
  for (const m of live) {
    positions.set(m.positions, pOff);
    for (let i = 0; i < m.indices.length; i++) indices[iOff + i] = (m.indices[i] ?? 0) + pOff / 3;
    pOff += m.positions.length;
    iOff += m.indices.length;
  }
  return { positions, indices, triangleCount: indices.length / 3, bounds: meshBounds(positions) };
}
