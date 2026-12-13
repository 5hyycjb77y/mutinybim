/** @jest-environment node */
import { certifyChain, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";

// A bascule leaf raised by its own counterweight rope. The leaf (6000 mm) hinges at the
// origin; a rope runs from its tip over a sheave at P and hangs a counterweight on a vertical
// slide under P. As the leaf rises the tip nears P, so the counterweight drops. Synthetic.
const A = 6000, P = [-1500, 7000] as const, Y0 = 5000;
const leg1 = (deg: number) => Math.hypot(A * Math.cos(deg * Math.PI / 180) - P[0], A * Math.sin(deg * Math.PI / 180) - P[1]);
const ROPE = leg1(0) + (P[1] - Y0);
const weightY = (deg: number) => P[1] - (ROPE - leg1(deg));
function bridge(pitFloor: number, taut = true): PlanarChain {
  return {
    ground: "pier", driver: "hinge",
    links: [{ id: "pier" }, { id: "leaf" }, { id: "weight" }],
    joints: [
      { id: "hinge", kind: "R", a: "pier", b: "leaf", at: { a: [0, 0], b: [0, 0] } },
      { id: "guide", kind: "P", a: "pier", b: "weight", line: { at: [P[0], 0], dir: [0, 1] }, point: [0, 0], stops: { min: pitFloor } },
    ],
    legs: [
      { id: "toSheave", a: "leaf", at: [A, 0], b: "pier", to: [P[0], P[1]] },
      { id: "drop", a: "pier", at: [P[0], P[1]], b: "weight", to: [0, 0] },
    ],
    couplings: [{ id: "rope", terms: [{ joint: "toSheave", ratio: 1 }, { joint: "drop", ratio: 1 }], offset: ROPE, ...(taut ? { taut: { hangsOn: "guide" } } : {}) }],
  };
}
const start = { leaf: { x: 0, y: 0, deg: 0 }, weight: { x: P[0], y: Y0, deg: 0 } };
const contains = (iv: readonly [number, number], x: number, tol = 1e-6) => iv[0] - tol <= x && x <= iv[1] + tol;

describe("a rope with a hanging counterweight", () => {
  it("raises the leaf to 80° while the weight hangs clear of a deep pit: certified, and the checker agrees", () => {
    const ch = bridge(-3000), p = certifyChain(ch, { from: 0, to: 80, start });
    expect(p.state).toBe("certified");
    const end = p.segments.at(-1)!;
    expect(contains(end.joints.guide!, weightY(80))).toBe(true);
    expect(contains(end.legs!.toSheave!, leg1(80))).toBe(true);
    expect(checkChainWitness(ch, { from: 0, to: 80 }, p.segments)).toMatchObject({ ok: true, to: 80 });
  });

  it("halts where the weight may land on a shallow pit floor: the rope may go slack (never Blocked)", () => {
    // The weight reaches −2000 when leg1 = ROPE − 9000; find that angle by bisection.
    let lo = 0, hi = 80;
    for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (weightY(m) > -2000) lo = m; else hi = m; }
    const ch = bridge(-2000), p = certifyChain(ch, { from: 0, to: 80, start });
    expect(p).toMatchObject({ state: "not-proven", reason: "wrap-slack-at-stop" });
    if (p.state !== "not-proven") throw new Error();
    expect(p.certifiedTo).toBeLessThanOrEqual(lo);
    expect(p.certifiedTo).toBeGreaterThan(lo - 0.01);
    expect(checkChainWitness(ch, { from: 0, to: 80 }, p.segments)).toMatchObject({ ok: true });
  });

  it("a rope that names no hanging body is refused: tension undeclared", () => {
    expect(certifyChain(bridge(-3000, false), { from: 0, to: 80, start })).toMatchObject({ state: "not-proven", reason: "wrap-tension-undeclared" });
    const noStop: PlanarChain = { ...bridge(-3000), joints: bridge(-3000).joints.map((j) => (j.id === "guide" ? { ...j, stops: {} } : j)) };
    expect(certifyChain(noStop, { from: 0, to: 80, start })).toMatchObject({ reason: "wrap-tension-undeclared" });
  });

  it("the checker refuses the proof against a longer rope or an undeclared one", () => {
    const ch = bridge(-3000), p = certifyChain(ch, { from: 0, to: 80, start });
    const longer: PlanarChain = { ...ch, couplings: [{ ...ch.couplings![0]!, offset: ROPE + 1 }] };
    expect(checkChainWitness(longer, { from: 0, to: 80 }, p.segments)).toMatchObject({ ok: false });
    expect(checkChainWitness(bridge(-3000, false), { from: 0, to: 80 }, p.segments)).toEqual({ ok: false, segment: -1, reason: "bad-input" });
  });
});
