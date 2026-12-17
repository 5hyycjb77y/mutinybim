// SPDX-License-Identifier: Apache-2.0
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkChainMove, type ChainMove } from "../../packages/bim-lint/src/move-chain";
import { fourBar } from "../../packages/bim-lint/src/geometry/chain-templates";
import { checkWitness } from "../../packages/bim-lint/src/geometry/moves-answer";
const deg=Math.PI/180;
const dimensions={ground:1680,crank:150,coupler:1680,rocker:150};
export const armMm=dimensions.crank;
const template=fourBar(dimensions,45);
export type Inputs={shaftMm:number;outer:boolean;worn:boolean;stretch:boolean};
export const presets:Record<string,Inputs>={
 Clear:{shaftMm:209,outer:false,worn:false,stretch:false},
 Blocked:{shaftMm:159,outer:false,worn:false,stretch:false},
 "Not proven":{shaftMm:159,outer:true,worn:false,stretch:false},
};
const el=(id:string,kind:string,data:object)=>({id,kind,version:1,authoredRev:{},...data} as BimElement);
export function position(bladeDeg:number){return {x:armMm*Math.cos((bladeDeg+45)*deg),y:armMm*Math.sin((bladeDeg+45)*deg)}}
export function issue(input:Inputs){
 const items:BimElement[]=[el("study-level","level",{name:"Study",elevationMm:0})];
 const part=(id:string,length:number,width:number,x:number,y:number,a:number,z:number,centered=false)=>{
  items.push(el(id+"-type","part_type",{definition:{familyName:"Plant Room",typeName:id,category:"generic",typeParams:[],typeValues:{},instanceParams:[],geometry:[{kind:"box",center:[centered?0:length/2,0,0],size:[length,width,24]}],symbol:[],connectors:[],tagFields:[],source:{kind:"builtin",libraryVersion:"1"}}}),
   el(id,"part",{typeId:id+"-type",levelId:"study-level",position:{x,y},offsetMm:z,rotationDeg:a,values:{},mark:id}));
 };
 const p=position(0);
 part("lower-crank",150,8,0,0,45,200);
 part("upper-crank",150,8,1680,0,45,200);
 part("link-bar",1680,8,p.x,p.y,0,0);
 // The exact 20 mm square parked journal lug on the 20 mm round shaft is the collision body.
 if(!input.outer)part("jackshaft-journal",20,20,840,input.shaftMm,0,0,true);
 const model:ModelState={modelId:"nw2-plant-room",revision:1 as ModelState["revision"],connections:[],settings:DEFAULT_SETTINGS,elements:Object.fromEntries(items.map(v=>[v.id,v]))};
 const motion:ChainMove={kind:"chain",chain:template.chain,start:template.start,frame:{originMm:[0,0,0],plane:"xy"},from:45,to:135,links:{crank:"lower-crank",rocker:"upper-crank",coupler:"link-bar"}};
 const result=checkChainMove(model,motion,input.outer?[{id:"jackshaft-extents-only",bound:{min:{x:830,y:input.shaftMm-10,z:-12},max:{x:850,y:input.shaftMm+10,z:12}}}]:[]);
 const w=result.proof.witness;
 const bytes=JSON.stringify(w);
 return {result,bytes,reader:checkWitness(JSON.parse(bytes))};
}
export function fanReadings(input:Inputs){
 const belt=(c:number)=>{const d=75,r=75,R=150,a=Math.asin(d/c);return 2*Math.sqrt(c*c-d*d)+(Math.PI-2*a)*r+(Math.PI+2*a)*R};
 const min=belt(570),max=belt(630),actual=input.stretch?max+18:belt(600);
 return {
  pitchClearance:500-(input.worn?498:494),beltWrap:180-2*Math.asin(75/570)/deg,
  beltLength:actual,min,max,fanRpm:900,overlap:255-240,openFree:100*(2000-8*12-100)/2000,
  impellerGap:(644-630)/2,turbineGap:150-142
 };
}
