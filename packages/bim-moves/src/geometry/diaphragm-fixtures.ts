// SPDX-License-Identifier: Apache-2.0
/**
 * Example fixtures for M207 (the spring-diaphragm pressure-reducing regulator), metal and rubber. Every number is a
 * made-up example for the tests and the toy, labelled as such: no measured part, no vendor record.
 */
import type { MetalDiaphragm } from "./diaphragm";
import type { RegulatorFixture, RubberDiaphragm } from "./diaphragm-regulator";
import type { DeclaredCurveRecord } from "./declared-curve";
import type { ElasticMaterial } from "./elastic-types";

const EX = "example fixture (made up for the test; not a measured part)";
/** 301 stainless, full hard: the bands are typical handbook ranges, declared here as an example. */
export const SS301_FULL_HARD: ElasticMaterial = {
  id: "301-full-hard (example)",
  E: { band: [191000, 195000], source: EX },
  nu: { band: [0.29, 0.31], source: EX },
  Sy: { band: [1380, 1450], source: EX },
  Sut: { band: [1720, 1800], source: EX },
  density: { band: [7.9e-6, 8.0e-6], source: EX },
  endurance: { kind: "knee", Se: { band: [560, 600], source: EX } },
  derating: { kind: "component", source: EX },
  reversibleLimit: { band: [900, 950], source: EX },
};
export const METAL_DIAPHRAGM: MetalDiaphragm = {
  kind: "metal", a: 25, b: 12, h: [0.398, 0.402], material: SS301_FULL_HARD, form: "flat", isotropic: true,
  validity: { thinMax: { value: 0.05, source: "thin-plate limit h/a ≤ 1/20 (Timoshenko & Woinowsky-Krieger §1, plate theory scope); declared" }, slopeMax: { value: 0.3, source: "moderate rotations, |dw/dr| ≤ 0.3 (von Kármán's assumption; declared)" } },
};
const pts = (xs: number[], lo: number[], hi: number[]) => xs.map((x, i) => ({ x, y: [lo[i]!, hi[i]!] as [number, number] }));
/** A fabric-reinforced EPDM diaphragm, as a declared force–stroke and effective-area–stroke band (made-up example). */
export const EPDM_RECORD: DeclaredCurveRecord = {
  id: "EPDM-60A-fabric (example)",
  part: "fabric-reinforced EPDM diaphragm, 50 mm clamp, 24 mm plate",
  loadingDirection: { value: "loading-and-unloading", source: EX },
  history: { value: "third cycle after five conditioning cycles to 0.4 mm (Mullins softening removed)", source: EX },
  dwell: { value: 2, source: EX },
  temperature: { band: [-10, 60], source: EX },
  fluids: { value: ["water", "air"], source: EX },
  interpolation: { value: "monotone-enclosure", source: "declared-curve.ts: between points, the hull of their bands" },
  domain: { band: [0, 0.4], source: EX },
  curves: [
    { quantity: "force", direction: "loading", monotone: "nondecreasing", source: EX, points: pts([0, 0.1, 0.2, 0.3, 0.4], [0, 3, 6.5, 10.5, 15], [1, 4.5, 8.5, 13, 18]) },
    { quantity: "force", direction: "unloading", monotone: "nondecreasing", source: EX, points: pts([0, 0.1, 0.2, 0.3, 0.4], [-1, 1.5, 4.5, 8, 12], [0.5, 3, 6.5, 10.5, 15]) },
    { quantity: "effective-area", direction: "loading", monotone: "nonincreasing", source: EX, points: pts([0, 0.1, 0.2, 0.3, 0.4], [1110, 1085, 1060, 1035, 1010], [1140, 1115, 1090, 1065, 1040]) },
  ],
};
export const RUBBER_DIAPHRAGM: RubberDiaphragm = { kind: "rubber", record: EPDM_RECORD, temperature: [5, 40], fluid: "water" };

/** The healthy M207: inlet 0.8–1.2 MPa, 1–5 L/min, outlet held in 0.25–0.50 MPa. */
export function regulatorFixture(diaphragm: MetalDiaphragm | RubberDiaphragm, over: Partial<RegulatorFixture> = {}): RegulatorFixture {
  return {
    name: "M207 spring-diaphragm pressure-reducing regulator (example)",
    diaphragm,
    spring: { preload: [297, 303], rate: [19.4, 20.6], source: EX },
    valve: { openStop: 0, seatStroke: 0.2, kv: { band: [57, 63], source: EX }, law: { statement: "Q = k_v · lift · √(p_in − p_out): sharp-edged orifice, area linear in lift, incompressible turbulent flow", source: "orifice equation (any fluid-mechanics text, e.g. White, Fluid Mechanics §6.12); k_v declared" } },
    outletBand: [0.25, 0.5],
    inlet: [0.8, 1.2],
    flow: [1, 5],
    pieces: 4,
    cells: 10,
    factors: { ny: 1.2, nf: 1.25 },
    life: { kind: "infinite" },
    ...over,
  };
}
