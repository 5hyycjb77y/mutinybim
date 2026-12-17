// SPDX-License-Identifier: Apache-2.0
import { m253Fixture, M253_PRESETS, readM253, sealM253, solveM253, type M253Fixture } from "../src/geometry/r25-m253";
import { checkM253Balance } from "../src/geometry/r25-m253-witness";

const met=solveM253(M253_PRESETS.met);
const pass=met.answer.verified[0]!;
const parsed=<T>(w:T):T=>JSON.parse(JSON.stringify(w));
test.each(["met","short","unknown"] as const)("independent G5 wire reader: %s",key=>{
  const f=M253_PRESETS[key], w=parsed(solveM253(f));
  expect(w.answer.verdict).toBe(key==="unknown"?"not proven":key);
  expect(readM253(w,f).status).toBe("ok");
  if(key!=="met")expect(w.answer.verifiedRange).toBeNull();
  if(key==="short"){
    expect(w.answer.reason).toBe("left upper slip + N");
    expect(w.answer.failedCandidate?.rows.find(r=>r.id===w.answer.reason)?.achieved[1]).toBeLessThan(-2);
  }
  if(key==="unknown")expect(w.answer.failedCandidate).toBeNull();
});

test("free yaw and translation; symmetric static closed form (see M253 derivation)",()=>{
  // 4[k(a(a+g)+b²)−aQ] = 6.95 Nm. Exact solve at sin θ = .04.
  const finger={...m253Fixture().left,stiffnessNPerM:[2500,2500] as const,pressurePa:[150000,150000] as const,
    tendonPerPadN:[8,8] as const};
  const w=solveM253(m253Fixture({left:finger,right:finger,command:[1,1],loadXN:[0,0],loadYN:[-4,-4],coupleNm:[.278,.278]}));
  const v=w.answer.verified[0]!.values;
  expect(w.answer.verdict).toBe("met");
  for(const [range,n] of [[v.x,0],[v.y,-.0004],[v.yaw,Math.asin(.04)*180/Math.PI]] as const){
    expect(range[0]).toBeLessThanOrEqual(n);expect(range[1]).toBeGreaterThanOrEqual(n);
    expect(range[1]-range[0]).toBeLessThan(1e-9);
  }
});
test("unequal fingers: directly sum physical forces, then bisect about plate centre, not stiffness centre",()=>{
  for(const a of [-1,0,1])for(const b of [-1,0,1]){
    const q=.9+.1*b,T=.22*a;
    const f=m253Fixture({loadXN:[1,1],loadYN:[-6,-6],command:[q,q],coupleNm:[T,T]});
    const cell=solveM253(f).answer.verified[0]!;
    function direct(theta:number){
      const c=Math.cos(theta),s=Math.sin(theta);
      const sites=[-1,1].flatMap(i=>[1,-1].map(j=>{
        const k=i===-1?2500:2650,D=q*(i===-1?23:23.5);
        const x=i*.025*c-j*.015*s,y=i*.025*s+j*.015*c;
        return {x,y,k,Fx:k*(i*.028-x)-i*D,Fy:k*(j*.015-y)};
      }));
      const tx=sites.reduce((t,p)=>t+p.Fx,1)/10300,ty=sites.reduce((t,p)=>t+p.Fy,-6)/10300;
      const pads=sites.map(p=>({...p,X:p.Fx-p.k*tx,Y:p.Fy-p.k*ty}));
      return {tx,ty,pads,moment:pads.reduce((t,p)=>t+p.x*p.Y-p.y*p.X,T)};
    }
    let lo=-.5,hi=.5;
    for(let i=0;i<60;i++){
      const t=(lo+hi)/2;
      if(direct(t).moment>0)lo=t;else hi=t;
    }
    const d=direct(lo);
    expect(Math.abs(d.moment)).toBeLessThan(1e-12);
    const inside=(n:number,v:readonly number[])=>expect(v[0]!<=n&&n<=v[1]!).toBe(true);
    inside(lo*180/Math.PI,cell.values.yaw);inside(d.tx,cell.values.x);inside(d.ty,cell.values.y);
    d.pads.forEach((p,i)=>{inside(p.X,cell.contacts[i]!.xN);inside(p.Y,cell.contacts[i]!.yN);});
  }
});
test.each([
  [{yawLimitDeg:1},"positive yaw stop deg"],
  [{yawLimitDeg:1,coupleNm:[-.22,-.21]},"negative yaw stop deg"],
  [{strokeM:.002},"left upper stroke reserve m²"],
  [{shelfTopM:-.012},"plate / shelf"],
] as const)("distinct candidate failure: %p",(changes,id)=>{
  const w=solveM253(m253Fixture(changes));
  expect(w.answer.reason).toBe(id);expect(w.answer.verdict).toBe("short");
  expect(w.answer.failedCandidate).not.toBeNull();expect(readM253(w).status).toBe("ok");
});
test("partial stops, unsupported equilibrium and uncertain shelf never silently pass",()=>{
  const p=solveM253(m253Fixture({yawLimitDeg:1.79}));
  expect(p.answer.verifiedRange![1]).toBeGreaterThan(.8);
  expect(p.answer.verifiedRange![1]).toBeLessThan(1);
  expect(p.answer.verdict).toBe("not proven");
  for(const change of [{coupleNm:[50,51]},{shelfTopM:-.019}] as Partial<M253Fixture>[]){
    const w=solveM253(m253Fixture(change));expect(w.answer.verdict).toBe("not proven");
    expect(w.answer.verifiedRange).toBeNull();expect(w.answer.reason).toBeTruthy();
  }
});
test("direct balance contradiction rejected at zero-import physical layer",()=>{
  expect(checkM253Balance(pass)).toBe(true);
  const c=parsed(pass);c.values.torque=[-10,-10];expect(checkM253Balance(c)).toBe(false);
});
test("snapshot, stale request, malformed input",()=>{
  const f=m253Fixture();const receipt=solveM253(f);
  f.left.pressurePa=[0,0];expect(readM253(receipt,f).status).toBe("rejected");
  expect(readM253(receipt).status).toBe("ok");
  expect(()=>solveM253(m253Fixture({loadYN:[1,0]}))).toThrow();
  expect(()=>solveM253(m253Fixture({padOffsetM:.023}))).toThrow();
});
const faults:[string,(w:typeof met)=>void][]=[
  ["plate attitude",w=>{w.answer.verified[0]!.values.yaw=[0,0];}],
  ["free x",w=>{w.answer.verified[0]!.values.x=[0,0];}],
  ["free y",w=>{w.answer.verified[0]!.values.y=[0,0];}],
  ["angular stability",w=>{w.answer.verified[0]!.values.restoring=[1,10];}],
  ["pressure",w=>{w.fixture.left.pressurePa=[100,101];}],
  ["tendon",w=>{w.fixture.left.tendonPerPadN=[0,0];}],
  ["shear stiffness",w=>{w.fixture.right.stiffnessNPerM=[1600,1600];}],
  ["negative friction",w=>{w.fixture.left.muUpper=[-1,-1];}],
  ["slip",w=>{w.fixture.left.muUpper=[.01,.02];}],
  ["switch couple",w=>{w.fixture.coupleNm=[-.2,-.19];}],
  ["stops",w=>{w.fixture.yawLimitDeg=1;}],
  ["travel",w=>{w.fixture.strokeM=.001;}],
  ["shelf intrusion",w=>{w.fixture.shelfTopM=-.012;}],
  ["material attachment",w=>{w.fixture.padOffsetM=.012;}],
  ["pad loss",w=>{w.answer.verified[0]!.contacts.pop();}],
  ["shear sign",w=>{w.answer.verified[0]!.contacts[0]!.shearN=[-4,-2];}],
  ["reaction",w=>{w.answer.verified[0]!.contacts[0]!.compressionN=[50,55];}],
  ["row drop",w=>{w.answer.verified[0]!.rows.pop();}],
  ["coverage",w=>{w.answer.verifiedRange=[0,1];}],
  ["certificate",w=>{const t=w.witness.proof[0]!;if(!("split" in t))t.inclusion=null;}],
  ["yaw inverse",w=>{const t=w.witness.proof[0]!;if(!("split" in t))t.inclusion!.inverse=[[0]];}],
  ["missing shelf separation",w=>{const t=w.witness.proof[0]!;if(!("split" in t))t.planes=[null];}],
];
test.each(faults)("re-sealed %s rejected without digest reliance",(_,alter)=>{
  const w=parsed(met);alter(w);
  expect(w).not.toEqual(met);
  const read=readM253(sealM253(w.fixture,w.answer,w.witness));
  expect(read.status).toBe("rejected");
  if(read.status==="rejected")expect(read.reason).not.toMatch(/digest/);
});
