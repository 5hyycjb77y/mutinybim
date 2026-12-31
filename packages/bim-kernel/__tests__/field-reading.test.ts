// SPDX-License-Identifier: Apache-2.0
/** @jest-environment node */
import { compareFieldReading, type FieldReading } from "../src";
import { twoLevels } from "./a13a-fixtures";

function model(hole: Readonly<Record<string, number>> = {}) {
  const m = twoLevels("field-reading");
  m.ok({
    type: "add_architecture", levelId: "L1",
    walls: [{ wallId: "w", start: { x: 0, y: 0 }, end: { x: 6000, y: 0 }, thicknessMm: 150, heightMm: 3000 }],
    openings: [{ openingId: "d", wallId: "w", kind: "door", offsetMm: 2000, widthMm: 930, heightMm: 2100, mark: "1" }],
    rooms: [], casework: [],
  });
  if (Object.keys(hole).length > 0) m.ok({ type: "set_element_values", elementIds: ["d"], values: hole });
  return m.head;
}
const read = (spec: Omit<FieldReading, "toleranceMm"> & { toleranceMm?: number }, m = model()) => compareFieldReading(m, { toleranceMm: 5, ...spec });

it("says how far a 6,000 mm wall is from the tape, and agrees only inside the reading's tolerance", () => {
  const target = { of: "wall_length", elementId: "w", basis: "centerline" } as const;
  expect(read({ target, readingMm: 5988 })).toEqual({ status: "differs", modelMm: 6000, readingMm: 5988, toleranceMm: 5, differenceMm: -12, reason: null });
  expect(read({ target, readingMm: 5997 })).toMatchObject({ status: "agrees", differenceMm: -3 });
  expect(read({ target, readingMm: 5995 }).status).toBe("agrees");
  expect(read({ target, readingMm: 5994.9 }).status).toBe("differs");
});

it("compares a rough opening with the hole in the wall, not with the door in it", () => {
  const m = model({ "opening.cut_start_mm": 20, "opening.cut_end_mm": 30, "opening.cut_above_mm": 40 });
  expect(read({ target: { of: "opening_width", elementId: "d", basis: "rough_opening" }, readingMm: 978 }, m)).toMatchObject({ status: "agrees", modelMm: 980, differenceMm: -2 });
  expect(read({ target: { of: "opening_height", elementId: "d", basis: "rough_opening" }, readingMm: 2100 }, m)).toMatchObject({ status: "differs", modelMm: 2140, differenceMm: -40 });
  expect(read({ target: { of: "opening_width", elementId: "d", basis: "rough_opening" }, readingMm: 930 })).toMatchObject({ status: "agrees", modelMm: 930 });
});

it.each(["leaf", "frame", "clear"] as const)("never compares a door's %s with its rough opening, even when the numbers match", (basis) => {
  const got = read({ target: { of: "opening_width", elementId: "d", basis }, readingMm: 930 });
  expect(got).toMatchObject({ status: "not_comparable", modelMm: null, differenceMm: null });
  expect(got.reason).toContain("rough opening");
});

it("doesn't compare a wall measured along its face with its centreline", () => {
  const got = read({ target: { of: "wall_length", elementId: "w", basis: "face" }, readingMm: 6000 });
  expect(got).toMatchObject({ status: "not_comparable", differenceMm: null });
  expect(got.reason).toContain("centreline");
});

it("compares a height between two levels either way up", () => {
  expect(read({ target: { of: "level_height", from: "L1", to: "L2" }, readingMm: 3990 })).toMatchObject({ status: "differs", modelMm: 4000, differenceMm: -10 });
  expect(read({ target: { of: "level_height", from: "L2", to: "L1" }, readingMm: 4000 }).status).toBe("agrees");
  expect(read({ target: { of: "level_height", from: "L1", to: "L1" }, readingMm: 4000 }).status).toBe("not_comparable");
});

it("says what is missing or of another kind instead of comparing", () => {
  expect(read({ target: { of: "wall_length", elementId: "gone", basis: "centerline" }, readingMm: 1 }).reason).toBe("There is no gone in the model.");
  expect(read({ target: { of: "wall_length", elementId: "d", basis: "centerline" }, readingMm: 930 }).reason).toBe("d is not a wall.");
  expect(read({ target: { of: "opening_width", elementId: "w", basis: "rough_opening" }, readingMm: 930 }).reason).toBe("w is not a door, window or opening.");
});

it.each([[0, 5], [-1, 5], [Number.NaN, 5], [6000, -1], [6000, Number.POSITIVE_INFINITY]])("refuses a reading of %p with tolerance %p", (readingMm, toleranceMm) => {
  expect(() => read({ target: { of: "wall_length", elementId: "w", basis: "centerline" }, readingMm, toleranceMm })).toThrow(/reading|tolerance/);
});

it("never compares with something deleted, whether it is the target, its host or a level", () => {
  const m = model();
  const without = (id: string) => ({ ...m, elements: { ...m.elements, [id]: { ...m.elements[id], deleted: true } } }) as typeof m;
  for (const [id, target, readingMm] of [
    ["w", { of: "wall_length", elementId: "w", basis: "centerline" }, 6000],
    ["w", { of: "opening_width", elementId: "d", basis: "rough_opening" }, 930],
    ["d", { of: "opening_width", elementId: "d", basis: "rough_opening" }, 930],
    ["L2", { of: "level_height", from: "L1", to: "L2" }, 4000],
  ] as const) {
    expect(read({ target, readingMm }).status).toBe("agrees");
    expect(read({ target, readingMm }, without(id))).toMatchObject({ status: "not_comparable", modelMm: null, differenceMm: null, reason: `There is no ${id} in the model.` });
  }
});

it("never says a reading differs by nothing", () => {
  const got = read({ target: { of: "wall_length", elementId: "w", basis: "centerline" }, readingMm: 6000.04, toleranceMm: 0 });
  expect(got.status).toBe("differs");
  expect(got.differenceMm).toBeCloseTo(0.04, 6);
});
