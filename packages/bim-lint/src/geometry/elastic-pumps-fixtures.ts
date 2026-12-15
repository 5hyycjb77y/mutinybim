// SPDX-License-Identifier: Apache-2.0
/**
 * Example fixtures for the elastic pumps (M218 peristaltic, M219 AODD, M222 progressing cavity). Every number is a
 * made-up example for the tests and the toy, labelled as such: no measured part, no vendor record.
 */
import type { DeclaredCurveRecord } from "./declared-curve";
import type { PeristalticFixture } from "./elastic-pumps";

const EX = "example fixture (made up for the test; not a measured part)";
const pts = (xs: number[], lo: number[], hi: number[]) => xs.map((x, i) => ({ x, y: [lo[i]!, hi[i]!] as [number, number] }));

// ---------------------------------------------------------------- M218
/** A natural-rubber peristaltic hose: force per roller against squeeze ratio, loading and unloading (made-up example). */
export const NR_HOSE_RECORD: DeclaredCurveRecord = {
  id: "NR-hose-12.7x4.7 (example)",
  part: "natural rubber peristaltic hose, 12.7 mm bore, 4.7 mm wall, single braid",
  loadingDirection: { value: "loading-and-unloading", source: EX },
  history: { value: "measured after 10 000 conditioning passes (Mullins softening removed)", source: EX },
  dwell: { value: 1, source: EX },
  temperature: { band: [-10, 60], source: EX },
  fluids: { value: ["water", "dilute slurry"], source: EX },
  interpolation: { value: "monotone-enclosure", source: "declared-curve.ts: between points, the hull of their bands" },
  domain: { band: [0, 0.25], source: EX },
  curves: [
    { quantity: "force", direction: "loading", monotone: "nondecreasing", source: EX, points: pts([0, 0.05, 0.1, 0.15, 0.2, 0.25], [180, 330, 500, 700, 930, 1200], [230, 400, 590, 810, 1060, 1360]) },
    { quantity: "force", direction: "unloading", monotone: "nondecreasing", source: EX, points: pts([0, 0.05, 0.1, 0.15, 0.2, 0.25], [140, 270, 420, 600, 810, 1060], [200, 350, 520, 720, 950, 1220]) },
  ],
};
export function peristalticFixture(over: Partial<PeristalticFixture> = {}): PeristalticFixture {
  return {
    name: "M218 rotating-roller peristaltic hose pump (example)",
    rollers: 2,
    track: [60, 60.05], orbit: [32, 32.02], roller: [20, 20.01], footprint: [15, 25],
    bore: [12.6, 12.8], wall: [4.6, 4.8], wear: [0, 0.05],
    hose: {
      kind: "rubber", record: NR_HOSE_RECORD,
      foldRadius: { band: [0.2, 0.6], source: EX },
      overCompression: { min: { band: [0.08, 0.1], source: EX }, max: { band: [0.2, 0.22], source: EX } },
      life: { measure: "tensile-strain-range", range: { band: [0.6, 0.65], source: EX }, cycles: 3_000_000, basis: "median of 6 strip specimens, R = 0 in tension, 2 Hz, 23 °C (example)", miner: { value: 0.5, source: "declared critical Miner sum for elastomers (example)" } },
      temperature: [5, 40], fluid: "water",
    },
    rollerRating: { band: [1400, 1500], source: EX },
    demand: 35,
    turns: 100_000,
    ...over,
  };
}
