/** @jest-environment node */
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkLatchMove, type LatchMove } from "../src/move-latch";
import { certifyChain, chainSlope, type PlanarChain } from "../src/geometry/chain";
import { scanFolds } from "../src/geometry/chain-fold";

// A toggle clamp as a slider-crank: the handle (crank r = 60) turns on a pivot at the origin,
// a link l = 150 pushes a plunger along x. x(θ) = r·cosθ + √(l² − r²·sin²θ) peaks at θ = 0, the
// dead centre. Closing runs the handle from 70° down to its stop. The work pushes the plunger
// back (−x). Synthetic.
const r = 60, l = 150;
const X = (deg: number) => { const t = (deg * Math.PI) / 180; return r * Math.cos(t) + Math.sqrt(l * l - r * r * Math.sin(t) ** 2); };
const dX = (deg: number) => { const t = (deg * Math.PI) / 180; return (-r * Math.sin(t) - (r * r * Math.sin(t) * Math.cos(t)) / Math.sqrt(l * l - r * r * Math.sin(t) ** 2)) * Math.PI / 180; };
function clamp(stop?: number): PlanarChain {
  return {
    ground: "body", driver: "handle",
    links: [{ id: "body" }, { id: "crank" }, { id: "link" }, { id: "plunger" }],
    joints: [
      { id: "handle", kind: "R", a: "body", b: "crank", at: { a: [0, 0], b: [0, 0] }, ...(stop !== undefined ? { stops: { min: stop } } : {}) },
      { id: "knee", kind: "R", a: "crank", b: "link", at: { a: [r, 0], b: [0, 0] } },
      { id: "wrist", kind: "R", a: "link", b: "plunger", at: { a: [l, 0], b: [0, 0] } },
      { id: "bar", kind: "P", a: "body", b: "plunger", line: { at: [0, 0], dir: [1, 0] }, point: [0, 0] },
    ],
  };
}
const start = (deg: number) => {
  const t = (deg * Math.PI) / 180, kx = r * Math.cos(t), ky = r * Math.sin(t), x = X(deg);
  return { crank: { x: 0, y: 0, deg }, link: { x: kx, y: ky, deg: (Math.atan2(-ky, x - kx) * 180) / Math.PI }, plunger: { x, y: 0, deg: 0 } };
};
const row = (id: string, kind: string, data: object) => ({ id, kind, version: 1, authoredRev: {}, ...data } as BimElement);
/** The plunger head (20 long, drawn at the pose for 70°) and optionally the work face at x = work. */
function bench(work?: number): ModelState {
  const elements: BimElement[] = [row("L", "level", { name: "Bench", elevationMm: 0 })];
  const part = (id: string, min: number[], max: number[]) => elements.push(
    row(id + "-type", "part_type", { definition: { familyName: "Box", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
      geometry: [{ kind: "box", center: min.map((v, i) => (v + max[i]!) / 2), size: min.map((v, i) => max[i]! - v) }], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" } } }),
    row(id, "part", { typeId: id + "-type", levelId: "L", position: { x: 0, y: 0 }, offsetMm: 0, rotationDeg: 0, values: {}, mark: id }));
  part("head", [X(70) - 20, -10, 0], [X(70), 10, 20]);
  if (work !== undefined) part("work", [work, -40, 0], [work + 50, 40, 20]);
  return { modelId: "clamp", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: Object.fromEntries(elements.map((e) => [e.id, e])) };
}
const latch = (stop: number | undefined, to: number, extra: Partial<LatchMove> = {}, work?: number) => checkLatchMove(bench(work), {
  kind: "latch", chain: clamp(stop), frame: { originMm: [0, 0, 0], plane: "xy" }, links: { plunger: "head" }, from: 70, to, start: start(70), output: "bar", load: -1, ...extra,
}, []);
const rowOf = (a: ReturnType<typeof latch>, id: string) => a.proof.requirements.find((x) => x.id === id);

describe("an over-centre latch", () => {
  it("closes past the dead centre onto its stop at −8°: locked, with the dead centre and the snap pinned", () => {
    const a = latch(-8, -8);
    expect(a.state).toBe("clear");
    expect(a.latch.state).toBe("over-centre");
    const [lo, hi] = a.latch.deadCentre!;
    expect(Math.min(lo, hi)).toBeLessThanOrEqual(0);
    expect(Math.max(lo, hi)).toBeGreaterThanOrEqual(0);
    expect(Math.abs(hi - lo)).toBeLessThan(1e-3);
    expect(a.latch.overCentre[0]).toBeGreaterThan(7.999);
    expect(a.latch.overCentre[1]).toBeLessThan(8.001);
    const snap = X(0) - X(-8); // 0.8165 mm
    expect(a.latch.snap![0]).toBeLessThanOrEqual(snap + 1e-9);
    expect(a.latch.snap![1]).toBeGreaterThanOrEqual(snap - 1e-9);
    expect(a.latch.snap![1] - a.latch.snap![0]).toBeLessThan(1e-3);
    expect(rowOf(a, "latch:over-centre")?.status).toBe("met");
    expect(a.proof.assumes.map((x) => x.id)).toContain("latch-rigid-no-play");
  });
  it("asks for 10° over centre and a 1 mm snap: both rows short, the move still Clear", () => {
    const a = latch(-8, -8, { minOverCentre: 10, minSnap: 1 });
    expect(a.state).toBe("clear");
    expect(rowOf(a, "latch:over-centre")?.status).toBe("short");
    expect(rowOf(a, "latch:snap")?.status).toBe("short");
  });
  it("a stop at +5° is short of centre: the load opens it, and the dead centre is found 5° past the stop", () => {
    const a = latch(5, 5);
    expect(a.latch.state).toBe("short-of-centre");
    expect(a.latch.overCentre[1]).toBeLessThan(-4.999);
    expect(a.latch.overCentre[0]).toBeGreaterThan(-5.001);
    expect(rowOf(a, "latch:over-centre")?.status).toBe("short");
  });
  it("a load pulling the bar outward opens even a past-centre clamp", () => {
    const a = latch(-8, -8, { load: 1 });
    expect(a.latch.state).toBe("short-of-centre");
    expect(rowOf(a, "latch:over-centre")?.status).toBe("short");
  });
  it("with no stop at −8° there is nothing to push on: Not proven", () => {
    const a = latch(undefined, -8);
    expect(a.latch).toMatchObject({ state: "not-proven", reason: "latch-stop-undeclared" });
    expect(rowOf(a, "latch:over-centre")?.status).toBe("not_proven");
  });
  it("work thicker than the peak stops the plunger before the dead centre: Blocked", () => {
    const a = latch(-8, -8, {}, X(0) - 0.4);
    expect(a.state).toBe("blocked");
  });
  it("every slope enclosure holds the true rate at its piece's middle, and the signs flip once, at 0°", () => {
    const sc = scanFolds(clamp(), { from: 70, to: -8, start: start(70) }, "bar");
    expect(sc.state).toBe("certified");
    for (const p of sc.pieces) {
      const t = (p.from + p.to) / 2;
      if (p.slope) { expect(p.slope[0]).toBeLessThanOrEqual(dX(t) + 1e-12); expect(p.slope[1]).toBeGreaterThanOrEqual(dX(t) - 1e-12); }
      if (p.sign !== 0) expect(Math.sign(dX(t))).toBe(p.sign);
    }
    expect(sc.folds).toHaveLength(1);
    expect(sc.folds[0]!.kind).toBe("peak");
  });
  it("a rate over a 5° segment is wider but sound, and a segment too wide to enclose gives null, not a guess", () => {
    const p = certifyChain(clamp(), { from: 40, to: 20, start: start(40), maxStep: 5 });
    let enclosed = 0;
    for (const seg of p.segments) {
      const s = chainSlope(clamp(), seg, "bar");
      if (!s) continue;
      enclosed++;
      for (const t of [seg.from, seg.to, (seg.from + seg.to) / 2]) { expect(s[0]).toBeLessThanOrEqual(dX(t)); expect(s[1]).toBeGreaterThanOrEqual(dX(t)); }
    }
    expect(enclosed).toBeGreaterThan(0);
  });
});
