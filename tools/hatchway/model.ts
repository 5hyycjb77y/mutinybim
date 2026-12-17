// SPDX-License-Identifier: Apache-2.0
// Synthetic review geometry. Lengths are metres, angles degrees. Z is up.
import type { Body3, GraphRequest, Joint3, Reading3, Scalar, Triple } from "../../packages/bim-lint/src/geometry/joint-graph-witness";
export type Fixture={trayMm:number; bollardMm:number; spring:"declared"|"cold"};
export const presets:Record<string,Fixture>={
  blocked:{trayMm:600,bollardMm:2100,spring:"declared"},
  clear:{trayMm:900,bollardMm:2100,spring:"declared"},
  unknown:{trayMm:690,bollardMm:2100,spring:"cold"}
};
export const valid=(f:Fixture)=>f&&Object.keys(f).sort().join()==="bollardMm,spring,trayMm"&&
 Number.isInteger(f.trayMm)&&f.trayMm>=540&&f.trayMm<=950&&Number.isInteger(f.bollardMm)&&f.bollardMm>=100&&f.bollardMm<=2300&&["declared","cold"].includes(f.spring);
const O:Triple=[0,0,0];
const num=(d:number):Scalar=>({d});
const mul=(a:Scalar,b:Scalar):Scalar=>({op:"*",a,b});
const sum=(a:Scalar,b:Scalar):Scalar=>({op:"+",a,b});
const diff=(a:Scalar,b:Scalar):Scalar=>({op:"-",a,b});
const r=(id:string,q:Scalar,at:Triple=O):Joint3=>({id,parent:-1,kind:"R",axis:1,at,q:[q]});
const p=(id:string,q:Scalar,at:Triple=O):Joint3=>({id,parent:-1,kind:"P",axis:2,at,q:[q]});
const b=(id:string,frame:number,center:Triple,half:Triple):Body3=>({id,frame,shape:{kind:"box",center,half}});
const reading=(id:string,value:Scalar,relation:Reading3["relation"],limit:number):Reading3=>({id,value,relation,limit});
const AREA=2.25;
const request=(joints:Joint3[],bodies:Body3[],pairs:[number,number][],lo:number,hi:number,rows:Reading3[]=[],maxDepth=12):GraphRequest=>({
  graph:{drivers:[{id:"opening",range:[lo,hi]}],joints,rows,bodies,pairs,excludeAdjacent:false,seed:[],constraints:[],maxDepth,maxLeaves:256},
  motion:{kind:"path",segments:[[[lo],[hi]]],tube:[0]}
});
const vent=(f:Fixture,lo:number,hi:number)=>{
 const a=num(0);
 return request([r("vent west",mul(-1,a)),r("vent east",a,[1.5,0,0])],
  [b("west leaf",0,[.375,0,0],[.375,.75,.016]),b("east leaf",1,[-.375,0,0],[.375,.75,.016]),
  b("cable tray",-1,[.35,0,f.trayMm/1000],[.033,.82,.024])],[[0,2],[1,2]],lo,hi);
};
const lid=(lo:number,hi:number)=>request([r("lid hinge",mul(-1,num(0)))],
  [b("roof access lid",0,[.45,0,.02],[.45,.45,.02]),
   // Square witness core (35mm square, wholly inside a round 50mm conduit).
   b("conduit core",-1,[.45,0,.60],[.0175,.6,.0175])],[[0,1]],lo,hi);
const vault=(f:Fixture,side:number)=>{
 const a=num(0), x=f.bollardMm/1000;
 return request([r("vault hinge",side===0?mul(-1,a):a,[side===0?0:1.8,0,0])],[
  b(side===0?"vault leaf A":"vault leaf B",0,[side===0?.45:-.45,0,0],[.45,.9,.018]),
  b("bollard outer envelope",-1,[x,.55,.425],[.1,.1,.475]),
  b("bollard inscribed core",-1,[x,.55,.008],[.0707,.0707,.008])],
  [[0,1]],0,90);
};
const vaultHit=(f:Fixture,side:number):GraphRequest=>{
 const g=vault(f,side), distance=side===0? f.bollardMm/1000:1.8-f.bollardMm/1000;
 const q=distance>0&&distance<.85?0:90;
 return {...g,graph:{...g.graph,pairs:[[0,2] as [number,number]]},motion:{kind:"path" as const,segments:[[[q],[q]]],tube:[0]}};
};
export function questions(f:Fixture){
 if(!valid(f))throw Error("Outside declared fixture");
 const angle=Math.atan2(f.trayMm,350)*180/Math.PI;
 const warm=f.spring==="declared";
 const down=warm?35:11, weight=68, lever=.375, drag=2; // invented direct net moment; no gas strut geometry solved
 const torque=diff(down, sum(mul(weight*lever,{op:"cos",a:num(0)}),drag));
 const force=request([],[],[],0,110,[reading("declared spring torque margin",torque,">=",0)]);
 const edgeForce=diff(mul(90,{op:"cos",a:num(0)}),22);
 const lift=request([],[],[],0,90,[reading("ideal lid lift at edge",edgeForce,"<=",130)]);
 const area=request([],[],[],90,110,[reading("declared geometric free area",mul(AREA,sum(1,{op:"cos",a:num(0)})),">=",1.45)]);
 const sequence:GraphRequest={graph:{
  ...request([],[],[],0,90).graph,drivers:[{id:"A",range:[0,90]},{id:"B",range:[0,90]}],
  rows:[reading("B waits until A parked",mul(diff(90,num(0)),num(1)),"<=",0.000001)]
 },motion:{kind:"path",segments:[[[0,0],[90,0]],[[90,0],[90,90]]],tube:[0,0]}};
 const travel=request([p("bollard shaft",num(0))],[],[],0,.9,[reading("declared extension",num(0),"<=",.900001)]);
 // A then B is a declared order; no guards or interlock hardware certified.
 return {vent:vent(f,0,110), ventClosed:vent(f,0,0),ventOpen:vent(f,110,110),
   ventPin:vent(f,angle,angle),lid:lid(0,90),lidClosed:lid(0,0),lidOpen:lid(90,90),lidPin:lid(53.13,53.13),
   vaultA:vault(f,0),vaultB:vault(f,1),vaultPinA:vaultHit(f,0),vaultPinB:vaultHit(f,1),
   force,area,lift,sequence,travel};
}
