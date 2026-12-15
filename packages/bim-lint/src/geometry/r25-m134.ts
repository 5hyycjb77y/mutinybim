// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "./joint-graph";
import { readGraph, evaluateGraph, type GraphTree, type GraphWitness, type Band } from "./joint-graph-witness";
import { movingFlexEnvelope } from "./flex-moving-frame";
import { paveNdSha } from "./pave-nd-witness";
import { m134Question, readM134Binding, sameM134Value, type M134Fixture } from "./r25-m134-witness";
export type { M134Fixture } from "./r25-m134-witness";

/** Synthetic coordination example, not a rated dock or bag. */
export function m134Fixture(changes: Partial<M134Fixture> = {}): M134Fixture {
  return {
    liftDeg: 12, deckStopDeg: 16, hingeHeightM: .34, deckLengthM: 2.4, deckWidthM: 1.8,
    deckWeightN: 2500, deckCogM: 1.2, lipDeg: [-70, -50], lipLengthM: .3, lipCogM: .15, lipWeightN: 400,
    patchXM: [1.3, 1.9], patchWidthM: 1.2, rimTravelM: [.2, .8], bulgeAllowanceM: .03,
    chartHeightM: [.2, .9], lowAtEndsPa: [900, 1400], highAtEndsPa: [5200, 3800],
    maxHingeShearN: 650, maxHingeBearingN: 1250, maxDepth: 7, ...changes,
  };
}
export const M134_PRESETS = {
  met: m134Fixture(),
  short: m134Fixture({ rimTravelM: [.2, .58] }),
  unknown: m134Fixture({ chartHeightM: [.2, .3] }),
  partial: m134Fixture({ chartHeightM: [.2, .6] }),
};

type Failure = { id: string; degrees: Band; achieved: Band; relation: string; limit: number };
const model = "plumb-bellows-leveler/v1";
const schema = "mutiny.spatial/2";
function answerOf(f: M134Fixture, w: GraphWitness) {
  const { request, readings } = m134Question(f);
  const checked = readGraph(w, request);
  if (checked.status !== "ok") throw Error(checked.reason);
  const { summary } = checked;
  // Only export the leading, contiguous proved cells. A failed cell farther
  // ahead is evidence against the whole request, not an extension of coverage.
  const ranges: Band[] = [];
  function partition(t: GraphTree, lo: number, hi: number): void {
    if ("split" in t) {
      partition(t.left, lo, t.cut);
      partition(t.right, t.cut, hi);
    } else ranges.push([lo, hi]);
  }
  partition(w.proof[0]!, 0, f.liftDeg);
  const cells = ranges.slice(0, summary.prefix).map(degrees => {
    const state = evaluateGraph(request.graph, [degrees], []);
    const metrics = Object.fromEntries(Object.entries(readings).map(([name, expr]) => [name, state.expr(expr).v])) as
      Record<keyof typeof readings, Band>;
    // Plumb rectangular contact area, inflated to the authored sidewall
    // allowance. This is a coordination hull, not material/contact evidence.
    const y = f.patchWidthM / 2;
    const outerM = movingFlexEnvelope([f.patchXM, [-y, y], [0, 0]],
      [f.patchXM, [-y, y], [metrics.nearM[0], metrics.farM[1]]], f.bulgeAllowanceM);
    return { degrees, metrics, outerM };
  });
  let failure: Failure | null = null;
  if (summary.failure) {
    const row = request.graph.hooks.require.find(r => r.id === summary.failure)!;
    for (const degrees of ranges.slice(summary.prefix)) {
      const { expr } = evaluateGraph(request.graph, [degrees], []);
      if (request.graph.guards.some(r => {
        const [lo, hi] = expr(r.value).v;
        return r.relation === ">=" ? lo < r.limit : hi > r.limit;
      })) continue;
      const { id, relation, limit } = row, achieved = expr(row.value).v;
      if (relation === ">" ? achieved[1] <= limit : relation === ">=" ? achieved[1] < limit : achieved[0] > limit) {
        failure = { id, relation, limit, degrees, achieved };
        break;
      }
    }
    if (!failure) throw Error("missing M134 failure cell");
  }
  return { summary, cells, failure };
}
type Raw = { schema: typeof schema; model: typeof model; fixture: M134Fixture; answer: ReturnType<typeof answerOf>; witness: GraphWitness };
export function sealM134({ schema, model, fixture, answer, witness }: Raw) {
  const declared = { schema, model, fixture, answer };
  return { ...declared, witness, declaredDigest: paveNdSha(declared), storedDigest: paveNdSha(witness) };
}
export type M134Receipt = ReturnType<typeof sealM134>;
export function solveM134(input: M134Fixture): M134Receipt {
  m134Question(input);
  const fixture: M134Fixture = JSON.parse(JSON.stringify(input));
  const witness = solveGraph(m134Question(fixture).request);
  return sealM134({ schema, model, fixture, witness, answer: answerOf(fixture, witness) });
}

/** No solver, cached row or drawing used by the second reader. */
export function readM134(value: unknown, expected?: M134Fixture) {
  try {
    const w = value as M134Receipt;
    if (w.schema !== schema || w.model !== model || Object.keys(w).length !== 7) throw Error("schema");
    const { fixture, witness } = w;
    if (!readM134Binding(fixture, witness.request) || (expected && !sameM134Value(expected, fixture))) throw Error("different fixture");
    const answer = answerOf(fixture, witness);
    const validation = sealM134({ schema, model, fixture, answer, witness });
    if (w.declaredDigest !== validation.declaredDigest || w.storedDigest !== validation.storedDigest ||
      !sameM134Value(answer, w.answer)) throw Error("stale receipt or altered evidence");
    return { status: "ok" as const, answer };
  } catch (e) {
    return { status: "rejected" as const, reason: String(e) };
  }
}
