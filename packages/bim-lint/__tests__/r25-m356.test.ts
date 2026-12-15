// SPDX-License-Identifier: Apache-2.0
import { proveRing, readRing, ringFixture, type RingReceipt } from "../src/geometry/r25-m356";
import { readGraph } from "../src/geometry/joint-graph-witness";
import type { RingBand, RingData } from "../src/geometry/r25-m356-witness";

const run = (patch: Partial<RingData> = {}) => proveRing({ ...ringFixture(), ...patch });
const inside = (v: number, b: RingBand) => v >= b[0] && v <= b[1];
const centre = (b: RingBand) => (b[1]+b[0])/2;
const copy = (r: RingReceipt): RingReceipt => JSON.parse(JSON.stringify(r));
const good = run();

describe("M356 · The Tidal Ring", () => {
  test("free contact is not the ellipse; opposed teeth load back into the oval mode", () => {
    expect(readRing(copy(good), ringFixture())).toBe(true);
    const k = good.answer.load!;
    expect(good.answer.status).toBe("met");
    expect(k.ovalMm[1]).toBeLessThan(0.18);
    expect(k.minorGapMm[0]).toBeGreaterThan(0.18);
    expect(k.padCompressionMm[0]).toBeGreaterThan(0.10);
    expect(inside(0.96257163,k.normalEachN)).toBe(true);
    expect(good.trials[0]!.summary.verified).toEqual([[0,360]]);
    const free = run({ gapMm: 0.38 });
    expect(readRing(free)).toBe(true);
    expect(free.answer.stop).toBe("mesh unloaded");
    expect(free.answer.load!.normalEachN).toEqual([0,0]);
    // Closed form unloaded: z=T/(R ks)=32/(16·20) mm.
    expect(inside(0.1,free.answer.load!.shaftMm)).toBe(true);
    expect(free.answer.load!.ovalMm[0]).toBeGreaterThan(k.ovalMm[1]);
    expect(free.answer.load!.supportCos2[0]).toBeGreaterThan(k.supportCos2[1]);
  });
  test("overload is a witnessed requirement failure, not a geometric blockage", () => {
    const v = run({ torqueNmm: [63.95,64.05] });
    expect(readRing(v)).toBe(true);
    expect(v.answer.status).toBe("short");
    expect(v.answer.stop).toBe("tooth overload");
    expect(v.answer.load!.normalEachN[0]).toBeGreaterThan(1.8);
    expect(v.answer.load!.supportCos2[1]).toBeLessThan(good.answer.load!.supportCos2[0]);
  });
  test("straddling the flank boundary or the rating does not prove a load", () => {
    for (const v of [run({ gapMm: 0.322 }),run({ limitN: 0.963 })]) {
      expect(readRing(v)).toBe(true);
      expect(v.answer.status).toBe("not proven");
      expect(v.answer.load).toBeNull();
    }
  });
  test("the one-boundary chart cannot simply label high interference as full support", () => {
    const v = run({ shimMm: 0.1 });
    expect(readRing(v)).toBe(true);
    expect(v.answer.status).toBe("not proven");
  });
  test("recheck signed equilibrium by direct midpoint quadrature in x, without transformed moments", () => {
    const f = ringFixture();
    for (const key of ["hoopNmm","bendingNmm","toothNmm","supportNmm","shaftNmm","torqueNmm"] as const) {
      const k = centre(f[key]); f[key]=[k,k];
    }
    const v=proveRing(f), k=v.answer.load!;
    expect(readRing(v)).toBe(true);
    const a=centre(k.meanMm), b=centre(k.ovalMm), z=centre(k.shaftMm), w=f.waveMm;
    const delta = (x: number) => (256-w*w)/Math.sqrt(256+w*w-32*w*x)-16+f.shimMm-a-b*x;
    const n=40*Math.max(0,(3*(a+b-f.gapMm)+4*z)/5);
    expect(delta(centre(k.supportCos2))).toBeCloseTo(0,8);
    let q0=0,q1=0;
    for(let i=0;i<16384;i++){
      const x=(i+0.5)/8192-1, force=300*Math.max(delta(x),0)/8192;
      q0+=force; q1+=force*x;
    }
    const h=1500*(a+b*b/16);
    expect(q0).toBeCloseTo(h+1.2*n,6);
    expect(q1).toBeCloseTo(35*b+b*h/8+1.2*n,6);
    expect(20*z+1.6*n).toBeCloseTo(32/16,8);
  });
  test("no caller aliases or unsupported stiffnesses", () => {
    const f=ringFixture(), v=proveRing(f);
    f.gapMm=0.35;
    expect(readRing(v,ringFixture())).toBe(true);
    expect(readRing(v,f)).toBe(false);
    expect(() => run({ shaftNmm: [0,0] })).toThrow();
    expect(() => run({ toothNmm: [80,20] })).toThrow();
    expect(() => run({ supportNmm: [2,NaN] })).toThrow();
  });
  // No digest gate: each substitution actually solves a different physical
  // problem and supplies its valid G5 trees. Rebind to the original, fail.
  const alternatives: Partial<RingData>[] = [
    {waveMm:0.31},{waveMm:0.34},{shimMm:-0.03},{shimMm:-0.05},
    {gapMm:0.18},{gapMm:0.38},{gapMm:0.322},{limitN:0.7},
    {hoopNmm:[1200,1201]},{hoopNmm:[1699,1700]},
    {bendingNmm:[30,30.01]},{bendingNmm:[38,38.05]},
    {supportNmm:[250,250.1]},{supportNmm:[399.9,400]},
    {toothNmm:[35,35.01]},{toothNmm:[49.95,50.05]},
    {shaftNmm:[14.95,15.05]},{shaftNmm:[25,25.02]},
    {torqueNmm:[15.95,16.05]},{torqueNmm:[63.95,64.05]},
  ];
  test.each(alternatives.map((alt,i)=>[i,alt] as const))("reject re-solved question %i", (_, patch) => {
    const other = run(patch);
    expect(readRing(other)).toBe(true);
    expect(other.trials.every(w=>readGraph(w).status==="ok")).toBe(true);
    other.fixture=ringFixture();
    expect(readRing(other)).toBe(false);
  });
  test("reject an invented edge, omitted trial, fake reaction and zero inverse", () => {
    const v=copy(good), w=copy(good), p=copy(good), q=copy(good);
    v.answer.load!.supportCos2=[0.1,0.11];
    w.trials.pop();
    p.answer.load!.normalEachN=[0,0];
    const leaf=q.trials[0]!.proof[0]!;
    if ("inclusion" in leaf) (leaf.inclusion!.inverse as number[][])[0]!.fill(0);
    for (const forgery of [v,w,p,q]) expect(readRing(forgery)).toBe(false);
  });
});
