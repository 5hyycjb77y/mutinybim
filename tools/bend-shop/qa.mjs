// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {buildRequests,couponRequest,envelope,packet,presets,proof,prove,verify,design,readGraph} from './model.mjs';
import {OD,stages,moved,norm,sub} from './geometry.mjs';
import {eligibility} from './controls/simulator.mjs';

const out=resolve(process.argv[2]??'evidence');
await mkdir(out,{recursive:true});
const begin=performance.now(), results={}, all={};
for(const [name,f] of Object.entries(presets)){
 const t=performance.now(), built=prove(f), raw=packet(f,built);
 assert.equal(verify(raw,f),true,name);
 all[name]=built;
 const d=built.d;
 results[name]={milliseconds:performance.now()-t,rows:d.rows,design:{maxErrorMm:d.maxError,angleErrorDeg:d.angleError,smallestGripMm:d.grip,clrPerOd:d.rto,odPerWall:d.dto,chartOkay:d.chartOkay},
  steps:built.steps.map(x=>({step:x.s.id,outcome:x.summary??{verdict:'not_proven',stop:x.stop},contact:x.contact??null})),reserve:envelope(built.steps)};
 if(['catch','reverse','long','missing'].includes(name))await writeFile(resolve(out,'receipt-'+name+'.json'),raw);
}
function step(k,id){return all[k].steps.find(x=>x.s.id===id)}
assert.equal(step('catch','2B').summary.verdict,'blocked');
assert.equal(step('catch','2B').contact.fixed,'Outrigger pad');
assert.ok(step('catch','2B').contact.coordinate<0&&step('catch','2B').contact.coordinate>-90);
for(const k of ['reverse','long','moved'])assert.equal(all[k].steps.filter(x=>x.summary.verdict==='clear').length,9,k);
for(const k of ['catch','reverse','long'])assert.ok(all[k].d.maxError<=.1,k);
assert.equal(step('missing','2B').summary.verdict,'not_proven');
assert.equal(step('missing','2B').summary.verified,null);
assert.ok(all.missing.steps.every(x=>x.summary.verdict==='not_proven'&&x.summary.verified===null));
assert.equal(all.tight.d.chartOkay,false);
assert.ok(all.tight.steps.every(x=>x.stop.includes('tooling')));
assert.ok(all.short.d.grip<125&&all.short.steps.every(x=>x.stop.includes('clamp')));
assert.equal(all.catch.coupon.summary.verdict,'blocked');
assert.equal(all.catch.couponRepair.summary.verdict,'clear');
assert.equal(all.catch.coupon.contact.coordinate,-45);
assert.ok(results.reverse.reserve&&results.long.reserve&&!results.catch.reserve&&!results.missing.reserve);
const endCases=[];
for(const k of ['catch','reverse','long']){
 const g=buildRequests(presets[k]);
 for(const {s,q} of g.steps)for(const at of [0,q.graph.drivers[0].range[1]]){
  const sample=structuredClone(q);sample.graph.drivers[0].range=[at,at];
  const p=proof(sample);assert.equal(p.summary.verdict,'clear',k+' '+s.id+' @'+at);
  endCases.push({preset:k,step:s.id,driverMagnitude:at,verdict:p.summary.verdict});
 }
}
for(const at of [0,90]){
 const q=couponRequest(0);q.graph.drivers[0].range=[at,at];const p=proof(q);
 assert.equal(p.summary.verdict,'clear');endCases.push({preset:'coupon',step:'C',driverMagnitude:at,verdict:p.summary.verdict});
}
const raw=packet(presets.catch,all.catch),parse=()=>JSON.parse(raw),found=(p,id='2B')=>p.checks.find(x=>x.id===id).proof;
const fr=p=>found(p,'coupon').proof[0];
const mutations=[
 ['schema',p=>p.schema='moves.toy/194'],['fixture offset',p=>p.fixture.obstacle++],['fixture draw',p=>p.fixture.radius++],
 ['fixture extra',p=>p.fixture.forged=true],['drop row',p=>p.checks.pop()],['wrong id',p=>p.checks[4].id='3B'],
 ['swapped steps',p=>[p.checks[1],p.checks[2]]=[p.checks[2],p.checks[1]]],['request axis',p=>found(p).request.graph.joints[0].axis=1],
 ['request length',p=>found(p).request.graph.drivers[0].range[1]=180],['request pivot',p=>found(p).request.graph.joints[0].at[2]+=.1],
 ['request geometry',p=>found(p).request.graph.bodies[0].shape.radius*=.9],['erase pair',p=>found(p).request.graph.pairs.pop()],
 ['alter clearance read',p=>found(p).summary.verdict='clear'],['assert full prefix',p=>found(p).summary.verified=[[0,90]]],
 ['coupon pin moved',p=>fr(p).contact.pin[0]=1],['coupon contact point displaced',p=>fr(p).contact.point[0]+=.4],
 ['coupon other obstacle index',p=>fr(p).contact.pair=82],['coupon erases contact',p=>delete fr(p).contact],
 ['coupon claims separating plane',p=>fr(p).planes[0]=[1,0,0]],['coupon request moves stand',p=>found(p,'coupon').request.graph.bodies[1].shape.center[1]+=.2],
 ['empty interval tree',p=>found(p).proof=[]],['fake route',p=>found(p).route=[[[0],[89]]]],
];
const rejected=mutations.map(([name,mutate])=>{const p=parse();mutate(p);assert.equal(verify(JSON.stringify(p),presets.catch),false,name);return name;});
const d=design(presets.catch);
for(const [axis,mutate] of [['Y',r=>r[1].Y+=.5],['B',r=>r[1].B+=2],['C',r=>r[1].C-=1],['springback',r=>r[2].springback+=1]])
 assert.ok(design(presets.catch,mutate).maxError>.1,axis);
for(const clamp of [true,false])for(const pressure of [true,false])for(const returned of [true,false]){
 const f={clamp,pressure,returned};assert.equal(eligibility('C',f).allowed,clamp&&pressure);assert.equal(eligibility('B',f).allowed,returned);assert.equal(eligibility('Y',f).allowed,true);
}
// Independent closed-form source: |Rθx − x|² = 2r²(1−cosθ)
// implies endpoint chord = 2r sin(θ/2), with r measured orthogonal to axis.
const b=stages(d).find(s=>s.id==='2B'), leg=b.pieces[0],r=norm(sub(leg.a,b.pivot).slice(1));
let maxError=0, poseCount=0;const t=performance.now();
for(let i=0;i<=2000;i++){
 const u=i/2000, expected=2*r*Math.sin(Math.abs(b.amount)*Math.PI/360*u), actual=norm(sub(moved(b,leg.a,u),leg.a));
 maxError=Math.max(maxError,Math.abs(expected-actual));poseCount++;
}
assert.ok(maxError<1e-9);
const closedForm={identity:'|Rθx − x| = 2r sin(θ/2), derived by the cosine rule',checks:poseCount,maxErrorMm:maxError,milliseconds:performance.now()-t};
const summary={scope:'Ideal rigid tail only. A blocked straight capsule is a strict hit on the declared solid-OD envelope; thin hollow wall behaviour and cut-end details not solved.',results,endCases,tamperRejections:rejected,controlCases:24,closedForm,totalMilliseconds:performance.now()-begin};
await writeFile(resolve(out,'model-qa.json'),JSON.stringify(summary,null,2)+'\n');
console.log(JSON.stringify({cases:Object.keys(results).length,endCases:endCases.length,tamper:rejected.length,closedForm,controlCases:24,totalMilliseconds:summary.totalMilliseconds},null,2));
