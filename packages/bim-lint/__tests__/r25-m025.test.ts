// SPDX-License-Identifier: Apache-2.0
import { m025Fixture, M025_PRESETS, readM025, solveM025, type M025Receipt } from "../src/geometry/r25-m025";
import { evaluateGraph, readGraph, type Band } from "../src/geometry/joint-graph-witness";
import { solveGraph } from "../src/geometry/joint-graph";
import { m025Question } from "../src/geometry/r25-m025-witness";
import { paveNdSha } from "../src/geometry/pave-nd-witness";

const copy=<T>(o:T):T=>JSON.parse(JSON.stringify(o));
const {met,short,unknown,weak,unseated}=M025_PRESETS;
const full=solveM025(met),edge=solveM025(short),outside=solveM025(unknown);
function encloses([lo,hi]:readonly number[],x:number){
  if(!(lo!<=x&&x<=hi!))throw Error(JSON.stringify({lo,x,hi}));
}
function reseal(w:M025Receipt){
  const {digest,storedDigest,...stored}=w;
  const {w:graph,cells,...claims}=stored;
  expect(digest&&storedDigest&&graph&&cells).toBeTruthy();
  return {...stored,digest:paveNdSha(claims),storedDigest:paveNdSha(stored)};
}
describe("M025 · outboard equal-arm roller closer",()=>{
  test.each([full,edge,outside,solveM025(weak),solveM025(unseated)])("accept serialized proof %#",w=>{
    expect(readGraph(w.w).status).toBe("ok");
    expect(readM025(copy(w),w.fixture).status).toBe("ok");
  });
  test("fixed arm, finite roller and power share the whole opening",()=>{
    expect(full).toMatchObject({verdict:"met",verified:[0,60],failure:null});
    let previous=0;
    for(const cell of full.cells){
      expect(cell.deg[0]).toBe(previous);previous=cell.deg[1];
      expect(cell.state.rollerN[0]).toBeGreaterThan(0);
      expect(cell.state.railN[0]).toBeGreaterThan(0);
      expect(cell.workJ[0]).toBeGreaterThan(0);
    }
    expect(previous).toBe(60);expect(full.returnWorkJ![0]).toBeGreaterThan(0);
  });
  test("all four band corners against force × moment arm and virtual work; OpenStax University Physics I §§10.6,12.1",()=>{
    // Host trig here is an independent diagnostic only. Derive spring torque
    // from the cam reaction at the disk centre, NOT from the interval slope.
    for(const {deg:[a,b],state:m} of full.cells)for(let i=0;i<=16;i++)for(let mask=0;mask<16;mask++){
      const q=(a+(b-a)*i/16)*Math.PI/180, phi=Math.PI/3-2*q;
      const c=Math.cos(q),s=Math.sin(q),u=.006*Math.cos(phi),v=.006*Math.sin(phi);
      const h=Math.sqrt(.02**2-u*u),x=h-v, rate=2*u-2*u*v/h;
      const k=mask&1?20000:18000,d=mask&2?1300:900,mu=mask&4?.1:.04,speed=mask&8?.45:0;
      const n=(k*(x-.008)-rate*speed*d)*.02/h, T=u*n*h/.02-v*n*u/.02;
      const reaction=T/(.26*c+.26*s*mu), hinge=2*T-2*.26*s*mu*reaction-.26;
      encloses(m.shoeM,.52*c);encloses(m.pistonM,x);encloses(m.rollerN,n);
      encloses(m.spindleNm,T);encloses(m.railN,reaction);encloses(m.returnNm,hinge);
    }
  });
  test("closed form: spring energy at 60° minus work at hinge; OpenStax University Physics I §8.1",()=>{
    const w=solveM025(m025Fixture({springNPerM:[18000,18000],shoeMu:[0,0],dashpotNsPerM:[0,0]}));
    const h=Math.sqrt(.02**2-.003**2),half=.003*Math.sqrt(3);
    const work=9000*((h+half-.008)**2-(h-half-.008)**2)-.26*Math.PI/3;
    encloses(w.returnWorkJ!,work);
    expect(w.returnWorkJ![1]!-w.returnWorkJ![0]!).toBeLessThan(work*.5);
  });
  test("the shoe centre still fits, but its round edge has already left the rail",()=>{
    expect(edge).toMatchObject({verdict:"short",returnWorkJ:null,failure:{id:"Inner rail edge m"}});
    expect(edge.failure!.value[1]).toBeLessThan(.255);
    expect(edge.failure!.value[0]+.012).toBeGreaterThan(.255);
    expect(edge.verified![1]).toBeLessThan(edge.failure!.deg[0]);
    const {request,metrics}=m025Question(short);
    expect(evaluateGraph(request.graph,[[60,60]],[]).expr(metrics.returnNm).v[0]).toBeGreaterThan(0);
    expect(edge.cells.at(-1)!.deg[1]).toEqual(edge.verified![1]);
  });
  test("full contact alone cannot overcome resistance",()=>{
    const w=solveM025(weak);
    expect(w.failure?.id).toBe("Closing reserve Nm");
    expect(w.failure!.value[1]).toBeLessThan(0);
    const {request}=m025Question(weak);
    const g=request.graph;
    expect(solveGraph({...request,graph:{...g,hooks:{inflate:[],require:g.hooks.require.slice(0,-1)}}}).summary.verdict).toBe("clear");
  });
  test("no invented tension, no inferred speed rating",()=>{
    expect(solveM025(unseated).failure?.id).toBe("Roller compression N");
    expect(outside).toMatchObject({verdict:"not proven",stop:"guard: Uncharted closing speed rad/s",verified:null,cells:[],returnWorkJ:null});
  });
  test("finite guide, transverse capture and opposing end stop",()=>{
    expect(solveM025(m025Fixture({guideM:[.008,.028]})).failure?.id).toBe("Piston outer edge m");
    expect(solveM025(m025Fixture({channelM:.02})).failure?.id).toBe("Shoe diameter m");
    expect(solveM025(m025Fixture({railM:[.24,.528]})).failure?.id).toBe("Outer rail edge m");
  });
  test("detached input and alternate job rejection",()=>{
    const f=m025Fixture(),w=solveM025(f);
    f.rollerRadiusM*=1.01;
    expect(readM025(w).status).toBe("ok");
    expect(readM025(w,f).status).toBe("rejected");
    expect(()=>solveM025(m025Fixture({shoeMu:[.2,.1]}))).toThrow();
    expect(()=>solveM025(m025Fixture({camRadiusM:.004}))).toThrow();
  });
  const fields=Object.keys(full.cells[0]!.state) as (keyof M025Receipt["cells"][number]["state"])[];
  test.each(fields)("re-sealed false %s",key=>{
    const w=copy(full); w.cells[0]!.state[key]=[0,0];
    expect(readM025(reseal(w)).status).toBe("rejected");
  });
  test.each(["work","coverage","stop","empty","failure","stroke","handover","torque","unbounded"])("re-sealed false %s",key=>{
    const w=copy(key==="failure"?edge:key==="empty"?outside:full);
    switch(key){
      case "work": w.returnWorkJ=[0,0];break;
      case "coverage": w.cells.shift();break;
      case "stop": w.stop="closure";break;
      case "empty": w.verified=[0,60];break;
      case "failure":w.failure!.value=[0,0];break;
      case "stroke": w.cells[0]!.deg=[0,60];break;
      case "handover":w.cells[0]!.workJ=[1,2];break;
      case "torque":w.w.summary.verified=[[0,55]];break;
      case "unbounded":w.w.summary.prefix++;break;
    }
    expect(readM025(reseal(w)).status).toBe("rejected");
  });
  test.each([{rollerRadiusM:.004},{armM:.259},{camRadiusM:.016},{shoeMu:[0,0] as Band}])("valid substitute graph rejected %#",edit=>{
    const w=copy(full); w.w=solveM025(m025Fixture(edit)).w;
    expect(readGraph(w.w).status).toBe("ok");
    expect(readM025(reseal(w))).toMatchObject({status:"rejected",reason:"Error: different M025 assembly"});
  });
});
