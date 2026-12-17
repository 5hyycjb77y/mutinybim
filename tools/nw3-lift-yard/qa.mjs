// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {D,closedForm,contact,mainRequest,mainX,mainZ,measures,packet,presets,proof,prove,readGraph,readPacket} from './model.mjs';
const start=performance.now();
const trials=Object.fromEntries(Object.entries(presets).map(([k,f])=>[k,proof(f)]));
assert.equal(trials.catch[0].r.summary.verdict,'blocked');
assert.equal(trials.clear[0].r.summary.verdict,'clear');
assert.equal(trials.tangent[0].r.summary.verdict,'not_proven');
assert.ok(trials.tangent[0].r.summary.verified[0][1]>45);
assert.equal(trials.tangent[0].r.summary.stop,'leaf-budget: clearance unresolved');
assert.equal(trials.unknown[0].r.summary.verdict,'not_proven');
assert.equal(contact(trials.unknown[0].w),null);
assert.equal(trials.unknown[0].r.summary.verified,null);
assert.equal(trials.unknown[0].r.summary.stop,'guard: sprinkler main bounds loaded');
assert.equal(trials.stress[0].r.summary.verdict,'clear');
for(const r of trials.catch.slice(1))for(const x of r.detail.rows)assert.equal(x.status,'met');
for(const [key,f] of Object.entries(presets)){
 const a=measures(f), ys=trials[key].slice(1).flatMap(x=>x.detail.rows);
 for(const [i,v] of Object.values(a).entries()){
   if(!ys[i].achieved){assert.ok(key==="stress"&&ys[i].status!=="met");continue;}
   const [lo,hi]=ys[i].achieved;
   assert.ok(lo-1e-9<=v&&v<=hi+1e-9,[ys[i].id,lo,v,hi].join(' '));
 }
}
for(const k of ['M087','M088','M090','M086'])assert.ok(trials.stress.find(x=>x.key===k).detail.rows.some(x=>x.status==='short'));
for(const a of [0,70])assert.equal(prove(mainRequest(presets.catch,[a,a],2)).r.summary.verdict,'clear');
const shortRepair={...presets.catch,mainLift:1};
assert.equal(prove(mainRequest(shortRepair,[42,42])).r.summary.verdict,'blocked');
const f=presets.catch, q=mainRequest(f), w=trials.catch[0].w, raw=packet(f,trials.catch), p=contact(w);
assert.ok(readPacket(raw,f));
assert.equal(p.pin[0],35);
assert.equal(trials.catch[0].r.summary.verified,null);
const mutations={
 'wrong schema':w=>w.schema='mutiny.spatial/2',
 'wrong kind':w=>w.kind='slide',
 'shorter travel':w=>w.request.graph.drivers[0].range[1]=34,
 'faked sense':w=>w.request.graph.joints[0].q[0].a=1,
 'faked pivot':w=>w.request.graph.joints[0].at[2]=0,
 'rotates around heading':w=>w.request.graph.joints[0].axis=2,
 'narrower boom':w=>w.request.graph.bodies[0].shape.half[2]=.01,
 'raised sprinkler':w=>w.request.graph.bodies[1].shape.center[2]+=2.3,
 'dropped pair':w=>w.request.graph.pairs=[],
 'clear substituted':w=>w.summary.verdict='clear',
 'fake stop':w=>w.summary.stop=null,
 'fake first contact':w=>w.summary.failure='first contact at 30 degrees',
 'fake prefix':w=>w.summary.verified=[[0,35]],
 'extra leaf':w=>w.proof.push(w.proof[0]),
 'missing proof':w=>w.proof=[],
 'out of range witness':w=>w.proof[0].contact.pin[0]=71,
 'parked pose as witness':w=>w.proof[0].contact.pin[0]=0,
 'witness outside boom':w=>w.proof[0].contact.point[2]=.3,
 'witness outside obstacle':w=>w.proof[0].contact.point[0]=1,
 'nonexistent pair':w=>w.proof[0].contact.pair=1,
};
for(const [key,apply] of Object.entries(mutations)){const x=structuredClone(w);apply(x);assert.notEqual(readGraph(x,q).status,'ok',key);}
assert.equal(readPacket(raw,presets.clear),false);
// Independent four-axis planar SAT (Gottschalk et al., OBBTree, 1996)
// versus the closed form for the first long-face / obstacle-corner contact.
function separation(a,lift=0){
 const c=Math.cos(a*D),s=Math.sin(a*D), bz=mainZ+lift-4, x=mainX-3*c,z=bz-3*s;
 const axes=[[1,0],[0,1],[c,s],[-s,c]];
 return Math.max(...axes.map(([ux,uz])=>Math.abs(x*ux+z*uz)
  -(3*Math.abs(ux*c+uz*s)+.2*Math.abs(-ux*s+uz*c))-.075*(Math.abs(ux)+Math.abs(uz))));
}
let lo=0,hi=35;
for(let i=0;i<53;i++){const x=(lo+hi)/2;if(separation(x)>0)lo=x;else hi=x;}
assert.ok(Math.abs(hi-closedForm(f))<1e-10);
assert.ok(separation(0)>=2.59&&separation(70)>=2.55);
const controls=[];
for(let i=0;i<=7000;i++){
 const a=i*.01;
 assert.ok(separation(a,2.3)>0);
 if(separation(a)<0)controls.push(a);
}
assert.ok(controls.at(0)>31.51&&controls.at(0)<31.54);
assert.ok(controls.at(-1)>38&&controls.at(-1)<39);
console.log(JSON.stringify({baseline:{endpointSatSeparationsM:[separation(0),separation(70)],endpointVerifiedReserveM:2,closedFormDeg:closedForm(f),satFirstDeg:hi,satOverlapSamplesDeg:[controls.at(0),controls.at(-1)],verifiedWitnessDeg:p.pin[0]},shortRepair:{raisedM:1,stillBlockedAtDeg:42},repair:{raisedM:2.3,satSamples:7001},tamper:Object.keys(mutations),secondary:Object.fromEntries(Object.entries(trials).map(([k,a])=>[k,a.slice(1).map(x=>[x.key,x.detail.rows])])),elapsedMs:performance.now()-start},null,2));
