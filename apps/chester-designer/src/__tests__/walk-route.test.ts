// @mutinybim-bare-kernel: synthetic plan and floor support only.
import { houseWalkMap } from "../walk-house";
import { floorHeight } from "../walk-floors";
import { distance, walkMap } from "../walk-map";
import { glide, walkRoute } from "../walk-route";

const outline = [{ x: -3, y: -2 }, { x: 3, y: -2 }, { x: 3, y: 2 }, { x: -3, y: 2 }];
const floor = floorHeight([{ outline, top: 0 }, { outline: outline.map(p => ({ ...p, x: p.x / 2 })), top: 0.019 }]);
const wall = { id: "wall", from: { x: -3, y: 0 }, to: { x: 3, y: 0 }, height: 2.4, thickness: 0.14 };
const door = { wallId: wall.id, kind: "door", at: { x: 1.05, y: 0 }, width: 0.71, height: 2, sill: 0 };
const start = { x: -1, y: -1 }, goal = { x: -2, y: 1 };

it("follows the top finish and rejects absent floor support", () => {
  expect(floor(start)).toBe(0.019);
  expect(floor(goal)).toBe(0);
  expect(floor({ x: 3.5, y: 0 })).toBeUndefined();
});
it("glides around a wall through a narrow door without cutting corners", () => {
  const map = walkMap([wall], [door], floor);
  expect(map.open(start, goal)).toBe(false);
  const path = walkRoute(map, start, goal)!;
  expect(path.length).toBeGreaterThan(1);
  let point = start;
  for (let i = 0; path.length && i < 250; i++) {
    const next = glide(point, path, 0.045);
    expect(map.open(point, next)).toBe(true);
    expect(distance(point, next)).toBeLessThanOrEqual(0.04501);
    point = next;
  }
  expect(point).toEqual(goal);
});
it("refuses a disconnected room and an off-floor tap", () => {
  const map = walkMap([wall], [], floor);
  expect(walkRoute(map, start, goal)).toBeNull();
  expect(walkRoute(map, start, { x: 500, y: -1 })).toBeNull();
  expect(walkRoute(map, start, { x: -2, y: -1 })).toEqual([{ x: -2, y: -1 }]);
});


it("reads model dimensions in mm and checks the actual opening kind before cutting the wall", () => {
  const world = (type: string) => houseWalkMap({
    slabs: () => [{ outline: outline.map(p => ({ x: p.x * 1000, y: p.y * 1000 })), placement: { offsetMm: 12 } }],
    walls: () => [wall],
    openings: () => [{ ...door, kind: "door", id: "passage" }],
    el: () => ({ openingType: type, height: 2032 }),
  });
  expect(world("door").ground(start)).toBeCloseTo(0.012);
  expect(walkRoute(world("door"), start, goal)).not.toBeNull();
  expect(walkRoute(world("window"), start, goal)).toBeNull();
  expect(walkRoute(world("louver"), start, goal)).toBeNull();
});
