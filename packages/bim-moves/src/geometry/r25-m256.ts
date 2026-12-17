// SPDX-License-Identifier: Apache-2.0
import { evaluateLoadedHandoverCell, type LoadHandoverInput } from "./loaded-handover";
import { solveGraph } from "./joint-graph";
import { evaluateGraph, pairGeometry, readGraph, replayGraph, type GraphTree, type GraphRequest, type Triple, type Band, type GraphWitness } from "./joint-graph-witness";
import { bindExchange, exchangeGraph, exchangeTimes, validExchange,
  type ExchangeAnswer, type ExchangeForces, type ExchangeInput } from "./r25-m256-witness";

export interface ExchangeReceipt {
  kind:"r25-m256/v1";
  fixture:ExchangeInput;
  forces:ExchangeForces|null;
  cells:{ticks:Band;interfaces:[number,number][];support:NonNullable<ReturnType<typeof evaluateLoadedHandoverCell>>;witness:GraphWitness}[];
  answer:ExchangeAnswer;
}
export function twinFixture():ExchangeInput {
  return {toolN:[30,34],gripNperMm:[18,20],gripMu1024:[256,320],travelMm:4,
    dockKPa:[16,17],brakeNperMm:[32,36],brakeMu1024:[256,320],brakeMm:8,
    yawDisturbanceNmm:[7000,8000],guardBottom64:-4};
}

/** A thin guard strike can miss all five native proposal points. At tick 6
 * the first tool and guard align; try the midpoint of the common Z slab
 * in the tool frame. Only a strict G2 interior witness can replace an
 * inconclusive search. Other pairs get no credit on that stopped cell. */
function exchangePhase(request:GraphRequest, bottom64:number) {
  const w=solveGraph(request);
  const g=request.graph;
  if (w.summary.verdict!=="not_proven" || g.drivers[0]!.range[0]!==4 || bottom64>=-8) return w;
  const pair=g.pairs.findIndex(([i,j])=>i===1 && j===5);
  const point:Triple=[.5,0,(8+bottom64)/128];
  if (pair<0 || !pairGeometry(g,evaluateGraph(g,[[6,6]],[]),pair)?.penetrates(point)) return w;
  const proof:GraphTree[]=[{inclusion:{box:[],inverse:[]},planes:g.pairs.map(()=>null),
    contact:{pair,point,pin:[6]}}];
  return {...w,proof,summary:replayGraph(request,w.route,proof)};
}

/** Two mirror-image tools. Contacts are quasi-static under axial loads.
 * Both opposed pads have the same spring law within a pair; their normal
 * forces cancel, and 2 μ k δ must cover the whole weight. Independent
 * equal brake sets oppose slide weight and shaft torque. No dynamic claim.
 * Like loaded-handover, require each holder alone, including 1..2 and
 * 10..11 positive overlap. Like tool-exchange, one clock binds every cam.
 * Here the G5 demand is derived from stroke, area and spring laws, not
 * declared capacities. All fixed-size endpoint products are exact dyadics. */
export function proveTwinExchange(input:ExchangeInput):ExchangeReceipt {
  if (!validExchange(input)) throw Error("Invalid M256 input bands");
  const f:ExchangeInput=JSON.parse(JSON.stringify(input));
  const r:ExchangeReceipt={kind:"r25-m256/v1",fixture:f,forces:null,cells:[],
    answer:{verdict:"not proven",reason:"missing spindle guard geometry",verified:null,stoppedCell:null}};
  if (f.guardBottom64===null) return r;
  const ext=(fn:(i:0|1)=>number):Band=>[fn(0),fn(1)];
  const padNormalN=ext(i=>f.gripNperMm[i]*f.travelMm);
  const thrustN=ext(i=>2*(f.brakeMu1024[i]/1024)*f.brakeNperMm[i]*f.brakeMm);
  r.forces={padNormalN,gripN:ext(i=>2*(f.gripMu1024[i]/1024)*padNormalN[i]),
    seatN:ext(i=>1000*f.dockKPa[i]*(1/16)**2),thrustN,
    yawNmm:ext(i=>125*thrustN[i]),verticalN:ext(i=>32+2*f.toolN[i])};
  const custody:LoadHandoverInput = {domain:[0,12],loadN:f.toolN,holders:[
    {id:"source",engages:[0,0],releases:[2,2],capacityN:r.forces.seatN},
    {id:"pads",engages:[1,1],releases:[11,11],capacityN:r.forces.gripN},
    {id:"destination",engages:[10,10],releases:[12,12],capacityN:r.forces.seatN},
  ]};
  for (const [i,end] of exchangeTimes.slice(1).entries()) {
    const start=exchangeTimes[i]!,ticks:Band=[start,end];
    const {request,interfaces}=exchangeGraph(f,ticks);
    const witness=exchangePhase(request,f.guardBottom64);
    const support=evaluateLoadedHandoverCell(custody,ticks);
    if (!support || (support.status!=="met" && witness.summary.verdict==="clear"))
      throw Error("M256 support mismatch");
    r.cells.push({ticks,interfaces,support,witness});
    const s=witness.summary;
    if (s.verdict!=="clear") {
      const blocked=s.verdict==="blocked";
      r.answer={verdict:blocked?"short":"not proven",reason:blocked?s.failure:s.stop,
        verified:start?[0,start]:null,stoppedCell:ticks};
      return r;
    }
  }
  r.answer={verdict:"met",reason:null,verified:[0,12],stoppedCell:null};
  return r;
}
export function readTwinExchange(value:unknown, expected?:ExchangeInput):value is ExchangeReceipt {
  return bindExchange(value,expected) && (value as ExchangeReceipt).cells.every(c=>readGraph(c.witness).status==="ok");
}
