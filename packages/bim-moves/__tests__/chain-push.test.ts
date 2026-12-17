/** @jest-environment node */
import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove } from "../src";
import { certifyChain, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";

const contains = (iv: readonly [number, number], x: number, tol = 1e-6) => iv[0] - tol <= x && x <= iv[1] + tol;

// 1. A push chain (a rigid chain that comes out of a sprocket and stiffens) lifts a platform on a
// vertical rail at x 0. The sprocket turns about (−600, 1000) and the chain leaves it at S = (−500, 1000) and pushes on the platform's
// underside. The sprocket (pitch radius 100) is the driver, in degrees: chain out = 100·π/180·θ.
// Leg S→platform: L(θ) = L0 + 100·π·θ/180, so by hand y(θ) = 1000 + √(L(θ)² − 500²). Synthetic.
const S = [-500, 1000] as const, Y0 = 3000, PR = 100;
const L0 = Math.hypot(S[0], Y0 - S[1]);
const yAt = (deg: number) => S[1] + Math.sqrt((L0 + PR * Math.PI * deg / 180) ** 2 - S[0] ** 2);
type Carry = "pull" | "push" | "both";
function lift(carries?: Carry, extra: { dir?: [number, number]; maxAccelG?: number | null; on?: string } = {}): PlanarChain {
  const g = extra.maxAccelG === undefined ? 0.3 : extra.maxAccelG;
  return {
    ground: "frame", driver: "sprocket",
    links: [{ id: "frame" }, { id: "wheel" }, { id: "platform" }],
    joints: [
      { id: "sprocket", kind: "R", a: "frame", b: "wheel", at: { a: [S[0] - PR, S[1]], b: [0, 0] } },
      { id: "rail", kind: "P", a: "frame", b: "platform", line: { at: [0, 0], dir: extra.dir ?? [0, 1] }, point: [0, 0], stops: { min: -100 } },
    ],
    legs: [{ id: "chain", a: "frame", at: [S[0], S[1]], b: "platform", to: [0, 0] }],
    couplings: [{
      id: "drive", terms: [{ joint: "chain", ratio: 1 }, { joint: "sprocket", ratio: -PR * Math.PI / 180 }], offset: L0,
      ...(carries === "both" ? { force: { carries } } : carries ? { force: { carries, on: extra.on ?? "rail", ...(g === null ? {} : { maxAccelG: g }) } } : {}),
    }],
  };
}
const start = { wheel: { x: S[0] - PR, y: S[1], deg: 0 }, platform: { x: 0, y: Y0, deg: 0 } };

describe("a push chain under a platform: the leg force's sign from statics", () => {
  it("pushes (compression) over the whole lowering: certified, the height matches the closed form, the checker agrees", () => {
    const ch = lift("push"), p = certifyChain(ch, { from: 0, to: -600, start });
    expect(p.state).toBe("certified");
    const end = p.segments.at(-1)!;
    // By hand: y(−600°) = 1000 + √((2061.553 − 1047.198)² − 500²) = 1882.55 mm.
    expect(yAt(-600)).toBeCloseTo(1882.55, 1);
    expect(contains(end.end[4]!, yAt(-600))).toBe(true); // u: wheel (0..2), platform (3..5)
    expect(end.end[4]![1] - end.end[4]![0]).toBeLessThan(1e-6);
    expect(checkChainWitness(ch, { from: 0, to: -600 }, p.segments)).toMatchObject({ ok: true, to: -600 });
  });

  it("the same chain declared a rope (pull) is Not proven wrap-sign-unproven at the start; the checker refuses the push proof as a pull", () => {
    expect(certifyChain(lift("pull"), { from: 0, to: -600, start })).toMatchObject({ state: "not-proven", reason: "wrap-sign-unproven", certifiedTo: 0 });
    const p = certifyChain(lift("push"), { from: 0, to: -600, start });
    expect(checkChainWitness(lift("pull"), { from: 0, to: -600 }, p.segments)).toMatchObject({ ok: false, reason: "sign" });
  });

  it("with no force stated the leg is a rope and needs a hanging body: wrap-tension-undeclared; 'both' (a guided push-pull chain) needs none", () => {
    expect(certifyChain(lift(), { from: 0, to: -600, start })).toMatchObject({ state: "not-proven", reason: "wrap-tension-undeclared" });
    const both = lift("both"), p = certifyChain(both, { from: 0, to: -600, start });
    expect(p.state).toBe("certified");
    expect(checkChainWitness(both, { from: 0, to: -600 }, p.segments)).toMatchObject({ ok: true });
  });

  it("refuses a sign it cannot get from gravity: a level rail, no declared acceleration, a driven or loaded body", () => {
    const refused = (ch: PlanarChain, st = start) => {
      expect(certifyChain(ch, { from: 0, to: -600, start: st })).toMatchObject({ state: "not-proven", reason: "wrap-sign-unproven" });
      expect(checkChainWitness(ch, { from: 0, to: -600 }, [])).toEqual({ ok: false, segment: -1, reason: "bad-input" });
    };
    refused(lift("push", { dir: [1, 0] }));
    refused(lift("push", { maxAccelG: null }));
    refused(lift("push", { maxAccelG: 1 }));
    // A rail at 60° to the level: its vertical share is sin 60° = 0.866, so 0.9 g may beat gravity along it.
    refused(lift("push", { dir: [0.5, Math.sqrt(3) / 2], maxAccelG: 0.9 }));
    refused(lift("push", { on: "sprocket" }));
    const loaded: PlanarChain = { ...lift("push"), links: [...lift("push").links, { id: "arm" }],
      joints: [...lift("push").joints, { id: "pin", kind: "R", a: "platform", b: "arm", at: { a: [0, 0], b: [0, 0] } }, { id: "fix", kind: "P", a: "frame", b: "arm", line: { at: [0, 0], dir: [0, 1] }, point: [0, 0] }] };
    expect(certifyChain(loaded, { from: 0, to: -600, start })).toMatchObject({ state: "not-proven", reason: "wrap-sign-unproven" });
  });

  it("as a move: an xz section lists the gravity assumption; a plan (xy) chain has gravity out of plane, Not proven", () => {
    const model: ModelState = { modelId: "m", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: {} };
    const spec = (plane: "xz" | "xy") => ({ kind: "chain" as const, chain: lift("push"), frame: { originMm: [0, 0, 0] as [number, number, number], plane }, links: {}, from: 0, to: -600, start });
    const xz = checkChainMove(model, spec("xz"), []);
    expect(xz.proof.assumes.map((a) => a.id)).toContain("rope-force-sign-gravity");
    expect(xz.proof.reasons.map((r) => r.reason)).not.toContain("wrap-sign-unproven");
    const xy = checkChainMove(model, spec("xy"), []);
    expect(xy.state).toBe("not-proven");
    expect(xy.proof.reasons.map((r) => r.reason)).toContain("wrap-sign-unproven");
  });
});

// 2. The running block of chain-sheave.test.ts, its rope's sign proven on the block (sheave on the body).
const ang = (p: readonly number[], c: readonly number[]) => Math.atan2(p[1]! - c[1]!, p[0]! - c[0]!);
const tan = (p: readonly number[], c: readonly number[], r: number) => Math.sqrt((p[0]! - c[0]!) ** 2 + (p[1]! - c[1]!) ** 2 - r * r);
const R = 150, H = 10000, XB = 2000;
const blockRope = (y: number, yB: number) => {
  const Cb = [0, y], B = [XB, yB];
  const leave = ang(B, Cb) - Math.acos(R / Math.hypot(XB, yB - y));
  return (H - y) + R * ((((leave - Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) + tan(B, Cb, R);
};
const BROPE = blockRope(3000, 2000);
function block(force: "pull" | "push"): PlanarChain {
  return {
    ground: "grid", driver: "hand",
    links: [{ id: "grid" }, { id: "block" }, { id: "carriage" }],
    joints: [
      { id: "fall", kind: "P", a: "grid", b: "block", line: { at: [0, 0], dir: [0, 1] }, point: [0, 0], stops: { min: 0 } },
      { id: "hand", kind: "P", a: "grid", b: "carriage", line: { at: [XB, 0], dir: [0, 1] }, point: [0, 0] },
    ],
    legs: [{ id: "rope", a: "grid", at: [-R, H], b: "carriage", to: [0, 0], over: { link: "block", center: [0, 0], radius: R, turn: "ccw" } }],
    couplings: [{ id: "line", terms: [{ joint: "rope", ratio: 1 }], offset: BROPE, force: { carries: force, on: "fall", maxAccelG: 0.5 } }],
  };
}
const kStart = { block: { x: 0, y: 3000, deg: 0 }, carriage: { x: XB, y: 2000, deg: 0 } };

describe("a running block: the rope's pull proven on the block that carries the sheave", () => {
  it("proves the rope pulls from statics on the hanging block (force pull), and a declared push is Not proven", () => {
    const pull = certifyChain(block("pull"), { from: 2000, to: 6000, start: kStart });
    expect(pull.state).toBe("certified");
    expect(checkChainWitness(block("pull"), { from: 2000, to: 6000 }, pull.segments)).toMatchObject({ ok: true });
    expect(certifyChain(block("push"), { from: 2000, to: 6000, start: kStart })).toMatchObject({ state: "not-proven", reason: "wrap-sign-unproven", certifiedTo: 2000 });
    expect(checkChainWitness(block("push"), { from: 2000, to: 6000 }, pull.segments)).toMatchObject({ ok: false, reason: "sign" });
  });
});
