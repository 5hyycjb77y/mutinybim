// SPDX-License-Identifier: Apache-2.0
import {solveGraph} from '../../packages/bim-lint/src/geometry/joint-graph.ts';
import {readGraph,inspectGraph} from '../../packages/bim-lint/src/geometry/joint-graph-witness.ts';
const d={d:0};
const box=(id,frame,center,half)=>({id,frame,shape:{kind:'box',center,half}});
const row=(id,value,relation,limit)=>({id,value,relation,limit});
const mul=(a,b)=>({op:'*',a,b}), sub=(a,b)=>({op:'-',a,b}), div=(a,b)=>({op:'/',a,b});
const sin=a=>({op:'sin',a}), cos=a=>({op:'cos',a});
const req=(id,range,rest)=>({motion:{kind:'box'},graph:{drivers:[{id,range}],joints:[],seed:[],constraints:[],rows:[],bodies:[],pairs:[],excludeAdjacent:false,maxDepth:14,maxLeaves:96,...rest}});
export const D=Math.PI/180, pivot=[0,0,4], mainX=4.1, mainZ=6.87, depth=.15;
export const presets={
 catch:{mainLift:0,geometry:true,deck:8,telescope:8,mast:9,start:12},
 clear:{mainLift:2.3,geometry:true,deck:8,telescope:8,mast:9,start:12},
 tangent:{mainLift:Math.sqrt(36.04-4.025**2)-2.795,geometry:true,deck:8,telescope:8,mast:9,start:12},
 unknown:{mainLift:0,geometry:false,deck:8,telescope:8,mast:9,start:12},
 stress:{mainLift:2.3,geometry:true,deck:8.3,telescope:11,mast:9.25,start:9}
};
export function mainRequest(f,range=[0,70],expand=0){
 // Axis 1 is right-handed; negative joint degrees raise +X toward +Z.
 return req('upper boom elevation (degrees)',range,{joints:[{id:'knuckle',parent:-1,kind:'R',axis:1,at:pivot,q:[{op:'*',a:-1,b:d}]}],
  bodies:f.geometry?[box('upper boom',0,[3,0,0],[3,.2,.2]),box('sprinkler main',-1,[mainX,0,mainZ+f.mainLift],[.075+expand,5+expand,.075+expand])]:[],
  pairs:f.geometry?[[0,1]]:[],guards:f.geometry?[]:[row('sprinkler main bounds loaded',0,'>',0)]});
}
const span=2.02, travelEnd=72*D, loadKN=5;
export function measures(f){
 return {deckGap:(9.35-f.deck-1)*1000,reach:(8+f.telescope)*Math.cos(50*D),mastGap:(10.24-f.mast-1)*1000,
    height:(span*(Math.sin(travelEnd)-Math.sin(f.start*D)))*1000,
    force:loadKN/Math.tan(f.start*D)};
}
export function requests(f){
 return {'M089':mainRequest(f),
 M087:req('full extension',[1,1],{rows:[row('Guardrail beneath duct (mm)',mul(1000,sub(sub(9.35,f.deck),1)),'>=',300)]}),
 M088:req('full extension',[1,1],{rows:[row('Horizontal tip reach (m)',mul({op:'+',a:8,b:f.telescope},cos(50)),'<=',12)]}),
 M090:req('full extension',[1,1],{rows:[row('Guardrail beneath fitting (mm)',mul(1000,sub(sub(10.24,f.mast),1)),'>=',200)]}),
 M086:req('stroke endpoints',[1,1],{rows:[row('Table rise (mm)',mul(span*1000,sub(sin(72),sin(f.start))),'>=',1500),
    row('Ideal starting actuator force (kN)',div(mul(loadKN,cos(f.start)),sin(f.start)),'<=',30)]})};
}
export function prove(q){const w=solveGraph(q),r=readGraph(JSON.parse(JSON.stringify(w)),q);if(r.status!=='ok')throw Error(r.reason);return {w,r,detail:inspectGraph(w)};}
export function proof(f){return Object.entries(requests(f)).map(([key,q])=>({key,...prove(q)}));}
export function packet(f,checks=proof(f)){return JSON.stringify({schema:'moves.toy/187',fixture:f,checks:checks.map(({key,w})=>({key,proof:w}))},null,2);}
export function readPacket(raw,f){
 try{
 const p=JSON.parse(raw),qs=Object.entries(requests(f));
 return p.schema==='moves.toy/187'&&Object.keys(p.fixture).length===Object.keys(f).length&&Object.keys(f).every(k=>p.fixture[k]===f[k])&&p.checks.length===qs.length&&qs.every(([id,q],i)=>p.checks[i].key===id&&readGraph(p.checks[i].proof,q).status==='ok');
 }catch{return false;}
}
export function contact(w){
 const walk=t=>'split' in t?(walk(t.left)??walk(t.right)):t.contact??null;
 return w.proof.map(walk).find(Boolean)??null;
}
export function closedForm(f){
 // The rising long face first reaches the lower/outboard obstacle corner.
 // This formula is scoped to the witnessed fixture, where the foot lies
 // strictly inside the boom length and vertical overlap is present.
 const x=mainX+.075,z=mainZ+f.mainLift-pivot[2]-.075;
 return (Math.atan2(z,x)-Math.asin(.2/Math.hypot(x,z)))/D;
}
export {readGraph};
