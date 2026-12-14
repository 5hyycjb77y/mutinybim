// SPDX-License-Identifier: Apache-2.0
/**
 * "The Last Suitcase" (toy № 59, for Tideglass): toy № 48's baggage train pulls in, and its second cart's end band
 * hands one suitcase to a roller bed running north off the cart's right side (M238); a pivot arm (M274) sweeps it
 * west into a chute. Synthetic tug, carts, bed, arm and chute; the train is № 48's (2.6 m tug, two 3.6 m carts on
 * drawbar pins 0.7 m and 1.0 m back), in along y = −R, half way round a pillar to the left, and out west.
 */
import type { PathObstacle, PathSegment, Vehicle, VehiclePath } from "./swept-path";
import type { HandoffFixture } from "./conveyor";

export interface SuitcaseSetup {
  /** The train's run out after the turn (its stop point), mm. */
  readonly stop: number;
  /** The vehicle band's resolution: the follower integrator's step, mm (5 is the vehicle proof's own). */
  readonly resolution: number;
  readonly bagLength: number;
  readonly bagWidth: number;
  readonly guideGap: number;
  readonly armLength: number;
  readonly armSweepDeg: number;
  /** The chute's width along the bed, from its near edge chuteFrom. */
  readonly chuteWidth: number;
  readonly chuteFrom: number;
}
export const SUITCASE_BASE: SuitcaseSetup = { stop: 15000, resolution: 5, bagLength: 700, bagWidth: 450, guideGap: 700, armLength: 2400, armSweepDeg: 60, chuteWidth: 1000, chuteFrom: 1100 };
export const SUITCASE_R = 6000, SUITCASE_IN = 12000;

export function suitcaseVehicle(): Vehicle {
  const cart = (id: string) => ({ id, x: [-900, 2700] as const, y: [-800, 800] as const, z: [300, 1900] as const });
  return { wheelbase: 2600, track: 1300, maxSteerDeg: 50, layers: [{ id: "tug", x: [-900, 3300], y: [-800, 800], z: [200, 1800] }],
    trailer: { hitch: 700, wheelbase: 3600, maxHitchDeg: 75, layers: [cart("cart 1")],
      trailer: { hitch: 1000, wheelbase: 3600, maxHitchDeg: 75, againstTrailer: true, layers: [cart("cart 2")] } } };
}
export function suitcaseScene(s: SuitcaseSetup): { path: VehiclePath; fixture: HandoffFixture } {
  const R = SUITCASE_R;
  const segments: PathSegment[] = [{ kind: "straight", length: SUITCASE_IN }, { kind: "arc", radius: R, side: "left", deg: 180 }, { kind: "straight", length: s.stop }];
  const obstacles: PathObstacle[] = [{ id: "pillar", kind: "post", at: [0, 0], radius: 1200, z: [0, 9000] },
    { id: "jet bridge", kind: "box", x: [-11000, -8000], y: [R - 5000, R + 9000], z: [2500, 5200] }];
  const fixture: HandoffFixture = {
    bag: { length: s.bagLength, width: s.bagWidth }, onDeck: { x: 900, y: -400, turnDeg: -90 },
    bed: { at: [-6974, 6600], headingDeg: 90, guideGap: s.guideGap, travel: 2900 },
    arm: { pivot: [1000, s.guideGap / 2 + 60], length: s.armLength, sweepDeg: s.armSweepDeg },
    chute: { u: [s.chuteFrom, s.chuteFrom + s.chuteWidth], v: [-s.guideGap / 2 - 40 - 1200, -s.guideGap / 2 - 40] },
    resolutionMm: s.resolution,
  };
  return { path: { vehicle: suitcaseVehicle(), start: { x: -SUITCASE_IN, y: -R, headingDeg: 0 }, segments, obstacles }, fixture };
}
