/** @jest-environment node */
import { certifyChain, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";
import { compilePath } from "../src/geometry/path";

// A door panel on two rollers 800 apart in one track: straight, then a 1500 arc. With play, each
// roller's centre may sit anywhere within ±play of the track line; every enclosure must hold every
// such pose, and the checker must hold the proof to the same band.
const R = 1500;
const path = [
  { kind: "line" as const, from: [0, 0] as [number, number], to: [2000, 0] as [number, number] },
  { kind: "arc" as const, center: [2000, R] as [number, number], radius: R, startDeg: -90, sweepDeg: 60 },
];
const door = (play?: number): PlanarChain => ({
  ground: "frame", driver: "lead", links: [{ id: "frame" }, { id: "door" }],
  joints: [
    { id: "lead", kind: "C", a: "frame", b: "door", path, point: [800, 0], closure: "form", ...(play !== undefined ? { play } : {}) },
    { id: "tail", kind: "C", a: "frame", b: "door", path, point: [0, 0], closure: "form", ...(play !== undefined ? { play } : {}) },
  ],
});
const run = { from: 900, to: 3400, start: { door: { x: 100, y: 0, deg: 0 } }, maxStep: 50 };
const cp = compilePath(path)!;
const off = (s: number, e: number): [number, number] => { const [x, y] = cp.atF(s), [tx, ty] = cp.tangentF(s); return [x - e * ty, y + e * tx]; };
/** Float pose with the lead roller at s, offset e1, and the tail offset e2. */
function pose(s: number, e1: number, e2: number) {
  const p1 = off(s, e1); let lo = s - 900, hi = s - 700;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2, p2 = off(m, e2); if (Math.hypot(p1[0] - p2[0], p1[1] - p2[1]) > 800) lo = m; else hi = m; }
  const p2 = off(lo, e2); return { x: p2[0], y: p2[1], deg: (Math.atan2(p1[1] - p2[1], p1[0] - p2[0]) * 180) / Math.PI };
}

describe("roller play in a track", () => {
  it.each([3, 10])("play %i: the run certifies and every pose, for every place the rollers sit, lies in its enclosure", (pl) => {
    const p = certifyChain(door(pl), run);
    expect(p.state).toBe("certified");
    let n = 0;
    for (const seg of p.segments) {
      const d = seg.poses.door!;
      for (const f of [0, 0.5, 1]) for (const e1 of [-pl, 0, pl]) for (const e2 of [-pl, pl]) {
        const q = pose(seg.from + f * (seg.to - seg.from), e1, e2); n++;
        expect(q.x).toBeGreaterThanOrEqual(d.x[0] - 1e-9); expect(q.x).toBeLessThanOrEqual(d.x[1] + 1e-9);
        expect(q.y).toBeGreaterThanOrEqual(d.y[0] - 1e-9); expect(q.y).toBeLessThanOrEqual(d.y[1] + 1e-9);
        expect(q.deg).toBeGreaterThanOrEqual(d.deg[0] - 1e-9); expect(q.deg).toBeLessThanOrEqual(d.deg[1] + 1e-9);
      }
    }
    expect(n).toBeGreaterThan(200);
    expect(checkChainWitness(door(pl), { from: run.from, to: run.to }, p.segments)).toMatchObject({ ok: true });
  });
  it("the band is wider than the exact pose: play shows in the enclosure", () => {
    const w = (pl: number) => Math.max(...certifyChain(door(pl), run).segments.map((s) => s.poses.door!.y[1] - s.poses.door!.y[0]));
    expect(w(10) - w(0)).toBeGreaterThan(19);
  });
  it("the checker refuses a no-play proof against a track with play", () => {
    const p0 = certifyChain(door(0), run);
    expect(checkChainWitness(door(3), { from: run.from, to: run.to }, p0.segments)).toMatchObject({ ok: false, reason: "enclosure" });
  });
  it("play of an arc's radius or more is refused before solving, and the checker refuses it too", () => {
    expect(certifyChain(door(1600), run)).toMatchObject({ state: "not-proven", reason: "not-square" });
    expect(certifyChain(door(-1), run)).toMatchObject({ state: "not-proven", reason: "not-square" });
    expect(checkChainWitness(door(1600), { from: run.from, to: run.to }, certifyChain(door(0), run).segments).ok).toBe(false);
  });
});
