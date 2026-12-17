// SPDX-License-Identifier: Apache-2.0
/**
 * Lock Bench second reader. No solver, hash, graph, truth table or native trig.
 * This is an inner proof; its parent binds the entire receipt in storedDigest.
 */
type Pair = readonly [number, number];
type Obj = Record<string, unknown>;
const object = (x: unknown): x is Obj => typeof x === "object" && x !== null && !Array.isArray(x);
function equal(a: unknown, b: unknown): boolean {
  if (typeof b === "number") return Number.isFinite(b) && a === b;
  if (b === null || typeof b !== "object") return a === b;
  if (!a || typeof a !== "object" || Array.isArray(a) !== Array.isArray(b)
      || (Array.isArray(a) && a.length !== (b as unknown[]).length)) return false;
  const keys = Object.keys(b);
  return Object.keys(a).length === keys.length && keys.every(k => Object.hasOwn(a, k) && equal((a as Obj)[k], (b as Obj)[k]));
}

/** Check a fixed synthetic cartridge under a caller-bound rest load. The
 * equations here work in 1/64 ticks, exact dyadics of magnitude < 2^20.
 * At each dwell, the load line has no projection onto the plate drive.
 * On the ramp, 2 dx = 3 dq; the normal is proportional to (-3,2).
 */
export function readLockDeadbolt(receipt: unknown, kit: unknown, load: Pair = [35, 40]): boolean {
  try {
    if (!object(kit) || !object(receipt)) return false;
    const request = { kit, endLoadN: load };
    const empty = { ...request, travelMm: null, insidePullMm: null, proof: null };
    if (!(Array.isArray(load) && load.length === 2 && 0 < load[0] && load[0] <= load[1] && load[1] <= 100000
      && typeof load[0] === "number" && typeof load[1] === "number" && typeof kit.deadbolt === "boolean"
      && typeof kit.link === "boolean" && (kit.dog === "switch" || kit.dog === "fixed" || kit.dog === "none"))) {
      return equal(receipt, { ...empty, holds: "not proven", coupled: "not proven",
        verdict: "not proven", reason: "unsupported bolt trial" });
    }
    if (!kit.deadbolt) return equal(receipt, { ...empty, holds: "absent", coupled: "absent", verdict: "met", reason: "no bolt fitted" });

    const fixture = {
      padMu: [1 / 4, 1 / 4], padNormalN: [20, 24], bearingN: [60, 65],
      operatingLoadN: [-3, 3], inputLimitN: 16, takeoffLimitNmm: 240,
      hubRadiusMm: 15, hubT: [0, 1 / 2],
    };
    const dog = kit.dog === "switch" ? 1 : 0;
    const holds = load[1] <= 60 ? "met" : load[0] > 65 ? "short" : "not proven";
    const cuts = [0, 2, 10, 12];
    const withdrawal = (q: number) => q <= 2 ? 0 : q >= 10 ? 12 : (3 * q - 6) / 2;
    const cells = [0, 1, 2].map(i => {
      const a = cuts[i]!, b = cuts[i + 1]!;
      const u = withdrawal(a), v = withdrawal(b);
      const ratio2 = i === 1 ? 3 : 0;
      if ((v - u) * 2 !== ratio2 * (b - a)) throw new Error("discontinuous slot");
      const label = i === 0 ? "thrown" : "parked";
      const holder = ratio2 ? null : {
        range: i === 0 ? [a, b - 1] : [a + 1, b], guaranteed: [label], possible: [label], supportN: [60, 65],
        status: holds === "not proven" ? "not_proven" : holds,
      };
      // Both travel directions: an aiding tip pushes the slide while the
      // dog is disengaged; the opposing tip and dog both resist withdrawal.
      const lo = 64 * 5 - 32 * 3 * ratio2;
      const hi = 64 * 6 + 32 * (3 + dog) * ratio2;
      const peak2 = 16 * (3 + dog) ** 2 * (4 + ratio2 ** 2);
      if (lo <= 0 || hi > 16 * 64 || 15 * hi > 240 * 64 || peak2 > 60 ** 2 * 64) throw new Error("contact capacity");
      return {
        q: [a, b], withdrawalMm: [u, v], slope: ratio2 / 2, holder,
        effortN: [(lo - 1) / 64, (hi + 1) / 64],
        normalPeakSquaredN2: [(peak2 - 1) / 64, (peak2 + 1) / 64],
        takeoffNmm: [(9 * lo - 1) / 64, (15 * hi + 1) / 64],
      };
    });
    // t=a/b on [0,1/2]. The abscissa is increasing since b²-a²>0;
    // hence a closed stroke 0..2R*1*2/(1+4) and no overtravel.
    const stroke = 4 * fixture.hubRadiusMm / 5;
    const insidePullMm = kit.link ? withdrawal(stroke) : 0;
    const arms = [0, 12].map(initialQ => {
      const seated = initialQ === 12 || insidePullMm === 12;
      return {
        initialQ, finalQ: seated ? 12 : 0, afterReturnQ: seated ? 12 : 0, remainingMm: seated ? 0 : 12,
        advanceGapMm: kit.link ? [0, initialQ] : null, returnGapMm: kit.link ? [0, 12] : null,
      };
    });
    const coupled = insidePullMm === 12 ? "met" : "short";
    const verdict = coupled === "short" ? coupled : holds;
    const reason = coupled === "short" ? "inside link absent: thrown bolt remains out"
      : holds === "short" ? "rest load exceeds bearing capacity"
      : holds === "met" ? "held and coupled" : "rest bearing capacity unresolved";
    return equal(receipt, { ...request, holds, coupled, insidePullMm, travelMm: 12, verdict, reason,
      proof: { fixture, dogN: [0, dog], cells, stroke, arms } });
  } catch { return false; }
}
