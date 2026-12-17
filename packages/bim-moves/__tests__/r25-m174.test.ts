// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "../src/geometry/joint-graph";
import { inspectGraph, readGraph, type GraphRequest } from "../src/geometry/joint-graph-witness";
import { proveSpan, readSpan, spanFixture, type SpanReceipt } from "../src/geometry/r25-m174";
import { type SpanInput } from "../src/geometry/r25-m174-witness";

const wire=<T>(v:T):T=>JSON.parse(JSON.stringify(v));
const trial=(changes:Partial<SpanInput>={})=>{
  const f={...spanFixture(),...changes},w=wire(proveSpan(f));
  expect(readSpan(w,f)).toBe(true);
  return w;
};
const good=proveSpan(spanFixture());
describe("M174 rolling lift / four finite rack teeth",()=>{
  it("owns every half-pitch including both sides of three handovers",()=>{
    const w=trial();
    expect(w.answer).toEqual({status:"met",verifiedDeg:30,reason:null,failureDeg:null});
    expect(w.cells.map(c=>c.tooth)).toEqual([0,1,1,2,2,3]);
    for(const z of w.cells){
      const a=z.seats[z.tooth]!;
      expect(a.heightUm[0]).toBeGreaterThan(-31000);
      expect(a.heightUm[1]).toBeLessThan(31000);
      expect(z.graph.summary.verified).toEqual([z.deg]);
    }
  });
  it("compares all forces with independent equilibrium about actual contact",()=>{
    // OpenStax University Physics I §12.1, sum of moments and forces.
    // Native trig appears ONLY in the independent test oracle.
    for(const c of good.cells){
      const rows=inspectGraph(c.graph).rows;
      const checked=(name:string,value:number)=>{
        const a=rows.find(r=>r.id===name)!.achieved!;
        expect(a[0]).toBeLessThanOrEqual(value+1e-9);
        expect(a[1]).toBeGreaterThanOrEqual(value-1e-9);
      };
      for(let i=0;i<=20;i++){
        const q=(c.deg[0]+i/4)*Math.PI/180;
        const t=(q-c.tooth*Math.PI/18)*12/13,x=-12*t/13,z=5*t/13;
        checked("rack-low-mm",z*1000);
        for(const W of [950,975,1000]){
          const gravMoment=-W*(1.2*Math.cos(q)+.8*Math.sin(q));
          const tooth=-gravMoment/((z-1)*(-12/13)-x*5/13);
          const S=tooth*5/13,total=W-S;
          // Moment about -Y rail: near reaction times rail spread 1 m.
          const near=.6*W-.5*S;
          checked("tooth-normal-N",tooth);checked("hub-drive-N",12*tooth/13);
          checked("separation-N",S);checked("near-rail-N",near);checked("far-rail-N",total-near);
        }
      }
    }
  });
  it("cross-checks the generated curve against all rack faces without using the graph",()=>{
    const s=5/13,c=12/13;
    let minGap=Infinity,minNeighbour=Infinity;
    for(let k=0;k<4;k++)for(let i=0;i<=60;i++)for(let j=-55;j<=55;j++){
      const q=i*Math.PI/360,t=j/500,u=k*Math.PI/18+t/c;
      const x=q-c*t*Math.cos(q-u)+(s*t-1)*Math.sin(q-u);
      const z=1+c*t*Math.sin(q-u)+(s*t-1)*Math.cos(q-u);
      minGap=Math.min(minGap,-c*(x-k*Math.PI/18)+s*z);
      for(let n=0;n<4;n++)if(n!==k)minNeighbour=Math.min(minNeighbour,Math.abs(x-n*Math.PI/18)-.040*s/c);
    }
    expect(minGap).toBeGreaterThan(-1e-13);
    expect(minNeighbour).toBeGreaterThan(.04);
  });
  it.each([0,1,2,3])("witnesses missing tooth %i only when all alternatives miss",missing=>{
    expect(trial({missing}).answer).toMatchObject({status:"short",failureDeg:10*missing,reason:"rack gap"});
  });
  it("does not need the fourth tooth when stopping at 20°",()=>expect(trial({missing:3,endDeg:20}).answer.status).toBe("met"));
  it("resolves the contact overlap boundary in whole mm",()=>{
    expect(trial({faceMm:31}).answer.status).toBe("met");
    expect(trial({faceMm:30}).answer).toMatchObject({status:"short",failureDeg:5,reason:"rack gap"});
  });
  it("a moving reaction unloads the far rim despite pitch and reach being good",()=>{
    const w=trial({eccentricMm:215});
    expect(w.answer).toEqual({status:"short",failureDeg:20,reason:"rail unloaded",verifiedDeg:15});
    expect(w.cells.at(-1)!.end!.summary.failure).toBe("far-rail-N");
    expect(trial({eccentricMm:215,endDeg:10}).answer.status).toBe("met");
  });
  it("mixed final cell does not inherit success from a clear endpoint",()=>{
    const w=trial({eccentricMm:200});
    expect(w.answer).toMatchObject({status:"not proven",verifiedDeg:25,reason:"unresolved"});
    expect(w.cells.at(-1)!.end!.summary.verdict).toBe("clear");
  });
  it("respects empty and partial cell budgets",()=>{
    expect(trial({budget:0}).answer).toMatchObject({status:"not proven",verifiedDeg:0,reason:"cell budget"});
    expect(trial({budget:2}).answer).toMatchObject({status:"not proven",verifiedDeg:10,reason:"cell budget"});
  });
  it("refuses unsupported data and binds the precise original load",()=>{
    expect(()=>trial({weightN:[0,3]})).toThrow();
    expect(()=>trial({endDeg:40})).toThrow();
    expect(()=>trial({faceMm:41})).toThrow();
    expect(()=>trial({eccentricMm:NaN})).toThrow();
    expect(readSpan(null)).toBe(false);
    expect(readSpan(good,{...spanFixture(),weightN:[1000,1000]})).toBe(false);
    const f=spanFixture(),w=proveSpan(f);f.faceMm=22;expect(readSpan(w)).toBe(true);
  });
  // Re-seal against native /3: these are VALID proofs of the wrong mechanics.
  const edits:[string,(g:GraphRequest["graph"])=>void][]=[
    ...Array.from({length:10},(_,i):[string,(g:GraphRequest["graph"])=>void]=>["drop hook "+i,g=>{
      g.hooks!.require=g.hooks!.require.filter((_,j)=>j!==i);
    }]),
    ["wrong radius",g=>{g.constraints=[{kind:"roll",input:{d:0},output:{x:0},factor:.999}];}],
    ["other load",g=>{g.lash=[[850,900]];}],
    ["freeze sector",g=>{g.joints[1]!.q=[0];}],
    ["shift centre height",g=>{g.joints[0]!.at=[0,0,.95];}],
    ["detach translation",g=>{g.joints[0]!.q=[0];}],
    ["other interval",g=>{g.drivers[0]!.range=[0,4];}],
    ["substitute tooth",g=>{g.hooks!.require[0]!.id="sector-2";}],
    ["invent thrust",g=>{g.hooks!.require[5]!.value=400;}],
    ["erase separation",g=>{g.hooks!.require[7]!.value=1;}],
    ["allow zero rail normal",g=>{g.hooks!.require[8]!.relation=">=";}],
    ["summed reactions",g=>{g.hooks!.require[8]!.value={lash:0};}],
    ["ignore lower face",g=>{g.hooks!.require[1]!.limit=-110;}],
  ];
  it.each(edits)("rejects native re-solve: %s",(_,edit)=>{
    const w=wire(good),z=w.cells[0]!,q=z.graph.request;
    edit(q.graph);
    z.graph=solveGraph(q);
    expect(readGraph(z.graph).status).toBe("ok");
    expect(readSpan(w)).toBe(false);
  });
  const altered:[string,(w:SpanReceipt)=>void][]=[
    ["swap selected tooth",w=>{w.cells[1]!.tooth=0;}],
    ["omit transfer",w=>{w.cells.splice(1,1);}],
    ["omit alternative",w=>{w.cells[0]!.seats.pop();}],
    ["lose present tooth",w=>{w.cells[2]!.seats[1]!.sectorPresent=false;}],
    ["tighten rack range",w=>{w.cells[0]!.seats[0]!.heightUm=[0,30000];}],
    ["move tangency",w=>{w.cells[0]!.seats[0]!.actionUm=[0,1];}],
    ["wrong signed phase",w=>{w.cells[1]!.seats[1]!.phaseDeg=[0,5];}],
    ["delete inclusion",w=>{w.cells[0]!.graph.proof=[];}],
    ["pretend continued travel",w=>{w.answer.verifiedDeg=40;}],
  ];
  it.each(altered)("refuses forged evidence: %s",(_,edit)=>{
    const w=wire(good);edit(w);expect(readSpan(w)).toBe(false);
  });
  it("cannot promote an empty prefix or fit the missing tooth by assertion",()=>{
    for(const patch of [{budget:0},{missing:2},{eccentricMm:215}]){
      const w=trial(patch);w.answer=good.answer;expect(readSpan(w)).toBe(false);
    }
  });
});
