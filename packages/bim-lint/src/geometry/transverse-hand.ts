// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { add,mul,sub,recip,pt,type I } from "./interval";
import { proveOpposingHand, type OpposingHandFixture } from "./opposing-hand";

export interface ShearPad {
  readonly stiffnessNPerMm:I;
  readonly mu:I;
}
export interface TransverseHandFixture {
  readonly axial:OpposingHandFixture;
  readonly transverseLoadN:I;
  readonly travelLimitMm:number;
  readonly leftFirstNormalFraction:I;
  readonly rightFirstNormalFraction:I;
  readonly pads:readonly [ShearPad,ShearPad,ShearPad,ShearPad];
}
type Grade="met"|"short"|"not proven";
const ids=["left-pad-1","left-pad-2","right-pad-1","right-pad-2","transverse-clearance"] as const;
const band=(v:unknown):v is I=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite);
const valid=(v:I,a:number,b:number)=>v[0]<=v[1]&&v[0]>=a&&v[1]<=b;
const abs=(x:I):I=>[x[0]<=0&&x[1]>=0?0:Math.min(Math.abs(x[0]),Math.abs(x[1])),Math.max(Math.abs(x[0]),Math.abs(x[1]))];
const sha=(x:unknown)=>`sha256:${sha256HexOf(canonicalJson(x))}`;

/**
 * Four declared shear springs (two per finger), a rigid object whose rotation
 * is constrained by the fixture, and an ideal linear stick branch. All pads
 * see the same transverse displacement; their forces are k_i*y. The declared
 * normal splits encode assumed distributed load transfer, not continuum FEM.
 * No moment equilibrium, free-object rotation, or post-slip state is proved.
 */
export function evaluateTransverseHandCell(f:TransverseHandFixture, driverCell:I) {
  if(!f||!Array.isArray(f.pads)||f.pads.length!==4||!f.pads.every(p=>p&&band(p.mu)&&band(p.stiffnessNPerMm))
     ||![f.transverseLoadN,f.leftFirstNormalFraction,f.rightFirstNormalFraction].every(band)||!Number.isFinite(f.travelLimitMm))
    throw new TypeError("Malformed transverse fixture");
  const axial=proveOpposingHand(f.axial,driverCell);
  const row=(j:number,margin:I|null)=>{
    const status:Grade=!margin?"not proven":(j<4?margin[0]>0:margin[0]>=0)?"met":(j<4?margin[1]<=0:margin[1]<0)?"short":"not proven";
    return {key:ids[j]!,relation:j<4?"strictly >":"≥",limit:0,units:j<4?"N":"mm",status,margin};
  };
  const refused=(stop:string)=>({axial,verdict:"not proven" as Grade,stop,displacementMm:null,rows:ids.map((_,j)=>row(j,null))});
  if(!valid(f.transverseLoadN,-1e6,1e6)||!valid(f.leftFirstNormalFraction,0,1)||!valid(f.rightFirstNormalFraction,0,1)
     ||f.travelLimitMm<0||f.travelLimitMm>1e6||f.pads.some(p=>!valid(p.mu,0,4)||!valid(p.stiffnessNPerMm,.01,1e6)))
    return refused("unsupported-transverse-input");
  if(axial.obstacles.verdict!=="met")return refused("axial-hold-not-proven");
  const springs=f.pads.map(p=>p.stiffnessNPerMm);
  const total=springs.reduce(add);
  const y=mul(f.transverseLoadN,recip(total));
  const lv=f.leftFirstNormalFraction,rv=f.rightFirstNormalFraction;
  const share=[lv,sub(pt(1),lv),rv,sub(pt(1),rv)];
  const normal=axial.obstacles.rows.slice(0,2).map(r=>add(r.margin!,pt(f.axial.minimumNormalN)));
  const rows=f.pads.map((pad,j)=>{
    // Each ratio is monotone in each positive stiffness. Group other springs instead of reusing total k_i bands.
    const others=springs.filter((_s,k)=>j!==k).reduce(add);
    const [kl,kh]=pad.stiffnessNPerMm;
    const a=mul(pt(kl),recip(add(pt(kl),pt(others[1]))));
    const b=mul(pt(kh),recip(add(pt(kh),pt(others[0]))));
    const demand=mul(abs(f.transverseLoadN),[a[0],b[1]]);
    return row(j,sub(mul(pad.mu,mul(share[j]!,normal[j<2?0:1]!)),demand));
  });
  rows.push(row(4,sub(pt(f.travelLimitMm),abs(y))));
  const verdict:Grade=rows.some(r=>r.status==="short")?"short":rows.every(r=>r.status==="met")?"met":"not proven";
  // A slip/uncertain run does not license any travel on the fictitious stick branch.
  return {axial,verdict,stop:verdict==="met"?null:verdict==="short"?"stick-limit-failed":"stick-margin-unresolved",
    displacementMm:verdict==="met"?y:null,rows};
}
export function proveTransverseHand(input:TransverseHandFixture, range:I) {
  const fixture=structuredClone(input),requested:I=[...range];
  const {axial,...obstacles}=evaluateTransverseHandCell(fixture,requested);
  const travel={fixture,requested,verifiedRange:obstacles.verdict==="met"?requested:null,axial};
  const travelDigest=sha({fixture,requested,verifiedRange:travel.verifiedRange,axialDigest:axial.digest});
  const obstacleDigest=sha({verdict:obstacles.verdict,stop:obstacles.stop,rows:obstacles.rows.map(({margin:_margin,...r})=>r)});
  const header={schema:"mutiny.spatial/2" as const,kind:"transverse-hand" as const,travelDigest,obstacleDigest};
  const body={...header,travel,obstacles};return {...body,digest:sha(header),storedDigest:sha(body)};
}
const axial:OpposingHandFixture={object:"fixed-orientation-axial",
 left:{gapMm:[4,4],stiffnessNPerMm:[2,2],pressureThrustN:[10,10],tendonThrustN:[6,6],travelLimitMm:6},
 right:{gapMm:[4,4],stiffnessNPerMm:[2,2],pressureThrustN:[12,12],tendonThrustN:[6,6],travelLimitMm:6},
 axialLoadN:[2,2],minimumNormalN:2,maximumShiftMm:1};
const pad:ShearPad={stiffnessNPerMm:[4.95,5.05],mu:[.55,.60]};
const met:TransverseHandFixture={axial,transverseLoadN:[1.95,2.05],travelLimitMm:.25,
 leftFirstNormalFraction:[.45,.55],rightFirstNormalFraction:[.45,.55],pads:[pad,pad,pad,pad]};
const range:I=[.75,1];
export const TRANSVERSE_HAND_PRESETS={met:{fixture:met,range},
 short:{fixture:{...met,pads:[{...pad,mu:[.03,.05]},pad,pad,pad] as TransverseHandFixture["pads"]},range},
 unknown:{fixture:{...met,pads:[{...pad,mu:[.10,.32]},pad,pad,pad] as TransverseHandFixture["pads"]},range}};
