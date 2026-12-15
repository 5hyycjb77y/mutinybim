// SPDX-License-Identifier: Apache-2.0
import { solveGraph } from "./joint-graph";
import { readGraph, type Band, type GraphRequest, type GraphWitness } from "./joint-graph-witness";

/** M174 ideal horizontal-rack rolling sector. No tooth-resolved contacts;
 * rigid teeth pitch, vertical weights and lift disturbances are declared. */
export interface IdealBasculeInput {
  readonly endDeg: number;
  readonly radiusM: number;
  readonly rackM: number;
  readonly toothSectorDeg: number;
  readonly weightN: Band;
  readonly upliftN: Band;
}
export const IDEAL_BASCULE_PRESETS = {
  met: { endDeg: 35, radiusM: 1.5, rackM: 1.1, toothSectorDeg: 40, weightN: [950, 1000], upliftN: [100, 120] },
  short: { endDeg: 35, radiusM: 1.5, rackM: .8, toothSectorDeg: 40, weightN: [950, 1000], upliftN: [100, 120] },
  unknown: { endDeg: 35, radiusM: 1.5, rackM: 1.1, toothSectorDeg: 40, weightN: [950, 1000], upliftN: [945, 990] },
} satisfies Record<string, IdealBasculeInput>;
export function idealBasculeGraph(i: IdealBasculeInput): GraphRequest {
  const sensible = (x: number, max: number) => Number.isFinite(x) && x > 0 && x <= max;
  const band = (x: Band) => Array.isArray(x) && x.length === 2 && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[0] >= 0 && x[0] <= x[1] && x[1] <= 1e6;
  if (!sensible(i.endDeg, 90) || !sensible(i.radiusM, 10) || !sensible(i.rackM, 30) || !sensible(i.toothSectorDeg, 90)
    || !band(i.weightN) || !band(i.upliftN)) throw Error("outside the ideal bascule domain");
  return { motion: { kind: "box" }, graph: {
    drivers: [{ id: "roll-sector-angle-deg", range: [0, i.endDeg] }],
    joints: [
      { id: "roller-centre", parent: -1, kind: "P", at: [0, 0, i.radiusM], axis: 0, q: [{ x: 0 }] },
      { id: "toothed-sector", parent: 0, kind: "R", at: [0, 0, 0], axis: 1, q: [{ d: 0 }] },
    ],
    seed: [[-.005, .005]], constraints: [{ kind: "roll", input: { d: 0 }, output: { x: 0 }, factor: i.radiusM }],
    // Vertical static force balance N = weight - uplift. No pressure-angle force, vertical acceleration or guide reaction.
    lash: [i.weightN, i.upliftN],
    hooks: { inflate: [], require: [
      { id: "track-normal-force-N", value: { op: "-", a: { lash: 0 }, b: { lash: 1 } }, relation: ">", limit: 0 },
      { id: "rack-engagement-start-m", value: { op: "point", frame: 1, point: [0, 0, 0], axis: 0 }, relation: ">=", limit: -.05 },
      { id: "rack-engagement-end-m", value: { op: "point", frame: 1, point: [0, 0, 0], axis: 0 }, relation: "<=", limit: i.rackM },
      { id: "tooth-sector-end-deg", value: { d: 0 }, relation: "<=", limit: i.toothSectorDeg },
    ] }, rows: [], bodies: [], pairs: [], excludeAdjacent: false, maxDepth: 7, maxLeaves: 96,
  } };
}
export const proveIdealBascule = (i: IdealBasculeInput) => solveGraph(idealBasculeGraph(i));
export const readIdealBascule = (w: GraphWitness, i: IdealBasculeInput) => readGraph(w, idealBasculeGraph(i));
