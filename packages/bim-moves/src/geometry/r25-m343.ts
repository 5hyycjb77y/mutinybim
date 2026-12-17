// SPDX-License-Identifier: Apache-2.0
/**
 * A single preloaded sprag between circular races. Quasistatic planar model:
 * rigid convex hull of two circular lobes (arcs joined by external tangents),
 * Coulomb contacts, pure torsion couple from a co-rotating cage, no other load.
 * Same two race directions as fixedSpragConeControl, NOT a fixed strut: the
 * inner contact migrates over twice the cage angle on the reverse leg.
 *
 * In the cage frame I=(50,0), O=65(c,s). Mid-race pose: c=255/257,
 * s=32/257 from tan(delta/2)=1/16. For positive inner traction F the torque
 * about O is -F(65c-50): it closes the inner gap. Clockwise spring couple
 * -P assists. Taking moments about O gives Ni=[P+(65c-50)F]/(65s).
 * Project (Ni,F) onto the outer normal and tangent for outer reactions.
 *
 * A decreasing drive load unloads from +D/50 to the inner negative cone
 * edge F=-a Ni. Normal positivity and both outer cone inequalities persist
 * by affinity in F. For imposed counter-rotation, F=-k Ni with 0<k<a.
 * At either edge, Ni=P/[65s+coefficient*(65c-50)]. Thus breakaway drag
 * dominates kinetic drag. Each reported quantity is affine or a ratio of
 * multi-affine polynomials with positive denominator in independent material
 * bands: fix all but one coordinate, then extrema occur at its two endpoints.
 * No time stepping. Angular invariance follows from circular symmetry.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { add, mul, neg, pt, recip, scale, sub, type I } from "./interval";
import type { GraphRequest, Scalar } from "./joint-graph-witness";

export interface SpragInput {
  outerLobeMm:number; preloadRad:number; springNmmRad:I;
  innerStatic:I; innerKinetic:I; outerStatic:I;
  driveNmm:number; dragCapNmm:number; cageTravelDeg:number;
}
const met:SpragInput={
  outerLobeMm:4,preloadRad:.1,springNmmRad:[140,160],
  innerStatic:[.6,.65],innerKinetic:[.12,.16],outerStatic:[.92,.96],
  driveNmm:250,dragCapNmm:32,cageTravelDeg:60,
};
export const SPRAG_PRESETS={met,short:{...met,dragCapNmm:12},unknown:{...met,outerLobeMm:8}};
const scalar=["outerLobeMm","preloadRad","driveNmm","dragCapNmm","cageTravelDeg"] as const;
const bands=["springNmmRad","innerStatic","innerKinetic","outerStatic"] as const;
const sha=(x:unknown)=>"sha256:"+sha256HexOf(canonicalJson(x));
const finite=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&Math.abs(x)<=1e5;
function snapshot(i:SpragInput):SpragInput {
  if(!i||Object.keys(i).length!==9||!scalar.every(k=>finite(i[k]))||
    !bands.every(k=>Array.isArray(i[k])&&i[k].length===2&&finite(i[k][0])&&finite(i[k][1])))
    throw new TypeError("Expected five scalar controls and four finite bands");
  return Object.fromEntries([...scalar.map(k=>[k,i[k]]),...bands.map(k=>[k,[...i[k]]])]) as unknown as SpragInput;
}
function supported(i:SpragInput){
  return i.preloadRad>=.001&&i.preloadRad<=1&&i.driveNmm>0&&i.dragCapNmm>=0&&
    i.cageTravelDeg>0&&i.cageTravelDeg<=90&&i.outerLobeMm>0&&i.outerLobeMm<15&&
    bands.every(k=>i[k][0]>=.001&&i[k][0]<=i[k][1]&&i[k][1]<=(k==="springNmmRad"?1e4:2))&&
    i.innerKinetic[1]<i.innerStatic[0];
}
const c=scale(255,recip(pt(257))),s=scale(32,recip(pt(257)));
const arm=sub(scale(65,c),pt(50)),height=scale(65,s);
function profile(r:number){
  const d=sub(pt(65),pt(r));
  const outerX=mul(d,c);
  // Supporting x=50 plane excludes the entire convex hull from the inner
  // disk. Containment in the outer disk follows by convexity (56 < 65).
  return {kind:"convex-hull-of-disks",innerCentreMm:[53,0],innerRadiusMm:3,
    outerCentreMm:[outerX,mul(d,s)],outerRadiusMm:r,innerContactMm:[50,0],
    outerContactMm:[scale(65,c),height],outerUnitRadial:[c,s],
    designTangenciesMm:[0,0],backingMarginMm:sub(sub(outerX,pt(r)),pt(50)),
    innerDiscOuterReserveMm:9,closingArmMm:arm};
}
function corner(i:SpragInput,mask:number){
  const material=bands.map((k,j)=>i[k][(mask>>j)&1]!);
  const [K,a,k,b]=material as [number,number,number,number];
  const P=scale(i.preloadRad,pt(K));
  function forces(Ni:I,F:I,drive:boolean){
    const No=add(mul(c,Ni),mul(s,F)),T=sub(mul(s,Ni),mul(c,F));
    return {Ni,F,No,T,outerReserve:sub(scale(b,No),drive?neg(T):T),
      outerOtherReserve:sub(scale(b,No),drive?T:neg(T))};
  }
  const F=scale(i.driveNmm,recip(pt(50)));
  const drive=forces(mul(add(P,mul(arm,F)),recip(height)),F,true);
  function reverse(mu:number){
    const Ni=mul(P,recip(add(height,scale(mu,arm))));
    const f=scale(-mu,Ni);
    return {...forces(Ni,f,false),dragNmm:scale(-50,f)};
  }
  const transition=reverse(a),slip=reverse(k);
  return {mask,material,cageClockwiseNmm:P,drive,transition,slip,
    wedgeInner:sub(scale(a,arm),height),
    wedgeOuter:sub(scale(b,sub(pt(65),scale(50,c))),scale(50,s)),
    driveReserve:sub(scale(a,drive.Ni),F)};
}
type Corner=ReturnType<typeof corner>;
type Verdict="met"|"short"|"not proven";
function modeValid(w:Corner){
  // Inner cone boundary is imposed analytically at breakaway. On unloading
  // the signed inner cone inequalities interpolate from drive to that edge.
  return w.wedgeInner[0]>0&&w.wedgeOuter[0]>0&&w.driveReserve[0]>0&&
    [w.drive,w.transition,w.slip].every(f=>f.Ni[0]>0&&f.No[0]>0&&
      f.outerReserve[0]>0&&f.outerOtherReserve[0]>0)&&
    w.transition.F[1]<w.slip.F[0]&&w.slip.F[1]<0;
}
export function proveSprag(raw:SpragInput){
  const input=snapshot(raw),requested=[0,input.cageTravelDeg] as const;
  const geometry=supported(input)?profile(input.outerLobeMm):null;
  const valid=geometry!==null&&geometry.backingMarginMm[0]>0;
  const vertices=valid?Array.from({length:16},(_,m)=>corner(input,m)):[];
  const loaded=valid&&vertices.every(modeValid);
  const failure=loaded?vertices.find(v=>v.transition.dragNmm[0]>input.dragCapNmm):undefined;
  const verdict:Verdict=!loaded?"not proven":failure?"short":
    vertices.every(v=>v.transition.dragNmm[1]<=input.dragCapNmm)?"met":"not proven";
  const stop=!geometry?"unsupported-domain":!valid?"flank-support":!loaded?"contact-mode":
    failure?"breakaway-drag":verdict==="met"?null:"drag-unresolved";
  const claims={schema:"mutiny.spatial/3",kind:"M343-sprag",input,requested,
    verified:verdict==="met"?requested:null,verdict,stop,failedVertex:failure?.mask??null,
    closure:valid?"met":"not proven",wedgeAndOverrun:loaded?"met":"not proven",
    motion:{drive:"co-rotation",reverse:"inner counter-rotates; outer and cage co-rotate",
      innerMigrationDeg:[0,2*input.cageTravelDeg],outerSlip:0,reverseSlipPerCageRadMm:-100,
      spring:"clockwise pure couple; fixed relative preload"},
    scope:"one rigid sprag; quasi-static; imposed speeds; no dynamics or ratings"} as const;
  const body={...claims,geometry,vertices};
  return {...body,digest:sha(claims),storedDigest:sha(body)};
}
export type SpragWitness=ReturnType<typeof proveSprag>;

/** Native G5 companion for the two phases, excluding intended contacts.
 * The inner material mark is transported with the shaft, the sprag with
 * the outer race. The hook checks non-contacting lobe support and that
 * the carried inner contact lies in its radial sector throughout travel.
 * Reading3 does not yet represent a coupled Coulomb mode switch.
 */
export function spragGraph(i:SpragInput,reverse:boolean):GraphRequest{
  const d:Scalar={d:0},r=i.outerLobeMm;
  const x:Scalar={op:"point",frame:1,point:[.05,0,0],axis:0};
  const y:Scalar={op:"point",frame:1,point:[.05,0,0],axis:1};
  const reserve:Scalar={op:"-",a:{op:"/",a:{op:"*",a:255,b:{op:"-",a:65,b:r}},b:257},b:r};
  return {motion:{kind:"box"},graph:{
    drivers:[{id:"cage degrees",range:[0,i.cageTravelDeg]}],
    joints:[
      {id:"outer race",kind:"R",axis:2,parent:-1,at:[0,0,0],q:[d]},
      {id:"sprag",kind:"fixed",axis:2,parent:0,at:[0,0,0],q:[]},
      {id:"inner race",kind:"R",axis:2,parent:-1,at:[0,0,0],q:[reverse?{op:"-",a:0,b:d}:d]},
    ],
    seed:[],constraints:[],rows:[],bodies:[
      {id:"inner race",frame:2,shape:{kind:"cylinder",center:[0,0],radius:.05}},
      {id:"inner lobe",frame:1,shape:{kind:"cylinder",center:[.053,0],radius:.003}},
    ],pairs:[],excludeAdjacent:false,maxDepth:10,maxLeaves:256,
    hooks:{inflate:[],require:[
      {id:"outer flank support mm",value:reserve,relation:">",limit:50},
      {id:"carried contact x+y m",value:{op:"+",a:x,b:y},relation:">",limit:.04},
    ]},
  }};
}
