/** @jest-environment node */
import type { ElasticMaterial, StressHistory } from "../src/geometry/elastic-types";
import {
  cantileverSurfaceStrain, deratedEndurance, designMarginRow, fatigueRow, factorProblem, firstCycleYieldRow, marinSurface, materialRows, modelValidityRow,
  maxTurns, provenTurns, rainflow, reduceHistory, reduceStrainHistory, rowRefused, rowSense, stressFromStrain, vonMisesPlane, type StressCycle,
} from "../src/geometry/elastic-rows";
import { expI, lnI, mul, powI, pt, recip, sqr, type I } from "../src/geometry/interval";

// The material rows every elastic proof shares (round 18). Synthetic materials: every band and source here is the
// test's own, labelled, and nothing is a recommendation.
const holds = (x: I, v: number) => x[0] <= v && v <= x[1];
const width = (x: I) => x[1] - x[0];
const cite = (lo: number, hi: number, source = "test band") => ({ band: [lo, hi] as const, source });
const steel: ElasticMaterial = {
  id: "synthetic-steel", E: cite(200000, 200000), nu: cite(0.29, 0.29), Sy: cite(500, 500), Sut: cite(700, 700), density: cite(7.85e-6, 7.85e-6),
  endurance: { kind: "knee", Se: cite(350, 350) },
  derating: { kind: "marin", ka: cite(0.8, 0.8), kb: cite(0.9, 0.9), kc: cite(1, 1), kd: cite(1, 1), ke: cite(0.897, 0.897), Kf: cite(1.2, 1.2) },
  reversibleLimit: cite(450, 450),
};
const hist = (point: string, xs: readonly number[], cyclesPerUnit = 1): StressHistory => ({ point, convention: "tension +", samples: xs.map((x) => [x, x] as const), cyclesPerUnit });
const cyc = (h: StressHistory): StressCycle => { const r = reduceHistory(h); if (!r.ok) throw new Error(r.why); return r.cycle; };

describe("interval ln, exp and pow (outward)", () => {
  it("enclose the real values, at points and over bands", () => {
    expect(holds(expI(pt(1)), 2.718281828459045)).toBe(true);
    expect(holds(lnI(pt(2)), 0.6931471805599453)).toBe(true);
    const ka = powI(pt(572), pt(-0.265)); // 572^-0.265 = 0.18590…, and the band is a few ulps wide
    expect(ka[0]).toBeGreaterThan(0.1859); expect(ka[1]).toBeLessThan(0.18592); expect(width(ka)).toBeLessThan(1e-15);
    expect(expI([-1, 2])[0]).toBeLessThan(Math.exp(-1)); expect(expI([-1, 2])[1]).toBeGreaterThan(Math.exp(2));
    expect(lnI([0, 1])[0]).toBe(-Infinity); expect(lnI([-2, -1])).toEqual([-Infinity, Infinity]);
    expect(powI([0, 4], pt(0.5))[0]).toBe(0); expect(holds(powI([0, 4], pt(0.5)), 2)).toBe(true);
    expect(powI([3, 5], pt(0))).toEqual([1, 1]);
    expect(powI([-2, -1], pt(2))).toEqual([-Infinity, Infinity]); // x ∩ [0, ∞) only
    expect(powI([-1, 4], pt(2))[1]).toBeGreaterThan(16);
    expect(holds(powI([2, 3], [2, 3]), 27) && holds(powI([2, 3], [2, 3]), 4)).toBe(true);
  });
  it("Marin's ka = a·Sut^b for a machined surface (Shigley table 6–2: a = 4.51, b = −0.265) at Sut 572 MPa is 0.8384…", () => {
    const ka = marinSurface(4.51, -0.265, pt(572));
    expect(ka[0]).toBeGreaterThan(0.8384); expect(ka[1]).toBeLessThan(0.8385);
  });
});

describe("von Mises for plane stress", () => {
  it("uniaxial gives |σ|, pure shear √3·τ, and a biaxial case by hand", () => {
    expect(holds(vonMisesPlane(pt(-120), pt(0), pt(0)), 120)).toBe(true);
    expect(holds(vonMisesPlane(pt(0), pt(0), pt(10)), 10 * Math.sqrt(3))).toBe(true);
    // σx = 100, σy = 50: √(10000 − 5000 + 2500) = √7500 = 86.6025…
    const v = vonMisesPlane(pt(100), pt(50), pt(0));
    expect(holds(v, 86.60254037844386)).toBe(true); expect(width(v)).toBeLessThan(1e-12);
    // Over bands the form (σx − σy/2)² + ¾σy² + 3τ² never dips below 0.
    expect(vonMisesPlane([-1, 1], [-1, 1], [0, 0])[0]).toBeLessThanOrEqual(0);
    expect(vonMisesPlane([-1, 1], [-1, 1], [0, 0])[0]).toBeGreaterThan(-1e-300);
  });
});

describe("signed histories, never rectified", () => {
  it("−100, 0, +100, 0, −100 has amplitude 100 and mean 0; its rectified copy is a different history, amplitude 50", () => {
    const signed = cyc(hist("root", [-100, 0, 100, 0, -100])), rect = cyc(hist("root", [100, 0, 100, 0, 100]));
    expect(holds(signed.amp, 100) && holds(signed.mean, 0)).toBe(true);
    expect(holds(rect.amp, 50) && holds(rect.mean, 50)).toBe(true);
    expect(signed.turns).toBe(2); expect(rect.turns).toBe(4);
  });
  it("turning points need non-overlapping enclosures; a closed one-rise-one-fall cycle has two", () => {
    expect(provenTurns([[0, 0], [100, 100], [0, 0]])).toBe(2);
    expect(provenTurns([[0, 0], [0, 0]])).toBe(0);
    expect(provenTurns([[0, 10], [5, 12], [3, 11], [0, 10]])).toBe(0); // all overlap: nothing is proven
    expect(provenTurns([[0, 0], [100, 100], [50, 50], [100, 100], [0, 0]])).toBe(4);
  });
  it("a malformed history is refused, with the reason", () => {
    expect(reduceHistory({ point: "p", convention: "c", samples: [], cyclesPerUnit: 1 })).toMatchObject({ ok: false });
    expect(reduceHistory({ point: "p", convention: "c", samples: [[2, 1]], cyclesPerUnit: 1 })).toMatchObject({ ok: false });
    expect(reduceHistory({ point: "p", convention: "c", samples: [[0, 1]], cyclesPerUnit: 0 })).toMatchObject({ ok: false });
  });
});

describe("the four rows", () => {
  it("Goodman by hand: Se' = 350·0.8·0.9·1·1·0.897/1.2 = 188.37; σ from −40 to 200 MPa, nf = 1.25", () => {
    // Hand check: Se' = 350 × 0.8 × 0.9 × 0.897 / 1.2 = 226.044 / 1.2 = 188.370 MPa.
    // σm = (200 − 40)/2 = 80, σa = (200 + 40)/2 = 120.
    // Goodman: 120/188.370 + 80/700 = 0.637044 + 0.114286 = 0.751330; × nf 1.25 = 0.939162 ≤ 1: met.
    // Envelope term 1.25 × 200/700 = 0.357 < 0.939: Goodman governs.
    // Langer: max(|200|, |−40|) = 200 ≤ Sy/ny = 500/1.5 = 333.3: met.
    const en = deratedEndurance(steel);
    expect(en.ok && Math.abs(en.Se[0] - 188.37) < 1e-9 && width(en.Se) < 1e-9).toBe(true);
    const c = cyc(hist("root", [0, 200, 0, -40, 0]));
    const f = fatigueRow([c], steel, { nf: 1.25 }, { kind: "infinite" });
    expect(f.status).toBe("met"); expect(Math.abs(f.value[0] - 0.939162)).toBeLessThan(1e-6); expect(width(f.value as I)).toBeLessThan(1e-12);
    expect(f.why).toMatch("Goodman");
    expect(firstCycleYieldRow([c], steel, { ny: 1.5 })).toMatchObject({ status: "met", value: [200, 200] });
    // The same cycle at nf = 1.4: 0.751330 × 1.4 = 1.0519 > 1: short.
    expect(fatigueRow([c], steel, { nf: 1.4 }, { kind: "infinite" }).status).toBe("short");
  });
  it("a compressive mean is clamped at 0 in Goodman (it never cancels amplitude)", () => {
    const c = cyc(hist("root", [-300, -100])); // σm = −200, σa = 100
    const f = fatigueRow([c], steel, { nf: 1 }, { kind: "infinite" });
    expect(holds(f.value as I, 100 / 188.37)).toBe(true);
  });
  it("no defaults: a missing ny, nf or reversibleLimit is not proven with its reason", () => {
    const c = cyc(hist("root", [0, 100, 0]));
    expect(factorProblem("ny", {})).toMatch("not declared");
    expect(designMarginRow(pt(100), steel, {})).toMatchObject({ status: "not_proven", why: "safety factor ny not declared (no default)" });
    expect(designMarginRow(pt(100), steel, undefined).status).toBe("not_proven");
    expect(firstCycleYieldRow([c], steel, { nf: 2 }).why).toMatch("ny not declared");
    expect(fatigueRow([c], steel, { ny: 2 }, { kind: "infinite" }).why).toMatch("nf not declared");
    expect(designMarginRow(pt(100), steel, { ny: 0.5 }).why).toMatch("≥ 1");
    const noLimit = { ...steel, reversibleLimit: undefined } as unknown as ElasticMaterial;
    expect(modelValidityRow(pt(100), noLimit)).toMatchObject({ status: "not_proven" });
    expect(modelValidityRow(pt(100), noLimit).why).toMatch("reversibleLimit not declared");
    expect(materialRows({ material: noLimit, factors: { ny: 2, nf: 2 }, peak: pt(100), cycles: [c], life: { kind: "infinite" } }).map((r) => r.status)).toEqual(Array(4).fill("not_proven"));
  });
  it("a finite record never supports infinite life, and supports only its own cycles", () => {
    const al: ElasticMaterial = { ...steel, endurance: { kind: "finite", Sf: cite(159, 159), cycles: 5e8 }, derating: { kind: "component", source: "test component value" } };
    const c = cyc(hist("root", [0, 100, 0]));
    expect(fatigueRow([c], al, { nf: 1.5 }, { kind: "infinite" })).toMatchObject({ status: "not_proven" });
    expect(fatigueRow([c], al, { nf: 1.5 }, { kind: "infinite" }).why).toMatch("cannot support infinite life");
    expect(fatigueRow([c], al, { nf: 1.5 }, { kind: "units", units: 6e8 }).why).toMatch("supports only");
    expect(fatigueRow([cyc(hist("root", [0, 100, 0], 2))], al, { nf: 1.5 }, { kind: "units", units: 3e8 }).why).toMatch("supports only");
    // 50/159 + 50/700 = 0.3145 + 0.0714 = 0.3859; × 1.5 = 0.579: met for 1e6 units.
    expect(fatigueRow([c], al, { nf: 1.5 }, { kind: "units", units: 1e6 })).toMatchObject({ status: "met" });
    // A provably multi-reversal history: sub-cycles count against a finite record, so Miner's sum must be declared.
    const refused = fatigueRow([cyc(hist("root", [0, 100, 50, 100, 0]))], al, { nf: 1.5 }, { kind: "units", units: 1e6 });
    expect(refused).toMatchObject({ status: "not_proven", refused: true }); expect(refused.why).toMatch("Miner's critical sum declared");
  });
  it("on a knee record a multi-reversal history is covered by the envelope term", () => {
    // Cycle −10..+400: σm 195, σa 205. Goodman 205/188.37 + 195/700 = 1.0883 + 0.2786 (short anyway at nf 1).
    // A cycle near the top: 380..400, σm 390, σa 10: Goodman 0.0531 + 0.5571 = 0.610, envelope 400/700 = 0.571.
    const c = cyc(hist("root", [380, 400, 380, 400, 380]));
    const f = fatigueRow([c], steel, { nf: 1.7 }, { kind: "infinite" });
    // 1.7 × 0.610 = 1.037 short via Goodman; the envelope 1.7 × 0.5714 = 0.971 alone would pass.
    expect(f.status).toBe("short");
    const g = fatigueRow([cyc(hist("root", [399, 400, 399, 400, 399]))], steel, { nf: 1.7 }, { kind: "infinite" });
    // σa 0.5, σm 399.5: Goodman 1.7 × (0.00265 + 0.5707) = 0.9747; envelope 1.7 × 400/700 = 0.9714. Met.
    expect(g.status).toBe("met");
  });
});

describe("Astra's counterexample and the paperclip", () => {
  const mat: ElasticMaterial = { ...steel, Sy: cite(300, 300), Sut: cite(400, 400), reversibleLimit: cite(240, 240, "stipulated reversible through 240 MPa") };
  const c = cyc(hist("spring", [0, 200, 0]));
  it("the same path fails the margin at ny = 2 and passes at ny = 1; validity (what return home reads) is unchanged", () => {
    const at2 = materialRows({ material: mat, factors: { ny: 2, nf: 1 }, peak: pt(200), cycles: [c], life: { kind: "infinite" } });
    const at1 = materialRows({ material: mat, factors: { ny: 1, nf: 1 }, peak: pt(200), cycles: [c], life: { kind: "infinite" } });
    expect(at2[1]).toMatchObject({ id: "design-margin-yield", status: "short" }); expect(at2[1]!.limit).toBeCloseTo(150, 9);
    expect(at1[1]).toMatchObject({ id: "design-margin-yield", status: "met" }); expect(at1[1]!.limit).toBeCloseTo(300, 9);
    expect(at2[0]).toEqual(at1[0]);
    expect(at2[0]).toMatchObject({ id: "model-validity", status: "met", limit: 240 });
  });
  it("the paperclip: past the reversible limit, Goodman's numbers are never read, whatever they say", () => {
    const clip: ElasticMaterial = { ...mat, reversibleLimit: cite(150, 150, "annealed wire, stipulated") };
    const tiny = cyc(hist("bend", [190, 200, 190]));
    const direct = fatigueRow([tiny], clip, { nf: 1 }, { kind: "infinite" });
    expect(direct.status).toBe("met"); // Goodman alone would certify infinite life
    const rows = materialRows({ material: clip, factors: { ny: 1, nf: 1 }, peak: pt(200), cycles: [tiny], life: { kind: "infinite" } });
    expect(rows.map((r) => [r.id, r.status])).toEqual([["model-validity", "short"], ["design-margin-yield", "not_proven"], ["first-cycle-yield", "not_proven"], ["fatigue", "not_proven"]]);
    expect(rows[3]!.why).toMatch("model-validity is short");
  });
});

describe("strain first: E once, never through a stiffness", () => {
  it("the 50 mm leaf: ±5 % on t stays ±5 % on stress by strain, and grows to about ±25 % through F = k·δ", () => {
    const t: I = [0.5 * 0.95, 0.5 * 1.05], L = pt(50), d = pt(2), E = pt(200000), b = pt(10);
    const byStrain = stressFromStrain(E, cantileverSurfaceStrain(t, L, d));
    // Through the stiffness: F = E·b·t³·δ/(4L³), σ = 6FL/(b·t²).
    const t3 = mul(sqr(t), t), F = mul(mul(mul(E, b), t3), mul(d, recip(mul(pt(4), mul(sqr(L), L)))));
    const byStiffness = mul(mul(pt(6), mul(F, L)), recip(mul(b, sqr(t))));
    const nominal = (3 * 200000 * 0.5 * 2) / (2 * 2500); // 120 MPa
    expect(holds(byStrain, nominal) && holds(byStiffness, nominal)).toBe(true);
    const rel = (x: I) => width(x) / 2 / nominal;
    expect(rel(byStrain)).toBeLessThan(0.0501);
    expect(rel(byStiffness)).toBeGreaterThan(0.24);
    expect(byStiffness[0] / nominal).toBeLessThan(0.78); expect(byStiffness[1] / nominal).toBeGreaterThan(1.28);
  });
  it("reduceStrainHistory applies E once, after the reduction", () => {
    const E: I = [190000, 210000], eps = [0, 0.001, 0, -0.001, 0];
    const once = reduceStrainHistory({ point: "p", convention: "c", samples: eps.map((e) => [e, e] as const), cyclesPerUnit: 1 }, E);
    const each = reduceHistory({ point: "p", convention: "c", samples: eps.map((e) => mul(E, pt(e))), cyclesPerUnit: 1 });
    if (!once.ok || !each.ok) throw new Error("refused");
    expect(holds(once.cycle.mean, 0) && once.cycle.mean[1] - once.cycle.mean[0] < 1e-9).toBe(true);
    expect(width(each.cycle.mean)).toBeGreaterThan(19); // each sample took its own E: the mean smears ±10 MPa
  });
});

describe("elastic-types additions: sense and refused (round 18 close-out)", () => {
  it("a refusal is flagged, so its placeholder limit 0 is never read as an allowable; a graded row is not", () => {
    const r = designMarginRow(pt(100), steel, {});
    expect(r.refused).toBe(true); expect(rowRefused(r)).toBe(true); expect(r.limit).toBe(0);
    const g = designMarginRow(pt(100), steel, { ny: 2 });
    expect(g.refused).toBeUndefined(); expect(rowRefused(g)).toBe(false);
  });
  it("sense: absent reads ≤, except reach and stability, which read ≥", () => {
    expect(rowSense(designMarginRow(pt(100), steel, { ny: 2 }))).toBe("le");
    expect(rowSense({ id: "trace-reach", status: "met", value: [2, 2], limit: 1.8, unit: "mm", why: "" })).toBe("ge");
    expect(rowSense({ id: "stability", status: "met", value: [0.9, 1], limit: 0, unit: "ratio", why: "", sense: "ge" })).toBe("ge");
  });
});

describe("rainflow (ASTM E1049 §5.4.4, repeating history) and Miner's sum (round 18 close-out)", () => {
  const al: ElasticMaterial = { ...steel, endurance: { kind: "finite", Sf: cite(159, 159), cycles: 5e8 }, derating: { kind: "component", source: "test component value" } };
  const miner = { limit: 1, source: "Palmgren–Miner, declared for the test" };
  const pts = (xs: readonly number[]) => xs.map((x) => [x, x] as const);
  it("the standard's sequence, read as a repeating history: four peaks give four full cycles, ranges 4, 3, 7 and 9", () => {
    const r = rainflow(pts([-2, 1, -3, 5, -1, 3, -4, 4]));
    expect(r.decided).toBe(true); expect(r.provenTurns).toBe(8); expect(r.maxTurns).toBe(8); expect(r.cycles).toBe(4);
    expect(r.list.map((c) => Math.round(c.range[0]))).toEqual([4, 3, 7, 9]); expect(r.list.every((c) => c.range[1] - c.range[0] < 1e-14)).toBe(true);
    expect(r.list.map((c) => [c.peak[0], c.valley[0]])).toEqual([[3, -1], [1, -2], [4, -3], [5, -4]]);
  });
  it("one rise and fall is never rainflow-counted: no rainflow field, the single-cycle path unchanged", () => {
    const c = reduceHistory(hist("root", [0, 100, 0]));
    expect(c.ok && c.cycle.turns).toBe(2); expect(c.ok && "rainflow" in c.cycle).toBe(false);
  });
  it("overlapping enclosures: a reversal that cannot be proven is still counted (the worst admissible count)", () => {
    // 0 → [40, 60] → [50, 70] → 100 → 50 → 100 → 0: the rising pair overlaps, so it may hold one more dip.
    const s = [[0, 0], [40, 60], [50, 70], [100, 100], [50, 50], [100, 100], [0, 0]] as const;
    expect(provenTurns(s)).toBe(4); expect(maxTurns(s)).toBe(6);
    const r = rainflow(s);
    expect(r.cycles).toBe(3); expect(r.how).toMatch("at most 6");
  });
  it("Miner on a finite record: met when the worst cycle is within Goodman and D stays under the declared sum", () => {
    const c = cyc(hist("root", [0, 100, 50, 100, 0]));
    expect(c.rainflow!.cycles).toBe(2);
    // Two cycles per stroke × 1e8 strokes / 5e8 = 0.4 ≤ 1; worst cycle (100, 0): 1.5 × (50/159 + 50/700) = 0.579.
    const f = fatigueRow([c], al, { nf: 1.5 }, { kind: "units", units: 1e8, miner });
    expect(f.status).toBe("met"); expect(f.why).toMatch("Miner D ≤ 0.4"); expect(f.value[1]).toBeLessThan(0.58);
    // 3e8 strokes: D ≤ 1.2 is past the sum, but each cycle may outlast N: not proven, never short.
    expect(fatigueRow([c], al, { nf: 1.5 }, { kind: "units", units: 3e8, miner }).status).toBe("not_proven");
    // Past the allowable: the main cycle is proven above Goodman's line and occurs 6e8 times: short.
    const big = cyc(hist("root", [0, 300, 150, 300, 0]));
    expect(fatigueRow([big], al, { nf: 1.5 }, { kind: "units", units: 6e8, miner }).status).toBe("short");
    expect(fatigueRow([big], al, { nf: 1.5 }, { kind: "units", units: 1e6, miner }).status).toBe("not_proven");
  });
  it("strain histories count rainflow before E is applied, then scale the cycles once", () => {
    const r = reduceStrainHistory({ point: "p", convention: "c", samples: pts([0, 1e-3, 5e-4, 1e-3, 0]), cyclesPerUnit: 1 }, [190000, 210000]);
    expect(r.ok && r.cycle.rainflow!.cycles).toBe(2);
    const rg = r.ok ? r.cycle.rainflow!.list[0]!.range : ([0, 0] as const); // the 5e-4 strain range × E once
    expect(holds(rg as I, 95) && holds(rg as I, 105) && rg[0] > 94.99 && rg[1] < 105.01).toBe(true);
  });
});
