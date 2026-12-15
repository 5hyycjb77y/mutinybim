// SPDX-License-Identifier: Apache-2.0
/** Synthetic clearance fixtures. Coordinates and heights in metres. Joint
 * settings, including the heading at a station, are independent. No steering
 * path, actuator sizing, drive law or safety margin is inferred. */
import type { P2, PcJoint, PcObstacle, Range } from "./pave-chain";
import type { PaveNdFixture } from "./pave-nd";

export type PaveNdExample = "M087" | "M128" | "M147" | "M186" | "M247" | "M280" | "M281" | "M360";
const rect = (left: number, right: number, half: number): P2[] =>
  [[left, -half], [right, -half], [right, half], [left, half]];
const slide = (id: string, parent: number, dir: P2, range: Range): PcJoint =>
  ({ id, kind: "P", parent, at: [0, 0], dir, range });
const turn = (id: string, parent: number, range: Range, x = 0): PcJoint =>
  ({ id, kind: "R", parent, at: [x, 0], range });
const lift = (id: string, parent: number, range: Range, x = 0): PcJoint =>
  ({ id, kind: "L", parent, at: [x, 0], range });
const beam = (z: number): PcObstacle =>
  ({ id: "beam", kind: "polygon", points: rect(0, 2, 3), w: [z, z + 0.2] });

export function paveNdFixture(id: PaveNdExample): PaveNdFixture {
  const limits = { maxLevel: 3, maxLeaves: 128 };
  switch (id) {
    case "M087":
    case "M281": {
      const transfer = id === "M281";
      const stages = transfer ? 1 : 3, armLength = transfer ? 0.9 : 1.4;
      const joints = [slide("travel", -1, [1, 0], [0, 2]), turn("heading", 0, [-15, 15]), lift("opening-t", 1, [0.25, 0.5])];
      if (transfer) joints.push(slide("roller-transfer", 2, [1, 0], [0, 0.45]));
      return {
        ...limits, joints, grid: joints.map(() => 1),
        scissors: [{ joint: 2, stages, armLength }],
        pieces: [
          { id: "chassis", joint: 1, points: rect(-1, 1, 0.5), w: [0, 0.4] },
          // Pins start at x = -0.7 and z = 0.4. The full-height box
          // encloses both packs with 0.05 m allowance for the arm section.
          { id: "arm-envelope", joint: 1, points: rect(-0.75, 0.75, 0.46), w: [0.35, transfer ? 1.36 : 4.66], envelopeOnly: true },
          { id: "deck", joint: 2, points: rect(-1, 1, 0.5), w: [0.4, 0.55] },
          transfer
            ? { id: "crate", joint: 3, points: rect(-0.42, 0.42, 0.3), w: [0.55, 1.1] }
            : { id: "end-rail", joint: 2, points: rect(0.92, 1, 0.5), w: [0.55, 1.45] },
        ],
        obstacles: [beam(transfer ? 1.9 : 4.9), { kind: "circle", id: "post", center: [1, 1], radius: 0.15 }],
      };
    }
    case "M128":
      return {
        ...limits, grid: [2, 2, 1, 1],
        joints: [
          slide("aisle", -1, [1, 0], [0, 4]), lift("elevator", 0, [0, 6]),
          turn("turntable", 1, [-20, 20]), slide("rack-shuttle", 2, [0, 1], [0, 1.5]),
        ],
        pieces: [
          { id: "carriage", joint: 1, points: rect(-2.4, 2.4, 1.1), w: [0, 0.15] },
          { id: "platen", joint: 2, points: rect(-2.3, 2.3, 1), w: [0.15, 0.25] },
          { id: "tray-and-load", joint: 3, points: rect(-2.3, 2.3, 0.9), w: [0.25, 1.8] },
        ],
        obstacles: [beam(7.9), { id: "rack-back", kind: "polygon", points: [[-4, 3.3], [8, 3.3], [8, 3.4], [-4, 3.4]] }],
      };
    case "M280":
      return {
        ...limits, grid: [1, 1, 1, 2],
        joints: [
          slide("aisle", -1, [1, 0], [0, 3]), slide("offset", 0, [0, 1], [-0.15, 0.15]),
          turn("heading", 1, [-10, 10]), lift("fork-carriage", 2, [0.1, 2.1], 0.7),
        ],
        pieces: [
          { id: "truck", joint: 2, points: rect(-1, 0.6, 0.45), w: [0, 1.2] },
          { id: "mast", joint: 2, points: rect(0.6, 0.7, 0.4), w: [0.1, 2.3] },
          { id: "forks-and-pallet", joint: 3, points: rect(0, 1, 0.45), w: [0, 0.95] },
        ],
        obstacles: [beam(3.1), { id: "bollard", kind: "circle", center: [2, 1.1], radius: 0.15, w: [0, 0.8] }],
      };
    case "M247":
      return {
        ...limits, grid: [2, 2, 1, 2],
        joints: [
          turn("shoulder", -1, [-30, 45]), turn("elbow", 0, [-55, 55], 0.45),
          lift("quill", 1, [0.12, 0.46], 0.4), turn("wrist", 2, [-90, 90]),
        ],
        pieces: [
          { id: "upper", joint: 0, points: rect(0, 0.45, 0.05), w: [0.68, 0.76] },
          { id: "lower", joint: 1, points: rect(0, 0.4, 0.04), w: [0.57, 0.67] },
          { id: "shaft", joint: 2, points: rect(-0.02, 0.02, 0.02), w: [0, 0.55] },
          { id: "tool", joint: 3, points: rect(-0.03, 0.105, 0.045), w: [-0.08, 0] },
        ],
        obstacles: [
          { id: "screen", kind: "polygon", points: rect(1.02, 1.04, 1.2) },
          { id: "bench", kind: "polygon", points: rect(-1, 1, 1), w: [-0.1, 0.03] },
        ],
      };
    case "M147": // Rigid plate only. The air cushion still needs FLEX-PAVE.
    case "M186":
    case "M360": {
      const heading = id === "M186" ? 3 : 12;
      const label = id === "M186" ? "bearing-plate" : id === "M360" ? "stage" : "skid";
      return {
        ...limits, grid: [2, 2, 1],
        joints: [
          slide("x", -1, [1, 0], [-0.1, 0.1]), slide("y", 0, [0, 1], [-0.1, 0.1]),
          turn("yaw", 1, [-heading, heading]),
        ],
        pieces: [{ id: label, joint: 2, points: rect(-0.45, 0.45, 0.25), w: [0, 0.08] }],
        obstacles: [{ id: "stop", kind: "circle", center: [0.65, 0.5], radius: 0.06, w: [0, 0.1] }],
      };
    }
  }
}
