/** @jest-environment node */
import type { ElasticRow } from "../src/geometry/elastic-types";
import type { NotchHinge, NotchStageFixture, NotchStageWitness } from "../src/geometry/notch-stage";
import { NOTCH_GATES, NOTCH_PW_MODEL_ERROR, certifyBox, checkNotchStage, neckStrain, notchCompliance, notchDigests, notchH, notchKtSmith, sameRoot, stageCell, type KktSystem } from "../src/geometry/notch-stage";
import { checkNotchStageWitness } from "../src/geometry/notch-stage-witness";
import { mul, pt, recip, scale, sqr, sub, type I } from "../src/geometry/interval";

const div = (a: I, b: I): I => mul(a, recip(b));

// M359, Ethel's drawing-table pen on a four-notch-hinge flexure stage (round 18). Synthetic but sourced: 7075-T6 numbers
// are bands around ASM Aerospace Specification Metals' data sheet values (E 71.7 GPa, Sy 503, Sut 572, fatigue 159 MPa
// at 5e8 cycles, R.R. Moore); the drawing tolerances, the reversible limit, the axial Kt band and the two declared gates
// are the test's own. Hinges sit inside the cited t/R range [0.05, 0.15) (Yong, Lu & Handley 2008, §3.1): t/R ≈ 0.055.
const c = (lo: number, hi: number, source: string) => ({ band: [lo, hi] as const, source });
const hinge = (id: NotchHinge["id"], t = 0.55, R = 10): NotchHinge => ({
  id, t: c(t * 0.99, t * 1.01, "drawing: neck ±1 % (wire EDM)"), R: c(R * 0.995, R * 1.005, "drawing: notch radius ±0.5 %"), b: c(9.98, 10.02, "drawing: plate 10 ± 0.02 mm"),
  KtBend: c(1.012, 1.013, "Smith, Flexures (2000): (1 + t/2R)^(9/20) over the bands (notchKtSmith)"), KtAxial: c(1, 1.5, "test stand-in band; axial stress is under 1 % of bending here"),
});
const pen = (max: number, o: Partial<NotchStageFixture> = {}): NotchStageFixture => ({
  id: "ethel-pen", legLength: 120, width: 60, pen: [30, 0], hinges: [hinge("A"), hinge("B"), hinge("C"), hinge("D")],
  material: {
    id: "7075-T6 (test bands)", E: c(71000, 72000, "ASM 7075-T6: 71.7 GPa"), nu: c(0.33, 0.33, "ASM 7075-T6"), Sy: c(480, 503, "ASM 7075-T6: 503 MPa"), Sut: c(540, 572, "ASM 7075-T6: 572 MPa"),
    density: c(2.8e-6, 2.82e-6, "ASM 7075-T6: 2.81 g/cc"),
    endurance: { kind: "finite", Sf: c(150, 159, "ASM 7075-T6: 159 MPa at 5e8 cycles, completely reversed, R.R. Moore"), cycles: 5e8 },
    derating: { kind: "marin", ka: c(0.83, 0.86, "Shigley 10th ed. table 6-2, machined: 4.51·Sut^-0.265"), kb: c(1, 1, "Shigley: equivalent diameter under 2.79 mm"), kc: c(1, 1, "bending"), kd: c(1, 1, "room temperature"), ke: c(0.897, 0.897, "Shigley table 6-5: 90 % reliability"), Kf: c(1, 1, "the notch is in the history through Kt") },
    reversibleLimit: c(400, 400, "declared for this fixture: retraceable to 400 MPa, below the 0.2 % offset yield"),
  },
  load: { dir: [1, 0], max }, request: { reach: 1.6, straightness: 25, returnTol: 2 }, life: { kind: "units", units: 1e6 },
  gates: { rotationMax: { value: 0.035, source: "declared for this test fixture" }, axialRatioMax: { value: 0.1, source: "declared for this test fixture" } },
  ...o,
});
const F = { ny: 1.5, nf: 1.25 };
const copy = (w: NotchStageWitness): any => JSON.parse(JSON.stringify(w));
const reseal = (w: any) => { const { travelDigest: _a, equilibriumDigest: _b, rowsDigest: _c, digest: _d, storedDigest: _e, ...body } = w; return { ...body, ...notchDigests(body) }; };
const statusOf = (a: { rows: readonly { id: string; status: string }[] }) => Object.fromEntries(a.rows.map((r) => [r.id, r.status]));
const row = (a: { rows: readonly ElasticRow[] }, id: string) => a.rows.find((r) => r.id === id)!;
const width = (x: I) => x[1] - x[0];

const run1 = checkNotchStage(pen(2), F), run2 = checkNotchStage(pen(3), F), run3 = checkNotchStage(pen(2.5), F);

describe("the Paros–Weisbord hinge, enclosed from the integral", () => {
  // Paros & Weisbord (1965), the full equation, with β = t/(2R):
  //   Δ/M = 3/(2EbR²) · 1/(2β + β²) · [ (3 + 4β + 2β²)/((1 + β)(2β + β²)) + 6(1 + β)/(2β + β²)^(3/2) · atan(√((2 + β)/β)) ]
  const pw = (E: number, b: number, t: number, R: number) => {
    const be = t / (2 * R), q = 2 * be + be * be;
    return (3 / (2 * E * b * R * R)) * (1 / q) * ((3 + 4 * be + 2 * be * be) / ((1 + be) * q) + ((6 * (1 + be)) / q ** 1.5) * Math.atan(Math.sqrt((2 + be) / be)));
  };
  const thin = (E: number, b: number, t: number, R: number) => (9 * Math.PI * Math.sqrt(R)) / (2 * E * b * t ** 2.5);
  it("the published closed form lies inside the enclosure at stated parameters; the enclosure is 1e-7 wide", () => {
    for (const [E, b, t, R] of [[72000, 10, 0.3, 10], [200000, 5, 0.5, 2.5], [110000, 8, 1, 2], [72000, 10, 0.1, 5]] as const) {
      const C = notchCompliance(pt(E), pt(b), pt(t), pt(R)), want = pw(E, b, t, R);
      expect(C[0] <= want * (1 + 4e-16) && want * (1 - 4e-16) <= C[1]).toBe(true);
      expect(width(C) / want).toBeLessThan(2e-7);
      // The thin-hinge form (9π√R/(2Ebt^2.5)) is not what we use: at t/R = 0.5 it is 7 % off.
      if (t / R === 0.5) expect(thin(E, b, t, R) / want).toBeGreaterThan(1.06);
    }
  });
  it("over a band of ρ = R/t the mean-value form holds H at both ends and stays near the true range", () => {
    const band = notchH([29.4, 30.6]), lo = notchH(pt(29.4)), hi = notchH(pt(30.6));
    expect(band[0] <= lo[0] && hi[1] <= band[1]).toBe(true);
    // The overhang is the mean-value form's second-order term: under 0.05 % of H at ±2 % on ρ.
    expect((band[0] - lo[0]) / lo[0]).toBeGreaterThan(-5e-4); expect((band[1] - hi[1]) / hi[1]).toBeLessThan(5e-4);
  });
  it("the fixture's declared bending Kt holds Smith's (1 + t/2R)^(9/20) over its own bands", () => {
    const h = hinge("A"), k = notchKtSmith(h.t.band as I, h.R.band as I);
    expect(k[0] >= h.KtBend.band[0] && k[1] <= h.KtBend.band[1]).toBe(true);
  });
});

describe("Ethel's pen: three runs, changing only the load", () => {
  it("2 N: a full stroke inside tolerance, every row met, the checker agrees", () => {
    expect(run1.stop).toBe("complete");
    expect(statusOf(run1)).toEqual({ "trace-reach": "met", "trace-straightness": "met", "return-home": "met", "model-validity": "met", "design-margin-yield": "met", "first-cycle-yield": "met", fatigue: "met", stability: "met" });
    expect(row(run1, "return-home").value).toEqual([0, 0]);
    const s = row(run1, "trace-straightness").value;
    expect(s[1]).toBeLessThanOrEqual(25); expect(s[0]).toBeGreaterThan(10); // the bow is real, and inside 25 µm
    expect(checkNotchStageWitness(copy(run1.witness))).toMatchObject({ ok: true, cells: 64, stop: "complete" });
  });
  it("3 N: a witnessed excursion, interior, on a certified valid cell; return home still met", () => {
    const s = statusOf(run2);
    expect(s["trace-straightness"]).toBe("short");
    expect(row(run2, "trace-straightness").value[0]).toBeGreaterThan(25);
    expect(row(run2, "trace-straightness").why).toMatch("witnessed excursion over F ∈");
    expect(s["return-home"]).toBe("met"); expect(s["model-validity"]).toBe("met"); expect(s["trace-reach"]).toBe("met");
    expect(checkNotchStageWitness(copy(run2.witness))).toMatchObject({ ok: true });
  });
  it("2.5 N: the specimen bands straddle the tolerance; the model cannot settle it, so not proven", () => {
    const s = statusOf(run3), v = row(run3, "trace-straightness").value;
    expect(s["trace-straightness"]).toBe("not_proven");
    expect(v[0]! <= 25 && 25 < v[1]!).toBe(true);
    expect(s["return-home"]).toBe("met"); expect(s["trace-reach"]).toBe("met");
    expect(checkNotchStageWitness(copy(run3.witness))).toMatchObject({ ok: true });
  });
  it("the three runs share one model: same hinges, same stiffness enclosures, only the load differs", () => {
    expect(run1.witness.equilibrium.hinges).toEqual(run2.witness.equilibrium.hinges);
    expect(run1.witness.fixture.load.max).toBe(2);
  });
  it("histories are signed per face and the cycle starts and ends at the home state", () => {
    const aPlus = run1.histories.find((h) => h.point === "B+")!, aMinus = run1.histories.find((h) => h.point === "B-")!;
    expect(aPlus.samples.length).toBe(128);
    expect(aPlus.samples[0]![0] <= 0 && 0 <= aPlus.samples[0]![1]).toBe(true);
    expect(aPlus.samples[63]![0]).toBeGreaterThan(80); expect(aMinus.samples[63]![1]).toBeLessThan(-80);
  });
});

describe("factors are decision inputs: they regrade, never move the path", () => {
  it("Astra's counterexample on the stage: margin short at ny = 6, met at ny = 1, return home identical, travel and equilibrium digests unchanged", () => {
    const strict = checkNotchStage(pen(2), { ny: 6, nf: 1.25 }), loose = checkNotchStage(pen(2), { ny: 1, nf: 1.25 });
    expect(statusOf(strict)["design-margin-yield"]).toBe("short");
    expect(statusOf(loose)["design-margin-yield"]).toBe("met");
    expect(row(strict, "return-home")).toEqual(row(loose, "return-home"));
    expect(strict.witness.travelDigest).toBe(loose.witness.travelDigest);
    expect(strict.witness.equilibriumDigest).toBe(loose.witness.equilibriumDigest);
    expect(strict.witness.travelDigest).toBe(run1.witness.travelDigest);
    expect(strict.witness.rowsDigest).not.toBe(loose.witness.rowsDigest);
    expect(strict.witness.digest).not.toBe(loose.witness.digest);
    expect(checkNotchStageWitness(copy(strict.witness))).toMatchObject({ ok: true });
  });
  it("a missing factor is not proven, never defaulted; the path is untouched", () => {
    const a = checkNotchStage(pen(2), { nf: 1.25 });
    expect(statusOf(a)["design-margin-yield"]).toBe("not_proven"); expect(statusOf(a)["first-cycle-yield"]).toBe("not_proven");
    expect(row(a, "design-margin-yield").why).toMatch("not declared");
    expect(a.witness.equilibriumDigest).toBe(run1.witness.equilibriumDigest);
    expect(checkNotchStageWitness(copy(a.witness))).toMatchObject({ ok: true });
  });
});

describe("the checker refuses tampering", () => {
  const w1 = () => copy(run1.witness);
  const tamper = (w: any) => checkNotchStageWitness(w);
  const cases: [string, () => any, string][] = [
    ["a forged stiffness (stored H moved 1 %)", () => { const w = w1(); w.equilibrium.hinges[1].stored.H = w.equilibrium.hinges[1].stored.H.map((x: number) => x * 1.01); return reseal(w); }, "stiffness"],
    ["a forged stiffness (stored k narrowed)", () => { const w = w1(); const k = w.equilibrium.hinges[2].stored.k; w.equilibrium.hinges[2].stored.k = [k[0] + (k[1] - k[0]) / 3, k[1]]; return reseal(w); }, "stiffness"],
    ["a narrowed root box that misses the root", () => { const w = w1(); const X = w.equilibrium.cells[20].stored.X; X[0] = [X[0][1] - (X[0][1] - X[0][0]) / 10, X[0][1]]; return reseal(w); }, "krawczyk"],
    ["a narrowed root enclosure", () => { const w = w1(); const K = w.equilibrium.cells[20].stored.K; K[0] = [(K[0][0] + K[0][1]) / 2, K[0][1]]; return reseal(w); }, "enclosure"],
    ["a junk preconditioner", () => { const w = w1(); w.equilibrium.cells[7].stored.Y = w.equilibrium.cells[7].stored.Y.map((r: number[]) => r.map((x) => -x)); return reseal(w); }, "krawczyk"],
    ["a forged stability certificate", () => { const w = w1(); w.equilibrium.cells[5].stored.hess = [1e9, 2e9]; return reseal(w); }, "stability"],
    ["a return claim stitched from two different roots (end at another box)", () => { const w = w1(); w.travel.returnRoute.end = { cell: 63, load: 0 }; return reseal(w); }, "return"],
    ["a return claim stitched from two different roots (a second branch named)", () => { const w = w1(); w.travel.returnRoute.via = "two-certificates"; return reseal(w); }, "return"],
    ["a rectified stress history", () => { const w = w1(); const h = w.stress.stored.histories[3]; h.samples = h.samples.map(([lo, hi]: [number, number]) => [Math.min(Math.abs(lo), Math.abs(hi)), Math.max(Math.abs(lo), Math.abs(hi))]); return reseal(w); }, "history"],
    ["a defaulted safety factor (ny dropped, rows kept)", () => { const w = w1(); w.factors = { nf: 1.25 }; return reseal(w); }, "rows"],
    ["a finite-endurance 'infinite life'", () => { const w = w1(); w.fixture.life = { kind: "infinite" }; return reseal(w); }, "rows"],
    ["a declared value changed without resealing", () => { const w = w1(); w.fixture.request.straightness = 10; return w; }, "digest"],
    ["a stored number changed without resealing", () => { const w = w1(); w.equilibrium.cells[3].stored.error[1] += 1; return w; }, "digest"],
    ["a straightness claim from the endpoints (interior cells dropped)", () => { const w = w1(); w.travel.cells.splice(10, 40); w.equilibrium.cells.splice(10, 40); return reseal(w); }, "tiling"],
    ["straightness met on the run with a witnessed excursion", () => { const w = copy(run2.witness); w.rows[1].status = "met"; return reseal(w); }, "rows"],
    ["reach short on a stroke that reached", () => { const w = w1(); w.rows[0].status = "short"; return reseal(w); }, "rows"],
    ["a certified cell relabelled out of range to stop early", () => { const w = w1(); w.travel.cells.length = 31; w.equilibrium.cells.length = 31; w.travel.cells[30].status = w.equilibrium.cells[30].status = "out-of-range"; w.travel.stop = "out-of-range"; return reseal(w); }, "status"],
    ["a lowered reversible limit with the old statuses", () => { const w = w1(); w.fixture.material.reversibleLimit = { band: [100, 100], source: "x" }; return reseal(w); }, "status"],
    ["a forged notch factor (Kt halved back to 1)", () => { const w = w1(); w.fixture.hinges[1].KtBend = { band: [1, 1], source: "x" }; w.fixture.hinges[1].KtAxial = { band: [1, 1], source: "x" }; return reseal(w); }, "enclosure"],
    ["a shifted load cell", () => { const w = w1(); w.travel.cells[12].from += 1e-6; w.equilibrium.cells[12].from += 1e-6; return reseal(w); }, "tiling"],
  ];
  for (const [name, make, fault] of cases) it(`refuses ${name} (${fault})`, () => expect(tamper(make())).toMatchObject({ ok: false, fault }));
  it("counts at least 15 distinct tampers", () => expect(cases.length).toBeGreaterThanOrEqual(15));
});

describe("red team", () => {
  // Astra's double well, V(q) = (q² − 1)²/4 − F·q: r = q³ − q − F, two stable roots at F = 0.
  const jac3 = (q: I): I => sub(scale(3, sqr(q)), pt(1));
  const well: KktSystem = { n: 1, residual: (z, Fl) => [sub(sub(mul(sqr(z[0]!), z[0]!), z[0]!), Fl)], jacobian: (z) => [[jac3(z[0]!)]] };
  it("two stable roots at one load are two roots: a return stitched from them is refused; the retraced branch is one", () => {
    const left = certifyBox(well, [-1], pt(0))!, right = certifyBox(well, [1], pt(0))!;
    expect(left && right).toBeTruthy();
    expect(jac3(left.K[0]!)[0]).toBeGreaterThan(0); expect(jac3(right.K[0]!)[0]).toBeGreaterThan(0); // both strictly stable
    expect(sameRoot(well, left.K, right.K, 0)).toBe(false);
    // Load to 0.2 and back along certified, joined cells: the end at F = 0 is the start root.
    let seed: I[] = left.K, guess = [-1];
    for (let i = 0; i < 20; i++) {
      const c = certifyBox(well, guess, [i * 0.01, (i + 1) * 0.01], seed)!;
      expect(c).toBeTruthy();
      seed = c.K; guess = [c.K[0]![0] / 2 + c.K[0]![1] / 2];
    }
    const back = certifyBox(well, [-1], pt(0), left.K)!;
    expect(sameRoot(well, left.K, back.K, 0)).toBe(true);
  });
  it("past the fold (F > 2/(3√3) ≈ 0.385) the left branch cannot be certified: the path stops, return stays not proven", () => {
    let guess = [-1], ok = true;
    for (let i = 0; i < 50 && ok; i++) { const c = certifyBox(well, guess, [i * 0.01, (i + 1) * 0.01]); if (!c) { ok = false; expect(i * 0.01).toBeGreaterThan(0.3); expect(i * 0.01).toBeLessThan(0.39); } else guess = [c.K[0]![0]]; }
    expect(ok).toBe(false);
  });
  it("stationary is not stable: the middle root q = 0 certifies, and its Hessian is proven negative", () => {
    const mid = certifyBox(well, [0], pt(0))!;
    expect(mid).toBeTruthy(); expect(jac3(mid.K[0]!)[1]).toBeLessThan(0);
  });
  it("the straight ruler under a truck: past the stage's buckling load the straight root still certifies, but the reduced Hessian is negative; the path refuses to cross", () => {
    // R = 1 mm notches on 120 mm legs: leg buckling (about 4k/L) comes before the notch-softening gate (≤ 0.1·k/(2R)).
    const fx = pen(15, { hinges: [hinge("A", 0.12, 1), hinge("B", 0.12, 1), hinge("C", 0.12, 1), hinge("D", 0.12, 1)], load: { dir: [0, -1], max: 15 } });
    const a = checkNotchStage(fx, F);
    expect(a.stop).toBe("unresolved");
    expect(a.certifiedTo).toBeGreaterThan(5); expect(a.certifiedTo).toBeLessThan(15);
    expect(statusOf(a).stability).toBe("not_proven"); expect(statusOf(a)["return-home"]).toBe("not_proven");
    expect(checkNotchStageWitness(copy(a.witness))).toMatchObject({ ok: true, stop: "unresolved" });
    const past = stageCell(fx, [10, 10.2], [0, 0, 0, 0, -5]);
    expect(past.cert).toBeTruthy();
    expect(past.hess![1]).toBeLessThan(0);
    // A forged stability row on that witness is refused.
    const w = copy(a.witness); w.rows[7].status = "met";
    expect(checkNotchStageWitness(reseal(w))).toMatchObject({ ok: false, fault: "rows" });
  });
  it("the paperclip: past the reversible limit the path stops at validity, fatigue is never read, return is not proven", () => {
    const fx = pen(2, { material: { ...pen(2).material, reversibleLimit: c(100, 100, "annealed, stipulated") } });
    const a = checkNotchStage(fx, F), s = statusOf(a);
    expect(a.stop).toBe("model-validity");
    expect(s["model-validity"]).not.toBe("met");
    expect([s.fatigue, s["first-cycle-yield"], s["design-margin-yield"], s["return-home"]]).toEqual(["not_proven", "not_proven", "not_proven", "not_proven"]);
    expect(row(a, "fatigue").why).toMatch("model-validity");
    expect(checkNotchStageWitness(copy(a.witness))).toMatchObject({ ok: true, stop: "model-validity" });
  });
  it("the 50 mm stage dependency bomb: ±5 % on t stays about ±2.5 % on stress by strain; through the stiffness it is about ±25 %", () => {
    // Displacement control: a 50 mm leg pushed 1 mm turns each hinge by Δ = asin(1/50), known without any band.
    const t: I = [0.3 * 0.95, 0.3 * 1.05], R = pt(10), b = pt(10), E = pt(72000), Kt = pt(1.007), D = pt(Math.asin(1 / 50));
    const H = notchH(div(R, t));
    const byStrain = mul(mul(E, Kt), neckStrain(D, H));
    const k = div(pt(1), notchCompliance(E, b, t, R)), M = mul(k, D);
    const byStiffness = mul(Kt, div(mul(pt(6), M), mul(b, sqr(t))));
    const rel = (x: I) => width(x) / (x[0] + x[1]);
    expect(rel(byStrain)).toBeLessThan(0.03);
    expect(rel(byStiffness)).toBeGreaterThan(0.2);
    expect(byStrain[0] >= byStiffness[0] && byStrain[1] <= byStiffness[1]).toBe(true);
  });
  it("a hinge outside the cited t/R range (above 0.15, or below 0.05 where no comparison was made): out of range, every row not proven", () => {
    for (const [t, R] of [[1.6, 10], [0.3, 10]] as const) {
      const b = checkNotchStage(pen(2, { hinges: [hinge("A"), hinge("B", t, R), hinge("C"), hinge("D")] }), F);
      expect(b.stop).toBe("out-of-range"); expect(b.rows[0]!.why).toMatch("Yong, Lu & Handley");
      expect(checkNotchStageWitness(copy(b.witness))).toMatchObject({ ok: true, stop: "out-of-range" });
    }
    const fx = pen(2, { hinges: [hinge("A", 1, 1.5), hinge("B"), hinge("C"), hinge("D")] });
    const a = checkNotchStage(fx, F);
    expect(a.stop).toBe("out-of-range");
    expect(a.rows.every((r) => r.status === "not_proven" && r.why.startsWith("model-out-of-range"))).toBe(true);
    expect(checkNotchStageWitness(copy(a.witness))).toMatchObject({ ok: true, stop: "out-of-range" });
  });
  it("past the small-rotation gate the proof ends early: blank paper after the solid line", () => {
    const a = checkNotchStage(pen(4.5), F);
    expect(a.stop).toBe("out-of-range");
    expect(a.certifiedTo).toBeGreaterThan(2); expect(a.certifiedTo).toBeLessThan(4.5);
    expect(statusOf(a)["return-home"]).toBe("not_proven");
    expect(statusOf(a)["trace-straightness"]).toBe("short"); // the excursion before the gate is still witnessed
    expect(checkNotchStageWitness(copy(a.witness))).toMatchObject({ ok: true, stop: "out-of-range" });
  });
});

describe("the gates: cited or declared, never the module's own", () => {
  it("the Paros–Weisbord H carries its cited ±5 % model error (Yong, Lu & Handley 2008, §3.1), so the stored H is about 10 % wide", () => {
    const H = run1.witness.equilibrium.hinges[0]!.stored.H, pure = notchH(div(hinge("A").R.band as I, hinge("A").t.band as I));
    expect(H[0]).toBeLessThan(pure[0] / 1.049); expect(H[1]).toBeGreaterThan(pure[1] / 0.951);
    expect(NOTCH_GATES).toEqual({ tOverRMin: 0.05, tOverRMax: 0.15 }); expect(NOTCH_PW_MODEL_ERROR).toBe(0.05);
  });
  it("the rotation and axial-load gates are the caller's: missing is refused, never defaulted; declared ones are listed in assumes with their sources", () => {
    expect(() => checkNotchStage({ ...pen(2), gates: undefined } as unknown as NotchStageFixture, F)).toThrow();
    expect(() => checkNotchStage({ ...pen(2), gates: { rotationMax: { value: 0.035, source: "" }, axialRatioMax: { value: 0.1, source: "x" } } }, F)).toThrow();
    const g = run1.assumes.find((a) => a.id === "notch-declared-gates")!;
    expect(g.statement).toMatch("0.035 rad"); expect(g.statement).toMatch("declared for this test fixture");
    expect(run1.witness.assumes).toEqual(run1.assumes);
    // A tighter declared rotation limit stops the same stroke early: the gate is a decision input, and it moves the path.
    const tight = checkNotchStage(pen(2, { gates: { ...pen(2).gates, rotationMax: { value: 0.01, source: "declared tighter" } } }), F);
    expect(tight.stop).toBe("out-of-range"); expect(tight.certifiedTo).toBeLessThan(2);
    expect(checkNotchStageWitness(copy(tight.witness))).toMatchObject({ ok: true, stop: "out-of-range" });
  });
  it("a raised declared gate the witness did not use is caught (resealed)", () => {
    const w = copy(checkNotchStage(pen(4.5), F).witness); w.fixture.gates.rotationMax.value = 0.2;
    expect(checkNotchStageWitness(reseal(w))).toMatchObject({ ok: false });
  });
});

describe("hair edges: a status at a hair edge re-derives the same (round 18 close-out)", () => {
  // Before: the solver judged its raw enclosures (and some rows the stored ones), the checker its own, so a tolerance
  // set exactly on an enclosure end flipped a status between them and the checker refused an honest witness.
  const ok = (a: ReturnType<typeof checkNotchStage>) => { const c = checkNotchStageWitness(copy(a.witness)); expect(c).toMatchObject({ ok: true }); if (c.ok) expect(c.status).toEqual(statusOf(a)); };
  it("straightness and reach set on the enclosure ends, the reversible limit on the peak, ny and nf on their edges", () => {
    const s = row(run1, "trace-straightness").value, r = row(run1, "trace-reach").value, p = row(run1, "model-validity").value, fat = row(run1, "fatigue").value;
    for (const v of [s[0], s[1]]) ok(checkNotchStage(pen(2, { request: { reach: 1.6, straightness: v, returnTol: 2 } }), F));
    for (const v of [r[0], r[1]]) ok(checkNotchStage(pen(2, { request: { reach: v, straightness: 25, returnTol: 2 } }), F));
    for (const v of [p[1], p[1] * (1 - 2 ** -50), p[1] * (1 + 2 ** -50)]) ok(checkNotchStage(pen(2, { material: { ...pen(2).material, reversibleLimit: c(v, v, "edge") } }), F));
    for (const e of [-1, 0, 1]) ok(checkNotchStage(pen(2), { ny: (480 / p[1]) * (1 + e * 2 ** -52), nf: 1.25 }));
    for (const e of [-1, 0, 1]) ok(checkNotchStage(pen(2), { ny: 1.5, nf: (1.25 / fat[1]) * (1 + e * 2 ** -52) }));
  });
  it("a declared rotation gate set exactly on a stored rotation's end", () => {
    const rot = run1.cells[40]!.stored!.rot[1]!;
    for (const v of [rot[1], rot[1] * (1 + 2 ** -45)]) ok(checkNotchStage(pen(2, { gates: { ...pen(2).gates, rotationMax: { value: v, source: "edge" } } }), F));
  });
  it("a witness claiming met where the checker's own grade straddles is still refused (the hair accepts only the weaker claim)", () => {
    const w = copy(run3.witness); w.rows[1].status = "met";
    expect(checkNotchStageWitness(reseal(w))).toMatchObject({ ok: false, fault: "rows" });
  });
});
