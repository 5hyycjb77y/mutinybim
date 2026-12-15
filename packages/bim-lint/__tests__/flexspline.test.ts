/** @jest-environment node */
import { checkFlexspline, cosPi, ellipsePerimeter, flexsplineStress, FLEXSPLINE_BASE, FLEXSPLINE_RUNS, PRESCRIBED_ONLY, sqrtOut, type FlexsplineFixture } from "../src/geometry/flexspline";

// M356, the strain-wave flexspline, as a PRESCRIBED-SHAPE study of 2D-ring rim bending (round 18).
const run = (o: Partial<FlexsplineFixture> = {}) => checkFlexspline({ ...FLEXSPLINE_BASE, ...o });
const within = (x: number, b: readonly [number, number]) => b[0] <= x && x <= b[1];
const width = (b: readonly [number, number]) => b[1] - b[0];
const point = (x: number): [number, number] => [x, x];
/** A textbook fixture: one modulus (ν = 0, so plane strain is E), K_f = 1, no torque. */
const BENCH: FlexsplineFixture = {
  ...FLEXSPLINE_BASE,
  material: { ...FLEXSPLINE_BASE.material, E: { band: point(200000), source: "bench" }, nu: { band: point(0), source: "bench" } },
  Kf: { band: point(1), source: "bench: smooth ring" },
  torque: point(0),
};

describe("the textbook thin ring (benchmark)", () => {
  it("bending stress: σ = E·(t_r/2)·Δκ, Δκ = 3·w0/R0² (Timoshenko & Gere, Theory of Elastic Stability §7.1)", () => {
    // 1/ρ − 1/R = (w + d²w/dθ²)/R², w inward; the wave generator's w = −w0·cos 2θ gives Δκ = 3·w0·cos 2θ/R0².
    const { R0, tr } = BENCH.ring, w0 = BENCH.waveGenerator.w0, E = 200000;
    const textbook = (E * (tr / 2) * 3 * w0) / (R0 * R0); // 65.625 MPa
    expect(textbook).toBeCloseTo(65.625, 9);
    const a = checkFlexspline(BENCH);
    expect(within(textbook, a.history!.peaks.max)).toBe(true);
    // The band is the linear term ± its enclosed remainder (A_rem), about ±6 % here, nothing else.
    expect(width(a.history!.peaks.max)).toBeLessThan(2 * a.witness.remainder!.stress[1] + 1e-9);
    expect(within(-textbook, a.history!.peaks.min)).toBe(true);
    expect(within(textbook, a.history!.history.samples[0]!)).toBe(true);
    expect(within(-textbook, a.history!.history.samples[32]!)).toBe(true);
    // Strain, never stiffness: doubling the rim t (the ring's stiffness) leaves the root stress alone.
    const thick = checkFlexspline({ ...BENCH, ring: { ...BENCH.ring, t: 1.6 } });
    expect(thick.history!.peaks.max).toEqual(a.history!.peaks.max);
  });
  it("the linear curvature change against the exact ones at the major axis (polar curve and ellipse vertex)", () => {
    const { R0 } = BENCH.ring, w0 = BENCH.waveGenerator.w0, lin = (3 * w0) / (R0 * R0);
    // r = R0 + w0·cos 2θ at θ = 0: κ = (r² + 2r′² − r·r″)/(r² + r′²)^{3/2} = (R0 + 5w0)/(R0 + w0)².
    const polar = (R0 + 5 * w0) / (R0 + w0) ** 2 - 1 / R0;
    // The perimeter-conserving ellipse's vertex: κ = a/b².
    const b = checkFlexspline(BENCH).witness.clearance!.bInextensible[0];
    const vertex = (R0 + w0) / b ** 2 - 1 / R0;
    expect(Math.abs(polar / lin - 1)).toBeLessThan(0.03);
    expect(Math.abs(vertex / lin - 1)).toBeLessThan(0.03); // ≈ 1 + 2·w0/R0: the gate keeps this small
  });
  it("the remainder is enclosed: the exact polar and ellipse curvatures, as stresses, now fall inside every band", () => {
    // Round 18 left the ~3 % linear-term error outside the bands. Now each sample is A·cos 2θ ± A_rem, A_rem from
    // C ≥ sup |f″|/2 over the gate's range (ε ≤ 0.02) plus the material point's drift.
    for (const fx of [BENCH, { ...BENCH, waveGenerator: { w0: 0.79 } }]) { // ε = 0.0125 and 0.01975 (the gate is 0.02)
      const a = checkFlexspline(fx), { R0, tr } = fx.ring, w0 = fx.waveGenerator.w0, E = 200000, e = w0 / R0;
      const smp = a.history!.history.samples, N = smp.length - 1, rem = a.witness.remainder!;
      const sig = (dk: number) => E * (tr / 2) * dk;
      // The polar curve at every sample's angle θ = πk/N (no drift on the polar curve: same angle).
      for (let k = 0; k <= N; k++) {
        const th = (Math.PI * k) / N, u = e * Math.cos(2 * th), v = e * Math.sin(2 * th);
        const kap = (1 + 6 * u + 5 * u * u + 8 * v * v) / (1 + 2 * u + u * u + 4 * v * v) ** 1.5 / R0;
        expect(within(sig(kap - 1 / R0), smp[k]!)).toBe(true);
      }
      // The perimeter-conserving ellipse's vertices: a/b² at the major axis (k = 0), b/a² at the minor (k = N/2).
      const bIn = a.witness.clearance!.bInextensible, A = R0 + w0;
      for (const b of bIn) {
        expect(within(sig(A / b ** 2 - 1 / R0), smp[0]!)).toBe(true);
        expect(within(sig(b / A ** 2 - 1 / R0), smp[N / 2]!)).toBe(true);
      }
      // Without the remainder the major vertex falls outside: the linear term alone is about 2·ε short of it.
      const linOnly = sig((3 * w0) / (R0 * R0)), vtx = sig(A / bIn[0] ** 2 - 1 / R0);
      expect(vtx / linOnly - 1).toBeGreaterThan(0.015);
      expect(rem.stress[1] / linOnly).toBeLessThan(0.1); // and the widening stays modest: under 10 % of A
      expect(rem.C[1]).toBeLessThan(10); // C over ε ≤ 0.02; the exact sup |f|/ε² is about 7
    }
  });
  it("the ring load holding n = 2: q0 = 9·EI·w0/R0⁴, matching ∂U/∂w0 = q0·π·R0 by quadrature", () => {
    const { R0, t, b } = BENCH.ring, w0 = BENCH.waveGenerator.w0, EI = (200000 * b * t ** 3) / 12;
    const q0 = (9 * EI * w0) / R0 ** 4;
    const U = (w: number) => { let s = 0; const n = 4096; for (let i = 0; i < n; i++) { const th = ((i + 0.5) * 2 * Math.PI) / n, dk = (3 * w * Math.cos(2 * th)) / (R0 * R0); s += (EI / 2) * dk * dk * R0 * ((2 * Math.PI) / n); } return s; };
    const dU = (U(w0 * (1 + 1e-6)) - U(w0 * (1 - 1e-6))) / (2e-6 * w0);
    expect(dU / (q0 * Math.PI * R0)).toBeCloseTo(1, 6);
    const a = checkFlexspline(BENCH);
    expect(within(q0, a.rows[0]!.value!)).toBe(true);
    expect(within(-q0, a.rows[0]!.value!)).toBe(true);
  });
  it("perimeter conservation, numerically on the enclosure: the naive ellipse is long by ≈ (π/2)·w0²/R0; the bracket straddles 2π·R0", () => {
    const { R0 } = BENCH.ring, w0 = BENCH.waveGenerator.w0, c = checkFlexspline(BENCH).witness.clearance!;
    const T = 2 * Math.PI * R0;
    expect(within(T, c.perimeterTarget)).toBe(true);
    expect(((c.perimeterNaive[0] - T) / ((Math.PI / 2) * w0 * w0 / R0))).toBeCloseTo(1, 1);
    expect(c.perimeterAtBracket[0][1]).toBeLessThan(c.perimeterTarget[0]);
    expect(c.perimeterAtBracket[1][0]).toBeGreaterThan(c.perimeterTarget[1]);
    expect(width(c.bInextensible)).toBeLessThan(1e-9);
    // The minor axis pulls in by ≈ w0²/(2R0) = 0.003125 mm past R0 − w0.
    expect(c.difference[0] / (w0 * w0 / (2 * R0))).toBeCloseTo(1, 1);
    // A circle's perimeter from the same series is 2πR exactly enclosed.
    expect(within(T, ellipsePerimeter(point(R0), point(R0)))).toBe(true);
  });
  it("the arithmetic: cos(π·r) by series holds Math.cos; √ by Newton holds Math.sqrt; neither needs engine trig", () => {
    for (const r of [0, 1 / 64, 0.25, 0.5, 0.75, 1, 1.25, 1.96875, 3.5]) expect(within(Math.cos(Math.PI * r), [cosPi(r)[0] - 1e-15, cosPi(r)[1] + 1e-15])).toBe(true);
    expect(width(cosPi(0.3))).toBeLessThan(1e-14);
    expect(within(Math.sqrt(2), sqrtOut(point(2)))).toBe(true);
    const cos = Math.cos, sin = Math.sin;
    Math.cos = Math.sin = () => { throw new Error("engine trig"); };
    try { expect(checkFlexspline(FLEXSPLINE_BASE).stop).toBe("studied"); } finally { Math.cos = cos; Math.sin = sin; }
  });
});

describe("trap 1: cycles from the declared tooth counts", () => {
  it("circular spline fixed: the flexspline turns −2/z_f, so 1 + 2/z_f = z_c/z_f relative turns and 2·z_c/z_f cycles per input turn", () => {
    const c = run().witness.cycles!;
    expect(c).toEqual({ fixed: "circular-spline", relativePerInput: "81/80", cyclesPerInput: "81/40", cyclesPerUnit: 2.025 });
    expect(c.cyclesPerUnit).not.toBe(2 * (1 - 2 / 160)); // the review's ≈ 2(1 − 2/z_f) has the flexspline's turn reversed
    expect(run().history!.history.cyclesPerUnit).toBe(2.025);
  });
  it("flexspline fixed: exactly 2 per input turn", () => {
    expect(run({ teeth: { ...FLEXSPLINE_BASE.teeth, fixed: "flexspline" } }).witness.cycles).toMatchObject({ relativePerInput: "1", cyclesPerInput: "2", cyclesPerUnit: 2 });
  });
  it("one history is one stress cycle, signed: +A at the major axis, −A a quarter turn on, +A again; never rectified", () => {
    const s = run().history!.history.samples;
    expect(s).toHaveLength(65);
    expect(s[0]![0]).toBeGreaterThan(100);
    expect(s[32]![1]).toBeLessThan(-100);
    expect(s[64]).toEqual(s[0]);
    expect(within(0, s[16]!) && within(0, s[48]!)).toBe(true);
  });
});

describe("the three runs, one input changed each", () => {
  it("typical w0 = 0.5 mm: contact-holds short on the minor-axis arcs (physics), clearance met, history labelled prescribed-shape only", () => {
    const a = checkFlexspline(FLEXSPLINE_RUNS.typical);
    expect(a.stop).toBe("studied");
    expect(a.rows.map((r) => [r.id, r.status])).toEqual([["contact-holds", "short"], ["minor-axis-clearance", "met"]]);
    expect(a.witness.contact!.pullArcs).toEqual([[50.625, 129.375], [230.625, 309.375]]);
    expect(a.witness.contact!.pushArcs).toEqual([[0, 45], [135, 225], [315, 360]]);
    expect(a.history!.label).toBe(PRESCRIBED_ONLY);
    expect(a.witness.modulus!.rule).toBe("plane-strain");
    expect(a.witness.gates.map((g) => g.status)).toEqual(["in", "in", "in"]);
    const s = flexsplineStress(FLEXSPLINE_BASE);
    expect(s.kind === "history" && s.label === PRESCRIBED_ONLY && s.history.samples.length === 65).toBe(true);
  });
  it("w0 = 1.2 mm: w0/R0 = 0.03 past the declared 0.02: model-out-of-range, every row not proven, no history", () => {
    const a = checkFlexspline(FLEXSPLINE_RUNS["too-large"]);
    expect(a.stop).toBe("model-out-of-range");
    expect(a.witness.gates[1]).toMatchObject({ id: "small-w0", status: "out" });
    expect(a.rows.every((r) => r.status === "not_proven" && r.why.startsWith("model-out-of-range"))).toBe(true);
    expect(a.history).toBeNull();
    expect(flexsplineStress(FLEXSPLINE_RUNS["too-large"]).kind).toBe("none");
  });
  it("clearance 0.1 mm against a gap of [0.0981, 0.1031] mm (the circular spline's tip tolerance): not proven", () => {
    const a = checkFlexspline(FLEXSPLINE_RUNS["clearance-edge"]);
    expect(a.rows[1]!.status).toBe("not_proven");
    expect(within(0.1, a.rows[1]!.value!)).toBe(true);
    // Without the inextensible pull-in the gap would read 0.003 mm less.
    expect(a.witness.clearance!.naive[1]).toBeLessThan(a.witness.clearance!.inextensible[1]);
  });
});

describe("trap 4 and the gates", () => {
  it("a narrow rim (b/t below the declared ratio) takes the modulus between E and E/(1 − ν²)", () => {
    const a = run({ ring: { ...FLEXSPLINE_BASE.ring, b: 3 } });
    expect(a.witness.modulus!.rule).toBe("between");
    expect(a.witness.modulus!.E[0]).toBeLessThanOrEqual(195000);
    expect(a.witness.modulus!.E[1]).toBeGreaterThanOrEqual(205000 / (1 - 0.3 ** 2));
  });
  it("K_f multiplies the root stress; torque shear combines by von Mises", () => {
    const a = run(), noKf = run({ Kf: { band: [1, 1], source: "smooth" } });
    const mid = (x: readonly [number, number]) => (x[0] + x[1]) / 2;
    expect(mid(a.history!.peaks.max)).toBeGreaterThan(1.6 * mid(noKf.history!.peaks.max) * 0.999);
    expect(a.history!.peaks.vonMises[1]).toBeGreaterThan(a.history!.peaks.max[1]);
    expect(run({ torque: [0, 0] }).history!.peaks.vonMises[1]).toBeCloseTo(a.history!.peaks.max[1], 6);
  });
  it("a thick ring and a stress past the reversible limit are out of range; a missing K_f is refused", () => {
    expect(run({ ring: { ...FLEXSPLINE_BASE.ring, t: 3 } }).witness.gates[0]!.status).toBe("out");
    const hot = run({ material: { ...FLEXSPLINE_BASE.material, reversibleLimit: { band: [100, 120], source: "declared" } } });
    expect([hot.stop, hot.witness.gates[2]!.status]).toEqual(["model-out-of-range", "edge"]);
    expect(run({ Kf: undefined as never }).stop).toBe("refused");
  });
});
