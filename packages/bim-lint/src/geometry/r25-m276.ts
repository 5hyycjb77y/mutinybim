// SPDX-License-Identifier: Apache-2.0
/** One synchronised take-up degree of freedom; belt travel itself is
 * cyclic and quasistatic. All inequalities share the same native G5 leaf. */
import { solveGraph } from "./joint-graph";
import { evaluateGraph, readGraph, type Band, type GraphTree, type GraphWitness } from "./joint-graph-witness";
import { conveyorPhysicalRows, conveyorSameAnswer, conveyorQuestion, readConveyorBinding, valid276, type Conveyor276 } from "./r25-m276-witness";

export function conveyorFixture276(): Conveyor276 {
  return {
    radiiM: [0.08,0.05,0.04,0.06], landsM: [[-0.23,0.23],[-0.216,0.216],[-0.228,0.228],[-0.23,0.23]],
    widthM: 1.5, depthM: 1, travelM: 0.5, takeUpStopM: 0.55, stockM: [4.85,4.95], beltWidthM: 0.4,
    slackSideN: [100,110], resistanceN: [12,16], addedDragNPerM: [35,40], tightLimitN: 160, torqueLimitNm: 4,
    mu: [0.3,0.35], guideDatumM: [-0.001,0.001], biasN: [1,2], sideNPerM: [8,10],
    centeringNPerM: [950,1050], sideLimitN: 30,
  };
}
export type Answer276 = {
  status: "met" | "short" | "not proven";
  verifiedM: Band | null;
  reason: string | null;
  /** First certified bad cell in proof order. Not a first-hit claim. */
  violation: { cellM: Band; reading: Band; relation: string; limit: number } | null;
};
export interface ConveyorReceipt276 {
  model: "r25-m276/v1";
  fixture: Conveyor276;
  witness: GraphWitness | null;
  answer: Answer276;
}

function answer276(w: GraphWitness | null): Answer276 {
  if (!w) return { status: "not proven", verifiedM: null, reason: "missing drive friction band", violation: null };
  const s = w.summary, verifiedM = s.verified?.[0] ?? null;
  if (s.verdict !== "blocked") return { status: s.verdict === "clear" ? "met" : "not proven",
    verifiedM, reason: s.stop, violation: null };
  const g = w.request.graph, row = g.hooks!.require.find(r => r.id === s.failure);
  // This route's disjoint-corner guards preclude a G2 roller contact under
  // the declared domain. Do not manufacture a measurement for a failed guard.
  if (!row) throw Error("unexpected M276 failure");
  const find = (t: GraphTree, cellM: Band): Answer276["violation"] => {
    if ("split" in t) return find(t.left,[cellM[0],t.cut]) ?? find(t.right,[t.cut,cellM[1]]);
    if (!t.inclusion) return null;
    const state = evaluateGraph(g,[cellM],[]);
    if (g.guards!.some(r => state.expr(r.value).v[0] <= r.limit)) return null;
    const reading = state.expr(row.value).v;
    if (row.relation === ">=" ? reading[1] < row.limit : reading[0] > row.limit)
      return { cellM, reading, relation: row.relation, limit: row.limit };
    return null;
  };
  const violation = find(w.proof[0]!,g.drivers[0]!.range);
  if (!violation) throw Error("missing witnessed M276 violation");
  return { status: "short", reason: s.failure, verifiedM, violation };
}
export function proveConveyor276(input: Conveyor276): ConveyorReceipt276 {
  if (!valid276(input)) throw Error("invalid M276 declaration");
  const fixture = JSON.parse(JSON.stringify(input));
  const q = conveyorQuestion(JSON.parse(JSON.stringify(fixture)));
  const witness = q && solveGraph(q);
  return { model: "r25-m276/v1", fixture, witness, answer: answer276(witness) };
}
export function readConveyor276(input: unknown, expected?: Conveyor276): input is ConveyorReceipt276 {
  try {
    const w = input as ConveyorReceipt276;
    if (!w || w.model !== "r25-m276/v1" || Object.keys(w).sort().join(" ") !== "answer fixture model witness" ||
        !readConveyorBinding(w.fixture,w.witness === null ? null : w.witness.request,expected) ||
        (w.witness !== null && readGraph(w.witness).status !== "ok")) return false;
    if (!conveyorSameAnswer(w.answer,answer276(w.witness))) return false;
    const { verifiedM, violation, reason } = w.answer;
    if (verifiedM) {
      const physical = conveyorPhysicalRows(w.fixture,verifiedM);
      for (const row of w.witness!.request.graph.hooks!.require) {
        const value = physical.get(row.id);
        if (!value || (row.relation === ">=" ? value[1] < row.limit : value[0] > row.limit)) return false;
      }
    }
    if (!violation) return true;
    const value = conveyorPhysicalRows(w.fixture,violation.cellM).get(reason!);
    return !!value && value[0] <= violation.reading[1] && value[1] >= violation.reading[0] &&
      (violation.relation === ">=" ? value[0] < violation.limit : value[1] > violation.limit);
  } catch { return false; }
}
