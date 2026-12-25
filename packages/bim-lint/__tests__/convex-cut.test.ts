/** @jest-environment node */
// Taking a convex cut out of a convex piece: exact where one piece is left, and never less than what is there.
import { aabbOfPoints, boxConvex, lessCut, loftConvex, p3, type P3 } from "../src/geometry/convex";

const box = (min: readonly [number, number, number], max: readonly [number, number, number]) => boxConvex({ min: p3(...min), max: p3(...max) });
const bar = box([0, 0, 0], [10, 10, 100]);
/** A triangle in x and z, pushed along y. */
const wedge = (corners: readonly (readonly [number, number])[], y0 = -1, y1 = 11) => {
  const ring = (y: number): P3[] => corners.map(([x, z]) => p3(x, y, z));
  return loftConvex(ring(y0), ring(y1));
};

it("cuts an end off, square or at 45 degrees", () => {
  const square = lessCut(bar, box([-1, -1, 90], [11, 11, 101]));
  expect(square && aabbOfPoints(square.points)).toEqual({ min: p3(0, 0, 0), max: p3(10, 10, 90) });
  // From z 80 at x 0 up to z 90 at x 10, and everything over it.
  const mitred = lessCut(bar, wedge([[-20, 60], [30, 110], [-20, 110]]));
  const top = (x: number) => Math.max(...(mitred?.points ?? []).filter((p) => Math.abs(p.x - x) < 1e-9).map((p) => p.z));
  expect([top(0), top(10)]).toEqual([expect.closeTo(80, 9), expect.closeTo(90, 9)]);
});

it("leaves nothing of a piece the cut swallows", () => {
  expect(lessCut(bar, box([-1, -1, -1], [11, 11, 101]))).toBeNull();
});

it("leaves whole what a cut would split, notch, bore or miss", () => {
  for (const cut of [
    box([-1, -1, 40], [11, 11, 60]), box([5, -1, 90], [11, 11, 101]), box([4, -1, 40], [6, 11, 60]), box([20, 0, 0], [30, 10, 100]),
    // Right over the end in x and z, but only half way through in y.
    wedge([[-20, 60], [30, 110], [-20, 110]], -1, 5),
  ]) expect(lessCut(bar, cut)).toBe(bar);
});
