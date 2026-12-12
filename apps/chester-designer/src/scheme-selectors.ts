// SPDX-License-Identifier: Apache-2.0
import type { House, Opening, Point, Room, Wall } from "./house";

/** Resolve the programme against a single baseline, before any edit can merge rooms.
 * IDs belong to the resolved plan in memory, never to a saved recipe. Units are metres. */
export type FloorPlan = Pick<House, "rooms" | "walls" | "openings">;
export type RoomUse = "Family" | "Kitchen" | "Living" | "Hall" | "Laundry";
export class SelectorError extends Error {}

function exactly<T>(matches: T[], description: string): T {
  if (!matches.length) throw new SelectorError(`No match for ${description}. Check the room names and openings.`);
  if (matches.length > 1) throw new SelectorError(`More than one match for ${description}. Choose a more specific target.`);
  return matches[0];
}

export function resolveRoom(plan: FloorPlan, use: RoomUse): Room {
  return exactly(plan.rooms().filter(room => room.name.split(/\s*[/+&]\s*/).some(part =>
    part.trim().toLowerCase().replace(/\s+room$/, "") === use.toLowerCase())), `the ${use} room`);
}

function contains(p: Point, room: Room) {
  const ring = room.outline;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if (a.y > p.y !== b.y > p.y && p.x < a.x + (b.x - a.x) * (p.y - a.y) / (b.y - a.y)) inside = !inside;
  }
  return inside;
}

/** Test at the doorway itself. A long wall may adjoin different rooms at its midpoint.
 * Reject detached openings, short slits and coincident room references. */
function separates(w: Wall, door: Opening, a: Room, b: Room): boolean {
  const dx = w.to.x - w.from.x, dy = w.to.y - w.from.y, span = Math.hypot(dx, dy);
  if (!(span > 0 && w.thickness > 0 && door.width > 0) || a.id === b.id) return false;
  const x = door.at.x - w.from.x, y = door.at.y - w.from.y;
  const along = (x * dx + y * dy) / span, offset = (y * dx - x * dy) / span;
  if (Math.abs(offset) > w.thickness / 2 + 0.001 || Math.min(along, span - along) + 0.001 < door.width / 2) return false;
  const side = (sign: number) => {
    const scale = sign * (w.thickness / 2 + 0.03) / span;
    return { x: w.from.x + dx * along / span - dy * scale, y: w.from.y + dy * along / span + dx * scale };
  };
  const left = side(1), right = side(-1);
  return (contains(left, a) && contains(right, b) || contains(right, a) && contains(left, b))
    && contains(left, a) !== contains(left, b) && contains(right, a) !== contains(right, b);
}

export function resolvePassage(plan: FloorPlan, from: RoomUse, to: RoomUse) {
  const a = resolveRoom(plan, from), b = resolveRoom(plan, to);
  if (a.id === b.id) throw new SelectorError(`${from} and ${to} already share a room. There is no partition to remove.`);
  const walls = new Map(plan.walls().map(w => [w.id, w]));
  const matches = plan.openings().flatMap(door => {
    const wall = walls.get(door.wallId);
    return door.kind === "door" && wall && separates(wall, door, a, b) ? [{ wall, door }] : [];
  });
  return exactly(matches, `the ${from} to ${to} opening and its wall`);
}

export function resolveHouse(plan: FloorPlan) {
  return {
    living: resolveRoom(plan, "Living"),
    family: resolveRoom(plan, "Family"),
    kitchen: resolveRoom(plan, "Kitchen"),
    laundry: resolveRoom(plan, "Laundry"),
    divider: resolvePassage(plan, "Family", "Living"),
    bookcase: resolvePassage(plan, "Living", "Hall"),
  };
}
