// SPDX-License-Identifier: Apache-2.0
/**
 * Fixtures for pave-chain.ts: a tracked excavator beside a shored trench under a power line (boom, stick and bucket
 * as three hinges), an articulating wall jib (two arms and a hoist: R, R, L) and a Cartesian gantry (P, P, L).
 * Synthetic machines and sites; metres and degrees.
 */
import type { PaveChainFixture, PcObstacle } from "./pave-chain";

export interface ExcavatorSite {
  /** The shoring wall's face x (the trench's far side) and its top above ground. */
  readonly wallX: number;
  readonly wallTop: number;
  /** The power line's keep-out: centre (x, height) and radius. */
  readonly lineX: number;
  readonly lineY: number;
  readonly lineR: number;
  /** Finest level of the paving. */
  readonly maxLevel: number;
}
export const EXCAVATOR_SITE: ExcavatorSite = { wallX: 8.4, wallTop: 0.8, lineX: 5.5, lineY: 9.6, lineR: 1.5, maxLevel: 3 };
/** Boom (from horizontal), stick and bucket (each from the link before), degrees. */
export const EXCAVATOR_RANGES = { boom: [-20, 60], stick: [-160, -35], bucket: [-100, 70] } as const;

/** The excavator: x forward, y up, ground at y = 0; the house does not slew; the tracks and cab are obstacles to the arm. */
export function excavatorFixture(site: Partial<ExcavatorSite> = {}): PaveChainFixture {
  const s = { ...EXCAVATOR_SITE, ...site };
  const obstacles: PcObstacle[] = [
    { id: "tracks", kind: "polygon", points: [[-2.4, 0], [2.2, 0], [2.2, 0.95], [-2.4, 0.95]] },
    { id: "cab", kind: "polygon", points: [[-2.2, 0.95], [0.2, 0.95], [0.2, 3.1], [-2.2, 3.1]] },
    { id: "shoring-wall", kind: "polygon", points: [[s.wallX, -3.2], [s.wallX + 0.25, -3.2], [s.wallX + 0.25, s.wallTop], [s.wallX, s.wallTop]] },
    { id: "power-line-keep-out", kind: "circle", center: [s.lineX, s.lineY], radius: s.lineR },
  ];
  return {
    joints: [
      { id: "boom", kind: "R", parent: -1, at: [0.6, 1.9], range: EXCAVATOR_RANGES.boom },
      { id: "stick", kind: "R", parent: 0, at: [5.6, 0], range: EXCAVATOR_RANGES.stick },
      { id: "bucket", kind: "R", parent: 1, at: [2.9, 0], range: EXCAVATOR_RANGES.bucket },
    ],
    grid: [4, 6, 8],
    maxLevel: s.maxLevel,
    pieces: [
      { id: "boom", joint: 0, points: [[0.5, -0.3], [5.8, -0.22], [5.8, 0.22], [0.5, 0.35]] },
      { id: "stick", joint: 1, points: [[-0.4, -0.18], [3.0, -0.14], [3.0, 0.14], [-0.4, 0.2]] },
      { id: "bucket", joint: 2, points: [[-0.1, -0.2], [0.9, -0.55], [1.25, -0.1], [0.9, 0.35], [0.1, 0.25]] },
    ],
    obstacles,
  };
}

/** An articulating wall jib: two arms hinged in plan (R, R) and a hoist lifting the hook (L), past a column and under a beam. */
export function wallJibFixture(maxLevel = 3): PaveChainFixture {
  return {
    joints: [
      { id: "inner-arm", kind: "R", parent: -1, at: [0, 0], range: [-80, 80] },
      { id: "outer-arm", kind: "R", parent: 0, at: [3, 0], range: [-150, 150] },
      { id: "hoist", kind: "L", parent: 1, at: [2.5, 0], range: [0, 3] },
    ],
    grid: [4, 6, 3],
    maxLevel,
    pieces: [
      { id: "inner-arm", joint: 0, points: [[0.2, -0.12], [3.1, -0.12], [3.1, 0.12], [0.2, 0.12]], w: [3.6, 3.9] },
      { id: "outer-arm", joint: 1, points: [[-0.1, -0.1], [2.6, -0.1], [2.6, 0.1], [-0.1, 0.1]], w: [3.3, 3.55] },
      { id: "hook", joint: 2, points: [[-0.2, -0.2], [0.2, -0.2], [0.2, 0.2], [-0.2, 0.2]], w: [0, 0.5] },
    ],
    obstacles: [
      { id: "column", kind: "circle", center: [3.5, 2.5], radius: 0.25, w: [0, 6] },
      { id: "bench", kind: "polygon", points: [[2, -3], [4.5, -3], [4.5, -2], [2, -2]], w: [0, 0.9] },
    ],
  };
}

/** A Cartesian gantry: bridge x (P), trolley y (P), hoist (L); the hook block against a mezzanine (as pave3's workshop). */
export function gantryFixture(maxLevel = 3, obstacles?: PcObstacle[]): PaveChainFixture {
  return {
    joints: [
      { id: "bridge", kind: "P", parent: -1, at: [0, 0], dir: [1, 0], range: [0, 24] },
      { id: "trolley", kind: "P", parent: 0, at: [0, 0], dir: [0, 1], range: [0, 12] },
      { id: "hoist", kind: "L", parent: 1, at: [0, 0], range: [0, 6] },
    ],
    grid: [24, 12, 6],
    maxLevel,
    pieces: [{ id: "hook", joint: 2, points: [[-0.3, -0.2], [0.3, -0.2], [0.3, 0.2], [-0.3, 0.2]], w: [0, 0.8] }],
    obstacles: obstacles ?? [{ id: "mezzanine", kind: "polygon", points: [[14, 0], [22, 0], [22, 5], [14, 5]], w: [0, 3.2] }],
  };
}
