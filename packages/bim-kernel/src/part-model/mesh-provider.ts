import type { ConvexPieces, SolidProgram, TriangleMesh } from "@permitzip/bim-geometry";
import { canonicalJson } from "../canonical";
import type { ParamValue } from "../types";
import { importedBodyGeometryKey } from "./bodies";
import type { DetailLevel } from "./schema";
import type { ImportedBodyRef } from "./schema-2";
import { isSolidProgramModel, type AnyPartModel } from "./schema-3";

export interface PartMeshProvider {
  get(key: string, program: () => SolidProgram): TriangleMesh;
  /** The same solid as convex pieces (clash); `MeshCache` keeps them under the same key. */
  pieces(key: string, program: () => SolidProgram): ConvexPieces;
}

export let partMeshProvider: PartMeshProvider | null = null;
export let partMeshProviderGeneration = 0;

export function registerPartMeshProvider(next: PartMeshProvider | null): void {
  partMeshProvider = next;
  partMeshProviderGeneration++;
}

const modelKeys = new WeakMap<AnyPartModel, { shape?: string; readonly imports: readonly ImportedBodyRef[]; readonly detailBlind: boolean }>();

function modelKey(model: AnyPartModel) {
  let key = modelKeys.get(model);
  if (!key) {
    const imports = isSolidProgramModel(model) ? model.features.flatMap((f) => f.kind === "imported" ? [f.body] : []) : [];
    const detailBlind = !model.features.some((f) => f.kind === "imported" || ("visibility" in f && f.visibility !== undefined));
    key = { imports, detailBlind };
    modelKeys.set(model, key);
  }
  return key;
}

/** Whether the model's geometry is identical at every detail level. */
export function isDetailBlind(model: AnyPartModel): boolean {
  return modelKey(model).detailBlind;
}

/** The model's shape, without its types table (sizes don't change the recipe). */
export function modelMeshKey(model: AnyPartModel, detail: DetailLevel): string {
  const key = modelKey(model);
  if (key.shape === undefined) {
    const { types: _sizes, ...shape } = model;
    key.shape = canonicalJson(shape);
  }
  if (key.imports.length === 0) return key.shape;
  return `${key.shape}|imports:${key.imports.map((ref) => importedBodyGeometryKey(ref, detail)).join(",")}`;
}

/** Mesh key for the given resolved inputs. Individual drawn bodies append their body id. */
export function bodiesMeshKey(model: AnyPartModel, detail: DetailLevel, resolved: Readonly<Record<string, ParamValue | null>>): string {
  const d = isDetailBlind(model) ? "any" : detail;
  return `${d}|${modelMeshKey(model, detail)}|${canonicalJson(resolved)}`;
}
