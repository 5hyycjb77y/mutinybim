/** @jest-environment node */
// Two convex solids, both moving. Contact times worked by hand, then random scenes against `pair-oracle`.
import { loftConvex, p3, type Convex } from "@permitzip/bim-lint";
import { pairMeeting, type Leg } from "../src/pair-contact";
import { overlapAt, type OracleLeg, type Rings, type V } from "./pair-oracle";

/** More with MOVES_PAIR_CASES, other scenes with MOVES_PAIR_SEED. */
const CASES = Number(process.env.MOVES_PAIR_CASES ?? 400), SEED = Number(process.env.MOVES_PAIR_SEED ?? 1);
const point = ([x, y, z]: V) => p3(x, y, z);
const box = (x0: number, y0: number, x1: number, y1: number, z0 = 0, z1 = 1000): Rings => {
  const ring = (z: number): V[] => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
  return { lower: ring(z0), upper: ring(z1) };
};
const convex = (r: Rings): Convex => loftConvex(r.lower.map(point), r.upper.map(point), { preserveDirections: true });
const slide = (dir: V, to: number, from = 0): OracleLeg => ({ kind: "slide", dir, from, to });
const turn = (pivot: V, to: number, from = 0, axis: V = [0, 0, 1]): OracleLeg => ({ kind: "turn", axis, pivot, from, to });
const legOf = (l: OracleLeg): Leg => (l.kind === "slide" ? { ...l, dir: point(l.dir) } : { ...l, axis: point(l.axis), pivot: point(l.pivot) });
const meet = (a: Rings, la: OracleLeg, b: Rings, lb: OracleLeg) => pairMeeting(convex(a), legOf(la), convex(b), legOf(lb));
const X: V = [1, 0, 0], Y: V = [0, 1, 0], STILL = slide(X, 0);

it("finds two crossing slides that only meet because both move", () => {
  // The first is over the second's path, x 1000 to 1200, from 800 to 1200 of its 2000.
  const a = box(0, 0, 200, 200), b = box(1000, -1200, 1200, -1000);
  // The second's front is at y 0 after 1000 of its 2000 and its back passes y 200 after 1400. Both hold from 0.5 on.
  const found = meet(a, slide(X, 2000), b, slide(Y, 2000));
  expect(found.state).toBe("meet");
  if (found.state === "meet") expect(found.at).toBeCloseTo(0.5, 12);
  // Four times as fast, the second is through before the first arrives.
  expect(meet(a, slide(X, 2000), b, slide(Y, 8000)).state).toBe("clear");
  expect(meet(a, slide(X, 2000), b, STILL).state).toBe("clear");
  expect(meet(a, STILL, b, slide(Y, 2000)).state).toBe("clear");
});

it("counts two that go side by side by the gap between them, not by how far they go", () => {
  const a = box(0, 0, 200, 200), gap = (mm: number) => box(0, 200 + mm, 200, 400 + mm);
  expect(meet(a, slide(X, 50_000), gap(0.001), slide(X, 50_000)).state).toBe("clear");
  expect(meet(a, slide(X, 50_000), gap(0), slide(X, 50_000))).toMatchObject({ state: "meet", at: 0 });
  // A whole door and its handle on one hinge: nothing between them ever changes.
  const pivot: V = [-500, 0, 0];
  expect(meet(a, turn(pivot, 90), gap(0.05), turn(pivot, 90)).state).toBe("clear");
  expect(meet(a, turn(pivot, 90), gap(-0.05), turn(pivot, 90))).toMatchObject({ state: "meet", at: 0 });
});

it("finds a swinging bar and a plate coming down where the arithmetic puts them", () => {
  // The bar turns a quarter from x to y about the origin, so over x 520 it is 520 tan(90 u) up. The plate's underside,
  // from x 500 to 520, is at 2000 - 1800 u. They meet at the plate's far corner, before the bar's tip comes inside x 520.
  const bar = box(0, -1e-4, 1000, 1e-4), plate = box(500, 2000, 520, 2100), swing = turn([0, 0, 0], 90), drop = slide([0, -1, 0], 1800);
  let lo = 0, hi = 0.65;
  for (let k = 0; k < 60; k++) { const u = (lo + hi) / 2; if (520 * Math.tan(u * Math.PI / 2) < 2000 - 1800 * u) lo = u; else hi = u; }
  expect(lo * 90).toBeLessThan(Math.acos(0.52) * 180 / Math.PI);
  const found = meet(bar, swing, plate, drop);
  if (found.state !== "meet") throw new Error(`read ${found.state}`);
  expect(found.free).toBeLessThanOrEqual(lo);
  expect(found.at).toBeGreaterThan(lo - 1e-6);
  // No more than 0.01 mm of movement between the two.
  expect((found.at - found.free) * (1800 + 1000 * Math.PI / 2)).toBeLessThanOrEqual(0.0101);
  // Each is free with the other parked.
  expect(meet(bar, swing, plate, STILL).state).toBe("clear");
  expect(meet(bar, STILL, plate, drop).state).toBe("clear");
});

it("says a graze is not proven, and never clear", () => {
  // At 45 degrees the corner of a unit square turning about its middle just reaches a wall at half its diagonal.
  const square = box(-100, -100, 100, 100), reach = 100 * Math.SQRT2, wall = (gap: number) => box(reach + gap, -500, reach + gap + 50, 500);
  expect(meet(square, turn([0, 0, 0], 90), wall(0), STILL).state).not.toBe("clear");
  expect(meet(square, turn([0, 0, 0], 90), wall(-1e-6), STILL).state).not.toBe("clear");
  expect(meet(square, turn([0, 0, 0], 90), wall(1e-6), STILL).state).toBe("clear");
  // The wall may come on its own clock too: away and back would need two legs, so here it only leaves.
  expect(meet(square, turn([0, 0, 0], 90), wall(0), slide(X, 1)).state).toBe("clear");
});

it("takes huge turns as one turn beside something still, and doesn't guess when both spin", () => {
  const bar = box(-400, -20, 400, 20), post = (x: number) => box(x, -10, x + 20, 10);
  expect(meet(bar, turn([0, 0, 0], 360_000), post(401), STILL).state).toBe("clear");
  expect(meet(bar, turn([0, 0, 0], 360_000), post(399), STILL).state).toBe("meet");
  // Two bars meshing like eggbeaters 500 apart: they meet, however many turns it takes to look.
  const other = box(100, -20, 900, 20);
  expect(meet(bar, turn([0, 0, 0], 3600), other, turn([500, 0, 0], -3600)).state).toBe("meet");
});

it("adds up the curves of two that turn against each other", () => {
  // A block's face is 950 from the hinge and 360 to either side of it. A thin post goes round at 1000 the other way. Seen
  // from the block it turns twice as fast: it dips under 950 past 18.2 degrees and is beyond the 360 after 21.1, so it
  // cuts the corner between two free ends at 22.9. Either turn's own curve would keep it 960 or more from the hinge.
  const block = box(-360, 0, 360, 950), post = box(-0.5, 999.5, 0.5, 1000.5), half = 0.2 * 180 / Math.PI;
  const cw = turn([0, 0, 0], half, -half), ccw = turn([0, 0, 0], -half, half);
  expect(overlapAt(block, cw, post, ccw, 0)).toBe(0);
  expect(overlapAt(block, cw, post, ccw, 1)).toBe(0);
  const found = meet(block, cw, post, ccw);
  expect(found.state).toBe("meet");
  expect(meet(post, ccw, block, cw)).toEqual(found);
});

function dice(seed: number) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const between = (lo: number, hi: number) => lo + (hi - lo) * next();
  const pick = <T,>(options: readonly [T, ...T[]]): T => options[Math.floor(next() * options.length)] ?? options[0];
  const direction = (): V => { const z = between(-1, 1), t = between(0, 2 * Math.PI), r = Math.sqrt(1 - z * z); return [r * Math.cos(t), r * Math.sin(t), z]; };
  return { between, pick, direction };
}

it(`never calls ${CASES} random scenes clear when an overlap can be shown`, () => {
  const { between, pick, direction } = dice(SEED), said = { clear: 0, meet: 0, unsure: 0 };
  for (let n = 0; n < CASES; n++) {
    const site = pick([0, 0, 1e7, 1e8]);
    const scene = (): readonly [Rings, OracleLeg] => {
      const o = direction().map((x) => x * between(0, 1500)) as unknown as V, sides = pick([3, 4, 4, 6]), [w, l, h, k] = [between(20, 900), pick([5, between(20, 900)]), between(20, 900), pick([1, 0.6])], start = between(0, 6);
      const ring = (f: number, z: number): V[] => Array.from({ length: sides }, (_, i) => {
        const t = start + 2 * Math.PI * i / sides;
        return [site + o[0] + f * w * Math.cos(t), -site / 2 + o[1] + f * l * Math.sin(t), o[2] + z];
      });
      const axis = pick([X, Y, [0, 0, 1] as V, direction()]), pivot: V = [site + between(-1500, 1500), -site / 2 + between(-1500, 1500), between(-1500, 1500)];
      return [{ lower: ring(1, -h / 2), upper: ring(k, h / 2) }, pick([true, false]) ? slide(axis, between(-3000, 3000)) : turn(pivot, pick([90, -90, between(-400, 400)]), 0, axis)];
    };
    const [a, la] = scene(), [b, lb] = scene(), found = meet(a, la, b, lb);
    said[found.state]++;
    // All of a clear stretch is free, its end included. Before a meeting, all that comes strictly before it.
    const free = found.state === "clear" ? 1 : found.free, last = found.state === "clear" ? 60 : 59;
    for (let k = 0; free > 0 && k <= last; k++) if (overlapAt(a, la, b, lb, free * k / 60) > 1e-6)
      throw new Error(`scene ${n} of seed ${SEED}: ${JSON.stringify({ found, share: free * k / 60, a, la, b, lb })}`);
    if (found.state === "meet") expect(found.overlapMm > 0 || (la.kind === "slide" && lb.kind === "slide")).toBe(true);
  }
  expect(said.clear).toBeGreaterThan(CASES / 8);
  expect(said.meet).toBeGreaterThan(CASES / 8);
});
