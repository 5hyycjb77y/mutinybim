// SPDX-License-Identifier: Apache-2.0
/**
 * Pure geometry, not a free-ring solve. For polar direction c=cos(2θ), axes R±w,
 * e=w/R and s=sqrt(1−2ec+e²), the exact ellipse radius is R(1−e²)/s.
 * The deficit from R(1+ec), after rationalizing the difference, is
 * R e²(1−c²)(3+2ec−e²) / (s((1+ec)s+1−e²)).
 * No assumed relation between arithmetic-mean R and perimeter-equivalent fit.
 * This bounds the obstacle correction only, not the re-equilibrated ring position.
 * At the old contact edge the first-order gap vanishes cubically, so no nonzero
 * uniform error bound on the ring itself could certify the entire open interval.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { add, mul, pt, sub, sqr, recip, sqrtI, type I } from "./interval";
import { SPATIAL_SCHEMA } from "./spatial-schema";

export interface FlexsplineRemainderInput {
  meanRadiusMm: number;
  amplitudeMm: number;
  cos2: I;
  budgetMm: number;
}
const sha = (x: unknown) => `sha256:${sha256HexOf(canonicalJson(x))}`;
export function proveFlexsplineRemainder(i: FlexsplineRemainderInput) {
  const { meanRadiusMm: r, amplitudeMm: w, cos2: c, budgetMm: budget } = i;
  if (!Array.isArray(c) || c.length !== 2 || ![r,w,c[0],c[1],budget].every(Number.isFinite))
    throw new TypeError("Expected finite radius, amplitude, coordinate band and budget");
  const input = { meanRadiusMm:r, amplitudeMm:w, cos2:[c[0],c[1]] as I, budgetMm:budget };
  const e=mul(pt(w),recip(pt(r)));
  const supported=r>=1 && r<=1000 && w>=0 && e[1]<=.1 && c[0]>=-1 && c[0]<=c[1] && c[1]<=1 && budget>=0;
  let boundMm: I | null=null;
  if (supported) {
    if (w===0 || (c[0]===c[1] && Math.abs(c[0])===1)) boundMm=[0,0];
    else {
      const ee=sqr(e), ec=mul(e,c);
      const twoEc=mul(pt(2),ec), one=pt(1), s=sqrtI(add(sub(one,twoEc),ee));
      const a=mul(mul(pt(r),ee),mul(sub(one,sqr(c)),sub(add(pt(3),twoEc),ee)));
      const b=mul(s,add(mul(add(one,ec),s),sub(one,ee)));
      const v=mul(a,recip(b)); boundMm=[Math.max(0,v[0]),v[1]];
    }
  }
  const status=boundMm && boundMm[1]<=budget ? "met" : boundMm && boundMm[0]>budget ? "short" : "not proven";
  const travel={input,requested:input.cos2,verified:boundMm?input.cos2:null};
  const claims={status, relation:"≤", limitMm:budget, stop:supported?(status==="not proven"?"budget-straddled":null):"unsupported-domain", equilibrium:"not proven", toothContact:"not proven"};
  const obstacles={...claims,boundMm};
  const head={schema:SPATIAL_SCHEMA,kind:"flexspline-remainder",travelDigest:sha(travel),obstacleDigest:sha(claims)};
  const body={...head,travel,obstacles};
  return {...body,digest:sha(head),storedDigest:sha(body)};
}
