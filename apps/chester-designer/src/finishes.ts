// Finish swatches on #882's real PBR materials (the architecture add-on's catalogue), in a designer's words. A wall
// finish goes on the face of each wall that looks into the room; a floor goes on the top of the floor under it; a
// piece's finish goes on that piece. Each is one kernel command, checked like any other change.
import { allMaterials } from "@permitzip/bim-kernel";
import { inside, type House, type Point } from "./house";

export interface Swatch { id: string; name: string; color: string }
const pick = (ids: [string, string][]): Swatch[] => {
  const all = new Map((allMaterials() as any[]).map(m => [m.id, m]));
  return ids.filter(([id]) => all.has(id)).map(([id, name]) => ({ id, name, color: all.get(id).color }));
};
export const WALLS = () => pick([["architecture.gypsum_partition", "Soft white paint"], ["architecture.plaster_warm", "Warm lime plaster"], ["architecture.stucco_white", "Smooth white"], ["architecture.cedar_siding", "Cedar slats"], ["architecture.walnut_wood", "Walnut panelling"], ["architecture.brick_red", "Old brick"], ["architecture.marble_carrara", "Carrara marble"], ["architecture.ceramic_tile", "Ceramic tile"]]);
export const FLOORS = () => pick([["architecture.wood_oak", "Oak boards"], ["architecture.walnut_wood", "Walnut boards"], ["architecture.terrazzo", "Terrazzo"], ["architecture.ceramic_tile", "Ceramic tile"], ["architecture.marble_carrara", "Carrara marble"], ["architecture.concrete_slab", "Polished concrete"], ["architecture.limestone", "Limestone"]]);
export const PIECES = () => pick([["architecture.fabric_boucle", "Ivory bouclé"], ["architecture.leather_cognac", "Cognac leather"], ["architecture.walnut_wood", "Walnut"], ["architecture.wood_oak", "Oak"], ["architecture.quartz_counter", "White quartz"], ["architecture.marble_carrara", "Marble"], ["architecture.brass_brushed", "Brushed brass"], ["architecture.powder_coat_white", "Satin white"], ["architecture.charcoal_metal", "Charcoal"]]);


/** The walls around a room, each with the key of the face that looks into it (the viewer's own side rule). */
export function roomWallFaces(house: House, roomId: string): { id: string; key: string }[] {
  const room = house.rooms().find(r => r.id === roomId); if (!room) return [];
  const rooms = house.rooms(), out: { id: string; key: string }[] = [];
  for (const w of Object.values(house.raw.elements) as any[]) {
    if (w.kind !== "wall") continue;
    const dx = w.end.x - w.start.x, dy = w.end.y - w.start.y, len = Math.hypot(dx, dy); if (len < 1) continue;
    const nx = -dy / len, ny = dx / len, probe = Math.max(w.thickness * 0.75, 300);
    // Sample along the wall so an L-shaped room still finds the walls it only partly touches.
    let left = false, right = false, leftAny = false, rightAny = false;
    for (const t of [0.2, 0.5, 0.8]) {
      const mx = w.start.x + dx * t, my = w.start.y + dy * t;
      const L = { x: (mx + nx * probe) / 1000, y: (my + ny * probe) / 1000 }, R = { x: (mx - nx * probe) / 1000, y: (my - ny * probe) / 1000 };
      left ||= inside(L, room.outline); right ||= inside(R, room.outline);
      leftAny ||= rooms.some(r => inside(L, r.outline)); rightAny ||= rooms.some(r => inside(R, r.outline));
    }
    if (!left && !right) continue;
    // A wall with rooms both sides: the viewer calls its left face interior and its right exterior. A wall with the
    // outdoors on one side: its room side is interior.
    const partition = leftAny && rightAny;
    out.push({ id: w.id, key: partition && right && !left ? "material.exterior_id" : "material.interior_id" });
  }
  return out;
}

/** The floor under a room: the smallest slab whose outline holds the room's middle (a room's own floor finish, when
 * the model has one, before the structural slab under the whole house). `shared` when it covers much more than the room. */
export function roomSlab(house: House, roomId: string): { id: string; shared: boolean } | undefined {
  const room = house.rooms().find(r => r.id === roomId); if (!room) return;
  const ringOf = (s: any) => (s.outline ?? s.boundary ?? s.bounds?.outline ?? []).map((p: any) => ({ x: p.x / 1000, y: p.y / 1000 }));
  const area = (r: Point[]) => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p.x * q.y - q.x * p.y; }, 0) / 2);
  const under = house.slabs().map(s => ({ s, ring: ringOf(s) })).filter(x => x.ring.length > 2 && inside(room.centre, x.ring)).sort((a, b) => area(a.ring) - area(b.ring))[0];
  return under ? { id: under.s.id, shared: area(under.ring) > room.area * 1.6 } : undefined;
}
