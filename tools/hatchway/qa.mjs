// SPDX-License-Identifier: Apache-2.0
import fs from "node:fs";
import {resolve,join} from "node:path";
import assert from "node:assert/strict";
import {presets,questions} from "./model.ts";
import {prove,replay} from "./receipt.ts";
import {solveGraph} from "../../packages/bim-lint/src/geometry/joint-graph.ts";
import {readGraph} from "../../packages/bim-lint/src/geometry/joint-graph-witness.ts";
import {sweepTurn} from "../../packages/bim-lint/src/geometry/turn.ts";
import {boxConvex,p3} from "../../packages/bim-lint/src/geometry/convex.ts";
const out=resolve(process.argv[2]??".");
fs.mkdirSync(out,{recursive:true});
const checks=[],tamper=[],timing={}; const pass=s=>checks.push(s);
const packets=Object.fromEntries(Object.entries(presets).map(([name,f])=>{
 const t=performance.now(),w=prove(f),p=performance.now();
 const wire=JSON.stringify(w),r=replay(JSON.parse(wire),f),q=performance.now();
 assert.equal(r.status,"ok");assert.deepEqual(w.summary,r.summary);
 fs.writeFileSync(join(out,`186-${name}.json`),wire+"\n");timing[name]={producerMs:p-t,readerMs:q-p,bytes:Buffer.byteLength(wire)};
 return [name,w];
}));
for(const [k,v] of Object.entries({blocked:"blocked",clear:"clear",unknown:"not_proven"})){
 assert.equal(packets[k].summary.verdict,v);
 assert.deepEqual(packets[k].summary.ventPark,["clear","clear"]);
 assert.equal(packets[k].summary.scope.lift,"met");assert.equal(packets[k].summary.scope.sequence,"met");
}
assert.ok(packets.blocked.summary.witness.angleDeg>59&&packets.blocked.summary.witness.angleDeg<61);
assert.ok(packets.blocked.summary.prefixDeg<packets.blocked.summary.witness.angleDeg);
assert.equal(packets.clear.summary.prefixDeg,110);
assert.equal(packets.clear.summary.scope.area,"met");
assert.equal(packets.unknown.summary.scope.force,"short");
assert.equal(packets.unknown.summary.scope.area,"not_proven");
assert.match(packets.unknown.summary.stop,/clearance unresolved/);
pass("Clear / Blocked / Not proven, both endpoints, scoped torque, area and lift");
const badRail={...presets.clear,bollardMm:380};
const vr=replay(prove(badRail),badRail);
assert.equal(vr.status,"ok");assert.equal(vr.summary.scope.vault,"blocked");assert.match(vr.summary.scope.vaultPair,/inscribed/);
pass("wrong-side bollard uses an inscribed core for definite contact");
const badOrder=structuredClone(questions(presets.clear).sequence);badOrder.motion.segments=[[[0,0],[0,90]],[[0,90],[90,90]]];
const badOrderCheck=readGraph(solveGraph(badOrder),badOrder);
assert.equal(badOrderCheck.status,"ok");assert.equal(badOrderCheck.summary.stop,"limit");
pass("reversed sequence fails the declared timing gate");
const mutators=[
 ["summary verdict",x=>x.summary.verdict="clear"],["summary prefix",x=>x.summary.prefixDeg=110],["summary all-clear",x=>x.summary.ventPark[0]="blocked"],
 ["claim first contact",x=>x.summary.witness.firstContact=true],["witness angle",x=>x.summary.witness.angleDeg=61],["witness bodies",x=>x.summary.witness.between="other"],
 ["stale fixture",x=>x.fixture.trayMm=900],["unbound input digest",x=>x.inputsDigest="none"],["altered schema",x=>x.schema="wrong"],
 ["declared digest",x=>x.digest="nope"],["stored digest",x=>x.storedDigest="nope"],["missing subproof",x=>delete x.proofs.area],
 ["wrong route",x=>x.proofs.vent.route[0][1][0]=106],["changed axis",x=>x.proofs.vent.request.graph.joints[0].axis=0],
 ["moved obstacle",x=>x.proofs.vent.request.graph.bodies[2].shape.center[2]=.9],["swap proof",x=>x.proofs.vent=packets.clear.proofs.vent],
 ["bogus verified range",x=>x.proofs.vent.summary.verified=[[0,1]]],["contact pin out of cell",x=>x.proofs.ventPin.proof[0].contact.pin=[.1]],
 ["remove contact",x=>delete x.proofs.ventPin.proof[0].contact],["invent axis",x=>x.proofs.ventPin.proof[0].planes[0]=[0,0,1]],
 ["bogus proof contract",x=>x.proofs.ventPin.schema="mutiny.spatial/2"]
];
for(const [name,m] of mutators){const w=structuredClone(packets.blocked);m(w);assert.equal(replay(w,presets.blocked).status,"rejected",name);tamper.push(name);}
assert.equal(replay(packets.blocked,presets.clear).status,"rejected");tamper.push("receiver active fixture changed");
const spec={a:boxConvex({min:p3(0,-450,0),max:p3(900,450,40)}),b:boxConvex({min:p3(432.5,-600,582.5),max:p3(467.5,600,617.5)}),pivot:p3(0,0,0),axis:p3(0,-1,0)};
const rigid=(lo,hi)=>sweepTurn(spec.a,spec.b,spec.pivot,spec.axis,lo,hi);
const t=performance.now(), c0=rigid(0,0),c1=rigid(90,90), c=rigid(0,90), runMs=performance.now()-t;
assert.equal(c0.state,"clear");assert.equal(c1.state,"clear");assert.equal(c.state,"blocked");
assert.ok(c.loDeg>=packets.blocked.summary.lidPrefixDeg&&c.hiDeg<=packets.blocked.summary.lidWitness.angleDeg);
const analytic={centerRadialMm:Math.hypot(450,600),axisThroughCenterDeg:Math.atan2(600,450)*180/Math.PI,closedFaceGapMm:582.5-40,openFaceGapMm:432.5};
assert.ok(analytic.centerRadialMm<900);
assert.ok(c0.lowerMm<=analytic.closedFaceGapMm&&c0.upperMm>=analytic.closedFaceGapMm);
assert.ok(c1.lowerMm<=analytic.openFaceGapMm&&c1.upperMm>=analytic.openFaceGapMm);
pass("native fixed-axis solver: independent bracket, closed-form endpoint gaps and radial intercept");
const summary={checks,tamper,timing,results:Object.fromEntries(Object.entries(packets).map(([k,v])=>[k,v.summary])),fixedAxis:{closed:c0,open:c1,whole:c,analytic,runMs}};
fs.writeFileSync(join(out,"toy-qa.json"),JSON.stringify(summary,null,2)+"\n");
console.log(JSON.stringify({checks:checks.length,tamper:tamper.length,results:Object.values(packets).map(x=>[x.summary.verdict,x.summary.prefixDeg]),nativeBracket:c},null,2));
