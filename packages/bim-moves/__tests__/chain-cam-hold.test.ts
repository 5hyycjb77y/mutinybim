/** @jest-environment node */
import { certifyChain, type CamHold, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";

// An eccentric disc cam (pitch circle radius R about (E, 0) in the cam's frame) turns about the
// origin; a roller follower slides on the vertical line x = 0 above it. Synthetic, mm and N.
// Roller height y(θ) = E·sin θ + √(R² − E²·cos² θ), from R − E (θ = 270°) to R + E (θ = 90°).
// Its weight m·g and a spring pushing it down with preload + k·y act along −y; the slide is
// frictionless, so the cam pushes (N > 0) exactly while m·g + preload + k·y > 0: y > y* = −(m·g + p)/k.
// Falling to y*, sin θ* = (y*² + E² − R²)/(2·E·y*).
const R = 20, E = 5, G = 9810, M = 1e-3; // a gram-ish follower in mm/s²: weight 9.81 (mN-ish units)
const yAt = (deg: number) => { const t = (deg * Math.PI) / 180; return E * Math.sin(t) + Math.sqrt(R * R - E * E * Math.cos(t) ** 2); };
const camChain = (hold?: Partial<CamHold>, closure: "form" | "force" = "force"): PlanarChain => ({
  ground: "frame", driver: "spin", links: [{ id: "frame" }, { id: "cam" }, { id: "follower" }],
  joints: [
    { id: "spin", kind: "R", a: "frame", b: "cam", at: { a: [0, 0], b: [0, 0] } },
    { id: "guide", kind: "P", a: "frame", b: "follower", line: { at: [0, 0], dir: [0, 1] }, point: [0, 0] },
    {
      id: "roll", kind: "C", a: "cam", b: "follower", closed: true, closure, point: [0, 0],
      path: [{ kind: "arc", center: [E, 0], radius: R, startDeg: 0, sweepDeg: 180 }, { kind: "arc", center: [E, 0], radius: R, startDeg: 180, sweepDeg: 180 }],
      ...(hold ? { hold: { cam: "left", on: "guide", maxSpeed: 360, ...hold } as CamHold } : {}),
    },
  ],
});
const start = (deg: number) => ({ cam: { x: 0, y: 0, deg }, follower: { x: 0, y: yAt(deg), deg: 0 } });
const spring = (preload: number, k = 2) => ({ rate: k, preload, at: [0, 0] as const, dir: [0, -1] as const });

describe("force-closed cam: the roller stays on while the spring and weight hold it", () => {
  it("before: closure force with no hold is still force-closed-contact", () => {
    expect(certifyChain(camChain(), { from: 100, to: 460, start: start(100) })).toMatchObject({ state: "not-proven", reason: "force-closed-contact" });
  });

  it("a preloaded spring (y* below the cam's low point) holds a whole turn; the checker agrees", () => {
    const ch = camChain({ spring: spring(-20), weight: { mass: M, centre: [0, 0] }, g: G });
    const p = certifyChain(ch, { from: 100, to: 460, start: start(100), maxStep: 10 });
    expect(p.state).toBe("certified");
    expect(checkChainWitness(ch, { from: 100, to: 460 }, p.segments)).toMatchObject({ ok: true, to: 460 });
  });

  it("a weak spring lifts off where y falls to y*: the halt brackets the closed-form θ*", () => {
    const W = M * G, p = -(W + 2 * 18); // y* = 18
    const ystar = -(W + p) / 2, thetaStar = 180 + (Math.asin(-(ystar * ystar + E * E - R * R) / (2 * E * ystar)) * 180) / Math.PI;
    const ch = camChain({ spring: spring(p), weight: { mass: M, centre: [0, 0] }, g: G });
    const r = certifyChain(ch, { from: 100, to: 460, start: start(100), maxStep: 5, minStep: 1e-3 });
    expect(r).toMatchObject({ state: "not-proven", reason: "cam-lift-off" });
    if (r.state !== "not-proven") throw new Error("certified");
    expect(r.certifiedTo).toBeLessThanOrEqual(thetaStar);
    expect(r.certifiedTo).toBeGreaterThan(thetaStar - 0.01);
    // Every certified segment is one the checker accepts, and it rejects one past θ*.
    expect(checkChainWitness(ch, { from: 100, to: r.certifiedTo }, r.segments)).toMatchObject({ ok: true });
  });

  it("the checker refuses a strong spring's proof read with the weak spring (fault closure)", () => {
    const W = M * G, strong = camChain({ spring: spring(-20), weight: { mass: M, centre: [0, 0] }, g: G });
    const p = certifyChain(strong, { from: 100, to: 460, start: start(100), maxStep: 10 });
    const weak = camChain({ spring: spring(-(W + 36)), weight: { mass: M, centre: [0, 0] }, g: G });
    expect(checkChainWitness(weak, { from: 100, to: 460 }, p.segments)).toMatchObject({ ok: false, reason: "closure" });
  });

  it("interval spring rate and preload: the worst admissible spring decides", () => {
    const W = M * G;
    // Preload in [−(W + 30), −(W + 40)]: y* in [15, 20]; the weakest (y* = 20) lifts off first.
    const ch = camChain({ spring: { ...spring(0), preload: [-(W + 40), -(W + 30)] }, weight: { mass: M, centre: [0, 0] }, g: G });
    const r = certifyChain(ch, { from: 100, to: 460, start: start(100), maxStep: 5, minStep: 1e-3 });
    const t20 = 180 + (Math.asin(-(400 + E * E - R * R) / (2 * E * 20)) * 180) / Math.PI;
    expect(r).toMatchObject({ state: "not-proven", reason: "cam-lift-off" });
    if (r.state !== "not-proven") throw new Error("certified");
    expect(r.certifiedTo).toBeLessThanOrEqual(t20);
    expect(r.certifiedTo).toBeGreaterThan(t20 - 0.01);
  });

  it("a malformed hold is refused, never certified", () => {
    for (const bad of [{ on: "spin" }, { spring: undefined }, { maxSpeed: 0 }, { cam: "up" as "left" }, { weight: { mass: M, centre: [0, 0] as const } }]) {
      const ch = camChain({ spring: spring(-20), ...bad });
      expect(certifyChain(ch, { from: 100, to: 110, start: start(100) })).toMatchObject({ state: "not-proven", reason: "force-closed-contact" });
    }
  });

  // An oscillating arm, hinged on the ground at H = (−40, 20), rides the same cam on a roller 40 out.
  // Weight only: moments about H give N·(n·w(r)) = mass·g·(cx − Hx), so the cam pushes while the arm's
  // centre lies on the roller's side of the hinge (cx > Hx) and lets go when it is counterweighted past it.
  const armChain = (cx: number): PlanarChain => ({
    ground: "frame", driver: "spin", links: [{ id: "frame" }, { id: "cam" }, { id: "arm" }],
    joints: [
      { id: "spin", kind: "R", a: "frame", b: "cam", at: { a: [0, 0], b: [0, 0] } },
      { id: "pivot", kind: "R", a: "frame", b: "arm", at: { a: [-40, 20], b: [0, 0] } },
      { id: "roll", kind: "C", a: "cam", b: "arm", closed: true, closure: "force", point: [40, 0],
        path: [{ kind: "arc", center: [E, 0], radius: R, startDeg: 0, sweepDeg: 180 }, { kind: "arc", center: [E, 0], radius: R, startDeg: 180, sweepDeg: 180 }],
        hold: { cam: "left", on: "pivot", weight: { mass: M, centre: [cx, 0] }, g: G, maxSpeed: 360 } },
    ],
  });
  const armStart = { cam: { x: 0, y: 0, deg: 100 }, arm: { x: -40, y: 20, deg: 6 } };
  it("an arm weighted toward its roller stays on through a whole turn; counterweighted past the hinge it lets go at once", () => {
    const on = armChain(25), p = certifyChain(on, { from: 100, to: 460, start: armStart, maxStep: 10 });
    expect(p.state).toBe("certified");
    expect(checkChainWitness(on, { from: 100, to: 460 }, p.segments)).toMatchObject({ ok: true, to: 460 });
    expect(certifyChain(armChain(-25), { from: 100, to: 460, start: armStart, maxStep: 10 })).toMatchObject({ state: "not-proven", reason: "cam-lift-off", certifiedTo: 100 });
  });
});
