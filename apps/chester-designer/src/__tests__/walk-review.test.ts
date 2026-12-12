// @mutinybim-bare-kernel: synthetic finished floor and in-memory viewpoint storage.
import { houseWalkMap } from "../walk-house";
import { walkRoute } from "../walk-route";
import { viewpoints } from "../walk-views";

const start = { x: -2, y: 0 }, centre = { x: 0, y: 0 }, end = { x: 2, y: 0 };
const box = (r: number) => [{ x: -r, y: -r }, { x: r, y: -r }, { x: r, y: r }, { x: -r, y: r }];
const outer = box(3000), hole = box(750).reverse();
const empty = { walls: () => [], openings: () => [], el: () => ({ elevationMm: 0 }) };
const floorWithVoid = () => houseWalkMap({
  ...empty,
  slabs: () => [{
    kind: "slab", thickness: 125, outline: outer,
    placement: { kind: "area", levelId: "storey", outline: outer, holes: [hole] },
  }],
});

it("does not invent a walk route for an empty house", () => {
  const map = houseWalkMap({ ...empty, slabs: () => [] });
  expect(walkRoute(map, start, centre)).toBeNull();
});

it("refuses a tap into an empty stairwell even though the outer slab covers it", () => {
  const map = floorWithVoid();
  expect(map.open(start)).toBe(true);
  expect(walkRoute(map, start, centre)).toBeNull();
});

it("routes around the stairwell instead of taking the direct shortcut through air", () => {
  const map = floorWithVoid();
  const route = walkRoute(map, start, end);
  expect(route).not.toBeNull();
  expect(route!.at(-1)).toEqual(end);
  expect(route!.some(p => Math.abs(p.y) >= 0.75)).toBe(true);
});

it("does not overwrite earlier viewpoints if storage temporarily refuses a read", () => {
  let value: string | null = null, refuse = false;
  const views = viewpoints(() => ({
    getItem: () => { if (refuse) throw new Error("read unavailable"); return value; },
    setItem: (_key, next) => { value = next; },
  }));
  const pose = { ...start, yaw: 0, pitch: 0 };
  expect(views.save("Sink", pose)).toBe(true);
  refuse = true;
  views.save("Library", { ...pose, yaw: 1 });
  refuse = false;
  expect(views.saved()).toContainEqual({ name: "Sink", pose });
});
