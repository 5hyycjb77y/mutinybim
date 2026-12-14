/** @jest-environment node */
import { certifyChain, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";

// Closed forms by hand, in angles (atan2, acos), not the solver's half-angle atan form.
// A rope arriving at a sheave (centre C, radius r) from A, turning ccw, touches it at angle
// atan2(A − C) + acos(r/|CA|); turning cw, at atan2(A − C) − acos(r/|CA|). Leaving toward B is
// arriving from B in the other sense. Wrap = the turn between the two touch points.
const ang = (p: readonly number[], c: readonly number[]) => Math.atan2(p[1]! - c[1]!, p[0]! - c[0]!);
const tan = (p: readonly number[], c: readonly number[], r: number) => Math.sqrt((p[0]! - c[0]!) ** 2 + (p[1]! - c[1]!) ** 2 - r * r);
const contains = (iv: readonly [number, number], x: number, tol = 1e-6) => iv[0] - tol <= x && x <= iv[1] + tol;

// 1. A bascule leaf (6000 mm, hinge at the origin) raised by a rope over a sheave of radius 300 at
// C, turning ccw over its top, down to a counterweight hanging at x = Cx − r. Synthetic.
const LEAF = 6000, C = [-1500, 7000] as const, Y0 = 5000;
const tip = (deg: number) => [LEAF * Math.cos(deg * Math.PI / 180), LEAF * Math.sin(deg * Math.PI / 180)];
/** Rope from the tip to the weight at y: tangent + arc (touch at α + acos, leave at π) + drop. */
const bascRope = (deg: number, y: number, r: number) => {
  const A = tip(deg), touch = ang(A, C) + Math.acos(r / Math.hypot(A[0]! - C[0], A[1]! - C[1]));
  return tan(A, C, r) + r * (Math.PI - touch) + (C[1] - y);
};
const bascWeight = (deg: number, rope: number, r: number) => C[1] - (rope - (bascRope(deg, C[1], r)));
function bascule(r: number | [number, number], rope: number, turn: "cw" | "ccw" = "ccw", floor = -6000): PlanarChain {
  const rr = typeof r === "number" ? r : (r[0] + r[1]) / 2;
  return {
    ground: "pier", driver: "hinge",
    links: [{ id: "pier" }, { id: "leaf" }, { id: "weight" }],
    joints: [
      { id: "hinge", kind: "R", a: "pier", b: "leaf", at: { a: [0, 0], b: [0, 0] } },
      { id: "guide", kind: "P", a: "pier", b: "weight", line: { at: [C[0] - rr, 0], dir: [0, 1] }, point: [0, 0], stops: { min: floor } },
    ],
    legs: [{ id: "rope", a: "leaf", at: [LEAF, 0], b: "weight", to: [0, 0], over: { link: "pier", center: [C[0], C[1]], radius: r, turn } }],
    couplings: [{ id: "line", terms: [{ joint: "rope", ratio: 1 }], offset: rope, taut: { hangsOn: "guide" } }],
  };
}
const ROPE = bascRope(0, Y0, 300);
const bStart = { leaf: { x: 0, y: 0, deg: 0 }, weight: { x: C[0] - 300, y: Y0, deg: 0 } };

describe("a rope over a sheave of finite radius between two moving points", () => {
  it("raises the leaf to 80°: the counterweight's height matches the tangent-and-arc closed form, and the checker agrees", () => {
    // By hand: rope 12960.0465 mm, weight at 80° y = −2584.68796 (a point pulley at C would give −3193.85).
    const ch = bascule(300, ROPE), p = certifyChain(ch, { from: 0, to: 80, start: bStart });
    expect(p.state).toBe("certified");
    const end = p.segments.at(-1)!;
    for (const deg of [0, 80]) expect(Number.isFinite(bascWeight(deg, ROPE, 300))).toBe(true);
    expect(contains(end.joints.guide!, bascWeight(80, ROPE, 300))).toBe(true);
    expect(contains(end.end[4]!, bascWeight(80, ROPE, 300), 1e-6)).toBe(true);
    expect(end.end[4]![1] - end.end[4]![0]).toBeLessThan(1e-5);
    // The wrap matters: a point pulley at C would put the weight elsewhere by more than the enclosure.
    const point = C[1] - (ROPE - Math.hypot(tip(80)[0]! - C[0], tip(80)[1]! - C[1]));
    expect(contains(end.joints.guide!, point, 1)).toBe(false);
    expect(end.legs!.rope![0]).toBeLessThanOrEqual(ROPE + 1e-6);
    expect(checkChainWitness(ch, { from: 0, to: 80 }, p.segments)).toMatchObject({ ok: true, to: 80 });
  });

  it("a sheave radius tolerance [299, 301]: the end enclosure holds the weight for both radii", () => {
    const ch = bascule([299, 301], ROPE), start = { ...bStart, weight: { x: C[0] - 300, y: Y0, deg: 0 } };
    const p = certifyChain(ch, { from: 0, to: 80, start });
    expect(p.state).toBe("certified");
    // The root at 80° (the weight's y is u[4]: poses run leaf, weight) is a band about 4·Δr·β wide.
    const g = p.segments.at(-1)!.end[4]!;
    expect(g[1] - g[0]).toBeLessThan(10);
    // The guide sits at x = Cx − 300 for both, so B leaves the sheave a millimetre off its tangent: the
    // drop is then √(Δy² + Δx²), not Δy. Compare with a by-hand rope of that geometry at r = 299 and 301.
    for (const r of [299, 301]) {
      const A = tip(80), touchA = ang(A, C) + Math.acos(r / Math.hypot(A[0]! - C[0], A[1]! - C[1]));
      // Solve for y by bisection: rope = tA + r·(touchB − touchA) + tB, B = (Cx − 300, y), leaving cw from B's view.
      const len = (y: number) => {
        const B = [C[0] - 300, y], touchB = ang(B, C) - Math.acos(r / Math.hypot(B[0]! - C[0], B[1]! - C[1])) + 2 * Math.PI;
        return tan(A, C, r) + r * (touchB - touchA) + tan(B, C, r);
      };
      let lo = -6000, hi = 6000;
      for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (len(m) > ROPE) lo = m; else hi = m; }
      expect(contains(g, lo, 1e-3)).toBe(true);
    }
    expect(checkChainWitness(ch, { from: 0, to: 80 }, p.segments)).toMatchObject({ ok: true });
  });

  it("the wrong turn (cw: the rope would cross the sheave) is refused at the start: wrap-off-sheave", () => {
    const p = certifyChain(bascule(300, ROPE, "cw"), { from: 0, to: 80, start: bStart });
    expect(p).toMatchObject({ state: "not-proven", reason: "wrap-off-sheave", certifiedTo: 0 });
  });

  it("the checker refuses the proof against another radius or the other turn", () => {
    const p = certifyChain(bascule(300, ROPE), { from: 0, to: 80, start: bStart });
    expect(checkChainWitness(bascule(310, ROPE), { from: 0, to: 80 }, p.segments)).toMatchObject({ ok: false });
    expect(checkChainWitness(bascule(300, ROPE, "cw"), { from: 0, to: 80 }, p.segments)).toMatchObject({ ok: false });
    const bad: PlanarChain = { ...bascule(300, ROPE), legs: [{ ...bascule(300, ROPE).legs![0]!, over: { link: "pier", center: [C[0], C[1]], radius: 0, turn: "ccw" } }] };
    expect(checkChainWitness(bad, { from: 0, to: 80 }, p.segments)).toEqual({ ok: false, segment: -1, reason: "bad-input" });
    expect(certifyChain(bad, { from: 0, to: 80, start: bStart })).toMatchObject({ state: "not-proven", reason: "not-square" });
  });
});

// 2. A running block (2:1): a sheave of radius 150 on the hanging block, rope dead-ended at the
// grid at (−150, 10000), down the block's left side, under it (ccw), and up at a slant to a hand
// point on a carriage running on a vertical rail at x = 2000 (the driver). Synthetic.
const R = 150, H = 10000, XB = 2000;
/** Rope length with the block at y and the hand point at yB: drop on the left, wrap from π to the touch toward B. */
const blockRope = (y: number, yB: number) => {
  const Cb = [0, y], B = [XB, yB];
  const leave = ang(B, Cb) - Math.acos(R / Math.hypot(XB, yB - y));
  const wrap = ((leave - Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
  return (H - y) + R * wrap + tan(B, Cb, R);
};
const blockAt = (yB: number, rope: number) => {
  let lo = -2000, hi = H - 1000;
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (blockRope(m, yB) > rope) lo = m; else hi = m; }
  return lo;
};
const BROPE = blockRope(3000, 2000);
function block(): PlanarChain {
  return {
    ground: "grid", driver: "hand",
    links: [{ id: "grid" }, { id: "block" }, { id: "carriage" }],
    joints: [
      { id: "fall", kind: "P", a: "grid", b: "block", line: { at: [0, 0], dir: [0, 1] }, point: [0, 0], stops: { min: 0 } },
      { id: "hand", kind: "P", a: "grid", b: "carriage", line: { at: [XB, 0], dir: [0, 1] }, point: [0, 0] },
    ],
    legs: [{ id: "rope", a: "grid", at: [-R, H], b: "carriage", to: [0, 0], over: { link: "block", center: [0, 0], radius: R, turn: "ccw" } }],
    couplings: [{ id: "line", terms: [{ joint: "rope", ratio: 1 }], offset: BROPE, taut: { hangsOn: "fall" } }],
  };
}
const kStart = { block: { x: 0, y: 3000, deg: 0 }, carriage: { x: XB, y: 2000, deg: 0 } };

describe("a running block with a sheave on the moving body", () => {
  it("hauls the hand point from 2000 to 6000: the block's height at the end matches the closed form", () => {
    const ch = block(), p = certifyChain(ch, { from: 2000, to: 6000, start: kStart });
    expect(p.state).toBe("certified");
    const end = p.segments.at(-1)!;
    expect(contains(end.joints.fall!, blockAt(6000, BROPE), 1e-6)).toBe(true);
    // The root at 6000 (the block's y is u[1]): within a micrometre of the by-hand height.
    expect(contains(end.end[1]!, blockAt(6000, BROPE), 1e-6)).toBe(true);
    expect(end.end[1]![1] - end.end[1]![0]).toBeLessThan(1e-5);
    // Raising the hand point lengthens its slant leg, so the block rises.
    expect(blockAt(6000, BROPE)).toBeGreaterThan(3000);
    expect(checkChainWitness(ch, { from: 2000, to: 6000 }, p.segments)).toMatchObject({ ok: true, to: 6000 });
  });
});
