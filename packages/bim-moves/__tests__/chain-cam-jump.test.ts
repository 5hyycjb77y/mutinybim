/** @jest-environment node */
import { certifyChain, type CamHold, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";

// The eccentric cam of chain-cam-hold (pitch circle R about (E, 0), turning about the origin) with a
// radial roller follower on the vertical slide x = 0, now spun at ω. Its lift
//   y(θ) = E·sin θ + √(R² − E²·cos² θ)   (y″ below, by hand)
// and at the top (θ = 90°) y″ = −E·(1 + E/R). Held by a constant force F (a zero-rate spring) and its
// weight m·g, along the slide: m·ÿ = N − F − m·g with ÿ = y″·ω². The roller stays on while
// F + m·g + m·y″·ω² > 0; −y″ is largest at the top, so it jumps first there, at
//   ω_jump = √((F + m·g) / (m·E·(1 + E/R)))   (rad/s).
// Units: kg, mm, s; forces in kg·mm/s² (mN).
const R = 20, E = 5, G = 9810, M = 0.05, F = 1000;
const OMEGA_JUMP = Math.sqrt((F + M * G) / (M * E * (1 + E / R))) * 180 / Math.PI; // °/s
const S = (t: number) => Math.sqrt(R * R - E * E * Math.cos(t) ** 2);
const y = (t: number) => E * Math.sin(t) + S(t);
// y″ by its exact derivative: y′ = E cos t + E² sin t cos t / S, so
// y″ = −E sin t + E²·cos 2t / S − (E² sin t cos t)² / S³.
const y2 = (t: number) => -E * Math.sin(t) + (E * E * Math.cos(2 * t)) / S(t) - (E * E * Math.sin(t) * Math.cos(t)) ** 2 / S(t) ** 3;
const camChain = (speed: CamHold["speed"]): PlanarChain => ({
  ground: "frame", driver: "spin", links: [{ id: "frame" }, { id: "cam" }, { id: "follower" }],
  joints: [
    { id: "spin", kind: "R", a: "frame", b: "cam", at: { a: [0, 0], b: [0, 0] } },
    { id: "guide", kind: "P", a: "frame", b: "follower", line: { at: [0, 0], dir: [0, 1] }, point: [0, 0] },
    { id: "roll", kind: "C", a: "cam", b: "follower", closed: true, closure: "force", point: [0, 0],
      path: [{ kind: "arc", center: [E, 0], radius: R, startDeg: 0, sweepDeg: 180 }, { kind: "arc", center: [E, 0], radius: R, startDeg: 180, sweepDeg: 180 }],
      hold: { cam: "left", on: "guide", spring: { rate: 0, preload: F, at: [0, 0], dir: [0, -1] }, weight: { mass: M, centre: [0, 0] }, g: G, ...(speed ? { speed } : {}) } },
  ],
});
const start = (deg: number) => ({ cam: { x: 0, y: 0, deg }, follower: { x: 0, y: y((deg * Math.PI) / 180), deg: 0 } });

describe("cam jump: the follower's inertia at speed", () => {
  it("closed form: −y″ peaks at the top, E·(1 + E/R)", () => {
    let worst = 0, at = 0;
    for (let d = 0; d < 360; d += 0.01) { const v = -y2((d * Math.PI) / 180); if (v > worst) { worst = v; at = d; } }
    expect(Math.abs(at - 90)).toBeLessThan(0.02);
    expect(worst).toBeCloseTo(E * (1 + E / R), 9);
  });

  it("just under ω_jump the roller stays on a whole turn; the checker agrees", () => {
    const ch = camChain({ omega: 0.99 * OMEGA_JUMP });
    const p = certifyChain(ch, { from: 100, to: 460, start: start(100), maxStep: 2 });
    expect(p.state).toBe("certified");
    expect(checkChainWitness(ch, { from: 100, to: 460 }, p.segments)).toMatchObject({ ok: true, to: 460 });
  });

  it("over ω_jump it jumps first where m·y″·ω² beats F + m·g, just before the top; the halt brackets it", () => {
    const w = 1.05 * OMEGA_JUMP, wr = (w * Math.PI) / 180;
    // The first θ in (0°, 90°) where F + m·g + m·y″·ω² reaches 0, by bisection.
    const f = (d: number) => F + M * G + M * y2((d * Math.PI) / 180) * wr * wr;
    let lo = 0, hi = 90;
    for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
    const ch = camChain({ omega: [w, w] });
    const r = certifyChain(ch, { from: 0, to: 180, start: start(0), maxStep: 2, minStep: 1e-4 });
    expect(r).toMatchObject({ state: "not-proven", reason: "cam-jump" });
    if (r.state !== "not-proven") throw new Error("certified");
    expect(r.certifiedTo).toBeLessThanOrEqual(lo);
    expect(r.certifiedTo).toBeGreaterThan(lo - 0.01);
    // A hold with neither maxSpeed nor speed is refused; the quasi-static hold of the same cam is
    // certified: the jump is the speed's, not the spring's.
    expect(certifyChain(camChain(undefined), { from: 0, to: 180, start: start(0), maxStep: 2 })).toMatchObject({ state: "not-proven", reason: "force-closed-contact" });
    expect(certifyChain({ ...ch, joints: ch.joints.map((j) => (j.kind === "C" ? { ...j, hold: { ...j.hold!, speed: undefined, maxSpeed: 1 } } : j)) }, { from: 0, to: 180, start: start(0), maxStep: 2 }).state).toBe("certified");
  });

  it("the checker refuses a slow cam's proof read at a fast ω (fault jump)", () => {
    const slow = camChain({ omega: 0.5 * OMEGA_JUMP }), p = certifyChain(slow, { from: 0, to: 180, start: start(0), maxStep: 2 });
    expect(p.state).toBe("certified");
    expect(checkChainWitness(camChain({ omega: 1.5 * OMEGA_JUMP }), { from: 0, to: 180 }, p.segments)).toMatchObject({ ok: false, reason: "jump" });
  });

  it("angular acceleration counts: spinning up hard at ω under ω_jump still jumps where q′·α adds", () => {
    const ch = camChain({ omega: 0.9 * OMEGA_JUMP, alpha: [-1e6, 1e6] });
    expect(certifyChain(ch, { from: 0, to: 180, start: start(0), maxStep: 2 })).toMatchObject({ state: "not-proven", reason: "cam-jump" });
  });

  it("a speed needs a slide follower and a mass", () => {
    const ch = camChain({ omega: 10 });
    const noMass: PlanarChain = { ...ch, joints: ch.joints.map((j) => (j.kind === "C" ? { ...j, hold: { ...j.hold!, weight: undefined, spring: { rate: 0, preload: F, at: [0, 0], dir: [0, -1] } } } : j)) };
    expect(certifyChain(noMass, { from: 0, to: 10, start: start(0) })).toMatchObject({ state: "not-proven", reason: "force-closed-contact" });
  });
});
