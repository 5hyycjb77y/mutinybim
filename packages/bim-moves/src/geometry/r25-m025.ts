// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "./joint-graph";
import { evaluateGraph, readGraph, type GraphWitness } from "./joint-graph-witness";
import { paveNdSha } from "./pave-nd-witness";
import { checkM025Physics, m025Question, sameM025, type M025Fixture } from "./r25-m025-witness";

export function m025Fixture(edit:Partial<M025Fixture>={}):M025Fixture {
  return {openDeg:60,armM:.26,railM:[.24,.55],shoeRadiusM:.012,channelM:.026,
    camRadiusM:.015,eccentricM:.006,rollerRadiusM:.005,guideM:[.008,.032],freeAtM:.008,
    springNPerM:[18000,20000],dashpotNsPerM:[900,1300],shoeMu:[.04,.1],closingRadPerS:[0,.45],
    chartMaxRadPerS:.6,hingeResistanceNm:.26,...edit};
}
export const M025_PRESETS={
  met:m025Fixture(),short:m025Fixture({railM:[.255,.55]}),unknown:m025Fixture({closingRadPerS:[0,.7]}),
  weak:m025Fixture({hingeResistanceNm:5}),unseated:m025Fixture({freeAtM:.018}),
};
const native={replay:readGraph,evaluate:evaluateGraph};
const schema="mutiny.spatial/2",kind="m025-quiet-arc";
export function sealM025(fixture:M025Fixture,w:GraphWitness,answer:ReturnType<typeof checkM025Physics>){
  const {cells,...answers}=answer;
  const claims={schema,kind,fixture,...answers};
  const stored={...claims,cells,w};
  return {...stored,digest:paveNdSha(claims),storedDigest:paveNdSha(stored)};
}
export type M025Receipt=ReturnType<typeof sealM025>;
export function solveM025(raw:M025Fixture) {
  const {request}=m025Question(raw);
  const fixture:M025Fixture=JSON.parse(JSON.stringify(raw));
  const w=solveGraph(request);
  // Break shared input band references on both sides of the graph envelope.
  return JSON.parse(JSON.stringify(sealM025(fixture,w,checkM025Physics(fixture,w,native)))) as M025Receipt;
}
export function readM025(raw:unknown,expected?:M025Fixture) {
  try {
    const {fixture,w}=raw as M025Receipt;
    if(expected&&!sameM025(expected,fixture))throw Error("different M025 input");
    const answer=checkM025Physics(fixture,w,native);
    if(!sameM025(sealM025(fixture,w,answer),raw))throw Error("altered M025 receipt or evidence");
    return {status:"ok" as const,answer};
  } catch(e){return {status:"rejected" as const,reason:String(e)};}
}
