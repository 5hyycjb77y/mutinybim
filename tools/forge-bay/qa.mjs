// SPDX-License-Identifier: Apache-2.0
/** Run with node --import tsx. No changes outside the selected evidence directory.
 * Optional --node-only exercises the two native readers without starting Chromium.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const req = createRequire(import.meta.url);
const { presets, questions } = req("./model.ts");
const { prove, replay } = req("./receipt.ts");
const { sampleGraph } = req("../../packages/bim-lint/src/geometry/joint-graph.ts");
const { readGraph } = req("../../packages/bim-lint/src/geometry/joint-graph-witness.ts");
const { checkTierWitness, tierSha } = req("../../packages/bim-lint/src/geometry/tier-pave-witness.ts");
const [html="forge-bay.html", output="forge-evidence"] = process.argv.slice(2);
const hash = buf=>createHash("sha256").update(buf).digest("hex");
const save = (file,s)=>writeFile(resolve(output,file),s);
const asJSON = obj=>JSON.stringify(obj,null,2)+"\n";
const t0=performance.now();
const millis=(t)=>Number((performance.now()-t).toFixed(2));
const near=(a,b,e=1e-10)=>assert.ok(Math.abs(a-b)<e,a+" != "+b);
await mkdir(output,{recursive:true});
const source=await readFile(resolve(html));
const evidence={node:process.version,html:hash(source),presets:{},tamper:[],swing:[],controls:[],benchmark:{},browser:null};
const packets={};
for(const [name,f] of Object.entries(presets)){
  const start=performance.now(),w=prove(f),solveMs=millis(start);
  const wire=JSON.stringify(w),t=performance.now(),r=replay(JSON.parse(wire),f),checkMs=millis(t);
  assert.equal(r.status,"ok",r.reason);
  assert.equal(JSON.stringify(r.receipt),wire);
  const a=w.answer;
  assert.equal(a.status,({clear:"clear",catch:"blocked",lag:"blocked",graze:"not_proven"})[name]);
  assert.equal(a.clearUntil,({clear:16,catch:10.8125,lag:16,graze:10.91796875})[name]);
  assert.equal(Object.keys(w.graph).length,10); assert.equal(Object.keys(w.tier).length,2);
  for(const [id,s] of Object.entries(a.checks))
    assert.equal(s,id==="M266"&&name==="lag"?"blocked":id==="travel"&&name==="catch"?"blocked":
      id==="travel"&&name==="graze"?"not_proven":"clear",id);
  assert.equal(a.contact?.seconds,name==="catch"?11:undefined);
  if(name==="catch"){
    assert.equal(w.graph.toe.summary.verified,null);
    assert.equal(w.graph.travel.summary.verdict,"not_proven");
    assert.equal(a.contact.first,false);
    assert.deepEqual(w.graph.toe.route[0][0],[18,10.5,6.8]);
    assert.equal(w.graph.toe.summary.failure,"M096 ladle / M098 boom toe");
  }
  evidence.presets[name]={fixture:f,solveMs,checkMs,answer:a,
    graph:Object.fromEntries(Object.entries(w.graph).map(([k,g])=>[k,g.summary])),
    tiers:Object.fromEntries(Object.entries(w.tier).map(([k,g])=>[k,g.obstacles.summary])),
    bytes:Buffer.byteLength(wire),wireSHA256:hash(wire),digest:w.digest,storedDigest:w.storedDigest};
  await save("forge-"+name+".json",wire);
  packets[name]=w;
}
const checks=[
  ["travel","delete route leg",t=>t.route.pop()],
  ["travel","shift destination",t=>t.route[2][1][0]=22],
  ["travel","shrink pot",t=>t.request.graph.bodies[0].shape.radius=.6],
  ["travel","omit nose",t=>t.request.graph.bodies.pop()],
  ["travel","erase dilation",t=>t.request.graph.hooks.inflate[0].radius=0],
  ["travel","zero separating plane",t=>t.proof[0].planes[0]=[0,0,0]],
  ["travel","discard coverage cell",t=>t.proof.pop()],
  ["travel","move cut outside unit segment",t=>t.proof[1].cut=1.5],
  ["travel","invent full clear prefix",t=>t.summary.verified=[[0,3]]],
  ["travel","change result",t=>t.summary.verdict="clear"],
  ["travel","remove inclusion",t=>delete t.proof[0].inclusion],
  ["toe","invent contact point",t=>t.proof[0].contact.point=[0,0,0]],
  ["toe","wrong pair",t=>t.proof[0].contact.pair=2],
  ["toe","remove contact",t=>delete t.proof[0].contact],
  ["toe","pretend empty prefix complete",t=>t.summary.prefix=1],
  ["toe","change bearing",t=>t.request.graph.joints[4].q[0]=0],
  ["pick","move start",t=>t.request.motion.segments[0][0][2]=4],
  ["drop","swap for pick",(_,bundle)=>bundle.graph.drop=bundle.graph.pick],
  ["head","lower datum",t=>t.request.graph.rows[0].limit=.1],
  ["brakeRun","relax lag tolerance",t=>t.request.graph.rows[0].limit=.005],
  ["screwRun","reverse lead",t=>t.request.graph.joints[0].lead=.12],
  ["die","misreport die gap",t=>t.request.graph.rows[2].limit=1.9],
  ["hydraulic","drive outside limits",t=>t.route[0][1][0]=.5],
  ["wallJib","lengthen inner arm",t=>t.request.graph.joints[1].at[0]=4],
  ["mono","alien underhung rail",t=>t.travel.joints[1].at[0]=.25],
  ["mono","forged separating axis",t=>t.obstacles.proof.axes[0]=42],
  ["mono","false underside status",t=>t.obstacles.summary.rows[0].status="short"],
  ["jib","mis-state gear",t=>t.travel.joints[0].terms[0].teethIn=40],
  ["jib","remove mast",t=>t.obstacles.obstacles.pop()],
  ["jib","forge digest",t=>t.digest=t.storedDigest]
];
const expected=questions(presets.catch);
for(const [key,what,mutate] of checks){
  const w=JSON.parse(JSON.stringify(packets.catch)),graph=Object.hasOwn(w.graph,key);
  const list=graph?w.graph:w.tier;
  mutate(list[key],w);
  const native=graph?readGraph(list[key],expected.graph[key]):checkTierWitness(list[key],expected.tier[key]);
  assert.equal(native.status,"rejected",what+" (native)");
  // A new outer storage digest cannot make a false inner proof true.
  const {storedDigest,...rest}=w;w.storedDigest=tierSha(rest);assert.notEqual(w.storedDigest,storedDigest);
  const r=replay(w,presets.catch);
  assert.equal(r.status,"rejected",what+" (bundle)");
  evidence.tamper.push({key,what,native:native.reason,bundle:r.reason});
}
for(const [what,mutate] of [
  ["fake first impact",w=>w.answer.contact.first=true],
  ["wrong impact time",w=>w.answer.contact.seconds=1],
  ["wrong answer",w=>w.answer.status="clear"],
  ["substitute fixture",w=>w.fixture.swing=0],
  ["missing machine",w=>delete w.graph.die],
  ["unexpected machine",w=>w.tier.extra=w.tier.jib],
  ["wrong question digest",w=>w.inputsDigest=w.digest],
  ["changed schema",w=>w.schema="moves.forge-bay/0"]
]){
  const w=structuredClone(packets.catch);mutate(w);
  // Even a fresh pair of unkeyed digests cannot re-author the question or summary.
  const {schema,fixture,inputsDigest,answer}=w;
  w.digest=tierSha({schema,fixture,inputsDigest,answer});
  delete w.storedDigest;w.storedDigest=tierSha(w);
  const r=replay(w,presets.catch);assert.equal(r.status,"rejected",what);
  evidence.tamper.push({key:"bundle",what,bundle:r.reason});
}
assert.equal(replay(packets.clear,presets.catch).status,"rejected");
assert.equal(replay(packets.catch,{...presets.catch,swing:NaN}).status,"rejected");
assert.throws(()=>prove({...presets.catch,swing:8.01}));
assert.throws(()=>prove({...presets.catch,lag:-1}));

// Orthogonal projection + chord identity, derived in README. The native
// calculation may correctly abstain even where this narrow 2D control decides.
const dist=Math.hypot(.43,.86),rad=Math.PI/180;
const crit=Math.asin((dist-.8)/2)/rad, outer=2*Math.asin((dist-.8)/4)/rad;
near(18,3+20*(11-2)/12);near(10.5,3+10*(11-2)/12);
near((18.43-18)*2+(9.64-10.5),0);
assert.ok(outer<4.63&&4.63<crit);
for(const swing of [0,1,2,3,4,4.62,4.63,4.64,4.75,4.9,5,5.01,5.5,6,7,8]){
  const f={...presets.clear,swing};
  const w=prove(f),a=w.answer;
  assert.equal(replay(JSON.parse(JSON.stringify(w)),f).status,"ok");
  const mm=(dist-.8-2*Math.sin(rad*swing))*1000;
  const ballMm=(dist-.8-4*Math.sin(rad*swing/2))*1000;
  if(a.checks.travel==="clear")assert.ok(mm>0 && ballMm>0);
  if(a.checks.travel==="blocked"){
    assert.ok(mm<0);assert.equal(a.contact.seconds,11);
    const pin=w.graph.toe,origin=sampleGraph(pin,0).origins[5],local=pin.proof[0].contact.point;
    // The projected marker must actually point at the checked interior witness.
    [18.436,9.634,3.9].forEach((x,i)=>near(origin[i]+local[i],x));
    if(swing===5)await save("forge-five-degrees.json",JSON.stringify(w));
  }
  if(swing<=4)assert.equal(a.checks.travel,"clear");
  if(swing>=5)assert.equal(a.checks.travel,"blocked");
  if(swing===4.63)assert.equal(a.checks.travel,"not_proven");
  assert.equal(a.checks.pick,"clear");assert.equal(a.checks.drop,"clear");
  evidence.swing.push({swing,nominalMarginMm:mm,outerBallMarginMm:ballMm,status:a.checks.travel,clearUntil:a.clearUntil});
}
let maxAxialError=0,maxTiltError=0;
for(let i=0;i<=100;i++){
  const u=i/100, extent=1-Math.abs(1-2*u);
  const p=sampleGraph(packets.clear.graph.screwRun,u),b=sampleGraph(packets.clear.graph.brakeRun,u);
  assert.ok(p.known&&b.known);
  // lead * revolutions = nominal axial travel, in m.
  const turns=1680*extent/360;
  for(const frame of p.origins)maxAxialError=Math.max(maxAxialError,Math.abs(frame[2]-(1.76-.12*turns)));
  maxTiltError=Math.max(maxTiltError,Math.abs((b.origins[1][2]-b.origins[0][2])-.0002*extent));
}
assert.ok(maxAxialError<1e-12&&maxTiltError<1e-12);
evidence.benchmark={samples:101,nearestCornerM:dist,exactAngleDeg:crit,inflationAngleDeg:outer,maxAxialErrorM:maxAxialError,maxTiltErrorM:maxTiltError};
for(const [id,kind,value,verdict] of [
  ["M266","lag",.5,"clear"],["M266","lag",.6,"blocked"],
  ["head","drop",6300,"blocked"],["head","drop",6600,"not_proven"],["head","drop",6625,"clear"]
]){
  const f={...presets.clear,[kind]:value},w=prove(f);
  assert.equal(w.answer.checks[id],verdict);assert.equal(replay(w,f).status,"ok");
  evidence.controls.push({id,kind,value,verdict});
}
evidence.nodeMs=millis(t0);
console.log(evidence.tamper.length+" rejected tamper attempts; "+checks.length+" independent native rejections. "+evidence.swing.length+" analytic swing controls.",evidence.benchmark);
if(!process.argv.includes("--node-only")){
  const { inspectBrowser }=await import("./browser.mjs");
  evidence.browser=await inspectBrowser(pathToFileURL(resolve(html)).href,output,{packets,hash,presets,replay});
}
evidence.totalMs=millis(t0);
await save("forge-qa.json",asJSON(evidence));
console.log("Forge Bay checks passed in "+evidence.totalMs+" ms.");
