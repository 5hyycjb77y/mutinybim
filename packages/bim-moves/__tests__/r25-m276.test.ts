// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "../src/geometry/joint-graph";
import { evaluateGraph, readGraph, type GraphRequest, type GraphWitness } from "../src/geometry/joint-graph-witness";
import { conveyorFixture276, proveConveyor276, readConveyor276, type ConveyorReceipt276 } from "../src/geometry/r25-m276";
import { conveyorPhysicalRows, conveyorQuestion, readConveyorBinding, type Conveyor276 } from "../src/geometry/r25-m276-witness";

const clone = <T>(v:T):T => JSON.parse(JSON.stringify(v));
function run(patch: Partial<Conveyor276> = {}) {
  const f = { ...conveyorFixture276(), ...patch };
  const receipt = clone(proveConveyor276(f));
  expect(readConveyor276(receipt,f)).toBe(true);
  return receipt;
}
describe("M276 finite roller route, capstan and tracking in one stroke", () => {
  it("covers four unequal cylinders, six separation pairs and all hooks", () => {
    const { witness,answer } = run();
    expect(answer).toEqual({ status:"met",verifiedM:[0,0.5],reason:null,violation:null });
    const g = witness!.request.graph;
    expect(g.bodies).toHaveLength(4);
    expect(g.pairs).toHaveLength(6);
    expect(g.hooks!.require).toHaveLength(16);
    expect(g.guards).toHaveLength(2);
    expect(witness!.summary.prefix).toBe(witness!.summary.leaves);
  });
  it("encloses the four tangent lengths plus actual quarter arcs, not a centre polygon", () => {
    const g = run().witness!.request.graph;
    const stock = g.hooks!.require[1]!;
    for (const q of [0,0.125,0.25,0.5]) {
      // Width grows while depth shrinks. Compute from actual tangent points.
      const l = (1.37+q)+(0.91-q)+(1.40+q)+(0.86-q)+0.23*Math.PI/2;
      const [lo,hi] = evaluateGraph(g,[[q,q]],[]).expr(stock.value).v;
      expect(lo).toBeLessThanOrEqual(l); expect(hi).toBeGreaterThanOrEqual(l);
      expect(hi-lo).toBeLessThan(1e-12);
    }
  });
  it("benchmarks Euler-Eytelwein at 42 grip values and two stroke limits", () => {
    for (let n=0;n<=41;n++) {
      const m=0.6*n/41;
      const f: Conveyor276 = { ...conveyorFixture276(),mu:[m,m],slackSideN:[100,100],
        resistanceN:[12,12],addedDragNPerM:[35,35] };
      const g = conveyorQuestion(f)!.graph;
      for (const q of [0,0.5]) {
        // Euler–Eytelwein equation: S*exp(mu*theta)=T. Math.expm1 is a
        // test-only reference; neither solver nor reader delegates to it.
        const ref = 100*Math.expm1(m*Math.PI/2)-(12+35*q);
        const primary = evaluateGraph(g,[[q,q]],[]).expr(g.hooks.require[5]!.value).v;
        const secondary = conveyorPhysicalRows(f,[q,q]).get("traction reserve N")!;
        for (const [lo,hi] of [primary,secondary]) {
          expect(lo).toBeLessThanOrEqual(ref); expect(hi).toBeGreaterThanOrEqual(ref);
          expect(hi-lo).toBeLessThan(4e-9);
        }
      }
    }
  });
  it("witnesses loss of grip without changing belt length", () => {
    const w = run({mu:[0.03,0.05]});
    expect(w.answer.reason).toBe("traction reserve N");
    expect(w.answer.violation!.reading[1]).toBeLessThan(-3);
    expect(w.answer.violation!.cellM).toEqual([0,0.5]);
    expect(w.answer.verifiedM).toBeNull();
  });
  it("proves a prefix then witnesses travel off the narrow nose despite grip", () => {
    const w = run({sideNPerM:[38,40]});
    expect(w.answer.reason).toBe("nose right edge m");
    const hit = w.answer.violation!;
    expect(hit.reading[0]).toBeGreaterThan(0.216);
    expect(w.answer.verifiedM![1]).toBeGreaterThan(0.25);
    expect(w.answer.verifiedM![1]).toBeLessThan(hit.cellM[0]);
    expect(0.2-0.001+(1+38*hit.cellM[0])/1050).toBeGreaterThan(0.216);
    expect(conveyorPhysicalRows(w.fixture,hit.cellM).get("traction reserve N")![0]).toBeGreaterThan(0);
  });
  it("checks the opposite edge and individual shifted lands", () => {
    expect(run({sideNPerM:[-48,-46]}).answer.reason).toBe("nose left edge m");
    expect(run({landsM:[[-0.23,0.23],[-0.216,0.216],[-0.19,0.25],[-0.23,0.23]]}).answer.reason)
      .toBe("idler left edge m");
  });
  it("propagates uncertainty and refuses invented grip or unsupported tangent topology", () => {
    const mixed = run({mu:[0.04,0.4]});
    expect(mixed.answer.status).toBe("not proven");
    expect(mixed.answer.reason).toMatch(/unresolved: traction/);
    expect(mixed.answer.verifiedM).toBeNull();
    expect(run({mu:null}).witness).toBeNull();
    expect(run({travelM:0.8}).answer.reason).toMatch(/guard: vertical/);
  });
  it("separates stock, travel, torque, tension and guide failures", () => {
    for (const [patch,id] of [
      [{stockM:[4.5,4.8]},"maximum stock m"], [{stockM:[5,6]},"minimum stock m"],
      [{travelM:0.58},"return stroke m"], [{torqueLimitNm:0.5},"drive torque Nm"],
      [{tightLimitN:90},"tight strand N"], [{sideLimitN:0.5},"guide load + N"],
    ] as const) expect(run(patch).answer.reason).toBe(id);
  });
  it("rejects malformed and out-of-series declarations", () => {
    for (const patch of [{mu:[0.6,0.61]},{mu:[0.2,0.1]},{mu:[-0.1,0.1]},{slackSideN:[0,110]},
      {centeringNPerM:[0,5]},{travelM:Infinity},{radiiM:[1,2]},{landsM:[null]}])
      expect(() => proveConveyor276({...conveyorFixture276(),...patch} as Conveyor276)).toThrow();
  });
  it("does not alias the authored question or accept a stale result", () => {
    const f = conveyorFixture276(), w = proveConveyor276(f);
    f.widthM = 1.7;
    expect(readConveyor276(w)).toBe(true);
    expect(readConveyor276(w,f)).toBe(false);
    expect(readConveyor276({})).toBe(false);
  });
  it("rejects fabricated prefix, bad cell, erased G2 planes and fake success", () => {
    const w = run({sideNPerM:[38,40]});
    const mutate = (fn:(r:ConveyorReceipt276)=>void) => {
      const copy=clone(w); fn(copy); expect(readConveyor276(copy)).toBe(false);
    };
    mutate(r => {r.answer.verifiedM = [0,0.5];});
    mutate(r => {r.answer.violation!.cellM = [0.1,0.2];});
    mutate(r => {r.answer.violation!.reading = [0.999,1];});
    mutate(r => {r.answer.status = "met";});
    const v=run(); v.witness!.proof = [{inclusion:{box:[],inverse:[]},planes:[]}];
    expect(readConveyor276(v)).toBe(false);
  });
});

type Mutable<T> = T extends object ? { -readonly [K in keyof T]: Mutable<T[K]> } : T;
// Re-solve each forged question. Its own /3 proof is valid; the physical
// reader must still refuse it as a certificate for the original assembly.
const attacks: [string,(g:Mutable<GraphRequest["graph"]>)=>void][] = [
  ["shortened stroke",g=>{g.drivers[0]!.range[1]=0.25;}],
  ["wrong travel axis",g=>{g.joints[0]!.axis=1;}],
  ["frozen take-up",g=>{g.joints[1]!.q[0]=0;}],
  ["unlinked idler",g=>{g.joints[2]!.parent=-1;}],
  ["larger drive",g=>{g.bodies[0]!.shape={kind:"cylinder",center:[0.08,-0.08],radius:0.09};}],
  ["wider nose",g=>{g.bodies[1]!.shape={kind:"cylinder",center:[-0.05,-0.05],radius:0.05,height:[-0.3,0.3]};}],
  ["missing pair",g=>{g.pairs.pop();}],
  ["drop guards",g=>{g.guards=[];}],
  ["set capstan to constant",g=>{g.hooks!.require[5]!.value=1000;}],
  ["inverted grip test",g=>{g.hooks!.require[5]!.relation="<=";}],
  ["widen edge",g=>{g.hooks!.require[11]!.limit=0.25;}],
  ["erase left edge",g=>{g.hooks!.require.splice(10,1);}],
  ["ignore belt length",g=>{g.hooks!.require.splice(1,2);}],
  ["ignore torque",g=>{g.hooks!.require.splice(4,1);}],
  ["erase all checks",g=>{g.hooks!.require=[];}],
  ...["mu","slack tension","resistance","drag","datum","bias","slope","stiffness","exp remainder"].map(
    (id,i):[string,(g:Mutable<GraphRequest["graph"]>)=>void]=>[id,g=>{g.lash![i]=[1,1];}]),
];
it.each(attacks)("rejects fresh G5 proof substituting %s", (_id,change) => {
  const w = run(), q = clone(w.witness!.request) as Mutable<GraphRequest>;
  change(q.graph);
  const forged: GraphWitness = solveGraph(q);
  expect(readGraph(forged).status).toBe("ok");
  expect(readConveyorBinding(w.fixture,forged.request)).toBe(false);
  expect(readConveyor276({...w,witness:forged})).toBe(false);
});
