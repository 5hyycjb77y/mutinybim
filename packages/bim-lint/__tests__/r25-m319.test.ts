// SPDX-License-Identifier: Apache-2.0
import { evaluateGraph, readGraph, type GraphRequest } from "../src/geometry/joint-graph-witness";
import { solveGraph } from "../src/geometry/joint-graph";
import { tapFixture, tapPresets, solveTap, readTap, sealTap, type TapReceipt, type Tap } from "../src/geometry/r25-m319";
import { tapGraph } from "../src/geometry/r25-m319-witness";
const wire=<T>(v:T):T=>JSON.parse(JSON.stringify(v));
const run=(f:Tap=tapFixture())=>{
  const w=wire(solveTap(f));expect(readTap(w,f)).toBe(true);return w;
};
const reseal=(w:TapReceipt)=>wire(sealTap(w.fixture,w.answer,w.contact,w.graphs));

describe("M319 / indexed heart groove",()=>{
  it("registers the same input at four different positions, then closes the loop",()=>{
    const w=run();
    expect(w.answer).toMatchObject({status:"met",mode:"open",verified:[0,8]});
    expect(w.contact.steps.map(s=>s.endUm)).toEqual([[26000,9000],[14000,0],[26000,-9000],[0,0]]);
    expect(w.contact.steps.map(s=>s.selectorNext)).toEqual([3,4,5,0]);
    expect(w.contact.steps.map(s=>s.command)).toEqual(["push","release","push","release"]);
    // At x=20 the release following push 1 is NOT the release following push 2.
    const ys=[1,3,4,6].map(i=>{
      const g=tapGraph(w.fixture,i).graph;
      const q=i===1?3/(5+Math.sqrt(24)):i===6?-3/(5+Math.sqrt(24)):0;
      const pose=evaluateGraph(g,[[q,q]],[]).frames[1]!.t;
      expect(pose[0]!.v[0]).toBeCloseTo(.020,12);
      return pose[1]!.v[0]*1000;
    });
    [8+Math.sqrt(24),4.5,-4.5,-8-Math.sqrt(24)].forEach((v,k)=>expect(ys[k]).toBeCloseTo(v,10));
  });
  it("checks both finite caps, the side bearings and static F=kx balance",()=>{
    const w=run(),p=w.contact.pocket!;
    expect(w.contact.offsetRadiiUm).toEqual([4000,6000]);
    expect(w.contact.steps[1]!.capPointUm).toEqual([13000,0]);
    expect(p.lowerContactsUm).toEqual([[14600,-800],[13400,-800]]);
    expect(p.incoming4MN[1]/4).toBe(2600+14*120+1000+1500*3/4);
    expect(p.outgoing4MN[0]/4).toBe(2300+14*90-1500*3/4);
    expect(p.magneticReserveMN).toBe(1000);
  });
  it("retains only a certified prefix on a middle stall, despite endpoint success",()=>{
    const w=run(tapPresets.short);
    // F=(B*(s+mu))/(1−mu*s); take adverse high B uphill, low B downhill.
    const margin=(x:number,s:number)=>5900-2600-120*x-(s>0?1500:1000)*(s+.15)/(1-.15*s);
    expect(margin(0,.75)).toBeGreaterThan(0);
    expect(margin(26,-.75)).toBeGreaterThan(0);
    expect(margin(16,.75)).toBeLessThan(0);
    expect(w.answer).toMatchObject({reason:"high bias traction",status:"short",failurePiece:0});
    expect(w.answer.verified![1]).toBeGreaterThan(.8);
    expect(w.answer.verified![1]).toBeLessThan(.94);
  });
  it("checks the actual circular rails and slope-dependent load at 130 independent poses",()=>{
    const f=tapFixture();
    for(const i of [1,6]){
      const g=tapGraph(f,i).graph;
      for(let k=0;k<=64;k++){
        const t=k/32-1,state=evaluateGraph(g,[[t,t]],[]),xy=state.frames[1]!.t;
        const x=1000*xy[0]!.v[0], y=1000*xy[1]!.v[0], h=i===1?1:-1;
        const rr=Math.hypot(x-19,y-h*8);
        expect(rr-4).toBeCloseTo(1,10);expect(6-rr).toBeCloseTo(1,10);
        const slope=(19-x)/Math.abs(y-h*8),den=9-t*t;
        const available=i===1?7200-(2600+x*120):2300+x*90;
        for(const j of [0,1]){
          const traction=available-f.biasMN[j]!*(slope+.15)/(1-.15*slope);
          const scaled=state.expr(g.hooks.require[j+1]!.value).v;
          expect(scaled[0]/(1000*den*(1-.15*slope))).toBeCloseTo(traction,7);
          expect(traction).toBeGreaterThan(0);
        }
      }
    }
  });
  it("does not convert selector overlap or loose clearance into a unique route",()=>{
    expect(run(tapPresets.unknown).answer).toMatchObject({status:"not proven",reason:"selector overlap",verified:null});
    expect(run(tapFixture({pinUm:995})).answer.reason).toBe("unmodelled play");
    expect(run(tapFixture({grooveUm:5000})).answer.reason).toBe("folded offset");
    expect(run(tapFixture({pinUm:1005})).answer).toMatchObject({status:"short",reason:"pin interference"});
  });
  it("rejects overloaded seats even when the spring alone fits; equality is acceptable",()=>{
    expect(run(tapPresets.pocket).answer).toMatchObject({status:"short",reason:"pocket reaction",verified:[0,3]});
    expect(run(tapFixture({pocketLimitMN:6405})).answer.status).toBe("met");
    expect(run(tapFixture({magneticHoldMN:[999,2000]})).answer.reason).toBe("magnetic pickup");
  });
  it("propagates stroke scale into spring load and terminal coordinates",()=>{
    const p=run(tapFixture({scale:2,handMN:[12000,14000],pocketLimitMN:9000}));
    expect(p.answer.status).toBe("met");expect(p.contact.steps[1]!.endUm).toEqual([28000,0]);
    expect(p.contact.pocket!.incoming4MN[1]).toBe(4*(2600+28*120+1000)+3*1500);
  });
  it("does not silently accept another job or malformed loads",()=>{
    const f=tapFixture(),w=solveTap(f);f.scale=2;
    expect(readTap(w)).toBe(true);expect(readTap(w,f)).toBe(false);
    expect(()=>solveTap(tapFixture({biasMN:[2,1]}))).toThrow();
    expect(()=>solveTap(tapFixture({pinUm:1001}))).toThrow();
    expect(()=>solveTap(tapFixture({scale:NaN}))).toThrow();
    expect(readTap(null)).toBe(false);
    expect(readTap({...w,storedDigest:"sha256:000"})).toBe(false);
  });
  const attacks:Array<[string,(w:TapReceipt)=>void]>=[
    ["inverted polarity",w=>{w.contact.steps[1]!.command="push";}],
    ["second stroke erased",w=>{w.contact.steps.pop();}],
    ["skipped pocket",w=>{w.contact.steps[0]!.selectorNext=4;}],
    ["wrong face",w=>{w.contact.steps[1]!.axis=1;}],
    ["translated contact",w=>{w.contact.steps[1]!.capPointUm=[14000,0];}],
    ["lifted endpoint",w=>{w.contact.steps[2]!.endUm=[26000,-8000];}],
    ["lower branch stolen",w=>{w.contact.steps[2]!.mode="upper stop";}],
    ["flank swap",w=>{w.contact.pocket!.lowerContactsUm.reverse();}],
    ["zero cap load",w=>{w.contact.pocket!.incoming4MN=[0,0];}],
    ["stale outgoing normal",w=>{w.contact.pocket!.outgoing4MN=w.contact.pocket!.incoming4MN;}],
    ["no pocket",w=>{w.contact.pocket=null;}],
    ["magnetic reserve",w=>{w.contact.pocket!.magneticReserveMN++;}],
    ["offset radius",w=>{w.contact.offsetRadiiUm=[4001,6000];}],
    ["axial handoff",w=>{w.contact.selectorSpareUm++;}],
    ["bad close",w=>{w.answer.mode="pocket";}],
    ["shortened prefix",w=>{w.answer.verified=[0,7];}],
    ["pin identity",w=>{w.fixture.pinUm=800;}],
    ["drifted scale",w=>{w.fixture.scale=2;}],
    ["under-rated seat",w=>{w.fixture.pocketLimitMN=6000;}],
    ["different preload",w=>{w.fixture.preloadMN=[2000,2300];}],
    ["deleted sweep",w=>{w.graphs=w.graphs.slice(0,7);}],
    ["branch reorder",w=>{w.graphs=w.graphs.slice().reverse();}],
  ];
  it.each(attacks)("rejects re-sealed %s",(_label,change)=>{
    const w=wire(solveTap(tapFixture()));change(w);expect(readTap(reseal(w))).toBe(false);
  });
  it.each([0,1,2,3,4,5,6,7])("rejects a freshly solved graph missing the adverse corner on piece %i",i=>{
    const w=wire(solveTap(tapFixture())),g=w.graphs[i]!.request.graph;
    const request:GraphRequest={...w.graphs[i]!.request,graph:{...g,hooks:{inflate:[],require:g.hooks!.require.slice(0,2)}}};
    const forged=solveGraph(request);expect(readGraph(forged).status).toBe("ok");
    w.graphs=w.graphs.map((v,k)=>k===i?forged:v);expect(readTap(reseal(w))).toBe(false);
  });
  it.each([tapPresets.short,tapPresets.pocket,tapPresets.unknown])("rejects re-sealed met over a stopped run %p",f=>{
    const w=wire(solveTap(f));w.answer={...w.answer,status:"met",verified:[0,8],reason:null};
    expect(readTap(reseal(w))).toBe(false);
  });
});
