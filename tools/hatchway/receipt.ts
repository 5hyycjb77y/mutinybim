// SPDX-License-Identifier: Apache-2.0
import {solveGraph} from "../../packages/bim-lint/src/geometry/joint-graph";
import {readGraph,type GraphSummary,type GraphWitness} from "../../packages/bim-lint/src/geometry/joint-graph-witness";
import {tierSha} from "../../packages/bim-lint/src/geometry/tier-pave-witness";
import {questions,valid,type Fixture} from "./model";
type K=keyof ReturnType<typeof questions>;
type Proofs=Record<K,GraphWitness>;
type Checks=Record<K,GraphSummary>;
const schema="moves.hatchway/1";
function summarize(s:Checks,f:Fixture){
 const hit=s.ventPin.verdict==="blocked"&&s.ventPin.stop==="contact";
 const analytic=Math.atan2(f.trayMm,350)*180/Math.PI;
 const verdict=hit?"blocked":s.vent.verdict;
 const vaultPin=[s.vaultPinA,s.vaultPinB].find(v=>v.verdict==="blocked"&&v.stop==="contact");
 const vault=s.vaultA.verdict==="clear"&&s.vaultB.verdict==="clear"?"clear":vaultPin?"blocked":"not_proven";
 return {verdict,stop:hit?"contact":s.vent.stop,requested:[0,110],prefixDeg:(s.vent.verified?.[0]?.[1]??0)*110,
  witness:hit?{angleDeg:analytic,between:s.ventPin.failure,firstContact:false}:null,
  ventPark:[s.ventClosed.verdict,s.ventOpen.verdict],
  lidPark:[s.lidClosed.verdict,s.lidOpen.verdict],lidPrefixDeg:(s.lid.verified?.[0]?.[1]??0)*90,
  lidWitness:s.lidPin.verdict==="blocked"?{angleDeg:53.13,between:s.lidPin.failure,firstContact:false}:null,
  scope:{force:s.force.verdict==="clear"?"met":s.force.stop==="limit"?"short":"not_proven",area:verdict==="clear"&&s.force.verdict==="clear"&&s.area.verdict==="clear"?"met":"not_proven",lift:s.lift.verdict==="clear"?"met":"not_proven",sequence:s.sequence.verdict==="clear"?"met":"not_proven",vault,vaultPair:vaultPin?.failure??null,travel:s.travel.verdict==="clear"?"met":"not_proven"}};
}
const seal=(fixture:Fixture,proofs:Proofs,summary:ReturnType<typeof summarize>)=>{
 const declar={schema,fixture,inputsDigest:tierSha(questions(fixture)),summary};
 const body={...declar,digest:tierSha(declar),proofs};
 return {...body,storedDigest:tierSha(body)};
};
export function prove(f:Fixture){
 const fixture={...f}, q=questions(fixture);
 const keys=Object.keys(q) as K[];
 const proofs=Object.fromEntries(keys.map(k=>[k,solveGraph(q[k])])) as Proofs;
 return seal(fixture,proofs,summarize(Object.fromEntries(keys.map(k=>[k,proofs[k].summary])) as Checks,fixture));
}
export function replay(w:unknown,f:Fixture){
 try{
  const packet=w as ReturnType<typeof prove>;
  if(!valid(f)||!valid(packet.fixture)||tierSha(f)!==tierSha(packet.fixture)||packet.schema!==schema)throw Error("stale fixture or schema");
  const q=questions(f),keys=Object.keys(q) as K[];
  if(Object.keys(packet.proofs).length!==keys.length)throw Error("bad proof inventory");
  const checked={} as Checks;
  for(const k of keys){
   const got=readGraph(packet.proofs[k],q[k]);
   if(got.status!=="ok")throw Error(k+": "+got.reason);
   checked[k]=got.summary;
  }
  const rebuilt=seal(f,packet.proofs,summarize(checked,f));
  if(tierSha(rebuilt)!==tierSha(packet))throw Error("declared or stored answer changed");
  return {status:"ok",summary:rebuilt.summary} as const;
 }catch(e){return {status:"rejected",reason:String(e)} as const;}
}
