/** @jest-environment node */
import { certifyChain, type ChainSheave, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";

// Closed forms by hand, in rope directions (asin of the radius offset), not the solver's
// half-angle atan form. Two sheaves at the same height H, centres W apart. Synthetic.
const contains = (iv: readonly [number, number], x: number, tol = 1e-6) => iv[0] - tol <= x && x <= iv[1] + tol;
const H = 5000, W = 3000;

/** Two sheaves turned the same way (cw): rope up the left side of sheave 1 (radius r1), across the
 * top on the outer tangent, down the right side of sheave 2 (r2). The tangent rises at δ = asin((r2 − r1)/W):
 * wraps π/2 − δ and π/2 + δ, tangent √(W² − (r2 − r1)²). */
const openRope = (yA: number, yB: number, r1: number, r2: number) => {
  const d = Math.asin((r2 - r1) / W);
  return (H - yA) + r1 * (Math.PI / 2 - d) + Math.sqrt(W * W - (r2 - r1) ** 2) + r2 * (Math.PI / 2 + d) + (H - yB);
};
/** Crossed (cw then ccw): up the left of 1, over its top, down across to the bottom of 2, round it and up
 * its right side. The crossed tangent falls at δ = asin((r1 + r2)/W): wraps π/2 + δ each, tangent √(W² − (r1 + r2)²). */
const crossRope = (yA: number, yB: number, r1: number, r2: number) => {
  const d = Math.asin((r1 + r2) / W);
  return (H - yA) + (r1 + r2) * (Math.PI / 2 + d) + Math.sqrt(W * W - (r1 + r2) ** 2) + (yB - H);
};

const sheave = (x: number, r: number, turn: "cw" | "ccw"): ChainSheave => ({ link: "frame", center: [x, H], radius: r, turn });
/** A hand carriage on a vertical rail at x = hx (the driver) and a weight hanging on a rail at x = wx (stop at 0). */
function rig(hx: number, wx: number, over: ChainSheave | readonly ChainSheave[], length: number, handIsA: boolean): PlanarChain {
  return {
    ground: "frame", driver: "hand",
    links: [{ id: "frame" }, { id: "hand" }, { id: "weight" }],
    joints: [
      { id: "hand", kind: "P", a: "frame", b: "hand", line: { at: [hx, 0], dir: [0, 1] }, point: [0, 0] },
      { id: "fall", kind: "P", a: "frame", b: "weight", line: { at: [wx, 0], dir: [0, 1] }, point: [0, 0], stops: { min: 0 } },
    ],
    legs: [handIsA
      ? { id: "rope", a: "hand", at: [0, 0], b: "weight", to: [0, 0], over }
      : { id: "rope", a: "weight", at: [0, 0], b: "hand", to: [0, 0], over }],
    couplings: [{ id: "line", terms: [{ joint: "rope", ratio: 1 }], offset: length, taut: { hangsOn: "fall" } }],
  };
}
// u: hand (0..2), weight (3..5): the weight's height is u[4].

describe("a rope over several sheaves in a row", () => {
  it("two sheaves turned the same way (outer tangent, radii 200 and 350): the weight's height matches the closed form; the checker agrees", () => {
    const r1 = 200, r2 = 350, L = openRope(3000, 1000, r1, r2);
    const ch = rig(-r1, W + r2, [sheave(0, r1, "cw"), sheave(W, r2, "cw")], L, true);
    const p = certifyChain(ch, { from: 3000, to: 1000, start: { hand: { x: -r1, y: 3000, deg: 0 }, weight: { x: W + r2, y: 1000, deg: 0 } } });
    expect(p.state).toBe("certified");
    // By hand: pulling the hand down 2000 raises the weight 2000 (both drops vertical).
    const end = p.segments.at(-1)!;
    expect(contains(end.end[4]!, 3000)).toBe(true);
    expect(end.end[4]![1] - end.end[4]![0]).toBeLessThan(1e-5);
    expect(contains(end.legs!.rope!, L, 1e-6)).toBe(true);
    expect(checkChainWitness(ch, { from: 3000, to: 1000 }, p.segments)).toMatchObject({ ok: true, to: 1000 });
  });

  it("crossed (cw then ccw, an S-wrap): the weight follows the crossed-tangent closed form", () => {
    const r1 = 200, r2 = 300, L = crossRope(2000, H + 500, r1, r2);
    const ch = rig(W + r2, -r1, [sheave(0, r1, "cw"), sheave(W, r2, "ccw")], L, false);
    const p = certifyChain(ch, { from: H + 500, to: H + 2500, start: { hand: { x: W + r2, y: H + 500, deg: 0 }, weight: { x: -r1, y: 2000, deg: 0 } } });
    expect(p.state).toBe("certified");
    // Hauling the hand up 2000 lifts the weight 2000; check against the closed form at the end.
    const yA = H + (r1 + r2) * (Math.PI / 2 + Math.asin((r1 + r2) / W)) + Math.sqrt(W * W - (r1 + r2) ** 2) + (H + 2500 - H) - L;
    expect(yA).toBeCloseTo(4000, 6);
    expect(contains(p.segments.at(-1)!.end[4]!, yA)).toBe(true);
    const ok = checkChainWitness(ch, { from: H + 500, to: H + 2500 }, p.segments);
    expect(ok).toMatchObject({ ok: true });
    // The proof is the crossed rope's: the checker refuses it for an open (cw, cw) reeving.
    const open = rig(W + r2, -r1, [sheave(0, r1, "cw"), sheave(W, r2, "cw")], L, false);
    expect(checkChainWitness(open, { from: H + 500, to: H + 2500 }, p.segments)).toMatchObject({ ok: false });
  });

  it("halts wrap-off-sheave just before the rope lifts off the first sheave (closed form: the hand at H + r)", () => {
    const r = 250, hx = -3000, y0 = H - 2000;
    // Rope from the hand at (−3000, y0) to sheave 1's left-hand tangent, over both, down to the weight.
    const tA = Math.sqrt((0 - hx) ** 2 + (H - y0) ** 2 - r * r);
    const touch = Math.atan2(y0 - H, hx) - Math.acos(r / Math.hypot(hx, y0 - H)) + 2 * Math.PI; // cw arrival
    const L = tA + r * (touch - Math.PI / 2) + W + r * Math.PI / 2 + (H - 2000);
    const ch = rig(hx, W + r, [sheave(0, r, "cw"), sheave(W, r, "cw")], L, true);
    const p = certifyChain(ch, { from: y0, to: H + 1000, start: { hand: { x: hx, y: y0, deg: 0 }, weight: { x: W + r, y: 2000, deg: 0 } } });
    expect(p).toMatchObject({ state: "not-proven", reason: "wrap-off-sheave" });
    if (p.state !== "not-proven") return;
    expect(p.certifiedTo).toBeLessThan(H + r);
    expect(p.certifiedTo).toBeGreaterThan(H + r - 5);
    expect(checkChainWitness(ch, { from: y0, to: p.certifiedTo }, p.segments)).toMatchObject({ ok: true });
  });

  it("a list of one sheave is the single sheave: the same roots within the enclosures", () => {
    const r1 = 200, r2 = 350;
    const start = { hand: { x: -r1, y: 3000, deg: 0 }, weight: { x: W + r2, y: 1000, deg: 0 } };
    // One sheave: the rope from the hand over sheave 1 straight to the weight's hitch (not vertical).
    const one = sheave(0, r1, "cw"), CB = [W + r2, 1000 - H] as const, dB = Math.hypot(CB[0], CB[1]);
    const Lone = (H - 3000) + r1 * (Math.PI - (Math.atan2(CB[1], CB[0]) + Math.acos(r1 / dB))) + Math.sqrt(dB * dB - r1 * r1);
    const a = certifyChain(rig(-r1, W + r2, one, Lone, true), { from: 3000, to: 2000, start });
    const b = certifyChain(rig(-r1, W + r2, [one], Lone, true), { from: 3000, to: 2000, start });
    expect(a.state).toBe("certified");
    expect(b.state).toBe("certified");
    const ea = a.segments.at(-1)!.end[4]!, eb = b.segments.at(-1)!.end[4]!;
    expect(Math.max(ea[0], eb[0]) <= Math.min(ea[1], eb[1])).toBe(true);
    expect(checkChainWitness(rig(-r1, W + r2, [one], Lone, true), { from: 3000, to: 2000 }, b.segments)).toMatchObject({ ok: true });
  });

  it("refuses an empty list, and a sheave in the list without a radius, as bad input", () => {
    const r1 = 200, r2 = 350, L = openRope(3000, 1000, r1, r2);
    const start = { hand: { x: -r1, y: 3000, deg: 0 }, weight: { x: W + r2, y: 1000, deg: 0 } };
    expect(certifyChain(rig(-r1, W + r2, [], L, true), { from: 3000, to: 1000, start })).toMatchObject({ state: "not-proven", reason: "not-square" });
    const bad = rig(-r1, W + r2, [sheave(0, r1, "cw"), { ...sheave(W, r2, "cw"), radius: 0 }], L, true);
    expect(certifyChain(bad, { from: 3000, to: 1000, start })).toMatchObject({ state: "not-proven", reason: "not-square" });
    expect(checkChainWitness(bad, { from: 3000, to: 1000 }, [])).toEqual({ ok: false, segment: -1, reason: "bad-input" });
  });
});
