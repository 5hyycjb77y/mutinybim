/** @jest-environment node */
import { boxConvex, distance, measurePair, p3 } from "../src/geometry/convex";

describe.each([0, 10_000_000])("convex distance at offset %i mm", (origin) => {
  const cube = (x: number, y: number, z: number) =>
    boxConvex({
      min: p3(origin + x, origin + y, z),
      max: p3(origin + x + 10, origin + y + 10, z + 10),
    });
  const a = cube(0, 0, 0);

  test.each([
    [13, 0, 0, 3],
    [13, 14, 0, 5],
    [13, 14, 22, 13],
    [10, 10, 10, 0],
  ] as const)("offset (%i, %i, %i) has gap %i mm", (x, y, z, gap) => {
    const b = cube(x, y, z);
    expect(distance(a, b)).toBe(gap);
    expect(distance(b, a)).toBe(gap);
    expect(measurePair([a], [b], Infinity)).toEqual({ kind: "gap", gapMm: gap });
  });

  test("overlap has zero distance but retains its penetration depth", () => {
    const b = cube(8, 7, 6);
    expect(distance(a, b)).toBe(0);
    expect(measurePair([a], [b], Infinity)).toEqual({ kind: "overlap", depthMm: 2 });
  });
});
