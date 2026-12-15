// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "./joint-graph";
import { readGraph, evaluateGraph, krawczyk3, type GraphTree, type GraphSummary, type Band } from "./joint-graph-witness";
import { paveNdSha } from "./pave-nd-witness";
import { checkM253Balance, equalM253, m253Question, type M253Fixture } from "./r25-m253-witness";
export type { M253Fixture, M253Finger } from "./r25-m253-witness";

export function m253Fixture(changes:Partial<M253Fixture>={}):M253Fixture{
  return {
    command:[.8,1],halfWidthM:.025,halfHeightM:.022,padOffsetM:.015,
    left:{gapM:.003,areaPerPadM2:.0001,pressurePa:[149500,150500],tendonPerPadN:[7.98,8.02],
      stiffnessNPerM:[2495,2505],muUpper:[.62,.65],muLower:[.62,.65]},
    right:{gapM:.003,areaPerPadM2:.0001,pressurePa:[154500,155500],tendonPerPadN:[7.98,8.02],
      stiffnessNPerM:[2645,2655],muUpper:[.62,.65],muLower:[.62,.65]},
    loadXN:[.95,1.05],loadYN:[-6.05,-5.95],coupleNm:[.215,.225],
    yawLimitDeg:5,strokeM:.006,shelfTopM:-.032,maxDepth:4,...changes,
  };
}
export const M253_PRESETS={
  met:m253Fixture(),
  short:m253Fixture({left:{...m253Fixture().left,muUpper:[.02,.04]}}),
  unknown:m253Fixture({left:{...m253Fixture().left,muUpper:[.02,.68]}}),
};
const schema="mutiny.spatial/2",kind="m253-free-grasp";
type Verdict="met"|"short"|"not proven";
type Proof={summary:GraphSummary;proof:readonly GraphTree[]};
function interpret(f:M253Fixture,proof:Proof){
  const {request,pads,metrics}=m253Question(f);
  const w={schema:"mutiny.spatial/3",kind:"joint-graph",request,route:[],proof:proof.proof,summary:proof.summary};
  const checked=readGraph(w);
  if(checked.status!=="ok")throw Error(checked.reason);
  const {summary}=checked,g=request.graph;
  const verdict:Verdict=summary.verdict==="clear"?"met":summary.verdict==="blocked"?"short":"not proven";
  const leaf=(tree:GraphTree,command:Band)=>{
    if("split" in tree||!tree.inclusion)return null;
    const state=evaluateGraph(g,[command],krawczyk3(g,[command],tree.inclusion).image);
    const rows=g.hooks.require.map(r=>{
      const achieved=state.expr(r.value).v;
      const [lo,hi]=achieved;
      const ok=r.relation===">"?lo>r.limit:r.relation===">="?lo>=r.limit:hi<=r.limit;
      const bad=r.relation===">"?hi<=r.limit:r.relation===">="?hi<r.limit:lo>r.limit;
      const status:Verdict=ok?"met":bad?"short":"not proven";
      return {id:r.id,relation:r.relation,limit:r.limit,achieved,status};
    });
    const values=Object.fromEntries(Object.entries(metrics).map(([id,e])=>[id,state.expr(e).v])) as Record<keyof typeof metrics,Band>;
    const contacts=pads.map(({id,px,py,forceX,forceY,normal,shear,stroke2,cone})=>({
      id,xM:state.expr(px).v,yM:state.expr(py).v,xN:state.expr(forceX).v,yN:state.expr(forceY).v,
      compressionN:state.expr(normal).v,shearN:state.expr(shear).v,strokeM2:state.expr(stroke2).v,frictionN:state.expr(cone).v,
    }));
    if(!checkM253Balance({values,contacts}))throw Error("direct force or moment contradiction");
    return {command,values,contacts,rows};
  };
  type Cell=NonNullable<ReturnType<typeof leaf>>;
  const verified:Cell[]=[],failures:Cell[]=[];
  let ordinal=0;
  function walk(tree:GraphTree,range:Band):void{
    if("split" in tree){
      walk(tree.left,[range[0],tree.cut]);walk(tree.right,[tree.cut,range[1]]);return;
    }
    if(ordinal++<summary.prefix){
      const cell=leaf(tree,range);
      if(!cell||cell.rows.some(r=>r.status!=="met"))throw Error("invalid equilibrium prefix");
      verified.push(cell);
    }else if(summary.failure&&!failures.length&&tree.inclusion){
      const cell=leaf(tree,range)!;
      const withinChart=cell.values.yaw[0]>=-30&&cell.values.yaw[1]<=30&&cell.values.restoring[0]>0;
      if(withinChart&&(summary.stop==="contact"?!!tree.contact:cell.rows.some(r=>r.id===summary.failure&&r.status==="short")))
        failures.push(cell);
    }
  }
  walk(proof.proof[0]!,f.command);
  if(summary.failure&&!failures.length)throw Error("missing failed equilibrium cell");
  return {verdict,reason:summary.failure??summary.stop,verifiedRange:summary.verified?.[0]??null,
    verified,failedCandidate:failures[0]??null};
}
type Answer=ReturnType<typeof interpret>;
export function sealM253(fixture:M253Fixture,answer:Answer,witness:Proof){
  const declared={schema,kind,fixture,answer};
  return {...declared,witness,declaredDigest:paveNdSha(declared),storedDigest:paveNdSha(witness)};
}
export type M253Receipt=ReturnType<typeof sealM253>;
export function solveM253(input:M253Fixture):M253Receipt{
  const fixture=structuredClone(input);
  const {summary,proof}=solveGraph(m253Question(fixture).request);
  const witness={summary,proof};
  return sealM253(fixture,interpret(fixture,witness),witness);
}
/** Rebuild the full graph, including equations and requirements, from the
 * fixture alone. Do not accept expressions, fixtures or answers by digest. */
export function readM253(input:unknown,expected?:M253Fixture){
  try{
    const w=input as M253Receipt;
    if(w.schema!==schema||w.kind!==kind||!equalM253(w,w)||expected&&!equalM253(w.fixture,expected))
      throw Error("wrong fixture or invalid wire data");
    const answer=interpret(w.fixture,w.witness);
    if(!equalM253(w.answer,answer))throw Error("physical answers differ");
    if(!equalM253(w,sealM253(w.fixture,answer,w.witness)))throw Error("envelope or digest mismatch");
    return {status:"ok" as const,answer};
  }catch(e){return {status:"rejected" as const,reason:String(e)};}
}
