// SPDX-License-Identifier: Apache-2.0
/**
 * Ideal planar coaxial closer, not a rating for a commercial model.
 * A rigid door hinge drives a polar cam and a radial slotted arm together.
 * t = tan(theta/2). A fixed radial follower sees a pitch radius R+L*t;
 * its coordinate is stroke=L*t and its linear spring pushes toward the cam.
 * Positive pitch radius makes the outward contact normal's axial component
 * strictly positive, so the axial static reserve signs the normal reaction.
 * Virtual work sends the seated axial reserve to the hinge through
 * dx/dtheta = L(1+t²)/2; subtract the declared opposing hinge moment.
 * No torque is claimed when the contact reserve is not provably nonnegative.
 * The shoe is the intersection of the SAME arm with the fixed y=H rail
 * (arm direction (sin theta,cos theta)). Its slot radius is H/cos theta.
 * The round shoe is captured by the rectangular slot's radial and lateral
 * limits. This is the nominal zero-skew intersection; friction, inertia,
 * finite cam follower radius, tolerance play, shock and damping are excluded.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { add, mul, pt, recip, sqr, sub, type I } from "./interval";

export interface HeldCloserInput {
  range: I; camBaseMm: number; camRiseMm: number; preloadN: number; springNPerMm: number;
  openingLoadN: I; strokeLimitMm: number; railHeightMm: number; shoeRadiusMm: number;
  slotInnerMm: number; slotOuterMm: number; slotHalfWidthMm: number; hingeResistanceNmm?: number;
}
export const HELD_CLOSER_PRESETS = (() => {
  const met: HeldCloserInput = { range:[0,.375], camBaseMm:15, camRiseMm:8, preloadN:12,
    springNPerMm:2, openingLoadN:[3,5], strokeLimitMm:5, railHeightMm:30,
    shoeRadiusMm:2, slotInnerMm:25, slotOuterMm:46, slotHalfWidthMm:3, hingeResistanceNmm:12 };
  return {met,"cam-short":{...met,openingLoadN:[14,16] as I},"shoe-short":{...met,slotOuterMm:38},unknown:{...met,range:[0,.7] as I}};
})();
const sha = (x: unknown) => "sha256:" + sha256HexOf(canonicalJson(x));
function margins(x: HeldCloserInput, t: I) {
  const stroke=mul(pt(x.camRiseMm),t);
  const cosReciprocal=(a:number) => {
    const aa=sqr(pt(a)); return mul(add(pt(1),aa),recip(sub(pt(1),aa)));
  };
  const positionLo=mul(pt(x.railHeightMm),cosReciprocal(t[0]));
  const positionHi=mul(pt(x.railHeightMm),cosReciprocal(t[1]));
  const r:I=[positionLo[0],positionHi[1]];
  const cam=sub(add(pt(x.preloadN),mul(pt(x.springNPerMm),stroke)),x.openingLoadN);
  const derivative=mul(mul(pt(.5),pt(x.camRiseMm)),add(pt(1),sqr(t)));
  return {
    cam, return:sub(mul(cam,derivative),pt(x.hingeResistanceNmm??0)),
    stroke:sub(pt(x.strokeLimitMm),stroke),
    inner:sub(sub(r,pt(x.shoeRadiusMm)),pt(x.slotInnerMm)),
    outer:sub(sub(pt(x.slotOuterMm),r),pt(x.shoeRadiusMm)),
    flank:sub(pt(x.slotHalfWidthMm),pt(x.shoeRadiusMm)),
  };
}
const keys=["cam","stroke","inner","outer","flank","return"] as const;
type Bounds=ReturnType<typeof margins>;
type Result="met"|"short"|"not proven";
export function proveHeldCloser(value: HeldCloserInput) {
  const {range,openingLoadN,...rest}=value;
  const input:HeldCloserInput={...rest,hingeResistanceNmm:rest.hingeResistanceNmm??0,range:[...range],openingLoadN:[...openingLoadN]};
  if(Object.values(input).flat().some(n=>typeof n!=="number"||!Number.isFinite(n)))
    throw new TypeError("Held closer requires finite numbers");
  const supported=input.range.length===2&&input.openingLoadN.length===2
    &&range[0]>=0&&range[0]<range[1]&&range[1]<=.5 &&openingLoadN[0]>=0&&openingLoadN[0]<=openingLoadN[1]
    &&openingLoadN[1]<=1e6&&Object.values(rest).every(n=>n>=0&&n<=1e6)
    &&input.hingeResistanceNmm!>=0&&input.hingeResistanceNmm!<=1e6&&input.camBaseMm>0&&input.railHeightMm>0&&input.shoeRadiusMm>0&&input.slotOuterMm>input.slotInnerMm;
  const bounds=supported?margins(input,input.range):null;
  const rowData=keys.map(key=>{
    const at=key==="outer"||key==="stroke"?range[1]:range[0];
    const point=supported?margins({...input,openingLoadN:pt(openingLoadN[1])},pt(at))[key]:null;
    const stored=bounds?.[key]??null;
    const coupled=key!=="return"||Boolean(bounds&&bounds.cam[0]>=0);
    const status:Result=!coupled?"not proven":stored&&stored[0]>=0?"met":point&&point[1]<0?"short":"not proven";
    return {key,relation:"≥" as const,limit:0,units:key==="cam"?"N":key==="return"?"N·mm":"mm",status,
      failure:status==="short"?{t:at,loadN:openingLoadN[1]}:null};
  });
  const verdict:Result=rowData.some(x=>x.status==="short")?"short":rowData.every(x=>x.status==="met")?"met":"not proven";
  const stop=!supported?"unsupported-domain":verdict==="short"?"witnessed-limit":verdict==="met"?null:"margin-unresolved";
  const verifiedRange=verdict==="met"?input.range:null;
  const poses=supported?input.range.map(t=>{
    const u=pt(t),u2=sqr(u),den=recip(sub(pt(1),u2));
    return {t,camStrokeMm:mul(pt(input.camRiseMm),u),
      shoeXMm:mul(pt(input.railHeightMm),mul(mul(pt(2),u),den)),
      shoeRadialMm:mul(pt(input.railHeightMm),mul(add(pt(1),u2),den))};
  }):null;
  const travel={input,verifiedRange,stored:bounds as Bounds|null,poses};
  const obstacles={verdict,stop,rows:rowData};
  const head={schema:"mutiny.spatial/2" as const,kind:"held-closer" as const,
    travelDigest:sha({input,verifiedRange}),obstacleDigest:sha(obstacles)};
  return {...head,travel,obstacles,digest:sha(head),storedDigest:sha({...head,travel,obstacles})};
}
export type HeldCloserWitness=ReturnType<typeof proveHeldCloser>;
