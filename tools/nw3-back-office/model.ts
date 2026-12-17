// SPDX-License-Identifier: Apache-2.0
import {paveTier} from "../../packages/bim-lint/src/geometry/tier-pave";
import {checkTierWitness,type TierFixture} from "../../packages/bim-lint/src/geometry/tier-pave-witness";
export const size={width:1.6,depth:.8,thickness:.025,hinge:.72,lift:.0175,shelfDepth:.25,shelfBottom:.97,shelfThickness:.03,shelfWidth:2.2};
export const presets={clash:{gap:.10,broken:false},repair:{gap:.40,broken:false},boundary:{gap:.176,broken:false}};
export type Settings=typeof presets.clash;
export function tableFixture(s:Settings,range:[number,number]=[0,90]):TierFixture {
 const a=size,n=32;
 return {drivers:[{id:"top flip",unit:"deg",range}],joints:[{id:"top hinge",parent:-1,at:[0,s.gap+a.depth/2,a.hinge],kind:"R",axis:0,offset:0,terms:[{kind:"direct",driver:0,factor:-1}]}],
 bodies:Array.from({length:n},(_,i)=>({id:"top-slice-"+i,frame:0,center:[0,a.depth*((i+.5)/n-.5),a.lift],half:[a.width/2,a.depth/(2*n),a.thickness/2]})),
 obstacles:[{id:"wall shelf",min:[-a.shelfWidth/2,0,a.shelfBottom],max:[a.shelfWidth/2,a.shelfDepth,a.shelfBottom+a.shelfThickness]}],
 requirements:[],maxDepth:12,maxLeaves:150};
}
export const run=(s:Settings)=>Object.fromEntries(Object.entries({table:tableFixture(s),flat:tableFixture(s,[0,0]),vertical:tableFixture(s,[90,90])}).map(([k,fixture])=>{const answer=paveTier(fixture);return [k,{answer,reader:checkTierWitness(answer.witness,fixture)}]}));
export function drawerState(broken:boolean,requestSecond:boolean) {
 const open=requestSecond&&broken?2:1;
 const mass=55+4*24,moment=55*.14+24*((4-open)*.10-open*.45);
 return {open,accepted:open===2,reserveMM:1000*moment/mass,marginNm:moment*9.81,tips:moment<0};
}
const row=(id:string,title:string,met:boolean|null,value:string,detail:string)=>({id,title,status:met===null?"not proven":met?"met":"short",value,detail});
export function rowsFor(s:Settings,second=true) {
 const d=drawerState(s.broken,second), rail=(1.5-1)/1.5, leafClear=.56/2-Math.hypot(.25,.0125);
 return [
 row("M286","Second drawer refused; COM behind front foot",!d.tips&&!d.accepted,d.open+" open · "+d.reserveMM.toFixed(1)+" mm (≥ 0)","Declared interlock and static rigid-bank longitudinal moment. No dynamics, anchors or rating."),
 row("M293","Gear sync; leaf sweep clears parked halves",leafClear>0,"0 mm mismatch · "+Math.round(1000*leafClear)+" mm (> 0)","Equal opposed 280 mm slides. After they stop, each half-leaf fits its conservative radius in the 560 mm pocket. Not a concurrent motion proof."),
 row("M294","Rail overlap at full extension",rail>=.3,(100*rail).toFixed(1)+"% ≥ 30%","Declared 1,500 mm engagement less 1,000 mm stroke; no deflection or retention."),
 row("M297","Worktop level; gas-spring reserve",null,"Unknown force reserve","Matched ideal X-frames level by symmetry. No declared spring curve or leverage proof."),
 row("M282","Wooden-runner plan drawer stroke",true,"450 mm within 500 mm guide","Declared 1:1 at stop, 50 mm guide overlap. No friction or load prediction."),
 row("M283","Ball-bearing drawer clears cabinet front",true,"50 mm > 0","550 mm declared stroke moves a 500 mm drawer rear edge beyond the fixed front."),
 row("M284","Undermount clearance and soft-close trigger",true,"50 mm > 0 · last 50 mm","600 mm travel, 550 mm body. Declared engagement at 0–50 mm from shut; no force proof."),
 row("M287","Slide then tilt past fixed modesty panel",true,"40 mm > 0","Declared 400 mm extension puts pivot 250 mm ahead; a 210 mm radius encloses the tilting tray."),
 row("M292","Tea table gate-leg and drop-leaf clearance",null,"Illustrated staged motion","The census covers crossed axes against a slab; this scene does not issue another continuous proof."),
 ];
}
