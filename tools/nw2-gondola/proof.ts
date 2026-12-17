// SPDX-License-Identifier: Apache-2.0
import { paveTier, tierPoseAt } from "../../packages/bim-lint/src/geometry/tier-pave";
import { checkTierWitness, type TierFixture, type TierJoint, type TierObstacle } from "../../packages/bim-lint/src/geometry/tier-pave-witness";
export { paveTier, checkTierWitness, tierPoseAt };
type V = [number, number, number];
const direct = (driver: number, factor=1) => ({kind:"direct" as const, driver, factor});
const J=(id:string,parent:number,kind:TierJoint["kind"],axis:TierJoint["axis"],at:V,offset=0,terms:TierJoint["terms"]=[])=>({id,parent,kind,axis,at,offset,terms});
// The roof car parks 9 m in from the north and east facades (outer parapet faces at x = y = 9.3 m).
// C-17 is a full-height north-facade fin 1.6 m in from the corner, carried 4 m above the parapet as part of the crown.
// It is checked from the parapet top (+1.2 m; the cradle's soffit never goes below +2.28 m) to its top at +5.2 m.
export const FIN:TierObstacle={id:"Crown fin C-17",min:[7.55,9.3,1.2],max:[7.85,9.9,5.2]};
export const OBSTACLES:TierObstacle[]=[FIN,
 {id:"East parapet", min:[8.7,-33,0],max:[9.3,8.7,1.2]},
 {id:"North parapet", min:[-33,8.7,0],max:[9.3,9.3,1.2]},
 {id:"Plant screen", min:[-10,-14,0],max:[-6,-9,2.3]},
];
// The 6 m cradle hangs square to the boom (parallel to the facade it serves) and turns with the slew. It is declared
// as three abutting 2 m sections, the same solid, so the tier's world-axis bounds stay tight while it rotates.
// The leading-end witness is a small box inside the leading outer corner: its centre entering C-17 certifies contact.
export const CRADLE_SECTIONS=[0,-2,2];
export const WITNESS:V=[.38,2.93,0];
export const angles:[number,number]=[0,90];
export const presets={
 low:{luff:15,payout:1.2,depth:14},
 high:{luff:38,payout:1.2,depth:14},
 unresolved:{luff:22,payout:1.2,depth:0},
};
export type Settings={luff:number,payout:number,depth:number};
export function crown(s:Settings,slew:[number,number]=angles):TierFixture {
 const [centre,...rest]=CRADLE_SECTIONS.map((y,i)=>({id:i?"Cradle section "+(y<0?"trailing ":"leading ")+Math.abs(y).toFixed(1)+" m":"Cradle centre section",frame:4,center:[0,y,0] as V,half:[.45,1,.6] as V}));
 return {drivers:[{id:"slew",unit:"deg",range:slew},{id:"luff",unit:"deg",range:[s.luff,s.luff]},{id:"payout",unit:"m",range:[s.payout,s.payout]}],
 joints:[J("Roof car parked",-1,"P",0,[0,0,3]),J("Slew",0,"R",2,[0,0,0],0,[direct(0)]),J("Luff",1,"R",1,[0,0,0],0,[direct(1,-1)]),
 J("Ideal rigid hanger",2,"plumb",2,[12,0,0],0,[{kind:"rope",driver:2,parts:1}]),
 J("Cradle rotator, held square to the boom",3,"R",2,[0,0,0],0,[direct(0)])],
 bodies:[centre!,
 {id:"Cradle leading-end witness",frame:4,center:WITNESS,half:[.05,.05,.5]},
 ...rest,
 {id:"Boom",frame:2,center:[6,0,0],half:[6,.11,.11]}],
 obstacles:OBSTACLES,requirements:[],maxDepth:s.depth,maxLeaves:1024};
}
export const DAVIT_OBSTACLE:TierObstacle={id:"Podium finial",min:[.95,.95,-.15],max:[1.1,1.1,.15]};
export function davit(slew:[number,number]=[0,180]):TierFixture{
 return {drivers:[{id:"slew",unit:"deg",range:slew}],joints:[J("Davit",-1,"R",2,[0,0,0],0,[direct(0)])],
 bodies:[{id:"Davit arm",frame:0,center:[.9,0,0],half:[.9,.07,.1]},{id:"Davit witness pin",frame:0,center:[1.45,0,0],half:[.01,.01,.01]}],
 obstacles:[DAVIT_OBSTACLE],requirements:[],maxDepth:12,maxLeaves:1024};
}
export function monorail():TierFixture{
 return {drivers:[{id:"track angle",unit:"deg",range:[0,90]}],
 joints:[J("Track",-1,"R",2,[0,0,3.8],0,[direct(0)]),J("Suspension",0,"plumb",2,[8,0,0],.55)],
 bodies:[{id:"Cradle",frame:1,center:[0,0,0],half:[1.2,.4,.5]}],
 obstacles:[{id:"Soffit",min:[-2,-2,4],max:[10,10,4.5]}],
 requirements:[{id:"Soffit gap >= 0.150 m",measure:{kind:"position",frame:1,point:[0,0,.5],axis:2},relation:"<=",limit:3.85}],
 maxDepth:10,maxLeaves:256};
}
export function pantograph():TierFixture{
 return {drivers:[{id:"opening q",unit:"deg",range:[25,40]}],
 joints:[J("Car",-1,"P",0,[0,0,2.4]),J("Outer",0,"R",1,[0,0,0],0,[direct(0,-1)]),
 J("Inner",1,"R",1,[2.25,0,0],0,[direct(0,2)]),J("Plumb",2,"plumb",2,[2.25,0,0],.2)],
 bodies:[{id:"Gondola",frame:3,center:[0,0,0],half:[.22,.6,.45]}],
 obstacles:[{id:"Setback lip",min:[2.8,-1,.4],max:[3.0,1,1.2]}],
 requirements:[{id:"Gondola reaches 3 m",measure:{kind:"position",frame:3,point:[0,0,0],axis:0},relation:">=",limit:3}],
 maxDepth:10,maxLeaves:256};
}
export function tilt(lagM:number) { return Math.atan(Math.abs(lagM)/6)*180/Math.PI; }
export function socketGap(ds:number[],end=36) {
 if(ds[0]!==0 || ds.at(-1)!==end || ds.some((v,i)=>!Number.isFinite(v)|| (i>0 && v<=ds[i-1]!))) return null;
 return Math.max(...ds.slice(1).map((v,i)=>v-ds[i]!));
}
export function solve(s:Settings) {
 const fixture=crown(s); const answer=paveTier(fixture);
 const receipt=answer.witness;
 return {fixture,answer,receipt,reader:checkTierWitness(receipt,fixture)};
}
