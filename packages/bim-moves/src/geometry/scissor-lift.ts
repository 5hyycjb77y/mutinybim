// SPDX-License-Identifier: Apache-2.0
/** Declared symmetric scissor-lift section, expressed as an existing joint-graph question.
 * Identical rigid stages, equal pin-to-pin arms with midpoint pivots and synchronized angles
 * are assumptions, not solved closure. Angles are degrees from horizontal; all lengths are metres.
 * Only deck-attached and ground rectangles in the same x-z section are checked. No arm sweep,
 * flat/singular pose, ram monotonicity/inverse, actuator force, self-contact or safety rating.
 */
import { solveGraph } from "./joint-graph";
import { readGraph, type GraphRead, type GraphRequest, type GraphSummary, type GraphWitness, type JointGraph, type Scalar, type Shape3 } from "./joint-graph-witness";

type Pair = readonly [number, number];
export interface ScissorLiftSectionRect {
  readonly id: string;
  /** Exact authored centre and positive half extents, [x,z], metres. */
  readonly centerM: Pair;
  readonly halfM: Pair;
}
export interface ScissorLiftInput {
  readonly stages: number;
  readonly armLengthM: number;
  readonly baseHeightM: number;
  readonly deckOffsetM: number;
  readonly atM: number;
  /** Whole closed angle interval, strictly above flat and below vertical. No chronological prefix claim. */
  readonly angleDeg: Pair;
  readonly ram: {
    readonly baseM: Pair;
    readonly alongM: number;
    readonly offM: number;
    readonly lengthM: Pair;
  };
  /** Deck-local and world-ground section rectangles, respectively. Both empty asks ram-only. */
  readonly deck: readonly ScissorLiftSectionRect[];
  readonly obstacles: readonly ScissorLiftSectionRect[];
}
export type ScissorLiftAnswer =
  | { readonly status: "not_proven"; readonly reason: string; readonly witness: null }
  | { readonly status: "checked"; readonly summary: GraphSummary; readonly witness: GraphWitness };

type Obj = Record<string, unknown>;
function object(v: unknown): v is Obj {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const proto: unknown = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
const exact = (v: Obj, keys: readonly string[]) => Object.keys(v).length === keys.length && keys.every(k => Object.hasOwn(v, k));
function array(v: unknown): v is readonly unknown[] {
  return Array.isArray(v) && Object.keys(v).length === v.length && Object.keys(v).every((k, i) => k === String(i));
}
const scalar = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1000;
const pair = (v: unknown): v is Pair => array(v) && v.length === 2 && scalar(v[0]) && scalar(v[1]);
function rect(v: unknown): v is ScissorLiftSectionRect {
  return object(v) && exact(v, ["id", "centerM", "halfM"]) && typeof v.id === "string" && /^[a-z][a-z0-9-]{0,63}$/.test(v.id)
    && pair(v.centerM) && pair(v.halfM) && v.halfM.every(x => x > 0);
}
function input(v: unknown): v is ScissorLiftInput {
  if (!object(v) || !exact(v, ["stages", "armLengthM", "baseHeightM", "deckOffsetM", "atM", "angleDeg", "ram", "deck", "obstacles"])
    || !scalar(v.stages) || !Number.isInteger(v.stages) || v.stages < 1 || v.stages > 8
    || !scalar(v.armLengthM) || v.armLengthM <= 0 || !scalar(v.baseHeightM) || !scalar(v.deckOffsetM) || !scalar(v.atM)
    || !pair(v.angleDeg) || !(v.angleDeg[0] > 0 && v.angleDeg[0] < v.angleDeg[1] && v.angleDeg[1] <= 89)
    || !object(v.ram) || !exact(v.ram, ["baseM", "alongM", "offM", "lengthM"])
    || !pair(v.ram.baseM) || !scalar(v.ram.alongM) || v.ram.alongM < 0 || v.ram.alongM > v.armLengthM
    || !scalar(v.ram.offM) || !pair(v.ram.lengthM) || !(v.ram.lengthM[0] > 0 && v.ram.lengthM[0] <= v.ram.lengthM[1])
    || !array(v.deck) || !array(v.obstacles) || v.deck.length > 16 || v.obstacles.length > 32
    || (v.deck.length === 0) !== (v.obstacles.length === 0) || !v.deck.every(rect) || !v.obstacles.every(rect)) return false;
  const ids = [...v.deck, ...v.obstacles].map(r => r.id);
  return new Set(ids).size === ids.length;
}
const plus = (a: Scalar, b: Scalar): Scalar => ({ op: "+", a, b });
const minus = (a: Scalar, b: Scalar): Scalar => ({ op: "-", a, b });
const times = (a: Scalar, b: Scalar): Scalar => ({ op: "*", a, b });
const box = (b: ScissorLiftSectionRect): Shape3 => ({ kind: "box", center: [b.centerM[0], 0, b.centerM[1]], half: [b.halfM[0], 0.5, b.halfM[1]] });

/** Native box question over every angle, not a timed path. No solver or interval arithmetic duplicated. */
export function scissorLiftQuestion(authored: unknown): GraphRequest | null {
  if (!input(authored)) return null;
  const f = authored, a: Scalar = { d: 0 }, s: Scalar = { op: "sin", a }, c: Scalar = { op: "cos", a };
  const height = plus(plus(f.baseHeightM, f.deckOffsetM), times(times(f.stages, f.armLengthM), s));
  const joints: JointGraph["joints"] = [{ id: "deck-height", parent: -1, at: [f.atM, 0, 0], kind: "P", axis: 2, q: [height] }];
  const bodies = [...f.deck.map(b => ({ id: b.id, frame: 0, shape: box(b) })), ...f.obstacles.map(b => ({ id: b.id, frame: -1, shape: box(b) }))];
  const pairs = f.deck.flatMap((_, i) => f.obstacles.map((__, j) => [i, f.deck.length + j] as const));
  const d = f.ram;
  const px = minus(minus(times(d.alongM, c), times(d.offM, s)), d.baseM[0]);
  const pz = minus(plus(times(d.alongM, s), times(d.offM, c)), d.baseM[1]);
  const ram: Scalar = { op: "sqrt", a: plus({ op: "square", a: px }, { op: "square", a: pz }) };
  return {
    graph: {
      drivers: [{ id: "declared-arm-angle", range: [f.angleDeg[0], f.angleDeg[1]] }], joints, seed: [], constraints: [], bodies, pairs,
      rows: [{ id: "ram-min-length", value: ram, relation: ">=", limit: d.lengthM[0] }, { id: "ram-max-length", value: ram, relation: "<=", limit: d.lengthM[1] }],
      excludeAdjacent: false, maxDepth: 10, maxLeaves: 512,
    },
    motion: { kind: "box" },
  };
}
/** A receipt is trusted only against the caller's independently retained declaration. */
export function readScissorLiftWitness(witness: unknown, expected: ScissorLiftInput): GraphRead {
  try {
    const q = scissorLiftQuestion(expected);
    return q ? readGraph(witness, q) : { status: "rejected", reason: "unsupported scissor declaration" };
  } catch { return { status: "rejected", reason: "unsupported scissor declaration" }; }
}
/** Ask the native graph, then read its own evidence against the authored question. */
export function proveScissorLift(authored: ScissorLiftInput): ScissorLiftAnswer {
  try {
    const q = scissorLiftQuestion(authored);
    if (!q) return { status: "not_proven", reason: "unsupported scissor declaration", witness: null };
    const witness = solveGraph(q), result = readGraph(witness, q);
    if (result.status !== "ok" || result.unpaired.length) return { status: "not_proven", reason: "graph receipt not accepted", witness: null };
    return { status: "checked", summary: result.summary, witness };
  } catch { return { status: "not_proven", reason: "graph could not prove the declaration", witness: null }; }
}
