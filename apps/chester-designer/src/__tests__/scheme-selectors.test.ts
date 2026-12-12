// @mutinybim-bare-kernel: pure plan geometry
import { resolveHouse, resolveRoom, resolvePassage, type FloorPlan } from "../scheme-selectors";
import type { Room, Wall, Opening } from "../house";

const room = (id: string, name: string, x: number): Room => ({
  id, name, area: 11.6, centre: { x: x + 1.5, y: 2 },
  outline: [{ x: x + .05, y: 0 }, { x: x + 2.95, y: 0 }, { x: x + 2.95, y: 4 }, { x: x + .05, y: 4 }],
});

function home(prefix = ""): FloorPlan {
  const rooms = ["Entry / hall", "Living / dining", "Family / kitchen", "Laundry"]
    .map((name, i) => room(prefix + i, name, i * 3));
  const walls: Wall[] = [3, 6].map(x => ({
    id: prefix + "wall-" + x, from: { x, y: 0 }, to: { x, y: 4 }, thickness: .1, height: 2.5,
  }));
  const doors: Opening[] = walls.map(w => ({
    id: prefix + "door-" + w.id, wallId: w.id, kind: "door", at: { x: w.from.x, y: 2 },
    width: 56.5 * .0254, height: 80 * .0254,
  }));
  // A D-18a-shaped thin remnant beside the family room, not the divider.
  walls.push({ ...walls[1], id: "slit", from: { x: 6, y: 1.98 }, to: { x: 6, y: 2.02 } });
  doors.push({ ...doors[1], id: "orphan", wallId: "slit" });
  return { rooms: () => rooms, walls: () => walls, openings: () => doors };
}

test("room uses and door-bearing partitions survive a complete rebake", () => {
  for (const prefix of ["", "new-"]) {
    const p = home(prefix), targets = resolveHouse(p);
    expect(targets.kitchen).toBe(targets.family);
    expect(targets.divider.wall.id).toBe(prefix + "wall-6");
    expect(targets.bookcase.door.width).toBeCloseTo(1.4351);
    expect(targets.bookcase.wall.id).toBe(prefix + "wall-3");
    expect(() => resolvePassage(p, "Family", "Kitchen")).toThrow(/already share/);
  }
});

test("fail closed for missing, ambiguous, detached and window-only matches", () => {
  const p = home();
  expect(() => resolveHouse({ ...p, rooms: () => [] })).toThrow(/No match.*Living/);
  p.rooms().push(room("extra", "Living room", 20));
  expect(() => resolveRoom(p, "Living")).toThrow(/More than one/);
  p.rooms().pop();
  p.openings().push({ ...p.openings()[0], id: "second" });
  expect(() => resolveHouse(p)).toThrow(/More than one.*Living to Hall/);
  p.openings().pop();
  p.openings()[0].kind = "window";
  expect(() => resolveHouse(p)).toThrow(/No match.*Living to Hall/);
  p.openings()[0].kind = "door";
  p.openings()[0].at.x += .2;
  expect(() => resolveHouse(p)).toThrow(/No match.*Living to Hall/);
});
