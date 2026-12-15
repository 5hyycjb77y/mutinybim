// SPDX-License-Identifier: Apache-2.0
/**
 * A loaded eccentric clamp with two simultaneous contacts. A keyed rigid disk
 * rotates about a fixed bearing; upper and lower finite flat followers can only
 * move vertically, with frictionless guide and unilateral end stops. The upper
 * follower is the clamp; the lower is an opposed loaded follower, never a source
 * of inferred preload. The input explicitly declares both spring and friction
 * bands. There is no other geometry or friction in this synthetic fixture.
 *
 * t = tan(theta/2), t >= 0. Positive torque closes into a rigid stop at the far
 * end. Tangential surface displacement derivatives are -r-y and r-y. Disk
 * normals give (Nb-Nt)*x torque and the bearing closes Newton's force balance.
 * On the moving reverse leg both drags give positive torque; at the rigid stop
 * a lower hold bound must allow either static friction sign. This is not a claim
 * of sticking, self-locking without the stop, or inertial behavior.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { add, mul, neg, pt, recip, scale, sqr, sub, type I } from "./interval";

export interface OpposedCamInput {
  travel:I;radiusMm:number;eccentricityMm:number;halfFaceMm:number;upperStopMm:number;lowerStopMm:number;
  upperK:I;lowerK:I;mu:I;holdMarginNmm:number;releaseTorqueNmm:number;
}
type Status="met"|"short"|"not proven";
type Stop="unsupported-domain"|"face-end"|"contact-mode"|"crossing-unresolved"|"torque-unresolved"|"witnessed-limit"|null;
const numbers=["radiusMm","eccentricityMm","halfFaceMm","upperStopMm","lowerStopMm","holdMarginNmm","releaseTorqueNmm"] as const;
const bands=["travel","upperK","lowerK","mu"] as const;
const sha=(x:unknown)=>"sha256:"+sha256HexOf(canonicalJson(x));
const finite=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&Math.abs(x)<=1e6;
const band=(x:unknown):x is I=>Array.isArray(x)&&x.length===2&&finite(x[0])&&finite(x[1]);
const pos=(x:I):I=>[Math.max(0,x[0]),Math.max(0,x[1])];
const nz=(x:I,y:I):I=>x[1]===0||y[1]===0?[0,0]:pos(mul(x,y));
function trigPoint(t:number) {
  if(t===0)return {s:pt(0),c:pt(1)};
  if(t===1)return {s:pt(1),c:pt(0)};
  const u=pt(t),tt=sqr(u),d=recip(add(pt(1),tt));
  return {s:mul(scale(2,u),d),c:mul(sub(pt(1),tt),d)};
}
function cell(i:OpposedCamInput,d:I) {
  const a=trigPoint(d[0]),b=trigPoint(d[1]);
  const sine:I=[Math.max(0,Math.min(a.s[0],b.s[0])),d[0]<=1&&d[1]>=1?1:Math.min(1,Math.max(a.s[1],b.s[1]))];
  const cosine:I=[b.c[0],a.c[1]];
  const x=scale(i.eccentricityMm,cosine), y=scale(i.eccentricityMm,sine);
  const upperY=add(y,pt(i.radiusMm)), lowerY=sub(y,pt(i.radiusMm));
  const upperLift=sub(upperY,pt(i.upperStopMm)), lowerLift=sub(pt(-i.lowerStopMm),lowerY);
  const upperN=nz(i.upperK,pos(upperLift)), lowerN=nz(i.lowerK,pos(lowerLift));
  const upperDrag=nz(i.mu,upperN), lowerDrag=nz(i.mu,lowerN);
  const dragTorque=add(nz(upperDrag,upperY),nz(lowerDrag,neg(lowerY)));
  const normalTorque=mul(sub(lowerN,upperN),x);
  return {
    driver:d,x,y,
    upper:{worldNormal:[0,1],diskLocalNormal:[sine,cosine],diskY:upperY,lift:upperLift,gap:pos(neg(upperLift)),
      faceY:[Math.max(i.upperStopMm,upperY[0]),Math.max(i.upperStopMm,upperY[1])],normal:upperN,drag:upperDrag,advanceSlip:neg(upperY)},
    lower:{worldNormal:[0,-1],diskLocalNormal:[neg(sine),neg(cosine)],diskY:lowerY,lift:lowerLift,gap:pos(neg(lowerLift)),
      faceY:[Math.min(-i.lowerStopMm,lowerY[0]),Math.min(-i.lowerStopMm,lowerY[1])],normal:lowerN,drag:lowerDrag,advanceSlip:neg(lowerY)},
    // Bearing balances tangential drag and either sign of motion, and net normal residual.
    bearingY:sub(upperN,lowerN), bearingXAmp:Math.max(upperDrag[1],lowerDrag[1]),
    faceReserve:[sub(pt(i.halfFaceMm),pt(Math.max(Math.abs(x[0]),Math.abs(x[1]))))[0],i.halfFaceMm] as I,
    normalTorque,dragTorque,holdTorque:sub(normalTorque,[0,dragTorque[1]]),releaseNeed:pos(add(normalTorque,dragTorque)),
  };
}
function shape(i:OpposedCamInput) {
  return i&&numbers.every(k=>finite(i[k]))&&bands.every(k=>band(i[k]));
}
function support(i:OpposedCamInput) {
  const [a,b]=i.travel;
  return a>=0&&a<1&&b>1&&b<=2&&i.eccentricityMm>0&&i.radiusMm>i.eccentricityMm&&i.halfFaceMm>0
    &&i.upperStopMm>0&&i.lowerStopMm>0&&[i.upperK,i.lowerK,i.mu].every(([x,y],k)=>(k===2?x>=0:x>0)&&y>x)
    &&i.holdMarginNmm>=0&&i.releaseTorqueNmm>=0;
}
export function opposedCamCell(input:OpposedCamInput,d:I) {
  if(!shape(input)||!support(input)||!band(d)||d[0]<input.travel[0]||d[0]>d[1]||d[1]>input.travel[1])throw new RangeError("Unsupported opposed-cam cell");
  return cell(input,d);
}
function partition(a:number,b:number) {
  const d=Array.from({length:33},(_,k)=>k===32?b:a+(b-a)*(k/32));
  return d.slice(1).map((x,k):I=>[d[k]!,x]);
}
type Cell=ReturnType<typeof cell>;
type Row={id:string;relation:">"|"<=";limit:number;status:Status;at:number|null};
const row=(id:string,relation:Row["relation"],limit:number,status:Status,at:number|null=null):Row=>({id,relation,limit,status,at});
export function proveOpposedCam(raw:OpposedCamInput) {
  if(!shape(raw))throw new TypeError("Opposed cam expects seven finite scalars and four two-value bands.");
  const input=Object.fromEntries([...numbers.map(k=>[k,raw[k]]),...bands.map(k=>[k,[...raw[k]]])]) as unknown as OpposedCamInput;
  const requested=input.travel,[a,b]=requested;
  let stop:Stop=null,transition:I|null=null,cells:Cell[]=[],endpoint:Cell|null=null,releaseAt:Cell|null=null;
  if(!support(input))stop="unsupported-domain";
  else {
    const whole=cell(input,requested),begin=cell(input,pt(a)),end=cell(input,pt(b));
    if(whole.faceReserve[0]<=0)stop="face-end";
    // Bottom remains in contact. Top enters contact once before the geometric
    // dead centre and remains in contact until release crosses the same root.
    else if(whole.lower.lift[0]<=0||begin.upper.lift[1]>=0||end.upper.lift[0]<=0
      ||cell(input,pt(1)).bearingY[0]<=0)stop="contact-mode";
    else {
      let lo=a,hi=1;
      for(let n=0;n<20&&hi-lo>1/8192;n++){
        const m=lo+(hi-lo)/2, mid=cell(input,pt(m)).upper.lift;
        if(mid[0]>0)hi=m;
        else if(mid[1]<0)lo=m;
        else {
          const l=lo+(m-lo)/2,r=m+(hi-m)/2;
          if(cell(input,pt(l)).upper.lift[1]<0&&cell(input,pt(r)).upper.lift[0]>0){lo=l;hi=r;}
          else break;
        }
      }
      if(!(a<lo&&hi<1&&hi-lo<=1/4096))stop="crossing-unresolved";
      else {
        transition=[lo,hi];
        // Partition at profile mode split and dead centre; no sampling of
        // clearance or torque substituted for these closed intervals.
        cells=[...partition(a,lo),transition,...partition(hi,1),...partition(1,b)].map(d=>cell(input,d));
        endpoint=end;
        releaseAt=[1,...cells.map(c=>c.driver[0]).filter(t=>t>a&&t<b)]
          .map(t=>cell(input,pt(t))).find(c=>c.releaseNeed[0]>input.releaseTorqueNmm)??null;
      }
    }
  }
  const rows:Row[]=endpoint?[
    row("closing-stop-margin",">",input.holdMarginNmm,cells.at(-1)!.holdTorque[0]>input.holdMarginNmm?"met":
      endpoint.holdTorque[1]<=input.holdMarginNmm?"short":"not proven",
      endpoint.holdTorque[1]<=input.holdMarginNmm?b:null),
    row("reverse-actuator", "<=",input.releaseTorqueNmm,cells.every(c=>c.releaseNeed[1]<=input.releaseTorqueNmm)?"met":
      releaseAt?"short":"not proven",releaseAt?.driver[0]??null),
    row("release-target-gap",">",0,"met"),
  ]:[
    row("closing-stop-margin",">",input.holdMarginNmm,"not proven"),
    row("reverse-actuator","<=",input.releaseTorqueNmm,"not proven"),
    row("release-target-gap",">",0,"not proven"),
  ];
  const verdict:Status=rows.some(r=>r.status==="short")?"short":rows.every(r=>r.status==="met")?"met":"not proven";
  stop??=verdict==="met"?null:verdict==="short"?"witnessed-limit":"torque-unresolved";
  const verified=verdict==="met"?requested:null;
  const claims={schema:"mutiny.spatial/3",kind:"opposed-cam",requested,verified,verdict,stop,rows,transition,input,
    holdFrictionDirection:"unknown", advanceSlip:["left","right"], reverseSlip:["right","left"]};
  const payload={...claims,cells,endpoint,releaseAt};
  return {...payload,digest:sha(claims),storedDigest:sha(payload)};
}

const met:OpposedCamInput={travel:[0,2],radiusMm:10,eccentricityMm:4,halfFaceMm:5,upperStopMm:12,lowerStopMm:4,
  upperK:[20,22],lowerK:[1,1.2],mu:[.01,.02],holdMarginNmm:10,releaseTorqueNmm:220};
export const OPPOSED_CAM_PRESETS={met,short:{...met,releaseTorqueNmm:1},unknown:{...met,halfFaceMm:2}};
