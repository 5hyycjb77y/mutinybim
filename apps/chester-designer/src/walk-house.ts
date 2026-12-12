import type { House } from "./house";
import { floorHeight, type WalkFloor } from "./walk-floors";
import { walkMap, type XY } from "./walk-map";

/** Read fresh wall/door positions after every rebake or scheme change. The supplied house
 * has one storey. Do not collapse overlapping storeys onto a single walkable plane. */
export function houseWalkMap(house: Pick<House, "walls" | "openings" | "slabs" | "el">) {
  const floors: WalkFloor[] = [];
  const metres = (p: XY) => ({ x: p.x / 1000, y: p.y / 1000 });
  const levels = new Set<string>();
  for (const slab of house.slabs()) {
    if (!Array.isArray(slab.outline)) continue;
    const { levelId, offsetMm = 0, vertical = "top" } = slab.placement ?? {};
    if (levelId) levels.add(levelId);
    const elevation = levelId ? house.el(levelId)?.elevationMm ?? 0 : 0;
    const top = elevation + offsetMm + (vertical === "bottom" ? slab.thickness : vertical === "center" ? slab.thickness / 2 : 0);
    const holes = (slab.placement?.holes ?? []).map((ring: XY[]) => ring.map(metres));
    floors.push({ outline: slab.outline.map(metres), holes, top: top / 1000 });
  }
  const doors = house.openings().flatMap(o => {
    const opening = house.el(o.id);
    if (opening?.openingType !== "door") return [];
    return [{ ...o, sill: (opening.values?.["opening.sill_mm"] ?? 0) / 1000, height: opening.height / 1000 }];
  });
  return walkMap(house.walls(), doors, floorHeight(levels.size > 1 ? [] : floors));
}
