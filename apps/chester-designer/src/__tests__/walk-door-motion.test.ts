// @mutinybim-bare-kernel: door poses consume resolved operations.
import { approach, leafPose } from "../walk-door-motion";

it("approaches the whole width of a rotated opening, from either direction", () => {
  const at = { x: 1, y: 0 }, axis = { x: 0, y: 1 };
  expect(approach({ x: 1, y: -2 }, at, axis, 4)).toBe(1);
  expect(approach({ x: 4, y: 0 }, at, axis, 4)).toBe(0);
  expect(approach({ x: 2, y: 0 }, at, axis, 4)).toBeCloseTo(approach({ x: 0, y: 0 }, at, axis, 4));
});
it("respects the hinge, swing and paired leaf split", () => {
  const right = leafPose("SINGLE_SWING_RIGHT", 1, 1, 2, 0, 1);
  expect(right.x).toBeCloseTo(0.5);
  expect(right.z).toBeCloseTo(-0.5);
  expect(leafPose("SINGLE_SWING_LEFT", -1, 1, 2, 0, 1).z).toBeCloseTo(0.5);
  expect(leafPose("DOUBLE_DOOR_SINGLE_SWING", 1, 1, 2, -0.25, 1).x).toBeCloseTo(-0.5);
  expect(leafPose("DOUBLE_DOOR_SINGLE_SWING", 1, 1, 2, 0.25, 1).x).toBeCloseTo(0.5);
});
it("uses sliding, folding and rising motions for non-swing doors", () => {
  expect(leafPose("SLIDING_TO_LEFT", 1, 0.8, 2, 0, 1).x).toBeCloseTo(-0.8);
  expect(leafPose("DOUBLE_DOOR_SLIDING", 1, 2, 2, 0.5, 1).x).toBeCloseTo(1.5);
  const fold = (x: number) => leafPose("DOUBLE_DOOR_FOLDING", -1, 2, 2, x, 0.5);
  expect(fold(0.25).angle).toBeCloseTo(-fold(0.75).angle);
  expect(fold(0.25).z).toBeGreaterThan(0);
  expect(leafPose("ROLLINGUP", 1, 2, 2, 0, 0.5)).toMatchObject({ lift: 1, scale: 0.5 });
});
