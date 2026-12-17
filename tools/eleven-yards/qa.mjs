// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {contact,deg,proof,presets,requests,packet,readGraph,readPacket,measures,axleLoads,designParams,fullLoad,simulatedGate,yd3,drum,dock,dockPose,dockRequests,dockObstacles,chuteBox,travelLatch} from './model.mjs';
import {closedVolume,computeVolume} from './volume.mjs';
import {frame,beats,duration} from './reel.mjs';
import {solveGraph} from '../../packages/bim-lint/src/geometry/joint-graph.ts';
const start=performance.now(), f=presets.catch, by=Object.fromEntries(Object.entries(presets).map(([k,fixture])=>[k,proof(fixture)]));
const find=(list,k)=>list.find(x=>x.key===k);
const view=(a)=>a[0].summary.verdict;
assert.equal(view(by.catch),'blocked');assert.equal(view(by.clear),'clear');assert.equal(view(by.unknown),'not_proven');assert.equal(view(by.short),'clear');
assert.deepEqual(by.catch.slice(1).map(x=>x.summary.verdict),Array(8).fill('clear'));
assert.equal(by.unknown[0].summary.stop,'guard: chute collision body loaded');
assert.equal(by.unknown[0].summary.verified,null);
assert.equal(by.catch[0].summary.verified,null);
assert.ok(contact(by.catch[0].witness));
for(const [k,fixture] of Object.entries(presets)) assert.ok(readPacket(packet(fixture,by[k]),fixture));

const q=requests(f).flip,w=by.catch[0].witness;
const tamper={
 'different schema':p=>p.schema='mutiny.spatial/2',
 'changed motion type':p=>p.kind='slide',
 'shortened sweep':p=>p.request.graph.drivers[0].range[1]=30,
 'changed start':p=>p.request.graph.drivers[0].range[0]=0,
 'flipped direction':p=>p.request.graph.joints[0].q[0].a=1,
 'wrong axis':p=>p.request.graph.joints[0].axis=2,
 'wrong pivot X':p=>p.request.graph.joints[0].at[0]=0,
 'wrong pivot Z':p=>p.request.graph.joints[0].at[2]=.7,
 'narrower arm':p=>p.request.graph.bodies[0].shape.half[1]=.15,
 'lifted chute':p=>p.request.graph.bodies[1].shape.center[2]+=.2,
 'dropped pair':p=>p.request.graph.pairs=[],
 'swapped verdict':p=>p.summary.verdict='clear',
 'fake prefix':p=>p.summary.verified=[[-8,45]],
 'fake stop':p=>p.summary.stop=null,
 'faked conflict string':p=>p.summary.failure='first strike at 26°',
 'removed witness leaf':p=>p.proof=[],
 'pasted witness leaf':p=>p.proof.push(p.proof[0]),
 'nonexistent pair':p=>p.proof[0].contact.pair=1,
 'witness outside range':p=>p.proof[0].contact.pin[0]=101,
 'parked pose substituted':p=>p.proof[0].contact.pin[0]=-8,
 'witness too far along arm':p=>p.proof[0].contact.point[0]=3.0,
 'witness outside thickness':p=>p.proof[0].contact.point[2]=.26,
 'witness outside chute width':p=>p.proof[0].contact.point[1]=.42,
};
for(const [k,edit] of Object.entries(tamper)){const a=structuredClone(w);edit(a);assert.notEqual(readGraph(a,q).status,'ok',k);}
assert.equal(readPacket(packet(f,by.catch),presets.clear),false);
const data=JSON.parse(await readFile(new URL('./volume-data.json',import.meta.url),'utf8'));
const design=measures(f),short=measures(presets.short),computed=computeVolume();
delete computed.elapsedMs;delete data.elapsedMs;assert.deepEqual(computed,data);
const gross=closedVolume();
assert.ok(Math.abs(gross.gross-gross.frusta)<1e-6);
assert.ok(Math.abs(closedVolume(6400).bare-gross.bare)<1e-6);
assert.ok(data.fine.extrema[0].capacity/yd3<11&&data.fine.extrema[1].capacity/yd3>11);
assert.ok(Math.abs(data.fine.bareControl.capacity-gross.bare)<.2);
assert.equal(data.fine.extrema[0].unreached,0);
assert.ok(12<=design.mixRPM&&design.mixRPM<=18);
assert.ok(2<=design.agitateRPM&&design.agitateRPM<=4);
assert.ok(short.mixRPM<12);assert.ok(presets.short.turns<70);
assert.ok(design.rated>=design.drumTorque);
const dat=[];
for(const loaded of [0,fullLoad,design.liftAt])for(const down of [true,false]){
 const o=axleLoads(loaded,down);
 const t=o.reduce((acc,c)=>acc+c,0), m=o.reduce((acc,c,i)=>acc+designParams.axles[i]*c,0);
 assert.ok(Math.abs(t-(designParams.emptyMass+loaded))<1e-5);
 assert.ok(Math.abs(m-(designParams.emptyMass*designParams.emptyCg+loaded*designParams.loadCg))<1e-5);
 dat.push({loaded,down,kg:o});
}
assert.ok(axleLoads(fullLoad,true).every((v,i)=>v<=designParams.limits[i]));
assert.ok(axleLoads(fullLoad,false).some((v,i)=>v>designParams.limits[i]));
assert.ok(Math.abs(design.liftAt-10600)<.00001);
const g={f:presets.clear,answers:by.clear,stale:false,brake:true,keeper:true,request:'boost',moving:false};
const software=[
 ['valid exact keeper',{},'Allowed'],['keeper pin raised',{keeper:false},'Refused'],
 ['missing dock slide witness',{answers:by.clear.filter(e=>e.key!=='dock-slide')},'Not proven'],['stale edited fixture',{stale:true},'Not proven'],['no receipt',{answers:null},'Not proven'],
 ['no park brake',{brake:false},'Refused'],['moving',{moving:true},'Refused'],['chute while moving',{moving:true,request:'chute'},'Refused'],
 ['chute parked',{request:'chute'},'Allowed'],['out of keeper',{f:{...presets.clear,trim:.045}},'Refused'],
 ['exact keeper edge',{f:{...presets.clear,trim:.04},answers:proof({...presets.clear,trim:.04})},'Allowed'],['nominal open chute',{f:presets.catch,answers:by.catch},'Refused'],
 ['unknown body',{f:presets.unknown,answers:by.unknown},'Refused'],['full load up',{f:presets.short,answers:by.short},'Refused'],
 ['unknown command',{request:'fabrication'},'Not proven'],
];
for(const [k,over,want] of software)assert.ok(simulatedGate({...g,...over}).startsWith(want),k);

// Independent conventional planar SAT on the pivot / radial frame, duplicating
// neither the stock turn's interval construction nor its GJK sampling.
function separation(horizon,stow=false){
 const c=Math.cos(horizon*deg),s=Math.sin(horizon*deg),
  x=(stow?-1.15:1.4)-.3-1.4*c,z=1.95-.9-1.4*s,
  axes=[[1,0],[0,1],[c,s],[-s,c]];
 return Math.max(...axes.map(([ux,uz])=>Math.abs(x*ux+z*uz)
   -(1.4*Math.abs(ux*c+uz*s)+.175*Math.abs(-ux*s+uz*c))
   -.9*Math.abs(ux)-.15*Math.abs(uz)));
}
const first=(Math.atan2(.9,2.0)-Math.asin(.175/Math.hypot(2,.9)))/deg;
let lo=-8,hi=46;
for(let i=0;i<57;i++){const m=(lo+hi)/2;if(separation(m)>0)lo=m;else hi=m;}
assert.ok(Math.abs(first-hi)<1e-10);
assert.ok(first>19.65093&&first<19.65177);
assert.ok(separation(-8)>.744&&separation(100)>.178);
const bad=[],gap=[];
for(let i=0;i<=10800;i++){const a=-8+i*.01;if(separation(a)<0)bad.push(a);gap.push(separation(a,true));}
assert.ok(Math.min(...gap)>.158);
assert.ok(bad[0]>19.64&&bad.at(-1)<88.81);
assert.deepEqual(beats.map(x=>frame((x.time+x.end)/2).beat.id),beats.map(x=>x.id));
assert.ok(frame(17.25).spin>frame(17.35).spin&&frame(17.25).pour);
assert.ok(frame(26.60).hit&&!frame(24.01).hit);
// Fixture continuity: a single box rides the carrier, with no rescaling at the end.
const parked=chuteBox(presets.clear), declared=Object.entries(dockRequests());
assert.deepEqual(parked.half,[.9,.3,.15]);
assert.ok(Math.abs((parked.center[0]-.9)+2.05)<1e-12&&Math.abs(parked.center[0]+.9+.25)<1e-12);
assert.ok(Math.abs(parked.center[0]-(travelLatch.min+travelLatch.max)/2)<1e-12);
const poseAt=t=>{const d=frame(t);return dockPose({yaw:d.chute,slide:dock.stroke*d.cradle});};
for(const t of [28,28.7,30.3,31.4,32.45]){
 const a=frame(t-1e-7),b=frame(t+1e-7);
 for(const k of ['boost','chute','cradle','keeper'])assert.ok(Math.abs(a[k]-b[k])<1e-6,k+' jumps at '+t);
}
assert.deepEqual(poseAt(30.3).half,poseAt(31.4).half);
assert.ok(Math.abs(poseAt(30.3).center[0]+.4)<1e-12&&Math.abs(poseAt(31.4).center[0]+1.15)<1e-12);
for(let i=0;i<=445;i++){
 const d=frame(28.7+i/100); // through lift, with any one transit degree of freedom moving
 if(d.chute<180||d.cradle<1||d.keeper<1)assert.equal(d.boost,-8,'booster parked until keeper settled');
 if(d.cradle>0)assert.equal(d.chute,180,'slide with fixed yaw');
 if(d.keeper>0)assert.equal(d.cradle,1,'keeper only after slide stops');
}
for(const [name,request] of declared){
 const w=by.catch.find(a=>a.key===name).witness;
 assert.equal(w.summary.verdict,'clear');
 assert.deepEqual(w.summary.verified,[request.graph.drivers[0].range]);
 const shortened=structuredClone(w);shortened.request.graph.drivers[0].range[1]*=.99;
 assert.notEqual(readGraph(shortened,request).status,'ok');
 const smaller=structuredClone(w);smaller.request.graph.bodies[0].shape.half[0]=.875;
 assert.notEqual(readGraph(smaller,request).status,'ok');
 const unseated=structuredClone(w);unseated.request.graph.joints[0].at[0]-=.05;
 assert.notEqual(readGraph(unseated,request).status,'ok');
}
const obstruction={id:'injected slide obstruction',center:[-1.70,0,1.95],half:[.09,.04,.07]};
const obstructed=dockRequests([...dockObstacles,obstruction])['dock-slide'];
const bw=solveGraph(obstructed);
assert.equal(bw.summary.verdict,'blocked');assert.equal(readGraph(bw,obstructed).status,'ok');
const low=deg*-8;
const boosterYZ=[.9+2.8*Math.sin(low)-.175*Math.cos(low),.9+.175*Math.cos(low)];
const boosterX=[.3-.175*Math.abs(Math.sin(low)),.3+2.8*Math.cos(low)+.175*Math.abs(Math.sin(low))];
assert.ok(boosterYZ[0]>.32&&boosterYZ[1]<1.08&&boosterX[0]>.27&&boosterX[1]<3.11);
const parkedSeparation=dockObstacles.map(({id,center,half})=>{
 const y=dock.width*.5,z=dock.z,dz=dock.height*.5;
 const gap=Math.max(-y-(center[1]+half[1]),(center[2]-half[2])-(z+dz),(z-dz)-(center[2]+half[2]));
 assert.ok(gap>0,'analytic fixed axis separates entire yaw/slide from '+id);
 return {id,gapM:gap};
});

assert.ok(frame(duration).stowed&&frame(duration).boost===100);
console.log(JSON.stringify({baseline:{closedFormFirstAboveHorizontalDeg:first, travelFromDeployedDeg:first+8,nativeComparisonAboveHorizontalDeg:[19.6509399414,19.651763916],
  sampledHitTravelDeg:[bad[0]+8,bad.at(-1)+8],sampledStowSeparationM:Math.min(...gap),poses:gap.length,graphWitness:contact(w),graphPrefix:find(by.catch,'flip').summary.verified},
  dock:{checks:declared.map(([key])=>({key,summary:find(by.catch,key).summary})),parked,parkedSeparation,obstruction:bw.summary,mutatedReceiptsRejected:6},tamper:Object.keys(tamper),software:software.map(x=>x[0]),reelChapters:beats.length,volume:{method:'closed frusta, circular segments, two sampled priority floods; headspace not rated',...gross,fineExtrema:data.fine.extrema,
  coarseExtrema:data.coarse.extrema},axles:dat,elapsedMs:performance.now()-start},null,2));
