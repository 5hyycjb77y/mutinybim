// SPDX-License-Identifier: Apache-2.0
/** M146. Synthetic axial canopy and mount coordination, not a wind, fabric,
 * fatigue, attachment strength or aircraft interface calculation. */
import { inspectRoutedTension, readRoutedTension, solveRoutedTension, type RoutedTensionReceipt } from "./routed-tension";
import { boardingModel, readBoardingBinding, type BoardingInput } from "./r25-m146-witness";
import { tierSha } from "./tier-pave-witness";
import { evaluateGraph, graphSplit, type Band, type GraphTree } from "./joint-graph-witness";

export type { BoardingInput };
export const boardingPreset: BoardingInput = {
  maxTunnelM: 2.75, motorSweepDeg: 20, axialStrokeM: [0.8, 3], seamLoadN: [10, 275],
  freeM: [0.65, 0.7], stiffnessNPerM: [100, 120], soffitM: 2.125, maxDepth: 6,
};
type Question = { model: "M146/boarding-bellows/1"; input: BoardingInput; native: RoutedTensionReceipt };
export type BoardingReceipt = Question & { declaredDigest: string; storedDigest: string };
export function sealBoarding({ model, input, native }: Question): BoardingReceipt {
  const declaredDigest = tierSha({ model, input, answer: native.witness.summary });
  const record = { model, input, native, declaredDigest };
  return { ...record, storedDigest: tierSha(record) };
}

export function solveBoarding(settings: BoardingInput): BoardingReceipt {
  const input = structuredClone(settings);
  const native = solveRoutedTension(boardingModel(input));
  return sealBoarding({ model: "M146/boarding-bellows/1", input, native });
}

export function readBoarding(raw: unknown, expected?: BoardingInput): ReturnType<typeof readRoutedTension> {
  const reject = (reason: string) => ({ status: "rejected" as const, reason });
  try {
    const w = raw as BoardingReceipt;
    if (w.model !== "M146/boarding-bellows/1" || !readBoardingBinding(w.input, w.native.fixture, expected))
      return reject("M146 mounting or mechanical question mismatch");
    const replay = readRoutedTension(w.native);
    if (replay.status !== "ok") return replay;
    const seal = sealBoarding(w);
    if (w.declaredDigest !== seal.declaredDigest || w.storedDigest !== seal.storedDigest) return reject("receipt seal");
    return replay;
  } catch {
    return reject("invalid M146 receipt");
  }
}

/** A limit witness is an entire failing cell, not a prefix extremum or a
 * first-hit time. Extract it only after all native planes and rows replay. */
export function inspectBoarding(w: BoardingReceipt) {
  const replay = readBoarding(w);
  if (replay.status !== "ok") throw Error(replay.reason);
  const { summary } = replay, { proof, request: { graph } } = w.native.witness;
  const view = inspectRoutedTension(w.native);
  const row = graph.hooks!.require.find(r => r.id === summary.failure);
  type Violation = { id: string; cell: readonly Band[]; measured: Band };
  function find(t: GraphTree, cell: readonly Band[]): Violation | null {
    if (!row) return null;
    if ("split" in t) {
      const [l, r] = graphSplit(cell, t.split, t.cut);
      return find(t.left, l) ?? find(t.right, r);
    }
    if (!t.inclusion) return null;
    const state = evaluateGraph(graph, cell, []);
    if (graph.guards?.some(g => state.expr(g.value).v[0] <= g.limit)) return null;
    const measured = state.expr(row.value).v;
    const fails = row.relation === "<=" ? measured[0] > row.limit :
      row.relation === ">=" ? measured[1] < row.limit : measured[1] <= row.limit;
    return fails ? { id: row.id, measured, cell } : null;
  }
  const violation = row ? find(proof[0]!, graph.drivers.map(d => d.range)) : null;
  return { ...view, summary, violation };
}
