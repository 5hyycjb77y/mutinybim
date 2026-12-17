/** @jest-environment node */
import { checkFlexspline, flexSha, FLEXSPLINE_BASE, FLEXSPLINE_RUNS, FREE_SHAPE, type FlexsplineFixture, type FlexsplineWitness } from "../src/geometry/flexspline";
import { checkFlexsplineWitness, flexWitnessSha } from "../src/geometry/flexspline-witness";

// The zero-import checker re-derives the flexspline study from the declared fixture alone.
const copy = (w: FlexsplineWitness): any => JSON.parse(JSON.stringify(w));
/** Reseal a tampered witness, so the checker must catch the tamper by re-deriving, not by the digest. */
const reseal = (w: any) => {
  const { digest: _d, fixtureDigest: _f, ...body } = w;
  const withFixture = { ...body, fixtureDigest: flexWitnessSha(body.fixture) };
  return { ...withFixture, digest: flexWitnessSha(withFixture) };
};
const typical = checkFlexspline(FLEXSPLINE_RUNS.typical), large = checkFlexspline(FLEXSPLINE_RUNS["too-large"]), edge = checkFlexspline(FLEXSPLINE_RUNS["clearance-edge"]);
const run = (o: Partial<FlexsplineFixture>) => checkFlexspline({ ...FLEXSPLINE_BASE, ...o });
const scaleBand = (b: number[], k: number) => (k >= 0 ? [b[0]! * k, b[1]! * k] : [b[1]! * k, b[0]! * k]);
const faultOf = (w: any) => { const r = checkFlexsplineWitness(reseal(w)); return r.ok ? "accepted" : r.fault; };

describe("the flexspline checker accepts honest witnesses", () => {
  it("the three runs, read back from JSON", () => {
    expect(checkFlexsplineWitness(copy(typical.witness))).toEqual({ ok: true, stop: "studied", status: ["short", "met"], label: "prescribed-shape study only", cyclesPerInput: "81/40" });
    expect(checkFlexsplineWitness(copy(large.witness))).toMatchObject({ ok: true, stop: "model-out-of-range", status: ["not_proven", "not_proven"] });
    expect(checkFlexsplineWitness(copy(edge.witness))).toMatchObject({ ok: true, stop: "studied", status: ["short", "not_proven"] });
  });
  it("a narrow rim, the flexspline fixed, a gate at its edge and a refusal", () => {
    for (const a of [run({ ring: { ...FLEXSPLINE_BASE.ring, b: 3 } }), run({ teeth: { ...FLEXSPLINE_BASE.teeth, fixed: "flexspline" } }),
      run({ material: { ...FLEXSPLINE_BASE.material, reversibleLimit: { band: [100, 120], source: "declared" } } }), run({ Kf: undefined as never }),
      run({ teeth: { ...FLEXSPLINE_BASE.teeth, circularTipRadius: [40.1, 40.15] } })]) {
      expect(checkFlexsplineWitness(copy(a.witness))).toMatchObject({ ok: true, stop: a.stop });
    }
  });
  it("one digest: the solver's (bim-kernel) and the checker's own SHA-256 agree", () => {
    const { digest: _d, ...body } = typical.witness;
    expect(flexWitnessSha(body)).toBe(typical.witness.digest);
    expect(flexSha(typical.witness.fixture)).toBe(flexWitnessSha(typical.witness.fixture));
  });
});

describe("tampers, each resealed: the checker re-derives and refuses", () => {
  it("1. a forged cycle count, 1× (zc/zf) instead of 2×", () => {
    const w = copy(typical.witness);
    w.history.history.cyclesPerUnit = 162 / 160;
    expect(faultOf(w)).toBe("cycles");
    const v = copy(typical.witness);
    v.cycles = { ...v.cycles, cyclesPerInput: "81/80", cyclesPerUnit: 162 / 160 };
    expect(faultOf(v)).toBe("cycles");
  });
  it("2. the review's 2(1 − 2/zf), the flexspline's turn reversed", () => {
    const w = copy(typical.witness);
    w.cycles = { ...w.cycles, relativePerInput: "79/80", cyclesPerInput: "79/40", cyclesPerUnit: 1.975 };
    w.history.history.cyclesPerUnit = 1.975;
    expect(faultOf(w)).toBe("cycles");
  });
  it("3. a rectified history (|σ|)", () => {
    const w = copy(typical.witness);
    w.history.history.samples = w.history.history.samples.map((s: number[]) => (s[1]! < 0 ? [-s[1]!, -s[0]!] : s));
    expect(faultOf(w)).toBe("history");
  });
  it("4. contact-holds forged met", () => {
    const w = copy(typical.witness);
    w.rows[0].status = "met";
    expect(faultOf(w)).toBe("rows");
  });
  it("5. a fatigue history produced despite contact failing, and not labelled", () => {
    const w = copy(typical.witness);
    w.history.label = FREE_SHAPE;
    expect(faultOf(w)).toBe("label");
    const v = copy(typical.witness);
    delete v.history.label;
    expect(faultOf(v)).toBe("label");
  });
  it("6. a dropped K_f (the smooth-ring stress)", () => {
    const w = copy(typical.witness), k = 1 / 1.6;
    w.history.history.samples = w.history.history.samples.map((s: number[]) => scaleBand(s, k));
    expect(faultOf(w)).toBe("history");
  });
  it("7. the plane-stress modulus swapped in", () => {
    const w = copy(typical.witness);
    w.modulus.E = w.fixture.material.E.band;
    expect(faultOf(w)).toBe("modulus");
    const v = copy(typical.witness), k = 1 - 0.3 ** 2;
    v.history.history.samples = v.history.history.samples.map((s: number[]) => scaleBand(s, k));
    expect(faultOf(v)).toBe("history");
  });
  it("8. a forged clearance (the gap nudged up to meet 0.1 mm)", () => {
    const w = copy(edge.witness);
    w.clearance.inextensible = [0.1, 0.105];
    w.rows[1].value = [0.1, 0.105];
    w.rows[1].status = "met";
    expect(faultOf(w)).toBe("clearance");
    const v = copy(edge.witness);
    v.rows[1].status = "met";
    expect(faultOf(v)).toBe("rows");
  });
  it("9. the naive minor axis passed off as the perimeter-conserving one", () => {
    const w = copy(typical.witness);
    w.clearance.bInextensible = w.clearance.bNaive;
    expect(faultOf(w)).toBe("perimeter");
  });
  it("10. a pull arc forged wider, past 45° where q is not proven negative", () => {
    const w = copy(typical.witness);
    w.contact.pullArcs[0] = [45, 135];
    expect(faultOf(w)).toBe("arcs");
  });
  it("11. a cell's load flipped to a push", () => {
    const w = copy(typical.witness);
    w.contact.q[16] = scaleBand(w.contact.q[16], -1);
    expect(faultOf(w)).toBe("contact");
  });
  it("12. half a cycle stored as the history", () => {
    const w = copy(typical.witness);
    w.history.history.samples = w.history.history.samples.slice(0, 33);
    expect(faultOf(w)).toBe("history");
  });
  it("13. the peak tension forged low, and the torque shear dropped", () => {
    const w = copy(typical.witness);
    w.history.peaks.max = [100, 110];
    expect(faultOf(w)).toBe("peaks");
    const v = copy(typical.witness);
    v.history.peaks.shear = [0, 0];
    expect(faultOf(v)).toBe("peaks");
  });
  it("14. the w0 gate forged in, with a history added, on the too-large run", () => {
    const w = copy(large.witness);
    w.gates[1].status = "in";
    expect(faultOf(w)).toBe("gates");
    const v = copy(large.witness);
    v.history = copy(typical.witness).history;
    expect(faultOf(v)).toBe("stop");
  });
  it("15. the cup effects dropped from assumes", () => {
    const w = copy(typical.witness);
    w.assumes = w.assumes.filter((a: { id: string }) => a.id !== "flex-cup-out-of-scope");
    expect(faultOf(w)).toBe("assumes");
  });
  it("16. an edit without a reseal, and a forged scope", () => {
    const w = copy(typical.witness);
    w.fixture.waveGenerator.w0 = 0.4;
    expect(checkFlexsplineWitness(w)).toMatchObject({ ok: false, fault: "digest" });
    const v = copy(typical.witness);
    v.scope = "whole flexspline assembly";
    expect(faultOf(v)).toBe("schema");
  });
  it("17. a declared input changed under the stored answer (w0 0.5 → 0.45, resealed)", () => {
    const w = copy(typical.witness);
    w.fixture.waveGenerator.w0 = 0.45;
    expect(faultOf(w)).not.toBe("accepted");
  });
  it("19. the linear curvature term's remainder narrowed, or dropped from the samples", () => {
    const w = copy(typical.witness);
    w.remainder.C = [1, 1];
    expect(faultOf(w)).toBe("remainder");
    const v = copy(typical.witness), r = v.remainder.stress[1];
    v.history.history.samples = v.history.history.samples.map(([lo, hi]: [number, number]) => [lo + r, hi - r]);
    expect(faultOf(v)).toBe("history");
  });
  it("18. a refusal claimed for a well-formed fixture", () => {
    const w = copy(typical.witness);
    Object.assign(w, { stop: "refused", modulus: null, cycles: null, contact: null, clearance: null, history: null, remainder: null });
    w.rows = w.rows.map((r: any) => ({ ...r, status: "not_proven", value: null }));
    expect(faultOf(w)).toBe("stop");
  });
});
