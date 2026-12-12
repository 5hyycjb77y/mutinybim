import { localBounds, mountedGeometry, resolveGeometry } from "@permitzip/bim-kernel";
import { parts, units } from "@permitzip/bim-script";
import { inside, type House, type Point, type Result } from "./house";
import { bookcaseAnchor } from "./bookcase-stage";
import { sized, solids, type Design } from "./furnish-catalogue";
import { offset, overlaps, rectangle, type Pose } from "./furnish-geometry";
import type { Access } from "./furnish-halos";

const tag = "designer-furniture:";
export function definition(d: Design) {
  const b = parts.part(d.label, {
    type: "Modelled · " + [d.width, d.depth, d.height].join("×") + " mm", category: "generic",
    description: tag + JSON.stringify([d.key, d.width, d.depth, d.height]),
  });
  for (const p of solids(d)) {
    const at = { x: units.mm(p.x), y: units.mm(p.y), material: p.material };
    const height = units.mm(p.height);
    if (p.shape === "cylinder")
      b.cylinder({ diameter: units.mm(p.width), height, axis: "z" }, { ...at, z: units.mm(p.base + p.height / 2) });
    else b.box({ length: units.mm(p.depth), width: units.mm(p.width), height }, { ...at, base: units.mm(p.base) });
  }
  return b.build();
}
function stored(description: unknown) {
  if (typeof description !== "string" || !description.startsWith(tag)) return;
  try {
    const [key, width, depth, height] = JSON.parse(description.slice(tag.length));
    return sized(key, { width, depth, height });
  } catch { return; }
}

export interface Item extends Pose {
  id: string; name: string; access: Access; loose: boolean;
  bottom: number; height: number; room: string;
}

export function accessFor(name: string): Access {
  if (/\brug\b|runner/i.test(name)) return "rug";
  if (/\btv\b/i.test(name)) return "wall";
  return /chair|stool/i.test(name) ? "chair" : "walk";
}

export function inventory(house: House): Item[] {
  const rooms = house.rooms();
  const rows: Item[] = [];
  for (const p of house.furniture()) {
    const part = house.el(p.id), def = house.el(part.typeId)?.definition;
    if (!def || p.footprint.length !== 4) continue;
    const design = stored(def.description);
    const name = design?.label ?? String(def.familyName ?? "Furniture").replace(/\s+\d+\s*×\s*\d+$/, "");
    const shape = localBounds(mountedGeometry(resolveGeometry(def, part.values), part.mount));
    const size = (i: number) => (shape.max[i] - shape.min[i]) / 1000;
    const mid = (i: number) => (shape.max[i] + shape.min[i]) / 2000;
    const at = offset(p.at, mid(0), mid(1), p.turn);
    const loose = !!design || /\b(sofa|loveseat|sectional|armchair|chair|ottoman|table|trestle|bed|dresser|desk|lamp|rug|stool|bench|sideboard|bookcase|tree)\b/i.test(name);
    rows.push({
      id: p.id, name, at, turn: p.turn, depth: size(0), width: size(1), height: size(2),
      bottom: ((part.offsetMm ?? 0) + shape.min[2]) / 1000, loose, access: accessFor(name),
      room: rooms.find(r => inside(at, r.outline))?.name ?? "Outside rooms",
    });
  }
  return rows;
}

export function tvPose(house: House, d: Design): Pose | undefined {
  const anchor = bookcaseAnchor(house.raw.elements);
  const openings = house.openings().filter(o => house.el(o.id).mark === "LIV");
  if (d.form !== "tv" || !anchor || openings.length !== 1) return;
  // Fixed wall study beside the opening. Check furniture against the separate moving leaf study.
  return {
    at: { x: (anchor.x + d.depth / 2 + 38) / 1000,
      y: anchor.y / 1000 - openings[0].width / 2 - d.width / 2000 - .09 },
    width: d.width / 1000, depth: d.depth / 1000, turn: 0,
  };
}

function floorAt(house: House, d: Design, at: Point, turn: number): { levelId: string; offsetMm: number } | { error: string } {
  const room = house.roomAt(at);
  if (!room) return { error: "Choose a point inside a room." };
  const floors = house.slabs().filter(s => Array.isArray(s.outline) && inside({ x: at.x * 1000, y: at.y * 1000 }, s.outline));
  const levelId = house.el(room.id)?.levelId ?? house.el(room.id)?.placement?.levelId ?? floors[0]?.placement?.levelId;
  if (!levelId) return { error: "This room has no floor level." };
  const top = Math.max(0, ...floors.filter(s => s.placement?.levelId === levelId).map(s => s.placement.offsetMm ?? 0));
  const footprint = rectangle({ at, turn, width: d.width / 1000, depth: d.depth / 1000 });
  const offsetMm = d.form === "rug" || d.form === "tv" ? top :
    Math.max(top, ...inventory(house).filter(p => p.access === "rug" && overlaps(footprint, rectangle(p))).map(p => (p.bottom + p.height) * 1000));
  return { levelId, offsetMm };
}

export function reposition(house: House, source: Item, pose: Pose, force = false): Result {
  const part = house.el(source.id);
  if (!part) return { ok: false, error: "That piece is no longer in the room." };
  const origin = part.position;
  const centre = offset({ x: 0, y: 0 }, source.at.x - origin.x / 1000, source.at.y - origin.y / 1000, pose.turn - source.turn);
  const at = { x: pose.at.x - centre.x, y: pose.at.y - centre.y };
  const commands = house.moveCommands(source.id, { ...at, turn: pose.turn });
  const d = stored(house.el(part.typeId)?.definition?.description);
  // Existing assets keep their authored elevation. Library pieces follow the destination finish.
  if (d) {
    const support = floorAt(house, d, at, pose.turn);
    if ("error" in support) return { ok: false, error: support.error };
    if (support.levelId !== part.levelId) return { ok: false, error: "Choose a room on this level." };
    const dzMm = support.offsetMm - (part.offsetMm ?? 0);
    if (Math.abs(dzMm) > .001) commands.push({ type: "move_elements", ids: [source.id], delta: { x: 0, y: 0 }, dzMm });
  }
  const result = house.apply(commands, "move " + source.name, [source.id], { force });
  return result.ok ? { ...result, id: source.id } : result;
}

export function placeDesign(house: House, d: Design, at: Point, turn: number, force = false): Result {
  if (![at.x, at.y, turn].every(Number.isFinite)) return { ok: false, error: "Pick a point on the floor." };
  const support = floorAt(house, d, at, turn);
  if ("error" in support) return { ok: false, error: support.error };
  const { levelId, offsetMm } = support;
  // A deleted instance can leave a type behind. Never attach a new size to that stale type.
  let n = 1;
  while (house.el("part-furnish-" + n) || house.el("type-furnish-" + n)) n++;
  const partId = "part-furnish-" + n;
  const r = house.apply([{
    type: "place_part", partId, typeId: "type-furnish-" + n, partType: definition(d),
    levelId, position: { x: at.x * 1000, y: at.y * 1000 }, rotationDeg: turn, offsetMm,
  }], "add " + d.label, [partId], { force });
  return r.ok ? { ...r, id: partId } : r;
}

export interface Row { name: string; room: string; size: string; quantity: number }
export function schedule(items: Item[]) {
  const rows = new Map<string, Row>();
  let total = 0;
  for (const p of items) {
    if (!p.loose) continue;
    const size = [p.width, p.depth, p.height].map(n => Math.round(n * 1000)).join(" × ");
    const key = JSON.stringify([p.room, p.name, size]);
    const row = rows.get(key) ?? { room: p.room, name: p.name, size, quantity: 0 };
    row.quantity++;
    rows.set(key, row);
    total++;
  }
  return { total, rows: [...rows.values()].sort((a, b) => a.room.localeCompare(b.room) || a.name.localeCompare(b.name)) };
}
