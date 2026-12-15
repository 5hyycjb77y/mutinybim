// SPDX-License-Identifier: Apache-2.0
import { evaluateGraph,readGraph } from "../src/geometry/joint-graph-witness";
import { solveGraph } from "../src/geometry/joint-graph";
import { heartFixture,heartPresets,readHeart,sealHeart,solveHeart,type HeartReceipt } from "../src/geometry/r26-m319";
import { heartGraph } from "../src/geometry/r26-m319-witness";
const wire=<T>(v:T):T=>JSON.parse(JSON.stringify(v));
const accepted=(f=heartFixture())=>{
  const w=wire(solveHeart(f));
  expect(readHeart(w,f)).toBe(true);
  return w;
};
function reseal(w:HeartReceipt){
  return wire(sealHeart(w.fixture,w.answer,w.proofs,w.graphs));
}
const base=wire(solveHeart(heartFixture()));
describe("M319 / lower ledge chooses, not an index",()=>{
  it("seats then resets in one stationary die with 135 nonadjacent clearance pairs",()=>{
    const w=accepted();
    expect(w.answer).toMatchObject({mode:"open",status:"met",requested:[0,8],verified:[0,8],reason:null});
    expect(w.graphs.length).toBe(26);
    expect(w.proofs.clearancePairs).toBe(135);
    expect(w.graphs.every(g=>g.summary.verdict==="clear"&&g.request.graph.pairs.length===3)).toBe(true);
    expect(w.proofs.turns.map(t=>t.at)).toEqual([[26,11],[26,8],[14,3],[14,0],[26,-5],[26,-8],[0,-1],[0,2]]);
    expect(w.proofs.turns.map(t=>t.command)).toEqual(["press","float","spring","float","press","float","spring","float"]);
    expect(w.proofs.turns.every(t=>t.lipUm-t.floorUm===700)).toBe(true);
    expect(w.proofs.turns.map(t=>t.floorUm)).toEqual([700,0,700,0,700,0,700,0]);
    expect(w.proofs.turns.map(t=>t.reserveMN)).toEqual([2805,29,1707,245,1987,29,524,685]);
    expect(w.proofs.rail[0]!.from).toEqual(w.proofs.rail.at(-1)!.to);
    expect(w.proofs.rail.every((c,k,r)=>!k||wire(c.from).join()===r[k-1]!.to.join())).toBe(true);
  });
  it("checks three coordinates after graph evaluation at 234 independent stations",()=>{
    for(const [i,{from:a,to:b}] of base.proofs.rail.entries()){
      for(let k=0;k<=8;k++){
        const t=k/8,graph=base.graphs[i]!.request.graph;
        const tip=evaluateGraph(graph,[[t,t]],[]).frames[2]!;
        for(const j of [0,1,2] as const){
          const actual=((1-t)*a[j]+t*b[j])/(j===2?1000000:1000);
          const [min,max]=tip.t[j]!.v;
          expect(min).toBeLessThanOrEqual(actual);
          expect(max).toBeGreaterThanOrEqual(actual);
        }
      }
    }
  });
  it("checks actual flank balance against all interval corners (not just a positive envelope)",()=>{
    // Hooke and Coulomb balance: OpenStax University Physics 1 §§15.1,
    // 6.2 & 12.1. Independent signed free-body sum, not the solver bound.
    const {fixture:f,proofs:p}=base;
    let leg=0,checks=0;
    for(const {from:[x,y,z],to:[u,v,w]} of p.rail){
      if(w<z){leg++;continue;}
      for(const t of [0,.25,.5,.75,1]){
        const X=x+(u-x)*t,Y=y+(v-y)*t;
        for(const B of f.biasMN)for(const M of f.muMilli)for(const K of f.stiffnessMNperMM)
          for(const P of f.preloadMN)for(const D of f.downMN){
            const spring=P+K*X,fy=-B*Math.max(-1,Math.min(1,Y+X/2-3)),fx=fy/2;
            const mu=M/1000,required=p.turns[leg]!.reserveMN;
            if(u!==x){
              const direction=Math.sign(u-x),L=Math.abs(u-x),s=(v-y)/L;
              const normalSign=-Math.sign(fy),normal=Math.abs(fy)*Math.hypot(1,s)/(1-mu*s*normalSign);
              const resistance=normal*(normalSign*s+mu)/Math.hypot(1,s);
              const hand=direction===1?f.handMN[0]:0;
              expect((hand-spring+fx)*direction-D*(w-z)/1000/L-resistance+1e-8).toBeGreaterThanOrEqual(required);
            }else{
              for(const hand of (x===26?[0,...f.handMN]:[0])){
                expect(fy*Math.sign(v-y)-mu*Math.abs(hand-spring+fx)+1e-8).toBeGreaterThanOrEqual(required);
              }
            }
            checks++;
          }
      }
    }
    expect(checks).toBe(2880);
  });
  it("requires both seated cap load and magnetic hold at a pull, with inclusive equality",()=>{
    const balanced=heartFixture({pocketLimitMN:6030,magneticHoldMN:[1000,1000]});
    const w=accepted(balanced);
    expect(w.answer.status).toBe("met");
    expect(w.answer.rows.find(r=>r.name==="Pocket reaction")!.value).toBe(2600+120*14+1500/2+1000);
    expect(accepted({...balanced,pocketLimitMN:6029}).answer).toMatchObject({status:"short",reason:"pocket reaction",verified:[0,3]});
    expect(accepted({...balanced,magneticHoldMN:[999,1000]}).answer)
      .toMatchObject({status:"short",reason:"magnetic pickup",verified:[0,3]});
  });
  it("does not call a geometric opening a dynamic backtrack",()=>{
    const w=accepted(heartPresets.zero);
    expect(w.answer).toMatchObject({status:"short",verified:null});
    expect(w.proofs.failure).toEqual({at:[26,11],fact:"reverse corridor open to (24,11)",values:[0,0]});
    expect(accepted(heartFixture({stepUm:1})).answer.status).toBe("met");
    expect(accepted(heartFixture({stepUm:1100})).answer.status).toBe("met");
  });
  it("holds at the first far stop when bias loses to static friction on the press cap",()=>{
    const w=accepted(heartPresets.weak);
    expect(w.answer).toMatchObject({status:"short",verified:[0,1]});
    expect(w.proofs.failure).toEqual({at:[26,11],fact:"static friction can hold",values:[50,10000-(2300+90*26)-25,150]});
    expect(w.graphs.length).toBe(5);
  });
  it("sharp cap stiction equality, +1mN and a conservative overlap are distinguished",()=>{
    // With fixed 1000 mN bias and 10,140 mN hand, contact normal is 5000
    // at min spring. Use a stronger hand to make that bound dominant.
    const f=heartFixture({handMN:[9500,13140],muMilli:[100,125],biasMN:[1000,1000]});
    expect(accepted(f).answer.status).toBe("short");
    expect(accepted({...f,biasMN:[1001,1001]}).answer.status).toBe("met");
    expect(accepted(heartFixture({biasMN:[970,1500]})).answer.status).toBe("not proven");
    expect(accepted(heartFixture({biasMN:[972,1500]})).answer.status).toBe("met");
  });
  it("refuses lost stroke, slack, missing down force and inadequate hand effort",()=>{
    expect(accepted(heartFixture({pushUm:25999})).answer).toMatchObject({status:"short",verified:null});
    expect(accepted(heartFixture({playUm:1})).answer).toMatchObject({status:"not proven",verified:null});
    expect(accepted(heartFixture({downMN:[0,500]})).answer).toMatchObject({status:"not proven",verified:null});
    expect(accepted(heartFixture({handMN:[500,800]})).answer).toMatchObject({status:"not proven",verified:null});
  });
  it("does not expose mutable die or caller references",()=>{
    const f=heartFixture(),w=solveHeart(f);
    f.stepUm=0;
    expect(readHeart(w,f)).toBe(false);
    expect(readHeart(w)).toBe(true);
    (w.proofs.turns[0]!.at as unknown as number[])[0]=77;
    expect(accepted()).toEqual(base);
  });
  it("rejects malformed jobs, selector fields and invalid wire data",()=>{
    for(const extra of [{index:2},{stepUm:1.1},{stepUm:1101},{downMN:[500,0]},{muMilli:[0,NaN]},{pushUm:Infinity}]){
      expect(()=>solveHeart({...heartFixture(),...extra} as ReturnType<typeof heartFixture>)).toThrow();
    }
    for(const bad of [null,[],{}, {...base,graphs:Array(27)}, {...base,extra:1}]){
      expect(readHeart(bad)).toBe(false);
    }
  });
  const attacks:[string,(w:HeartReceipt)=>void][]=[
    ["alternate branch",w=>{w.proofs.turns[0]!.exit=[24,11];}],
    ["wrong seat",w=>{w.proofs.turns[3]!.at=[14,1];}],
    ["false stop",w=>{w.proofs.turns[7]!.wrong=[0,2];}],
    ["lip tongue",w=>{w.proofs.turns[2]!.lipUm--;}],
    ["axial instead of float",w=>{w.proofs.turns[1]!.command="spring";}],
    ["wrong lateral sign",w=>{w.proofs.turns[7]!.exit=[-2,2];}],
    ["unearned reserve",w=>{w.proofs.turns[1]!.reserveMN++;}],
    ["silent bias change",w=>{w.fixture.biasMN=[50,1500];}],
    ["zero riser",w=>{w.fixture.stepUm=0;}],
    ["slack",w=>{w.fixture.playUm=1;}],
    ["under-rated cap",w=>{w.fixture.pocketLimitMN=6029;}],
    ["weak magnet",w=>{w.fixture.magneticHoldMN=[900,1200];}],
    ["short hand travel",w=>{w.fixture.pushUm=25999;}],
    ["missing terminal graph",w=>{w.graphs=w.graphs.slice(0,-1);w.proofs.rail.pop();}],
    ["nonadjacent rails",w=>{w.proofs.clearancePairs--;}],
    ["seated after reset",w=>{w.answer.mode="latched";}],
    ["erased pocket verdict",w=>{w.answer.rows.splice(8,1);}],
    ["wrong comparison",w=>{w.answer.rows[0]!.relation=">=";}],
    ["silent fork omission",w=>{w.proofs.turns.splice(3,1);}],
    ["unjustified prefix",w=>{w.answer.verified=[0,7];}],
  ];
  it.each(attacks)("rejects re-sealed %s",(_id,change)=>{
    const w=wire(base);change(w);
    expect(readHeart(reseal(w))).toBe(false);
  });
  it.each([4,6,10,12,16,18,23,25])("rejects freshly solved, re-sealed truncation of drop %i",i=>{
    const w=wire(base),c=w.proofs.rail[i]!;
    expect(c.from[2]).toBeGreaterThan(c.to[2]);
    const wrong={from:c.from,to:[c.to[0],c.to[1],c.to[2]+1] as const};
    const fake=solveGraph(heartGraph(w.fixture,wrong));
    expect(readGraph(fake).status).toBe("ok");
    expect(fake.summary.verdict).toBe("clear");
    w.proofs.rail[i]=wrong;
    w.graphs=w.graphs.map((v,k)=>k===i?fake:v);
    expect(readHeart(reseal(w))).toBe(false);
  });
  it.each([heartPresets.unknown,heartPresets.short,heartPresets.weak,heartPresets.zero])("rejects re-sealed success over a stop %p",f=>{
    const w=accepted(f);w.answer={...w.answer,status:"met",verified:[0,8],reason:null};
    expect(readHeart(reseal(w))).toBe(false);
  });
});
