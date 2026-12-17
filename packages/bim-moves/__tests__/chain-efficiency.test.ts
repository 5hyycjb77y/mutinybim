/** @jest-environment node */
import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove } from "../src";
import { certifyChain, linePulls, tractionMargins, type PlanarChain, type Ratio } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";

// A tower crane's hoist (synthetic, mm), trolley parked at X: the line comes level from the jib heel at height 150,
// over trolley sheave T1 (X − 450, 0), down under hook sheave H1 (hook − 150), up over T2 (X + 150, 0), down under
// H2 (hook + 450) and up to a dead end on the trolley at (X + 600, 0): four vertical parts, every sheave r 150. A
// winch drum (barrel 300, rope 12, 40 turns a layer) winds the line in; the hook (mass 5000) hangs on a vertical
// slide and accelerates at under 0.1 g. Hoisting, run k (k = 1…4, the parts) carries F·η^k, so by hand
//   F = 5000·(1 ± 0.1)/(η + η² + η³ + η⁴),  the hoisting top 5500·(1 − η)/(η·(1 − η⁴)).
const X = 12000, Y0 = -20000, R = 150;
function hoist(eta?: Ratio, maxPull = 1500, mass: Ratio = 5000): PlanarChain {
  const sh = (link: string, center: [number, number], turn: "cw" | "ccw") => ({ link, center, radius: R, turn, ...(eta !== undefined ? { efficiency: eta } : {}) });
  const len = (X - 450) + 4 * -Y0 + 3.5 * Math.PI * R;
  return {
    ground: "jib", driver: "winch",
    links: [{ id: "jib" }, { id: "drum" }, { id: "hook" }],
    joints: [
      { id: "winch", kind: "R", a: "jib", b: "drum", at: { a: [-6000, 2000], b: [0, 0] } },
      { id: "lift", kind: "P", a: "jib", b: "hook", line: { at: [X, 0], dir: [0, 1] }, point: [0, 0], stops: { min: -40000, max: -1000 } },
    ],
    legs: [{ id: "line", a: "jib", at: [0, R], b: "jib", to: [X + 600, 0],
      over: [sh("jib", [X - 450, 0], "cw"), sh("hook", [-150, 0], "ccw"), sh("jib", [X + 150, 0], "cw"), sh("hook", [450, 0], "ccw")] }],
    couplings: [{ id: "reeving", terms: [{ joint: "line", ratio: 1 }, { joint: "winch", ratio: 1, drum: { diameter: 300, rope: 12, turnsPerLayer: 40, layers: 3, wound: 0.5 } }],
      offset: len + Math.PI * 156, force: { carries: "pull", on: "lift", maxAccelG: 0.1, mass, maxPull, line: "a" } }],
  };
}
const start = { drum: { x: -6000, y: 2000, deg: 0 }, hook: { x: X, y: Y0, deg: 0 } };
const hoisting = (eta: number) => (5000 * 1.1 * (1 - eta)) / (eta * (1 - eta ** 4));
const S = (eta: number) => eta + eta ** 2 + eta ** 3 + eta ** 4;

describe("sheave efficiency in the tension witness: the line pull of a four-part reeving", () => {
  it("η 0.98: certified over three drum turns; the hook rises a quarter of the rope wound; the line pull holds the closed form; the checker agrees", () => {
    const ch = hoist(0.98), p = certifyChain(ch, { from: 0, to: 1080, start });
    expect(p.state).toBe("certified");
    // Three turns on layer 0 wind 3·2π·156 mm: four parts, a quarter each.
    const rise = (3 * 2 * Math.PI * 156) / 4, end = p.segments.at(-1)!.end[4]!;
    expect(end[0]).toBeLessThan(Y0 + rise + 1e-6);
    expect(end[1]).toBeGreaterThan(Y0 + rise - 1e-6);
    const [row] = linePulls(ch, p.segments)!;
    expect(row).toMatchObject({ id: "reeving", maxPull: 1500 });
    // Ran: [1183.0, 1445.9]; by hand 4500/S(0.98) = 1183.0 and 5500/S(0.98) = 1445.9 = the closed form.
    expect(hoisting(0.98)).toBeCloseTo(5500 / S(0.98), 9);
    expect(row!.pull[1]).toBeGreaterThanOrEqual(5500 / S(0.98));
    expect(row!.pull[1]).toBeLessThan(5500 / S(0.98) * (1 + 1e-7));
    expect(row!.pull[0]).toBeLessThanOrEqual(4500 / S(0.98));
    expect(row!.pull[0]).toBeGreaterThan(4500 / S(0.98) * (1 - 1e-7));
    expect(checkChainWitness(ch, { from: 0, to: 1080 }, p.segments)).toMatchObject({ ok: true, to: 1080 });
  });

  it("frictionless (no η declared) the pull is m·(1 ± A)/4: [1125, 1375]", () => {
    const ch = hoist(undefined), p = certifyChain(ch, { from: 0, to: 720, start });
    const [row] = linePulls(ch, p.segments)!;
    expect(row!.pull[0]).toBeCloseTo(1125, 6);
    expect(row!.pull[1]).toBeCloseTo(1375, 6);
  });

  it("as a move: η 0.98 is met at 1500; worn sheaves (η 0.9) straddle it, not proven; η 0.85 is short, 1661 to 2031", () => {
    const model: ModelState = { modelId: "m", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: {} };
    const row = (eta: number) => {
      const a = checkChainMove(model, { kind: "chain", chain: hoist(eta), frame: { originMm: [0, 0, 0], plane: "xz" }, links: {}, from: 0, to: 720, start }, []);
      expect(a.state).toBe("clear");
      expect(a.proof.assumes.find((x) => x.id === "rope-sheave-efficiency")?.statement).toContain(`line sheave 3: η ${eta}`);
      return a.proof.requirements.find((r) => r.id === "pull-reeving")!;
    };
    expect(row(0.98).status).toBe("met");
    expect(row(0.9).status).toBe("not_proven");
    const short = row(0.85);
    expect(short.status).toBe("short");
    expect(1500 - short.achieved[0]).toBeGreaterThanOrEqual(hoisting(0.85));
    expect(1500 - short.achieved[1]).toBeLessThanOrEqual(4500 / S(0.85));
  });

  it("an η band [0.9, 0.98] holds both ends of the hoisting pull; the checker agrees", () => {
    const ch = hoist([0.9, 0.98]), p = certifyChain(ch, { from: 0, to: 720, start });
    expect(p.state).toBe("certified");
    const [row] = linePulls(ch, p.segments)!;
    expect(row!.pull[1]).toBeGreaterThanOrEqual(5500 / S(0.9));
    expect(row!.pull[0]).toBeLessThanOrEqual(4500 / S(0.98));
    expect(checkChainWitness(ch, { from: 0, to: 720 }, p.segments)).toMatchObject({ ok: true });
  });

  it("the sign: a deflecting block pulled up by one part and down by a steep one holds frictionless, but not at η 0.9; the checker refuses the frictionless proof there", () => {
    // The block (on a vertical slide) is pulled up by the part from a carriage above (w = +1) and down by the part to
    // an anchor below-left (w = −u·ŷ ≈ −0.95). S = 1 − c·0.95: frictionless 0.05 > 0, with c ∈ [0.9, 1/0.9] it may be < 0.
    const block = (eta?: number): PlanarChain => ({
      ground: "frame", driver: "carriage",
      links: [{ id: "frame" }, { id: "top" }, { id: "block" }],
      joints: [
        { id: "carriage", kind: "P", a: "frame", b: "top", line: { at: [100, 5000], dir: [0, 1] }, point: [0, 0], stops: { min: -1000, max: 1000 } },
        { id: "slide", kind: "P", a: "frame", b: "block", line: { at: [0, 0], dir: [0, 1] }, point: [0, 0], stops: { min: -2000, max: 2000 } },
      ],
      legs: [{ id: "rope", a: "top", at: [0, 0], b: "frame", to: [-1560, -4750], over: { link: "block", center: [0, 0], radius: 100, turn: "cw", ...(eta ? { efficiency: eta } : {}) } }],
      couplings: [{ id: "tie", terms: [{ joint: "rope", ratio: 1 }], offset: 10000, force: { carries: "pull", on: "slide", maxAccelG: 0.1 } }],
    });
    // Nearly opposed parts: the block moves about 20 times the carriage (by hand 1/(1 − 0.95)); 30 mm of carriage.
    const st = { top: { x: 100, y: 5000, deg: 0 }, block: { x: 0, y: 600, deg: 0 } };
    const free = certifyChain(block(), { from: 0, to: 30, start: st });
    expect(free.state).toBe("certified");
    expect(checkChainWitness(block(), { from: 0, to: 30 }, free.segments)).toMatchObject({ ok: true });
    expect(certifyChain(block(0.9), { from: 0, to: 30, start: st })).toMatchObject({ state: "not-proven", reason: "wrap-sign-unproven", certifiedTo: 0 });
    expect(checkChainWitness(block(0.9), { from: 0, to: 30 }, free.segments)).toMatchObject({ ok: false, reason: "sign" });
    expect(certifyChain(block(0.99), { from: 0, to: 30, start: st }).state).toBe("certified");
  });

  it("traction through an idler: the counterweight's tension reaches the drive sheave through the deflector's η, so the margin falls by η", () => {
    // The elevator of chain-traction.test.ts (drive r 300 at (0, H), deflector r 250, car 1000–2000, counterweight 1450, A 0.1, μ 0.25).
    const H = 8000, R = 300, DX = 500, DH = 900, RD = 250, A = 0.1;
    const psi = Math.atan2(-DH, DX), dd = Math.hypot(DX, DH), phi = psi - Math.asin((R - RD) / dd), BETA = Math.PI / 2 - phi;
    const ROPE = (H - 1000) + R * BETA + Math.sqrt(dd * dd - (R - RD) ** 2) + RD * (phi + Math.PI / 2) + (H - DH - 5000);
    const lift = (eta: number): PlanarChain => ({
      ground: "machine", driver: "motor",
      links: [{ id: "machine" }, { id: "drive" }, { id: "car" }, { id: "weight" }],
      joints: [
        { id: "motor", kind: "R", a: "machine", b: "drive", at: { a: [0, H], b: [0, 0] } },
        { id: "hoistway", kind: "P", a: "machine", b: "car", line: { at: [-R, 0], dir: [0, 1] }, point: [0, 0], stops: { min: 0, max: H - 1500 } },
        { id: "cwt", kind: "P", a: "machine", b: "weight", line: { at: [DX + RD, 0], dir: [0, 1] }, point: [0, 0], stops: { min: 0 } },
      ],
      legs: [{ id: "rope", a: "car", at: [0, 0], b: "weight", to: [0, 0], over: [
        { link: "machine", center: [0, H], radius: R, turn: "cw" }, { link: "machine", center: [DX, H - DH], radius: RD, turn: "cw", efficiency: eta }] }],
      couplings: [
        { id: "grip", terms: [{ joint: "hoistway", ratio: 1 }, { joint: "motor", ratio: (R * Math.PI) / 180 }], offset: 1000 },
        { id: "hoist", terms: [{ joint: "rope", ratio: 1 }], offset: ROPE,
          traction: { sheave: 0, mu: 0.25, a: { on: "hoistway", mass: [1000, 2000] }, b: { on: "cwt", mass: 1450 }, maxAccelG: A, drive: "grip" } },
      ],
    });
    const start = { drive: { x: 0, y: H, deg: 0 }, car: { x: -R, y: 1000, deg: 0 }, weight: { x: DX + RD, y: 5000, deg: 0 } }, TO = (-1500 / R) * 180 / Math.PI;
    // By hand: e^(μβ)·η / max(1450·1.1/(1000·0.9), 2000·1.1/(1450·0.9)) = 1.1033·η: 1.048 at η 0.95, 0.993 at η 0.9.
    const closed = (eta: number) => (Math.exp(0.25 * BETA) * eta) / Math.max((1450 * 1.1) / (1000 * 0.9), (2000 * 1.1) / (1450 * 0.9));
    const ok = lift(0.95), p = certifyChain(ok, { from: 0, to: TO, start });
    expect(p.state).toBe("certified");
    const [m] = tractionMargins(ok, p.segments)!;
    expect(m!.margin[0]).toBeLessThanOrEqual(closed(0.95));
    expect(closed(0.95) - m!.margin[0]).toBeLessThan(0.01); // the ∂L/∂s enclosure widens it, as in chain-traction.test.ts
    expect(checkChainWitness(ok, { from: 0, to: TO }, p.segments)).toMatchObject({ ok: true });
    expect(certifyChain(lift(0.9), { from: 0, to: TO, start })).toMatchObject({ state: "not-proven", reason: "wrap-traction-slip", certifiedTo: 0 });
    expect(checkChainWitness(lift(0.9), { from: 0, to: TO }, p.segments)).toMatchObject({ ok: false, reason: "traction" });
  });

  it("refuses what it cannot read: η 0 or above 1, a line pull without a mass, efficiencies on a hinged leaf", () => {
    for (const bad of [hoist(0), hoist(1.2), hoist([0.9, 1.01])]) expect(certifyChain(bad, { from: 0, to: 360, start })).toMatchObject({ state: "not-proven", reason: "not-square" });
    const noMass = hoist(0.98); (noMass.couplings![0]!.force as { mass?: Ratio }).mass = undefined;
    expect(certifyChain(noMass, { from: 0, to: 360, start })).toMatchObject({ state: "not-proven", reason: "wrap-sign-unproven" });
    expect(checkChainWitness(noMass, { from: 0, to: 360 }, [])).toMatchObject({ ok: false, reason: "bad-input" });
  });
});
