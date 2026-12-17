// SPDX-License-Identifier: Apache-2.0
import { evaluateGraph, readGraph, type GraphRequest } from "../src/geometry/joint-graph-witness";
import { solveGraph } from "../src/geometry/joint-graph";
import { proveCatch, readCatch, catchFixture, type CatchReceipt } from "../src/geometry/r25-m075";
import { catchQuestion, type CatchInput } from "../src/geometry/r25-m075-witness";
const wire=<T>(x:T):T=>JSON.parse(JSON.stringify(x));
function run(changes:Partial<CatchInput>={}){
  const f={...catchFixture(),...changes},w=wire(proveCatch(f));
  expect(readCatch(w,f)).toBe(true);
  expect(w.proof.outcome.stoppingDistance).toBe("not proven");
  return w;
}
describe("M075 rotating flyweights, captive transfer and static lock",()=>{
  it("matches the closed form, with the exact onset and fully loaded threshold rounded outward",()=>{
    const {native,proof:p}=run();
    expect(native.summary).toMatchObject({verdict:"clear",leaves:2,verified:[[0,8],[0,360]]});
    expect(p.outcome.verdict).toBe("met");
    expect(p.homeReserveN4000).toEqual([6*4000,8*4000]);
    expect(p.onsetRadS).toEqual([23,25]);
    expect(p.fullStrokeRadS).toEqual([49,55]);
    // Two 0.5 kg masses: 172.8 N at seat; 40 N return + 25 N ramp + 80 N slip.
    expect(p.knots[2]).toMatchObject({normalN:[88,100],reflectedN4000:[88*4000,105*4000],
      driveReserveN4000:[111200,219200]});
    expect(p.lockReserveN4000).toEqual([4*4000,25*4000]);
    expect(p.cells.map(c=>c.strokeMm)).toEqual([[0,4],[4,8]]);
  });
  it("binds opposing sliders, bearing, wedge and rail across a shifted contact seam",()=>{
    const g=run({gapQuarters:3}).native.request.graph;
    for(const x of [0,1.5,3,4,6,8]){
      const state=evaluateGraph(g,[[x,x],[37,37]],[]);
      for(const [i,mm] of [0,40+x,-40-x,x,x,x/4,.75].entries()){
        if(i===0)continue;
        const [l,h]=state.expr(g.joints[i]!.q[0]!).v;
        expect(l).toBeLessThanOrEqual(mm/1000);
        expect(h).toBeGreaterThanOrEqual(mm/1000);
      }
    }
  });
  it("understates required effort if the rail is treated as a one-way output",()=>{
    const w=run({windowRadS:[20,47]});
    expect(w.proof.cells[0]!.reserveN4000[0]).toBeGreaterThan(0);
    expect(47*47*.048-40).toBeGreaterThan(0);
    expect(w.proof.knots[2]!.driveReserveN4000[1]).toBeLessThan(0);
    expect(w.native.summary.failure).toBe("forward reserve N at 8");
    expect(w.proof.outcome).toMatchObject({verdict:"short",atMm:8,reason:"forward effort"});
  });
  it("refuses an ambiguous force transfer even if the flyweights have started moving",()=>{
    expect(run({windowRadS:[20,52]}).proof.outcome).toMatchObject({verdict:"not proven",reason:"forward effort"});
  });
  it("discriminates non-trip, premature trip and mixed restraint",()=>{
    expect(run({windowRadS:[25,60]}).proof.outcome).toMatchObject({verdict:"short",reason:"home restraint"});
    expect(run({windowRadS:[24,60]}).proof.outcome.verdict).toBe("not proven");
    expect(run({windowRadS:[23,60]}).proof.outcome.verdict).toBe("met");
  });
  it("can close but still lose its grip after spin-down",()=>{
    expect(run({muMilli:[400,450]}).proof.outcome).toMatchObject({verdict:"short",reason:"retention"});
    expect(run({muMilli:[660,710]}).proof.outcome).toMatchObject({verdict:"not proven",reason:"retention"});
    expect(run({muMilli:[0,10]}).proof.lockReserveN4000).toEqual([-260000,-204480]);
  });
  it("rejects missing bands, invalid contact seams and stale fixtures",()=>{
    expect(()=>run({padNPerMm:[NaN,100]})).toThrow();
    expect(()=>run({gapQuarters:8})).toThrow();
    expect(()=>run({springNPerMm:[2,1]})).toThrow();
    const f=catchFixture(),w=proveCatch(f);
    f.gapQuarters=3;
    expect(readCatch(w)).toBe(true);
    expect(readCatch(w,f)).toBe(false);
    expect(readCatch(null)).toBe(false);
  });
  const original=proveCatch(catchFixture());
  const substitutions:[string,(q:GraphRequest)=>void][]=[
    ...Array.from({length:5},(_,i):[string,(q:GraphRequest)=>void]=>["drop hook "+i,q=>{
      q.graph.hooks!.require=q.graph.hooks!.require.filter((_,j)=>j!==i);
    }]),
    ...Array.from({length:7},(_,i):[string,(q:GraphRequest)=>void]=>["detach frame "+i,q=>{q.graph.joints[i]!.q=[0];}]),
    ...Array.from({length:4},(_,i):[string,(q:GraphRequest)=>void]=>["substitute load band "+i,q=>{
      q.graph.lash=q.graph.lash!.map((b,j)=>i===j?[1,1]:b);
    }]),
    ["reverse ramp",q=>{q.graph.joints[5]!.q=[{op:"*",a:-1,b:q.graph.joints[5]!.q[0]!}];}],
    ["no azimuth",q=>{q.graph.drivers[1]!.range=[0,0];}],
    ["soften slot",q=>{q.graph.rows[0]!.limit=-100;}],
    ["no return limit",q=>{q.graph.hooks!.require[4]!.limit=-1000;}],
  ];
  it.each(substitutions)("rejects genuinely re-solved /3: %s",(_,edit)=>{
    const q:GraphRequest=wire(catchQuestion(catchFixture()));
    edit(q);
    const native=solveGraph(q);
    expect(readGraph(native).status).toBe("ok");
    expect(readCatch({...original,native})).toBe(false);
  });
  const changes:[string,(w:CatchReceipt)=>void][]=[
    ["early contact",w=>{w.proof.knots[1]!.normalN=[1,2];}],
    ["no reflected force",w=>{w.proof.knots[2]!.reflectedN4000=[0,0];}],
    ["wider reserve",w=>{w.proof.cells[1]!.reserveN4000=[0,1e6];}],
    ["no loaded cell",w=>{w.proof.cells.pop();}],
    ["altered slot",w=>{w.proof.knots[1]!.radiusMm++;}],
    ["sleeve compression",w=>{w.proof.knots[2]!.compressionQuarters++;}],
    ["onset",w=>{w.proof.onsetRadS=[23,24];}],
    ["full threshold",w=>{w.proof.fullStrokeRadS=[49,54];}],
    ["lock reserve",w=>{w.proof.lockReserveN4000=[0,0];}],
    ["graph omission",w=>{w.native.proof=[];}],
    ["stopping claim",w=>{Object.assign(w.proof.outcome,{stoppingDistance:123});}],
    ["met after rail stall",w=>{Object.assign(w,run({windowRadS:[20,47]}));w.proof.outcome=original.proof.outcome;}],
  ];
  it.each(changes)("rejects changed mechanics: %s",(_,edit)=>{
    const w=wire(original); edit(w); expect(readCatch(w)).toBe(false);
  });
});
