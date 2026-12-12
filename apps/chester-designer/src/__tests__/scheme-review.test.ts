// @mutinybim-bare-kernel: synthetic bookcase opening, lengths in metres
import type { Opening, Room, Wall } from "../house";
import { resolvePassage, SelectorError, type FloorPlan } from "../scheme-selectors";

function rectangle(name: string, left: number, right: number, bottom = 0, top = 4): Room {
  return {
    id: name, name, area: (right - left) * (top - bottom),
    centre: { x: (left + right) / 2, y: (bottom + top) / 2 },
    outline: [{ x: left, y: bottom }, { x: right, y: bottom }, { x: right, y: top }, { x: left, y: top }],
  };
}

function house(rightRooms: Room[]): FloorPlan {
  const host: Wall = { id: "host", from: { x: 0, y: 0 }, to: { x: 0, y: 4 }, height: 2.5, thickness: .1 };
  const door: Opening & { height: number } = {
    id: "opening", kind: "door", wallId: host.id, at: { x: 0, y: 2 },
    width: 56.5 * .0254, height: 80 * .0254,
  };
  return {
    rooms: () => [rectangle("Living / dining", -3, -.05), ...rightRooms],
    walls: () => [host], openings: () => [door],
  };
}

const match = (plan: FloorPlan) => resolvePassage(plan, "Living", "Hall");

test("accepts a full opening and refuses a missing selector on an empty house", () => {
  const normal = house([rectangle("Entry / hall", .05, 3)]);
  expect(match(normal).door.width).toBeCloseTo(1.4351);
  expect(() => match({ rooms: () => [], openings: () => [], walls: () => [] })).toThrow(/No match.*Living/);
});

test("a 30 mm centre probe must not skip a D-18a-shaped slit between the wall and Hall", () => {
  // The face touches a separate 19 mm strip. Hall never touches this opening.
  const plan = house([rectangle("Slit", .05, .069), rectangle("Entry / hall", .069, 3)]);
  expect(() => match(plan)).toThrow(SelectorError);
});

test("an opening split across two destinations has no unique bookcase target", () => {
  // The centre opens to Hall, but nearly half the clear width opens to Laundry.
  const plan = house([rectangle("Entry / hall", .05, 3, 0, 2.06), rectangle("Laundry", .05, 3, 2.06, 4)]);
  expect(() => match(plan)).toThrow(SelectorError);
});
