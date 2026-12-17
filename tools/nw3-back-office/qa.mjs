// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
import {presets,tableFixture,run,drawerState,rowsFor} from "./model.ts";
import {paveTier,tierPoseAt} from "../../packages/bim-lint/src/geometry/tier-pave.ts";
import {checkTierWitness,sealTier} from "../../packages/bim-lint/src/geometry/tier-pave-witness.ts";
const checks=[];
const save=(n)=>checks.push(n);
const results={};
const packets={};
for(const [id,s] of Object.entries(presets)){
  const time=performance.now(),out=run(s);
  results[id]={ms:performance.now()-time,details:Object.fromEntries(Object.entries(out).map(([k,{answer:a,reader}])=>[k,{verdict:a.verdict,stop:a.stop,contact:a.contact,rows:a.rows,prefix:a.prefix,leaves:a.leaves,unresolved:a.unresolved,reader:reader.status,digest:a.witness.digest}]))};
  packets[id]=out;
  for(const [key,{reader}] of Object.entries(out)){assert.equal(reader.status,"ok");save(id+" / accepted "+key)}
  assert.equal(out.table.answer.verdict,{clash:"blocked",repair:"clear",boundary:"not_proven"}[id]);save(id+" verdict");
  for(const x of ["flat","vertical"]){assert.equal(out[x].answer.verdict,"clear");save(id+" "+x+" clear")}
}
assert.ok(drawerState(false,true).reserveMM>0);
assert.equal(drawerState(false,true).accepted,false);
assert.equal(drawerState(true,true).accepted,true);
assert.ok(drawerState(true,true).tips);
assert.equal(rowsFor(presets.clash).find(r=>r.id==="M297").status,"not proven");save("static tipping, interlock and unknown gas-spring controls");
const {answer}=packets.clash.table,w=answer.witness,fixture=tableFixture(presets.clash);
const tamper=[
["outer schema",x=>x.schema="rubbish"],["different kind",x=>x.kind="turn"],["unsupported arithmetic",x=>x.arithmetic="float"],["changed assumptions",x=>x.assumes="no limitations"],
["travel digest",x=>x.travelDigest="wrong"],["claim digest",x=>x.obstacleDigest="wrong"],["header digest",x=>x.digest="wrong"],["storage digest",x=>x.storedDigest="wrong"],
["clip input",x=>x.travel.drivers[0].range[1]=80],["move hinge",x=>x.travel.joints[0].at[2]=.5],["drop frame piece",x=>x.obstacles.bodies.pop()],["move shelf",x=>x.obstacles.obstacles[0].min[0]+=1],
["lie verdict",x=>x.obstacles.summary.verdict="clear"],["erase contact",x=>x.obstacles.summary.contact=null],["fake prefix",x=>x.obstacles.summary.prefix=x.obstacles.summary.leaves],["delete left tree",x=>delete x.obstacles.proof.left],
["alter witness interval",x=>x.obstacles.summary.contact.at[0]=[60,61]],["alter leaf frame",x=>{let p=x.obstacles.proof;while(p.left)p=p.left;p.swept[0][0][0]=999;}]
];
const failure=[];
for(const [name,mut] of tamper){
 const edit=structuredClone(w);mut(edit);const result=checkTierWitness(edit,fixture);
 assert.equal(result.status,"rejected",name);failure.push([name,result.reason]);
}
for(const [name,mut] of tamper.slice(12)){
 const edit=structuredClone(w);mut(edit);const result=checkTierWitness(sealTier(edit.travel,edit.obstacles),fixture);
 assert.equal(result.status,"rejected",name+" with reseal");failure.push([name+" / resealed",result.reason]);
}
const replay=checkTierWitness(w,tableFixture(presets.repair));assert.equal(replay.status,"rejected");failure.push(["bind to another fixture",replay.reason]);
const [l,h]=answer.contact.at[0], a=(l+h)/2,t=a*Math.PI/180,idx=+answer.contact.body.split("-")[2],y=.8*((idx+.5)/32-.5),z=.0175;
const analytical=[0,.5+y*Math.cos(t)+z*Math.sin(t),.72-y*Math.sin(t)+z*Math.cos(t)];
const actual=tierPoseAt(fixture,[a]).centres[idx];
for(let i=0;i<3;i++)assert.ok(Math.abs(analytical[i]-actual[i])<1e-10);
assert.ok(analytical[1]>0&&analytical[1]<.25&&analytical[2]>.97&&analytical[2]<1);
save("closed form rigid rotation centre is strictly inside shelf at witness");
const basisTheta=(Math.asin(.25/Math.hypot(.4,.03))-Math.atan2(.03,.4))*180/Math.PI;
const exitTheta=(Math.acos(.25/Math.hypot(.4,.005))-Math.atan2(.005,.4))*180/Math.PI;
assert.ok(basisTheta<l&&h<exitTheta);
const t0=performance.now(),iterations=25;for(let i=0;i<iterations;i++)paveTier(tableFixture(presets.repair));
const benchmark={iterations,clearSolveMeanMs:(performance.now()-t0)/iterations,analytical,actual,angle:[l,h],basisTheta,exitTheta};
await writeFile(process.argv[2]??"back-office-qa.json",JSON.stringify({checks,tamper:failure,benchmark,results},null,2)+"\n");
console.log(checks.length+" checks, "+failure.length+" tamper rejections");
