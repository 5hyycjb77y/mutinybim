// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { ellipseFixture, entranceGraph, solveEntrance, verifyEntrance, type EntranceReceipt } from "../src/geometry/r25-m005";
import { solveGraph } from "../src/geometry/joint-graph";
import { evaluateGraph, readGraph, type GraphRequest } from "../src/geometry/joint-graph-witness";
import { solveRollerChart, type RollerReceipt } from "../src/geometry/r25-m005-track";
import { checkRollerChart } from "../src/geometry/r25-m005-track-witness";

const sha=(o: unknown)=>"sha256:"+sha256HexOf(canonicalJson(o));
const wire=<T>(v:T):T=>JSON.parse(JSON.stringify(v));
function sealChart(receipt: RollerReceipt) {
  const {digest:_a,storedDigest:_b,joins,spans,axleRadiusMm,capReserveMm,...answer}=receipt;
  const body={...answer,digest:sha(answer),joins,spans,axleRadiusMm,capReserveMm};
  return {...body,storedDigest:sha(body)};
}
function seal(r:EntranceReceipt){
  const {digest:_a,storedDigest:_b,track,graph,...answer}=r;
  const body={...answer,digest:sha(answer),track:sealChart(track),graph};
  return {...body,storedDigest:sha(body)};
}
const p=ellipseFixture(), met=solveEntrance(p);
test("M005 exact continuous trammel, post separation and spring balance survive a wire replay",()=>{
  expect(met.status).toBe("met");expect(met.verifiedRange).toEqual([0,90]);
  expect(met.graph?.summary.verdict).toBe("clear");
  expect(met.track.verifiedRange).toEqual([-1,2]);expect(verifyEntrance(wire(met),p)).toBe(true);
  expect(seal(met)).toEqual(met);
});
test("analytic trammel oracle at 0°, 60°, 90° and both tangent joins",()=>{
  const g=entranceGraph(p).graph;
  for(const [theta,cs,sn] of [[0,1,0],[60,.5,Math.sqrt(3)/2],[90,0,1]] as const){
    const s=evaluateGraph(g,[[theta,theta]],[[.625-cs,.625-cs]]);
    for(const axis of [0,1] as const){
      const [lo,hi]=s.expr({op:"point",frame:2,point:[0,0,0],axis}).v;
      const ref=axis===0?.625*(1-cs):.375*sn;
      expect(lo).toBeLessThanOrEqual(ref);expect(hi).toBeGreaterThanOrEqual(ref);
    }
  }
});
test("closed interval spanning each join encloses the full finite disk, including tangential error",()=>{
  for(const chart of [p.track,{...p.track,rxMm:200,ryMm:200,entryMm:500,exitMm:600,insideMm:12,outsideMm:12,throatMm:16,registrationMm:0}]){
    const proof=solveRollerChart(chart);
    const {entryMm,exitMm,rxMm,ryMm,rollerRadiusMm,registrationMm}=chart;
    const r=rollerRadiusMm+registrationMm;
    expect(checkRollerChart(wire(proof),chart)).toBe(true);
    expect(proof.spans.map(v=>v.q)).toEqual([[-1,.5],[.5,2]]);
    for(let k=-100;k<=200;k++){
      const q=k/100;
      const x=q<0?0:q>1?rxMm+exitMm*(q-1):rxMm*(2*q*q)/(1+q*q);
      const y=q<0?entryMm*q:q>1?ryMm:ryMm*2*q/(1+q*q);
      const b=proof.spans[q<=.5?0:1]!;
      expect(b.xMm[0]<=x-r&&b.xMm[1]>=x+r&&b.yMm[0]<=y-r&&b.yMm[1]>=y+r).toBe(true);
    }
  }
});
test("both endpoint reserves positive, but upper drag defeats return around 60°",()=>{
  const r=solveEntrance({...p,mu:[.05,.178]});
  expect(3+4*Math.PI/2-8.9).toBeGreaterThan(0);
  expect(3+4*Math.PI/3-8.9*Math.sqrt(3)/2).toBeLessThan(0);
  expect(r.status).toBe("short");expect(r.failed).toBe("closing reserve");
  expect(r.verifiedRange?.[1]).toBeGreaterThan(0);expect(r.verifiedRange?.[1]).toBeLessThan(60);
  expect(verifyEntrance(wire(r))).toBe(true);
});
test("opening limit, separate nominal panel/post collision and unsupported bands",()=>{
  const effort=solveEntrance({...p,maxEffortNm:14}), post=solveEntrance({...p,postXMetres:.45});
  const unsupported=solveEntrance({...p,springRateNmPerRad:[5,4]});
  expect(effort.failed).toBe("opening effort");expect(post.failed).toBe("panel / post");
  expect(unsupported.status).toBe("not proven");expect(unsupported.graph).toBeNull();
  for(const r of [effort,post,unsupported])expect(verifyEntrance(wire(r))).toBe(true);
});
test("retention is not pressure: zero lip or flank margin withheld, negative margin witnessed, folded offsets withheld",()=>{
  const cases=[
    [{registrationMm:3},"not proven","boundary:inside"],[{registrationMm:4},"short","inside"],
    [{throatMm:19},"not proven","boundary:lip-overlap"],[{throatMm:20},"short","lip-overlap"],
    [{throatMm:6},"short","axle"],[{outsideMm:10},"short","outside"],
    [{insideMm:230},"not proven","offset-reach"],[{entryMm:0},"not proven","unsupported-section"]
  ] as const;
  for(const [edit,status,stop] of cases){
    const r=solveEntrance({...p,track:{...p.track,...edit}});
    expect([r.status,r.stop,r.verifiedRange,r.graph]).toEqual([status,stop,null,null]);
    expect(verifyEntrance(wire(r))).toBe(true);
  }
});
const changes: [string,(w:EntranceReceipt)=>void][]=[
  ["turn weld normal",w=>{w.track.joins[0]!.normal=[-1,0];}],
  ["missing tangent",w=>{w.track.joins.pop();}],
  ["broken endpoint",w=>{w.track.joins[1]!.point[1]=374;}],
  ["open seam",w=>{w.track.spans[0]!.q[1]=.49;}],
  ["underclaimed roller extent",w=>{w.track.spans[0]!.xMm=[0,250];}],
  ["zero cap",w=>{w.track.capReserveMm=0;}],
  ["widened axle",w=>{w.track.axleRadiusMm=9;}],
  ["overstated clearance",w=>{w.track.rows[1]!.marginMm=[9,9];}],
  ["substitute chart",w=>{w.track=solveRollerChart({...p.track,ryMm:250});}],
  ["invalid retained lip",w=>{w.input.track.throatMm=w.track.chart.throatMm=21;}],
  ["friction swap",w=>{w.input.mu=[.1,.24];}],
  ["spring swap",w=>{w.input.springRateNmPerRad=[0,0];}],
  ["post substitution",w=>{w.input.postXMetres=.3;}],
  ["underclaim reach",w=>{w.verifiedRange=[0,30];}],
  ["substitute compatible G2",w=>{w.graph=solveGraph(entranceGraph({...p,postXMetres:.95}));}],
  ["forged graph summary",w=>{w.graph!.summary.prefix++;}],
  ["missing graph",w=>{w.graph=null;}],
  ["removed closing law",w=>{const q=entranceGraph(p); q.graph.hooks!.require=q.graph.hooks!.require.slice(1); w.graph=solveGraph(q);}]
];
test.each(changes)("re-sealed physical tamper refused: %s",(_,modify)=>{
  const r=wire(met);modify(r);expect(verifyEntrance(seal(r))).toBe(false);
});
test("native clear alone cannot establish that a displaced follower sits in this track",()=>{
  const q:GraphRequest=entranceGraph(p);
  q.graph.joints[2]!.at=[.5,0,0];
  const altered=solveGraph(q);
  expect(readGraph(altered).status).toBe("ok");expect(altered.summary.verdict).toBe("clear");
  expect(verifyEntrance(seal({...met,graph:altered}))).toBe(false);
});
