import * as THREE from "three";
import { elementsOfKind, materialOf, type ModelState } from "@permitzip/bim-kernel";
import { buildPbrMaterial, type ModelViewer3D } from "@permitzip/bim-viewer-3d";
import { PIECES, FLOORS, WALLS, roomSlab, roomWallFaces } from "./finishes";
import type { House, Result } from "./house";

const QUARTZ = "architecture.quartz_counter";

/** Native solids already have generated wood, grout and paint maps. Thin
 * slabs are drawn in one layer, so carry the finish to that layer as well. */
export function floorFinish(thicknessMm: number, material: string) {
  return { "material.top_id": material, ...(thicknessMm <= 10 ? { "material.id": material } : {}) };
}

/** The kernel accepts material_id as an instance parameter. Generic parts
 * need an opt-in type before that parameter exists. Keep siblings unchanged
 * and refuse to lose instance-specific position data on a type switch. */
export function setPieceFinish(house: House, id: string, finish: string): Result {
  const part = house.raw.elements[id];
  const type = part?.kind === "part" ? house.raw.elements[part.typeId] : undefined;
  if (part?.kind !== "part" || type?.kind !== "part_type" || !PIECES().some(s => s.id === finish)) {
    return { ok: false, error: "Choose a piece and a finish from this palette." };
  }
  const def = type.definition;
  const commands: object[] = [];
  if (!def.instanceParams.some(p => p.name === "material_id")) {
    if (part.positionId || part.clearances || def.typeParams.some(p => p.name === "material_id")) {
      return { ok: false, error: "This piece has a custom position, clearance or shared finish. Keep its original type." };
    }
    const partType = { ...def, instanceParams: [...def.instanceParams,
      { name: "material_id", label: "Finish", kind: "text" }] };
    const signature = JSON.stringify(partType);
    const existing = elementsOfKind(house.raw.elements, "part_type").find(t => JSON.stringify(t.definition) === signature);
    let n = 1;
    while (house.raw.elements["type-finish-" + n]) n++;
    commands.push({ type: "set_part_type", partIds: [id], ...(existing
      ? { typeId: existing.id } : { typeId: "type-finish-" + n, partType }) });
  }
  commands.push({ type: "set_parameters", id, scope: "instance", values: { material_id: finish } });
  return house.apply(commands, "piece finish", [id], { allowNew: true });
}

export function pieceFinish(model: ModelState, id: string): string | undefined {
  const el = model.elements[id];
  if (el?.kind !== "part") return;
  const explicit = el.values?.material_id ?? el.values?.["material.id"];
  if (typeof explicit === "string") return explicit;
  const type = model.elements[el.typeId];
  const body = type?.kind === "part_type" ? type.definition.model : undefined;
  if (!body || !("features" in body)) return;
  const surfaces = body.features.filter(f => "material" in f && f.material);
  return surfaces.length && surfaces.every(f => "material" in f && f.material === QUARTZ) ? QUARTZ : undefined;
}

/** Keep only trusted swatch names. Never copy imported material labels,
 * part marks, room names or free text into the picture. */
export function finishNames(house: House, roomId: string, selected: string | null) {
  const found = new Set<string>();
  const slab = roomSlab(house, roomId);
  const values = slab && house.el(slab.id)?.values;
  const floor = FLOORS().find(s => s.id === (values?.["material.top_id"] ?? values?.["material.id"]));
  if (floor) found.add(floor.name);
  const walls = WALLS();
  for (const { id, key } of roomWallFaces(house, roomId)) {
    const finish = walls.find(s => s.id === house.el(id)?.values?.[key]);
    if (finish) found.add(finish.name);
  }
  const piece = selected && pieceFinish(house.raw, selected);
  const extra = PIECES().find(s => s.id === piece);
  return extra ? [extra.name, ...found] : [...found];
}

export function surfacePattern(id: string) {
  // The stock quartz is a flat colour. Use the catalogue's mineral grain
  // generator while retaining the chosen colour, gloss and metal response.
  return id === QUARTZ ? "stone" : materialOf(id)?.pattern;
}

export function mountFinishMaps(viewer: ModelViewer3D, house: House) {
  const cache = new Map<string, THREE.MeshStandardMaterial>();
  const allowed = new Set(PIECES().map(s => s.id));
  function material(id: string) {
    if (!allowed.has(id)) return undefined;
    const saved = cache.get(id);
    if (saved) return saved;
    const def = materialOf(id);
    if (!def) return undefined;
    const result = buildPbrMaterial({
      group: "furnishing", materialId: id, physical: true,
      color: new THREE.Color(def.color).getHex(), roughness: def.roughness ?? 0.6, metalness: def.metalness ?? 0,
      matDef: { ...def, pattern: surfacePattern(id) },
    });
    cache.set(id, result);
    return result;
  }
  function dress(obj: THREE.Object3D) {
    if (!(obj instanceof THREE.Mesh) || obj instanceof THREE.InstancedMesh || !obj.userData.elementId) return;
    const id = pieceFinish(house.raw, obj.userData.elementId);
    const finish = id && material(id);
    if (finish) obj.material = finish;
  }
  // A model swap or undo remounts native bodies. Furniture arrives later,
  // on a fresh holder for each instance. Never mutate shared GLB materials.
  const { nativeRoot, visualAssetRoot } = viewer as unknown as { nativeRoot: THREE.Group; visualAssetRoot: THREE.Group };
  const attach = (event: { child: THREE.Object3D }) => event.child.traverse(dress);
  const watch = (holder: THREE.Object3D) => {
    holder.traverse(dress);
    holder.addEventListener("childadded", attach);
  };
  const track = (event: { child: THREE.Object3D }) => watch(event.child);
  const untrack = (event: { child: THREE.Object3D }) => event.child.removeEventListener("childadded", attach);
  nativeRoot.traverse(dress);
  nativeRoot.addEventListener("childadded", attach);
  visualAssetRoot.children.forEach(watch);
  visualAssetRoot.addEventListener("childadded", track);
  visualAssetRoot.addEventListener("childremoved", untrack);
  return () => {
    nativeRoot.removeEventListener("childadded", attach);
    visualAssetRoot.removeEventListener("childadded", track);
    visualAssetRoot.removeEventListener("childremoved", untrack);
    for (const child of visualAssetRoot.children) untrack({ child });
    for (const mat of cache.values()) mat.dispose();
    cache.clear();
  };
}
