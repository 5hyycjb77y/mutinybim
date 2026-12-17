// SPDX-License-Identifier: Apache-2.0
// Coordinates are metres, z-up. These are authored fixture declarations only.
// Both proof engines are the unmodified pinned Moves graph solver and reader.
import {solveGraph} from '../../packages/bim-lint/src/geometry/joint-graph.ts';
import {readGraph,inspectGraph,graphDrawing,replayGraph} from '../../packages/bim-lint/src/geometry/joint-graph-witness.ts';

const d={d:0}, o=[0,0,0], add=(a,b)=>({op:'+',a,b}), mul=(a,b)=>({op:'*',a,b});
const r=(id,parent,axis,at,q)=>({id,parent,kind:'R',axis,at,q:[q]});
const p=(id,parent,axis,at,q)=>({id,parent,kind:'P',axis,at,q:[q]});
const box=(id,frame,center,half)=>({id,frame,shape:{kind:'box',center,half}});
const row=(id,value,relation,limit)=>({id,value,relation,limit});
const request=(id,i,g={})=>({motion:{kind:'box'},graph:{
  drivers:[{id,range:i}],joints:[],seed:[],constraints:[],rows:[],bodies:[],pairs:[],excludeAdjacent:false,
  maxDepth:12,maxLeaves:128,...g
}});
export const presets={
  catch:{scoreTop:6.15,lagMm:26,foldMm:170,travelPct:100,deflation:100,roofGeometry:true},
  clear:{scoreTop:4.35,lagMm:26,foldMm:170,travelPct:100,deflation:100,roofGeometry:true},
  high:{scoreTop:10.75,lagMm:26,foldMm:170,travelPct:100,deflation:100,roofGeometry:true},
  unknown:{scoreTop:6.15,lagMm:26,foldMm:170,travelPct:100,deflation:100,roofGeometry:false},
};
export const iris={pivot:[6,0,12],tilt:12,tip:[-4.6,-4.30,-6.14],tipHalf:[.65,.30,.22],scoreAt:[.35,0],scoreHalf:[2,2,1.5]};
export function irisRequest(f,range=[0,70],one=null){
  // Rotations have the same order in proof and preview: azimuth → inclined
  // mount → hinge. The 8 members are solid tip caps; decorative shingles are not certified.
  const joints=[],bodies=[box('scoreboard',-1,[...iris.scoreAt,f.scoreTop-1.5],iris.scoreHalf)],pairs=[];
  for(let i=0;i<8;i++){
    if(one!==null&&one!==i)continue;
    const j=joints.length;
    joints.push(r('datum-'+i,-1,2,o,i*45),r('seat-'+i,j,1,iris.pivot,iris.tilt),r('petal-'+i,j+1,0,o,d));
    bodies.push(box('petal '+(i+1)+' tip',j+2,iris.tip,iris.tipHalf));
    pairs.push([bodies.length-1,0]);
  }
  // Certify a missing-body scope by stopping at an explicit guard, never by
  // deleting the scoreboard and pretending the empty pair list is Clear.
  return request('petal-stroke-deg',range,{joints,bodies,pairs,
    guards:f.roofGeometry?[]:[row('scoreboard-bounds-present',0,'>',0)],maxLeaves:256,maxDepth:12});
}
export const coupon={armCenter:[20,0,1.5],armHalf:[20,1.5,.35],mastCenter:[0,29,1.5],mastHalf:[.6,.6,2]};
export function velodrome(range=[0,150]){
 return request('segment-turn-deg',range,{joints:[r('single segment',-1,2,o,d)],
  bodies:[box('radial segment',0,coupon.armCenter,coupon.armHalf),box('floodlight mast',-1,coupon.mastCenter,coupon.mastHalf)],pairs:[[0,1]]});
}
export function declarative(f){
 const left=p('west leaf',-1,0,[-30,0,45],mul(-1,d)), right=p('east leaf',-1,0,[30,0,45.9],d);
 return {
  'M167.rails':request('travel-per-leaf-m',[0,60],{joints:[left,right],bodies:[
    box('west leaf',0,o,[31,41,.30]),box('east leaf',1,o,[31,41,.30]),
    box('west tower',-1,[-124,0,44],[2,45,4]),box('east tower',-1,[124,0,44],[2,45,4])],
    pairs:[[0,2],[1,3]], rows:[row('closed seam z gap (m)',.30,'>',0),row('synchronised lateral skew (mm)',f.lagMm,'<=',50)]}),
  'M168.coupon':velodrome(),
  // Adjacent leaves on fixed separate elevation bands. This solves one
  // moving member against its PARKED neighbours, not multi-drive timing.
  'M168.nest':request('nest-turn-deg',[0,150],{joints:[r('turning segment',-1,2,o,d)],
    bodies:[box('turning segment',0,coupon.armCenter,coupon.armHalf),
      box('parked nesting band',-1,[0,0,2.4],[40,40,.35])],pairs:[[0,1]],
    rows:[row('declared band separation (m)',.20,'>',0)]}),
  'M169.folds':request('cable-pull-m',[0,15],{rows:[
    row('declared minimum fold radius (mm)',f.foldMm,'>=',150),row('drum capacity (m)',d,'<=',15)]}),
  'M170.stops':request('deployment-percent',[0,f.travelPct],{rows:
    [row('lowest pin angle (deg)',add(18,mul(.47,d)),'>=',15),
     row('highest pin angle (deg)',add(18,mul(.47,d)),'<=',70)]}),
  // This is deliberately a target-at-endpoint check, not a requirement that
  // the full opening is already present when deflation STARTS.
  'M172.end':request('end-deflation-percent',[f.deflation,f.deflation],{rows:[
    row('declared clear opening area (m²)',mul(.135,d),'>=',12)]}),
 };
}
export function solve(key,req){
 const w=solveGraph(req), rd=readGraph(JSON.parse(JSON.stringify(w)),req);
 if(rd.status!=='ok')throw new Error('Independent reader refused '+key+': '+rd.reason);
 return {key,w,rd,detail:inspectGraph(w)};
}
export const irisProof=f=>solve('M171.tip',irisRequest(f));
export function prove(f){
 return [irisProof(f),...Object.entries(declarative(f)).map(([k,q])=>solve(k,q))];
}
export function firstCoupon(tol=.05){
 const q=velodrome(); const candidate=solve('coupon',q);
 if(candidate.rd.summary.verdict!=='blocked')return {candidate,first:null};
 // Rectangle corner against mast SW corner, first contact approaching CCW.
 // Independent closed form: dot(P,V_radial_perp) = half width. The corner
 // used depends on the orientation; for approaching from the east it is SE.
 const x=coupon.mastCenter[0]+coupon.mastHalf[0];
 const y=coupon.mastCenter[1]-coupon.mastHalf[1];
 const theta=Math.atan2(y,x)-Math.asin(coupon.armHalf[1]/Math.hypot(x,y));
 const at=theta*180/Math.PI, lo=at-tol, hi=at+tol;
 const angle=hi*Math.PI/180,qHi=velodrome([hi,hi]);
 const pinWorld=[x-.003,y+.003,1.5];
 const contact={pair:0,point:[Math.cos(angle)*pinWorld[0]+Math.sin(angle)*pinWorld[1],
  -Math.sin(angle)*pinWorld[0]+Math.cos(angle)*pinWorld[1],pinWorld[2]],pin:[hi]};
 const leaf={inclusion:{box:[],inverse:[]},planes:[null],contact};
 const witness={schema:'mutiny.spatial/3',kind:'joint-graph',request:qHi,route:[],proof:[leaf],
  summary:replayGraph(qHi,[],[leaf])};
 const hiRead=readGraph(witness,qHi);
 return {candidate,witness,first:{closedFormDeg:at,lo,hi,verifiedBefore:solve('coupon prefix',velodrome([0,lo])).rd.summary.verdict,
  witnessedAt:hiRead.status==='ok'?hiRead.summary.verdict:hiRead.reason,
  minimumSeparationM:0,scope:'single rectangular representative segment versus one fixed square mast'}};
}
export function contact(w){
 const walk=t=>'split' in t?(walk(t.left)??walk(t.right)):t.contact??null;
 return w.proof.map(walk).find(Boolean)??null;
}
export function endpointMargin(f,deg){
 const q=irisRequest(f,[deg,deg]);
 q.graph.bodies[0].shape.half=q.graph.bodies[0].shape.half.map(x=>x+.300);
 // Disjoint from the 300 mm-expanded box is a sufficient Euclidean bound.
 return solve('endpoint with 300 mm reserve',q);
}
export {readGraph,graphDrawing};
