// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "./joint-graph";
import { inspectGraph, readGraph, type Band, type GraphRequest, type GraphWitness, type Joint3, type Reading3, type Scalar, type Triple } from "./joint-graph-witness";
import { canonicalJson } from "@permitzip/bim-kernel";

type Shoe = {
  /** Positive magnitude of the measured nut pitch; A and B have opposite hands. */
  leadMPerTurn: number;
  nutDatumM: number;
  shoeFaceFromNutM: number;
  reactionPlaneM: number;
  /** Local axial travel limit measured towards this seal's fixed reaction plane. */
  stopTravelM: Band;
  compressionM: Band;
  maxConstitutiveCompressionM: number;
  linearNPerM: Band;
  quadraticNPerM2: Band;
  forceN: Band;
};
export type DropSealInput = { angleDeg: Band; seals: readonly [Shoe, Shoe]; maxDepth: number };
const finiteBand = (s: Band) => Array.isArray(s) && s.length === 2 && s.every(Number.isFinite) && s[0] <= s[1];
const nonnegative = (s: Band) => finiteBand(s) && s[0] >= 0;
const sum = (a: Scalar, b: Scalar): Scalar => ({ op: "+", a, b });
const diff = (a: Scalar, b: Scalar): Scalar => ({ op: "-", a, b });
const prod = (a: Scalar, b: Scalar): Scalar => ({ op: "*", a, b });
const origin: Triple = [0, 0, 0];
const z = (frame: number): Scalar => ({ op: "point", frame, axis: 2, point: origin });

/** Maps one coaxial, right/left-hand spindle to two helical nut stations and
 * two offset contact faces. H frames carry the thread phase; the attached
 * plumb shoe frames model external anti-rotation guides, not co-rotating jaws.
 * The supported fixture is only in the working compression stroke. Reaction
 * bands model compression against rigid axial planes under ideal position
 * control, never drive torque, leakage, fire rating, or installation. */
export function opposedDropSealRequest(source: DropSealInput): GraphRequest {
  const v = structuredClone(source);
  if (!finiteBand(v.angleDeg) || v.angleDeg[0] > v.angleDeg[1] || !Number.isInteger(v.maxDepth) || v.maxDepth < 0 || v.maxDepth > 10
      || v.seals.length !== 2 || v.seals.some(s => !(s.leadMPerTurn > 0) || ![s.leadMPerTurn, s.nutDatumM, s.shoeFaceFromNutM, s.reactionPlaneM,
        s.maxConstitutiveCompressionM].every(Number.isFinite) || s.maxConstitutiveCompressionM < 0
        || !nonnegative(s.compressionM) || s.compressionM[1] > s.maxConstitutiveCompressionM
        || !finiteBand(s.stopTravelM) || !nonnegative(s.linearNPerM) || !nonnegative(s.quadraticNPerM2) || !nonnegative(s.forceN))) {
    throw new TypeError("unsupported opposed drop-seal declaration");
  }
  const joints: Joint3[] = [], byGeometry: Reading3[] = [], byLaw: Reading3[] = [], lash: Band[] = [];
  function bound(rows: Reading3[], id: string, value: Scalar, [min, max]: Band) {
    rows.push({ id: id + " min", value, limit: min, relation: ">=" }, { id: id + " max", value, limit: max, relation: "<=" });
  }
  v.seals.forEach((s, i) => {
    const sign = i ? -1 : 1, name = i ? "B" : "A";
    const nut = joints.length;
    joints.push({ id: name + " thread station", kind: "H", axis: 2, parent: -1,
      at: [0, 0, s.nutDatumM], q: [{ d: 0 }], lead: sign * s.leadMPerTurn });
    const shoe = joints.length;
    joints.push({ id: name + " guided seal face", kind: "plumb", axis: 2, parent: nut,
      at: [0, 0, s.shoeFaceFromNutM], q: [0] });
    const travel = prod(sign, diff(z(nut), s.nutDatumM));
    const compression = prod(sign, diff(z(shoe), s.reactionPlaneM));
    bound(byGeometry, name + " nut travel m", travel, s.stopTravelM);
    bound(byGeometry, name + " compression m", compression, s.compressionM);
    bound(byLaw, name + " declared-law domain m", compression, [0, s.maxConstitutiveCompressionM]);
    const k: Scalar = { lash: lash.push(s.linearNPerM) - 1 };
    const k2: Scalar = { lash: lash.push(s.quadraticNPerM2) - 1 };
    // Validated graph rows also bound compression to the prescribed law
    // domain. The polynomial is not evidence of physical force beyond it.
    const force = prod(compression, sum(k, prod(k2, compression)));
    bound(byLaw, name + " preload N", force, s.forceN);
  });
  return { motion: { kind: "box" }, graph: { drivers: [{ id: "spindle turns (degrees)", range: v.angleDeg }],
    joints, seed: [], constraints: [], rows: byGeometry, hooks: { inflate: [], require: byLaw }, lash,
    bodies: [], pairs: [], excludeAdjacent: false, maxDepth: v.maxDepth, maxLeaves: 128 } };
}
export function solveOpposedDropSeals(input: DropSealInput) {
  return solveGraph(opposedDropSealRequest(input));
}
/** The native zero-import reader recomputes topology, helical poses and rows.
 * Require exact declaration equality before using its verdict for this ask. */
export function readOpposedDropSeals(input: DropSealInput, witness: GraphWitness) {
  try {
    if (canonicalJson(opposedDropSealRequest(input)) !== canonicalJson(witness.request)) return null;
    if (readGraph(witness).status !== "ok") return null;
    return { summary: witness.summary, ...inspectGraph(witness) };
  } catch {
    return null;
  }
}
