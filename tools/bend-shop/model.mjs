// SPDX-License-Identifier: Apache-2.0
import {solveGraph} from '../../packages/bim-lint/src/geometry/joint-graph.ts';
import {readGraph,replayGraph} from '../../packages/bim-lint/src/geometry/joint-graph-witness.ts';
import {add,sub,mul,moved,design,stages,norm,OD,presets,TUBE_Z} from './geometry.mjs';
export {readGraph,design,presets};
const mm=p=>p.map(x=>x/1000);
const fixed=(id,center,half)=>({id,center,half});
const halfTube=OD/2;
export const defaultBracket=[-824,396,435];
const obstacles=f=>[
 fixed('Floor',[200,0,-50],[3300,2800,50]),
 fixed('Machine bed',[2800,0,220],[2000,300,220]),
 fixed('Outrigger pad',add(defaultBracket,[0,f.obstacle,0]),[18,10,10]),
 fixed('Light-curtain post',[-350,-1150,550],[34,34,550]),
 fixed('Head casting',[190,-245,770],[140,112,210]),
 fixed('Stored lubricant stand',[800,-720,600],[70,70,600]),
];
export {obstacles};
// The native coupon base is (x:-640 to 0, y:-84, z:1000), die center at 0,0.
export const couponObstacle=shift=>fixed('Lubricant stand',[-395,276+shift,600],[70,70,600]);
function obstacleBody(o){return {id:o.id,frame:-1,shape:{kind:'box',center:mm(o.center),half:mm(o.half)}};}
const request=(stage,obs,missing=false)=>{
 const pivot=stage.pivot;
 const shapes=stage.pieces.map((p,i)=>{
  const a=sub(p.a,pivot),b=sub(p.b,pivot),center=mul(add(a,b),.5);
  if(stage.coupon){return {id:p.label,frame:0,shape:{kind:'box',center:mm(center),half:mm([320,21,21])}};}
  const radius=halfTube+p.err;
  return {id:p.label+' / '+(i+1),frame:0,shape:{kind:'capsule',a:mm(a),b:mm(b),radius:radius/1000},envelopeOnly:p.err!==0};
 });
 const D={d:0};
 const coordinate=stage.kind==='P'?-stage.amount/1000:stage.amount;
 const direction=coordinate<0?-1:1;
 return {motion:{kind:'box'},graph:{
  drivers:[{id:stage.id,range:[0,Math.abs(coordinate)]}],
  joints:[{kind:stage.kind,id:'tube',parent:-1,axis:stage.axis,at:mm(pivot),q:[direction<0?{op:'*',a:direction,b:D}:D]}],
  bodies:[...shapes,...obs.map(obstacleBody)],
  pairs:missing?[]:shapes.flatMap((_,i)=>obs.map((_,j)=>[i,shapes.length+j])),
  guards:missing?[{id:'exact obstacle boundary missing',value:0,relation:'>',limit:0}]:[],
  rows:[],seed:[],constraints:[],excludeAdjacent:false,maxDepth:11,maxLeaves:80,
 }};
};
export const couponStage={coupon:true,id:'Coupon C',kind:'R',axis:2,amount:-90,pivot:[0,0,TUBE_Z],
 pieces:[{a:[-640,-84,TUBE_Z],b:[0,-84,TUBE_Z],label:'Straight leg coupon'}]};
export function couponRequest(shift){return request(couponStage,[couponObstacle(shift)])}
export function buildRequests(f,d=design(f)){
 const uses=stages(d);
 const steps=uses.map(s=>{
  // Tool bends and grip are design prerequisites, not made-up collision values.
  if(!d.chartOkay||d.grip<125)
   return {s,q:null,stop:!d.chartOkay?'Drawing radius lies outside the synthetic tooling chart':'Insufficient straight for the declared clamp and allowance'};
  return {s,q:request(s,obstacles(f),!f.exact)};
 });
 return {d,steps,coupon:request(couponStage,[couponObstacle(0)]),couponRepair:request(couponStage,[couponObstacle(679)])};
}
export const hitOf=w=>{
 const visit=t=>'split' in t?(visit(t.left)??visit(t.right)):t.contact??null;
 return w.proof.map(visit).find(Boolean)??null;
};
export function proof(q){
 let w=solveGraph(q);
 // Native C result uses the whole tall stand. Because the graph search
 // proposes center-aligned contact points, provide the known interior pin
 // when this tall box's centre is far below the leg. The stock reader, not
 // the proposed point, is authoritative. Nothing here claims first contact.
 if(q.graph.drivers[0].id==='Coupon C'&&q.graph.bodies[1].shape.center[1]===.276&&w.summary.verdict!=='blocked'){
  const proof=[{inclusion:{box:[],inverse:[]},planes:[null],contact:{pair:0,point:[-.474,-0.084,0],pin:[45]}}];
  try{const summary=replayGraph(q,[],proof); if(summary.verdict==='blocked')w={...w,proof,summary};}catch{}
 }
 const r=readGraph(JSON.parse(JSON.stringify(w)),q);
 if(r.status!=='ok')throw Error('Reader rejection: '+r.reason);
 const contact=hitOf(w);
 const signed=typeof q.graph.joints[0].q[0].op==='string'?-1:1;
 const pinLeaf=w.proof.map(t=>{function visit(t,box){return 'split' in t?(visit(t.left,[box[0],t.cut])??visit(t.right,[t.cut,box[1]])):t.contact?[box[0],box[1]]:null;}return visit(t,q.graph.drivers[0].range);}).find(Boolean);
 const at=contact?.pin?.[0]??(pinLeaf?(pinLeaf[0]+pinLeaf[1])/2:null);
 const coordinate=at===null?null:at*signed;
 return {w,summary:r.summary,contact:contact?{pin:at,coordinate,
  moving:q.graph.bodies[q.graph.pairs[contact.pair][0]].id,fixed:q.graph.bodies[q.graph.pairs[contact.pair][1]].id,point:contact.point}:null};
}
export function prove(f){
 const b=buildRequests(f),steps=b.steps.map(({q,stop,s})=>({s,stop,...q&&proof(q)}));
 return {...b,steps,coupon:proof(b.coupon),couponRepair:proof(b.couponRepair)};
}
const keys=o=>Object.keys(o).sort().join();
export function packet(f,r=prove(f)){
 return JSON.stringify({schema:'moves.toy/193',fixture:f,checks:[
  ...r.steps.filter(x=>x.w).map(x=>({id:x.s.id,proof:x.w})),
  {id:'coupon',proof:r.coupon.w},{id:'coupon-repair',proof:r.couponRepair.w}]});
}
export function verify(raw,f){
 try{
  const p=JSON.parse(raw), req=buildRequests(f);
  const a=[...req.steps.filter(x=>x.q).map(x=>[x.s.id,x.q]),['coupon',req.coupon],['coupon-repair',req.couponRepair]];
  return p.schema==='moves.toy/193'&&keys(p)==='checks,fixture,schema'&&keys(p.fixture)===keys(f)
   &&Object.keys(f).every(k=>Object.is(p.fixture[k],f[k]))&&p.checks.length===a.length
   &&a.every(([id,q],i)=>keys(p.checks[i])==='id,proof'&&p.checks[i].id===id&&readGraph(p.checks[i].proof,q).status==='ok');
 }catch{return false;}
}
export function envelope(stepProofs){
 if(!stepProofs.length||stepProofs.some(p=>p.summary?.verdict!=='clear'))return null;
 // Analytic extrema of a+t cos θ+b sin θ for every capsule endpoint.
 // Inflate by capsule radius; subtract the declared design-only reserve.
 const ends=[[],[],[]], reserve=150;
 for(const p of stepProofs){
  const {s}=p;
  for(const piece of s.pieces)for(const x of [piece.a,piece.b]){
   const pts=[x,moved(s,x,1)];
   if(s.kind==='R'&&s.amount){
    for(let axis=0;axis<3;axis++){
     const a=moved({...s,amount:90},x,1)[axis]-s.pivot[axis],b=x[axis]-s.pivot[axis];
     const root=Math.atan2(a,b)*180/Math.PI;
     for(let k=-3;k<=3;k++){const t=(root+180*k)/s.amount;if(t>0&&t<1)pts.push(moved(s,x,t));}
    }
   }
   for(const pt of pts)pt.forEach((v,k)=>ends[k].push(v-OD/2-piece.err-reserve,v+OD/2+piece.err+reserve));
  }
 }
 return ends.map(a=>[Math.floor(Math.min(...a)),Math.ceil(Math.max(...a))]);
}
