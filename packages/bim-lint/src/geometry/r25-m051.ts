// SPDX-License-Identifier: Apache-2.0
/** M051. Four-layer synthetic blind. All critical events split the lift axis
 * in closed slabs. The driver domain of every slab retains the full tilt axis.
 * A truncated 2D cell list is never advertised as a rectangular lift range.
 */
import { solveGraph } from "./joint-graph";
import { evaluateGraph, graphSplit, readGraph, type Band, type GraphTree, type GraphRequest } from "./joint-graph-witness";
import { routeTensionQuestion } from "./routed-tension-witness";
import { tierSha } from "./tier-pave-witness";
import { blind051Stages, sameBlind051, type Blind051 } from "./r25-m051-witness";
export type { Blind051 };

export function blind051Fixture(edits:Partial<Blind051>={}):Blind051 {
  return { liftM:.105, tiltDeg:28, pocketM:.017, padMu:[.6,.7], slatWeightN:[.95,1.05],
    tapeN:[0,1.4], detentCapN:2.5, cordFreeM:[.94,.95], cordRateNPerM:[60,70],
    cordN:[1,8], holdCapN:3, glassYM:.060, maxDepth:4, ...edits };
}
export const BLIND051_PRESETS = {
  met:blind051Fixture(), short:blind051Fixture({detentCapN:1.6}),
  unknown:blind051Fixture({glassYM:.035}), partial:blind051Fixture({pocketM:.010}),
};

type Stage = ReturnType<typeof blind051Stages>[number];
type Failure = { id:string; at:readonly Band[]; measured:Band; relation:string; limit:number };
const question = (s: Stage): GraphRequest => routeTensionQuestion(s.fixture).request;
function evidence(stage: Stage, tree: GraphTree) {
  const request = question(stage), { graph:g } = request;
  const { bounds, count, attachments, eyes } = stage;
  const cells: (readonly Band[])[] = [];
  function collect(t: GraphTree, box:readonly Band[]) {
    if ("split" in t) {
      const [l,r]=graphSplit(box,t.split,t.cut);
      collect(t.left,l); collect(t.right,r);
    } else cells.push(box);
  }
  const box = g.drivers.map(d=>d.range);
  collect(tree,box);
  const state = evaluateGraph(g,box,[]);
  const spans = attachments.map(a=>({slat:a.slat, from:a.from, to:a.to,
    gapM:state.expr(a.gapM).v, tensionN:state.expr(a.loadN).v,
    support:a.slat<=count?"detents":"taut ladder"}));
  const reaction = request.graph.hooks!.require
    .filter(r=>r.id.includes("pad normal") || r.id.includes("per detent") || r.id.includes("cord preload"))
    .map(r=>({id:r.id,bandN:state.expr(r.value).v}));
  return { count, bounds, eyes, spans, reaction, cells };
}
const model = "M051/reinforced-ladder/1";
const schema = "mutiny.spatial/3";
type Entry = { tree:GraphTree; summary:ReturnType<typeof solveGraph>["summary"] };
function readStage(stage:Stage,entry:Entry) {
  const request=question(stage), {graph}=request;
  const checked=readGraph({schema,kind:"joint-graph",request,route:[],proof:[entry.tree],summary:entry.summary},request);
  if (checked.status!=="ok") throw Error(checked.reason);
  const {summary}=checked;
  const {cells,...detail}=evidence(stage,entry.tree);
  // Readings in stopped slabs describe only the failed row. Do not expose
  // nominal span predictions for a mode that could not be established.
  const rule=graph.hooks!.require.find(r=>r.id===summary.failure);
  let failure:Failure|null=null;
  if (rule) {
    for (const at of cells.slice(summary.prefix)) {
      const {expr}=evaluateGraph(graph,at,[]);
      if (graph.guards?.some(g => {
        const [lo,hi]=expr(g.value).v;
        return g.relation===">"?lo<=g.limit:g.relation===">="?lo<g.limit:hi>g.limit;
      })) continue;
      const {id,relation,limit}=rule, measured=expr(rule.value).v;
      if (relation==="<="?measured[0]>limit:relation===">="?measured[1]<limit:measured[1]<=limit) {
        failure={id,at,measured,relation,limit};
        break;
      }
    }
    if (!failure) throw Error("missing physical witness");
  }
  return {count:stage.count, bounds:stage.bounds, summary, failure,
    contacts:summary.verdict==="clear"?{eyes:detail.eyes,spans:detail.spans,reaction:detail.reaction}:null};
}
function replay(input:Blind051,entries:Entry[]) {
  const stages=blind051Stages(input);
  if (!Array.isArray(entries) || entries.length<1 || entries.length>stages.length) throw Error("missing lift");
  const slabs: ReturnType<typeof readStage>[]=[];
  for (const stage of stages) {
    const slab=readStage(stage,entries[stage.count]!);
    slabs.push(slab);
    if (slab.summary.verdict!=="clear") break;
  }
  if (entries.length!==slabs.length) throw Error("unexpected lift continuation");
  const last=slabs.at(-1)!, whole=last.summary.verdict==="clear";
  const prefix=whole?last.bounds[1]:last.bounds[0];
  return { slabs, verifiedM:prefix>0?[0,prefix] as Band:null, verifiedEndIncluded:whole,
    verdict:whole?"met":last.summary.failure?"short":"not proven",
    stop:last.summary.failure??last.summary.stop, failure:last.failure } as const;
}
type Raw = { schema:typeof schema; model:typeof model; input:Blind051; entries:Entry[]; answer:ReturnType<typeof replay> };
export function sealBlind051({schema,model,input,entries,answer}:Raw) {
  const declared={schema,model,input,answer};
  return {...declared, entries, declaredDigest:tierSha(declared), storedDigest:tierSha(entries)};
}
export type Blind051Receipt = ReturnType<typeof sealBlind051>;
export function solveBlind051(f:Blind051) {
  const input=structuredClone(f),entries:Entry[]=[];
  for (const stage of blind051Stages(input)) {
    const {summary,proof}=solveGraph(question(stage));
    entries.push({summary,tree:proof[0]!});
    if(summary.verdict!=="clear") break;
  }
  return sealBlind051({schema,model,input,entries,answer:replay(input,entries)});
}
/** Rebuild branch boundaries, route, joints, actual pads, loads, limits and
 * G2 pairs from the fixture. No call to solveGraph or to a sampled pose. */
export function readBlind051(raw:unknown,expected?:Blind051) {
  try {
    const w=raw as Blind051Receipt;
    if (w.schema!==schema || w.model!==model || expected&&!sameBlind051(expected,w.input))
      throw Error("fixture mismatch");
    const {input,entries}=w;
    const answer=replay(input,entries);
    if (!sameBlind051(answer,w.answer)) throw Error("contact law or coverage mismatch");
    if (!sameBlind051(sealBlind051({schema,model,input,entries,answer}),w)) throw Error("invalid seal");
    return {status:"ok",answer} as const;
  } catch(e) {
    return {status:"rejected",reason:String(e)} as const;
  }
}
