// SPDX-License-Identifier: Apache-2.0
// Synthetic z-up dimensions in metres. Pure authored fixture; no new kernel.
import {solveGraph} from '../../packages/bim-lint/src/geometry/joint-graph.ts';
import {readGraph,inspectGraph,replayGraph} from '../../packages/bim-lint/src/geometry/joint-graph-witness.ts';
const d={d:0},mul=(a,b)=>({op:'*',a,b});
const row=(id,value,relation,limit)=>({id,value,relation,limit});
const box=(id,frame,center,half)=>({id,frame,shape:{kind:'box',center,half}});
const base=(id,range,g)=>({motion:{kind:'box'},graph:{
 drivers:[{id,range}],joints:[],seed:[],constraints:[],rows:[],bodies:[],pairs:[],excludeAdjacent:false,maxDepth:15,maxLeaves:64,...g
}});
export const presets={
 catch:{overhang:200,bounds:true,casing:11.2,vacuumLoad:190,slowDoor:475},
 clear:{overhang:0,bounds:true,casing:11.2,vacuumLoad:190,slowDoor:475},
 unknown:{overhang:200,bounds:false,casing:11.2,vacuumLoad:190,slowDoor:475},
 thin:{overhang:0,bounds:true,casing:10.5,vacuumLoad:340,slowDoor:400}
};
export const geom={cageCenter:[.75,0,1.15],cageHalf:[.75,1.5,1.15],tubeBase:14,tubeHalfZ:.025,tubeHalfY:.04,tubeStart:-.8};
export function mainRequest(f,range=[0,30]){
 const tip=f.overhang/1000-.05;
 const tubeCenter=[(tip+geom.tubeStart)/2,0,geom.tubeBase+geom.tubeHalfZ];
 return base('cage-travel-m',range,{
 joints:[{id:'cage',parent:-1,kind:'P',axis:2,at:[0,0,0],q:[d]}],
 bodies:[box('hoist cage',0,geom.cageCenter,geom.cageHalf),box('scaffold tube',-1,tubeCenter,[(tip-geom.tubeStart)/2,geom.tubeHalfY,geom.tubeHalfZ])],
 pairs:[[0,1]],guards:f.bounds?[]:[row('scaffold-tube-exact-bounds',0,'>',0)]});
}
export const descriptions={
 M077:['Construction hoist','One rigid cage against one fixed plain box; guides, loads and other ties are not certified.'],
 M069:['Direct hydraulic car','Declared casing depth against 10.5 m stroke plus 0.5 m bottom allowance.'],
 M070:['Roped hydraulic car','Ideal 1:2 reeving: relative ratio is exact; no traction, friction or rope stretch.'],
 M071:['Vacuum car','Ideal net lift at declared 4 kPa pressure difference and 0.9 m piston diameter.'],
 M072:['Freight bi-parting door','Declared overlap; ideal opposing 1:1 travel and static leaf imbalance, not dynamic chain load.'],
 M073:['Centre-opening doors','Two equal leaves at nominated fully-open parked pose.'],
 M074:['Two-speed doors','Ideal 2:1 leaf movement; full opening is the fast leaf’s travel.'],
 M076:['Dumbwaiter','Declared 75 kg empty car plus 50 kg rated toy load against a 95 kg counterweight.'],
};
export function requests(f){
 const point=(id,rows)=>base(id,[0,0],{rows});
 const pistonForce=4000*Math.PI*.45**2;
 return {
 M077:mainRequest(f),
 M069:point('parked-full-stroke',[row('Casing depth (m)',f.casing,'>=',11)]),
 M070:point('parked-full-stroke',[row('Car/jack travel ratio: lower bound',2,'>=',2),row('Car/jack travel ratio: upper bound',2,'<=',2)]),
 M071:point('nominal-pressure',[row('Available lift (N)',pistonForce,'>',f.vacuumLoad*9.80665)]),
 M072:point('closed-leaves',[row('Closed overlap (mm)',30,'>=',25),row('Static panel mass imbalance (kg)',8,'<=',10)]),
 M073:point('parked-open',[row('Clear opening (mm)',1100,'>=',900)]),
 M074:point('parked-open',[row('Clear opening (mm)',2*f.slowDoor,'>=',900),row('Fast/slow travel ratio: lower bound',2,'>=',2),row('Fast/slow travel ratio: upper bound',2,'<=',2)]),
 M076:point('declared-empty-and-full',[row('Empty imbalance (kg)',20,'<=',35),row('Full imbalance (kg)',30,'<=',35)])
 };
}
export function solve(id,req){
 let witness=solveGraph(req);
 // A narrow corner overlap has no common box centre/corner for the generic
 // sampler. Offer a strict interior pin to Moves' unchanged independent reader.
 if(id==='M077' && witness.summary.verdict==='not_proven' && !req.graph.guards.length){
  const a=req.graph.bodies[0].shape,b=req.graph.bodies[1].shape,span=req.graph.drivers[0].range;
  const lo=Math.max(span[0],b.center[2]-b.half[2]-a.center[2]-a.half[2]);
  const hi=Math.min(span[1],b.center[2]+b.half[2]-a.center[2]+a.half[2]);
  const pin=(lo+hi)/2,p=[];
  if(lo<=hi && pin+a.center[2]+a.half[2]>b.center[2]-b.half[2] && pin+a.center[2]-a.half[2]<b.center[2]+b.half[2]){
   for(let i=0;i<3;i++){
    const shift=i===2?pin:0;
    const x=Math.max(a.center[i]+shift-a.half[i],b.center[i]-b.half[i]);
    const y=Math.min(a.center[i]+shift+a.half[i],b.center[i]+b.half[i]);
    if(!(x<y))break;
    p.push((x+y)/2-shift);
   }
   if(p.length===3){
    const proof=[{inclusion:{box:[],inverse:[]},planes:[null],contact:{pair:0,point:p,pin:[pin]}}];
    const candidate={schema:'mutiny.spatial/3',kind:'joint-graph',request:req,route:[],proof,summary:replayGraph(req,[],proof)};
    const r=readGraph(candidate,req);
    if(r.status==='ok'&&r.summary.verdict==='blocked')witness=candidate;
   }
  }
 }
 const rd=readGraph(JSON.parse(JSON.stringify(witness)),req);
 if(rd.status!=='ok')throw Error(id+': '+rd.reason);
 return {id,witness,rd,detail:inspectGraph(witness)};
}
export function makeReceipt(f){
 const results=Object.entries(requests(f)).map(([id,q])=>solve(id,q));
 return {results,raw:JSON.stringify({schema:'moves.toy/188',fixture:f,checks:results.map(({id,witness})=>({id,witness}))},null,2)};
}
export function verify(raw,f){
 try{
  const p=JSON.parse(raw), entries=Object.entries(requests(f));
  return p.schema==='moves.toy/188'&&entries.length===p.checks.length&&Object.keys(f).length===Object.keys(p.fixture).length&&
   Object.keys(f).every(k=>f[k]===p.fixture[k])&&entries.every(([id,q],i)=>p.checks[i].id===id&&readGraph(p.checks[i].witness,q).status==='ok');
 }catch{return false;}
}
export function contact(w){
 const walk=t=>'split' in t?walk(t.left)??walk(t.right):t.contact??null;
 return w.proof.map(walk).find(Boolean)??null;
}
export {readGraph};
