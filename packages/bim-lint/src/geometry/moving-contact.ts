// SPDX-License-Identifier: Apache-2.0
/**
 * One specialized common-normal solve: eccentric disk against the straight face of
 * a spring-guided follower. Both profiles are ideal rigid, and the plane slides
 * in +Y only. Its stop is h. The disk centre is e(cos θ,sin θ), with
 * t=tan(θ/2)∈[0,1], and the disk is keyed to the shaft. The common disk support
 * point is (e cos θ,r+e sin θ); in the disk's own frame its radius vector is
 * r(sin θ,cos θ). The mating point moves along the plane at the same x.
 *
 * Compression = max(r+e sin θ−h,0), gap = max(h−r−e sin θ,0), N = k·compression.
 * This solves the unilateral complementarity exactly under the stated spring
 * law. Disk surface velocity projected along the face, per radian, is
 * −e sin θ−r, strictly negative for forward rotation. Therefore every contact
 * interior of the forward leg slips left and every contact interior of the
 * reverse leg slips right. At reversal we prove a Coulomb *magnitude bound*,
 * not a sticking force; inertia or motion through that instant are not modeled.
 * This is neither a generic convex solver nor a real sprag or clamp proof.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { add, mul, sub, pt, recip, sqr, neg, type I } from "./interval";
import { SPATIAL_SCHEMA } from "./spatial-schema";

export interface MovingContactInput {
  readonly travel: I;
  readonly radiusMm: number;
  readonly eccentricityMm: number;
  readonly followerStopMm: number;
  readonly stiffnessNPerMm: I;
  readonly mu: I;
  readonly maxDragN: number;
  readonly maxCompressionMm: number;
}
const normal = [0, 1] as const;
export const MOVING_CONTACT_ASSUMPTIONS = [
  "Ideal keyed eccentric circle and frictionless follower guide; zero preload. Spring tangent stiffness is declared.",
  "Prescribed driver t rises from start to end, reverses once, then retraces the interval; nonzero driver speed is assumed only in the interiors of the two legs.",
  "The Coulomb band bounds sliding drag and force magnitude at reversal; no turn force direction, driver capacity, inertia, damping, impact or hardware rating is claimed.",
  "Only the specified circle and plane mate; no generic convex search, sprag geometry, or obstacle coverage.",
] as const;
const sha = (x:unknown) => "sha256:" + sha256HexOf(canonicalJson(x));
const positive = (i:I):I => [Math.max(0,i[0]),Math.max(0,i[1])];
const minBound = (i:I,lo:number):I => [Math.max(lo,i[0]),Math.max(lo,i[1])];
function trigAt(t:number) {
  if(t===0)return {s:pt(0),c:pt(1)};
  if(t===1)return {s:pt(1),c:pt(0)};
  const u=pt(t),tt=sqr(u),d=recip(add(pt(1),tt));
  return {s:mul(mul(pt(2),u),d),c:mul(sub(pt(1),tt),d)};
}
/** A closed driver cell: independently reusable row and position enclosures.
 * For unsupported input use the full solver to obtain a named refusal. */
export function movingContactCell(i:MovingContactInput, driver:I) {
  if(!shape(i)||!supportedInput(i)||!pair(driver)||driver[0]<i.travel[0]||driver[0]>driver[1]||driver[1]>i.travel[1]) {
    throw new RangeError("Driver cell is outside the supported moving-contact domain.");
  }
  return cell(i,driver);
}
function cell(i:MovingContactInput,driver:I) {
  const [a,b]=driver.map(trigAt) as [ReturnType<typeof trigAt>,ReturnType<typeof trigAt>];
  const s:I=[Math.max(0,a.s[0]),Math.min(1,b.s[1])],c:I=[Math.max(0,b.c[0]),Math.min(1,a.c[1])];
  const x=mul(pt(i.eccentricityMm),c);
  const rise=mul(pt(i.eccentricityMm),s);
  const support=add(pt(i.radiusMm),rise);
  const signedLift=sub(support,pt(i.followerStopMm));
  const compression=positive(signedLift), gap=positive(neg(signedLift));
  const load=positive(mul(i.stiffnessNPerMm,compression));
  return {
    outwardNormal:normal,
    diskParameter:driver,
    diskLocalUnitRadius:[s,c] as const,
    diskSupportMm:[x,support] as const,
    faceSupportMm:[x,minBound(support,i.followerStopMm)] as const,
    signedLiftMm:signedLift, gapMm:gap, compressionMm:compression,
    normalN:load,
    dragN:positive(mul(i.mu,load)),
    slipDxPerRadMm:neg(add(pt(i.radiusMm),rise)),
  };
}
type Cell=ReturnType<typeof movingContactCell>;
type Mode="separated"|"sliding-left"|"sliding-right"|"unilateral-crossing";
type Leg="advance"|"return";
type Status="met"|"short"|"not proven";
type Stop="unsupported-domain"|"crossing-not-bracketed"|"crossing-resolution"|"witnessed-limit"|"threshold-unresolved"|null;
type Phase={readonly leg:Leg;readonly mode:Mode;readonly driver:I;readonly bounds:Cell};
type Row={
  readonly id:"gap"|"normal"|"compression"|"drag";
  readonly relation:"≥"|"≤";
  readonly limit:number;
  readonly units:"mm"|"N";
  readonly status:Status;
  readonly at:number|null;
};
const layout = [
  ["gap","≥","mm"],["normal","≥","N"],["compression","≤","mm"],["drag","≤","N"],
] as const;
const count=20, crossingMaxWidth=1/4096;
const knownNumber=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&Math.abs(x)<=1e6;
const pair=(x:unknown):x is I=>Array.isArray(x)&&x.length===2&&knownNumber(x[0])&&knownNumber(x[1]);
const keys=["radiusMm","eccentricityMm","followerStopMm","maxDragN","maxCompressionMm"] as const;
function shape(i:MovingContactInput) {
  return i&&pair(i.travel)&&pair(i.stiffnessNPerMm)&&pair(i.mu)&&keys.every(k=>knownNumber(i[k]));
}
const grade = (b:I, limit:number):Status=>b[1]<=limit?"met":b[0]>limit?"short":"not proven";
const sign=(b:I):number=>b[0]>0?1:b[1]<0?-1:0;
function supportedInput(i:MovingContactInput) {
  const [start,end]=i.travel;
  return start>=0&&start<end&&end<=1&&i.radiusMm>0&&i.eccentricityMm>0&&i.followerStopMm>0
    &&i.stiffnessNPerMm[0]>0&&i.stiffnessNPerMm[0]<=i.stiffnessNPerMm[1]
    &&i.mu[0]>=0&&i.mu[0]<i.mu[1]&&i.maxCompressionMm>=0&&i.maxDragN>=0;
}
export function proveMovingContact(raw:MovingContactInput) {
  if(!shape(raw))throw new TypeError("Moving contact requires finite fixture scalars and three 2-element bands.");
  const input:MovingContactInput={...Object.fromEntries(keys.map(k=>[k,raw[k]])) as Pick<MovingContactInput,typeof keys[number]>,
    travel:[...raw.travel],mu:[...raw.mu],stiffnessNPerMm:[...raw.stiffnessNPerMm]};
  const [start,end]=input.travel;
  const supported=supportedInput(input);
  const lift=(t:number)=>cell(input,pt(t)).signedLiftMm;
  let stop:Stop=!supported?"unsupported-domain":
    sign(lift(start))!==-1||sign(lift(end))!==1?"crossing-not-bracketed":null;
  let lo=start,hi=end;
  if(!stop){
    for(let i=0;i<count&&hi-lo>crossingMaxWidth/2;i++){
      const m=lo+(hi-lo)/2, s=sign(lift(m));
      if(s===0){
        // Exact/near equality at the midpoint is not itself a signed probe.
        const l=lo+(m-lo)/2,h=m+(hi-m)/2;
        if(sign(lift(l))===-1&&sign(lift(h))===1){lo=l;hi=h;continue;}
        break;
      }
      if(s===1)hi=m;else lo=m;
    }
    if(lo===start||hi===end||hi-lo>crossingMaxWidth)stop="crossing-resolution";
  }
  const crossing:I|null=stop?null:[lo,hi];
  const phaseBounds:Phase[]=crossing?([
    ["advance","separated",[start,lo]],
    ["advance","unilateral-crossing",[lo,hi]],
    ["advance","sliding-left",[hi,end]],
    ["return","sliding-right",[hi,end]],
    ["return","unilateral-crossing",[lo,hi]],
    ["return","separated",[start,lo]],
  ] as const).map(([leg,mode,driver])=>({leg,mode,driver,bounds:cell(input,driver)})):[];
  const whole=crossing?cell(input,input.travel):null;
  const endpoint=crossing?cell({...input,mu:pt(input.mu[1]),stiffnessNPerMm:pt(input.stiffnessNPerMm[1])},pt(end)):null;
  const rows:Row[]=layout.map(([id,relation,units])=>{
    const limit=id==="compression"?input.maxCompressionMm:id==="drag"?input.maxDragN:0;
    const full=id==="compression"?whole?.compressionMm:id==="drag"?whole?.dragN:null;
    const endSpec=id==="compression"?endpoint?.compressionMm:id==="drag"?endpoint?.dragN:null;
    const status:Status=!whole?"not proven":relation==="≥"?"met":
      full&&grade(full,limit)==="met"?"met":endSpec&&grade(endSpec,limit)==="short"?"short":"not proven";
    return {id,relation,limit,units,status,at:status==="short"?end:null};
  });
  const verdict:Status=rows.some(r=>r.status==="short")?"short":rows.every(r=>r.status==="met")?"met":"not proven";
  stop??=verdict==="short"?"witnessed-limit":verdict==="not proven"?"threshold-unresolved":null;
  const travel={input,requested:input.travel,verified:verdict==="met"?input.travel:null};
  const transitions=crossing?[
    {leg:"advance",from:"separated",to:"sliding-left",driver:crossing},
    {leg:"return",from:"sliding-right",to:"separated",driver:crossing},
  ]:null;
  const claims={verdict,stop,rows,transitions,turnSlipDirection:"not proven" as const};
  const obstacles={...claims,phaseBounds,whole};
  const head={schema:SPATIAL_SCHEMA,kind:"moving-contact" as const,assumptions:MOVING_CONTACT_ASSUMPTIONS,
    travelDigest:sha(travel),obstacleDigest:sha(claims)};
  const stored={...head,travel,obstacles};
  return {...stored,digest:sha(head),storedDigest:sha(stored)};
}
export type MovingContactWitness=ReturnType<typeof proveMovingContact>;
const met:MovingContactInput={travel:[0,.75],radiusMm:10,eccentricityMm:4,followerStopMm:12,
  stiffnessNPerMm:[3,4],mu:[.15,.25],maxDragN:3,maxCompressionMm:2};
export const MOVING_CONTACT_PRESETS={met,short:{...met,maxDragN:1},unknown:{...met,travel:[0,1.1] as I}};

/** M343 audit only. Required ratios for two fixed strut contacts on concentric
 * races, with cos Δ=255/257 and sin Δ=32/257. Passing both cones still cannot
 * imply reverse overrun; no migrating contact, cage moment or mode is present. */
export function fixedSpragConeControl(mu:I) {
  const inside=mul(pt(416),recip(pt(745))),outside=mul(pt(320),recip(pt(791)));
  const classify=(required:I):Status=>!pair(mu)||mu[0]<0||mu[1]<mu[0]?"not proven":mu[0]>=required[1]?"met":mu[1]<required[0]?"short":"not proven";
  return {inside,outside,insideStatus:classify(inside),outsideStatus:classify(outside),overrun:"not proven" as const};
}
