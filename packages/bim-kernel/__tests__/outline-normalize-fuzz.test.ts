import type { Vec2 } from "../src/types";
import { normalizeOutline } from "../src/spaces";

const EPS = 1;

function area(ring: readonly Vec2[]): number {
  let twice = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    twice += a.x * b.y - b.x * a.y;
  }
  return twice / 2;
}

function pointOnSegment(point: Vec2, a: Vec2, b: Vec2): boolean {
  const cross = (b.x - a.x) * (point.y - a.y) - (b.y - a.y) * (point.x - a.x);
  if (Math.abs(cross) > EPS) return false;
  return point.x >= Math.min(a.x, b.x) - EPS && point.x <= Math.max(a.x, b.x) + EPS &&
    point.y >= Math.min(a.y, b.y) - EPS && point.y <= Math.max(a.y, b.y) + EPS;
}

function ringsIntersect(first: readonly Vec2[], second: readonly Vec2[]): boolean {
  for (let i = 0; i < first.length; i++) {
    for (let j = 0; j < second.length; j++) {
      const a = first[i]!;
      const b = first[(i + 1) % first.length]!;
      const c = second[j]!;
      const d = second[(j + 1) % second.length]!;
      const abC = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      const abD = (b.x - a.x) * (d.y - a.y) - (b.y - a.y) * (d.x - a.x);
      const cdA = (d.x - c.x) * (a.y - c.y) - (d.y - c.y) * (a.x - c.x);
      const cdB = (d.x - c.x) * (b.y - c.y) - (d.y - c.y) * (b.x - c.x);
      if (abC * abD < -EPS * EPS && cdA * cdB < -EPS * EPS) return true;
      if (pointOnSegment(c, a, b) || pointOnSegment(d, a, b) || pointOnSegment(a, c, d) || pointOnSegment(b, c, d)) return true;
    }
  }
  return false;
}

function contains(point: Vec2, ring: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if ((a.y > point.y) !== (b.y > point.y) && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function expectSimple(ring: readonly Vec2[]): void {
  expect(ring.length).toBeGreaterThanOrEqual(3);
  expect(ring.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
  expect(new Set(ring.map(({ x, y }) => `${x},${y}`)).size).toBe(ring.length);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(EPS);
    for (let j = i + 1; j < ring.length; j++) {
      if (j === i + 1 || (i === 0 && j === ring.length - 1)) continue;
      expect(ringsIntersect([a, b], [ring[j]!, ring[(j + 1) % ring.length]!])).toBe(false);
    }
  }
}

function expectNormalized(walk: readonly Vec2[], expectedArea: number): void {
  const normalized = normalizeOutline(walk, EPS);
  expect(normalized).not.toBeNull();
  if (!normalized) throw new Error("Expected a repairable polygon walk");
  expectSimple(normalized.outer);
  expect(area(normalized.outer)).toBeGreaterThan(0);
  for (const hole of normalized.holes) {
    expectSimple(hole);
    expect(area(hole)).toBeLessThan(0);
    expect(ringsIntersect(normalized.outer, hole)).toBe(false);
    expect(contains(hole[0]!, normalized.outer)).toBe(true);
  }
  const netArea = area(normalized.outer) + normalized.holes.reduce((sum, hole) => sum + area(hole), 0);
  expect(Math.abs(netArea - expectedArea)).toBeLessThanOrEqual(areaTolerance(walk));
  const again = normalizeOutline(normalized.outer, EPS);
  expect(again).not.toBeNull();
  if (again) expectRingsClose(again.outer, normalized.outer);
  expect(again?.holes).toEqual([]);
}

function signedWalkArea(walk: readonly Vec2[]): number {
  return Math.abs(area(walk));
}

function areaTolerance(walk: readonly Vec2[]): number {
  let perimeter = 0;
  for (let i = 0; i < walk.length; i++) {
    const a = walk[i]!;
    const b = walk[(i + 1) % walk.length]!;
    perimeter += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return EPS * perimeter;
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function generatedOrthogonalRoom(seed: number): Vec2[] {
  const random = seeded(seed);
  const steps = 3 + Math.floor(random() * 8);
  const x = [0];
  const height = [2000];
  for (let index = 1; index <= steps; index++) {
    const change = 100 + random() * 500;
    height.push(height[index - 1]! + (index % 2 === 0 ? -change : change));
  }
  for (let index = 0; index < steps; index++) x.push(x[index]! + 500 + random() * 900);
  const points: Vec2[] = [{ x: 0, y: 0 }, { x: x[steps]!, y: 0 }, { x: x[steps]!, y: height[steps]! }];
  for (let index = steps - 1; index >= 0; index--) {
    points.push({ x: x[index]!, y: height[index + 1]! });
    points.push({ x: x[index]!, y: height[index]! });
  }
  return points;
}

function expectRingsClose(actual: readonly Vec2[], expected: readonly Vec2[]): void {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((point, index) => {
    expect(point.x).toBeCloseTo(expected[index]!.x, 8);
    expect(point.y).toBeCloseTo(expected[index]!.y, 8);
  });
}

describe("normalizeOutline deterministic fuzz corpus", () => {
  it("repairs the recorded zero-width triangular slit walk without losing area", () => {
    const walk = [
      [6.549, 10.999], [9.789, 10.999], [10.763, 11.974],
      [10.763, 10.999], [6.549, 10.999],
    ].map(([x, y]) => ({ x: x! * 1000, y: y! * 1000 }));
    expectNormalized(walk, signedWalkArea(walk));
  });

  it("normalizes an L-shaped wall merge", () => {
    const walk = [
      { x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 2000 },
      { x: 7000, y: 2000 }, { x: 7000, y: 6000 }, { x: 0, y: 6000 },
    ];
    expectNormalized(walk, 36_000_000);
  });

  it("preserves the courtyard in a U-shaped merged outline", () => {
    const walk = [
      { x: 0, y: 0 }, { x: 9000, y: 0 }, { x: 9000, y: 9000 },
      { x: 0, y: 9000 }, { x: 3000, y: 9000 }, { x: 3000, y: 6000 },
      { x: 6000, y: 6000 }, { x: 6000, y: 3000 }, { x: 3000, y: 3000 },
      { x: 3000, y: 6000 }, { x: 3000, y: 9000 }, { x: 0, y: 9000 },
    ];
    expectNormalized(walk, 72_000_000);
  });

  it("reports a vertex-only multi-face walk that needs a multi-outer result", () => {
    const walk = [
      { x: 4000, y: 4000 }, { x: 0, y: 4000 }, { x: 0, y: 0 },
      { x: 4000, y: 0 }, { x: 4000, y: 4000 }, { x: 7000, y: 4000 },
      { x: 7000, y: 7000 }, { x: 4000, y: 7000 }, { x: 4000, y: 4000 },
    ];
    expect(normalizeOutline(walk, EPS)).toBeNull();
  });

  it("removes collinear retraces without changing the enclosed floor area", () => {
    const walk = [
      { x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 3000, y: 0 },
      { x: 5000, y: 0 }, { x: 5000, y: 4000 }, { x: 0, y: 4000 },
    ];
    expectNormalized(walk, 20_000_000);
  });

  it("collapses one-millimetre near-duplicate corners", () => {
    const walk = [
      { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 6000, y: 0 },
      { x: 6000, y: 5000 }, { x: 0, y: 5000 },
    ];
    expectNormalized(walk, 30_000_000);
  });

  it("is deterministic and preserves ring invariants across seeded orthogonal rooms", () => {
    for (let seed = 1; seed <= 250; seed++) {
      const walk = generatedOrthogonalRoom(seed);
      const expectedArea = signedWalkArea(walk);
      const first = normalizeOutline(walk, EPS);
      const second = normalizeOutline(walk, EPS);
      if (!first) throw new Error(`seed ${seed} was a valid orthogonal room but did not normalize: ${JSON.stringify(walk)}`);
      expect(second).toEqual(first);
      if (first) {
        expectSimple(first.outer);
        expect(area(first.outer)).toBeGreaterThan(0);
        expect(first.holes).toEqual([]);
        expect(Math.abs(area(first.outer) - expectedArea)).toBeLessThanOrEqual(areaTolerance(walk));
        const again = normalizeOutline(first.outer, EPS);
        expect(again).not.toBeNull();
        expectRingsClose(again!.outer, first.outer);
        expect(again!.holes).toEqual(first.holes);
      }
    }
  });

  it("handles a very narrow notch without inventing area", () => {
    const walk = [
      { x: 0, y: 0 }, { x: 10_000, y: 0 }, { x: 10_000, y: 10_000 },
      { x: 5001, y: 10_000 }, { x: 5001, y: 2000 }, { x: 4999, y: 2000 },
      { x: 4999, y: 10_000 }, { x: 0, y: 10_000 },
    ];
    expectNormalized(walk, 99_984_000);
  });

  it("keeps a triangular pocket joined to a room by a zero-width shared-edge slit", () => {
    const walk = [
      { x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 1000, y: 1000 },
      { x: 600, y: 1000 }, { x: 500, y: 1200 }, { x: 400, y: 1000 },
      { x: 600, y: 1000 }, { x: 0, y: 1000 },
    ];
    expectNormalized(walk, 1_020_000);
  });

  it("preserves the same narrow courtyard when the room walk runs clockwise", () => {
    const counterClockwise = [
      { x: 0, y: 0 }, { x: 10_000, y: 0 }, { x: 10_000, y: 10_000 },
      { x: 0, y: 10_000 }, { x: 3000, y: 10_000 }, { x: 3000, y: 7000 },
      { x: 7000, y: 7000 }, { x: 7000, y: 3000 }, { x: 3000, y: 3000 },
      { x: 3000, y: 7000 }, { x: 3000, y: 10_000 }, { x: 0, y: 10_000 },
    ];
    expectNormalized([...counterClockwise].reverse(), 84_000_000);
  });
});
