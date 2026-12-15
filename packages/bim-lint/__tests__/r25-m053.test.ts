// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "../src/geometry/joint-graph";
import { inspectGraph, readGraph, type Band, type GraphRequest } from "../src/geometry/joint-graph-witness";
import { auditM053Cell } from "../src/geometry/r25-m053-witness";
import { m053Fixture, M053_PRESETS, readM053, sealM053, solveM053, type M053Receipt } from "../src/geometry/r25-m053";

const clone = <T>(x:T):T => JSON.parse(JSON.stringify(x));
const good = solveM053(M053_PRESETS.met), short = solveM053(M053_PRESETS.short);
const empty = solveM053(M053_PRESETS.unknown), partial = solveM053(M053_PRESETS.partial);
const inside = ([lo,hi]:Band,x:number) => {
  if (!(lo <= x && x <= hi)) throw Error(JSON.stringify({lo,x,hi}));
};
test.each([good,short,empty,partial])("detached JSON replay and common native cells %#",w=>{
  expect(readM053(clone(w),w.fixture)).toEqual({status:"ok",answer:w.answer});
  expect(inspectGraph(w.witness).cells.map(c=>c.drivers)).toEqual(w.answer.cells.map(c=>c.box));
});
test("Hooke, static force balance and friction: 6 cells × 9 × 9 poses × 64 material/load corners",()=>{
  // OpenStax University Physics I, §§ 6.2, 12.1, 15.1. Whole-domain
  // guarantees come from outward intervals and exact dyadics, not samples.
  expect(good.answer.summary).toMatchObject({verdict:"clear",prefix:6,leaves:6});
  let count=0;
  for(const {box:[[a,b],[c,d]],metrics:m} of good.answer.cells) {
    for(let i=0;i<=8;i++) for(let j=0;j<=8;j++) for(let mask=0;mask<64;mask++) {
      const u=a+(b-a)*i/8, l=c+(d-c)*j/8;
      const length=1.2-u+.2+(1.2-l), t=(length-(mask&1?1.01:1))*(mask&2?22:20);
      const p=(u-l-.2)*(mask&4?5:4), webHalf=mask&8?1:.9;
      const upper=(mask&16?10.4:10.3)+webHalf+p-t;
      const lower=(mask&32?11.8:11.7)+webHalf-p-t;
      inside(m.lengthM,length); inside(m.tensionN,t); inside(m.pleatN,p);
      inside(m.upperReactionN,upper); inside(m.lowerReactionN,lower);
      if(Math.max(Math.abs(upper),Math.abs(lower))>3.5)throw Error("smallest brake cannot hold");
      count++;
    }
  }
  expect(count).toBe(31104);
});
test("one hand check: 1.55 m path, 11 N tension, 0.6 N pleat, both balances",()=>{
  const f=m053Fixture({upperM:[.7,.7],lowerM:[.35,.35],springNPerM:[20,20],freeM:[1,1],
    pleatNPerM:[4,4],webWeightN:[2,2],upper:{...good.fixture.upper,weightN:[10.3,10.3]},
    lower:{...good.fixture.lower,weightN:[11.7,11.7]}});
  const m=solveM053(f).answer.cells[0]!.metrics;
  inside(m.lengthM,1.55); inside(m.tensionN,11); inside(m.pleatN,.6);
  inside(m.upperReactionN,.9); inside(m.lowerReactionN,1.1);
  expect(m.tensionN[1]-m.tensionN[0]).toBeLessThan(1e-10);
});
test("net zero is not equilibrium: +5.6 N upper and −5.6 N lower exceed opposing brakes",()=>{
  const f=m053Fixture({upperM:[.7,.7],lowerM:[.35,.35],springNPerM:[20,20],freeM:[1,1],
    pleatNPerM:[4,4],webWeightN:[2,2],upper:{...good.fixture.upper,weightN:[15,15]},
    lower:{...good.fixture.lower,weightN:[5,5]}});
  const a=solveM053(f).answer;
  expect(a.failure?.id).toEqual("upper down-slip reserve N");
  expect(a.failure!.achieved[1]).toBeLessThan(-.86);
  expect(()=>auditM053Cell(f,[f.upperM,f.lowerM],null)).toThrow();
  auditM053Cell(f,[f.upperM,f.lowerM],"lower up-slip reserve N");
});
test("overloaded upper brake fails everywhere; chart missing means unknown, not short",()=>{
  expect(short.answer.failure!.achieved[1]).toBeLessThan(-1.06);
  expect(short.answer.failure!.box).toEqual([[.65,.75],[.3,.4]]);
  expect(empty.answer).toMatchObject({summary:{verdict:"not_proven",stop:"guard: pleat chart end m",verified:null},failure:null,cells:[]});
  expect(partial.answer).toMatchObject({summary:{verdict:"not_proven",prefix:2,leaves:24},failure:null});
  expect(solveM053(m053Fixture({maxDepth:0})).answer.summary.verdict).toBe("not_proven");
});
test.each([
  [m053Fixture({freeM:[1.7,1.8]}),"Spring cord: tension minimum N"],
  [m053Fixture({workingN:[1,7]}),"Spring cord: tension cap N"],
  [m053Fixture({workingN:[15,18]}),"working preload N"],
  [m053Fixture({upper:{...good.fixture.upper,interferenceM:-.001}}),"upper pad contact m"],
  [m053Fixture({lower:{...good.fixture.lower,interferenceM:0}}),"lower pad contact m"],
  [m053Fixture({lower:{...good.fixture.lower,weightN:[22,23]}}),"lower down-slip reserve N"],
  [m053Fixture({lower:{...good.fixture.lower,weightN:[1,1.2]}}),"lower up-slip reserve N"],
  [m053Fixture({upper:{...good.fixture.upper,weightN:[.2,.3]}}),"upper up-slip reserve N"],
  [m053Fixture({lowerM:[.66,.73]}),"packed gap m"],
  [m053Fixture({maxGapM:.24}),"deployed gap m"],
] as const)("physical counterexample %#",(f,id)=>{
  const w=solveM053(f);
  expect(w.answer.failure?.id).toEqual(id);
  expect(readM053(clone(w)).status).toBe("ok");
});
test("expected fixture binding, invalid inputs and source isolation",()=>{
  const f=m053Fixture(),w=solveM053(f);
  f.lower.interferenceM=0;
  expect(readM053(w).status).toBe("ok");
  expect(readM053(w,f).status).toBe("rejected");
  expect(()=>solveM053(m053Fixture({springNPerM:[-1,2]}))).toThrow();
  expect(()=>solveM053(m053Fixture({chartEndM:NaN}))).toThrow();
  expect(()=>solveM053(m053Fixture({upperM:[1.3,1.4]}))).toThrow();
});
type Mutable<T> = T extends object ? {-readonly [K in keyof T]:Mutable<T[K]>} : T;
type Change = (r:Mutable<M053Receipt>)=>void;
const attacks:[string,M053Receipt,Change][]=[
  ["different upper rail load",good,w=>{w.fixture.upper.weightN=[30,32];}],
  ["increased lower preload",good,w=>{w.fixture.lower.interferenceM=.012;}],
  ["no spring uncertainty",good,w=>{w.fixture.springNPerM=[20,20];}],
  ["swapped rail loads",good,w=>{[w.fixture.upper,w.fixture.lower]=[w.fixture.lower,w.fixture.upper];}],
  ["unilateral loss",good,w=>{w.fixture.upper.interferenceM=-.01;}],
  ["rail spacing",good,w=>{w.fixture.lowerM=[.36,.41];}],
  ["invented reaction",good,w=>{w.answer.cells[0]!.metrics.upperReactionN=[0,0];}],
  ["double tension",good,w=>{w.answer.cells[0]!.metrics.tensionN=[20,30];}],
  ["collapsed pleats",good,w=>{w.answer.cells[0]!.metrics.pleatN=[0,0];}],
  ["opposite cap",good,w=>{w.answer.cells[0]!.metrics.lowerCapacityN=[-4,-3];}],
  ["erased coverage",good,w=>{w.answer.cells.pop();}],
  ["unrelated first cell",partial,w=>{w.answer.cells[0]!.box[1]=[.1,.2];}],
  ["missing failure",short,w=>{w.answer.failure=null;}],
  ["wrong failure rail",short,w=>{w.answer.failure!.id="lower down-slip reserve N";}],
  ["wrong failure sign",short,w=>{w.answer.failure!.achieved=[1,2];}],
  ["false full proof",empty,w=>{w.witness.summary.verdict="clear";w.answer.summary.verdict="clear";}],
  ["invented empty range",empty,w=>{w.answer.cells=clone(good.answer.cells) as Mutable<M053Receipt>["answer"]["cells"];}],
];
test.each(attacks)("fully re-sealed answer rejected: %s",(_,original,change)=>{
  const w=clone(original) as Mutable<M053Receipt>;
  change(w);
  expect(readM053(sealM053(w)).status).toBe("rejected");
});
const substitutions:[string,(q:Mutable<GraphRequest>)=>void][]=[
  ["frozen moving upper rail",q=>{q.graph.joints[0]!.q=[.7];}],
  ["upper brake drop",q=>{q.graph.hooks!.require=q.graph.hooks!.require.filter(r=> !r.id.startsWith("upper"));}],
  ["no shared tension",q=>{q.graph.hooks!.require.find(r=>r.id==="working preload N")!.value=11;}],
  ["altered spring",q=>{q.graph.lash![1]=[20,20];}],
  ["removed pleat chart",q=>{q.graph.guards=[];}],
  ["reversed contact test",q=>{q.graph.hooks!.require.find(r=>r.id==="upper pad contact m")!.relation="<=";}],
];
test.each(substitutions)("valid native proof for a substituted law rejected: %s",(_,change)=>{
  const q=clone(good.witness.request) as Mutable<GraphRequest>;
  change(q);
  const witness=solveGraph(q);
  expect(readGraph(witness).status).toBe("ok");
  expect(readM053(sealM053({...good,witness}))).toMatchObject({status:"rejected",reason:"Error: different rail or holding law"});
});
