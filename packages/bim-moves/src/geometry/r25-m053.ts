// SPDX-License-Identifier: Apache-2.0
/** M053 • Synthetic cellular shade. SI; elevation +Z. Two independent
 * guided rails share ONE frictionless routed Hooke member across the head.
 * Proves existence of a static holding reaction at every requested pose,
 * not dynamic stopping, service life or the ability to raise/lower it. */
import { solveGraph } from "./joint-graph";
import { evaluateGraph, graphSplit, readGraph, type Band, type GraphTree, type GraphWitness,
  type GraphRequest, type Reading3, type Scalar } from "./joint-graph-witness";
import { paveNdSha } from "./pave-nd-witness";
import { tensionTwoRailFixture } from "./routed-tension";
import { routeTensionQuestion } from "./routed-tension-witness";
import { auditM053Cell, sameM053, validateM053, type M053Fixture, type ShadeBox } from "./r25-m053-witness";
export type { M053Fixture, ShadeBox } from "./r25-m053-witness";

export function m053Fixture(changes:Partial<M053Fixture> = {}):M053Fixture {
  const rail = (weightN: Band) => ({ weightN, mu:[.35,.43] as Band, padRateNPerM:[2000,2200] as Band, interferenceM:.005 });
  return {
    upperM:[.65,.75], lowerM:[.30,.40], freeM:[1,1.01], springNPerM:[20,22], workingN:[1,18],
    pleatNPerM:[4,5], webWeightN:[1.8,2], relaxedGapM:.20,
    packedGapM:.12, maxGapM:.51, chartEndM:.55,
    upper:rail([10.3,10.4]), lower:rail([11.7,11.8]), maxDepth:6, ...changes,
  };
}
export const M053_PRESETS = {
  met:m053Fixture(),
  short:m053Fixture({ upper:{...m053Fixture().upper,weightN:[19,19.1]} }),
  unknown:m053Fixture({ chartEndM:.23 }),
  partial:m053Fixture({ chartEndM:.39 }),
};
const add = (a:Scalar,b:Scalar):Scalar => ({op:"+",a,b});
const sub = (a:Scalar,b:Scalar):Scalar => ({op:"-",a,b});
const mul = (a:Scalar,b:Scalar):Scalar => ({op:"*",a,b});

/** Ideal guides constrain rail rotations and provide no unmodeled vertical
 * reaction. Uniformly opening pleats have COM (u+l)/2; virtual work gives
 * half the web weight to each rail. Web potential k(g-g0)^2/2 contributes
 * opposite signed forces. The cord contributes +T to both rails, from
 * -dL/du = -dL/dl = 1. Pads can supply either sign, not an arbitrary force. */
export function m053Question(f:M053Fixture) {
  validateM053(f);
  const base = tensionTwoRailFixture(f.workingN[1]);
  const routed = routeTensionQuestion({
    graph:{...base.graph, drivers:base.graph.drivers.map((d,i) => ({...d, range:i ? f.lowerM : f.upperM})),
      maxDepth:f.maxDepth, maxLeaves:128 },
    members:[{...base.members[0]!, freeM:f.freeM, stiffnessNPerM:f.springNPerM}],
  });
  const g = routed.request.graph;
  const lash = [...g.lash], required:Reading3[] = [...g.hooks.require];
  const uncertain = (b:Band):Scalar => ({lash:lash.push(b)-1});
  const row = (id:string,value:Scalar,relation:Reading3["relation"],limit:number):Reading3 => ({id,value,relation,limit});
  const elevation = (frame:number):Scalar => ({op:"point",frame,point:[0,0,0],axis:2});
  const gap = sub(elevation(0),elevation(1));
  const { signedN, length } = routed.measurements[0]!;
  // T=max(0,k(L-L0)). A slack cord supplies no compression, and the
  // existing strict route-taut requirement independently rejects that case.
  const tension = mul(.5,add(signedN,{op:"sqrt",a:{op:"square",a:signedN}}));
  const pleat = mul(uncertain(f.pleatNPerM),sub(gap,f.relaxedGapM));
  const halfWeb = mul(.5,uncertain(f.webWeightN));
  required.push(row("packed gap m",gap,">=",f.packedGapM),row("deployed gap m",gap,"<=",f.maxGapM),
    row("working preload N",tension,">=",f.workingN[0]));
  function brake(name:"upper"|"lower") {
    const rail = f[name];
    const normal = mul(uncertain(rail.padRateNPerM),Math.max(0,rail.interferenceM));
    const capacity = mul(uncertain(rail.mu),normal);
    const downward = add(uncertain(rail.weightN),halfWeb);
    const reaction = sub(name === "upper" ? add(downward,pleat) : sub(downward,pleat),tension);
    required.push(row(name+" pad contact m",rail.interferenceM,">",0),
      row(name+" down-slip reserve N",sub(capacity,reaction),">=",0),
      row(name+" up-slip reserve N",add(capacity,reaction),">=",0));
    return {normal,capacity,reaction};
  }
  const upper = brake("upper"), lower = brake("lower");
  const request:GraphRequest = {
    motion:routed.request.motion, graph:{...g,lash,guards:[row("pleat chart end m",gap,"<=",f.chartEndM)],
      hooks:{inflate:[],require:required}},
  };
  return {request, readings:{gapM:gap,lengthM:length,tensionN:tension,pleatN:pleat,
    upperNormalN:upper.normal, upperCapacityN:upper.capacity, upperReactionN:upper.reaction,
    lowerNormalN:lower.normal, lowerCapacityN:lower.capacity, lowerReactionN:lower.reaction}};
}

type Failure = {id:string; box:ShadeBox; achieved:Band; limit:number; relation:Reading3["relation"]};
function answerOf(f:M053Fixture,w:GraphWitness) {
  const {request,readings} = m053Question(f);
  if (!sameM053(request,w.request)) throw Error("different rail or holding law");
  const native = readGraph(w,request);
  if (native.status !== "ok") throw Error(native.reason);
  const {summary} = native;
  const boxes:ShadeBox[] = [];
  function walk(t:GraphTree,d:readonly Band[]) {
    if ("split" in t) {
      const [a,b] = graphSplit(d,t.split,t.cut);
      walk(t.left,a); walk(t.right,b);
    } else boxes.push([d[0]!,d[1]!]);
  }
  walk(w.proof[0]!,[f.upperM,f.lowerM]);
  const cells = boxes.slice(0,summary.prefix).map(box => {
    auditM053Cell(f,box,null);
    const {expr} = evaluateGraph(request.graph,box,[]);
    const metrics = Object.fromEntries(Object.entries(readings).map(([k,v]) => [k,expr(v).v])) as Record<keyof typeof readings,Band>;
    return {box,metrics};
  });
  let failure:Failure|null = null;
  if (summary.failure) {
    const {id,value,relation,limit} = request.graph.hooks!.require.find(r => r.id === summary.failure)!;
    for (const box of boxes.slice(summary.prefix)) {
      const {expr} = evaluateGraph(request.graph,box,[]);
      if (expr(readings.gapM).v[1] > f.chartEndM) continue;
      const achieved = expr(value).v;
      if (relation === ">" ? achieved[1] <= limit : relation === ">=" ? achieved[1] < limit : achieved[0] > limit) {
        auditM053Cell(f,box,id);
        failure = {id,box,achieved,limit,relation};
        break;
      }
    }
    if (!failure) throw Error("unwitnessed shade failure");
  }
  return {summary,cells,failure};
}
export function sealM053({fixture,witness,answer}:{fixture:M053Fixture;witness:GraphWitness;answer:ReturnType<typeof answerOf>}) {
  const declared = {schema:"mutiny.spatial/2",model:"two-rail-shade/v1",fixture,answer};
  return {...declared,witness,declaredDigest:paveNdSha(declared),storedDigest:paveNdSha(witness)};
}
export type M053Receipt = ReturnType<typeof sealM053>;
export function solveM053(input:M053Fixture) {
  validateM053(input);
  const fixture:M053Fixture = JSON.parse(JSON.stringify(input));
  const witness = solveGraph(m053Question(fixture).request);
  return sealM053({fixture,witness,answer:answerOf(fixture,witness)});
}
export function readM053(raw:unknown, expected?:M053Fixture) {
  try {
    const w = raw as M053Receipt;
    const {fixture,witness} = w;
    if (expected && !sameM053(expected,fixture)) throw Error("wrong fixture");
    const answer = answerOf(fixture,witness);
    if (!sameM053(sealM053({fixture,witness,answer}),w)) throw Error("changed equilibrium evidence");
    return {status:"ok" as const,answer};
  } catch (e) { return {status:"rejected" as const,reason:String(e)}; }
}
