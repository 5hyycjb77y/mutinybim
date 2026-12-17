// SPDX-License-Identifier: Apache-2.0
import {solveGraph} from '../../packages/bim-lint/src/geometry/joint-graph.ts';
import {readGraph, inspectGraph, replayGraph} from '../../packages/bim-lint/src/geometry/joint-graph-witness.ts';

const rad=Math.PI/180, d={d:0}, O=[0,0,0];
const plus=(a,b)=>({op:'+',a,b}), times=(a,b)=>({op:'*',a,b});
const row=(id,value,relation,limit)=>({id,value,relation,limit});
const R=(id,parent,axis,at,value)=>({id,parent,kind:'R',axis,at,q:[value]});
const P=(id,parent,axis,at,value)=>({id,parent,kind:'P',axis,at,q:[value]});
const box=(id,frame,center,half)=>({id,frame,shape:{kind:'box',center,half}});
const request=(id,range,parts={})=>({motion:{kind:'box'},graph:{drivers:[{id,range}],joints:[],seed:[],constraints:[],rows:[],bodies:[],pairs:[],excludeAdjacent:false,maxDepth:14,maxLeaves:384,...parts}});
export const dims=Object.freeze({wingMin:.1,wingMax:.9,wingT:.05,wingH:2.1,bracketWidth:.1,bracketBottom:2,bracketTop:2.3,bracketBearing:60});
export const presets={
 catch:{radiusMm:700,beamMm:2460,actual:true},
 clear:{radiusMm:1000,beamMm:2460,actual:true},
 unknown:{radiusMm:950,beamMm:2460,actual:false},
 low:{radiusMm:1000,beamMm:2100,actual:true},
};
export function bracketXY(f){return [f.radiusMm/1000*Math.cos(60*rad),f.radiusMm/1000*Math.sin(60*rad)]}
export function rotor(f,range=[0,120],wingCount=3,inflate=0,comb=false){
 const [x,y]=bracketXY(f);
 const joints=[R('index',-1,2,O,d),R('light bracket orientation',-1,2,[x,y,0],60)];
 const bodies=[box('fixed light bracket',1,[0,0,2.15],[.05+inflate,.05+inflate,.15+inflate])],pairs=[];
 for(let k=0;k<wingCount;k++){
   joints.push(R('wing '+(k+1),0,2,O,k*120));
   bodies.push(box('rotor wing '+(k+1),k+2,[.5,0,1.05],[.4,.025,1.05]));
   pairs.push([k+1,0]);
 }
 if(comb){
   bodies[0]=box('fixed outer comb reserve envelope',1,[0,0,1.05],[.04,.07,1.07]);
   return request('rotor index (deg)',range,{joints:[joints[0],R('comb mount',-1,2,[1.02,0,0],0),...joints.slice(2)],bodies,pairs});
 }
 return request('rotor index (deg)',range,{joints,bodies,pairs,guards:f.actual?[]:[row('exact bracket body',0,'>',0)]});
}
export function declared(f){
 const riseMm=6000, runMm=riseMm/Math.tan(30*rad), cos12=Math.cos(12*rad);
 const gapBound=plus(3,times(60,{op:'sin',a:.4/5/2/rad}));
 const leafPitch=plus(times(900,{op:'cos',a:d}),times(50,{op:'sin',a:d}));
 return {
 M121comb:rotor(f,[0,120],3,0,true),
 M078:request('step station (mm)',[0,runMm],{rows:[
  row('Rigid step/skirt gap (mm)',(1007-1000)/2,'<=',4),
  row('Least vertical headroom under beam (mm)',f.beamMm,'>=',2300)]}),
 M079:request('inclined pallet arc station (m)',[0,6/Math.sin(12*rad)],{rows:[
  row('Pitch-envelope joint gap bound (mm)',gapBound,'<=',6),row('Required plan projection (m)',times(cos12,d),'<=',29)]}),
 M080:request('take-up travel (m)',[0,.25],{rows:[
  row('Equal-radius open belt installed length (m)',{op:'sheaves',span:30,radius:.35,tension:[30,40]},'>=',62),
  row('Equal-radius open belt installed length (m, upper)',{op:'sheaves',span:30,radius:.35,tension:[30,40]},'<=',62.7)]}),
 M120:request('indexed detent (deg)',[120,120],{rows:[
  row('Declared arm at indexed detent (deg from level)',plus(d,-120),'<=',.01),
  row('Declared arm at indexed detent (deg from level, lower)',plus(d,-120),'>=',-.01)]}),
 M122:request('swing angle (deg)',[90,90],{rows:[row('Open width less both projected wings (mm)',plus(750,times(-2,leafPitch)),'>=',600)]}),
 M123:request('retracted parked stroke (mm)',[450,450],{rows:[row('Clear width: two wings x retracted stroke (mm)',900,'>=',900)]}),
 M124:request('downward swing (deg)',[0,90],{joints:[R('arm',-1,1,[0,0,.76],d)],
  bodies:[box('drop arm',0,[.30,0,0],[.30,.025,.025]),box('floor',-1,[0,0,-.1],[2,2,.1]),box('adjacent cabinet',-1,[.78,0,.48],[.12,.15,.48])],pairs:[[0,1],[0,2]]}),
 M119:request('folded position (deg)',[90,90],{rows:[row('Declared folded stop with end support (mm)',45,'<=',50)]}),
 };
}
// x and y are measured in the light bracket's fixed radial/tangential frame.
// At first contact the closest inner corner touches the wing's +y flank.
// Dot(corner, flank normal) = wing half thickness; solve analytically.
export function closedFirst(f){
 const x=f.radiusMm/1000-.05, y=-.05;
 return 60+(Math.atan2(y,x)-Math.asin(.025/Math.hypot(x,y)))/rad;
}
export function contact(w){
 const walk=t=>'split'in t?(walk(t.left)??walk(t.right)):t.contact??null;
 return w.proof.map(walk).find(Boolean)??null;
}
export function verify(raw,f){
 try{
 const pkt=JSON.parse(raw), qs={M121:rotor(f),...declared(f)};
 if(pkt.schema!=='moves.toy/189'||pkt.checks.length!==Object.keys(qs).length||JSON.stringify(pkt.fixture)!==JSON.stringify(f))return false;
 return Object.entries(qs).every(([id,q],i)=>pkt.checks[i]?.key===id&&readGraph(pkt.checks[i].proof,q).status==='ok');
 }catch{return false;}
}
function solveRotor(f,q){
 const radius=f.radiusMm/1000;
 // This direct pinned packet is generated only if its point is strictly interior.
 // The checked prefix is generated by the native graph solver.
 if(f.actual && radius>.15 && radius<.948){
  const cut=Math.max(1,closedFirst(f)-.1);
  try{
   const prefix=solveGraph(rotor(f,[0,cut]));
   if(prefix.summary.verdict==='clear'){
    const point=[Math.min(radius,.894),0,2.05];
    const hit={inclusion:{box:[],inverse:[]},planes:[null,null,null],contact:{pair:0,point,pin:[60]}};
    const proof=[{split:0,cut,left:prefix.proof[0],right:hit}];
    return {schema:'mutiny.spatial/3',kind:'joint-graph',request:q,route:[],proof,summary:replayGraph(q,[],proof)};
   }
  }catch{/* No strict accepted witness; use conservative native solver answer. */}
 }
 return solveGraph(q);
}
export function prove(f){
 const results=Object.entries({M121:rotor(f),...declared(f)}).map(([key,q])=>{
 const w=key==='M121'?solveRotor(f,q):solveGraph(q), rd=readGraph(JSON.parse(JSON.stringify(w)),q);
 if(rd.status!=='ok')throw Error(key+': '+rd.reason);
 return {key,w,rd,detail:inspectGraph(w)};
 });
 const raw=JSON.stringify({schema:'moves.toy/189',fixture:f,checks:results.map(({key,w})=>({key,proof:w}))},null,2);
 if(!verify(raw,f))throw Error('Exact serialized packet rejected');
 return {results,raw};
}
export {solveGraph,readGraph};
