/** @jest-environment node */
import { linearAnnulusForce, metalCell, plateGate, plateSolve, solidPlateCentre, timoshenkoCentre, verifyRoot, type MetalDiaphragm } from "../src/geometry/diaphragm";
import { checkDiaphragmWitness } from "../src/geometry/diaphragm-witness";
import { proveRegulator, type RegulatorAnswer } from "../src/geometry/diaphragm-regulator";
import { EPDM_RECORD, METAL_DIAPHRAGM, RUBBER_DIAPHRAGM, regulatorFixture } from "../src/geometry/diaphragm-fixtures";
import { COVERED_ON_DECLARED_DATA, DECLARED_DEFEATERS, curveEnclosure, declaredRows, recordProblem, type DeclaredCurveRecord } from "../src/geometry/declared-curve";

// Round 19: metal diaphragms as large-deflection plates (physics), elastomer diaphragms on declared curves, and M207.
// Every number in the fixtures is a made-up example (diaphragm-fixtures.ts), labelled as such.
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
const metal = (o: Partial<MetalDiaphragm> = {}): MetalDiaphragm => ({ ...METAL_DIAPHRAGM, ...o });

describe("the plate gates refuse before solving", () => {
  it("refuses a corrugated diaphragm as out of scope", () => expect(plateGate(metal({ form: "corrugated" }))?.gate).toBe("corrugated-out-of-scope"));
  it("refuses an anisotropic plate", () => expect(plateGate(metal({ isotropic: false }))?.gate).toBe("not-isotropic"));
  it("refuses a plate past the declared thin limit", () => expect(plateGate(metal({ h: [1.4, 1.42] }))?.gate).toBe("not-thin"));
  it("refuses an undeclared thin limit (no default)", () => expect(plateGate(metal({ validity: { slopeMax: METAL_DIAPHRAGM.validity.slopeMax! } }))?.gate).toBe("thin-limit-undeclared"));
  it("passes the example plate", () => expect(plateGate(METAL_DIAPHRAGM)).toBeNull());
});

describe("benchmarks", () => {
  // Small load: the classic centre deflection w0 = qa⁴/64D, i.e. w0/h = Q/64 with Q = qa⁴/(Dh).
  it("matches qa⁴/64D at a small load (membrane stiffening only lowers it)", () => {
    const r = solidPlateCentre([0.64, 0.64], [0.3, 0.3]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.w0[1]).toBeLessThanOrEqual(0.01);
    expect(r.w0[0]).toBeGreaterThan(0.01 * (1 - 2e-4));
  });
  // Large load: Timoshenko & Woinowsky-Krieger §97, clamped immovable edge, ν = 0.3: w0/h + 0.488(w0/h)³ = qa⁴/(64Dh),
  // an energy-method approximation; the validated solution sits a few per cent below it, the gap growing with load.
  for (const Q of [64, 200, 400]) it(`agrees with Timoshenko's large-deflection formula within 6 % at Q = ${Q}`, () => {
    const r = solidPlateCentre([Q, Q], [0.3, 0.3]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const t = timoshenkoCentre(Q);
    expect(r.w0[1] - r.w0[0]).toBeLessThan(1e-3 * t);
    expect(Math.abs(r.w0[0] / t - 1)).toBeLessThan(0.06);
    expect(r.w0[1]).toBeLessThan(Q / 64);
  });
  it("matches the small-deflection annulus (boss plate) at a tiny stroke", () => {
    const d = metal({ h: [0.4, 0.4], material: { ...METAL_DIAPHRAGM.material, E: { band: [193000, 193000], source: "point" }, nu: { band: [0.3, 0.3], source: "point" } } });
    const W0 = 0.005, P: [number, number][] = [[0.3, 0.3], [W0, W0]];
    const m = plateSolve("ndbare", d, P.map((x) => x[0]), [0, 0, 0])!;
    const v = verifyRoot("ndbare", d, P, m)!;
    const lam = (12 * 0.91 * 25 ** 4) / (193000 * 0.4 ** 4), F = (2 * Math.PI * 625 * v.K[2]![0]) / lam;
    const D = (193000 * 0.4 ** 3) / (12 * 0.91), lin = linearAnnulusForce(25, 12, D, 0, W0 * 0.4);
    expect(Math.abs(F / lin - 1)).toBeLessThan(1e-3);
  });
  it("encloses the small-deflection effective area at the open stop", () => {
    const c = metalCell(METAL_DIAPHRAGM, [297, 303], [19.4, 20.6], [0, 0.02], { balance: [0, 0, 0], bare: [0, 0, 0] })!;
    const D = (193000 * 0.4 ** 3) / (12 * 0.91), Alin = linearAnnulusForce(25, 12, D, 1, 0);
    expect(c.claims.Aeff[0]).toBeLessThan(Alin);
    expect(c.claims.Aeff[1]).toBeGreaterThan(Alin);
  });
});

describe("declared curves (class C)", () => {
  it("accepts the example record", () => expect(recordProblem(EPDM_RECORD)).toBeNull());
  it("refuses a record with no dwell", () => expect(recordProblem({ ...EPDM_RECORD, dwell: { value: NaN, source: "x" } })).toMatch("dwell"));
  it("refuses to extrapolate outside the domain", () => expect(curveEnclosure(EPDM_RECORD, "force", [0.3, 0.5])).toBeNull());
  it("encloses monotonically between points", () => expect(curveEnclosure(EPDM_RECORD, "force", [0.1, 0.2], "loading")).toEqual([3, 8.5]));
  it("leaves return home not proven on a loading-only curve", () => {
    const rec: DeclaredCurveRecord = { ...EPDM_RECORD, loadingDirection: { value: "loading", source: "x" }, curves: EPDM_RECORD.curves.filter((c) => c.direction === "loading") };
    const rows = declaredRows(rec, { travel: [0, 0.2], temperature: [5, 40], fluid: "water", returnHome: { restForce: [297, 303], cells: [[0, 0.2]] } });
    expect(rows.find((r) => r.id === "return-home")).toMatchObject({ status: "not_proven", label: COVERED_ON_DECLARED_DATA });
  });
  it("lists the five defeaters", () => expect(DECLARED_DEFEATERS.map((d) => d.id)).toEqual(["hysteresis-mullins", "creep-relaxation", "fluid-swell", "temperature", "age"]));
});

describe("M207 regulator", () => {
  let mHealthy: RegulatorAnswer, mLow: RegulatorAnswer, rHealthy: RegulatorAnswer, rLow: RegulatorAnswer;
  beforeAll(() => {
    mHealthy = proveRegulator(regulatorFixture(METAL_DIAPHRAGM));
    mLow = proveRegulator(regulatorFixture(METAL_DIAPHRAGM, { inlet: [0.3, 1.2] }));
    rHealthy = proveRegulator(regulatorFixture(RUBBER_DIAPHRAGM));
    rLow = proveRegulator(regulatorFixture(RUBBER_DIAPHRAGM, { inlet: [0.3, 1.2] }));
  });
  const check = (a: RegulatorAnswer) => checkDiaphragmWitness(clone(a.witness));
  it("metal: clear over the whole inlet range, every row met, and the reader agrees", () => {
    expect(mHealthy).toMatchObject({ verdict: "clear", stop: "complete", verified: [0.8, 1.2] });
    expect(mHealthy.witness.rows.every((r) => r.status === "met")).toBe(true);
    expect(mHealthy.witness.label).toBe("physics");
    expect(check(mHealthy)).toMatchObject({ ok: true, verdict: "clear", verified: [0.8, 1.2] });
  });
  it("metal: the effective area is an enclosure per stroke cell, bracketing the rigid-centre estimate", () => {
    const A = mHealthy.area, membrane = (Math.PI * (25 * 25 + 25 * 12 + 12 * 12)) / 3;
    expect(A).toHaveLength(10);
    for (const c of A) { expect(c.A[0]).toBeLessThan(membrane); expect(c.A[1]).toBeGreaterThan(membrane); expect(c.A[1] / c.A[0]).toBeLessThan(1.3); }
  });
  it("rubber: clear, labelled covered on declared data, with its defeaters", () => {
    expect(rHealthy).toMatchObject({ verdict: "clear", stop: "complete" });
    expect(rHealthy.witness.label).toBe(COVERED_ON_DECLARED_DATA);
    expect(rHealthy.witness.defeaters).toHaveLength(5);
    expect(check(rHealthy)).toMatchObject({ ok: true, verdict: "clear" });
  });
  it("inlet beyond range: short, witnessed at the low corner, verified prefix from the top", () => {
    for (const a of [mLow, rLow]) {
      expect(a).toMatchObject({ verdict: "blocked", stop: "short" });
      const p = a.witness.pieces.find((x) => x.status === "short")!;
      expect(p.witness).toMatchObject({ inlet: 0.3, regime: "open-stop" });
      expect(a.verified![1]).toBe(1.2);
      expect(check(a)).toMatchObject({ ok: true, verdict: "blocked" });
    }
  });
  it("diaphragm past its valid stroke: not proven, model out of range", () => {
    const a = proveRegulator(regulatorFixture(METAL_DIAPHRAGM, { valve: { ...regulatorFixture(METAL_DIAPHRAGM).valve, seatStroke: 0.3 } }));
    expect(a).toMatchObject({ verdict: "not_proven", stop: "model-out-of-range", verified: null });
    expect(a.witness.rows.find((r) => r.id === "model-validity")?.status).not.toBe("met");
    expect(a.witness.rows.find((r) => r.id === "stroke-in-domain")?.status).toBe("not_proven");
    expect(check(a)).toMatchObject({ ok: true, verdict: "not_proven" });
  });
  it("rubber curve asked to extrapolate: refused, never a number", () => {
    const a = proveRegulator(regulatorFixture(RUBBER_DIAPHRAGM, { valve: { ...regulatorFixture(RUBBER_DIAPHRAGM).valve, seatStroke: 0.6 } }));
    expect(a).toMatchObject({ verdict: "not_proven", stop: "model-out-of-range", verified: null });
    expect(a.witness.gate).toBe("extrapolation-refused");
    expect(a.witness.cells).toHaveLength(0);
    expect(check(a)).toMatchObject({ ok: true, verdict: "not_proven" });
  });
  it("rubber with a loading-only record: return home not proven, so not clear", () => {
    const rec: DeclaredCurveRecord = { ...EPDM_RECORD, loadingDirection: { value: "loading", source: "x" }, curves: EPDM_RECORD.curves.filter((c) => c.direction === "loading") };
    const a = proveRegulator(regulatorFixture({ ...RUBBER_DIAPHRAGM, record: rec }));
    expect(a.witness.rows.find((r) => r.id === "return-home")?.status).toBe("not_proven");
    expect(a.verdict).toBe("not_proven");
    expect(check(a)).toMatchObject({ ok: true, verdict: "not_proven" });
  });
  it("a corrugated metal diaphragm is gated, and the reader accepts the refusal", () => {
    const a = proveRegulator(regulatorFixture(metal({ form: "corrugated" })));
    expect(a).toMatchObject({ verdict: "not_proven", stop: "model-out-of-range" });
    expect(check(a)).toMatchObject({ ok: true, verdict: "not_proven" });
  });

  describe("the checker refuses tampering", () => {
    const M = () => clone(mHealthy.witness) as any, ML = () => clone(mLow.witness) as any, R = () => clone(rHealthy.witness) as any;
    const D = (193000 * 0.4 ** 3) / (12 * 0.91);
    const cases: [string, () => any, string][] = [
      ["a forged effective area", () => { const w = M(); w.cells[3].claims.Aeff = w.cells[3].claims.Aeff.map((x: number) => x * 0.97); return w; }, "claims"],
      ["a dropped membrane term (the outlet from small-deflection theory)", () => { const w = M(); const c = w.cells[6], s = c.s[1] * 1; const Alin = linearAnnulusForce(25, 12, D, 1, 0), Fb = linearAnnulusForce(25, 12, D, 0, s); c.claims.pOut = [(297 + 19.4 * s - Fb) / Alin, (303 + 20.6 * s - Fb) / Alin]; return w; }, "claims"],
      ["a forged Krawczyk box", () => { const w = M(); w.cells[2].balance.X = w.cells[2].balance.X.map((x: [number, number]) => [x[0] + 0.4 * (x[1] - x[0]), x[1]]); return w; }, "krawczyk"],
      ["a forged preconditioner", () => { const w = M(); w.cells[4].balance.Y = w.cells[4].balance.Y.map((r: number[]) => r.map(() => 0)); return w; }, "krawczyk"],
      ["a forged bare-plate force", () => { const w = M(); w.cells[1].claims.Fbare = w.cells[1].claims.Fbare.map((x: number) => x * 0.9); return w; }, "claims"],
      ["a forged stress", () => { const w = M(); w.cells[9].claims.stress[2].vm = w.cells[9].claims.stress[2].vm.map((x: number) => x / 2); return w; }, "claims"],
      ["a forged whole-plate envelope", () => { const w = M(); w.cells[9].claims.envelopeVm *= 0.8; return w; }, "claims"],
      ["a tiling gap", () => { const w = M(); w.cells.splice(5, 1); return w; }, "tiling"],
      ["a forged continuity flag", () => { const w = M(); w.linked = false; return w; }, "link"],
      ["a forged outlet band", () => { const w = M(); w.fixture.outletBand = [0.3, 0.45]; return w; }, "pieces"],
      ["a forged piece witness", () => { const w = ML(); const p = w.pieces.find((x: any) => x.status === "short"); p.witness.outlet = [0.3, 0.3]; return w; }, "pieces"],
      ["a forged verdict (blocked → clear)", () => { const w = ML(); w.verdict = "clear"; return w; }, "rows"],
      ["a forged verified range", () => { const w = ML(); w.verified = [0.3, 1.2]; return w; }, "rows"],
      ["a thick plate passed off as thin", () => { const w = M(); w.fixture.diaphragm.validity.thinMax.value = 0.01; return w; }, "fixture"],
      ["model validity claimed past the reversible limit", () => { const w = M(); w.fixture.diaphragm.material.reversibleLimit.band = [300, 310]; return w; }, "rows"],
      ["a metal answer labelled declared", () => { const w = M(); w.label = COVERED_ON_DECLARED_DATA; return w; }, "claims"],
      ["a declared curve extrapolated outside its domain", () => { const w = R(); w.fixture.diaphragm.record.domain.band = [0, 0.6]; w.fixture.valve.seatStroke = 0.5; w.cells[9].s = [0.18, 0.5]; return w; }, "curve"],
      ["a loading-only curve claiming return home", () => { const w = R(); w.fixture.diaphragm.record.loadingDirection.value = "loading"; return w; }, "curve"],
      ["a forged rubber effective area", () => { const w = R(); w.cells[0].claims.Aeff = [1200, 1250]; return w; }, "claims"],
      ["a rubber answer labelled physics", () => { const w = R(); w.label = "physics"; return w; }, "curve"],
      ["a rubber answer with its defeaters dropped", () => { const w = R(); w.defeaters = w.defeaters.slice(0, 3); return w; }, "curve"],
      ["the operating temperature outside the record", () => { const w = R(); w.fixture.diaphragm.temperature = [5, 80]; return w; }, "curve"],
    ];
    for (const [name, make, fault] of cases) it(`refuses ${name} (${fault})`, () => expect(checkDiaphragmWitness(make())).toMatchObject({ ok: false, fault }));
    it("counts at least 15 distinct tampers", () => expect(cases.length).toBeGreaterThanOrEqual(15));
  });
});
