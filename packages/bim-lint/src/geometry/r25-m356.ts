// SPDX-License-Identifier: Apache-2.0
/** Synthetic two-mode flexspline. See r25-m356-witness for the model,
 * exact ellipse transformation and free-boundary uniqueness argument. */
import { solveGraph } from "./joint-graph";
import { readGraph, replayGraph, type GraphWitness } from "./joint-graph-witness";
import { ringAnswer, ringBinding, ringQuestion, validRing, type RingAnswer, type RingData } from "./r25-m356-witness";

export interface RingReceipt {
  model: "r25-m356/1";
  fixture: RingData;
  trials: GraphWitness[];
  answer: RingAnswer;
}
export function ringFixture(): RingData {
  // All stiffness bands in N/mm; torque in N·mm. No material calibration.
  return { waveMm: 0.32, shimMm: -0.04, gapMm: 0.17, limitN: 1.5,
    hoopNmm: [1499,1501], bendingNmm: [34.95,35.05], supportNmm: [299.5,300.5],
    toothNmm: [39.95,40.05], shaftNmm: [19.98,20.02], torqueNmm: [31.95,32.05] };
}
function trial(f: RingData, loaded: boolean): GraphWitness {
  const search = ringQuestion(f, loaded, [[0.002,0.005],[0.15,0.2],[0.3,0.45],[-0.01,0.05],[-12,0]]);
  const proposal = solveGraph(search);
  const leaf = proposal.proof[0]!;
  if (!("inclusion" in leaf) || !leaf.inclusion) return proposal;
  // Re-anchor the chart on the actual inclusion, not on the search guess.
  // Global uniqueness follows from the positive-hoop guard, independently
  // of which box the proposer tries. All stops survive independent replay.
  const request = ringQuestion(f,loaded,leaf.inclusion.box);
  return { ...proposal, request, summary: replayGraph(request,proposal.route,proposal.proof) };
}
export function proveRing(f: RingData): RingReceipt {
  if (!validRing(f)) throw Error("Invalid flexspline input");
  const copy = (): RingData => JSON.parse(JSON.stringify(f));
  const trials = [trial(copy(),true),trial(copy(),false)];
  const receipt: RingReceipt = { model: "r25-m356/1", fixture: copy(), trials, answer: ringAnswer(f,trials) };
  return JSON.parse(JSON.stringify(receipt));
}
export function readRing(raw: unknown, expected?: RingData): raw is RingReceipt {
  return ringBinding(raw,expected) && (raw as RingReceipt).trials.every(w => readGraph(w).status === "ok");
}
