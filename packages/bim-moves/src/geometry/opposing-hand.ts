// SPDX-License-Identifier: Apache-2.0
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { add,mul,sub,recip,pt,type I } from "./interval";
import { SPATIAL_SCHEMA } from "./spatial-schema";

export interface OpposingFinger {
  readonly gapMm: I;
  readonly stiffnessNPerMm: I;
  readonly pressureThrustN: I;
  readonly tendonThrustN: I;
  readonly travelLimitMm:number;
}
export interface OpposingHandFixture {
  readonly object:"fixed-orientation-axial"|"unsupported";
  readonly left:OpposingFinger;
  readonly right:OpposingFinger;
  readonly axialLoadN:I;
  readonly minimumNormalN:number;
  readonly maximumShiftMm:number;
}
const ids=["left-normal","right-normal","left-travel","right-travel","shift"] as const;
type Grade="met"|"short"|"not proven";
const band=(x:unknown):x is I=>Array.isArray(x)&&x.length===2&&x.every(Number.isFinite);
const ordered=(b:I)=>b[0]<=b[1]&&b.every(x=>Math.abs(x)<=1e6);
const validFinger=(f:OpposingFinger)=>[f.gapMm,f.stiffnessNPerMm,f.pressureThrustN,f.tendonThrustN].every(b=>ordered(b)&&b[0]>=0) &&
 f.stiffnessNPerMm[0]>=.01 && f.gapMm[0]>0 && f.travelLimitMm>0&&f.travelLimitMm<=1e6;
const minAbs=(v:I)=>v[0]<=0&&v[1]>=0?0:Math.min(Math.abs(v[0]),Math.abs(v[1]));
const sha=(x:unknown)=>`sha256:${sha256HexOf(canonicalJson(x))}`;
/** A one-axis, linear small-deflection model. Gains are declared effective
 * thrust at full command, not a prediction of tendon routing or pressure.
 * D_i=q(P_i+T_i), tip_i=g_i±x, N_i=D_i−k_i tip_i. Candidate equilibrium
 * satisfies N_L−N_R+external=0. A negative candidate normal is a failed
 * two-contact feasibility claim, never a physical tensile contact.
 */
export function evaluateOpposingHandCell(f:OpposingHandFixture, driverCell:I) {
  if(!f?.left||!f?.right||![driverCell,f.axialLoadN,...[f.left,f.right].flatMap(x=>[x.gapMm,x.stiffnessNPerMm,x.pressureThrustN,x.tendonThrustN])].every(band)
    ||![f.minimumNormalN,f.maximumShiftMm,f.left.travelLimitMm,f.right.travelLimitMm].every(Number.isFinite))
    throw new TypeError("Malformed axial opposing hand fixture");
  const row=(j:number,margin:I|null)=>({key:ids[j]!,status:(!margin?"not proven":margin[0]>=0?"met":margin[1]<0?"short":"not proven") as Grade,
    relation:"≥" as const,limit:0,units:j<2?"N":"mm",margin});
  const failed=(stop:string)=>({verdict:"not proven" as Grade,stop,translationMm:null,rows:ids.map((_,j)=>row(j,null))});
  if(f.object!=="fixed-orientation-axial")return failed("unsupported-object");
  if(!ordered(driverCell)||driverCell[0]<0||driverCell[1]>1||!ordered(f.axialLoadN)||!validFinger(f.left)||!validFinger(f.right)||
    f.minimumNormalN<0||f.minimumNormalN>1e6||f.maximumShiftMm<0||f.maximumShiftMm>1e6)return failed("unsupported-input");
  const {left:l,right:r}=f, k=l.stiffnessNPerMm,h=r.stiffnessNPerMm;
  const drive=(s:OpposingFinger,u:number)=>mul(pt(u),add(s.pressureThrustN,s.tendonThrustN));
  const inv=recip(add(k,h)),p=f.axialLoadN;
  const solveAt=(u:number)=>{
    const a=sub(drive(l,u),mul(k,l.gapMm)),b=sub(drive(r,u),mul(h,r.gapMm));
    return [mul(add(sub(a,b),p),inv),
      mul(add(mul(h,a),mul(k,sub(b,p))),inv),
      mul(add(mul(h,add(a,p)),mul(k,b)),inv)] as const;
  };
  // With all specimen parameters fixed the responses are affine in q.
  const a=solveAt(driverCell[0]),b=solveAt(driverCell[1]);
  const hull=(j:0|1|2):I=>[Math.min(a[j][0],b[j][0]),Math.max(a[j][1],b[j][1])];
  const x=hull(0),nl=hull(1),nr=hull(2);
  // Both tips must stay within this model's nonnegative inward motion domain.
  const lt=add(l.gapMm,x),rt=sub(r.gapMm,x);
  if(nl[1]<0||nr[1]<0) {
    const rows=[row(0,nl[1]<0?nl:null),row(1,nr[1]<0?nr:null),...ids.slice(2).map((_,j)=>row(j+2,null))];
    return {verdict:"short" as Grade,stop:"infeasible-two-contact",translationMm:null,rows};
  }
  if(nl[0]<0||nr[0]<0||lt[0]<0||rt[0]<0)return failed("ambiguous-two-contact");
  const rows=[row(0,sub(nl,pt(f.minimumNormalN))),row(1,sub(nr,pt(f.minimumNormalN))),
    row(2,sub(pt(l.travelLimitMm),lt)),row(3,sub(pt(r.travelLimitMm),rt)),
    row(4,sub(pt(f.maximumShiftMm),[minAbs(x),Math.max(Math.abs(x[0]),Math.abs(x[1]))]))];
  const verdict:Grade=rows.some(r=>r.status==="short")?"short":rows.every(r=>r.status==="met")?"met":"not proven";
  return {verdict,stop:verdict==="met"?null:verdict==="short"?"witnessed-limit":"unresolved",translationMm:x,rows};
}
export function proveOpposingHand(input:OpposingHandFixture, requested:I) {
  const fixture=structuredClone(input), range:I=[...requested];
  const obstacles=evaluateOpposingHandCell(fixture,range);
  const travel={fixture,requested:range,verifiedRange:obstacles.verdict==="met"?range:null};
  const {rows,translationMm:_translation,...claims}=obstacles;
  const travelDigest=sha(travel),obstacleDigest=sha({...claims,rows:rows.map(({margin:_margin,...row})=>row)});
  const header={schema:SPATIAL_SCHEMA,kind:"opposing-hand" as const,travelDigest,obstacleDigest};
  const body={...header,travel,obstacles};
  return {...body,digest:sha(header),storedDigest:sha(body)};
}
const fixture:OpposingHandFixture={object:"fixed-orientation-axial",left:{gapMm:[4,4],stiffnessNPerMm:[2,2],pressureThrustN:[10,10],tendonThrustN:[6,6],travelLimitMm:6},
 right:{gapMm:[4,4],stiffnessNPerMm:[2,2],pressureThrustN:[12,12],tendonThrustN:[6,6],travelLimitMm:6},
 axialLoadN:[2,2],minimumNormalN:2,maximumShiftMm:1};
export const OPPOSING_HAND_PRESETS={
 met:{fixture,range:[.75,1] as I},short:{fixture:{...fixture,axialLoadN:[20,20] as I},range:[.75,1] as I},
 unknown:{fixture,range:[.35,.85] as I},
};
