// SPDX-License-Identifier: Apache-2.0
import { proveTwinExchange, readTwinExchange, twinFixture, type ExchangeReceipt } from "../src/geometry/r25-m256";
import { solveGraph } from "../src/geometry/joint-graph";
import { evaluateGraph, readGraph, type GraphRequest, type GraphTree } from "../src/geometry/joint-graph-witness";

const fixture = twinFixture();
const ok = proveTwinExchange(fixture);
const strike = proveTwinExchange({...fixture, guardBottom64:-12});
const copy = <T>(x:T):T => JSON.parse(JSON.stringify(x));
const leaf = (t:GraphTree) => {while ("split" in t) t=t.left; return t;};

test("actuate at both ends, exchange two distinct tools and restore seats",()=>{
  expect(readTwinExchange(copy(ok),fixture)).toBe(true);
  expect(ok.answer).toEqual({verdict:"met",verified:[0,12],reason:null,stoppedCell:null});
  expect(ok.cells.map(c=>c.ticks)).toEqual([[0,1],[1,2],[2,3],[3,4],[4,8],[8,9],[9,10],[10,11],[11,12]]);
  for (const [i,cell] of ok.cells.entries()) {
    const g=cell.witness.request.graph;
    const all = [...g.pairs,...cell.interfaces].map(p=>p.join("/"));
    expect(new Set(all).size).toBe(45);
    expect(all.length).toBe(45);
    expect(g.pairs.length).toBe(i===4?37:35);
    expect(g.excludeAdjacent).toBe(false);
    if (i===1 || i===7) expect(g.hooks!.require.map(x=>x.id)).toEqual(
      ["dock traction N","grip traction N","shaft dwell Nmm","slide dwell N"]);
  }
});
test("closed form friction, pressure and moment controls, worst case full pair on slide",()=>{
  expect(ok.forces).toEqual({padNormalN:[72,80],gripN:[36,50],seatN:[62.5,66.40625],
    thrustN:[128,180],yawNmm:[16000,22500],verticalN:[92,100]});
});
test("start, half, end of swing: tool A visits +Y, B visits -Y",()=>{
  const g=ok.cells[4]!.witness.request.graph;
  for (const [t,x,y] of [[4,.5,0],[6,0,.5],[8,-.5,0]] as const) {
    const s=evaluateGraph(g,[[t,t]],[]);
    for (const k of [-1,1]) for (const axis of [0,1,2] as const) {
      const [lo,hi]=s.expr({op:"point",point:[k*.5,0,0],frame:1,axis}).v;
      const target=[k*x,k*y,-.125][axis]!;
      expect(lo).toBeLessThanOrEqual(target); expect(hi).toBeGreaterThanOrEqual(target);
      expect(hi-lo).toBeLessThan(1e-12);
    }
  }
});
test("mid-swing contact has a strict witness; both end poses clear",()=>{
  expect(readTwinExchange(copy(strike))).toBe(true);
  expect(strike.answer).toEqual({verdict:"short",verified:[0,4],stoppedCell:[4,8],reason:"tool A / spindle guard"});
  const w=strike.cells[4]!.witness;
  expect(leaf(w.proof[0]!).contact?.pin).toEqual([6]);
  for(const t of [4,8]) {
    const graph={...w.request.graph,drivers:[{id:"tick",range:[t,t] as const}]};
    expect(solveGraph({...w.request,graph}).summary.verdict).toBe("clear");
  }
});
test("a grazing guard cannot earn either strict contact or clearance",()=>{
  const w=proveTwinExchange({...fixture,guardBottom64:-8});
  expect(w.answer.verdict).toBe("not proven");
  expect(w.answer.verified).toEqual([0,4]);
  expect(readTwinExchange(copy(w))).toBe(true);
});
test("missing body yields empty prefix, never an empty obstacle list",()=>{
  const w=proveTwinExchange({...fixture,guardBottom64:null});
  expect(w.answer.verdict).toBe("not proven"); expect(w.answer.verified).toBeNull();
  expect(w.cells.length).toBe(0); expect(readTwinExchange(copy(w))).toBe(true);
  w.answer.verified=[0,1]; expect(readTwinExchange(w)).toBe(false);
});
test("weak pads cannot borrow seat traction, straddling band stops",()=>{
  const weak=proveTwinExchange({...fixture,travelMm:2}), maybe=proveTwinExchange({...fixture,travelMm:3});
  expect(weak.answer.reason).toBe("grip traction N"); expect(weak.answer.verdict).toBe("short");
  expect(maybe.answer.verdict).toBe("not proven");
  expect(readTwinExchange(copy(weak)) && readTwinExchange(copy(maybe))).toBe(true);
});
test("shaft and slide restraints independently fail",()=>{
  const shaft=proveTwinExchange({...fixture,yawDisturbanceNmm:[23000,23001]});
  const slide=proveTwinExchange({...fixture,brakeMm:4,yawDisturbanceNmm:[5000,6000]});
  expect(shaft.answer.reason).toBe("shaft dwell Nmm"); expect(slide.answer.reason).toBe("slide dwell N");
  expect(readTwinExchange(copy(shaft)) && readTwinExchange(copy(slide))).toBe(true);
});
test("weak vacuum at either station fails before exchange",()=>{
  const w=proveTwinExchange({...fixture,dockKPa:[4,6]});
  expect(w.answer.reason).toBe("dock traction N"); expect(w.answer.verified).toBeNull();
  expect(readTwinExchange(copy(w))).toBe(true);
});
test("invalid inputs and substituted whole questions cannot pass",()=>{
  for (const travelMm of [-1,Infinity,13,NaN]) expect(()=>proveTwinExchange({...fixture,travelMm})).toThrow();
  expect(readTwinExchange(strike,fixture)).toBe(false);
  expect(readTwinExchange({...ok,fixture:{...fixture,toolN:[30,36]}})).toBe(false);
  expect(readTwinExchange({...ok,fixture:{...fixture,unknownMount:1}})).toBe(false);
});

// /3 has no checksum. Re-solve each changed geometry or physical contract;
// even a VALID replacement graph must fail machine-level binding.
type Mutable<T> = T extends object ? {-readonly [K in keyof T]:Mutable<T[K]>}:T;
type Work = Mutable<GraphRequest["graph"]>;
const substitutions:[string,number,(g:Work)=>void][]=[
  ["ignore tool A / guard",4,g=>g.pairs.splice(8,1)],
  ["silently exclude adjacent parts",4,g=>g.excludeAdjacent=true],
  ["erase all collision questions",4,g=>g.pairs=[]],
  ["turn guard into envelope",4,g=>g.bodies[5]!.envelopeOnly=true],
  ["move spindle away",4,g=>g.bodies[3]!.shape={kind:"box",center:[2,0,0],half:[.01,.01,.01]}],
  ["rename incoming tool",4,g=>g.bodies[2]!.id="spare"],
  ["spin only 90 degrees",4,g=>g.joints[0]!.q=[90]],
  ["change withdrawal",4,g=>g.joints[1]!.q=[-.25]],
  ["lift one pad",4,g=>g.joints[2]!.q=[.005]],
  ["disable pad opening",0,g=>g.joints[3]!.q=[0]],
  ["reduce tool load",4,g=>g.lash![0]=[1,2]],
  ["boost jaw spring rate",4,g=>g.lash![1]=[28,40]],
  ["raise friction",4,g=>g.lash![2]=[280,330]],
  ["raise seat vacuum",1,g=>g.lash![3]=[36,40]],
  ["raise brake spring rate",7,g=>g.lash![4]=[42,50]],
  ["raise brake friction",7,g=>g.lash![5]=[300,350]],
  ["lower disturbance",7,g=>g.lash![6]=[1,2]],
  ["erase outbound dwell",0,g=>g.hooks!.require=[]],
  ["erase inbound restraint",8,g=>g.hooks!.require.pop()],
  ["remove grip overlap",1,g=>g.hooks!.require.splice(1,1)],
  ["relax return dock demand",7,g=>g.hooks!.require[0]!.limit=-100],
  ["omit last half swing",4,g=>g.drivers[0]!.range=[4,6]],
];
test.each(substitutions)("re-solved substitution: %s",(_,i,alter)=>{
  const r=copy(ok), cell=r.cells[i]!, req=cell.witness.request;
  alter(req.graph as Work);
  cell.witness=solveGraph(req);
  expect(readGraph(cell.witness).status).toBe("ok");
  expect(readTwinExchange(r)).toBe(false);
});
test("forged native contact pin, separation, phase order, exclusions and capacity refused",()=>{
  const bad:ExchangeReceipt[]=Array.from({length:5},()=>copy(ok));
  const wrong=copy(strike); leaf(wrong.cells[4]!.witness.proof[0]!).contact!.pin=[4];
  const first=leaf(bad[0]!.cells[4]!.witness.proof[0]!);
  first.planes=[[0,0,0],...first.planes.slice(1)];
  bad[1]!.cells.splice(4,1); bad[2]!.cells[3]!.interfaces.pop();
  bad[3]!.forces!.gripN=[65,70]; bad[4]!.forces!.verticalN=[30,34];
  for(const r of [wrong,...bad]) expect(readTwinExchange(r)).toBe(false);
});

test("two full overlapping holders, never a summed support value",()=>{
  const q=copy(ok);
  expect(q.cells[1]!.support.guaranteed).toEqual(["source","pads"]);
  expect(q.cells[7]!.support.guaranteed).toEqual(["pads","destination"]);
  expect(q.cells[7]!.support.supportN).toEqual([62.5,66.40625]);
  q.cells[7]!.support.supportN=[98.5,116.40625];
  expect(readTwinExchange(q)).toBe(false);
});

test("a one-step guard overlap missed by generic proposals gets a strict native recheck",()=>{
  const r=proveTwinExchange({...fixture,guardBottom64:-9});
  expect(r.answer.verdict).toBe("short"); expect(r.answer.reason).toBe("tool A / spindle guard");
  expect(readTwinExchange(copy(r))).toBe(true);
  const hit=leaf(r.cells[4]!.witness.proof[0]!).contact!;
  expect(hit.pin).toEqual([6]);
  hit.point=[.5,0,-1/64]; // exact guard boundary does not prove penetration
  expect(readTwinExchange(r)).toBe(false);
});
