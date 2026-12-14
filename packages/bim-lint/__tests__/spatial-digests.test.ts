/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
/**
 * The spatial envelope's digest rule (geometry/spatial-schema.ts): travelDigest, obstacleDigest and digest depend only
 * on what every engine computes alike, so a page and Node name the same question and answer with the same digests;
 * storedDigest seals the stored numbers as written.
 *
 * A second engine is simulated in plain node: every transcendental Math function (sin, cos, atan2, acos, …) returns
 * its result moved by one ulp, up, down or not at all, from a seeded sequence. ECMA-262 allows exactly that freedom,
 * and V8 builds differ by it. Then, for one fixture of each kind and outcome:
 *   - travelDigest, obstacleDigest and digest are unchanged;
 *   - the stored numbers did move (storedDigest differs) on the 3D tiers, so the test bites;
 *   - the other engine's witness is accepted by the checker running on the real Math.
 */
import { checkCarriedMove, slewingJib } from "../src/geometry/carried";
import { checkCarriedWitness, type CarriedWitnessIn } from "../src/geometry/carried-witness";
import { checkCrossedMove, recheckCrossed } from "../src/geometry/crossed";
import { CARDAN_DEFAULTS, cardanDrive } from "../src/geometry/crossed-templates";
import { checkLiftMove, risingButt, swingClamp } from "../src/geometry/lift";
import { checkLiftWitness, type LiftWitnessIn } from "../src/geometry/lift-witness";
import { checkReadingMove, checkValve, faucetCartridge, FAUCET_DEFAULTS, VALVE_DEFAULTS } from "../src/geometry/readings";
import { checkReadingWitness, type ReadingWitnessIn } from "../src/geometry/readings-witness";
import { portableAtan2Deg, portableSinCosDeg } from "../src/geometry/spatial-schema";

const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
const ulp = (x: number, d: number) => { if (!Number.isFinite(x) || x === 0 || d === 0) return x; f64[0] = x; u64[0] = u64[0]! + BigInt(d * Math.sign(x)); return f64[0]!; };
const TRANSCENDENTAL = ["sin", "cos", "tan", "atan2", "atan", "asin", "acos", "exp", "log", "pow", "hypot", "cbrt", "expm1", "log1p", "sinh", "cosh", "tanh"] as const;
/** Run `f` as if on another engine: every transcendental result moved by an ulp, from a seeded sequence. */
function onAnotherEngine<T>(seed: number, f: () => T): T {
  const M = Math as unknown as Record<string, (...a: number[]) => number>, saved = TRANSCENDENTAL.map((k) => [k, M[k]!] as const);
  let s = seed >>> 0;
  const step = () => { s = (s * 1664525 + 1013904223) >>> 0; return ((s >>> 16) % 3) - 1; };
  for (const [k, g] of saved) M[k] = (...a: number[]) => ulp(g(...a), step());
  try { return f(); } finally { for (const [k, g] of saved) M[k] = g; }
}

type W = { travelDigest: string; obstacleDigest: string; digest: string; storedDigest: string; obstacles: { verdict: string } };
const JIB = { luffFrom: 12, luffTo: 16, beamZ: 8000, columnRadius: 33500 };
const ok = (v: { status?: string; ok?: boolean }) => v.status === "ok" || v.ok === true;
const cases: [string, () => W, (w: W) => { status?: string; ok?: boolean }, boolean][] = [
  ["lift, Blocked (rising butt)", () => checkLiftMove(risingButt({ rise: 6, carpet: 11, gap: 10 })).witness, (w) => checkLiftWitness(w as unknown as LiftWitnessIn), true],
  ["lift, Not proven (rising butt at the edge)", () => checkLiftMove(risingButt({ rise: 9.3807, carpet: 11, gap: 10 })).witness, (w) => checkLiftWitness(w as unknown as LiftWitnessIn), true],
  ["lift, Clear with a hold (swing clamp)", () => checkLiftMove(swingClamp({})).witness, (w) => checkLiftWitness(w as unknown as LiftWitnessIn), true],
  ["crossed, Clear (double Cardan 5° out)", () => checkCrossedMove(cardanDrive({ ...CARDAN_DEFAULTS, layout: "double", phase: 5, beta: 25 })).witness, (w) => recheckCrossed(w as never), true],
  ["crossed, Blocked (β = 40°)", () => checkCrossedMove(cardanDrive({ ...CARDAN_DEFAULTS, beta: 40 })).witness, (w) => recheckCrossed(w as never), true],
  ["carried, Blocked (beam)", () => checkCarriedMove(slewingJib({ ...JIB, luffTo: 20, beamZ: 7500 })).witness, (w) => checkCarriedWitness(w as unknown as CarriedWitnessIn), true],
  ["carried, Not proven (beam corner)", () => checkCarriedMove(slewingJib({ ...JIB, luffTo: 20, beamZ: 7799.61 })).witness, (w) => checkCarriedWitness(w as unknown as CarriedWitnessIn), true],
  ["reading, short (stiff valve spring)", () => checkReadingMove(checkValve({ ...VALVE_DEFAULTS, rate: 1 })).witness, (w) => checkReadingWitness(w as unknown as ReadingWitnessIn), false],
  ["reading, met (faucet)", () => checkReadingMove(faucetCartridge(FAUCET_DEFAULTS)).witness, (w) => checkReadingWitness(w as unknown as ReadingWitnessIn), false],
];

describe("declared digests are the same on another engine", () => {
  for (const [name, make, read, moves] of cases) it(name, () => {
    const here = make();
    expect(ok(read(here))).toBe(true);
    let moved = false;
    for (const seed of [7, 8]) {
      const there = onAnotherEngine(seed, make);
      expect(there.travelDigest).toBe(here.travelDigest);
      expect(there.obstacleDigest).toBe(here.obstacleDigest);
      expect(there.digest).toBe(here.digest);
      expect(there.obstacles.verdict).toBe(here.obstacles.verdict);
      if (there.storedDigest !== here.storedDigest) moved = true;
      expect(ok(read(there))).toBe(true);
    }
    if (moves) expect(moved).toBe(true);
  });
});

describe("portable trig for declared geometry", () => {
  it("sin and cos in degrees: within 1e-15 of Math, periodic, exact at multiples of 90°, the same under another engine", () => {
    for (let d = -180; d <= 180; d += 0.37) {
      const [s, c] = portableSinCosDeg(d), r = (d * Math.PI) / 180;
      expect(Math.abs(s - Math.sin(r))).toBeLessThan(1e-15);
      expect(Math.abs(c - Math.cos(r))).toBeLessThan(1e-15);
    }
    for (const d of [12.25, -30, 89.5]) for (const k of [-2, 1, 3]) expect(portableSinCosDeg(d + 360 * k)).toEqual(portableSinCosDeg(d));
    for (const d of [0, 90, 180, 270, 360, -90, 450]) {
      const [s, c] = portableSinCosDeg(d);
      expect([0, 1, -1].includes(s) && [0, 1, -1].includes(c)).toBe(true);
    }
    const here = [12, 20, -30, 33.3].map(portableSinCosDeg), there = onAnotherEngine(3, () => [12, 20, -30, 33.3].map(portableSinCosDeg));
    expect(there).toEqual(here);
  });
  it("atan2 in degrees, all four quadrants", () => {
    for (const [y, x] of [[1, 2], [3, -1], [-2, -5], [-1, 4], [0, -1], [5, 0], [1e-9, 1], [1, 1e-9]] as const)
      expect(Math.abs(portableAtan2Deg(y, x) - (Math.atan2(y, x) * 180) / Math.PI)).toBeLessThan(1e-12);
  });
});
