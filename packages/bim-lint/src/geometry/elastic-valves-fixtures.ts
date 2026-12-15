// SPDX-License-Identifier: Apache-2.0
/**
 * Example fixtures for the elastomer valves (elastic-valves.ts): M206 pinch, M205 weir, M212 actuator, M231 deluge.
 * Every number is a made-up example for the tests and the toy, labelled as such: no measured part, no vendor record.
 */
import type { ActuatorFixture, DelugeFixture, PinchFixture, ValveRecord, WeirFixture } from "./elastic-valves";

const EX = "example fixture (made up for the test; not a measured part)";
const MONO = { value: "monotone-enclosure" as const, source: "declared-curve.ts: between points, the hull of their bands" };
const pts = (xs: number[], lo: number[], hi: number[]) => xs.map((x, i) => ({ x, y: [lo[i]!, hi[i]!] as [number, number] }));
const both = { value: "loading-and-unloading" as const, source: EX };

/** A natural-rubber DN25 pinch sleeve squeezed by two bars: squeeze force against the bars' total travel. */
export const SLEEVE_RECORD: ValveRecord = {
  id: "NR-DN25-sleeve (example)", part: "natural-rubber pinch sleeve, 25 mm bore, 4 mm wall, two flat bars 40 mm wide",
  loadingDirection: both,
  history: { value: "fourth cycle after three conditioning squeezes to closure (Mullins softening removed)", source: EX },
  dwell: { value: 5, source: EX }, temperature: { band: [-10, 70], source: EX }, fluids: { value: ["water", "slurry"], source: EX },
  interpolation: MONO, domain: { band: [0, 30], source: EX }, pressure: { band: [0, 1], source: EX },
  sealGap: { band: [6.6, 7.2], source: "EX: every specimen sealed against 0–1 MPa at a bar gap ≤ 6.6 mm; none above 7.2 mm" },
  curves: [
    { quantity: "force", direction: "loading", monotone: "nondecreasing", source: EX, points: pts([0, 4, 8, 12, 16, 20, 24, 26, 28, 30], [0, 30, 70, 110, 160, 230, 420, 700, 1200, 1900], [5, 45, 95, 145, 205, 290, 520, 850, 1450, 2300]) },
    { quantity: "force", direction: "unloading", monotone: "nondecreasing", source: EX, points: pts([0, 4, 8, 12, 16, 20, 24, 26, 28, 30], [0, 10, 35, 65, 100, 150, 300, 520, 950, 1500], [3, 25, 60, 100, 140, 200, 390, 640, 1150, 1800]) },
  ],
};
export function pinchFixture(over: Partial<PinchFixture> = {}): PinchFixture {
  return {
    kind: "pinch", name: "M206 flexible-sleeve pinch valve (example)",
    sleeve: { record: SLEEVE_RECORD, temperature: [5, 40], fluid: "water", bore: 25, wall: [3.8, 4.2], contactLength: 40 },
    ring: { thinMax: { value: 0.1, source: "thin ring t/R ≤ 0.1 (Roark, Formulas for Stress and Strain, ch. 9 scope); declared" }, strainMax: { value: 0.05, source: "linear-elastic ring, surface strain ≤ 5 %; declared" } },
    openGap: 34, stop: 28, close: [2600, 2800], reopenTo: 4, line: [0, 0.6], pieces: 4, cells: 14,
    ...over,
  };
}

/** An EPDM weir diaphragm on its compressor: closing force, effective area under line pressure. */
export const WEIR_RECORD: ValveRecord = {
  id: "EPDM-weir-DN25 (example)", part: "fabric-backed EPDM weir diaphragm, 4 mm, stud-bonded to the compressor",
  loadingDirection: both,
  history: { value: "third cycle after five conditioning closures (Mullins softening removed)", source: EX },
  dwell: { value: 10, source: EX }, temperature: { band: [-20, 90], source: EX }, fluids: { value: ["water", "steam condensate"], source: EX },
  interpolation: MONO, domain: { band: [0, 12], source: EX }, pressure: { band: [0, 1], source: EX },
  sealGap: { band: [3.0, 3.3], source: "EX: every specimen sealed against 0–1 MPa at a compressor gap ≤ 3.0 mm; none above 3.3 mm" },
  curves: [
    { quantity: "force", direction: "loading", monotone: "nondecreasing", source: EX, points: pts([0, 2, 4, 6, 8, 10, 11, 12], [0, 40, 90, 150, 230, 400, 650, 1000], [20, 60, 120, 190, 290, 500, 800, 1250]) },
    { quantity: "force", direction: "unloading", monotone: "nondecreasing", source: EX, points: pts([0, 2, 4, 6, 8, 10, 11, 12], [0, 15, 50, 100, 170, 300, 500, 780], [10, 35, 80, 140, 220, 380, 620, 950]) },
    { quantity: "effective-area", direction: "loading", monotone: "nonincreasing", source: EX, points: pts([0, 2, 4, 6, 8, 10, 11, 12], [520, 500, 470, 430, 380, 320, 280, 250], [600, 575, 545, 500, 445, 380, 340, 300]) },
  ],
};
export function weirFixture(over: Partial<WeirFixture> = {}): WeirFixture {
  return {
    kind: "weir", name: "M205 weir elastomeric diaphragm isolation valve (example)",
    diaphragm: { record: WEIR_RECORD, temperature: [5, 60], fluid: "water", thickness: [3.6, 4.0] },
    openGap: 14, stop: 11.2, close: [2200, 2400], open: [500, 800], line: [0, 1], pieces: 4, cells: 14,
    ...over,
  };
}

/** A fabric-reinforced nitrile actuator diaphragm, 200 mm: its own force and its effective area against stroke. */
export const ACTUATOR_RECORD: ValveRecord = {
  id: "NBR-200-actuator (example)", part: "fabric-reinforced nitrile rolling diaphragm, 200 mm, 25 mm stroke",
  loadingDirection: both,
  history: { value: "tenth cycle after conditioning strokes to 25 mm (Mullins softening removed)", source: EX },
  dwell: { value: 3, source: EX }, temperature: { band: [-30, 80], source: EX }, fluids: { value: ["air", "nitrogen"], source: EX },
  interpolation: MONO, domain: { band: [0, 25], source: EX }, pressure: { band: [0, 0.4], source: EX },
  curves: [
    { quantity: "force", direction: "loading", monotone: "nondecreasing", source: EX, points: pts([0, 5, 10, 15, 20, 25], [0, 20, 45, 75, 110, 160], [15, 40, 70, 105, 150, 210]) },
    { quantity: "force", direction: "unloading", monotone: "nondecreasing", source: EX, points: pts([0, 5, 10, 15, 20, 25], [-10, 5, 25, 50, 80, 120], [5, 25, 50, 80, 115, 165]) },
    { quantity: "effective-area", direction: "loading", monotone: "nonincreasing", source: EX, points: pts([0, 5, 10, 15, 20, 25], [30500, 30000, 29300, 28400, 27200, 25600], [31500, 31000, 30300, 29400, 28200, 26700]) },
  ],
};
export function actuatorFixture(over: Partial<ActuatorFixture> = {}): ActuatorFixture {
  return {
    kind: "actuator", name: "M212 pneumatic spring-return diaphragm actuator (example)",
    diaphragm: { record: ACTUATOR_RECORD, temperature: [0, 50], fluid: "air" },
    spring: { preload: [580, 620], rate: [105, 115], source: EX },
    load: [0, 50], friction: [20, 60], stroke: 20, supply: [0.14, 0.25], vent: [0, 0.005],
    signal: [{ p: 0.04, s: 5.25, tol: 2.75 }, { p: 0.06, s: 10.25, tol: 2.75 }, { p: 0.08, s: 14.5, tol: 2.75 }],
    homeTol: 0.5, pieces: 4, cells: 40,
    ...over,
  };
}

/** The priming-chamber diaphragm of a DN100 deluge valve's latch: its own force and area against pushrod stroke. */
export const DELUGE_RECORD: ValveRecord = {
  id: "EPDM-priming-60 (example)", part: "EPDM priming-chamber diaphragm, 42 mm effective, on the latch pushrod",
  loadingDirection: both,
  history: { value: "third cycle after five conditioning trips (Mullins softening removed)", source: EX },
  dwell: { value: 30, source: EX }, temperature: { band: [4, 50], source: EX }, fluids: { value: ["water"], source: EX },
  interpolation: MONO, domain: { band: [0, 8], source: EX }, pressure: { band: [0, 1.4], source: EX },
  curves: [
    { quantity: "force", direction: "loading", monotone: "nondecreasing", source: EX, points: pts([0, 2, 4, 6, 8], [0, 4, 9, 15, 22], [3, 8, 14, 21, 30]) },
    { quantity: "force", direction: "unloading", monotone: "nondecreasing", source: EX, points: pts([0, 2, 4, 6, 8], [-2, 1, 5, 10, 16], [1, 4, 9, 15, 22]) },
    { quantity: "effective-area", direction: "loading", monotone: "nonincreasing", source: EX, points: pts([0, 2, 4, 6, 8], [1350, 1300, 1240, 1170, 1090], [1450, 1400, 1340, 1270, 1190]) },
  ],
};
export function delugeFixture(over: Partial<DelugeFixture> = {}): DelugeFixture {
  return {
    kind: "deluge", name: "M231 deluge diaphragm-latched open-head fire valve (example)",
    diaphragm: { record: DELUGE_RECORD, temperature: [4, 40], fluid: "water" },
    seatDiameter: 100, clapper: [20, 40], lever: [0.095, 0.105], priming: [0.97, 1.0],
    spring: { preload: [8, 10], rate: [1.0, 1.2], source: EX }, friction: [2, 5], release: 6, vent: [0, 0.01],
    supply: [0.14, 1.2], pieces: 4, cells: 12,
    ...over,
  };
}
