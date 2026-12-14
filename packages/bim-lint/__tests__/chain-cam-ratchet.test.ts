/** @jest-environment node */
import { camReengages, certifyChain, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";
import { certifyHandover } from "../src/geometry/mode-handover";

// A ratchet wheel of 12 teeth turns clockwise under a spring-loaded pawl. Tooth k's ramp is a line
// in the wheel's frame from its root (radius 40, at 30k°) to its tip (radius 48, at 30k + 30°), then a
// radial drop back to the next root. The pawl is hinged on the ground at H = (−30, 44); its tip, 30
// out on its own x axis, rides each ramp: one contact mode per tooth, force-closed by a spring
// pushing the tip down (preload, along the pawl's −y). Synthetic, mm and N.
// Closed form: the tip leaves tooth k where the wheel's tip circle (48) meets the pawl's tip circle
// |p − H| = 30, at world angle ψ = atan2(Hy, Hx) − acos((48² + |H|² − 30²)/(2·48·|H|)), so the
// clicks are at θ_k = ψ − 30 − 30k: one a pitch apart.
const H = [-30, 44] as const, L = 30, R1 = 40, R2 = 48, PITCH = 30;
const hl = Math.hypot(H[0], H[1]);
const PSI = (Math.atan2(H[1], H[0]) - Math.acos((R2 * R2 + hl * hl - L * L) / (2 * R2 * hl))) * 180 / Math.PI;
const click = (k: number) => PSI - PITCH - PITCH * k;
const pol = (r: number, deg: number): [number, number] => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)];
const tooth = (k: number, preload = 5): PlanarChain => ({
  ground: "frame", driver: "spin", links: [{ id: "frame" }, { id: "wheel" }, { id: "pawl" }],
  joints: [
    { id: "spin", kind: "R", a: "frame", b: "wheel", at: { a: [0, 0], b: [0, 0] } },
    { id: "pivot", kind: "R", a: "frame", b: "pawl", at: { a: [H[0], H[1]], b: [0, 0] } },
    { id: "click", kind: "C", a: "wheel", b: "pawl", closure: "force", point: [L, 0],
      path: [{ kind: "line", from: pol(R1, PITCH * k), to: pol(R2, PITCH * k + PITCH) }],
      hold: { cam: "left", on: "pivot", spring: { rate: 0.05, preload, at: [L, 0], dir: [0, -1] }, maxSpeed: 90 } },
  ],
});
// The pawl's angle with its tip at world point p.
const pawlDeg = (p: readonly [number, number]) => (Math.atan2(p[1] - H[1], p[0] - H[0]) * 180) / Math.PI;
// Where the tip lands on tooth k at wheel angle θ: the ramp (in the world) met by the tip circle, by bisection.
const landing = (k: number, theta: number) => {
  const a = pol(R1, PITCH * k + theta), b = pol(R2, PITCH * k + PITCH + theta);
  const f = (t: number) => Math.hypot(a[0] + t * (b[0] - a[0]) - H[0], a[1] + t * (b[1] - a[1]) - H[1]) - L;
  let lo = 0, hi = 1;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (Math.sign(f(m)) === Math.sign(f(lo))) lo = m; else hi = m; }
  return [a[0] + lo * (b[0] - a[0]), a[1] + lo * (b[1] - a[1])] as const;
};
// An interval proof can't reach the ramp's very end, so each mode stops EPS before its click (the
// hand-over covers the rest).
const EPS = 0.02;
const run = (k: number) => {
  const from = click(k - 1) + EPS, to = click(k) + EPS;
  return { from, to, maxStep: 2, start: { wheel: { x: 0, y: 0, deg: from }, pawl: { x: H[0], y: H[1], deg: pawlDeg(landing(k, from)) } } };
};

describe("ratchet and pawl: planned contact breaks between force-closed modes", () => {
  it("each tooth is a mode the spring holds; the run ends at the closed-form click, and the checker agrees", () => {
    for (const k of [1, 2, 3]) {
      const p = certifyChain(tooth(k), run(k));
      expect(p.state).toBe("certified");
      expect(checkChainWitness(tooth(k), { from: run(k).from, to: run(k).to }, p.segments)).toMatchObject({ ok: true });
      // Past the click the tip runs off its ramp: the run halts there, bracketing the closed form.
      const past = certifyChain(tooth(k), { ...run(k), to: click(k) - 0.5, minStep: 1e-4 });
      expect(past).toMatchObject({ state: "not-proven", reason: "off-track" });
      if (past.state !== "not-proven") throw new Error("certified");
      expect(past.certifiedTo).toBeGreaterThanOrEqual(click(k));
      expect(past.certifiedTo).toBeLessThan(click(k) + 0.01);
    }
  });

  it("each click hands over to the next tooth: the spring drives the pawl down the drop, and it lands within the drop's reach", () => {
    for (const k of [1, 2]) {
      const tipQ = pawlDeg(pol(R2, PSI)), landQ = pawlDeg(landing(k + 1, click(k) + EPS));
      expect(tipQ).toBeGreaterThan(landQ);
      expect(camReengages(tooth(k + 1), "click", tipQ, landQ)).toMatchObject({ driven: true });
      const h = certifyHandover({ chain: tooth(k), run: run(k), at: click(k) + EPS }, { chain: tooth(k + 1), run: run(k + 1), at: click(k) + EPS }, { pawl: L, wheel: R2 }, 9);
      expect(h).toMatchObject({ ok: true });
      // The drop is the tip's chord from tooth k's tip to tooth k + 1's ramp: about R2 − R1.
      expect(h.gapMm).toBeGreaterThan(7);
    }
  });

  it("a spring that pulls the pawl up neither holds it on a tooth nor drives the click", () => {
    expect(certifyChain(tooth(1, -5), run(1))).toMatchObject({ state: "not-proven", reason: "cam-lift-off" });
    const tipQ = pawlDeg(pol(R2, PSI)), landQ = pawlDeg(landing(2, click(1)));
    expect(camReengages(tooth(2, -5), "click", tipQ, landQ)).toMatchObject({ driven: false });
    expect(camReengages(tooth(2), "spin", tipQ, landQ)).toBeNull();
  });
});
