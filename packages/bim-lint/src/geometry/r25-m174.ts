// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "./joint-graph";
import { readGraph, type Band, type GraphWitness } from "./joint-graph-witness";
import { readSpanBinding, spanGraph, validSpan, type MeshSeat, type SpanAnswer, type SpanInput } from "./r25-m174-witness";

export interface SpanReceipt {
  model:"r25-m174/v1"; fixture:SpanInput; answer:SpanAnswer;
  cells:{deg:Band;tooth:number;seats:MeshSeat[];graph:GraphWitness;end:GraphWitness|null}[];
}
export const spanFixture = ():SpanInput => ({
  endDeg:30, weightN:[950,1000], eccentricMm:100, faceMm:36, missing:-1, budget:6,
});

function seat(f:SpanInput,deg:Band,index:number):MeshSeat{
  const phaseDeg:Band=[deg[0]-10*index,deg[1]-10*index];
  // t=(12/13)Δq radians at R=1 m; z=(5/13)t. Integer numerator
  // exact here; nearest nonzero fractional part >=1/30420.
  const range=(n:number,d:number):Band=>[
    Math.floor(n*phaseDeg[0]*(phaseDeg[0]<0?3141593:3141592)/d),
    Math.ceil(n*phaseDeg[1]*(phaseDeg[1]<0?3141592:3141593)/d),
  ];
  return {index,sectorPresent:index!==f.missing,phaseDeg,
    actionUm:range(12,180*13),heightUm:range(60,180*169)};
}

/** One rising stroke of a synthetic rolling-lift sector. The motor
 * pulls at the hub; its reaction at the rack turns the sector. Every
 * selected, closed 5° strip certifies one sufficient tooth pair even
 * at its ends. Carry the full load on that line; no double counting. */
export function proveSpan(input:SpanInput):SpanReceipt{
  if(!validSpan(input))throw Error("outside M174 finite sector domain");
  const f:SpanInput=JSON.parse(JSON.stringify(input)),cells:SpanReceipt["cells"]=[];
  const done=(answer:SpanAnswer):SpanReceipt=>({model:"r25-m174/v1",fixture:f,cells,answer});
  for(let q=0;q<f.endDeg;q+=5){
    if(cells.length===f.budget)return done({status:"not proven",reason:"cell budget",verifiedDeg:q,failureDeg:null});
    const deg:Band=[q,q+5],tooth=Math.round((q+2.5)/10);
    const seats=[0,1,2,3].map(i=>seat(f,deg,i));
    const graph=solveGraph(spanGraph(f,deg,tooth));
    if(graph.summary.verdict==="clear"){
      cells.push({deg,tooth,seats,graph,end:null});
      continue;
    }
    // At a negative pin exclusion must cover all finite faces, not just
    // the nominated seat. A negative normal is a requirement failure,
    // not an assertion about what happens after loss of support.
    const hi=q+5,end=solveGraph(spanGraph(f,[hi,hi],tooth));
    cells.push({deg,tooth,seats,graph,end});
    const gap=[q,hi].find(a=>[0,1,2,3].every(i=>{
      const s=seat(f,[a,a],i);
      return !s.sectorPresent||s.heightUm[0]>f.faceMm*1000||s.heightUm[1]<-f.faceMm*1000;
    }));
    if(gap!==undefined)return done({status:"short",reason:"rack gap",verifiedDeg:q,failureDeg:gap});
    if(end.summary.failure==="far-rail-N")return done({status:"short",reason:"rail unloaded",verifiedDeg:q,failureDeg:hi});
    return done({status:"not proven",reason:"unresolved",verifiedDeg:q,failureDeg:null});
  }
  return done({status:"met",verifiedDeg:f.endDeg,reason:null,failureDeg:null});
}

export function readSpan(value:unknown,expected?:SpanInput):value is SpanReceipt{
  return readSpanBinding(value,expected)&&(value as SpanReceipt).cells.every(c=>
    readGraph(c.graph).status==="ok"&&(!c.end||readGraph(c.end).status==="ok"));
}
