// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "./joint-graph";
import { evaluateGraph, readGraph, type Band, type GraphTree, type GraphWitness } from "./joint-graph-witness";
import { paveNdSha } from "./pave-nd-witness";
import { m132Question, read132Seat, same132, type M132Fixture, type Phase132 } from "./r25-m132-witness";
export type { M132Fixture } from "./r25-m132-witness";

export function m132Fixture(changes: Partial<M132Fixture> = {}): M132Fixture {
  return { liftDeg: 12, springNmRad: [1100, 1130], pivotMu: [.1, .2], lipWeightN: [400, 404],
    camThroughDeg: 16, anchorChartEnd: 2, footLimitN: 700, deckSeatLimitN: 910, lipSeatLimitN: 230,
    camLimitN: 550, depth: 6, ...changes };
}
export const M132_PRESETS = {
  met: m132Fixture(), short: m132Fixture({ lipSeatLimitN: 155 }),
  unknown: m132Fixture({ camThroughDeg: 8 }), partial: m132Fixture({ anchorChartEnd: 1.5 }),
};
const schema = "mutiny.spatial/2", kind = "torsion-walk-down/1";
type Native = { walk: GraphWitness; transfer: GraphWitness | null };
type Failed = { phase: Phase132; id: string; cell: Band; value: Band; limit: number; relation: string };

function evidence(f: M132Fixture, phase: Phase132, w: GraphWitness) {
  const { request, metrics } = m132Question(f, phase);
  const check = readGraph(w, request);
  if (check.status !== "ok") throw Error(check.reason);
  const { summary } = check;
  const ranges: Band[] = [];
  function walk(tree: GraphTree, [a,b]: Band) {
    if ("split" in tree) {
      walk(tree.left, [a, tree.cut]); walk(tree.right, [tree.cut, b]);
    } else ranges.push([a,b]);
  }
  walk(w.proof[0]!, request.graph.drivers[0].range);
  function measure(cell: Band, fields = metrics) {
    const { expr } = evaluateGraph(request.graph, [cell], []);
    return Object.fromEntries(Object.entries(fields).map(([key, e]) => [key, expr(e).v])) as Record<keyof typeof metrics, Band>;
  }
  const cells = ranges.slice(0, summary.prefix).map(cell => {
    const values = measure(cell);
    // The two verified gap derivatives have one sign on the whole walk.
    // Intersect dependent frame enclosures with their endpoint hulls.
    if (phase === "walk") {
      const first = evaluateGraph(request.graph, [[cell[0], cell[0]]], []);
      const last = evaluateGraph(request.graph, [[cell[1], cell[1]]], []);
      for (const key of ["deckGapM", "lipGapM"] as const) {
        values[key] = [cell[1] === 1 ? 0 : last.expr(metrics[key]).v[0], first.expr(metrics[key]).v[1]];
      }
    }
    return { cell, values };
  });
  let failure: Failed | null = null;
  if (summary.failure) {
    const r = request.graph.hooks.require.find(k => k.id === summary.failure);
    if (!r) throw Error("unexpected non-hook failure");
    const { id, limit, relation } = r;
    for (const cell of ranges.slice(summary.prefix)) {
      const { expr } = evaluateGraph(request.graph, [cell], []);
      if (request.graph.guards.some(g => expr(g.value).v[1] > g.limit)) continue;
      const value = expr(r.value).v;
      if (relation === ">" ? value[1] <= limit : relation === ">=" ? value[1] < limit : value[0] > limit) {
        failure = { phase, id, cell, value, limit, relation };
        break;
      }
    }
    if (!failure) throw Error("missing failure witness");
  }
  const arrival = phase === "transfer" && cells.length ? measure([1,1], m132Question(f, phase, "arrival").metrics) : null;
  const settled = phase === "transfer" && summary.verdict === "clear"
    ? measure([2,2], m132Question(f, phase, "settled").metrics) : null;
  if (settled && (!arrival || !read132Seat(f, arrival, settled))) throw Error("seat balance did not replay");
  return { summary, cells, failure, arrival, settled };
}

function answerOf(f: M132Fixture, native: Native) {
  const walk = evidence(f, "walk", native.walk);
  if ((walk.summary.verdict === "clear") !== !!native.transfer || (!native.transfer && native.transfer !== null)) {
    throw Error("handover requires exactly one full approach");
  }
  const transfer = native.transfer && evidence(f, "transfer", native.transfer);
  const last = transfer ?? walk;
  const verified = last.summary.verified?.[0]?.[1] ?? (transfer ? 1 : null);
  const verdict = last.summary.verdict === "clear" ? "met" : last.failure ? "short" : "not proven";
  return { requested: [0,2] as Band, verified: verified === null ? null : [0, verified] as Band, verdict,
    stop: last.failure?.id ?? last.summary.stop, walk, transfer } as const;
}
type Declaration = { schema: typeof schema; kind: typeof kind; fixture: M132Fixture; answer: ReturnType<typeof answerOf> };
export function sealM132({ schema, kind, fixture, answer, native }: Declaration & { native: Native }) {
  const declared = { schema, kind, fixture, answer };
  return { ...declared, native, declaredDigest: paveNdSha(declared), storedDigest: paveNdSha(native) };
}
export type M132Receipt = ReturnType<typeof sealM132>;
export function solveM132(input: M132Fixture): M132Receipt {
  m132Question(input, "walk");
  const fixture: M132Fixture = JSON.parse(JSON.stringify(input));
  const walk = solveGraph(m132Question(fixture, "walk").request);
  const native = { walk, transfer: walk.summary.verdict === "clear"
    ? solveGraph(m132Question(fixture, "transfer").request) : null };
  return sealM132({ schema, kind, fixture, native, answer: answerOf(fixture, native) });
}

/** Bind the authored fixture before replaying both native graph proofs;
 * never solve again or accept unverified digest-only summaries. */
export function readM132(input: unknown, expected?: M132Fixture) {
  try {
    const w = input as M132Receipt;
    if (w.schema !== schema || w.kind !== kind || Object.keys(w).length !== 7 || Object.keys(w.native).length !== 2)
      throw Error("receipt shape");
    if (expected && !same132(expected, w.fixture)) throw Error("wrong fixture");
    const answer = answerOf(w.fixture, w.native);
    if (!same132(answer, w.answer)) throw Error("inconsistent force, gap or coverage");
    const next = sealM132(w);
    if (w.declaredDigest !== next.declaredDigest || w.storedDigest !== next.storedDigest) throw Error("receipt digest");
    return { status: "ok" as const, answer };
  } catch (e) { return { status: "rejected" as const, reason: String(e) }; }
}
