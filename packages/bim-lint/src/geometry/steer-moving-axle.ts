// SPDX-License-Identifier: Apache-2.0
/** Unequal articulated spans, planar non-slip axle centers. From H=F-a u(θ),
 * rear axle R=H-b u(θ−γ), projection on the rear axle's lateral direction gives
 * θ′=(v sinγ + b γ′)/(b + a cosγ). See Li et al., Sensors 25(4), 1135, Eq. 1.
 * Unit-time affine γ and constant forward speed: first enclose θ′ then integrate
 * v cos θ and v sin θ for each closed dyadic cell, with no sampled Euler claim.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { add, sub, mul, scale, recip, pt, type I } from "./interval";
import { steerCos as cos, steerSin as sin } from "./steer-sweep";
import type { SteerRect } from "./vehicle-steer-types";

export interface MovingAxleInput {
  readonly spanFrontMm:number; readonly spanRearMm:number;
  /** Signed rolling distance over the unit normalized program. */
  readonly frontTravelMm:number;
  readonly fromRad:number; readonly toRad:number; readonly hingeLimitRad:number;
  readonly steps:32|64|128|256|512;
  readonly frontBody:SteerRect; readonly rearBody:SteerRect;
  readonly obstacles:readonly { readonly id:string;readonly rect:SteerRect }[];
}
type Pose=readonly [I,I,I];
type Contact={ readonly time:number;readonly obstacle:string;readonly body:"front"|"rear";readonly point:readonly [number,number]};
const assumptions=["Ideal planar rolling; front starts at origin with yaw zero; rear yaw is front yaw minus hinge angle.",
  "Hinge angle is affine in normalized time; front rolling speed is constant. Both bodies use the shared hinge frame.",
  "Only the declared rectangular bodies and obstacles. No tire slip, load, control limits or turning-circle rating."];
export const movingAxleFixture:MovingAxleInput={spanFrontMm:600,spanRearMm:900,frontTravelMm:1000,fromRad:0,toRad:.4,hingeLimitRad:.6,steps:128,
  frontBody:[400,950,-130,130],rearBody:[-1160,-200,-125,125],obstacles:[{id:"post",rect:[650,680,570,600]}]};
const sha=(s:unknown)=>`sha256:${sha256HexOf(canonicalJson(s))}`;
const scalar=(n:number,m=1e5)=>Number.isFinite(n)&&Math.abs(n)<=m;
const validRect=(r:SteerRect)=>r.length===4&&r.every(x=>scalar(x,1e5))&&r[0]<r[1]&&r[2]<r[3];
function supported(i:MovingAxleInput){
  const a=i.spanFrontMm,b=i.spanRearMm;
  return a>=100&&a<=1e4&&b>=100&&b<=1e4&&a!==b&&scalar(i.frontTravelMm,5000)&&i.frontTravelMm!==0
    && scalar(i.fromRad,.65)&&scalar(i.toRad,.65)&&i.fromRad!==i.toRad&&scalar(i.hingeLimitRad,.65)&&i.hingeLimitRad>=0
    && [32,64,128,256,512].includes(i.steps)&&validRect(i.frontBody)&&validRect(i.rearBody)&&i.obstacles.length<=32
    && i.obstacles.every(o=>/^[\w.-]{1,64}$/u.test(o.id)&&validRect(o.rect))&&new Set(i.obstacles.map(o=>o.id)).size===i.obstacles.length;
}
const apart=(r:I,l:number,h:number)=>r[1]<l||r[0]>h;
const inside=(r:I,l:number,h:number)=>r[0]>l&&r[1]<h;
function frame(i:MovingAxleInput,p:Pose,g:I){
  const [x,y,theta]=p,c=cos(theta),s=sin(theta),psi=sub(theta,g);
  return {x:sub(x,scale(i.spanFrontMm,c)),y:sub(y,scale(i.spanFrontMm,s)),front:[c,s] as const,rear:[cos(psi),sin(psi)] as const};
}
function separate(i:MovingAxleInput,p:Pose,g:I){
  const h=frame(i,p,g);
  return (["front","rear"] as const).every(id=>{
    const [c,s]=h[id],r=id==="front"?i.frontBody:i.rearBody;
    const x=add(h.x,sub(mul([r[0],r[1]],c),mul([r[2],r[3]],s)));
    const y=add(h.y,add(mul([r[0],r[1]],s),mul([r[2],r[3]],c)));
    return i.obstacles.every(o=>apart(x,o.rect[0],o.rect[1])||apart(y,o.rect[2],o.rect[3]));
  });
}
function atContact(i:MovingAxleInput,p:Pose,g:I,t:number):Contact|null{
  const h=frame(i,p,g);
  for(const o of i.obstacles){
    const [l,r,b,k]=o.rect,x=(l+r)/2,y=(b+k)/2;
    if(!(l<x&&x<r&&b<y&&y<k))continue;
    const dx=sub(pt(x),h.x),dy=sub(pt(y),h.y);
    for(const body of ["front","rear"] as const){
      const [c,s]=h[body], q=body==="front"?i.frontBody:i.rearBody;
      if(inside(add(mul(c,dx),mul(s,dy)),q[0],q[1])&&inside(sub(mul(c,dy),mul(s,dx)),q[2],q[3]))return {time:t,obstacle:o.id,body,point:[x,y]};
    }
  }
  return null;
}
const hull=(a:I,b:I):I=>[Math.min(a[0],b[0]),Math.max(a[1],b[1])];
export function proveMovingAxleSlew(d:MovingAxleInput){
  const i=structuredClone(d), {obstacles:items,...input}=i;
  let cells=0,p:Pose=[pt(0),pt(0),pt(0)],contact:Contact|null=null;
  let stop:"unsupported-input"|"hinge-stop"|"overlap-unresolved"|"contact"|null=null;
  const maximumRad=Math.max(Math.abs(i.fromRad),Math.abs(i.toRad));
  const hinge={limitRad:i.hingeLimitRad,maximumRad: supported(i)?maximumRad:null,status:!supported(i)?"not proven":maximumRad<=i.hingeLimitRad?"met":"short"};
  if(!supported(i))stop="unsupported-input";
  else if(hinge.status==="short")stop="hinge-stop";
  else{
    const h=1/i.steps, rate=sub(pt(i.toRad),pt(i.fromRad)), gamma=(t:number)=>add(pt(i.fromRad),scale(t,rate));
    const delta:I=[0,h];
    for(let k=0;k<i.steps;k++){
      const t=k*h,g=gamma(t), gWhole=hull(g,gamma(t+h)), [x,y,theta]=p;
      contact=atContact(i,p,g,t);
      if(contact){stop="contact";break;}
      const den=add(pt(i.spanRearMm),scale(i.spanFrontMm,cos(gWhole)));
      const w=mul(add(scale(i.frontTravelMm,sin(gWhole)),scale(i.spanRearMm,rate)),recip(den));
      const heading=add(theta,mul(delta,w));
      const dx=scale(i.frontTravelMm,cos(heading)),dy=scale(i.frontTravelMm,sin(heading));
      if(den[0]<=0){stop="unsupported-input";break;}
      if(stop===null){
        if(separate(i,[add(x,mul(delta,dx)),add(y,mul(delta,dy)),heading],gWhole))cells++;
        else stop="overlap-unresolved";
      }
      p=[add(x,scale(h,dx)),add(y,scale(h,dy)),add(theta,scale(h,w))];
      if(k+1===i.steps){contact=atContact(i,p,gamma(1),1);if(contact)stop="contact";}

    }
  }
  const travel={input,requestedRange:[0,1] as const,verifiedRange:cells?[0,cells/i.steps] as const:null,hinge};
  const obstacles={items,verdict:contact?"blocked":stop===null?"clear":"not proven",stop,contact};
  const head={schema:"mutiny.spatial/2",kind:"moving-axle-slew",assumptions,travelDigest:sha(travel),obstacleDigest:sha(obstacles)};
  const stored={...head,travel,obstacles};
  return {...stored,digest:sha(head),storedDigest:sha(stored)};
}
