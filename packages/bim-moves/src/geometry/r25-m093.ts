// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "./joint-graph";
import { readGraph, type GraphWitness } from "./joint-graph-witness";
import { evaluateLoadedHandoverCell, type LoadHandoverInput } from "./loaded-handover";
import { hoistGraph, readHoistBinding, validHoist, type HoistAnswer, type HoistContact, type HoistInput, type HoistLoads, type SupportCell } from "./r25-m093-witness";

export interface HoistReceipt {
  model: "r25-m093/v1";
  fixture: HoistInput;
  contact: HoistContact;
  loads: HoistLoads;
  cells: SupportCell[];
  witness: GraphWitness;
  answer: HoistAnswer;
}

export function hoistFixture(): HoistInput {
  return { tensionN: [95, 100], handN: [15, 17], bearingMPa: [2, 3],
    muMilli: [460, 500], leverSteps24mm: 10, halfPadMm: 2, withdrawMm: 12, brakeOn: [3, 3] };
}

/** One lifted pitch, one unloaded return. Quasi-static prescribed cam phases.
 * All force computations exact integer intervals, graph poses outward rounded.
 * Each holder must take the FULL load by itself. No added capacities.
 * Synthetic bounds only: no strength, actuation or product rating. */
export function proveHoist(input: HoistInput): HoistReceipt {
  if (!validHoist(input)) throw new Error("Invalid M093 fixture: expected bounded integer bands");
  const f: HoistInput = JSON.parse(JSON.stringify(input));
  const torqueNmm = [24 * f.tensionN[0], 24 * f.tensionN[1]] as const;
  const arm = f.leverSteps24mm, area = 2 * f.halfPadMm * 8;
  // The radial face is centred at 48 mm, twice the drum radius.
  const jaw = (i: 0 | 1) => Math.min(arm * f.handN[i], 2 * area * f.bearingMPa[i]);
  // Passive 5:12 ramp. P = torque / 36; N = 12P/13; down = 5P/13.
  // When it locks, N <= 96 N limits chain support to 96 * 13/8 N.
  const wedge = (mu: number) => 12 * mu >= 5000 ? 96 * 13 / 8 : 0;
  const l = 12 * f.muMilli[0] - 5000, h = 12 * f.muMilli[1] - 5000;
  const loads: HoistLoads = {
    torqueNmm, jawN: [jaw(0), jaw(1)], wedgeN: [wedge(f.muMilli[0]), wedge(f.muMilli[1])],
    padMm: [48 - f.halfPadMm, 48 + f.halfPadMm],
    normalScaled: [12 * torqueNmm[0], 12 * torqueNmm[1]],
    downhillScaled: [5 * torqueNmm[0], 5 * torqueNmm[1]],
    frictionReserveScaled: [l * torqueNmm[l < 0 ? 1 : 0], h * torqueNmm[h < 0 ? 0 : 1]],
  };
  const pitch = 30, toothWidth = 10, pawlWidth = 6;
  const count = 360 / pitch;
  const contact: HoistContact = {
    rimMm:[40,52], toothDeg:[0,toothWidth], pawlDeg:[-pawlWidth,0], toothCount:count,
    seats:[{ticks:[0,4],tooth:0,relativeDeg:0}, {ticks:[8,10],tooth:count-1,relativeDeg:-pitch}],
    angularGapDeg:pitch-toothWidth-pawlWidth, areaMm2:area, returnGapMm:f.withdrawMm-8,
  };
  // At tick 4 the holding torque is removed, even though the pawl face
  // stays partially inserted during withdrawal. No partial-seat credit.
  const q: LoadHandoverInput = { domain:[0,10], loadN:f.tensionN, holders:[
    {id:"drive", engages:[0,0], releases:[4,4], capacityN:loads.jawN},
    {id:"brake", engages:f.brakeOn, releases:[9,9], capacityN:loads.wedgeN},
    {id:"reseat", engages:[8,8], releases:[10,10], capacityN:loads.jawN},
  ] };
  const cuts = [...new Set(q.holders.flatMap(x => [...x.engages, ...x.releases]))].sort((a,b) => a-b);
  const cells = cuts.slice(1).map((end,j) => evaluateLoadedHandoverCell(q, [cuts[j]!,end])!);
  const witness = solveGraph(hoistGraph(JSON.parse(JSON.stringify(f))));
  const fail = cells.find(c => c.status === "short");
  let answer: HoistAnswer;
  if (fail) answer = { status:"short", whole:false, failureTicks:fail.range,
    reason:fail.possible.length ? "insufficient single-holder support" : "open handoff gap" };
  else if (f.withdrawMm <= 8) answer = {status:"short", reason:"reset clearance", whole:false, failureTicks:[5,7]};
  else if (f.brakeOn[0] >= 4) answer = {status:"short", reason:"no positive overlap", whole:false, failureTicks:[4,4]};
  else if (cells.some(c => c.status !== "met") || f.brakeOn[1] >= 4)
    answer = {status:"not proven", reason:"holder or transfer band unresolved", whole:false, failureTicks:null};
  else if (witness.summary.verdict !== "clear")
    answer = {status:"not proven", reason:"graph inconclusive", whole:false, failureTicks:null};
  else answer = {status:"met", whole:true, reason:null, failureTicks:null};
  return {model:"r25-m093/v1", fixture:f, contact, loads, cells, witness, answer};
}

export function readHoist(value: unknown, expected?: HoistInput): value is HoistReceipt {
  return readHoistBinding(value, expected) && readGraph((value as HoistReceipt).witness).status === "ok";
}
