/** @jest-environment node */
import { certifyChain, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";
import { passFold } from "../src/geometry/chain-fold";

// A slider-crank driven from the slider: push the plunger and the crank turns, until the crank and
// link line up (x = l + r) and the plunger can go no further. That is a fold of the plunger, where
// the solver must stop. Driving the crank's knee instead passes it, and proves the turn-back.
const r = 60, l = 150;
const X = (deg: number) => { const t = (deg * Math.PI) / 180; return r * Math.cos(t) + Math.sqrt(l * l - r * r * Math.sin(t) ** 2); };
const slider = (stops?: { min?: number; max?: number }): PlanarChain => ({
  ground: "body", driver: "bar",
  links: [{ id: "body" }, { id: "crank" }, { id: "link" }, { id: "plunger" }],
  joints: [
    { id: "handle", kind: "R", a: "body", b: "crank", at: { a: [0, 0], b: [0, 0] } },
    { id: "knee", kind: "R", a: "crank", b: "link", at: { a: [r, 0], b: [0, 0] } },
    { id: "wrist", kind: "R", a: "link", b: "plunger", at: { a: [l, 0], b: [0, 0] } },
    { id: "bar", kind: "P", a: "body", b: "plunger", line: { at: [0, 0], dir: [1, 0] }, point: [0, 0], ...(stops ? { stops } : {}) },
  ],
});
const start = (deg: number) => {
  const t = (deg * Math.PI) / 180, kx = r * Math.cos(t), ky = r * Math.sin(t), x = X(deg);
  return { crank: { x: 0, y: 0, deg }, link: { x: kx, y: ky, deg: (Math.atan2(-ky, x - kx) * 180) / Math.PI }, plunger: { x, y: 0, deg: 0 } };
};

describe("driving through a fold by another joint", () => {
  it("pushing the plunger halts short of l + r; the swap proves the plunger turns back at exactly 210", () => {
    const run = { from: X(60), to: 215, start: start(60) }, p = certifyChain(slider(), run);
    expect(p).toMatchObject({ state: "not-proven", reason: "bind-or-unresolved" });
    const f = passFold(slider(), run, p)!;
    expect(f).not.toBeNull();
    expect(f.kind).toBe("peak");
    expect(f.via).not.toBe("bar");
    expect(f.limit[0]).toBeLessThanOrEqual(l + r + 1e-9);
    expect(f.limit[1]).toBeGreaterThanOrEqual(l + r - 1e-9);
    expect(f.limit[1] - f.limit[0]).toBeLessThan(1e-6);
    expect(f.through.state).toBe("certified");
  });
  it("pulling it back past l − r turns back at a trough of exactly 90", () => {
    const run = { from: X(120), to: 80, start: start(120) }, f = passFold(slider(), run)!;
    expect(f.kind).toBe("trough");
    expect(f.limit[0]).toBeLessThanOrEqual(l - r + 1e-9);
    expect(f.limit[1]).toBeGreaterThanOrEqual(l - r - 1e-9);
  });
  it("the independent checker accepts the swapped run, driver and all", () => {
    const run = { from: X(60), to: 215, start: start(60) }, f = passFold(slider(), run)!;
    const from = f.through.pieces[0]!.from, to = f.through.pieces.at(-1)!.to;
    const q = certifyChain(f.chain, { from, to, start: f.through.pieces[0]!.pose });
    expect(q.state).toBe("certified");
    expect(checkChainWitness(f.chain, { from, to }, q.segments)).toMatchObject({ ok: true });
  });
  it("a run that stops for another reason (a stop on the plunger) is not a fold", () => {
    const run = { from: X(60), to: 215, start: start(60) }, p = certifyChain(slider({ max: 200 }), run);
    expect(p).toMatchObject({ state: "not-proven", reason: "end-stop" });
    expect(passFold(slider({ max: 200 }), run, p)).toBeNull();
  });
  it("a run cut short by its segment budget is not a fold, even with a fold just beyond", () => {
    const run = { from: X(60), to: 215, start: start(60), budget: 5 }, p = certifyChain(slider(), run);
    expect(p).toMatchObject({ state: "not-proven", reason: "segment-budget" });
    expect(passFold(slider(), run, p)).toBeNull();
  });
  it("a certified run needs no pass", () => {
    const run = { from: X(60), to: 200, start: start(60) };
    expect(passFold(slider(), run)).toBeNull();
  });
});
