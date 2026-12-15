// SPDX-License-Identifier: Apache-2.0
import { inspectGraph, readGraph, type Band } from "../src/geometry/joint-graph-witness";
import { m134Fixture, M134_PRESETS, readM134, sealM134, solveM134, type M134Receipt } from "../src/geometry/r25-m134";
import { readM134Binding } from "../src/geometry/r25-m134-witness";

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const met = solveM134(M134_PRESETS.met), short = solveM134(M134_PRESETS.short);
const partial = solveM134(M134_PRESETS.partial), empty = solveM134(M134_PRESETS.unknown);
function contains([lo, hi]: Band, exact: number) {
  if (!(lo <= exact && exact <= hi)) throw Error("outside interval: " + JSON.stringify({ lo, exact, hi }));
}
describe("M134 plumb rectangular bellows on native G5", () => {
  test.each([met, short, partial, empty])("round trip, exact accepted cells %#", w => {
    expect(readM134(copy(w), w.fixture)).toEqual({ status: "ok", answer: w.answer });
    expect(readGraph(w.witness).status).toBe("ok");
    expect(readM134Binding(w.fixture, w.witness.request)).toBe(true);
    expect(inspectGraph(w.witness).cells.map(c => c.drivers[0])).toEqual(w.answer.cells.map(c => c.degrees));
  });
  test("horizontal benchmark: 12.1 torque balance and 14.1 pressure, OpenStax University Physics I", () => {
    // 2500*1.2 + 400*(2.4+.15) = 4020 N·m; 4020/1.6 = 2512.5 N.
    const w = solveM134(m134Fixture({ lipDeg: [0,0], liftDeg: 0 }));
    const m = w.answer.cells[0]!.metrics;
    contains(m.momentNm,4020); contains(m.normalN,2512.5); contains(m.verticalN,2512.5);
    contains(m.areaM2,.72); contains(m.pressurePa,2512.5/.72); contains(m.shearN,0); contains(m.bearingN,387.5);
    expect(m.pressurePa[1]-m.pressurePa[0]).toBeLessThan(1e-8);
  });
  test("against 2,805 closed forms: 5 continuous common cells × 33 lift angles × 17 lip angles", () => {
    const w = solveM134(m134Fixture({ highAtEndsPa:[4400,2800] }));
    expect(w.answer.summary).toMatchObject({ verdict:"clear", prefix:5, verified:[[0,12]] });
    // Independent equilibrium from the projected footprint:
    // M_pin = p A x_c sec²(q), where A = projected area. Sampling is
    // regression evidence; only interval replay certifies continuous cells.
    for (const {degrees:[a,b],metrics:m,outerM} of w.answer.cells) {
      for (let i=0;i<=32;i++) for (let j=0;j<=16;j++) {
        const q = (a+(b-a)*i/32)*Math.PI/180, lip = (-70+20*j/16)*Math.PI/180;
        const c = Math.cos(q), t = Math.tan(q), h = .34 + 1.6*t;
        const moment = 3960*c + 60*Math.cos(q+lip), z = moment*c*c/1.6, p = z/.72;
        contains(m.areaM2,.72/c); contains(m.nearM,.34+1.3*t); contains(m.farM,.34+1.9*t);
        contains(m.centreM,h); contains(m.momentNm,moment); contains(m.normalN,z/c); contains(m.verticalN,z);
        contains(m.pressurePa,p); contains(m.bearingN,2900-z); contains(m.shearN,z*t);
        contains(m.floorPa,900+500*(h-.2)/.7); contains(m.ceilingPa,4400-1600*(h-.2)/.7);
        contains(outerM[0],1.27); contains(outerM[1],.63); contains(outerM[2],.34+1.9*t+.03);
      }
    }
  });
  test("far rim loses contact before the centre reaches the same height", () => {
    const f = short.answer.failure!;
    expect(f).toMatchObject({ id:"far rim height m", limit:.58, relation:"<=" });
    expect(f.achieved[0]).toBeGreaterThan(.58);
    expect(.34+1.6*Math.tan(f.degrees[1]*Math.PI/180)).toBeLessThan(.58);
    expect(short.answer.summary.verified![0]![1]).toBeLessThan(f.degrees[0]);
  });
  test("chart unavailable and chart ending during lift are not failed reactions", () => {
    expect(empty.answer).toMatchObject({ cells:[], failure:null, summary:{ verdict:"not_proven", stop:"guard: chart end m", verified:null } });
    expect(partial.answer).toMatchObject({ failure:null, summary:{ verdict:"not_proven", stop:"guard: chart end m", verified:[[0,9.1875]] } });
  });
  test("insufficient subdivision cannot round up to met", () => {
    const w = solveM134(m134Fixture({ maxDepth:0, highAtEndsPa:[4400,2800] }));
    expect(w.answer.summary).toMatchObject({ verdict:"not_proven", stop:"unresolved: pressure reserve Pa", verified:null });
  });
  test.each([
    [m134Fixture({ patchXM:[.7,1.3], highAtEndsPa:[10000,10000] }), "hinge bearing N"],
    [m134Fixture({ maxHingeShearN:400 }), "hinge shear N"],
    [m134Fixture({ highAtEndsPa:[4600,2400] }), "pressure reserve Pa"],
    [m134Fixture({ lowAtEndsPa:[4300,3500] }), "pressure above floor Pa"],
    [m134Fixture({ patchXM:[1.85,2.38], rimTravelM:[.2,.95] }), "far edge on deck m"],
    [m134Fixture({ patchWidthM:2 }), "patch width m"],
    [m134Fixture({ deckStopDeg:11 }), "deck stop °"],
    [m134Fixture({ rimTravelM:[.44,.8] }), "near rim height m"],
    [m134Fixture({ maxHingeBearingN:150 }), "hinge bearing cap N"],
    [m134Fixture({ lipLengthM:.7 }), "lip tip above floor m"],
  ] as const)("strict failure at the right physical row %#", (f, id) => {
    const w = solveM134(f);
    expect(w.answer.summary).toMatchObject({ verdict:"blocked", failure:id });
    expect(w.answer.failure!.id).toBe(id);
    expect(readM134(w).status).toBe("ok");
  });
  test("replay against another fixture fails and solving detaches caller data", () => {
    const f = m134Fixture(), w = solveM134(f);
    f.deckWeightN++;
    expect(readM134(w).status).toBe("ok");
    expect(readM134(w,f).status).toBe("rejected");
    expect(() => solveM134(m134Fixture({ chartHeightM:[.34,.34] }))).toThrow();
    expect(() => solveM134(m134Fixture({ patchWidthM:NaN }))).toThrow();
  });
});

type Change = (q: Record<string,any>) => void;
const attacks: [string,M134Receipt,Change][] = [
  ["geometry: patch wider",met,q=>{q.fixture.patchWidthM+=.15;}],
  ["geometry: patch moves",met,q=>{q.fixture.patchXM=[1.2,1.8];}],
  ["geometry: pin moves",met,q=>{q.witness.request.graph.joints[0].at[2]+=.1;}],
  ["geometry: lip offset",met,q=>{q.witness.request.graph.joints[1].at[0]=.2;}],
  ["geometry: envelope",met,q=>{q.answer.cells[0].outerM[2][1]-=.1;}],
  ["geometry: lip freedom removed",met,q=>{q.witness.request.graph.lash=[[-60,-60]];}],
  ["physics: normal reversal",met,q=>{q.answer.cells[0].metrics.normalN=[-2500,-2400];}],
  ["physics: unloaded lip",met,q=>{q.fixture.lipWeightN=10;}],
  ["physics: gravity centre",met,q=>{q.fixture.deckCogM=.05;}],
  ["physics: pressure schedule",met,q=>{q.fixture.highAtEndsPa=[1600,1500];}],
  ["physics: pressure demand",met,q=>{q.answer.cells[0].metrics.pressurePa=[0,10];}],
  ["physics: support shear",met,q=>{q.answer.cells[0].metrics.shearN=[0,0];}],
  ["physics: hinge bearing",met,q=>{q.answer.cells[0].metrics.bearingN=[0,0];}],
  ["physics: substituted bearing law",met,q=>{q.witness.request.graph.hooks.require[9].value=10;}],
  ["physics: chart guard removed",empty,q=>{q.witness.request.graph.guards=[];}],
  ["proof: false contact",short,q=>{q.answer.failure.achieved=[1,2];}],
  ["proof: moved failure",short,q=>{q.answer.failure.degrees=[0,6];}],
  ["proof: truncated partition",short,q=>{delete q.witness.proof[0].right;}],
  ["proof: gap after prefix",partial,q=>{q.answer.cells[0].degrees[1]-=.1;}],
  ["proof: fabricated full coverage",partial,q=>{q.answer.summary.verified=[[0,12]];}],
  ["proof: false native verdict",empty,q=>{q.witness.summary.verdict="clear";q.answer.summary.verdict="clear";}],
  ["proof: fabricated values on empty prefix",empty,q=>{q.answer.cells=met.answer.cells;}],
];
test.each(attacks)("reject freshly re-sealed %s", (_,original,change) => {
  const w = copy(original);
  change(w);
  const resealed = sealM134(w);
  expect(readM134(copy(resealed)).status).toBe("rejected");
});
