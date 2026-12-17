// SPDX-License-Identifier: Apache-2.0
/** Aligned telescopic belt: two parallel spans grow by extension; a declared
 * take-up changes two return spans by the opposite amount. All nonvarying
 * lengths are combined in fixedLoop. This model is quasistatic and proves
 * declared length/elongation, not tractive effort or a product-specific route.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { add, mul, pt, sub, type I } from "./interval";
import { SPATIAL_SCHEMA } from "./spatial-schema";

type Box=readonly [I,I];
export interface FlexBeltInput {
  readonly extension:I;
  readonly takeup:I;
  readonly fixedLoop:I;
  readonly installedLength:I;
  readonly permittedElongation:I;
  /** Section obstacle rectangles across the declared specimen width, mm. */
  readonly obstacles:readonly Box[];
  /** Fixed longitudinal housing length, mm. */
  readonly baseLength:number;
  /** Complete outer allowances covering pulleys, belt and sag on both runs. */
  readonly overhang:number;
  readonly halfHeight:number;
}
type Point=readonly [number,number,number,number];
const assumptions=["Two aligned spans add twice extension; two take-up spans subtract twice take-up.",
  "Fixed loop is the zero-driver length; both shortening spans start at least baseLength long.",
  "Outer section allowances cover all rollers, spans and sag; obstacles are projected across full width.",
  "No traction, force, load, wear, tracking or control dynamics are inferred."];
export const flexBeltFixture:FlexBeltInput={extension:[0,15],takeup:[0,5],fixedLoop:[1050,1051],installedLength:[1020,1022],
  permittedElongation:[0,64],obstacles:[[[0,100],[42,85]]],baseLength:450,overhang:17,halfHeight:30};
const sha=(x:unknown)=>`sha256:${sha256HexOf(canonicalJson(x))}`;
export function proveFlexBelt(input:FlexBeltInput) {
  const a=structuredClone(input);
  const finite=(v:number)=>Number.isFinite(v)&&Math.abs(v)<=1e6;
  const ranges=[a.extension,a.takeup,a.fixedLoop,a.installedLength,a.permittedElongation];
  if(!ranges.every(r=>Array.isArray(r)&&r.length===2&&r.every(finite)&&r[0]<=r[1])||
    ![a.baseLength,a.overhang,a.halfHeight].every(finite)||!Array.isArray(a.obstacles)||a.obstacles.length>128||
    !a.obstacles.every(b=>b.length===2&&b.every((r: unknown)=>Array.isArray(r)&&r.length===2&&r.every(finite)&&r[0]<=r[1])))throw new TypeError("Malformed belt declaration");
  const rectangle:Box=[[-a.overhang,add(add(pt(a.baseLength),pt(a.extension[1])),pt(a.overhang))[1]],[-a.halfHeight,a.halfHeight]];
  const fit=(x:Box,y:Box)=>x.some((r,k)=>r[1]<y[k]![0]||r[0]>y[k]![1]);
  const clear=a.obstacles.every(o=>fit(rectangle,o));
  const baseSupported=ranges.every(r=>r[0]>=0)&&a.installedLength[0]>0&&a.baseLength>0&&a.overhang>=0&&a.halfHeight>0
    // Each shortening span must still be nonnegative at maximum shortening.
    && a.takeup[1]<a.baseLength&&a.fixedLoop[0]>add(pt(a.baseLength),pt(a.baseLength))[1];
  const value=([x,t,f,l]:Point)=>sub(add(pt(f),mul(pt(2),sub(pt(x),pt(t)))),pt(l));
  const lowPoint:Point=[a.extension[0],a.takeup[1],a.fixedLoop[0],a.installedLength[1]];
  const highPoint:Point=[a.extension[1],a.takeup[0],a.fixedLoop[1],a.installedLength[0]];
  const lo=value(lowPoint),hi=value(highPoint);
  const failure=!baseSupported?null:lo[1]<a.permittedElongation[0]?{at:lowPoint,row:"minimum-elongation"}:
    hi[0]>a.permittedElongation[1]?{at:highPoint,row:"maximum-elongation"}:null;
  const meets=baseSupported&&lo[0]>=a.permittedElongation[0]&&hi[1]<=a.permittedElongation[1]&&clear;
  const verdict=meets?"met":failure?"short":"not_proven";
  const stop=meets?"certified":failure?"violated-length":!baseSupported?"unsupported-domain":clear?"unresolved-limit":"outer-overlap";
  const rows=["minimum-elongation","maximum-elongation","clearance"].map((id)=>({
    id,relation:id==="minimum-elongation"?"≥":id==="maximum-elongation"?"≤":">",
    limit:id==="minimum-elongation"?a.permittedElongation[0]:id==="maximum-elongation"?a.permittedElongation[1]:0,
    status:meets?"met":failure?.row===id?"short":"not_proven",
  }));
  const travel={input:a,verified:meets?[a.extension,a.takeup]:null};
  const obstacles={verdict,stop,rows,failure};
  const head={schema:SPATIAL_SCHEMA,kind:"flex-belt" as const,assumptions,travelDigest:sha(travel),obstacleDigest:sha(obstacles)};
  const stored={...head,travel,obstacles};
  return {...stored,digest:sha(head),storedDigest:sha(stored)};
}
