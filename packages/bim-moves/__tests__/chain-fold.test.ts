/** @jest-environment node */
import { certifyChain, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";
import { scanFolds } from "../src/geometry/chain-fold";

// A parking barrier: a hand crank drives a two-stage gear train, whose last gear is the crank of a
// crank-rocker four-bar; the rocker is the boom. One four-bar crank turn lifts the boom and lowers
// it again. The tooth counts set how many hand turns that takes: they change the effort, not the
// path. So the boom's certified highest and lowest angles must not move with the gears. Synthetic.
const g = 300, a = 90, b = 300, c = 140;
/** Rocker extremes, where crank and coupler are collinear: |O2B| = b ± a. */
const ext = (s: 1 | -1) => 180 - (Math.acos((g * g + c * c - (b + s * a) ** 2) / (2 * g * c)) * 180) / Math.PI;
const PEAK = Math.max(ext(1), ext(-1)), TROUGH = Math.min(ext(1), ext(-1));
function rocker(th: number) {
  const t = (th * Math.PI) / 180, Ax = a * Math.cos(t), Ay = a * Math.sin(t), dx = g - Ax, dy = -Ay, d = Math.hypot(dx, dy);
  const l = (b * b - c * c + d * d) / (2 * d), h = Math.sqrt(b * b - l * l), mx = Ax + (l * dx) / d, my = Ay + (l * dy) / d;
  const Bx = mx - (h * dy) / d, By = my + (h * dx) / d;
  return { psi: (Math.atan2(By, Bx - g) * 180) / Math.PI, A: [Ax, Ay] as const, B: [Bx, By] as const };
}
function gate([z1, z2, z3, z4]: readonly number[]): PlanarChain {
  return {
    ground: "post", driver: "hand",
    links: [{ id: "post" }, { id: "handGear" }, { id: "idler" }, { id: "crank" }, { id: "coupler" }, { id: "boom" }],
    joints: [
      { id: "hand", kind: "R", a: "post", b: "handGear", at: { a: [-400, 0], b: [0, 0] } },
      { id: "idle", kind: "R", a: "post", b: "idler", at: { a: [-200, 0], b: [0, 0] } },
      { id: "drive", kind: "R", a: "post", b: "crank", at: { a: [0, 0], b: [0, 0] } },
      { id: "knee", kind: "R", a: "crank", b: "coupler", at: { a: [a, 0], b: [0, 0] } },
      { id: "elbow", kind: "R", a: "coupler", b: "boom", at: { a: [b, 0], b: [c, 0] } },
      { id: "pivot", kind: "R", a: "post", b: "boom", at: { a: [g, 0], b: [0, 0] } },
    ],
    // z1·hand + z2·idle = 0 and z3·idle + z4·drive = 0: the crank turns (z1/z2)(z3/z4) per hand turn.
    couplings: [
      { id: "stage1", terms: [{ joint: "hand", ratio: z1! }, { joint: "idle", ratio: z2! }] },
      { id: "stage2", terms: [{ joint: "idle", ratio: z3! }, { joint: "drive", ratio: z4! }] },
    ],
  };
}
const start = () => {
  const p = rocker(0);
  return { handGear: { x: -400, y: 0, deg: 0 }, idler: { x: -200, y: 0, deg: 0 }, crank: { x: 0, y: 0, deg: 0 },
    coupler: { x: p.A[0], y: p.A[1], deg: (Math.atan2(p.B[1] - p.A[1], p.B[0] - p.A[0]) * 180) / Math.PI }, boom: { x: g, y: 0, deg: p.psi } };
};
// 1 and 2 hand turns per lift cycle (the toy runs 4, 5 and 12 as well; jest runs this solver ~25× slower than node).
const SETS = [[24, 24, 24, 24], [12, 24, 24, 24]] as const;

describe("a gear train driving a four-bar: ratios change the effort, not the path", () => {
  const runs = SETS.map((z) => {
    const ratio = (z[0] / z[1]) * (z[2] / z[3]), to = (360 / ratio) * 1.25;
    return { z, ratio, to, scan: scanFolds(gate(z), { from: 0, to, start: start() }, "pivot") };
  });

  it("finds trough, peak, trough over a cycle and a quarter, each pinned to the closed form", () => {
    for (const { scan } of runs) {
      expect(scan.state).toBe("certified");
      expect(scan.open).toEqual([]);
      expect(scan.folds.map((f) => f.kind)).toEqual(["trough", "peak", "trough"]);
      for (const f of scan.folds) {
        const want = f.kind === "peak" ? PEAK : TROUGH;
        expect(f.out[0]).toBeLessThanOrEqual(want + 1e-9);
        expect(f.out[1]).toBeGreaterThanOrEqual(want - 1e-9);
        expect(f.out[1] - f.out[0]).toBeLessThan(1e-6);
      }
    }
  });
  it("the same boom extremes whatever the gears; the hand positions scale with the ratio", () => {
    const [first, ...rest] = runs;
    for (const r of rest) for (const [k, f] of r.scan.folds.entries()) {
      const f0 = first!.scan.folds[k]!;
      expect(Math.abs(f.out[0] - f0.out[0])).toBeLessThan(1e-6);
      // Crank angle at each turning point = hand · ratio, the same for every gear set.
      const crank = (x: readonly [number, number], q: number) => [x[0] * q, x[1] * q];
      const [a0, a1] = crank(f.at, r.ratio), [b0, b1] = crank(f0.at, first!.ratio);
      expect(Math.min(a0!, a1!)).toBeLessThanOrEqual(Math.max(b0!, b1!) + 1e-3);
      expect(Math.max(a0!, a1!)).toBeGreaterThanOrEqual(Math.min(b0!, b1!) - 1e-3);
    }
  });
  it("the independent checker accepts the whole multi-turn run", () => {
    const { z, to } = runs[0]!, p = certifyChain(gate(z), { from: 0, to, start: start() });
    expect(p.state).toBe("certified");
    expect(checkChainWitness(gate(z), { from: 0, to }, p.segments)).toMatchObject({ ok: true });
  });
  it("between turning points the boom is proven monotone, and the signs alternate", () => {
    const signs = runs[0]!.scan.pieces.map((p) => p.sign).filter((s) => s !== 0);
    const changes = signs.filter((s, i) => i > 0 && s !== signs[i - 1]).length;
    expect(changes).toBe(3);
  });
});
