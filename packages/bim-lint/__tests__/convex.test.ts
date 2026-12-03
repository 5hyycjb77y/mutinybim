/** @jest-environment node */
import { boxConvex, distance, measureMotionPair, measurePair, p3, penetration, type Convex } from "../src/geometry/convex";

const unitBox = (x: number, y: number) => boxConvex({ min: p3(x, y, 0), max: p3(x + 1, y + 1, 1) });

function posedBox(angle: number, x: number, y: number): Convex {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const rotate = (p: { x: number; y: number; z: number }, translate: boolean) => p3(
    c * p.x - s * p.y + (translate ? x : 0),
    s * p.x + c * p.y + (translate ? y : 0),
    p.z,
  );
  const box = boxConvex({ min: p3(-1, -0.5, 0), max: p3(1, 0.5, 1) });
  return {
    points: box.points.map((p) => rotate(p, true)),
    normals: box.normals.map((p) => rotate(p, false)),
    edges: box.edges.map((p) => rotate(p, false)),
  };
}

it("reuses a unit separating axis without scanning face or edge directions", () => {
  const a = posedBox(Math.PI / 6, 0, 0);
  const b = posedBox(-Math.PI / 9, 0, 4);
  const cache = new Float64Array(3);
  const cold = penetration(a, b, true, cache, 0, 1);
  expect(cold).toBeLessThanOrEqual(-1);
  expect(Math.hypot(...cache)).toBeCloseTo(1, 12);

  let directionReads = 0;
  const watch = (convex: Convex): Convex => ({
    ...convex,
    normals: new Proxy(convex.normals, { get(target, key, receiver) {
      if (typeof key === "string" && /^\d+$/.test(key)) directionReads++;
      return Reflect.get(target, key, receiver);
    } }),
    edges: new Proxy(convex.edges, { get(target, key, receiver) {
      if (typeof key === "string" && /^\d+$/.test(key)) directionReads++;
      return Reflect.get(target, key, receiver);
    } }),
  });
  const warm = penetration(watch(a), watch(b), true, cache, 0, 1);
  expect(warm).toBeGreaterThanOrEqual(cold);
  expect(-warm).toBeGreaterThanOrEqual(1);
  expect(directionReads).toBe(0);
});

it("falls through to cold SAT for a near-contact at large coordinates", () => {
  const origin = 2 ** 40;
  const a = unitBox(origin, 0);
  const b = unitBox(origin + 1, 0);
  const cache = new Float64Array([1, 0, 0]);
  let directionReads = 0;
  const watched = {
    ...a,
    normals: new Proxy(a.normals, { get(target, key, receiver) {
      if (typeof key === "string" && /^\d+$/.test(key)) directionReads++;
      return Reflect.get(target, key, receiver);
    } }),
  };
  expect(penetration(watched, b, true, cache, 0, 0)).toBe(penetration(a, b, true));
  expect(directionReads).toBeGreaterThan(0);
});

it("matches cold motion-pair results while a cached axis goes stale through contact", () => {
  const fixed = posedBox(Math.PI / 7, 0, 0);
  const cache = new Float64Array(3);
  const compare = (moving: Convex) => {
    const cold = measureMotionPair([fixed], [moving], 50, true, true, true, true, 0, 50, 50);
    const warm = measureMotionPair([fixed], [moving], 50, true, true, true, true, 0, 50, 50, cache);
    expect(warm).toEqual(cold);
  };
  for (let state = 0; state < 50; state++) {
    const x = state < 15 ? 12 - state * 0.5 : state < 30 ? 4 - (state - 15) * 0.35 : -1.25 - (state - 30) * 0.5;
    compare(posedBox(-Math.PI / 11 + state * 0.006, x, 0.2));
  }
});

it("keeps uncertainty results identical across strong and weak cached gaps", () => {
  const fixed = posedBox(Math.PI / 7, 0, 0);
  const cache = new Float64Array(3);
  const check = (moving: Convex) => {
    const cold = measureMotionPair([fixed], [moving], 5, true, false, true, false, 0, 5, 0);
    const warm = measureMotionPair([fixed], [moving], 5, true, false, true, false, 0, 5, 0, cache);
    expect(warm).toEqual(cold);
  };
  check(posedBox(-Math.PI / 11, 0, 20));
  check(posedBox(-Math.PI / 11, 0, 10));
  check(posedBox(-Math.PI / 11, 0, 3));
});

it("ignores a non-unit cached axis and still computes the exact overlap depth", () => {
  const a = posedBox(Math.PI / 8, 0, 0);
  const b = posedBox(-Math.PI / 10, 0.1, 0.1);
  const stale = new Float64Array([3, 0, 0]);
  expect(penetration(a, b, true, stale)).toBe(penetration(a, b, true));
  expect(stale).toEqual(new Float64Array(3));
});

it("keeps the farMm zero sentinel result on a cached separated pair", () => {
  const a = unitBox(0, 0);
  const b = unitBox(5, 0);
  const cache = new Float64Array(3);
  const cold = measurePair([a], [b], 0, true);
  expect(cold).toEqual({ kind: "gap", gapMm: Infinity });
  expect(measurePair([a], [b], 0, true, cache)).toEqual(cold);
  expect(measurePair([a], [b], 0, true, cache)).toEqual(cold);
});

it("measures across disjoint padded piece boxes without projecting their axes", () => {
  const near = unitBox(2, 0);
  const normals = jest.fn(() => near.normals);
  const watched = { ...near, get normals() { return normals(); } };
  const result = measureMotionPair([unitBox(0, 0)], [watched, unitBox(20, 0)], 5, true, true, true, true, 0, 0.75, 0.5);
  expect(result).toEqual({ measure: { kind: "gap", gapMm: 1 }, uncertainGap: false, uncertainClash: false });
  expect(normals).not.toHaveBeenCalled();
});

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

it("retains a separating-axis certificate when GJK rounds a tiny positive gap to zero", () => {
  const base = unitBox(0, 0);
  const near = unitBox(1 + 5e-7, 0);
  const threshold = near.points[0]!.x - 1;
  expect(distance(base, near, true)).toBe(0);
  const result = measureMotionPair([base], [near, unitBox(20, 0)], 1, true, false, true, true, 0, threshold, threshold);
  expect(result).toEqual({ measure: null, uncertainGap: false, uncertainClash: false });
  expect(measureMotionPair([base], [near, unitBox(20, 0)], threshold, true, true, false, false, 0, 0, 0).measure)
    .toEqual({ kind: "gap", gapMm: Infinity });
});
