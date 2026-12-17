// SPDX-License-Identifier: Apache-2.0
// From a pinned repository root: node --import tsx tools/car-tower/qa.mjs [receipt.json ...]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { MECHANISMS, statusOf } from "../mechanisms/catalog.ts";
import { solveGraph, sampleGraph } from "../../packages/bim-lint/src/geometry/joint-graph.ts";
import { readGraph } from "../../packages/bim-lint/src/geometry/joint-graph-witness.ts";
import { paveNd } from "../../packages/bim-lint/src/geometry/pave-nd.ts";
import { checkScissor } from "../../packages/bim-lint/src/geometry/scissor.ts";
import { checkPaveNdWitness, paveNdSha } from "../../packages/bim-lint/src/geometry/pave-nd-witness.ts";
import { checkScissorWitness, scissorSha } from "../../packages/bim-lint/src/geometry/scissor-witness.ts";
import { presets, replay, run, questions, pathPose, trim } from "./model.mjs";

const start=performance.now();
const clone=x=>JSON.parse(JSON.stringify(x));
const ms=t=>Number((performance.now()-t).toFixed(1));
const tests=[],attacks=[],negative=[],independent=[],reads=[],census=[];
const seal=s=>createHash("sha256").update(s).digest("hex");
const close=(a,b,epsilon=1e-9)=>assert.ok(Math.abs(a-b)<epsilon,a+" ≠ "+b);
const allLeaves=node=>node.split===undefined?[node]:allLeaves(node.left).concat(allLeaves(node.right));

for(const id of ["M125","M126","M127","M128","M129","M130"]) {
  const r=statusOf(MECHANISMS.find(m=>m.id===id));
  assert.equal(r.status,"fully");
  census.push({id,name:r.mechanism.name,status:r.status,basis:r.needs.map(n=>n.need),envelopeOnly:r.mechanism.envelopeOverride});
}
for(const stem of ["joint-graph","pave-nd","scissor"]) {
  const src=await readFile(new URL("../../packages/bim-lint/src/geometry/"+stem+"-witness.ts",import.meta.url),"utf8");
  assert.doesNotMatch(src,/^\s*import\s|\bimport\(|\brequire\(/m);
}
const samples={};
const control = [
  ...Object.entries(presets),["lowest pickup",{height:2050,lift:40}],
  ["one notch to graze",{height:2050,lift:50}],["one notch to block",{height:2050,lift:60}],
  ["highest pickup",{height:2050,lift:260}],["tall clear",{height:1830,lift:260}],
  ["standard worst pickup",{height:1450,lift:260}],["tall graze",{height:1840,lift:260}],
];
for(const [name,f] of control){
  const a=performance.now(),w=run(f),solveMs=ms(a);
  const bytes=JSON.stringify(w);
  const b=performance.now(),r=replay(JSON.parse(bytes),f),readerMs=ms(b);
  assert.ok(r.ok,r.error);
  const gap=2100-f.height-f.lift, expected=gap>0?"clear":gap<0?"blocked":"not_proven";
  assert.equal(r.verdict,expected,name);
  assert.equal(r.rows.M127,expected);
  for(const i of ["start","finish","M130","M129","M128","flush","M125","M126"]) assert.equal(r.rows[i],"clear",name+" "+i);
  assert.deepEqual([w.M127.request.graph.pairs.length,w.start.request.graph.pairs.length,w.finish.request.graph.pairs.length],[132,468,468]);
  assert.equal(w.M127.request.graph.bodies.length,36);
  assert.equal(r.tower.clear,r.tower.total);
  assert.ok(r.grid.verified?.length>0);
  if(gap>0) assert.deepEqual(r.grid.verified,[[0,1]]);
  else {
    assert.ok(r.grid.verified[0][1]<.5);
    if(gap===0) {
      assert.equal(r.contact,null);
      assert.equal(r.stop,"clearance unresolved");
      assert.equal(r.grid.failure,null);
    } else {
      assert.equal(r.grid.failure,"B2 / Car C4");
      assert.ok(r.contact.start<=.5 && r.contact.end>=.5);
      const [x,y,z]=r.contact.point;
      for (const t of [r.contact.start,.5,r.contact.end]) {
        const top=5.10+f.height/1000+4*t*(1-t)*f.lift/1000;
        assert.ok(Math.abs(x-3.9+2.6*t)<.95 && Math.abs(y)<2.4 && z<top && z>top-f.height/1000);
        assert.ok(x>0 && x<5.2 && Math.abs(y)<.14 && z>7.2 && z<7.216);
      }
    }
  }
  // Source: Bernstein quadratic [P0,P1,P2]; independently compare de Casteljau
  // in native sampleGraph against the expanded affine and quadratic forms.
  let maxError=0;
  for(let k=0;k<=100;k++){
    const t=k/100, s=sampleGraph(w.M127,t), v=pathPose(f,t);
    const u=t-.5;
    const target=[-2.6*t,(1-4*u*u)*f.lift/1000];
    for(const [ix,n] of [v.dx,v.dz].entries()){
      maxError=Math.max(maxError,Math.abs(n-target[ix]),Math.abs(s.drivers[ix]-target[ix]));
      close(n,s.drivers[ix],1e-12);
    }
    if(k===50 && gap<=0) assert.equal(s.known,false);
  }
  assert.ok(maxError<1e-12);
  tests.push({name,...f,expected,actual:r.verdict,clearPrefix:r.grid.verified[0],contact:r.contact,
    stop:r.stop,leaves:r.grid.leaves,maxRouteErrorM:maxError,solveMs,readerMs,bytes:Buffer.byteLength(bytes),
    sha256:seal(bytes),declaredDigest:w.digest});
  if(Object.hasOwn(presets,name)) samples[name]=w;
}
const w=samples.rack;
const f=presets.rack;
const q=questions(f);

// Closed-form controls. These analytical cross-checks do not issue verdicts.
// Euclid I.47: for a centred rectangle the farthest wall support is its
// half-diagonal, with equality when that diagonal points along the wall normal.
const r=Math.hypot(2400,950);
assert.ok(r<2750 && r<3500);
const peak=Math.atan2(950,2400);
close(r,2400*Math.cos(peak)+950*Math.sin(peak));
independent.push({id:"M130",wallGapMm:3500-r,platterGapMm:2750-r,source:"Euclid, Elements I.47 / support of a centred rectangle"});
// Stage-equality lemma and ram geometry in scissor.ts, pin 99672179.
for(const [deg,h0] of [[q.M129.raised,4250],[q.M129.stop,1250]]) {
  const a=deg*Math.PI/180,h=250+5000*Math.sin(a);
  const d=Math.hypot(1100*Math.cos(a)-1800,1100*Math.sin(a)+40);
  close(h,h0);
  assert.ok(d>600 && d<1600);
  const c=h0===4250?w.M129.cells[0]:w.M129.cells.at(-1);
  assert.ok(h>=c.height[0]-.000001 && h<=c.height[1]+.000001);
  assert.ok(d>=c.drive[0]-.000001 && d<=c.drive[1]+.000001);
  independent.push({id:"M129",deg,deckMm:h,ramMm:d,source:"scissor.ts / stage equality, H=b+nL sin θ+d and |P−Q|"});
}
// Four independent axes. Rotated rectangle support out to the back rack
// equals 2.4 sin |θ| +(0.95+s)cos θ. Its derivative is positive up to 20°.
const a=Math.PI/9;
assert.ok(2.4*Math.cos(a)-2.45*Math.sin(a)>0);
const rackGap=3300-2400*Math.sin(a)-2450*Math.cos(a);
const beamGap=8600-(6000+300+f.height);
assert.ok(rackGap>0 && beamGap>0);
independent.push({id:"M128",rackGapMm:rackGap,beamGapMm:beamGap,source:"pave-nd-templates.ts M128 / projected rectangle support at 20°, max shuttle, max elevation"});
assert.deepEqual(w.M125.request.graph.drivers[0].range,[0,1.9]);
assert.equal(q.M126.graph.rows.length,12);
close((Math.max(...trim)-Math.min(...trim))*1000,3);
independent.push({id:"M125 / M126",strokeMm:1900,maximumCornerDifferenceMm:3,limitMm:4,source:"Declared linear stroke and six pairwise differences attain their extrema at an endpoint"});
independent.push({id:"M127",source:"Quadratic Bernstein basis with controls [0,2L,0] → L(1−4(t−½)²); joint-graph.ts sampleGraph / de Casteljau",
  checks:tests.length*101,peakHeadroomMm:tests.slice(0,3).map(r=>2100-r.height-r.lift)});

// Attack the independent readers directly, bypassing the envelope seal.
// For /2 paving and /1 scissor even the native digests are recomputed first.
function graph(id,label,mutate,source=w) {
  const bad=clone(source[id]);
  mutate(bad);
  const answer=readGraph(bad,questions(source.fixture)[id]);
  assert.equal(answer.status,"rejected",label);
  attacks.push({id,label,reason:answer.reason});
}
graph("M127","substitute Clear",x=>x.summary.verdict="clear");
graph("M127","erase B2",x=>x.summary.failure=null);
graph("M127","extend verified prefix",x=>x.summary.verified=[[0,1]]);
graph("M127","delete a path leaf",x=>delete x.proof[0].left);
graph("M127","erase a separating plane",x=>allLeaves(x.proof[0])[0].planes.pop());
graph("M127","move witness outside the box",x=>allLeaves(x.proof[0]).find(y=>y.contact).contact.point[2]=10);
graph("M127","charge contact to the wrong body",x=>allLeaves(x.proof[0]).find(y=>y.contact).contact.pair=0);
graph("M127","suppress the rise",x=>x.route[0][1][1]=0);
graph("M127","promote grazing",x=>x.summary.verdict="clear",samples.graze);
graph("M127","invent a contact at tangent",x=>x.summary.failure="B2 / Car C4",samples.graze);
graph("M127","zero out a separating axis",x=>x.proof[0].planes[0]=[0,0,0],samples.standard);
graph("start","pin a different endpoint",x=>x.request.graph.drivers[0].range=[-2.6,-2.6]);
graph("finish","drop the C4 pallet",x=>x.request.graph.bodies.pop());
graph("M130","reduce the turn",x=>x.request.graph.drivers[0].range=[0,90]);
graph("M125","weaken the upper stop",x=>x.request.graph.rows[1].limit=3);
graph("M126","remove a corner comparison",x=>x.request.graph.rows.pop());
graph("flush","change top datum",x=>x.request.graph.rows[1].limit+=1);

function tower(label,mutate) {
  const x=clone(w.M128);
  mutate(x);
  const {tree,rowNode,count,...answer}=x.obstacles;
  x.obstacleDigest=paveNdSha(answer);
  x.travelDigest=paveNdSha(x.travel);
  const {schema,kind,assumes,travelDigest,obstacleDigest}=x;
  x.digest=paveNdSha({schema,kind,assumes,travelDigest,obstacleDigest});
  const {digest,storedDigest,...raw}=x;
  x.storedDigest=paveNdSha(raw);
  const a=checkPaveNdWitness(x,{receiving:q.M128,request:q.M128.joints.map(j=>j.range)});
  assert.equal(a.status,"rejected",label);
  assert.ok(!String(a.reason).includes("digest"),label);
  attacks.push({id:"M128",label,reason:a.reason});
}
tower("erase a coverage root",x=>x.obstacles.tree.pop());
tower("erase a separator",x=>x.obstacles.tree[0].axes.pop());
tower("distort root count",x=>x.obstacles.count.clear++);
tower("change the aisle",x=>x.travel.joints[0].range[1]=5);
tower("move the beam",x=>x.obstacles.obstacles[0].w=[10,11]);
tower("narrow request",x=>x.obstacles.request[1][1]=4);
function pit(label,mutate){
  const x=clone(w.M129);
  mutate(x);
  const {digest,...body}=x;
  x.digest=scissorSha(body);
  const a=checkScissorWitness(x);
  assert.equal(a.ok,false,label);
  assert.notEqual(a.fault,"digest");
  attacks.push({id:"M129",label,reason:a.fault});
}
pit("drop raised cell",x=>x.cells.shift());
pit("substitute a constant height",x=>x.cells[0].height=[0,0]);
pit("forge the ram length",x=>x.cells[0].drive=[610,620]);
pit("misstate the folded stop",x=>x.claims.verified.low.height=[500,500]);
pit("change verified status",x=>x.claims.rows[0].status="short");
pit("forge a blocked verdict",x=>x.claims.verdict="blocked");
assert.ok(attacks.length>=15);

// Negative controls change the engineering question, rather than editing answers.
for(const [id,label,mutate] of [
  ["M125","overshoot 1.9 m",g=>g.drivers[0].range[1]=2.1],
  ["M126","tighten level tolerance to 2 mm",g=>g.rows.forEach(r=>r.limit=Math.sign(r.limit)*.002)],
  ["M130","wall moved into corner path",g=>g.bodies[1].shape.center[0]=2.55],
  ["flush","raise both landing targets by 50 mm",g=>g.rows.forEach(r=>r.limit+=.05)],
]) {
  const alt=clone(q[id]);
  mutate(alt.graph);
  const r=readGraph(solveGraph(alt),alt);
  assert.equal(r.status,"ok",label);
  assert.notEqual(r.summary.verdict,"clear",label);
  negative.push({id,label,result:r.summary.verdict,reason:r.summary.stop});
}
{
  const low=clone(q.M128);
  low.obstacles[0].w=[8.2,8.4];
  const request=low.joints.map(j=>j.range);
  const result=paveNd(low,request).witness;
  const a=checkPaveNdWitness(result,{receiving:low,request});
  assert.equal(a.status,"ok");
  assert.equal(a.verdict,"blocked");
  assert.equal(a.row,"short");
  negative.push({id:"M128",label:"lower beam by 400 mm",result:a.verdict,reason:result.obstacles.stop});
}
{
  const short=clone(q.M129);
  short.drive.stroke=790;
  const a=checkScissorWitness(checkScissor(short).witness);
  assert.equal(a.ok,true);
  assert.equal(a.stop,"start-out-of-range");
  assert.equal(a.verdict,"not_proven");
  assert.deepEqual(a.accepted,{deg:0,mm:0});
  negative.push({id:"M129",label:"reduce ram stroke by 210 mm",result:a.verdict,reason:a.stop});
}
assert.equal(replay(w,presets.standard).ok,false,"stale fixture");
assert.equal(replay({...w,M128:samples.standard.M128},f).ok,false,"tower swapped");
assert.equal(replay({...w,M129:samples.standard.M129},f).ok,false,"lift swapped");
assert.equal(replay({...w,storedDigest:"changed"},f).ok,false,"bad storage seal");
assert.equal(replay({...w,digest:"changed"},f).ok,false,"bad declared digest");
assert.throws(()=>run({...f,height:2051}));
assert.throws(()=>run({...f,lift:39}));
for(const file of process.argv.slice(2)){
  const raw=await readFile(file,"utf8");
  const read=JSON.parse(raw),r=replay(read,read.fixture);
  assert.ok(r.ok,r.error);
  const reference=Object.values(samples).find(s=>s.fixture.height===read.fixture.height && s.fixture.lift===read.fixture.lift);
  if(reference) assert.equal(seal(raw),seal(JSON.stringify(reference)),"browser / native bytes");
  reads.push({file:file.split("/").pop(),sha256:seal(raw),verdict:r.verdict,byteMatch:!!reference});
}
console.log(JSON.stringify({status:"pass",pin:"99672179e7ae3288f2f5247f7e17f70c55f5b9db",runtime:process.version,
  durationMs:ms(start),census,tests,independent,nativeTamperRejected:attacks.length,attacks,
  controls:negative,staleSwapSealAndRangeControls:7,zeroImportReaders:3,browserReceipts:reads},null,2));
