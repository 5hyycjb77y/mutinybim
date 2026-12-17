// SPDX-License-Identifier: Apache-2.0
import {solveGraph} from "../../packages/bim-lint/src/geometry/joint-graph.ts";
import {readGraph,inspectGraph} from "../../packages/bim-lint/src/geometry/joint-graph-witness.ts";
import {readM132,solveM132} from "../../packages/bim-lint/src/geometry/r25-m132.ts";
import {readM134,solveM134} from "../../packages/bim-lint/src/geometry/r25-m134.ts";
import {paveNdSha as hash} from "../../packages/bim-lint/src/geometry/pave-nd-witness.ts";
import {questions,fixtures,station,declareSummary,readEnvelope} from "./linkspan-witness.mjs";

const readers={readGraph,readM132,readM134,hash};
export const read=(w,f)=>readEnvelope(w,f,readers);
let reference;
export function solve(settings){
  const fixture={...settings};
  const q=questions(fixture);
  const graphs=Object.fromEntries(Object.entries(q).map(([k,v])=>[k,solveGraph(v)]));
  // Fixed branch-specific mechanism controls are independent of tide and
  // trailer height. Copy, never re-use caller-modifiable evidence.
  reference??=JSON.stringify({torsion:solveM132(fixtures.torsion),bellows:solveM134(fixtures.bellows)});
  const proof={graphs,...JSON.parse(reference)};
  const summary=Object.fromEntries(Object.entries(graphs).map(([k,w])=>[k,declareSummary(w.summary)]));
  const answer={summary,walkDown:proof.torsion.answer.verdict,bellows:proof.bellows.answer.summary.verdict};
  const declaration={...station,fixture,answer};
  return {...declaration,proof,declaredDigest:hash(declaration),storedDigest:hash(proof)};
}
export function check(f){
  // All UI output derives from a round trip of precisely the export text.
  const json=JSON.stringify(solve(f)),packet=JSON.parse(json),result=read(packet,f);
  if(result.status!=="ok")throw Error(result.reason);
  const g=packet.proof.graphs,rows=key=>inspectGraph(g[key]).rows;
  const selected=g["swing:"+f.tideMm],contact=locate(selected);
  return {json,packet,result,rows,selected,contact};
}
// Extract, never invent, a point from the accepted graph. For unpinned
// whole-cell evidence choose its midpoint, not a claimed first touch.
export function locate(w){
  if(w.summary.stop!=="contact")return null;
  function visit(t,lo,hi){
    if("split" in t)return visit(t.left,lo,t.split===0?t.cut:hi)??visit(t.right,t.split===0?t.cut:lo,hi);
    if(!t.contact)return null;
    const {pin,point,pair}=t.contact;
    return {point,pair,pin,fall:pin?.[0]??(lo+hi)/2};
  }
  return visit(w.proof[0],...w.request.graph.drivers[0].range);
}
