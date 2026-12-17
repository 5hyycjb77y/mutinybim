// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { presets,makeReceipt,verify,contact,mainRequest,solve,readGraph } from './model.mjs';
const states={catch:'blocked',clear:'clear',unknown:'not_proven',thin:'clear'};
const summary={};
for(const [key,f] of Object.entries(presets)){
 const start=performance.now();
 const r=makeReceipt(f);
 assert.equal(r.results[0].rd.summary.verdict,states[key]);
 assert.equal(verify(r.raw,f),true);
 summary[key]={elapsedMs:performance.now()-start,bytes:Buffer.byteLength(r.raw),sha256:createHash('sha256').update(r.raw).digest('hex'),
  rows:r.results.map(x=>({id:x.id,...x.rd.summary,requirements:x.detail.rows,contact:contact(x.witness)}))};
}
const hit=summary.catch.rows[0].contact;
assert.equal(hit.pin[0],12.875);assert.equal(summary.unknown.rows[0].verified,null);
assert.equal(summary.unknown.rows[0].stop,'guard: scaffold-tube-exact-bounds');
assert.equal(summary.thin.rows.find(x=>x.id==='M069').requirements[0].status,'short');
assert.equal(summary.thin.rows.find(x=>x.id==='M071').requirements[0].status,'short');
assert.equal(summary.thin.rows.find(x=>x.id==='M074').requirements[0].status,'short');
const q=mainRequest(presets.catch);
const [a,b]=q.graph.bodies.map(x=>x.shape);
// Box projection onto the fixed Z motion axis. Closed interval intersection
// iff z ∈ [tube.low - cage.high, tube.high - cage.low], given positive XY overlap.
const entry=b.center[2]-b.half[2]-a.center[2]-a.half[2],exit=b.center[2]+b.half[2]-a.center[2]+a.half[2];
assert.ok(Math.abs(entry-11.7)<1e-9);assert.ok(Math.abs(exit-14.05)<1e-9);
assert.ok(hit.pin[0]>entry&&hit.pin[0]<exit);
const bracket=[
 [0,'clear'],[entry-.001,'clear'],[entry+.001,'blocked'],[12.875,'blocked'],
 [exit-.001,'blocked'],[exit+.001,'clear'],[30,'clear']
].map(([z,want])=>{const got=solve('M077',mainRequest(presets.catch,[z,z])).rd.summary.verdict;assert.equal(got,want,z);return {z,got};});
let poseChecks=0;
for(let i=0;i<=120;i++){
 const z=i/4;
 if(Math.abs(z-entry)<1e-6||Math.abs(z-exit)<1e-6)continue;
 const v=solve('M077',mainRequest(presets.catch,[z,z])).rd.summary.verdict;
 assert.equal(v,z>entry&&z<exit?'blocked':'clear',String(z));poseChecks++;
}
const r=makeReceipt(presets.catch), w=r.results[0].witness;
const mut=[
 ['schema',v=>v.schema='invalid'],['kind',v=>v.kind='pave'],
 ['driver',v=>v.request.graph.drivers[0].id='wrong'],['travel',v=>v.request.graph.drivers[0].range[1]=31],
 ['body center',v=>v.request.graph.bodies[0].shape.center[0]+=1],['body size',v=>v.request.graph.bodies[1].shape.half[2]*=2],
 ['body name',v=>v.request.graph.bodies[1].id='bracket'],['missing body',v=>v.request.graph.bodies.pop()],
 ['pair order',v=>v.request.graph.pairs[0].reverse()],['motion axis',v=>v.request.graph.joints[0].axis=1],
 ['verdict',v=>v.summary.verdict='clear'],['stop',v=>v.summary.stop=null],['false prefix',v=>v.summary.prefix=1],
 ['false verified range',v=>v.summary.verified=[[0,30]]],['named hit',v=>v.summary.failure='other'],
 ['no proof',v=>v.proof.pop()],['wrong witness pair',v=>v.proof[0].contact.pair=1],
 ['witness pin outside collision',v=>v.proof[0].contact.pin=[30]],['witness point outside body',v=>v.proof[0].contact.point[1]=3],
 ['contact removed',v=>delete v.proof[0].contact],['false plane + contact',v=>v.proof[0].planes[0]=[1,0,0]],
 ['fixture solver budget edited',v=>v.request.graph.maxDepth=51]
];
for(const [name,fn] of mut){const v=structuredClone(w);fn(v);assert.equal(readGraph(v,q).status,'rejected',name);}
assert.equal(verify(r.raw,presets.clear),false);
console.log(JSON.stringify({node:process.version,pinnedBase:'99672179e7ae3288f2f5247f7e17f70c55f5b9db',
 intervalOracle:{entry,exit,parkedGapM:[entry,30-exit],bracket,poseChecks},tamperRejected:mut.map(x=>x[0]),presets:summary},null,2));
