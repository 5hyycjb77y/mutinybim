// SPDX-License-Identifier: Apache-2.0
/** Receipt orchestration only. Authoring lives in model.ts. The two unmodified
 * native zero-import readers own all predicates and every coverage decision. */
import { solveGraph } from "../../packages/bim-lint/src/geometry/joint-graph";
import { paveTier } from "../../packages/bim-lint/src/geometry/tier-pave";
import { readGraph, type GraphSummary, type GraphWitness } from "../../packages/bim-lint/src/geometry/joint-graph-witness";
import { checkTierWitness, tierSha, type TierSummary, type TierWitness } from "../../packages/bim-lint/src/geometry/tier-pave-witness";
import { questions, valid, type Fixture, stamps } from "./model";

type Plan = ReturnType<typeof questions>;
type Graphs = Record<keyof Plan["graph"],GraphWitness>;
type Tiers = Record<keyof Plan["tier"],TierWitness>;
type Body = { graph:Graphs; tier:Tiers };
const schema = "moves.forge-bay/1" as const;
const keys = <T extends object>(x:T) => Object.keys(x) as (keyof T)[];
const sameSet=(x:object,y:object) => Object.keys(x).sort().join("|")===Object.keys(y).sort().join("|");
const check = (ok:boolean,msg:string)=>{if(!ok)throw Error(msg);};
const envelope=(s: GraphSummary)=>s.verdict;
const tierAnswer=(s:TierSummary)=>s.verdict;
export function mapTime(t:number){
  const seg = Math.max(0,Math.min(Math.floor(t),stamps.length-2));
  return stamps[seg]!+(t-seg)*(stamps[seg+1]!-stamps[seg]!);
}
type Verdict = GraphSummary["verdict"];
function combine(items:Verdict[]):Verdict {
  if(items.includes("blocked"))return "blocked";
  return items.includes("not_proven")?"not_proven":"clear";
}
function summarize(g:Record<keyof Graphs,GraphSummary>,t:Record<keyof Tiers,TierSummary>){
  // A counterexample is sufficient. A single permitted pose that clears
  // cannot prove the cone; a failed inflation is never a collision.
  const hit=g.toe.verdict==="blocked" && g.toe.stop==="contact";
  check(!hit || g.travel.verdict!=="clear","incompatible travel and contact answers");
  const travel=hit?"blocked":g.travel.verdict;
  const checks={
    travel, pick:envelope(g.pick),drop:envelope(g.drop),head:envelope(g.head),
    M097:tierAnswer(t.mono),M098:tierAnswer(t.jib),M099:envelope(g.wallJib),
    M265:envelope(g.hydraulic),M266:envelope(g.brakeRun),M267:combine([envelope(g.screwRun),envelope(g.die)])
  };
  const status=combine(Object.values(checks));
  const clearUntil=g.travel.verified?.[0]?mapTime(g.travel.verified[0][1]):null;
  return { status, checks, requested:[0,16],clearUntil,
    contact:hit?{seconds:11,pair:g.toe.failure,first:false}:null,
    travelStop:hit?"toe contact":g.travel.stop,
    // Declared results identify questions + answers, not proof cells or
    // enclosure widths. Everything stored is bound again in storedDigest.
    stops:Object.fromEntries([...Object.entries(g),...Object.entries(t)].map(([key,v])=>[key,v.stop])) };
}
function answers(b:Body) {
  const graph={} as Record<keyof Graphs,GraphSummary>, tier={} as Record<keyof Tiers,TierSummary>;
  for(const key of keys(b.graph))graph[key]=b.graph[key].summary;
  for(const key of keys(b.tier))tier[key]=b.tier[key].obstacles.summary;
  return summarize(graph,tier);
}
function seal(f: Fixture,b:Body,q:Plan,answer:ReturnType<typeof answers>){
  const declared={schema,fixture:f,inputsDigest:tierSha(q),answer};
  const data={...declared,...b,digest:tierSha(declared)};
  return {...data,storedDigest:tierSha(data)};
}
export type Receipt=ReturnType<typeof seal>;
export function prove(f: Fixture):Receipt{
  const fixture={...f}, q=questions(fixture),b:Body={ graph:{} as Graphs,tier:{} as Tiers };
  for(const key of keys(q.graph))b.graph[key]=solveGraph(q.graph[key]);
  for(const key of keys(q.tier))b.tier[key]=paveTier(q.tier[key]).witness;
  return seal(fixture,b,q,answers(b));
}
/** Always bind an imported bundle to the independently supplied controls. */
export function replay(input:unknown, expected: Fixture) {
  try{
    const w=input as Receipt;
    check(w.schema===schema&&valid(expected)&&valid(w.fixture)&&tierSha(w.fixture)===tierSha(expected),"wrong fixture or schema");
    const q=questions(expected);
    check(sameSet(w.graph,q.graph)&&sameSet(w.tier,q.tier),"wrong proof inventory");
    const g={} as Record<keyof Graphs,GraphSummary>,t={} as Record<keyof Tiers,TierSummary>;
    for(const key of keys(q.graph)){
      const result=readGraph(w.graph[key],q.graph[key]);
      if(result.status!=="ok")throw Error(key+": "+result.reason);
      g[key]=result.summary;
    }
    for(const key of keys(q.tier)){
      const result=checkTierWitness(w.tier[key],q.tier[key]);
      if(result.status!=="ok")throw Error(key+": "+result.reason);
      t[key]=result.summary;
    }
    const expectedBody=seal(expected,{graph:w.graph,tier:w.tier},q,summarize(g,t));
    check(sameSet(w,expectedBody)&&tierSha(expectedBody)===tierSha(w),"wrong answer or seal");
    return {status:"ok",receipt:w} as const;
  }catch(e){return {status:"rejected",reason:String(e)} as const;}
}
