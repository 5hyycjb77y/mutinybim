// SPDX-License-Identifier: Apache-2.0
import {solveGraph} from '../../packages/bim-lint/src/geometry/joint-graph.ts';
import {readGraph,inspectGraph} from '../../packages/bim-lint/src/geometry/joint-graph-witness.ts';
import {checkSpatialLoop} from '../../packages/bim-lint/src/geometry/spatial-loop.ts';
import {checkSpatialLoopWitness} from '../../packages/bim-lint/src/geometry/spatial-loop-witness.ts';
export {readGraph,checkSpatialLoopWitness};
const O=[0,0,0],D={d:0};
const row=(id,value,relation,limit)=>({id,value,relation,limit});
const j=(kind,id,parent,axis,at,q)=>({kind,id,parent,axis,at,q:[q]});
const box=(id,frame,center,half)=>({id,frame,shape:{kind:'box',center,half}});
const request=(id,range,g)=>({motion:{kind:'box'},graph:{drivers:[{id,range}],joints:[],bodies:[],pairs:[],guards:[],rows:[],seed:[],constraints:[],excludeAdjacent:false,maxDepth:12,maxLeaves:128,...g}});
export const presets={
 catch:{radiusMm:13600,exact:true,finMm:300,foldDeg:13},
 clear:{radiusMm:13300,exact:true,finMm:300,foldDeg:13},
 unknown:{radiusMm:13600,exact:false,finMm:300,foldDeg:13},
};
export const geom={parkDeg:-15, column:[14.1,0,.25],columnHalf:[.3,.3,2.25],planterHalf:[.3,.6,.25],inner:[8,8.5],floorOuter:13.5};
export function ringRequest(f,range=[0,30],reserve=0){
 return request('ring turns (deg)',range,{
  joints:[j('R','parked datum',-1,2,O,geom.parkDeg),j('R','ring',0,2,O,D)],
  bodies:[box('planter',1,[f.radiusMm/1000,0,.25],geom.planterHalf),
   box('column',-1,geom.column,geom.columnHalf.map(i=>i+reserve))],pairs:[[0,1]],
  guards:f.exact?[]:[row('column-bounds-present',0,'>',0)],
 });
}
export function origami(f){
 // Existing positive Miura branch (ideal, zero-thickness hinged panels).
 return {model:{kind:'origami',panel:1.5,edge:1.5,sector:60},drivers:[[1,f.foldDeg]],limits:[0,.3],depth:7};
}
export function graphRequests(f){
 const fin=f.finMm/1000;
 return {
 'M182.clearance':ringRequest(f),
 // Equal-radius no-slip ideal speed converted with the closed-form circumference.
 // The declared value is exactly one turn per hour by construction, not measured speed.
 'M182.drive':request('ring phase (deg)',[0,30],{rows:[
  row('declared turns per hour',1,'>=',1),row('declared turns per hour upper',1,'<=',1),
  row('ring/core radial joint (m)',.5,'>=',.45),row('ring/core radial joint upper (m)',.5,'<=',.55)]}),
 // The slab barrier is the fin plus a 50mm envelope. This scoped track is
 // normal-separated whenever the panel traverses the representative fin.
 'M183.fin':request('screen travel (m)',[0,3],{
  joints:[j('P','screen frame',-1,1,[16,-1.5,1.5],D)],
  bodies:[box('screen',0,O,[.04,1.5,1.5]),
   box('fin and 50 mm reserve',-1,[15.5+fin/2,0,1.5],[fin/2+.05,.12,1.5])],
  pairs:[[0,1]],
  rows:[row('panel/fin normal gap (m)',.46-fin,'>=',.05),row('declared open fraction',.5,'>=',.5)]}),
 'M186.moat':request('declared bearing reach (m)',[-.4,.4],{rows:[
  row('positive translation capacity (m)',D,'<=',.45),row('negative translation capacity (m)',D,'>=',-.45)]}),
 };
}
export function graphRead(key,request){
 const w=solveGraph(request),rd=readGraph(JSON.parse(JSON.stringify(w)),request);
 if(rd.status!=='ok')throw Error(key+': '+rd.reason);
 return {key,w,rd,detail:inspectGraph(w)};
}
export function prove(f){
 const results=Object.entries(graphRequests(f)).map(([key,q])=>graphRead(key,q));
 const fold=checkSpatialLoop(origami(f)), rd=checkSpatialLoopWitness(JSON.parse(JSON.stringify(fold.witness)));
 if(!rd.ok)throw Error('Fold reader refused: '+rd.fault);
 return {results,fold};
}
export function contact(w){
 const visit=t=>'split' in t?(visit(t.left)??visit(t.right)):t.contact??null;
 return w.proof.map(visit).find(Boolean)??null;
}
export function packet(f,p=prove(f)){
 return JSON.stringify({schema:'moves.toy/190',fixture:f,checks:[...p.results.map(z=>({key:z.key,proof:z.w})),{key:'M184.fold',proof:p.fold.witness}]},null,2);
}
export function verify(raw,f){
 try{
 const pkt=JSON.parse(raw), keys=Object.keys(f), req=Object.entries(graphRequests(f));
 if(pkt.schema!=='moves.toy/190'||Object.keys(pkt.fixture).length!==keys.length||keys.some(k=>f[k]!==pkt.fixture[k])||pkt.checks.length!==req.length+1)return false;
 if(!req.every(([k,q],i)=>pkt.checks[i].key===k&&readGraph(pkt.checks[i].proof,q).status==='ok'))return false;
 const {key,proof}=pkt.checks.at(-1),{model,drivers,depth,limits}=origami(f), t=proof.travel;
 return key==='M184.fold'&&JSON.stringify([t.model,t.drivers,t.depth,proof.obstacles.row.limits])===JSON.stringify([model,drivers,depth,limits])&&checkSpatialLoopWitness(proof).ok;
 }catch{return false;}
}
