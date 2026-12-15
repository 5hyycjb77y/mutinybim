// SPDX-License-Identifier: Apache-2.0
/**
 * Synthetic one-finger, one-mode quasistatic grip against a fixed rigid target.
 * A keyed fixture maintains the contact axis through a cylinder centre or normal
 * to a box face. No friction, moment, slip, grasp stability or continuum accuracy
 * is inferred. Pressure gain includes effective area (MPa × mm² = N); tendon
 * gain is a dimensionless virtual-work ratio. All gains and stiffness are
 * declared independent specimens, not measured here. A hard stop at the target
 * replaces penetration by a compressive normal reaction.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { add, mul, sub, recip, pt, type I } from "./interval";
import { SPATIAL_SCHEMA } from "./spatial-schema";

export interface SoftHandInput {
  readonly range: I;
  readonly object: { readonly kind: "box" | "cylinder" | "unsupported"; readonly centreMm: I; readonly halfDepthMm: I };
  readonly pressureMPa: I;
  readonly areaMm2: I;
  readonly tendonN: I;
  readonly tendonGain: I;
  readonly stiffnessNPerMm: I;
  readonly fingerLengthMm: number;
  readonly keepoutMm: number;
  readonly requiredForceN: number;
  readonly requiredClearanceMm: number;
}
type Grade = "met" | "short" | "not proven";
const keys = ["contact", "normal-force", "tip-clearance"] as const;
type Stop = "unsupported-object" | "unsupported-input" | "linear-domain" | "unresolved" | "witnessed-limit" | null;
const band = (x: unknown): x is I => Array.isArray(x) && x.length === 2 && Number.isFinite(x[0]) && Number.isFinite(x[1]);
const sha = (x: unknown) => `sha256:${sha256HexOf(canonicalJson(x))}`;
const minima = (a: I,b: I): I => [Math.min(a[0],b[0]),Math.min(a[1],b[1])];
const compress = (f: I): I => [Math.max(0,f[0]),Math.max(0,f[1])];

function bounds(i: SoftHandInput, range: I) {
  const gap = sub(i.object.centreMm,i.object.halfDepthMm);
  const f = mul(range,add(mul(i.pressureMPa,i.areaMm2),mul(i.tendonN,i.tendonGain)));
  const free = mul(f,recip(i.stiffnessNPerMm));
  const over = sub(f,mul(i.stiffnessNPerMm,gap));
  return { free, margins: [
    over,
    sub(compress(over),pt(i.requiredForceN)),
    sub(sub(pt(i.keepoutMm),minima(free,gap)),pt(i.requiredClearanceMm)),
  ] as const };
}

export function proveSoftHand(input: SoftHandInput) {
  const i = structuredClone(input);
  if (!i.object || ![i.range,i.object.centreMm,i.object.halfDepthMm,i.pressureMPa,i.areaMm2,i.tendonN,i.tendonGain,i.stiffnessNPerMm].every(band)
    || ![i.fingerLengthMm,i.keepoutMm,i.requiredForceN,i.requiredClearanceMm].every(Number.isFinite)) throw new TypeError("Malformed soft-hand input");
  const bands = [i.range,i.object.centreMm,i.object.halfDepthMm,i.pressureMPa,i.areaMm2,i.tendonN,i.tendonGain,i.stiffnessNPerMm];
  let stop: Stop = i.object.kind !== "box" && i.object.kind !== "cylinder" ? "unsupported-object"
    : bands.some(b=>b[0]<0 || b[0]>b[1] || b[1]>1e6) || i.range[1]>1 || i.range[0]>=i.range[1]
      || i.object.halfDepthMm[0]<=0 || i.object.centreMm[0]<=i.object.halfDepthMm[1] || i.stiffnessNPerMm[0]<.01
      || i.fingerLengthMm<=0 || i.fingerLengthMm>1e6 || [i.keepoutMm,i.requiredForceN,i.requiredClearanceMm].some(n=>n<0 || n>1e6)
      ? "unsupported-input" : null;
  if (!stop && bounds(i,i.range).free[1] > mul(pt(i.fingerLengthMm),recip(pt(10)))[0]) stop="linear-domain";
  const evaluated = stop===null;
  // Contact/reaction increase with command; clearance decreases. These end
  // specimens therefore bound the entire command interval, not samples.
  const endpoints = [i.range[0],i.range[0],i.range[1]];
  const rows = keys.map((key,j)=>{
    const at = endpoints[j]!;
    const margin = evaluated ? bounds(i,pt(at)).margins[j]! : null;
    const status: Grade = !margin ? "not proven" : margin[0]>=0 ? "met" : margin[1]<0 ? "short" : "not proven";
    return { key, relation:"≥" as const, limit:0, units:j===2?"mm":"N", status, at:status==="short"?at:null, margin };
  });
  const verdict: Grade = rows.some(r=>r.status==="short")?"short":rows.every(r=>r.status==="met")?"met":"not proven";
  stop ??= verdict==="short"?"witnessed-limit":verdict==="not proven"?"unresolved":null;
  const travel = { input:i, requested:i.range, verifiedRange:verdict==="met"?i.range:null };
  const obstacles = { verdict, stop, rows };
  const travelDigest=sha(travel), obstacleDigest=sha({verdict,stop,rows:rows.map(({margin:_margin,...r})=>r)});
  const header={schema:SPATIAL_SCHEMA, kind:"soft-hand" as const, travelDigest, obstacleDigest};
  const body={...header,travel,obstacles};
  return {...body,digest:sha(header),storedDigest:sha(body)};
}
const met: SoftHandInput = {range:[.8,1], object:{kind:"cylinder",centreMm:[8,8.1],halfDepthMm:[4,4.1]},
  pressureMPa:[.2,.21],areaMm2:[45,46],tendonN:[9,10],tendonGain:[.5,.55],stiffnessNPerMm:[1.8,2],
  fingerLengthMm:100,keepoutMm:6,requiredForceN:1,requiredClearanceMm:1};
export const SOFT_HAND_PRESETS = {met,short:{...met,range:[.1,.2] as I},unknown:{...met,object:{...met.object,kind:"unsupported" as const}}};
export type SoftHandWitness = ReturnType<typeof proveSoftHand>;
