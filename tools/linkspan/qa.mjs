// SPDX-License-Identifier: Apache-2.0
// Run from the repo root: node --import tsx tools/linkspan/qa.mjs
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {check,read,locate} from "./engine.mjs";
import {PRESETS,beds,tides,bays,swing,tideRows,bedRows,station} from "./linkspan-witness.mjs";
import {solveGraph} from "../../packages/bim-lint/src/geometry/joint-graph.ts";
import {readGraph,inspectGraph} from "../../packages/bim-lint/src/geometry/joint-graph-witness.ts";
import {paveNdSha as hash} from "../../packages/bim-lint/src/geometry/pave-nd-witness.ts";
import {MECHANISMS,statusOf} from "../mechanisms/catalog.ts";

const begin=performance.now(),ms=t=>Math.round((performance.now()-t)*10)/10;
const reference="99672179e7ae3288f2f5247f7e17f70c55f5b9db";
const ids="M132 M134 M135 M136 M137 M138 M146".split(" ");
const census=ids.map(id=>{
  const basis=statusOf(MECHANISMS.find(r=>r.id===id));assert.equal(basis.status,"fully");
  return [id,basis.status,basis.needs.map(n=>n.need).join("+")];
});
assert.doesNotMatch(await readFile(new URL("./linkspan-witness.mjs",import.meta.url),"utf8"),/^\s*import\b/m);
const receipts={},samples={};
for(const [mode,wanted] of [["catch","blocked"],["met","clear"],["graze","not_proven"]]){
  const start=performance.now(),r=receipts[mode]=check(PRESETS[mode]),elapsed=ms(start);
  const a=r.result.answer.summary;
  assert.equal(r.result.status,"ok");assert.equal(r.selected.summary.verdict,wanted);
  assert.equal(a.wholeSwing.verdict,wanted);
  assert.equal(r.result.answer.walkDown,"met");assert.equal(r.result.answer.bellows,"clear");
  assert.equal(a.raised.verdict,"clear");assert.equal(a.seated.verdict,"clear");
  for(const tide of [-2000,3000])assert.equal(a["swing:"+tide].verdict,"clear");
  for(const key of ["allTides","allBeds","deployment",...tides.map(t=>"tide:"+t),...beds.map(b=>"bed:"+b)]){
    assert.equal(a[key].verdict,"clear");assert(r.rows(key).every(row=>row.status==="met"));
  }
  const replay=performance.now();
  assert.equal(read(JSON.parse(r.json),PRESETS[mode]).status,"ok");
  samples[mode]={fixture:PRESETS[mode],solveAndReadMs:elapsed,replayMs:ms(replay),
    bytes:Buffer.byteLength(r.json),digest:r.packet.declaredDigest,selected:r.selected.summary,point:r.contact,
    dutyBox:a.wholeSwing,graphs:Object.keys(a).length};
}
const C=receipts.catch, G=receipts.graze,M=receipts.met;
assert.deepEqual(C.contact.point,[21.32,1.95,.64]);assert.equal(C.contact.fall,49.5);
assert.equal(C.selected.summary.verified,null);
assert.deepEqual(M.selected.summary.verified,[[0,72]]);
assert.equal(G.selected.summary.stop,"clearance unresolved");
assert(G.selected.summary.verified[0][1]>0&&G.selected.summary.verified[0][1]<72);
assert.equal(C.packet.declaredDigest,check(PRESETS.catch).packet.declaredDigest);
assert.equal(read(C.packet).status,"rejected");
assert.equal(read(C.packet,{...PRESETS.catch,bedMm:1201}).status,"rejected");
for(const bad of [{tideMm:3001},{bedMm:1000.01},{knuckleMm:NaN},{extra:true},{bedMm:0}]){
  assert.throws(()=>check({...PRESETS.catch,...bad}),/Unsupported/);
}
const custom={tideMm:-1150,bedMm:1320,knuckleMm:490};
const other=check(custom);
assert(other.rows("bed:1320").every(x=>x.status==="met"));assert.equal(other.selected.summary.verdict,"clear");
assert.equal(Object.keys(other.result.answer.summary).length,28);

const tamper=[];
function corrupt(name,edit,ref=C,rebind=true){
  const w=JSON.parse(ref.json),fixture=ref.packet.fixture;
  edit(w,w.proof.graphs,w.proof.graphs["swing:600"]);
  // Repair both outer seals before replay: rejection must not depend on
  // mismatched checksums. Two trailing controls test the seals themselves.
  if(rebind){
    w.declaredDigest=hash({...station,fixture:w.fixture,answer:w.answer});
    w.storedDigest=hash(w.proof);
  }
  const result=read(w,fixture);
  assert.equal(result.status,"rejected",name);tamper.push({name,rebound:rebind,reason:result.reason});
}
corrupt("ambient tide changed",w=>w.fixture.tideMm=550);
corrupt("change model kind",w=>w.kind="other");
corrupt("extra field",w=>w.override=true);
corrupt("delete low-water sweep",(_,g)=>delete g["swing:-2000"]);
corrupt("swap tide stations",(_,g)=>g["tide:0"]=g["tide:600"]);
corrupt("drop obstacle",(_,g,s)=>s.request.graph.pairs.shift());
corrupt("move the boss",(_,g,s)=>s.request.graph.bodies[0].shape.center[0]=21.50);
corrupt("shrink lip width",(_,g,s)=>s.request.graph.bodies[2].shape.half[1]=1.7);
corrupt("narrow requested motion",(_,g,s)=>s.request.graph.drivers[0].range[1]=10);
corrupt("omit contact",(_,g,s)=>delete s.proof[0].contact);
corrupt("wrong contact pair",(_,g,s)=>s.proof[0].contact.pair=9);
corrupt("contact outside boss",(_,g,s)=>s.proof[0].contact.point[0]=21.6);
corrupt("contact outside width",(_,g,s)=>s.proof[0].contact.point[1]=-1.95);
corrupt("bad angular pin",(_,g,s)=>s.proof[0].contact.pin[0]=72);
corrupt("change tide witness pin",(_,g)=>g.wholeSwing.proof[0].contact.pin[1]=-2);
corrupt("invent verified prefix",(_,g,s)=>s.summary.verified=[[0,72]]);
corrupt("turn blocked into clear",w=>w.answer.summary["swing:600"].verdict="clear");
corrupt("remove upper stop",(_,g)=>g.allTides.request.graph.rows.splice(3,1));
corrupt("relax floor grade",(_,g)=>g.allTides.request.graph.rows[1].limit=4);
corrupt("wrong positive root",(_,g)=>g.allTides.proof[0].inclusion.box[0]=[-3,-1]);
corrupt("wrong berth grade sign",(_,g)=>g.allBeds.request.graph.rows[0].relation=">=");
corrupt("delete mechanism",(_,g)=>g.deployment.request.graph.joints.pop());
corrupt("forged M132 verdict",w=>w.proof.torsion.answer.verdict="short");
corrupt("M134 pressure substitution",w=>w.proof.bellows.fixture.lowAtEndsPa[0]++);
corrupt("remove clear half",(_,g,s)=>delete s.proof[0].left,M);
corrupt("false plane",(_,g,s)=>s.proof[0].left.planes[0]=[0,0,0],M);
corrupt("huge cut",(_,g,s)=>s.proof[0].cut=1e4,M);
corrupt("promote boundary",(_,g,s)=>s.summary.verdict="clear",G);
corrupt("lie about stop reason",w=>w.answer.summary.wholeSwing.stop=null,G);
corrupt("unknown prefix promoted",w=>w.answer.summary["swing:600"].verified=[[0,72]],G);
corrupt("declaration checksum",w=>w.declaredDigest="sha256:00",C,false);
corrupt("proof checksum",w=>w.storedDigest="sha256:00",C,false);

// Independent closed form. Euclid, Elements I.47, applied to the nearest
// corner of the boss and the farthest corner of the rotating plate. The
// boss corner's ray minus atan(0.12/1.5) lies strictly in (0°,72°) over
// this fixture. If the radial gap is negative, a point just inside that
// corner is in the plate at some interior angle; positive excludes all hit.
const pi=Math.PI;
function compare(h,o,w){
  const X=Math.sqrt(20**2-(h-.60)**2),dx=21+o-.04-X;
  const margin=Math.hypot(dx,.60)-Math.hypot(1.5,.12);
  const theta=Math.atan2(.6,dx)-Math.atan2(.12,1.5);
  assert(theta>0&&theta<72*pi/180);
  const v=w.summary.verdict;
  if(v==="clear")assert(margin>1e-10,"false clear: "+[h,o,margin]);
  else if(v==="blocked"){
    assert(margin< -1e-10,"false blocked: "+[h,o,margin]);
    const c=locate(w),[x,y,z]=c.point,q=(72-c.fall)*pi/180;
    assert(Math.abs(x-21-o)<.04&&Math.abs(y-1.95)<.12&&Math.abs(z-.64)<.04);
    const u=(x-X)*Math.cos(q)+z*Math.sin(q),a=z*Math.cos(q)-(x-X)*Math.sin(q);
    assert(u>0&&u<1.5&&a>0&&a<.12);
  }else assert.equal(v,"not_proven");
  return margin;
}
let comparisonCount=0,maxMiss=0;
function contains(a,x){
  const [l,h]=a.achieved,miss=Math.max(0,l-x,x-h);
  assert(miss<1e-10,"out of band "+[a.id,l,h,x,miss]);maxMiss=Math.max(miss,maxMiss);comparisonCount++;
}
function prove(q){
  const w=solveGraph(q),r=readGraph(JSON.parse(JSON.stringify(w)),q);
  assert.equal(r.status,"ok");return w;
}
const sweep={clear:0,blocked:0,not_proven:0};
const unresolved=[];
const referenceCases={clear:0,blocked:0,tangent:0};
const longStart=performance.now();
const duty=C.rows("allTides"),freight=C.rows("allBeds");
for(let mm=-2000;mm<=3000;mm+=50){
  const h=mm/1000,t=h-.6,X=Math.sqrt(400-t*t),x=15.6-.65*t,plan=Math.hypot(x,6),z=.40*t;
  const length=Math.hypot(plan,z),yaw=Math.atan2(6,x)*180/pi,tilt=Math.atan2(z,plan)*180/pi;
  const tr=inspectGraph(prove(tideRows([h,h]))).rows;
  for(const [i,v] of [X-19.5,(12*z/plan)**2,length,length,x,yaw,yaw,tilt,tilt].entries()){
    contains(tr[i],v);contains(duty[i],v);
  }
  for(let knuckleMm=280;knuckleMm<=540;knuckleMm+=10){
    const w=prove(swing({knuckleMm},h));
    const m=compare(h,knuckleMm/1000,w);
    sweep[w.summary.verdict]++;
    const truth=Math.abs(m)<1e-10?"tangent":m<0?"blocked":"clear";
    referenceCases[truth]++;
    if(w.summary.verdict==="not_proven"){
      unresolved.push({tideMm:mm,knuckleMm,truth,radialMarginMm:m*1000,reason:w.summary.stop});
    }
    if(w.summary.verdict!=="not_proven")assert.equal(w.summary.verdict,truth);
    if(Math.abs(m)<1e-10)assert.equal(w.summary.verdict,"not_proven");
  }
}
for(let mm=1000;mm<=1400;mm+=10){
  const h=mm/1000,rise=h-1.2;
  const br=inspectGraph(prove(bedRows([h,h]))).rows;
  const target=bays.flatMap(({L,lip,edge,grade})=>{
    const x=Math.sqrt(L*L-rise*rise);return [(grade*rise/x)**2,x+lip-edge];
  });
  const hook=h-.93,wheel=.2+.30*rise;
  for(const [i,v] of [...target,hook,hook,wheel,wheel,0,0].entries()){
    contains(br[i],v);contains(freight[i],v);
  }
}
const pinMarginMm=Object.fromEntries([-2000,600,3000].map(mm=>[mm,1000*compare(mm/1000,.32,C.packet.proof.graphs["swing:"+mm])]));
console.log(JSON.stringify({toy:179,reference,node:process.version,census,samples,
  oracle:{reference:"Euclid I.47 + planar rigid rotation, see README",grid:"101 tide × 27 knuckle values, plus 41 bed heights",
    sweep,referenceCases,unresolved,comparisonCount,maxMiss,pinMarginMm,falseClear:0,falseBlocked:0,wallMs:ms(longStart)},
  tamperRejected:tamper.length,repairedOuterSeals:tamper.filter(t=>t.rebound).length,tamper,totalMs:ms(begin)},null,2));
