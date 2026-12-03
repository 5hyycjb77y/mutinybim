/** @jest-environment node */
import { boxConvex, distance, measureMotionPair, p3 } from "../src/geometry/convex";

const unitBox = (x: number, y: number) => boxConvex({ min: p3(x, y, 0), max: p3(x + 1, y + 1, 1) });

it("keeps the narrow-phase result near a world-coordinate corner when a body has more than one piece", () => {
  const origin = 1_000_000;
  const base = unitBox(origin, origin);
  const unused = unitBox(origin + 50, origin + 50);
  const beyond = origin + 1 + 1e-9;
  const neighbor = unitBox(beyond, beyond);
  // Each separating axis is below the cutoff. The diagonal box gap alone is above it.
  const axisGap = beyond - (origin + 1);
  const cutoff = axisGap * 1.2;
  const single = measureMotionPair([base], [neighbor], cutoff, true, true, true, true, 0, cutoff, cutoff);
  expect(single.measure).toEqual({ kind: "gap", gapMm: distance(base, neighbor) });
  expect(measureMotionPair([base], [neighbor, unused], cutoff, true, true, true, true, 0, cutoff, cutoff)).toEqual(single);

  const start = origin + 1 - 1e-9;
  const touching = unitBox(start, origin);
  const contact = measureMotionPair([base], [touching, unused], cutoff, true, true, false, false, 0, 0, 0);
  expect(contact.measure).toMatchObject({ kind: "overlap", depthMm: origin + 1 - start });
});

it("keeps gap and clash uncertainty independent across distance calls", () => {
  const base = unitBox(0, 0);
  const near = unitBox(2, 0);
  const far = unitBox(100, 0);
  const read = () => measureMotionPair([base], [near], 10, true, true, true, true, 0, 2, 0.5);
  const expected = { measure: { kind: "gap", gapMm: 1 }, uncertainGap: true, uncertainClash: false };
  expect(read()).toEqual(expected);
  expect(distance(base, far, true)).toBe(99);
  expect(distance(base, base)).toBe(0);
  expect(read()).toEqual(expected);
});
