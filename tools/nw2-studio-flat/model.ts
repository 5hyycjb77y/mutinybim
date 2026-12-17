// SPDX-License-Identifier: Apache-2.0
import { paveTier } from "../../packages/bim-lint/src/geometry/tier-pave";
import { checkTierWitness, type TierFixture, type TierBody, type TierJoint } from "../../packages/bim-lint/src/geometry/tier-pave-witness";
type Range = [number, number];
type Vec = [number, number, number];
const turn = (id: string, at: Vec, axis: 0|1|2 = 1, factor = -1): TierJoint =>
  ({ id, parent:-1, at, kind:"R", axis, offset:0, terms:[{ kind:"direct", driver:0, factor }] });
const box = (id: string, frame: number, center: Vec, half: Vec): TierBody => ({id,frame,center,half});
const f = (id: string, range: Range, joints: TierJoint[], bodies: TierBody[] = [],
  obstacles: TierFixture["obstacles"] = [], requirements: TierFixture["requirements"] = [], unit: "deg"|"m"="deg"): TierFixture =>
  ({drivers:[{id,unit,range}],joints,bodies,obstacles,requirements,maxDepth:13,maxLeaves:256});
export const presets = {
  clash:{ x:1.3, h:1.8, budget:7, tired:false, late:false, desk:true },
  repair:{ x:1.91, h:1.8, budget:13, tired:false, late:false, desk:false },
  boundary:{ x:1.63, h:1.8, budget:8, tired:true, late:true, desk:false },
};
export type Settings = typeof presets.clash;
export function bedFixture(s: Settings, range: Range = [0,90]) {
  // The frame union consists of touching 100 mm slabs. All outer faces match one box.
  const bed = Array.from({length:20},(_,i)=>box("frame-"+i,0,[(2*i+1)/20,0,0],[.05,.8,.15]));
  return {...f("bed tilt",range,[turn("bed hinge",[0,0,.4])],bed,[{
    id:"pendant", min:[s.x-.2,-.2,s.h], max:[s.x+.2,.2,s.h+.24]
  }]),maxDepth:s.budget,maxLeaves:320};
}
export function bookcaseFixtures() {
  const a = {...turn("yaw",[0,0,0],2,1)};
  const fixed = {...a,offset:90,terms:[]};
  const rail:TierJoint = {id:"slide",parent:0,at:[0,0,0],kind:"P",axis:0,offset:0,terms:[{kind:"direct",driver:0,factor:1}]};
  const parkedRail={...rail,offset:.6,terms:[]};
  const leaf={...turn("fold",[.95,0,.4],0,1),parent:1};
  const bodies=[box("carcass",0,[.5,0,1.05],[.5,.175,1.05]),box("retained contents",0,[.55,.2,1.32],[.43,.08,.38])];
  const stops=[{id:"side wall",min:[1.19,-2,0],max:[1.34,3,2.6]},{id:"adjacent shelving",min:[-1.25,2.18,0],max:[-.8,2.48,2.1]}] as const;
  return [
    f("pivot", [0,90],[a],bodies,stops),
    f("slide", [0,.6],[fixed,rail],bodies.map(b=>({...b,frame:1})),stops,[],"m"),
    f("fold", [0,90],[fixed,parkedRail,leaf],[box("bookcase bed",2,[0,1,0],[.45,1,.11])],stops),
  ];
}
function requirement(id:string,frame:number,limit:number,relation:">="|"<="|">"=">="){return {id,measure:{kind:"joint",frame} as const,relation,limit}}
export function run(s:Settings) {
  const bed=bedFixture(s); const book=bookcaseFixtures();
  const lock=f("near level",[0,10],[{...turn("declared latch cam",[0,0,0]),offset:s.late?6:12}],[],[],[requirement("latched before 10°",0,1)]);
  const desk=f("simultaneous down",[0,0],[turn("bed",[0,0,.4])],[box("rear half",0,[1,-.4,0],[1,.4,.15]),box("desk-side half",0,[1,.7,0],[1,.1,.15]),box("front middle",0,[1,.3,0],[1,.3,.15])],
    s.desk?[{id:"down desk support",min:[.4,.6,.06],max:[1.6,.99,.72]}]:[{id:"stowed desk",min:[-.2,.6,.72],max:[-.04,1.8,1.4]}]);
  const linear=(id:string,offset:number):TierJoint=>({id,parent:-1,kind:"P",at:[0,0,0],axis:0,offset,terms:[{kind:"direct",driver:0,factor:1}]});
  const chair=f("declared recline gap",[.11,.11],[linear("gap",0)],[],[],[requirement("wall gap",0,.1)],"m");
  const lift=f("declared lift height",[.19,.19],[linear("lift",0)],[],[],[requirement("lift target",0,.18)],"m");
  const cases=[["bed",bed],["bed-clear-end-down",bedFixture(s,[0,0])],["bed-clear-end-stowed",bedFixture(s,[90,90])],
    ...book.map((v,i)=>["book-"+i,v]),["leg",lock],["desk",desk],["recliner",chair],["lift",lift]] as [string,TierFixture][];
  return Object.fromEntries(cases.map(([id, fixture]) => {const answer=paveTier(fixture);return [id,{answer,reader:checkTierWitness(answer.witness,fixture)}];}));
}
// Declared net spring/weight residual, not measured effort or solved spring sizing:
// torque θ = 2m*(60+22 cosθ) N·m, and tired cam release adds 30 cosθ N at the handle.
// Cosθ ∈ [0,1] for all of 0–90°, exactly reaching both bounds.
export const force = (s:Settings) => ([60,s.tired?112:82] as const);
