import type { ConvexPieces, Mat4Tuple, SolidProgram, TriangleMesh } from "@permitzip/bim-geometry";
import { canonicalJson } from "../canonical";
import { modelShapeParams, paramValue, resolveDim, type PartTypeDefinition } from "../parts";
import type { ParamValue } from "../types";
import { bodiesMeshKey, modelMeshKey, partMeshProvider as provider, registerPartMeshProvider, type PartMeshProvider } from "./mesh-provider";
import { resolvePartModel, type ResolvedBody } from "./resolve";
import { apply } from "./resolve-2";
import type { DetailLevel } from "./schema";
import { isPartModel3, type AnyPartModel, type PartModel3 } from "./schema-3";

/**
 * Meshes for modeled parts. The kernel never loads the geometry engine; the
 * host (browser, worker, MCP server) registers a provider once:
 *
 *   setPartMeshProvider(new MeshCache(await loadManifoldEngine()))
 *
 * Drawing a modeled part without one throws PartGeometryUnavailableError, so
 * a missing engine shows up as an error, never as a part silently drawn as a
 * box.
 *
 * A part that moves (part model schema 3) is built body by body: each body's
 * solid is made once as drawn, under a key its joint values don't enter, and
 * then only moved to where its joints put it. Changing a joint's value costs
 * a matrix per body, not a new solid.
 */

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
  const parts: TriangleMesh[] = [];
  const drawnKey = bodiesKey(def, model, values, detail);
  for (const body of posedBodies(def, model, values, detail)) {
    if (body.program.steps.length === 0) continue;
    parts.push(movedMesh(provider.get(`${drawnKey}|body:${body.id}`, () => body.program), body.transform));
  }
  return remember(posedMeshes, key, joinedMesh(parts));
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
  const drawnKey = bodiesKey(def, model, values, detail);
  for (const body of posedBodies(def, model, values, detail)) {
    if (body.program.steps.length === 0) continue;
    // A rigid move keeps a convex piece convex, so the body's pieces as drawn are its pieces anywhere.
    const drawn = provider.pieces(`${drawnKey}|body:${body.id}`, () => body.program);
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

/**
 * Where each body of a part that moves is at these values: its id, its place
 * (one rigid move) and the boxes of its solid features as drawn. Resolving
 * only: no solid is built and the geometry engine isn't needed, so stepping a
 * part through a thousand positions costs a thousand small matrix products.
 * The fixed piece (`ground`) comes first. A part with no bodies and joints
 * has none. Throws `PartModelError` when the model has an issue at these
 * values (a joint past its limit, a closure that can't close).
 */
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

const IDENTITY_MOVE: Mat4Tuple = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function isIdentity(m: Mat4Tuple): boolean {
  return m.every((v, i) => v === IDENTITY_MOVE[i]);
}

/** Positions moved by a rigid transform: worked in doubles, stored as the mesh stores them. */
function movedPositions(positions: Float32Array, m: Mat4Tuple): Float32Array {
  if (isIdentity(m)) return positions;
  const out = new Float32Array(positions.length);
  for (let i = 0; i + 2 < positions.length; i += 3) out.set(apply(m, [positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0]), i);
  return out;
}

function boundsOfPositions(positions: Float32Array): TriangleMesh["bounds"] {
  if (positions.length < 3) return { min: [0, 0, 0], max: [0, 0, 0] };
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i + 2 < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = positions[i + k] ?? 0;
      if (v < (min[k] ?? 0)) min[k] = v;
      if (v > (max[k] ?? 0)) max[k] = v;
    }
  }
  return { min: [min[0] ?? 0, min[1] ?? 0, min[2] ?? 0], max: [max[0] ?? 0, max[1] ?? 0, max[2] ?? 0] };
}

function movedMesh(mesh: TriangleMesh, m: Mat4Tuple): TriangleMesh {
  if (isIdentity(m)) return mesh;
  const positions = movedPositions(mesh.positions, m);
  return { positions, indices: mesh.indices, triangleCount: mesh.triangleCount, bounds: boundsOfPositions(positions) };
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
  return { positions, indices, triangleCount: indices.length / 3, bounds: boundsOfPositions(positions) };
}
