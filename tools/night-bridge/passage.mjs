// SPDX-License-Identifier: Apache-2.0
import {solveGraph} from '../../packages/bim-lint/src/geometry/joint-graph.ts';
import {readGraph} from '../../packages/bim-lint/src/geometry/joint-graph-witness.ts';
import {proveSpan} from '../../packages/bim-lint/src/geometry/r25-m174.ts';
import {readSpanBinding} from '../../packages/bim-lint/src/geometry/r25-m174-witness.ts';
import {canonicalize,sha256HexOf} from '../../packages/bim-kernel/src/authorship/canonical.ts';
import {declarations,sites,toothCoupon,END} from './yard.mjs';
import {inspect,seal,summarize} from './reader.mjs';

export const hash=value=>'sha256:'+sha256HexOf(canonicalize(value));
// A tiny per-page cache for invariant swing-drive certificates. Read back
// serialized copies every time, never mutable proof objects or stale verdicts.
const fixed=new Map();
function proof(name,request){
  if(name!=='M176.mechanism'&&name!=='M177.mechanism') return solveGraph(request);
  const key=hash(request);
  if (!fixed.has(key)) fixed.set(key,JSON.stringify(solveGraph(request)));
  return JSON.parse(fixed.get(key));
}
export function issue(input){
  const graphs=Object.fromEntries(Object.entries(declarations(input)).map(([key,request])=>[key,proof(key,request)]));
  const coupon=proveSpan(toothCoupon),answer=summarize(graphs,coupon,sites,END);
  return JSON.stringify(seal({schema:'tideglass.night-bridge/1',input,graphs,coupon,answer},hash));
}
export function verify(raw,input){
  try{
    return inspect(JSON.parse(raw),{input,questions:declarations(input),toothCoupon,sites,end:END},
      readGraph,readSpanBinding,hash);
  }catch(e){return {ok:false,reason:String(e.message??e)};}
}
