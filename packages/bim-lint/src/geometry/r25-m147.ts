// SPDX-License-Identifier: Apache-2.0
/** M147. Ideal level air-bearing skid. No compressible-flow, uneven-floor,
 * overturning or acceleration claim. Each pair and requirement belongs to
 * the SAME G5 leaf, including pressure tolerance at every pose. */
import { solveGraph } from "./joint-graph";
import { readGraph, type GraphWitness } from "./joint-graph-witness";
import { readSkidBinding, skidAnswer, skidQuestion, validSkid, type SkidAnswer, type SkidInput } from "./r25-m147-witness";

export interface SkidReceipt {
  model: "r25-m147/v1";
  fixture: SkidInput;
  witness: GraphWitness | null;
  answer: SkidAnswer;
}
export function skidFixture(): SkidInput {
  return { floor: { topM: 0, halfM: [0.62, 0.50] }, datumM: 0.035, supplyKPa: [90, 100],
    loadN: [4500, 5000], compliance: [0.000029, 0.000031], dragMu: [0.01, 0.015],
    availablePullN: [100, 110], stopXY: [0.65, 0.50] };
}
export function proveSkid(f: SkidInput): SkidReceipt {
  if (!validSkid(f)) throw Error("Invalid M147 fixture");
  const fixture: SkidInput = JSON.parse(JSON.stringify(f));
  // No reference aliases between the question and its independent fixture.
  const q = skidQuestion(JSON.parse(JSON.stringify(fixture)));
  const witness = q && solveGraph(q);
  return { model: "r25-m147/v1", fixture, witness, answer: skidAnswer(witness?.summary ?? null) };
}
export function readSkid(input: unknown, expected?: SkidInput): input is SkidReceipt {
  if (!readSkidBinding(input, expected)) return false;
  const { witness } = input as SkidReceipt;
  return witness === null || readGraph(witness).status === "ok";
}
