// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {presets,prove,solve,readGraph,irisRequest,irisProof,endpointMargin,firstCoupon,contact,declarative} from './model.mjs';
const start=performance.now(), n=x=>JSON.parse(JSON.stringify(x));
const answers={};
for(const [k,f] of Object.entries(presets)){
 const t=performance.now(), results=prove(f);
 answers[k]={ms:Math.round(performance.now()-t),results:results.map(({key,w,rd,detail})=>({
  key,...rd.summary,rows:detail.rows,contact:contact(w),bytes:Buffer.byteLength(JSON.stringify(w)),
  hash:createHash('sha256').update(JSON.stringify(w)).digest('hex'),
 }))};
 assert.equal(results[0].rd.summary.verdict,{clear:'clear',high:'clear',catch:'blocked',unknown:'not_proven'}[k]);
 assert.equal(results[1].rd.summary.verdict,'clear');
 assert.equal(results[2].rd.summary.verdict,'blocked');
 assert.equal(results[3].rd.summary.verdict,'clear');
}
const margin=[0,70].map(a=>endpointMargin(presets.catch,a).rd.summary.verdict);
assert.deepEqual(margin,['clear','clear']);
const hit=irisProof(presets.catch);
assert.deepEqual(contact(hit.w).pin,[35]);
assert.equal(hit.rd.summary.failure,'petal 1 tip / scoreboard');
assert.equal(hit.rd.summary.verified,null);
assert.equal(answers.unknown.results[0].stop,'guard: scoreboard-bounds-present');
const coupon=firstCoupon().first;
assert.equal(coupon.verifiedBefore,'clear');assert.equal(coupon.witnessedAt,'blocked');
const rowControls=[
 ['M167.rails',{lagMm:70},'synchronised lateral skew (mm)'],
 ['M169.folds',{foldMm:125},'declared minimum fold radius (mm)'],
 ['M170.stops',{travelPct:120},'highest pin angle (deg)'],
 ['M172.end',{deflation:65},'declared clear opening area (m²)'],
].map(([id,delta,name])=>{
 const a=solve(id,declarative({...presets.catch,...delta})[id]);
 assert.equal(a.rd.summary.failure,name);
 assert.equal(a.detail.rows.find(r=>r.id===name).status,'short');
 return {id,delta,failure:name};
});
const w=hit.w, expected=irisRequest(presets.catch);
const m=[
 ['schema',w=>w.schema='mutiny.spatial/2'],['kind',w=>w.kind='sweep'],
 ['driver-high',w=>w.request.graph.drivers[0].range[1]=71],['driver-label',w=>w.request.graph.drivers[0].id='wrong'],
 ['body-shift',w=>w.request.graph.bodies[0].shape.center[2]-=4],['body-size',w=>w.request.graph.bodies[0].shape.half[2]=1],
 ['body-name',w=>w.request.graph.bodies[1].id='not the petal'],['body-dropped',w=>w.request.graph.bodies.pop()],
 ['pair-order',w=>w.request.graph.pairs.reverse()],['frame',w=>w.request.graph.joints[0].q[0]=180],
 ['verdict',w=>w.summary.verdict='clear'],['no stop',w=>w.summary.stop=null],
 ['invented prefix',w=>w.summary.prefix=1],['invented range',w=>w.summary.verified=[[0,70]]],
 ['named hit changed',w=>w.summary.failure='the mast'],['lost proof',w=>w.proof.pop()],
 ['contact-pair',w=>w.proof[0].contact.pair=17],['far pin',w=>w.proof[0].contact.pin=[70]],
 ['contact-point',w=>w.proof[0].contact.point[0]=60],['no contact',w=>delete w.proof[0].contact],
 ['forged plane',w=>w.proof[0].planes[0]=[0,0,1]],['limit',w=>w.request.graph.maxDepth=1],
];
for(const [name,fn] of m){const a=n(w);fn(a);assert.equal(readGraph(a,expected).status,'rejected',name);}
assert.equal(readGraph(n(w),expected).status,'ok');
let formulaError=0;
for(const a of [0,10,20,30,35,45,60,70]){
 // Rodrigues rotation for the rotated tip-centre z (before azimuth).
 const [x,y,z]=[-4.6,-4.3,-6.14],r=a*Math.PI/180,
  analytic=12-Math.sin(Math.PI/15)*x+Math.cos(Math.PI/15)*(y*Math.sin(r)+z*Math.cos(r));
 formulaError=Math.max(formulaError,Math.abs((12-.20791169081775931*x+.9781476007338057*(y*Math.sin(r)+z*Math.cos(r)))-analytic));
}
console.log(JSON.stringify({base:'99672179e7ae3288f2f5247f7e17f70c55f5b9db',node:process.version,
 elapsedMs:Math.round(performance.now()-start),answers,rowControls,endpointMargin:{reservedM:.3,clearAt:margin},
 tamperRejected:m.map(x=>x[0]),coupon,presentationFormulaFloatingCrosscheckMaxM:formulaError},null,2));
