// @mutinybim-bare-kernel: camera envelope is independent of model pack registration.
import { barriers, walkMap, type WallRun, type Passage } from "../walk-map";

const wall: WallRun = { id: "bookcase wall", from: { x: -3, y: 0 }, to: { x: 3, y: 0 }, height: 2.45, thickness: 0.12 };
const opening: Passage = { wallId: wall.id, kind: "door", at: { x: 0, y: 0 }, width: 56.5 * 0.0254, height: 80 * 0.0254, sill: 0 };
const a = { x: 0, y: -2 }, b = { x: 0, y: 2 };
const floor = () => 0;

it("passes the modelled doorway but cannot tunnel through a wall or its jamb", () => {
  const map = walkMap([wall], [opening], floor);
  expect(map.open(a, b)).toBe(true);
  expect(map.move(a, { x: 0, y: 4 })).toEqual(b);
  expect(map.open({ ...a, x: 1 }, { ...b, x: 1 })).toBe(false);
  expect(map.open({ ...a, x: 0.6 }, { ...b, x: 0.6 })).toBe(false);
  expect(map.open(a, { ...b, x: 2 })).toBe(false);
  expect(map.move({ x: -1, y: -0.26 }, { x: 0.1, y: 0.12 })).toEqual({ x: -0.9, y: -0.26 });
});

it("keeps both returns at a D-18a slit even when the other wall has a doorway", () => {
  const west = { ...wall, id: "west", to: { x: -0.002, y: 0 } };
  const east = { ...wall, id: "east", from: { x: 0.002, y: 0 } };
  expect(walkMap([west, east, wall], [opening], floor).open(a, b)).toBe(false);
  expect(walkMap([west, east], [], floor).open(a)).toBe(true);
  expect(walkMap([west, east], [], floor).open(b, a)).toBe(false);
});

it("handles reversed diagonal hosts and overlapping cuts", () => {
  const rotated = { ...wall, from: { x: 3, y: 3 }, to: { x: -3, y: -3 } };
  expect(barriers([rotated], [opening, opening])).toHaveLength(2);
  expect(walkMap([rotated], [opening], floor).open(a, b)).toBe(true);
  expect(walkMap([rotated], [], floor).open(a, b)).toBe(false);
});
it.each([{ kind: "window" }, { sill: 0.5 }, { height: 1.4 }, { wallId: "other" }, { at: { x: 0, y: 1 } }])(
  "keeps a non-walkable aperture solid %p", edit => {
    expect(walkMap([wall], [{ ...opening, ...edit }], floor).open(a, b)).toBe(false);
  });
it("will not fall off the floor or climb a large step", () => {
  expect(walkMap([], [], () => undefined).open(a)).toBe(false);
  expect(walkMap([], [], p => p.y >= 0 ? 0.4 : 0).open(a, b)).toBe(false);
  expect(walkMap([], [], p => Math.round(p.y / 0.3) * 0.18).open(a, b)).toBe(true);
});
