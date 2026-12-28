// SPDX-License-Identifier: Apache-2.0
/** Declared deck-hinge opening moment margin over a box of deck and lip angles.
 * All weights are vertical forces in newtons, lever arms metres, moments N*m.
 * The lip is externally constrained at its relative angle, not a free joint.
 * Only this static scalar inequality is checked; no actuator, hinge reaction,
 * stability, structural strength, dynamics, or lifting safety certification.
 */
import { solveGraph } from "./joint-graph";
import { readGraph, type GraphRead, type GraphRequest, type GraphSummary, type GraphWitness, type Scalar } from "./joint-graph-witness";

type Band = readonly [number, number];
export interface MomentBalanceInput {
  readonly deckAngleDeg: Band;
  /** Nonnegative angle magnitude relative to the deck, with direction explicit. */
  readonly lipAngleDeg: Band;
  readonly lipDirection: "up" | "down";
  readonly deckLengthM: number;
  readonly deckComM: number;
  readonly lipComM: number;
  readonly payloadOffsetM: number;
  readonly deckWeightN: Band;
  readonly lipWeightN: Band;
  readonly payloadN: Band;
  readonly preloadNm: Band;
  readonly stiffnessNmPerRad: Band;
  readonly resistanceNm: Band;
  readonly limitNm: number;
  readonly maxDepth: number;
}
export type MomentBalanceAnswer =
  | { readonly status: "not_proven"; readonly reason: string; readonly witness: null }
  | { readonly status: "checked"; readonly summary: GraphSummary; readonly witness: GraphWitness };

type Obj = Record<string, unknown>;
function object(v: unknown): v is Obj {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
const keys = ["deckAngleDeg", "lipAngleDeg", "lipDirection", "deckLengthM", "deckComM", "lipComM", "payloadOffsetM", "deckWeightN", "lipWeightN", "payloadN", "preloadNm", "stiffnessNmPerRad", "resistanceNm", "limitNm", "maxDepth"];
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
function band(v: unknown, max: number): v is Band {
  return Array.isArray(v) && v.length === 2 && Object.keys(v).join(",") === "0,1" && num(v[0], 0, max) && num(v[1], v[0], max);
}
function input(v: unknown): v is MomentBalanceInput {
  return object(v) && Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k))
    && band(v.deckAngleDeg, 72) && band(v.lipAngleDeg, 72) && v.deckAngleDeg[1] + v.lipAngleDeg[1] <= 72
    && (v.lipDirection === "up" || v.lipDirection === "down")
    && num(v.deckLengthM, 0.01, 10) && num(v.deckComM, 0, v.deckLengthM) && num(v.payloadOffsetM, 0, v.deckLengthM) && num(v.lipComM, 0, 10)
    && [v.deckWeightN, v.lipWeightN, v.payloadN, v.preloadNm, v.stiffnessNmPerRad, v.resistanceNm].every(b => band(b, 1e6))
    && num(v.limitNm, 0, 1e6) && num(v.maxDepth, 0, 8) && Number.isInteger(v.maxDepth);
}
const plus = (a: Scalar, b: Scalar): Scalar => ({ op: "+", a, b });
const minus = (a: Scalar, b: Scalar): Scalar => ({ op: "-", a, b });
const times = (a: Scalar, b: Scalar): Scalar => ({ op: "*", a, b });

/** Native graph inequality over the complete declared angle/load box, not a travel proof. */
export function momentBalanceQuestion(authored: unknown): GraphRequest | null {
  if (!input(authored)) return null;
  const f = authored, q: Scalar = { d: 0 }, l: Scalar = { d: 1 };
  const load = (k: number): Scalar => ({ lash: k });
  const base = plus(plus(times(f.deckComM, load(0)), times(f.deckLengthM, load(1))), times(f.payloadOffsetM, load(2)));
  const lip = f.lipDirection === "up" ? plus(q, l) : minus(q, l);
  const demand = plus(plus(times(base, { op: "cos", a: q }), times(times(f.lipComM, load(1)), { op: "cos", a: lip })), load(5));
  const available = minus(load(3), times(load(4), { op: "rad", a: q }));
  return {
    graph: {
      drivers: [{ id: "deck-angle", range: [...f.deckAngleDeg] }, { id: "lip-relative-angle", range: [...f.lipAngleDeg] }],
      joints: [], seed: [], constraints: [], lash: [f.deckWeightN, f.lipWeightN, f.payloadN, f.preloadNm, f.stiffnessNmPerRad, f.resistanceNm].map(b => [b[0], b[1]]),
      bodies: [], pairs: [], excludeAdjacent: false, maxDepth: f.maxDepth, maxLeaves: 1024,
      rows: [{ id: "declared-opening-moment-margin", value: minus(available, demand), relation: ">=", limit: f.limitNm }],
    },
    motion: { kind: "box" },
  };
}
export function readMomentBalanceWitness(witness: unknown, expected: MomentBalanceInput): GraphRead {
  try {
    const q = momentBalanceQuestion(expected);
    return q ? readGraph(witness, q) : { status: "rejected", reason: "unsupported moment-balance declaration" };
  } catch { return { status: "rejected", reason: "unsupported moment-balance declaration" }; }
}
export function proveMomentBalance(authored: MomentBalanceInput): MomentBalanceAnswer {
  try {
    const q = momentBalanceQuestion(authored);
    if (!q) return { status: "not_proven", reason: "unsupported moment-balance declaration", witness: null };
    const witness = solveGraph(q), result = readGraph(witness, q);
    if (result.status !== "ok" || result.unpaired.length) return { status: "not_proven", reason: "graph receipt not accepted", witness: null };
    return { status: "checked", summary: result.summary, witness };
  } catch { return { status: "not_proven", reason: "graph could not prove the declaration", witness: null }; }
}
