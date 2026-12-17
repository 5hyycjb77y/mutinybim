/** @jest-environment node */
import { certifyChain, type PlanarChain } from "../src/geometry/chain";
import { checkChainWitness } from "../src/geometry/chain-witness";
import { certifySplit, combine, playJoints, proveSplit, splitBand, withBands, type Band } from "../src/geometry/chain-split";
import { compilePath } from "../src/geometry/path";

// The door of chain-play.test.ts: a panel on two rollers 800 apart in one track, straight, then a
// 1500 arc. Here the play is an asymmetric band, or a band split into pieces, each proved alone.
const R = 1500;
const path = [
  { kind: "line" as const, from: [0, 0] as [number, number], to: [2000, 0] as [number, number] },
  { kind: "arc" as const, center: [2000, R] as [number, number], radius: R, startDeg: -90, sweepDeg: 60 },
];
type Play = number | readonly [number, number];
const door = (lead?: Play, tail: Play | undefined = lead): PlanarChain => ({
  ground: "frame", driver: "lead", links: [{ id: "frame" }, { id: "door" }],
  joints: [
    { id: "lead", kind: "C", a: "frame", b: "door", path, point: [800, 0], closure: "form", ...(lead !== undefined ? { play: lead } : {}) },
    { id: "tail", kind: "C", a: "frame", b: "door", path, point: [0, 0], closure: "form", ...(tail !== undefined ? { play: tail } : {}) },
  ],
});
const run = { from: 900, to: 3400, start: { door: { x: 100, y: 0, deg: 0 } }, maxStep: 50 };
const cp = compilePath(path)!;
const off = (s: number, e: number): [number, number] => { const [x, y] = cp.atF(s), [tx, ty] = cp.tangentF(s); return [x - e * ty, y + e * tx]; };
/** Float pose with the lead roller at s, offset e1 along the track's left normal, and the tail offset e2. */
function pose(s: number, e1: number, e2: number) {
  const p1 = off(s, e1); let lo = s - 900, hi = s - 700;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2, p2 = off(m, e2); if (Math.hypot(p1[0] - p2[0], p1[1] - p2[1]) > 800) lo = m; else hi = m; }
  const p2 = off(lo, e2); return { x: p2[0], y: p2[1], deg: (Math.atan2(p1[1] - p2[1], p1[0] - p2[0]) * 180) / Math.PI };
}
const across = (b: Band) => [b[0], (b[0] + b[1]) / 2, b[1]];
/** Every float pose, for offsets sampled across each band, lies in the run's door enclosure. */
function holds(p: ReturnType<typeof certifyChain>, lead: Band, tail: Band) {
  let n = 0;
  for (const seg of p.segments) {
    const d = seg.poses.door!;
    for (const f of [0, 0.5, 1]) for (const e1 of across(lead)) for (const e2 of across(tail)) {
      const q = pose(seg.from + f * (seg.to - seg.from), e1, e2); n++;
      expect(q.x).toBeGreaterThanOrEqual(d.x[0] - 1e-9); expect(q.x).toBeLessThanOrEqual(d.x[1] + 1e-9);
      expect(q.y).toBeGreaterThanOrEqual(d.y[0] - 1e-9); expect(q.y).toBeLessThanOrEqual(d.y[1] + 1e-9);
      expect(q.deg).toBeGreaterThanOrEqual(d.deg[0] - 1e-9); expect(q.deg).toBeLessThanOrEqual(d.deg[1] + 1e-9);
    }
  }
  return n;
}

describe("asymmetric play bands", () => {
  it.each([[[-3, 7]], [[2, 6]], [[-8, -1]]] as [Band][])("play %j: certifies, every sampled pose in the band lies in its enclosure, and the checker accepts", (b) => {
    const p = certifyChain(door(b), run);
    expect(p.state).toBe("certified");
    expect(holds(p, b, b)).toBeGreaterThan(200);
    expect(checkChainWitness(door(b), { from: run.from, to: run.to }, p.segments)).toMatchObject({ ok: true });
  });
  it("a number p still means [−p, p]: the same enclosures as the band", () => {
    const a = certifyChain(door(5), run), b = certifyChain(door([-5, 5]), run);
    expect(b.segments.map((s) => s.u)).toEqual(a.segments.map((s) => s.u));
  });
  it("a band off the track line moves the panel: [2, 6] is not [−6, −2]", () => {
    const y = (b: Band) => certifyChain(door(b), { ...run, to: 1500 }).segments[0]!.poses.door!.y;
    expect(y([2, 6])[0]).toBeGreaterThan(1);
    expect(y([-6, -2])[1]).toBeLessThan(-1);
  });
  it("malformed bands are refused before solving, and by the checker", () => {
    const good = certifyChain(door(0), run).segments;
    for (const b of [[5, 3], [-1600, 0], [0, 1500], [Number.NaN, 1]] as Band[]) {
      expect(certifyChain(door(b), run)).toMatchObject({ state: "not-proven", reason: "not-square" });
      expect(checkChainWitness(door(b), { from: run.from, to: run.to }, good).ok).toBe(false);
    }
  });
});

describe("splitting the play", () => {
  it("splitBand covers the band exactly, neighbours sharing their cuts", () => {
    const p = splitBand([-14, 14], 3);
    expect(p).toHaveLength(3);
    expect(p[0]![0]).toBe(-14); expect(p[2]![1]).toBe(14);
    expect(p[1]![0]).toBe(p[0]![1]); expect(p[2]![0]).toBe(p[1]![1]);
    expect(splitBand([0, 1], 1)).toEqual([[0, 1]]);
  });
  it("playJoints and withBands read and replace bands", () => {
    expect(playJoints(door(4, [0, 2]))).toEqual([{ id: "lead", band: [-4, 4] }, { id: "tail", band: [0, 2] }]);
    expect(playJoints(door(0))).toEqual([]);
    const c = withBands(door(4), { tail: [1, 3] });
    expect(c.joints.map((j) => (j.kind === "C" ? j.play : null))).toEqual([4, [1, 3]]);
  });
  it("a 2 × 2 split: four runs, each certified and checked, each enclosing every sampled pose in its own pieces", () => {
    // Lead roller to 2700: both rollers on the straight, then the lead on the arc.
    const short = { ...run, to: 2700 }, runs = certifySplit(door(10), short, 2);
    expect(runs).toHaveLength(4);
    for (const r of runs) {
      expect(r.proof.state).toBe("certified");
      expect(holds(r.proof, r.bands.lead!, r.bands.tail!)).toBeGreaterThan(200);
      expect(checkChainWitness(r.chain, { from: short.from, to: short.to }, r.proof.segments)).toMatchObject({ ok: true });
    }
    // A piece is tighter than the whole band.
    const w = (p: typeof runs[number]["proof"]) => Math.max(...p.segments.map((s) => s.poses.door!.y[1] - s.poses.door!.y[0]));
    const whole = w(certifyChain(door(10), short));
    for (const r of runs) expect(w(r.proof)).toBeLessThan(whole);
  }, 60_000);
  it("the checker refuses a piece's proof against the wider band", () => {
    const piece = certifyChain(door([0, 10]), run);
    expect(piece.state).toBe("certified");
    // Its boxes are too small for the whole band: Krawczyk fails there, or the stored enclosure misses roots.
    expect(checkChainWitness(door(10), { from: run.from, to: run.to }, piece.segments).ok).toBe(false);
    expect(checkChainWitness(door([0, 10]), { from: run.from, to: run.to }, piece.segments)).toMatchObject({ ok: true });
  });
  it("combine: Clear needs all clear, Blocked all blocked, anything else is Not proven", () => {
    expect(combine(["clear", "clear"])).toBe("clear");
    expect(combine(["blocked", "blocked"])).toBe("blocked");
    expect(combine(["clear", "blocked"])).toBe("not-proven");
    expect(combine(["clear", "not-proven"])).toBe("not-proven");
    expect(combine([])).toBe("not-proven");
  });
  it("adaptive: splits only where the judge is undecided, and its pieces cover each band", () => {
    // A judge that decides only once the lead band is at most 5 wide: [−10, 10] needs two bisections of lead.
    const out = proveSplit(door(10, 0), { ...run, to: 1500 }, (r) => (r.bands.lead![1] - r.bands.lead![0] <= 5 ? "clear" : "not-proven"));
    expect(out.claim).toBe("clear");
    expect(out.runs).toHaveLength(4);
    expect(out.tried).toBe(7);
    const pieces = out.runs.map((r) => r.bands.lead!).sort((a, b) => a[0] - b[0]);
    expect(pieces[0]![0]).toBe(-10); expect(pieces.at(-1)![1]).toBe(10);
    for (let i = 1; i < pieces.length; i++) expect(pieces[i]![0]).toBe(pieces[i - 1]![1]);
  });
  it("adaptive: a mixed answer (clear for some offsets, blocked for others) is Not proven, and stops early", () => {
    const out = proveSplit(door(10, 0), { ...run, to: 1500 }, (r) => {
      const [lo, hi] = r.bands.lead!;
      return hi <= 0 ? "blocked" : lo >= 0 ? "clear" : "not-proven";
    });
    expect(out).toMatchObject({ claim: "not-proven", why: "mixed", tried: 3 });
  });
  it("adaptive: an undecided piece at the depth limit is Not proven", () => {
    const out = proveSplit(door(10), { ...run, to: 1500 }, () => "not-proven", { maxDepth: 1 });
    expect(out).toMatchObject({ claim: "not-proven", why: "undecided" });
  });
});
