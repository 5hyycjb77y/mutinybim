/** @jest-environment node */
// Tier "M", a globoidal indexer with roller hand-over (crossed-globoid.ts, corpus M271): an 8-roller turret over a full
// revolution (8 input turns). Closed forms accepted (each roller's δ = asin(ρ/L), the hand-over windows, index =
// 45° ± play, the dwell lock ± play/2); a short rib's float and an oversized roller's jam witnessed; a hand-over at
// the edge Not proven; ≥ 12 tampers refused by the zero-import checker (crossed-globoid-witness.ts); in plain node,
// well under 5 s.
import { checkGloboidMove, globoidCurrent, globoidG, recheckGloboid, sealGlob, type GloboidAnswer, type GloboidWitness } from "../src/geometry/crossed-globoid";
import { checkGloboidWitness } from "../src/geometry/crossed-globoid-witness";
import { indexer, INDEXER_BASE, INDEXER_PRESETS, indexerRib, type Indexer } from "../src/geometry/crossed-globoid-templates";
import { checkCamWitness } from "../src/geometry/crossed-cam-witness";
import { checkCamMove } from "../src/geometry/crossed-cam";
import { globoidalIndexer, GLOBOIDAL_DEFAULTS } from "../src/geometry/crossed-cam-templates";

// Millisecond ceilings hold on calibrated machines; shared CI runners set MUTINYBIM_PERF_BUDGETS=relative.
const ABSOLUTE_BUDGETS = process.env.MUTINYBIM_PERF_BUDGETS !== "relative";

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const reseal = (w: GloboidWitness): GloboidWitness => sealGlob(w);
const fx = (o: Partial<Indexer> = {}) => ({ ...INDEXER_BASE, ...o });
const t0 = performance.now();
const healthy = checkGloboidMove(indexer(fx(INDEXER_PRESETS.healthy))), short = checkGloboidMove(indexer(fx(INDEXER_PRESETS["short-rib"])));
const jam = checkGloboidMove(indexer(fx(INDEXER_PRESETS.oversized))), edge = checkGloboidMove(indexer(fx(INDEXER_PRESETS.edge)));
const row = (a: GloboidAnswer, id: string) => a.rows.find((r) => r.id === id)!;
const D = (x: number) => (x * 180) / Math.PI, beta = indexerRib(INDEXER_BASE);
/** The input angle where g reaches a value in the index of turn n (the test's own bisection on the float law). */
function thetaAtG(spec: ReturnType<typeof indexer>, g: number, n: number): number {
  let lo = 360 * n + spec.index.from, hi = 360 * n + spec.index.to;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (globoidG(spec, m) < g) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

describe("closed forms", () => {
  it("each roller's δ encloses asin(ρ/L); the rib leaves the declared play: p − 2β − 2δ = 0.5 arcmin", () => {
    const d = healthy.witness.travel.deltas[0]!, exact = D(Math.asin(10 / 60));
    expect(d[0] <= exact && exact <= d[1]).toBe(true);
    expect(d[1] - d[0]).toBeLessThan(1e-6);
    expect((45 - 2 * beta - 2 * exact) * 60).toBeCloseTo(0.5, 9);
  });
  it("healthy over a full turret revolution: Clear, held every way, index and lock met; the reader agrees", () => {
    expect(healthy).toMatchObject({ verdict: "clear", stop: "certified", verified: [0, 2880], travelTo: 2880 });
    expect(healthy.rows.map((r) => [r.id, r.status])).toEqual([["held", "met"], ["index", "met"], ["lock", "met"]]);
    expect(recheckGloboid(clone(healthy.witness))).toMatchObject({ ok: true, verdict: "clear", verified: [0, 2880], rows: [{ status: "met" }, { status: "met" }, { status: "met" }] });
  });
  it("each index is one pitch: 8 indexes, each Δψ within 45° ± the play (0.5 arcmin), enclosing it", () => {
    const r = row(healthy, "index");
    expect(r.pieces).toHaveLength(8);
    for (const p of r.pieces) {
      expect(p.value[0]).toBeGreaterThan(45 - 0.5 / 60 - 1e-5); expect(p.value[0]).toBeLessThanOrEqual(45 - 0.5 / 60 + 1e-9);
      expect(p.value[1]).toBeLessThan(45 + 0.5 / 60 + 1e-5); expect(p.value[1]).toBeGreaterThanOrEqual(45 + 0.5 / 60 - 1e-9);
    }
  });
  it("the dwell lock: the turret within ±play/2 = ±0.25 arcmin of its nominal in every dwell segment", () => {
    const r = row(healthy, "lock");
    expect(r.enclosure![0]).toBeGreaterThan(-0.2501); expect(r.enclosure![1]).toBeLessThan(0.2501);
    expect(r.enclosure![0]).toBeLessThanOrEqual(-0.25); expect(r.enclosure![1]).toBeGreaterThanOrEqual(0.25);
  });
  it("hand-over: two per index (+ then −), rollers taking turns round the turret; each proven overlap inside the exact window, within the resolution", () => {
    const hs = healthy.handovers, spec = indexer(fx()), half = D(Math.asin(26 / 60));
    expect(hs).toHaveLength(16);
    for (const [k, h] of hs.entries()) {
      const n = Math.floor(k / 2), j = (8 - n) % 8;
      // + side: crossing −n's flank leaves at g + β = −90 + half; crossing −n−1's enters at g − 45 + β = −90 − half.
      // − side: crossing −n's flank leaves at g − β = −90 + half; crossing −n−1's enters at g − 45 − β = −90 − half.
      const s = k % 2 ? -1 : 1, base = -90 + 45 * n;
      const from = thetaAtG(spec, base + 45 - half - s * beta, n), to = thetaAtG(spec, base + half - s * beta, n);
      expect(h).toMatchObject(k % 2 ? { side: "-", leaving: (j + 7) % 8, entering: (j + 6) % 8 } : { side: "+", leaving: j, entering: (j + 7) % 8 });
      expect(h.from).toBeGreaterThanOrEqual(from); expect(h.to).toBeLessThanOrEqual(to);
      expect(h.from - from).toBeLessThan(2 / 64); expect(to - h.to).toBeLessThan(2 / 64);
    }
    expect(row(healthy, "held").handovers).toEqual(hs);
  });
});

describe("toy № 69 presets and witnessed failures", () => {
  it("a short rib (face 40 mm): the turret floats at the hand-over, held short, witnessed at its input and turret angles", () => {
    const spec = indexer(fx(INDEXER_PRESETS["short-rib"])), half = D(Math.asin(20 / 60));
    expect(short).toMatchObject({ verdict: "not_proven", stop: "float", float: { side: "+" } });
    // The gap: crossing 0's + flank gone at g = −90 + half − β, crossing −1's not yet on until g = −45 − half − β.
    const gone = thetaAtG(spec, -90 + half - beta, 0), back = thetaAtG(spec, -45 - half - beta, 0), at = short.float!.at;
    expect(at[0]).toBeGreaterThanOrEqual(gone); expect(at[1]).toBeLessThanOrEqual(back);
    expect(short.verified[1]).toBeGreaterThanOrEqual(gone - 1 / 64); expect(short.verified[1]).toBeLessThanOrEqual(gone);
    expect(short.float!.turret[0]).toBeNull();
    expect(short.float!.turret[1]).toBeGreaterThanOrEqual(globoidG(spec, at[1]) + 22.5);
    expect(row(short, "held")).toMatchObject({ status: "short", at });
    expect(checkGloboidWitness(clone(short.witness))).toMatchObject({ ok: true, verdict: "not_proven", float: { side: "+", at } });
  });
  it("roller 5 oversized (10.2 mm): Blocked as it enters, its flank jammed against roller 6's; the first jam inside the bracket", () => {
    const spec = indexer(fx(INDEXER_PRESETS.oversized)), half = D(Math.asin(26 / 60));
    expect(jam).toMatchObject({ verdict: "blocked", stop: "interference", interference: { plus: 6, minus: 5 } });
    // Roller 5's upper (−) flank, crossing 6's, comes on at g + 270 − β ≡ −90 − half: in turn 1's index.
    const on = thetaAtG(spec, -90 - half + beta - 270 + 360, 1);
    expect(jam.verified[1]).toBeLessThanOrEqual(on); expect(jam.interference!.at[0]).toBeGreaterThanOrEqual(on);
    expect(jam.interference!.at[1] - jam.verified[1]).toBeLessThan(0.01);
    expect(checkGloboidWitness(clone(jam.witness))).toMatchObject({ ok: true, verdict: "blocked", interference: { plus: 6, minus: 5 } });
    // The same roller undersized by as much: Clear, with more play.
    expect(checkGloboidMove(indexer(fx({ odd: { roller: 5, radius: 9.9 } }))).verdict).toBe("clear");
  });
  it("the face at the edge (2L·sin 22.5°): the hand-over overlap is zero at the resolution, Not proven; the travel goes on", () => {
    expect(edge).toMatchObject({ verdict: "not_proven", stop: "hand-over-possible", travelTo: 2880 });
    const spec = indexer(fx(INDEXER_PRESETS.edge)), meet = thetaAtG(spec, -67.5 - beta, 0);
    expect(Math.abs(edge.verified[1] - meet)).toBeLessThan(1 / 512);
    expect(row(edge, "held").status).toBe("not_proven");
    expect(checkGloboidWitness(clone(edge.witness))).toMatchObject({ ok: true, verdict: "not_proven", verified: edge.verified });
  });
  it("the cycloidal law: Clear and met too", () => {
    expect(checkGloboidMove(indexer(fx({ law: "cycloidal" })))).toMatchObject({ verdict: "clear", rows: [{ status: "met" }, { status: "met" }, { status: "met" }] });
  });
  it("too much play (8 arcmin) against a 1 arcmin lock: lock short (the free band reaches ±4'), the index not proven (45° ± 8'), still held", () => {
    const loose = checkGloboidMove(indexer(fx({ play: 8 })));
    expect(loose.rows.map((r) => r.status)).toEqual(["met", "not_proven", "short"]);
    expect(checkGloboidWitness(clone(loose.witness))).toMatchObject({ ok: true, rows: [{ status: "met" }, { status: "not_proven" }, { status: "short" }] });
  });
  it("a stale answer: change the fixture after the check and the old answer is no longer current", () => {
    expect(globoidCurrent(healthy, indexer(fx()))).toBe(true);
    expect(globoidCurrent(healthy, indexer(fx({ face: 51 })))).toBe(false);
    expect(globoidCurrent(healthy, indexer(fx({ odd: { roller: 2, radius: 10.01 } })))).toBe(false);
  });
  it("the cam checker refuses a globoid witness and the globoid checker a cam one (kind); round 16's one-roller indexer unchanged", () => {
    expect(checkCamWitness(clone(healthy.witness) as never)).toMatchObject({ ok: false, reason: "kind" });
    const one = checkCamMove(globoidalIndexer(GLOBOIDAL_DEFAULTS));
    expect(checkGloboidWitness(clone(one.witness) as never)).toMatchObject({ ok: false, reason: "kind" });
    expect(checkCamWitness(clone(one.witness)).ok).toBe(true);
  });
});

describe("the second reader refuses forged globoid witnesses", () => {
  const segAt = (w: any, th: number) => w.travel.segments.findIndex((s: any) => s.from <= th && th < s.to);
  const hoSeg = (w: any) => w.travel.segments.findIndex((s: any) => s.flanks.filter((f: any) => f.side === "+" && f.status === "present").length === 2);
  const tampers: [string, () => GloboidWitness, string][] = [
    ["a forged hand-over overlap", () => { const w = clone(healthy.witness) as any; w.travel.rows[0].handovers[0].from -= 1; return reseal(w); }, "row-handover"],
    ["a hand-over dropped from the row", () => { const w = clone(healthy.witness) as any; w.travel.rows[0].handovers.splice(3, 1); return reseal(w); }, "row-handover"],
    ["a forged index (narrowed to exactly 45°)", () => { const w = clone(healthy.witness) as any; w.travel.rows[1].pieces[2].value = [45, 45]; return reseal(w); }, "row-enclosure"],
    ["a dropped roller (a present flank left out)", () => { const w = clone(healthy.witness) as any; const i = hoSeg(w); w.travel.segments[i].flanks = w.travel.segments[i].flanks.filter((f: any, k: number) => !(f.side === "+" && k === w.travel.segments[i].flanks.findIndex((g: any) => g.side === "+"))); return reseal(w); }, "flank"],
    ["a roller dropped from the spec", () => { const w = clone(healthy.witness) as any; w.travel.spec.radii.pop(); return reseal(w); }, "spec"],
    ["a false met: the short rib's held row met", () => { const w = clone(short.witness) as any; w.travel.rows[0].status = "met"; return reseal(w); }, "row-status"],
    ["the float claimed held", () => { const w = clone(short.witness) as any; w.travel.segments.at(-1).state = "held"; return reseal(w); }, "state"],
    ["the edge's undecided flank claimed present", () => { const w = clone(edge.witness) as any; const i = w.travel.segments.findIndex((s: any) => s.state === "possible"); const f = w.travel.segments[i].flanks.find((x: any) => x.status === "possible"); f.status = "present"; return reseal(w); }, "flank"],
    ["an interference forged on the healthy turret", () => { const w = clone(healthy.witness) as any; const s = w.travel.segments.at(-1); s.state = "interference"; s.pair = [s.flanks.findIndex((f: any) => f.side === "+"), s.flanks.findIndex((f: any) => f.side === "-")]; return reseal(w); }, "state"],
    ["Blocked claimed clear", () => { const w = clone(jam.witness) as any; w.obstacles.verdict = "clear"; return reseal(w); }, "verdict"],
    ["the jam pinned on another roller", () => { const w = clone(jam.witness) as any; w.obstacles.event.minus = 4; return reseal(w); }, "verdict"],
    ["the edge's verified range stretched", () => { const w = clone(edge.witness) as any; w.obstacles.verified = [0, 2880]; return reseal(w); }, "verified"],
    ["a roller's δ narrowed off asin(ρ/L)", () => { const w = clone(healthy.witness) as any; const d = w.travel.deltas[3]; w.travel.deltas[3] = [d[0] + 1e-6, d[1]]; return reseal(w); }, "delta"],
    ["the law's g narrowed", () => { const w = clone(healthy.witness) as any; const s = w.travel.segments[segAt(w, 100)]; s.g = [s.g[0] + 0.01, s.g[1]]; return reseal(w); }, "law"],
    ["a turret bound forged tighter", () => { const w = clone(healthy.witness) as any; w.travel.segments[5].below += 0.001; return reseal(w); }, "turret"],
    ["a dwell lock piece forged inside the band", () => { const w = clone(healthy.witness) as any; w.travel.rows[2].pieces[0].value = [-0.1, 0.1]; return reseal(w); }, "row-enclosure"],
    ["the travel run on past the float", () => { const w = clone(short.witness) as any; const s = w.travel.segments.at(-1); w.travel.segments.push({ ...s, from: s.to, to: s.to + 1 }); w.travel.certifiedTo = s.to + 1; return reseal(w); }, "state"],
    ["a segment deleted", () => { const w = clone(healthy.witness) as any; w.travel.segments.splice(40, 1); return reseal(w); }, "segment-range"],
    ["the variant stripped", () => { const w = clone(healthy.witness) as any; delete w.variant; return w; }, "kind"],
    ["the rib edited, not resealed", () => { const w = clone(healthy.witness) as any; w.travel.spec.rib += 0.1; return w; }, "travel-digest"],
    ["a stored number edited, not resealed", () => { const w = clone(healthy.witness) as any; w.travel.segments[3].g[1] += 1e-9; return w; }, "stored-digest"],
  ];
  for (const [name, make, fault] of tampers) it(`${name}: ${fault}`, () => {
    const c = checkGloboidWitness(make());
    expect(c.ok).toBe(false);
    expect((c as { reason: string }).reason).toBe(fault);
  });
  it(`${tampers.length} tampers, every one refused`, () => expect(tampers.length).toBeGreaterThanOrEqual(12));
  it("the whole file's proofs run in well under 5 s", () => { if (ABSOLUTE_BUDGETS) expect(performance.now() - t0).toBeLessThan(5000); });
});
