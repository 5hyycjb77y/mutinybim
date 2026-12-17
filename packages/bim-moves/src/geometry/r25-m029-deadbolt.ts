// SPDX-License-Identifier: Apache-2.0
/**
 * Lock Bench: synthetic, reversible, captive dwell cam. No field rating.
 *
 * Internal ideal right-angle transmission (ratio +1) copies the plate input q
 * to the transverse guide. In that guide a point follower is captive between
 * matched, zero-play walls. Its axial withdrawal x(q) rises from 0 to 12;
 * nominal bolt projection is 12-x. The 2 mm flats at both ends are the
 * positive stops: end force gives zero generalized effort, not a friction lock.
 * No impact: a commanded traversal may come to rest at both profile joins.
 *
 * During deliberate actuation, the end test is removed. For axial load F,
 * guide slope s, slot reaction squared is F²(1+s²), and input effort from
 * virtual work is s F. Either end-load direction; dog resistance never aids
 * the stroke. A pad on the drive plate keeps the one-way inside takeoff in
 * compression throughout; it also holds the plate as that takeoff returns.
 * Direct bidirectional drives engage only while commanded. Ideal rigid rods,
 * guides and contact faces (mu=[0,0]); no concurrent commands or dynamics.
 */
import { add, mul, pt, scale, type I } from "./interval";
import { evaluateLoadedHandoverCell } from "./loaded-handover";
import type { LockKit } from "./r25-m029-case";
export { readLockDeadbolt } from "./r25-m029-deadbolt-witness";

type Grade = "met" | "short" | "not proven";
type Row = Grade | "absent";
const profile = [[0, 0], [2, 0], [10, 12], [12, 12]] as const;
const fixture = {
  padMu: [.25, .25], padNormalN: [20, 24], bearingN: [60, 65],
  operatingLoadN: [-3, 3], inputLimitN: 16, takeoffLimitNmm: 240,
  hubRadiusMm: 15, hubT: [0, .5],
} as const;

// All exact results here are multiples of 1/2. Retain a 1/64 outward
// guard for interval evaluation; reader checks these boxes in integer ticks.
const box = (v: I): I => [Math.floor(64 * v[0]) / 64, Math.ceil(64 * v[1]) / 64];
const pass = (s: string): Grade => s === "met" ? "met" : s === "short" ? "short" : "not proven";
function prove(kit: LockKit, endLoadN: I) {
  const dogN: I = kit.dog === "switch" ? [0, 1] : [0, 0]; // <=2 N over 4 mm per 12 mm
  const brake = mul(fixture.padMu, fixture.padNormalN);
  const cells = profile.slice(1).map(([q1, x1], i) => {
    const [q0, x0] = profile[i]!;
    const q: I = [q0, q1], slope = (x1 - x0) / (q1 - q0);
    const load = add(fixture.operatingLoadN, dogN);
    const effort = add(brake, scale(slope, load));
    const axialPeak = add(pt(fixture.operatingLoadN[1]), pt(dogN[1]));
    const reaction = scale(1 + slope * slope, mul(axialPeak, axialPeak));
    const torque = mul([9, 15], effort);
    // Stronger than a point test: check the inner millimetre of each
    // flat, one millimetre clear of its kink. Never add wall capacities.
    const holder = slope === 0 ? evaluateLoadedHandoverCell({
      domain: [0, 12], loadN: endLoadN,
      holders: [{id: i === 0 ? "thrown" : "parked", engages: pt(q0), releases: pt(q1), capacityN: fixture.bearingN}],
    }, i === 0 ? [0, 1] : [11, 12]) : null;
    return {
      q, withdrawalMm: [x0, x1] as I, slope, holder,
      effortN: box(effort), normalPeakSquaredN2: box(reaction), takeoffNmm: box(torque),
    };
  });
  const stops = cells.filter(c => c.slope === 0).map(c => pass(c.holder?.status ?? ""));
  const holds: Grade = stops.includes("short") ? "short" : stops.length === 2 && stops.every(s => s === "met") ? "met" : "not proven";
  const supported = cells.every(c => c.effortN[0] > 0 && c.effortN[1] <= fixture.inputLimitN &&
    c.takeoffNmm[1] <= fixture.takeoffLimitNmm && c.normalPeakSquaredN2[1] <= fixture.bearingN[0] ** 2);
  // Inside pin p=30t/(1+t²), dp/dtheta=15(1-t²)/(1+t²) in [9,15].
  // Plate q >= p if linked. q=max(qInitial,p) is selected by positive
  // resistance. For a return stroke q is constant, not the reverse path.
  const pin = (t: number) => 2 * fixture.hubRadiusMm * t / (1 + t * t);
  const stroke = pin(fixture.hubT[1]) - pin(fixture.hubT[0]);
  const arms = [0, 12].map(initialQ => {
    const finalQ = kit.link ? Math.max(initialQ, stroke) : initialQ;
    const x = Math.min(12, Math.max(0, (finalQ - 2) * 1.5));
    return {
      initialQ, finalQ, afterReturnQ: finalQ, remainingMm: 12 - x,
      advanceGapMm: kit.link ? [finalQ - stroke, initialQ] : null,
      returnGapMm: kit.link ? [finalQ - stroke, finalQ] : null,
    };
  });
  const insidePullMm = supported ? 12 - arms[0]!.remainingMm : null;
  const coupled: Grade = !supported ? "not proven" : insidePullMm === 12 ? "met" : "short";
  return { holds, coupled, insidePullMm, travelMm: supported ? 12 : null,
    proof: { fixture: structuredClone(fixture), dogN, cells, stroke, arms: supported ? arms : null } };
}

export interface LockDeadboltReceipt {
  kit: LockKit;
  /** Positive magnitude, tested with either sign at each rest position. */
  endLoadN: I;
  verdict: Grade;
  reason: string;
  holds: Row;
  coupled: Row;
  travelMm: number | null;
  insidePullMm: number | null;
  proof: ReturnType<typeof prove>["proof"] | null;
}

/** Component proof. Reachability, latch motion and assembly belong to their
 * respective readers. The composite Lock Bench envelope binds this receipt. */
export function solveLockDeadbolt(source: LockKit, load: I = [35, 40]): LockDeadboltReceipt {
  const kit = structuredClone(source), endLoadN = structuredClone(load);
  const empty = { kit, endLoadN, travelMm: null, insidePullMm: null, proof: null };
  if (!Array.isArray(load) || load.length !== 2 || !load.every(v => Number.isFinite(v) && v > 0 && v <= 1e5)
    || load[0] > load[1] || typeof kit.deadbolt !== "boolean" || typeof kit.link !== "boolean"
    || !["none", "fixed", "switch"].includes(kit.dog)) {
    return { ...empty, holds: "not proven", coupled: "not proven", verdict: "not proven", reason: "unsupported bolt trial" };
  }
  if (!kit.deadbolt) return { ...empty, holds: "absent", coupled: "absent", verdict: "met", reason: "no bolt fitted" };
  const result = prove(kit, endLoadN);
  const { holds, coupled } = result;
  const verdict = holds === "short" || coupled === "short" ? "short" : holds !== "met" || coupled !== "met" ? "not proven" : "met";
  const reason = coupled === "short" ? "inside link absent: thrown bolt remains out"
    : holds === "short" ? "rest load exceeds bearing capacity"
    : holds !== "met" ? "rest bearing capacity unresolved" : coupled !== "met" ? "takeoff unresolved" : "held and coupled";
  return { kit, endLoadN, ...result, verdict, reason };
}
