/** @jest-environment node */
import { checkWinding, windingCurrent, windingDigest, windLandingClosedForm, WINDING_BASE, WINDING_PRESETS, type WindingFixture, type WindingWitness } from "../src/geometry/going";
import { checkWindingWitness, goingSha } from "../src/geometry/going-witness";

// "The Going Train" (toy № 68), Key mode: the key winds the barrel arbor; the click must re-engage every ratchet tooth
// (round 11's camReengages holds it down; its fall off each tip is proven against the rising ramp), and maintaining
// power must keep the train driven while the key turns. Re-derived by going-witness.ts, which imports nothing.
const run = (o: Partial<WindingFixture> = {}) => checkWinding({ ...WINDING_BASE, ...o });
const copy = (w: WindingWitness): any => JSON.parse(JSON.stringify(w));
const reseal = (w: any) => { const { digest: _d, ...body } = w; return { ...body, digest: windingDigest(body) }; };
const healthy = run(WINDING_PRESETS.healthy), weak = run(WINDING_PRESETS["weak-click"]), noMp = run(WINDING_PRESETS["no-maintaining"]), edge = run(WINDING_PRESETS["click-edge"]);
const statuses = (a: typeof healthy) => a.rows.map((r) => r.status);

describe("winding: ratchet, click and maintaining power, cell by cell", () => {
  it("healthy: the click lands on all 23 teeth past the first, ≥ 1.14 mm deep; Harrison's spring keeps the drive above 394 N·mm: met", () => {
    expect(healthy).toMatchObject({ verdict: "clear", stop: "certified", requested: [0, 360], verified: [0, 360], backRunTeeth: 1, stopCell: null });
    expect(healthy.landings.map((l) => l.tooth)).toEqual(Array.from({ length: 23 }, (_, i) => i + 1));
    expect(healthy.rows[0]!.achieved[0]).toBeGreaterThan(1.14);
    expect(healthy.rows[1]!.achieved[0]).toBeGreaterThan(394);
    expect(statuses(healthy)).toEqual(["met", "met"]);
    // Each tooth: ride, fall off the tip, land, ride.
    const t3 = healthy.cells.filter((c) => c.tooth === 3).map((c) => c.phase);
    expect([...new Set(t3)]).toEqual(["fall", "land", "ride"]);
    expect(checkWindingWitness(copy(healthy.witness))).toMatchObject({ ok: true, stop: "certified", verdict: "clear", verified: [0, 360], status: ["met", "met"] });
  });
  it("a weak click (0.3 mN): it lands 0.344–0.352 mm deep on tooth 1, under the 0.4 mm face: slips, witnessed at 25.6°", () => {
    expect(weak).toMatchObject({ verdict: "not_proven", stop: "click-slips", verified: [0, 25.6], backRunTeeth: null });
    const l = weak.stopCell!.landing!;
    expect(l.tooth).toBe(1);
    expect(l.depth[1]).toBeLessThan(0.4);
    const closed = windLandingClosedForm(WINDING_BASE, 0.0003);
    expect(l.depth[0]).toBeLessThanOrEqual(closed); expect(l.depth[1]).toBeGreaterThanOrEqual(closed);
    expect(weak.stopCell!.a[0]).toBeCloseTo(25.6, 9);
    expect(statuses(weak)).toEqual(["short", "not_proven"]);
    expect(checkWindingWitness(copy(weak.witness))).toMatchObject({ ok: true, stop: "click-slips", status: ["short", "not_proven"] });
  });
  it("faster winding needs a stronger click: the healthy spring at 3600°/s still holds; 0.45 mN at 720°/s does not", () => {
    expect(run({ windingSpeed: 3600, resolution: 0.1 })).toMatchObject({ stop: "certified" });
    expect(run({ spring: { preload: 0.00045, rate: 0 }, windingSpeed: 720 })).toMatchObject({ stop: "click-slips" });
  });
  it("no maintaining power: the drive while winding is −5 .. −0.5 N·mm from the first cell: short; the reader accepts an EMPTY range", () => {
    expect(noMp).toMatchObject({ verdict: "not_proven", stop: "train-reverses", verified: [0, 0] });
    expect(noMp.stopCell!.a).toEqual([0, 0.1]);
    expect(noMp.rows[1]!.achieved[1]).toBeLessThan(0);
    expect(statuses(noMp)).toEqual(["not_proven", "short"]);
    expect(checkWindingWitness(copy(noMp.witness))).toMatchObject({ ok: true, cells: 0, verified: [0, 0], stop: "train-reverses" });
  });
  it("a Harrison spring too stiff for a long wind (0.07° of reserve) runs down: its zero bracketed in one cell at 1422°, not proven", () => {
    // 400 − 6000·(30/3600)·t falls to the residual's 5 N·mm at t = 7.9 s, θ = 1422°: that cell's drive straddles 0.
    const soft = run({ maintaining: { kind: "harrison", rate: 6000 }, windAngle: 3600, resolution: 0.5 });
    expect(soft).toMatchObject({ stop: "drive-unresolved", verified: [0, 1421.5] });
    expect(soft.stopCell!.a).toEqual([1421.5, 1422]);
    expect(soft.stopCell!.drive[0]).toBeLessThanOrEqual(0);
    expect(checkWindingWitness(copy(soft.witness))).toMatchObject({ ok: true, stop: "drive-unresolved", verified: [0, 1421.5] });
  });
  it("a click face at the resolution's edge: 0.1° cannot decide 0.405 mm (not proven, a prefix verified); 0.01° does", () => {
    expect(edge).toMatchObject({ verdict: "not_proven", stop: "click-unresolved" });
    const l = edge.stopCell!.landing!;
    expect(l.depth[0]).toBeLessThan(0.405); expect(l.depth[1]).toBeGreaterThan(0.405);
    expect(edge.verified[1]).toBeGreaterThan(0); expect(edge.verified[1]).toBeLessThan(360);
    expect(statuses(edge)).toEqual(["not_proven", "not_proven"]);
    expect(checkWindingWitness(copy(edge.witness))).toMatchObject({ ok: true, stop: "click-unresolved" });
    expect(run({ ...WINDING_PRESETS["click-edge"], windAngle: 30, resolution: 0.01 })).toMatchObject({ stop: "certified", verdict: "clear" });
  });
  it("a click spring that pulls up: camReengages refuses at the first cell: lift-off", () => {
    const up = run({ spring: { preload: [-0.1, 0.2], rate: 0 } });
    expect(up).toMatchObject({ stop: "click-lift-off", verified: [0, 0] });
    expect(checkWindingWitness(copy(up.witness)).ok).toBe(true);
  });
  it("a stale answer, and the digest's own SHA-256 over stored (2^-30 grid) numbers", () => {
    expect(windingCurrent(healthy, { ...WINDING_BASE })).toBe(true);
    expect(windingCurrent(healthy, { ...WINDING_BASE, ...WINDING_PRESETS["weak-click"] })).toBe(false);
    const { digest, ...body } = copy(healthy.witness);
    expect(goingSha(body)).toBe(digest);
    for (const c of healthy.cells.slice(240, 300)) for (const x of [...c.depth, ...c.drive, ...(c.fallEnd ?? []), ...(c.rampEnd ?? [])]) expect(Number.isInteger(x * 2 ** 30)).toBe(true);
  });
});

describe("the second reader refuses forged winding witnesses", () => {
  const firstLand = (w: any) => w.cells.findIndex((c: any) => c.landing);
  const tampers: [string, () => any, string][] = [
    ["a ratchet tip moved (resolution 0.07: the cells no longer tile)", () => { const w = copy(healthy.witness); w.fixture.resolution = 0.07; return reseal(w); }, "tiling"],
    ["a forged tooth count (ratchet 25, cells kept)", () => { const w = copy(healthy.witness); w.fixture.ratchetTeeth = 25; return reseal(w); }, "enclosure"],
    ["a forged click engagement (the weak landing deepened)", () => { const w = copy(weak.witness); const l = w.claims.stopCell.landing; l.depth = [0.41, 0.42]; return reseal(w); }, "landing"],
    ["a false met on the weak click", () => { const w = copy(weak.witness); w.claims.rows[0].status = "met"; return reseal(w); }, "rows"],
    ["a weak click claimed certified", () => { const w = copy(weak.witness); w.claims.stop = "certified"; return reseal(w); }, "stop"],
    ["a forged landing tooth", () => { const w = copy(healthy.witness); w.cells[firstLand(w)].landing.tooth = 2; return reseal(w); }, "landing"],
    ["a fall relabelled ride", () => { const w = copy(healthy.witness); const c = w.cells.find((x: any) => x.phase === "fall"); c.phase = "ride"; return reseal(w); }, "phase"],
    ["a narrowed ramp depth", () => { const w = copy(healthy.witness); const d = w.cells[7].depth, m = (d[0] + d[1]) / 2; w.cells[7].depth = [m, m]; return reseal(w); }, "enclosure"],
    ["a forged fall", () => { const w = copy(healthy.witness); const c = w.cells.find((x: any) => x.phase === "fall"); c.fallEnd = [0, 0]; return reseal(w); }, "enclosure"],
    ["forged drive (no maintaining power, drive claimed positive)", () => { const w = copy(noMp.witness); w.claims.stopCell.drive = [1, 2]; return reseal(w); }, "drive"],
    ["maintaining power deleted, claims kept", () => { const w = copy(healthy.witness); w.fixture.maintaining = null; return reseal(w); }, "drive"],
    ["a false met on the drive row", () => { const w = copy(noMp.witness); w.claims.rows[1].status = "met"; return reseal(w); }, "rows"],
    ["a skipped cell", () => { const w = copy(healthy.witness); w.cells.splice(100, 1); return reseal(w); }, "tiling"],
    ["a forged verified range", () => { const w = copy(weak.witness); w.claims.verified = [0, 360]; return reseal(w); }, "range"],
    ["a forged verdict", () => { const w = copy(edge.witness); w.claims.verdict = "clear"; return reseal(w); }, "verdict"],
    ["a forged back-run", () => { const w = copy(weak.witness); w.claims.backRunTeeth = 1; return reseal(w); }, "rows"],
    ["a forged winding speed", () => { const w = copy(healthy.witness); w.fixture.windingSpeed = 360; return reseal(w); }, "drive"],
    ["a truncated winding still claiming certified", () => { const w = copy(healthy.witness); w.cells.splice(3000); return reseal(w); }, "stop"],
    ["a landing deleted from the claims", () => { const w = copy(healthy.witness); w.claims.landings.pop(); return reseal(w); }, "landing"],
    ["a stale digest (engagement edited, not resealed)", () => { const w = copy(healthy.witness); w.fixture.engagement = 1.19; return w; }, "digest"],
  ];
  for (const [name, make, fault] of tampers) it(`${name}: ${fault}`, () => {
    const c = checkWindingWitness(make());
    expect(c.ok).toBe(false);
    expect((c as { fault: string }).fault).toBe(fault);
  });
  it(`${tampers.length} tampers, every one refused`, () => expect(tampers.length).toBeGreaterThanOrEqual(12));
});
