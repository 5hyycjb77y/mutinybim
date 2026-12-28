// SPDX-License-Identifier: Apache-2.0
/** A declared unsteered trailer with its hitch at the leader rear-axle midpoint.
 * Angles unwrapped radians; signed leader rear-axle distance metres, curvature 1/m.
 * A scalar angle question only: no vehicle/obstacle envelopes, steering lock,
 * tyre slip, coupling capacity, offset pin, tiller, clothoid or safety claim.
 * Numeric assurance inherits the shared interval sine's hardened host trig,
 * not a formal libm error guarantee.
 */
import { add, exactly, mul, reciprocal, sine, sub, type Interval } from "../interval";

export interface TrailerHitchSegment {
  readonly signedLengthM: number;
  readonly curvaturePerM: number;
}
export interface TrailerHitchInput {
  readonly trailerAxleDistanceM: number;
  readonly initialAngleRad: Interval;
  readonly limitRad: number;
  readonly segments: readonly TrailerHitchSegment[];
}
export type TrailerHitchVerdict = "within_declared_limit" | "outside_declared_limit" | "not_proven";
export interface TrailerHitchWitness {
  readonly schema: "mutiny.trailer-hitch/1";
  readonly assurance: "hardened-host-trig";
  readonly request: TrailerHitchInput;
  /** Uniform power-of-two grid per segment, endpoint encloses every possible initial angle. */
  readonly endpoints: readonly (readonly Interval[])[];
  readonly endRad: Interval;
  readonly rangeRad: Interval;
  readonly verdict: TrailerHitchVerdict;
}
export type TrailerHitchRead =
  | { readonly status: "accepted"; readonly verdict: TrailerHitchVerdict; readonly endRad: Interval; readonly rangeRad: Interval }
  | { readonly status: "rejected"; readonly reason: string };
type Obj = Record<string, unknown>;
function object(v: unknown): v is Obj {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
const exact = (v: Obj, keys: readonly string[]) => Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v,k));
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
function dense(v: unknown): v is readonly unknown[] {
  return Array.isArray(v) && Object.keys(v).length === v.length && Object.keys(v).every((k,i)=>k===String(i));
}
function interval(v: unknown): v is Interval {
  return dense(v) && v.length===2 && num(v[0],-10000,10000) && num(v[1],v[0],10000);
}
function segment(v: unknown): v is TrailerHitchSegment {
  return object(v) && exact(v,["signedLengthM","curvaturePerM"]) && num(v.signedLengthM,-20,20)
    && Math.abs(v.signedLengthM)>=0.001 && num(v.curvaturePerM,-1,1);
}
export function validTrailerHitch(v: unknown): v is TrailerHitchInput {
  return object(v) && exact(v,["trailerAxleDistanceM","initialAngleRad","limitRad","segments"])
    && num(v.trailerAxleDistanceM,0.5,20) && interval(v.initialAngleRad) && v.initialAngleRad[0]>=-1.4 && v.initialAngleRad[1]<=1.4
    && num(v.limitRad,0.001,1.4) && dense(v.segments) && v.segments.length>=1 && v.segments.length<=8
    && v.segments.every(segment) && v.segments.reduce((s,x)=>s+Math.abs(x.signedLengthM),0)<=40;
}
export function hitchSteps(s: TrailerHitchSegment): number {
  let n=1;
  while(Math.abs(s.signedLengthM)/n>0.01) n*=2;
  return n;
}
const eq = (a: Interval,b: Interval) => a[0]===b[0] && a[1]===b[1];
function sameRequest(a: TrailerHitchInput,b: TrailerHitchInput): boolean {
  return a.trailerAxleDistanceM===b.trailerAxleDistanceM && a.limitRad===b.limitRad && eq(a.initialAngleRad,b.initialAngleRad)
    && a.segments.length===b.segments.length && a.segments.every((x,j)=>{ const y=b.segments[j]; return y!==undefined && x.signedLengthM===y.signedLengthM && x.curvaturePerM===y.curvaturePerM; });
}
const hull = (a: Interval,b: Interval): Interval => [Math.min(a[0],b[0]),Math.max(a[1],b[1])];
const contains = (a: Interval,b: Interval) => a[0]<=b[0] && a[1]>=b[1];

/** Independent local certificate check: x'=k-sin(x)/L, |x''| <= (|k|+1/L)/L.
 * Autonomy and uniqueness preserve endpoint order and make each trajectory monotone
 * on a constant-curvature segment (a fixed point cannot be crossed). Thus endpoints
 * enclose the entire segment, not just sample positions. This checker does not
 * import the producer, ask it for a step, or trust its reported summaries.
 */
function checkedEndpoint(x: number, h: number, k: number, length: number): Interval {
  const inv=reciprocal(exactly(length)), ds=exactly(h);
  // Separate leader and follower angular displacements, rather than factoring h.
  const first=add(exactly(x),sub(mul(ds,exactly(k)),mul(mul(ds,inv),sine(exactly(x)))));
  const acc=mul(add(exactly(Math.abs(k)),inv),inv);
  const error=mul(mul(exactly(0.5),mul(ds,ds)),acc)[1];
  return add(first,[-error,error]);
}
export function readTrailerHitchWitness(witness: unknown, expected: TrailerHitchInput): TrailerHitchRead {
  try {
    if(!validTrailerHitch(expected) || !object(witness) || !exact(witness,["schema","assurance","request","endpoints","endRad","rangeRad","verdict"])
      || witness.schema!=="mutiny.trailer-hitch/1" || witness.assurance!=="hardened-host-trig"
      || !validTrailerHitch(witness.request) || !sameRequest(witness.request,expected) || !dense(witness.endpoints)
      || witness.endpoints.length!==expected.segments.length || !interval(witness.endRad) || !interval(witness.rangeRad))
      return {status:"rejected",reason:"invalid or stale declaration"};
    let current=expected.initialAngleRad, range=current;
    let outside=current[0]>expected.limitRad || current[1]<-expected.limitRad;
    for(let j=0;j<expected.segments.length;j++) {
      const s=expected.segments[j], states=witness.endpoints[j];
      if (!s) return {status:"rejected",reason:"missing segment"};
      const n=hitchSteps(s), h=s.signedLengthM/n;
      if(!dense(states) || states.length!==n) return {status:"rejected",reason:"incomplete grid"};
      for(const next of states) {
        if(!interval(next)) return {status:"rejected",reason:"invalid endpoint"};
        const lo=checkedEndpoint(current[0],h,s.curvaturePerM,expected.trailerAxleDistanceM);
        const hi=checkedEndpoint(current[1],h,s.curvaturePerM,expected.trailerAxleDistanceM);
        if(!contains(next,hull(lo,hi))) return {status:"rejected",reason:"endpoint enclosure too small"};
        current=next; range=hull(range,current);
        outside ||= current[0]>expected.limitRad || current[1]<-expected.limitRad;
      }
    }
    // Strict inequalities: exact tangency and unresolved overlap never count as within.
    const verdict: TrailerHitchVerdict=outside?"outside_declared_limit":range[0]>-expected.limitRad && range[1]<expected.limitRad?"within_declared_limit":"not_proven";
    if(witness.verdict!==verdict || !eq(witness.endRad,current) || !eq(witness.rangeRad,range))
      return {status:"rejected",reason:"summary differs from checked endpoints"};
    return {status:"accepted",verdict,endRad:current,rangeRad:range};
  } catch { return {status:"rejected",reason:"malformed receipt"}; }
}
