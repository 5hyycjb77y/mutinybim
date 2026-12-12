import { DOOR_PLAN_GRAPHICS, resolveDoorOperation } from "@permitzip/bim-pack-architecture";
import type { House, Point, Result, Wall } from "./house";
import { IN, place, WORDS } from "./kitchen";
import { readKitchen } from "./kitchen-model";
import { bookcaseAnchor } from "./bookcase-stage";
import { openingStudy } from "./bookcases-card";
import { sized } from "./furnish-catalogue";
import { offset, rectangle, wallShape, type Surface } from "./furnish-geometry";
import { inventory, placeDesign, type Item } from "./furnish-model";
import { halos, limits, summarize, sweptArc, travelZones, type Context, type Verdict, type Zone } from "./furnish-halos";

// Split only the opening interval on its own host. A nearby slit must remain solid.
export function wallFaces(wall: Wall, doors: { wallId: string; at: Point; width: number }[]): Surface[] {
  const line = wallShape(wall), spans = doors.filter(d => d.wallId === wall.id).map(d => {
    const local = offset({ x: 0, y: 0 }, d.at.x - wall.from.x, d.at.y - wall.from.y, -line.turn);
    return [Math.max(0, local.x - d.width / 2), Math.min(line.depth, local.x + d.width / 2)];
  }).sort((a, b) => a[0] - b[0]);
  const segments: Surface[] = [];
  let start = 0;
  for (const [lo, hi] of [...spans, [line.depth, line.depth]]) {
    if (lo > hi) continue;
    if (lo > start) segments.push({
      from: offset(wall.from, start, 0, line.turn),
      to: offset(wall.from, lo, 0, line.turn), thickness: wall.thickness,
    });
    start = Math.max(start, hi);
  }
  return segments;
}

/** Build once per model revision or loaded study. Pointer previews reuse these plan polygons. */
export function prepare(house: House, items = inventory(house)) {
  const elements = house.raw.elements, missing: string[] = [];
  const doors = house.openings().filter(o => o.kind === "door");
  const walls = house.walls().flatMap(w => wallFaces(w, doors));
  const fixed = walls.map(w => ({ name: "wall", ring: rectangle(wallShape(w)) }));
  if (!walls.length) missing.push("obstacles");
  const swings: Zone[] = [];
  for (const door of doors) {
    const e = house.el(door.id), host = house.el(door.wallId);
    // The bookcase opening is cased. Pocket and overhead doors have no hinged plan swing.
    if (e.mark === "LIV") continue;
    if (!host) { missing.push("swings"); continue; }
    const op = resolveDoorOperation(e, elements);
    if (/SLIDING|ROLLING|LIFTING/.test(op)) continue;
    const graphics = DOOR_PLAN_GRAPHICS.planGraphics(e, {
      elements, scale: 50, levelId: host.placement?.levelId ?? host.levelId,
      detail: "fine", drawing: "view", lookingUp: false, connectedTo: () => null,
    });
    const arcs = graphics?.filter(g => g.form === "arc");
    if (!arcs?.length) { missing.push("swings"); continue; }
    const assumed = !e.values?.["architecture.door_operation"] && !e.values?.["architecture.door_handing"];
    for (const arc of arcs) swings.push({
      name: assumed ? "assumed door swing" : "door swing", uncertain: assumed,
      ring: sweptArc({ x: arc.center.x / 1000, y: arc.center.y / 1000 }, arc.radiusMm / 1000, arc.startDeg, arc.sweepDeg),
    });
  }

  const k = readKitchen(house.raw), kitchen: Zone[] = [];
  // readKitchen can synthesize an example run. It is not evidence.
  if (k.twin || k.built) for (const run of k.runs) {
    const turn = Math.atan2(run.front.y, run.front.x) * 180 / Math.PI;
    for (const cabinet of place(run)) {
      const ref = k.partIds[run.id]?.[cabinet.index];
      if (!ref || !house.el(ref)) { missing.push("kitchen"); continue; }
      kitchen.push({
        name: WORDS[cabinet.item.kind] + " work zone",
        ring: rectangle({ at: offset(cabinet.frontMid, limits.work / 2, 0, turn), turn, width: cabinet.item.w * IN, depth: limits.work }),
      });
    }
  }

  const { input, report, receptacle } = openingStudy();
  const travel = travelZones(bookcaseAnchor(elements), input, report, receptacle);
  // A multi-body exterior part (gutters, downspouts) has one bounding box around the whole house. Its box is not a
  // solid: skip any piece whose plan box is bigger than the room its centre falls in.
  const roomArea = new Map(house.rooms().map(r => [r.name, r.area]));
  const envelope = (p: Item) => p.width * p.depth > (roomArea.get(p.room) ?? Infinity);
  const obstacles = items.filter(p => p.bottom <= 2 && p.height + p.bottom > .04 && p.access !== "rug" && !envelope(p))
    .map(p => ({ id: p.id, name: p.name, ring: rectangle(p) }));
  const context = (except?: string): Context => ({
    obstacles: [...fixed, ...obstacles.filter(o => o.id !== except)], swings, kitchen, travel, missing,
  });
  return { walls, items, context, rugs: items.filter(p => p.access === "rug") };
}

export type Request = { action: "place"; house: House; key: string; at: Point; turn: number; result?: Result }
  | { action: "checks"; house: House; result?: Verdict };
export function schemeRequest(request: Request) {
  const house = request.house;
  if (request.action === "place") {
    // Only a staged copy receives this request. Keep clashes visible for the scheme badges.
    const d = sized(request.key);
    request.result = d ? placeDesign(house, d, request.at, request.turn, true) : { ok: false, error: "Unknown furniture choice." };
  } else if (request.action === "checks") {
    const { items, context } = prepare(house);
    request.result = summarize(items.filter(i => i.loose).flatMap((p: Item) => halos(p, p.access, context(p.id))));
  }
}
