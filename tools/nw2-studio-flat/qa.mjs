// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
import {presets,bedFixture,bookcaseFixtures,run,force} from "./model.ts";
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
  assert.equal(out.bed.answer.verdict,{clash:"blocked",repair:"clear",boundary:"not_proven"}[id]);save(id+" verdict");
  for(const x of ["bed-clear-end-down","bed-clear-end-stowed","book-0","book-1","book-2"]){assert.equal(out[x].answer.verdict,"clear");save(id+" "+x+" clear")}
}
assert.equal(packets.clash.desk.answer.verdict,"blocked");
assert.equal(packets.repair.desk.answer.verdict,"clear");
assert.equal(packets.boundary.leg.answer.rows[0].status,"short");
assert.equal(packets.clash.leg.answer.rows[0].status,"met");
assert.deepEqual(force(presets.clash),[60,82]);assert.deepEqual(force(presets.boundary),[60,112]);save("desk, leg and force controls");
const {answer}=packets.clash.bed,w=answer.witness,fixture=bedFixture(presets.clash);
const tamper=[
["outer schema",x=>x.schema="rubbish"],["different kind",x=>x.kind="turn"],["unsupported arithmetic",x=>x.arithmetic="float"],["changed assumptions",x=>x.assumes="no limitations"],
["travel digest",x=>x.travelDigest="wrong"],["claim digest",x=>x.obstacleDigest="wrong"],["header digest",x=>x.digest="wrong"],["storage digest",x=>x.storedDigest="wrong"],
["clip input",x=>x.travel.drivers[0].range[1]=80],["move hinge",x=>x.travel.joints[0].at[2]=.5],["drop frame piece",x=>x.obstacles.bodies.pop()],["move shade",x=>x.obstacles.obstacles[0].min[0]+=1],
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
const replay=checkTierWitness(w,bedFixture(presets.repair));assert.equal(replay.status,"rejected");failure.push(["bind to another fixture",replay.reason]);
const [l,h]=answer.contact.at[0], theta=(l+h)/2*Math.PI/180, idx=+answer.contact.body.split("-")[1], radius=(2*idx+1)/20;
const analytical=[radius*Math.cos(theta),0,.4+radius*Math.sin(theta)];
const actual=tierPoseAt(fixture,[(l+h)/2]).centres[idx];
for(let i=0;i<3;i++)assert.ok(Math.abs(analytical[i]-actual[i])<1e-10);
const lens=bookcaseFixtures();
const stage0=tierPoseAt(lens[0],[90]),stage1start=tierPoseAt(lens[1],[0]);
for(let i=0;i<2;i++)for(let j=0;j<3;j++)assert.ok(Math.abs(stage0.centres[i][j]-stage1start.centres[i][j])<1e-10);
const stage1end=tierPoseAt(lens[1],[.6]),stage2start=tierPoseAt(lens[2],[90]);
for(let j=0;j<3;j++)assert.ok(Math.abs(stage1end.origins[1][j]-stage2start.origins[1][j])<1e-10);
save("independent closed form witness and adjacent bookcase datum continuity");
const iterations=25,t0=performance.now();for(let i=0;i<iterations;i++)paveTier(bedFixture(presets.repair));
const benchmark={iterations,clearSolveMeanMs:(performance.now()-t0)/iterations,endpointArcRadius:2,witnessPartCentreRadius:radius,analytical,actual,angle:[l,h]};
await writeFile(process.argv[2]??"studio-flat-qa.json",JSON.stringify({checks,tamper:failure,benchmark,results},null,2)+"\n");
console.log(checks.length+" checks, "+failure.length+" tamper rejections");
