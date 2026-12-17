// SPDX-License-Identifier: Apache-2.0
import {solveGraph} from "../../packages/bim-lint/src/geometry/joint-graph.ts";
import {readGraph,evaluateGraph,inspectGraph} from "../../packages/bim-lint/src/geometry/joint-graph-witness.ts";
import {conveyorFixture276,proveConveyor276,readConveyor276} from "../../packages/bim-lint/src/geometry/r25-m276.ts";
import {canonicalize,sha256HexOf} from "../../packages/bim-kernel/src/authorship/canonical.ts";
import {questions,stageSpecs,SETUP} from "./questions.mjs";
import {verifyPacket} from "./grain-witness.mjs";

const schema = "tideglass.grain-leg/1";
export const hash = v => "sha256:" + sha256HexOf(canonicalize(v));
const specification = f => ({
  input:{fixture:{...f},dimensions:{...SETUP,hatch:[...SETUP.hatch],reach:[...SETUP.reach]},
    law:"isolated horizontal point from top lip at held belt speed; no air drag, collisions or grain interactions",
    program:"v(u)=1.75+(vMid-1.75)*4u(1-u); 0 <= u <= 1",
    loader:"two serial, synchronised four-roller modules; each 4+q m; |slew| <= setting"},
  questions:questions(f), stages:stageSpecs(conveyorFixture276),
});
export function solveRun(f) {
  const spec = specification(f);
  const graphs = Object.fromEntries(Object.entries(spec.questions).map(([id,q]) => [id,solveGraph(q)]));
  const stages = spec.stages.map(proveConveyor276);
  const mid=readPoint(graphs.middle);
  const midpoint=mid && {u:0.5, xAtSillMm:mid[0], lipXmm:f.lip, hoodXmm:f.hood,
    aboveHoodAtCrossingMm:mid[1][1]<0 ? [-mid[2][1],-mid[2][0]] : null};
  const answer = {verdict:"Clear",statuses:{},ranges:{},reasons:{},midpoint};
  function collect(key,status,range,reason) {
    answer.statuses[key] = status;
    answer.ranges[key] = range;
    answer.reasons[key] = reason;
    if (status === "short") answer.verdict = "Blocked";
    else if (status === "not proven" && answer.verdict === "Clear") answer.verdict = "Not proven";
  }
  for (const [id,w] of Object.entries(graphs)) {
    const s = w.summary;
    collect(id,{clear:"met",blocked:"short",not_proven:"not proven"}[s.verdict],s.verified,s.failure ?? s.stop);
  }
  stages.forEach(({answer:a},i) => collect("stage"+(i+1),a.status,a.verifiedM && [a.verifiedM],a.reason));
  const {input} = spec, packet = {schema,input,graphs,stages,answer};
  return {...packet,digest:hash({schema,input,answer}),storedDigest:hash(packet)};
}
export function readRun(packet, fixture) {
  try {
    return verifyPacket(packet,specification(fixture),{readGraph,readConveyor276,evaluateGraph,canonicalize,hash});
  } catch (error) { return {accepted:false,reason:String(error)}; }
}
// Use reader-enclosed intervals only. A bad midpoint is a separate, directly
// recomputed singleton witness, not the end of the certified clear prefix.
export function readPoint(w) {
  const graph = w.request.graph;
  if (w.summary.verdict === "not_proven") return null;
  const state = evaluateGraph(graph,graph.drivers.map(driver => driver.range),[]);
  return graph.rows.map(r => state.expr(r.value).v);
}
export function receipts(packet) {
  const ranges = {};
  for (const [name,w] of Object.entries(packet.graphs)) {
    ranges[name] = w.summary.verdict === "clear" ? inspectGraph(w).rows.map(r => r.achieved) : null;
  }
  ranges.middle = readPoint(packet.graphs.middle);
  ranges.stock = packet.stages.map(s => s.answer.status === "met" ? inspectGraph(s.witness).rows[1].achieved : null);
  return ranges;
}
