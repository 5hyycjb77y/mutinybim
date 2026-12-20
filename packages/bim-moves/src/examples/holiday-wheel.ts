// SPDX-License-Identifier: Apache-2.0
// Synthetic scene in metres. East, north, up in Moves. RoW displays east, up, -north.
import { paveTier, tierPoseAt } from "../geometry/tier-pave";
import { checkTierWitness, type TierFixture, type TierJoint } from "../geometry/tier-pave-witness";

export const count = 12, radius = 10, height = 13, drop = 1.25;
export const step = 360 / count;
export const cabinHalf = [0.9, 0.82, 0.88] as const;
export const toScene = ([x, y, z]: readonly number[]): [number, number, number] => [x!, z!, -y!];

// A single obstacle at the midpoint of the boarding step. Both parked poses miss it.
export function wheel(northM: number, range: readonly [number, number] = [0, 360]): TierFixture {
  if (!Number.isFinite(northM)) throw Error("Expected a finite northing");
  const joints: TierJoint[] = [
    { id: "Axle", parent: -1, kind: "R", axis: 1, at: [0, 0, height], offset: 0,
      terms: [{ kind: "direct", driver: 0, factor: -1 }] },
  ];
  const bodies = Array.from({ length: count }, (_, i) => {
    const a = 2 * Math.PI * i / count;
    const id = "Cabin " + String(i + 1).padStart(2, "0");
    joints.push({ id, parent: 0, kind: "plumb", axis: 2, offset: drop, terms: [],
      at: [radius * Math.sin(a), 0, -radius * Math.cos(a)] });
    return { id, frame: i + 1, center: [0, 0, 0] as const, half: cabinHalf };
  });
  const x = radius * Math.sin(Math.PI / count);
  return { drivers: [{ id: "Wheel", unit: "deg", range }], joints, bodies,
    obstacles: [{ id: "Market crate", min: [x - 0.6, northM - 0.65, 0], max: [x + 0.6, northM + 0.65, 2.5] }],
    requirements: [], maxDepth: 11, maxLeaves: 2048 };
}

// Local to the stage, with the same east/north/up convention as the wheel.
// These boxes are puzzle pieces, not a model of lifting hardware.
export const barLow = 1.32, barHigh = 5.34;
export function stageLift(parked: boolean, range: readonly [number, number] = [barLow, barHigh]): TierFixture {
  const north = parked ? 0.6 : -0.95;
  return {
    drivers: [{ id: "Lift", unit: "m", range }],
    joints: [{ id: "Batten", kind: "P", axis: 2, parent: -1, at: [0, -0.95, 0],
      offset: 0, terms: [{ kind: "direct", driver: 0, factor: 1 }] }],
    bodies: [{ id: "Lighting bar", frame: 0, center: [0, 0, 0], half: [2.94, 0.12, 0.1] }],
    obstacles: [{ id: "Transport brace", min: [-3.45, north - 0.14, 3.05], max: [3.45, north + 0.14, 3.45] }],
    requirements: [], maxDepth: 9, maxLeaves: 512,
  };
}

// Static geometry only. The site anchor, heading, obstacle placement and clock live in the host.
const assembly = wheel(4);
export function cabinPoses(degrees: number) {
  const result = tierPoseAt(assembly, [degrees]);
  if (!result) throw Error("Angle outside the declared turn");
  return result.centres.map((center, i) => ({ id: assembly.bodies[i]!.id, centerM: toScene(center) }));
}

// Evidence is bound to both the moving assembly and the receiving obstacle.
export function check(f: TierFixture) {
  const answer = paveTier(f);
  const verified = checkTierWitness(answer.witness, f);
  if (verified.status !== "ok") throw Error("Could not verify travel: " + verified.reason);
  return { ...verified.summary, witness: answer.witness };
}
