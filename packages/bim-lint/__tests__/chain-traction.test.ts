/** @jest-environment node */
import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove } from "../src";
import { certifyChain, tractionMargins, type PlanarChain, type Ratio } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";

// A traction elevator (synthetic): a drive sheave (radius 300) at (0, H) turned by the motor, the
// car hanging on its left at x = −300, the rope over the top (cw), down to a deflector sheave
// (radius 250) at (500, H − 900) and round its right side (cw) to the counterweight at x = 750.
// The motor turns the sheave and the rope with it (no-slip row 'grip'); the rope's length is fixed.
// Closed forms by hand: the tangent from the drive to the deflector leaves at φ = ψ − asin((R − Rd)/d),
// ψ the direction from centre to centre; the drive's wrap is π/2 − φ, whatever the car's height. Each
// end's tension is m·(1 ± A) in units of g (vertical slides, rope straight up), so the margin is
// e^(μβ) / max(Tcw,max/Tcar,min, Tcar,max/Tcw,min).
const H = 8000, R = 300, DX = 500, DH = 900, RD = 250, A = 0.1;
const psi = Math.atan2(-DH, DX), dd = Math.hypot(DX, DH), phi = psi - Math.asin((R - RD) / dd);
const BETA = Math.PI / 2 - phi;
const ropeLen = (yCar: number, yCw: number) =>
  (H - yCar) + R * BETA + Math.sqrt(dd * dd - (R - RD) ** 2) + RD * (phi + Math.PI / 2) + (H - DH - yCw);
const Y_CAR = 1000, Y_CW = 5000, ROPE = ropeLen(Y_CAR, Y_CW);
const margin = (mu: number, car: [number, number], cw: [number, number], a = A) =>
  Math.exp(mu * BETA) / Math.max((cw[1] * (1 + a)) / (car[0] * (1 - a)), (car[1] * (1 + a)) / (cw[0] * (1 - a)));

function lift(mu: Ratio, car: Ratio, cw: Ratio, { cwDir = [0, 1], a = A }: { cwDir?: [number, number]; a?: number } = {}): PlanarChain {
  return {
    ground: "machine", driver: "motor",
    links: [{ id: "machine" }, { id: "drive" }, { id: "car" }, { id: "weight" }],
    joints: [
      { id: "motor", kind: "R", a: "machine", b: "drive", at: { a: [0, H], b: [0, 0] } },
      { id: "hoistway", kind: "P", a: "machine", b: "car", line: { at: [-R, 0], dir: [0, 1] }, point: [0, 0], stops: { min: 0, max: H - 1500 } },
      { id: "cwt", kind: "P", a: "machine", b: "weight", line: { at: cwDir[0] ? [DX + RD - 2000, Y_CW - 2000 * cwDir[1] / cwDir[0]] : [DX + RD, 0], dir: cwDir }, point: [0, 0], stops: { min: 0 } },
    ],
    legs: [{ id: "rope", a: "car", at: [0, 0], b: "weight", to: [0, 0], over: [
      // The groove circle stays put as the drive turns: drawn on the machine (on 'drive' the boxes grow for nothing).
      { link: "machine", center: [0, H], radius: R, turn: "cw" },
      { link: "machine", center: [DX, H - DH], radius: RD, turn: "cw" },
    ] }],
    couplings: [
      // The motor turning ccw (θ > 0) pays rope out on the car side: the car's travel + R·θ = 1000.
      { id: "grip", terms: [{ joint: "hoistway", ratio: 1 }, { joint: "motor", ratio: (R * Math.PI) / 180 }], offset: Y_CAR },
      { id: "hoist", terms: [{ joint: "rope", ratio: 1 }], offset: ROPE,
        traction: { sheave: 0, mu, a: { on: "hoistway", mass: car }, b: { on: "cwt", mass: cw }, maxAccelG: a, drive: "grip" } },
    ],
  };
}
const start = { drive: { x: 0, y: H, deg: 0 }, car: { x: -R, y: Y_CAR, deg: 0 }, weight: { x: DX + RD, y: Y_CW, deg: 0 } };
// Raise the car 1500 mm: θ = −1500/R rad.
const TO = (-1500 / R) * 180 / Math.PI;
const EMPTY_TO_FULL: [number, number] = [1000, 2000], CW: [number, number] = [1450, 1450];

describe("a traction elevator: Euler–Eytelwein on a drive sheave whose wrap is proven from the geometry", () => {
  it("μ 0.25, empty to full car: no slip; the car rises 1500 and the counterweight falls 1500; the margin matches the closed form", () => {
    const ch = lift(0.25, EMPTY_TO_FULL, CW[0]), p = certifyChain(ch, { from: 0, to: TO, start });
    expect(p.state).toBe("certified");
    const end = p.segments.at(-1)!;
    // u: drive (0..2), car (3..5), weight (6..8).
    expect(Math.abs(end.end[4]![0] - 2500)).toBeLessThan(1e-6);
    expect(Math.abs(end.end[7]![0] - 3500)).toBeLessThan(1e-6);
    // By hand: β = 153.73°, e^(0.25β) = 1.955, worst ratio 1450·1.1/(1000·0.9) = 1.772: margin 1.103.
    expect(BETA * 180 / Math.PI).toBeCloseTo(153.73, 2);
    const m = tractionMargins(ch, p.segments)!;
    expect(m).toHaveLength(1);
    expect(m[0]!.margin[0]).toBeLessThanOrEqual(margin(0.25, EMPTY_TO_FULL, CW));
    // The enclosure of ∂L/∂s over each box widens it a little (well under 1 %).
    expect(margin(0.25, EMPTY_TO_FULL, CW) - m[0]!.margin[0]).toBeLessThan(0.01);
    expect(m[0]!.margin[0]).toBeGreaterThan(1.09);
    expect(checkChainWitness(ch, { from: 0, to: TO }, p.segments)).toMatchObject({ ok: true, to: TO });
  });

  it("greased grooves (μ 0.1), empty car held still (maxAccelG 0): it slips at once, proven (the whole margin under 1); the checker refuses the dry proof", () => {
    const ch = lift(0.1, 1000, CW[0], { a: 0 }), p = certifyChain(ch, { from: 0, to: TO, start });
    expect(p).toMatchObject({ state: "not-proven", reason: "wrap-traction-slip", certifiedTo: 0 });
    if (p.state !== "not-proven") return;
    expect(p.tractionMargin![1]).toBeLessThan(1);
    expect(p.detail).toContain("slips");
    // By hand: e^(0.1β) / (1450/1000) = 0.902.
    expect(margin(0.1, [1000, 1000], CW, 0)).toBeCloseTo(0.902, 3);
    expect(p.tractionMargin![0]).toBeLessThanOrEqual(margin(0.1, [1000, 1000], CW, 0));
    expect(p.tractionMargin![1]).toBeGreaterThanOrEqual(margin(0.1, [1000, 1000], CW, 0));
    // With ±0.1 g allowed (the bodies' accelerations bounded apart) some admissible state grips: only "may slip".
    const moving = certifyChain(lift(0.1, 1000, CW[0]), { from: 0, to: TO, start });
    expect(moving).toMatchObject({ reason: "wrap-traction-slip" });
    expect(moving.state === "not-proven" && moving.detail.includes("may slip")).toBe(true);
    const dry = certifyChain(lift(0.25, 1000, CW[0], { a: 0 }), { from: 0, to: TO, start });
    expect(checkChainWitness(ch, { from: 0, to: TO }, dry.segments)).toMatchObject({ ok: false, reason: "traction" });
  });

  it("μ declared as [0.1, 0.25]: the margin straddles 1, so 'may slip', Not proven", () => {
    const p = certifyChain(lift([0.1, 0.25], EMPTY_TO_FULL, CW[0]), { from: 0, to: TO, start });
    expect(p).toMatchObject({ state: "not-proven", reason: "wrap-traction-slip" });
    if (p.state !== "not-proven") return;
    expect(p.tractionMargin![0]).toBeLessThan(1);
    expect(p.tractionMargin![1]).toBeGreaterThan(1);
    expect(p.detail).toContain("may slip");
  });

  it("an overloaded car (2600) slips at μ 0.25: 2600·1.1/(1450·0.9) = 2.19 > e^(0.25β) = 1.955", () => {
    const p = certifyChain(lift(0.25, 2600, CW[0]), { from: 0, to: TO, start });
    expect(p).toMatchObject({ state: "not-proven", reason: "wrap-traction-slip", certifiedTo: 0 });
    expect(margin(0.25, [2600, 2600], CW)).toBeLessThan(1);
  });

  it("a counterweight on a nearly level slide (1 in 20): gravity along it is under the 0.1 g allowed, so its tension is not proven > 0", () => {
    const p = certifyChain(lift(0.25, EMPTY_TO_FULL, CW[0], { cwDir: [1, 0.05] }), { from: 0, to: TO, start });
    expect(p).toMatchObject({ state: "not-proven", reason: "wrap-sign-unproven" });
  });

  it("refuses a traction it cannot read: no μ, an end that is driven or held by another joint, an unknown drive", () => {
    const refused = (ch: PlanarChain) => {
      expect(certifyChain(ch, { from: 0, to: TO, start })).toMatchObject({ state: "not-proven", reason: "wrap-traction-slip", certifiedTo: 0, segments: [] });
      expect(checkChainWitness(ch, { from: 0, to: TO }, [])).toEqual({ ok: false, segment: -1, reason: "bad-input" });
    };
    const base = lift(0.25, EMPTY_TO_FULL, CW[0]), hoist = base.couplings![1]!;
    const withTraction = (t: object): PlanarChain => ({ ...base, couplings: [base.couplings![0]!, { ...hoist, traction: { ...hoist.traction!, ...t } }] });
    refused(withTraction({ mu: -0.1 }));
    refused(withTraction({ drive: "nowhere" }));
    refused(withTraction({ sheave: 2 }));
    refused(withTraction({ maxAccelG: 1 }));
    // Without its drive named, the grip row naming the car's slide is another hold on the car.
    refused(withTraction({ drive: undefined }));
    refused(withTraction({ a: { on: "cwt", mass: 1000 } }));
  });

  it("as a move: the traction assumption names μ; a dry run's row is met, a greased one not proven, a greased one held still short", () => {
    const model: ModelState = { modelId: "m", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: {} };
    const spec = (mu: number, plane: "xz" | "xy" = "xz") => ({ kind: "chain" as const, chain: lift(mu, EMPTY_TO_FULL, CW[0]), frame: { originMm: [0, 0, 0] as [number, number, number], plane }, links: {}, from: 0, to: TO, start });
    const dry = checkChainMove(model, spec(0.25), []);
    expect(dry.state).toBe("clear");
    const a = dry.proof.assumes.find((x) => x.id === "rope-traction-euler-eytelwein");
    expect(a?.statement).toContain("hoist: μ 0.25");
    expect(dry.proof.requirements).toHaveLength(1);
    expect(dry.proof.requirements[0]).toMatchObject({ id: "traction-hoist", status: "met", required: 1 });
    const wet = checkChainMove(model, spec(0.1), []);
    expect(wet.state).toBe("not-proven");
    expect(wet.proof.reasons.map((r) => r.reason)).toContain("wrap-traction-slip");
    expect(wet.proof.requirements[0]).toMatchObject({ id: "traction-hoist", status: "not_proven" });
    const still = checkChainMove(model, { ...spec(0.1), chain: lift(0.1, 1000, CW[0], { a: 0 }) }, []);
    expect(still.proof.requirements[0]).toMatchObject({ id: "traction-hoist", status: "short" });
    const plan = checkChainMove(model, spec(0.25, "xy"), []);
    expect(plan.proof.reasons.map((r) => r.reason)).toContain("wrap-sign-unproven");
  });
});
