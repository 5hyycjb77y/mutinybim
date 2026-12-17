// SPDX-License-Identifier: Apache-2.0
/** Native G4/G5 companion to the declared load-path proof. This ideal assembly
 * has controlled contact switches and axial chain ratings supplied as data.
 * No real friction, ratchet tooth stress, wedge self-locking, or hoist rating. */
import { solveGraph } from "./joint-graph";
import { readGraph, type GraphRequest, type Scalar, type GraphWitness } from "./joint-graph-witness";
import { LOADED_HANDOVER_PRESETS, proveLoadedHandover, type LoadHandoverInput } from "./loaded-handover";
import { checkLoadedHandoverWitness } from "./loaded-handover-witness";
import type { I } from "./interval";

type LoadProof = ReturnType<typeof proveLoadedHandover>;
const pad = 0.125;
const snap = (t: number) => Math.round(t * 1024) / 1024;

/** Constrain demonstration parameters to exact binary cam knots separated by a ramp width. */
export function idealHoistInput(brakeEngage = 3, brakeCapacity = 110): LoadHandoverInput {
  const base = LOADED_HANDOVER_PRESETS.met;
  const edge = Math.max(1, Math.min(5.5, snap(brakeEngage)));
  return { ...base, holders: base.holders.map((h, i) => {
    const on = i === 1 ? edge : h.engages[0];
    const off = h.releases[1];
    return { ...h, engages: [on - pad, on], releases: [off, off + pad],
      capacityN: i === 1 ? [brakeCapacity, 120] : h.capacityN };
  }) };
}
function requests(proof: LoadProof): GraphRequest[] {
  const q = proof.request, groups: { range: I; ids: readonly string[]; held: boolean }[] = [];
  for (const cell of proof.result.cells) {
    if (cell.status === "met") groups.push({ range: cell.range, ids: cell.guaranteed, held: true });
  }
  if (proof.result.failure?.kind === "drop") {
    const [a, b] = proof.result.failure.range, m = (a + b) / 2;
    const first = proof.result.cells.find(c => c.range[0] === a && c.range[1] === b);
    // A claimed actual no-holder drop requires a witnessed released position;
    // an under-capacity holder instead remains a declared force-domain witness.
    if (first?.possible.length === 0) groups.push({ range: [m, m], ids: q.holders.map(h => h.id), held: false });
  }
  const cams = q.holders.map((h): Scalar => {
    const [a, b] = h.engages, [c, d] = h.releases;
    return { op: "cam", driver: 0, law: "hermite", knots: [[-4, 0, 0], [a, 0, 0], [b, 0.01, 0], [c, 0.01, 0], [d, 0, 0], [14, 0, 0]] };
  });
  return groups.map(({ range, ids, held }) => ({
    motion: { kind: "box" },
    graph: {
      drivers: [{ id: "normalized-lever-program", range }],
      joints: q.holders.map((h, i) => ({ id: h.id, kind: "P", at: [0, 0, 0], parent: -1, axis: 2, q: [cams[i]!] })),
      seed: [], constraints: [], rows: [], bodies: [], pairs: [], excludeAdjacent: false, maxDepth: 4, maxLeaves: 16,
      hooks: { inflate: [], require: ids.map(id => ({
        id: id + (held ? "-engaged" : "-released"),
        value: { op: "point", frame: q.holders.findIndex(h => h.id === id), point: [0, 0, 0], axis: 2 },
        relation: held ? ">=" : "<=", limit: held ? 0.005 : 0.004,
      })) },
    },
  }));
}
export type IdealHoistAnswer = Readonly<{
  authored: { readonly brakeEngage: number; readonly brakeCapacity: number };
  load: LoadProof; kinematics: readonly GraphWitness[];
}>;
export function proveIdealHoist(brakeEngage = 3, brakeCapacity = 110): IdealHoistAnswer {
  const load = proveLoadedHandover(idealHoistInput(brakeEngage, brakeCapacity));
  return { authored: { brakeEngage, brakeCapacity }, load, kinematics: requests(load).map(solveGraph) };
}
export function readIdealHoist(answer: IdealHoistAnswer) {
  if (!checkLoadedHandoverWitness(answer.load).accepted
    || canonical(answer.load.request) !== canonical(idealHoistInput(answer.authored.brakeEngage, answer.authored.brakeCapacity))) return false;
  const expected = requests(answer.load);
  return answer.kinematics.length === expected.length && expected.every((request, i) => {
    const r = readGraph(answer.kinematics[i], request);
    return r.status === "ok" && r.summary.verdict === "clear";
  });
}
const canonical = (q: unknown): string => JSON.stringify(q, (_k, x: unknown) => x && typeof x === "object" && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) : x);
