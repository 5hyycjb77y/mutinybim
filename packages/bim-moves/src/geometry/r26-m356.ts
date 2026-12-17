// SPDX-License-Identifier: Apache-2.0
/** Finite 64:66 straight-flank strain wave. Synthetic law only. See the
 * standalone reader for the shape, units and energy equivalence. */
import { solveGraph } from "./joint-graph";
import { readGraph, replayGraph, type GraphWitness, type Band } from "./joint-graph-witness";
import { ringFixture } from "./r25-m356";
import { ringAnswer, ringQuestion, validRing, type RingAnswer, type RingData } from "./r25-m356-witness";
import { checkFinite, equalWire, landBounds, landQuestion, type WaveAnswer, type WaveCell } from "./r26-m356-witness";

export interface WaveReceipt {
  model: "r26-m356/1"; fixture: RingData;
  ring: { trials: GraphWitness[]; answer: RingAnswer };
  lands: GraphWitness | null;
  answer: WaveAnswer;
}
export function waveFixture(): RingData {
  return { ...ringFixture(), torqueNmm: [15.95,16.05] };
}
// Remove R25's non-physical reference gear BEFORE solving. Exactly four
// balances and four uncertain equilibrium coordinates; no output driver.
function energy(f: RingData, loaded: boolean, seed: readonly Band[]) {
  const { motion, graph } = ringQuestion(f,loaded,seed);
  return { motion, graph: { ...graph, joints: graph.joints.slice(0,1),
    constraints: graph.constraints.filter(row => row.kind === "zero") } };
}
function attempt(f: RingData, loaded: boolean) {
  const q = energy(f,loaded,[[.002,.005],[.15,.2],[.3,.45],[-.01,.05]]);
  const trial = solveGraph(q);
  const leaf = trial.proof[0]!;
  if (!("inclusion" in leaf) || !leaf.inclusion) return trial;
  const request = energy(f,loaded,leaf.inclusion.box);
  return { ...trial, request, summary: replayGraph(request,trial.route,trial.proof) };
}
// Propose by advancing one fixed pitch and solving each touching face for Q.
// IDs are lifted through the wrap so a gear ratio is never an input.
function follow(cells: WaveCell[]) {
  for (let j = 0; j < 66; j++) {
    const cell: WaveCell = { j, pairs: [], tips: [], q: [0,0], weights: [] };
    for (let apex = 0; apex < 2; apex++) {
      const i = j + apex*32, k = j + apex*33;
      cell.tips.push([(i+63)%64,(k+65)%66],[(i+2)%64,(k+2)%66]);
      for (let m = 0; m <= 1; m++) {
        const tooth = i+m, fixed = k+m;
        cell.pairs.push([tooth%64,fixed%66]);
        const d = fixed-j-33*apex;
        cell.weights.push([1-Math.abs(d),1-Math.abs(d-1)]);
        const q0 = 32*fixed-33*tooth+d;
        if (!apex && !m) cell.q = [q0,q0-1];
        else if (cell.q[0] !== q0) throw Error("incompatible mesh");
      }
    }
    cells.push(cell);
  }
  const outputDeg = (cells[65]!.q[1]-cells[0]!.q[0])*360/(66*32);
  return { outputDeg, ratio: 360/outputDeg };
}
function outline(f: RingData, result: RingAnswer) {
  const load = result.load;
  if (!load) return null;
  const b = landBounds(load,f.gapMm,f.shaftNmm);
  return b.inChart ? landQuestion(b,load.flank === "loaded") : null;
}
function reduce(f: RingData, result: RingAnswer, lands: GraphWitness | null): WaveAnswer {
  const a: WaveAnswer = { status: "not proven", stop: result.stop, verifiedDeg: 0,
    peakN: null, heelGapMm: null, heel2GapMm: null, crestOverlapMm: null,
    faceAdvanceMm: null, toothTorqueEachApexNmm: null, shaftTorqueNmm: null,
    cells: [], outputDeg: null, ratio: null, failure: null };
  if (!result.load) return a;
  if (!lands) return { ...a, stop: "outside finite-land chart" };
  const l = result.load, b = landBounds(l,f.gapMm,f.shaftNmm);
  a.heelGapMm = b.heelGapMm;
  a.heel2GapMm = b.heel2GapMm;
  a.faceAdvanceMm = b.faceAdvanceMm;
  if (lands.summary.verdict === "blocked" && b.heel2GapMm[1] < 0)
    return { ...a, status: "short", stop: "heel interference",
      failure: { atDeg: 0, pair: [2,2], kind: "heel" } };
  if (lands.summary.verdict !== "clear" || b.heelGapMm[0] <= 0)
    return { ...a, stop: "heel or land clearance unresolved" };
  if (l.flank === "free")
    return { ...a, status: "short", stop: "mesh unloaded",
      failure: { atDeg: 0, pair: [0,0], kind: "unloaded" } };
  a.crestOverlapMm = b.crestOverlapMm;
  a.peakN = l.normalEachN;
  a.toothTorqueEachApexNmm = b.toothTorqueEachApexNmm;
  a.shaftTorqueNmm = b.shaftTorqueNmm;
  // The cap is a requirement, NOT constitutive yielding. An overload still
  // has a full geometric certificate with a failed requirement at T=0.
  if (l.normalEachN[0] > f.limitN)
    a.failure = { atDeg: 0, pair: [0,0], kind: "cap" };
  return { ...a, status: result.status, verifiedDeg: 360 };
}
export function proveWave(f: RingData): WaveReceipt {
  if (!validRing(f)) throw Error("Invalid flexspline input");
  const trials = [attempt(f,true),attempt(f,false)];
  const ring = { trials, answer: ringAnswer(f,trials) };
  const q = outline(f,ring.answer);
  const lands = q && solveGraph(q);
  const answer = reduce(f,ring.answer,lands);
  if (answer.verifiedDeg === 360) Object.assign(answer,follow(answer.cells));
  const receipt: WaveReceipt = { model: "r26-m356/1", fixture: f, ring, lands, answer };
  return JSON.parse(JSON.stringify(receipt));
}
/** Mandatory independent composite read. Neither the solver nor any hash
 * participates. Re-bind all native sections to the caller's specimen. */
export function readWave(raw: unknown, expected: RingData): raw is WaveReceipt {
  try {
    const w = raw as WaveReceipt;
    if (!validRing(expected) || !equalWire(Object.keys(w).sort(),["answer","fixture","lands","model","ring"]) ||
        w.model !== "r26-m356/1" || !equalWire(expected,w.fixture) ||
        !equalWire(Object.keys(w.ring).sort(),["answer","trials"]) ||
        !Array.isArray(w.ring.trials) || w.ring.trials.length !== 2) return false;
    for (const [i,g] of w.ring.trials.entries()) {
      const seed = g.request.graph.seed, leaf = g.proof[0]!;
      if (seed.length !== 4 || g.proof.length !== 1 || !("inclusion" in leaf) ||
          (leaf.inclusion && !equalWire(leaf.inclusion.box,seed)) ||
          readGraph(g,energy(expected,i === 0,seed)).status !== "ok") return false;
    }
    const result = ringAnswer(expected,w.ring.trials);
    if (!equalWire(result,w.ring.answer)) return false;
    const q = outline(expected,result);
    if (q ? readGraph(w.lands,q).status !== "ok" : w.lands !== null) return false;
    return checkFinite(w.answer,expected,result,w.lands?.summary.verdict ?? null);
  } catch { return false; }
}
