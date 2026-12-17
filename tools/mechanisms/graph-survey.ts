// SPDX-License-Identifier: Apache-2.0
/** Regression declarations only. The inventory never selects a solver branch.
 * Dimensions of synthetic examples are metres and degrees. */
import { gantryFixture, wallJibFixture } from "../../packages/bim-moves/src/geometry/pave-chain-templates";
import type { PaveChainFixture, PcJoint } from "../../packages/bim-moves/src/geometry/pave-chain";
import type { Axis3, Band, GraphRequest, Joint3, JointGraph, Reading3, Scalar, Triple } from "../../packages/bim-moves/src/geometry/joint-graph-witness";

const o: Triple = [0, 0, 0];
const linear = (id: string, parent: number, range: Band, axis = 0): PcJoint =>
  ({ id, kind: "P", parent, range, at: [0, 0], dir: axis ? [0, 1] : [1, 0] });
const lift = (id: string, parent: number, z: number, x = 0): PcJoint =>
  ({ id, kind: "L", parent, range: [0, z], at: [x, 0] });
const turn = (id: string, parent: number, range: Band): PcJoint =>
  ({ id, kind: "R", parent, range, at: [0, 0] });
function carriage(joints: PcJoint[], id: string, width: number, depth: number, roof: number): PaveChainFixture {
  return { joints, grid: joints.map(() => 2), maxLevel: 3,
    pieces: [{ joint: joints.length - 1, id, points: [[-width, -depth], [width, -depth], [width, depth], [-width, depth]], w: [0, 0.1] }],
    obstacles: [{ kind: "polygon", id: "overhead", points: [[-10, -10], [10, -10], [10, 10], [-10, 10]], w: [roof, roof + 0.1] }] };
}
export const pavedExamples: Record<string, PaveChainFixture> = {
  M096: gantryFixture(),
  M099: wallJibFixture(),
  M103: carriage([linear("portal", -1, [0, 8]), linear("trolley", 0, [0, 3], 1), lift("hook", 1, 4)], "block", 0.2, 0.2, 4.5),
  M105: carriage([turn("davit pair", -1, [0, 95]), lift("fall", 0, 2, 1.2)], "cradle", 0.35, 1, 2.3),
  M166: carriage([turn("outer", -1, [-90, 90]), turn("inner", -1, [-180, 180]), lift("stage rise", 1, 0.8)], "centre", 1, 1, 1.2),
  M248: carriage([linear("X", -1, [-1, 1]), linear("Y", 0, [-0.6, 0.6], 1), lift("quill", 1, 0.4)], "tool", 0.04, 0.04, 0.6),
  M254: carriage([linear("table X", -1, [0, 0.8]), linear("table Y", 0, [0, 0.5], 1), lift("spindle", 1, 0.45)], "head", 0.1, 0.1, 0.7),
  M275: carriage([linear("transfer", -1, [0, 1.2]), lift("pop up", 0, 0.06)], "carrier", 0.45, 0.25, 0.2),
  M287: { ...carriage([linear("extension", -1, [0, 0.35]), linear("drop", 0, [-0.1, 0], 1), turn("tilt", 1, [-12, 8])], "tray", 0.15, 0.02, 0.2),
    obstacles: [{ kind: "polygon", id: "desktop", points: [[-1, 0.09], [1, 0.09], [1, 0.12], [-1, 0.12]] }] },
  M298: carriage([turn("swivel", -1, [0, 360]), lift("gas spring", 0, 0.18)], "seat", 0.25, 0.22, 0.4),
};

const driver: Scalar = { d: 0 };
const x = (x: number): Scalar => ({ x });
const mul = (a: Scalar, b: Scalar): Scalar => ({ op: "*", a, b });
const sub = (a: Scalar, b: Scalar): Scalar => ({ op: "-", a, b });
const sin = (a: Scalar): Scalar => ({ op: "sin", a });
const cos = (a: Scalar): Scalar => ({ op: "cos", a });
const cam = (knots: readonly (readonly [number, number])[]): Scalar => ({ op: "cam", driver: 0, knots: knots.map(([a, b]) => [a, b, 0]) });
const joint = (id: string, kind: Joint3["kind"], axis: Axis3, q: Scalar[], parent = -1, at = o): Joint3 => ({ id, kind, axis, q, parent, at });
const shaft = joint("shaft", "R", 0, [driver]);
function reading(id: string, frame: number, axis: Axis3, point: Triple, limit: number): Reading3 {
  return { id, value: { op: "point", frame, point, axis }, relation: "<=", limit };
}
function study(joints: Joint3[], rows: Reading3[], range: Band = [0, 360], extra: Partial<JointGraph> = {}): GraphRequest {
  return { graph: { drivers: [{ id: "input", range }], seed: [], constraints: [], joints, rows,
    bodies: [], pairs: [], excludeAdjacent: false, maxDepth: 12, maxLeaves: 512, ...extra }, motion: { kind: "box" } };
}
const swing = study([joint("clamp", "C", 2, [driver, { d: 1 }], -1, [0, 0, 0.046])], [], [0, 90], {
  drivers: [{ id: "swing", range: [0, 90] }, { id: "stroke", range: [-0.035, 0] }],
  bodies: [
    { id: "arm", frame: 0, shape: { kind: "box", center: [0.025, 0, 0], half: [0.035, 0.008, 0.006] } },
    { id: "post", frame: -1, shape: { kind: "box", center: [0.032, 0.032, 0.0125], half: [0.005, 0.005, 0.0125] } },
    { id: "part", frame: -1, shape: { kind: "box", center: [0, 0.0525, 0.00225], half: [0.015, 0.0225, 0.00225] } },
  ], pairs: [[1, 0], [2, 0]],
});
swing.motion = { kind: "path", segments: [[[0, 0], [90, -0.02]], [[90, -0.02], [90, -0.035]]], tube: [0, 0] };

function cardan(double: boolean) {
  const hooke = (a: Scalar, b: Scalar): Scalar => sub(mul(cos(a), sin(b)), mul(cos(20), mul(sin(a), cos(b))));
  const axes = [shaft, joint("mount", "R", 2, [20], -1, [0.02, 0, 0]), joint("yoke", "R", 0, [x(0)], 1)];
  if (double) axes.push(joint("parallel", "R", 2, [-20], 1, [0.26, 0, 0]), joint("output", "R", 0, [x(1)], 3));
  const phase = double ? x(1) : x(0);
  const ratio = (angle: Scalar): Scalar => ({ op: "/", a: cos(20), b: sub(1, { op: "square", a: mul(sin(20), sin(angle)) }) });
  const speed: Scalar = double ? { op: "/", a: ratio(driver), b: ratio(phase) } : ratio(driver);
  // A cylinder is convex. Keeping every corner inside the full infinite
  // bore also proves clearance through the finite wall.
  const clearance: Reading3[] = [];
  for (const u of [-0.066, -0.054]) for (const v of [-0.006, 0.006]) for (const w of [-0.027, -0.023, 0.023, 0.027]) {
    const component = (axis: Axis3): Scalar => ({ op: "square", a: { op: "point", frame: 2, point: [u, v, w], axis } });
    clearance.push({ id: "ear " + clearance.length, value: { op: "+", a: component(1), b: component(2) }, relation: "<=", limit: 0.0035999 });
  }
  return study(axes, [
    { id: "phase lag", value: sub(driver, phase), relation: "<=", limit: 1 },
    { id: "phase lead", value: sub(phase, driver), relation: "<=", limit: 1 },
    { id: "speed minimum", value: speed, relation: ">=", limit: 0.95 },
    { id: "speed maximum", value: speed, relation: "<=", limit: 1.05 },
    ...clearance,
  ], [0, 360], {
    seed: double ? [[-1, 1], [-1, 1]] : [[-1, 1]],
    constraints: (double ? [hooke(driver, x(0)), hooke(x(1), x(0))] : [hooke(driver, x(0))]).map(value => ({ kind: "zero", value })),
    guards: [{ id: "yoke branch", value: cos(sub(x(0), driver)), relation: ">", limit: 0 }],
    maxLeaves: 1024, maxDepth: 14,
  });
}

// The two dwell readings establish the requested excursion. Every point
// of the translating carriage is at or behind the +4 mm support vertex.
const groove = { op: "cam", driver: 0, law: "cycloidal", knots: [
  [0, 0, 0], [60, 0, 0], [150, 0.03, 0], [210, 0.03, 0], [300, 0, 0], [360, 0, 0],
] } as const;
const barrel = study([shaft, joint("barrel", "P", 0, [groove], -1, [0, 0.04, 0])], [
  { id: "end stop gap", value: sub(0.036, { op: "point", frame: 1, point: [0.004, 0.012, 0], axis: 0 }), relation: ">", limit: 0 },
  { id: "stroke", value: sub({ ...groove, at: 180 }, { ...groove, at: 0 }), relation: ">=", limit: 0.0295 },
]);

/** These questions cover individual kinematic readings. Their narrower
 * scope must stay visible beside any existing, broader census basis. */
export const survey: Record<string, [GraphRequest, string]> = {
  M084: [study([{ ...joint("rail", "H", 2, [driver]), lead: 4.8 }], [reading("rise", 0, 2, [1.2, 0, 0], 1.25)], [0, 90]),
    "Curved rail with constant pitch. No roller contact or drive forces."],
  M204: [study([joint("bore", "P", 2, [driver]), joint("ball", "S", 0, [0, 0, 0], 0)],
    [reading("ball crown", 1, 2, [0, 0, 0.006], 0.0091)], [0, 0.003]), "Ball centre lift only. No pressure, seal or seat-load proof."],
  M222: [study([shaft, joint("rotor", "R", 0, [mul(-2, driver)], 0, [0, 0.004, 0])],
    [reading("orbit", 1, 1, o, 0.0041)]), "Rotor orbit only. Stator strain, seal and service life stay with the pump solver."],
  M258: [study([joint("platform", "C", 2, [cam([[0, 0], [60, 0], [300, 180], [360, 180]]), cam([[0, 0], [60, 0.1], [300, 0.1], [360, 0]])])],
    [reading("pallet lift", 0, 2, [1, 0, 0], 0.11)]), "Declared lift and half-turn. No clamp handoff."],
  M260: [study([{ ...joint("lead screw", "H", 0, [driver]), lead: 0.005 }, joint("jaw", "S", 0, [mul(-1, driver), { d: 1 }, 0], 0)],
    [reading("jaw tip", 1, 0, [0.01, 0, 0], 0.031)], [0, 1440],
    { drivers: [{ id: "screw", range: [0, 1440] }, { id: "swivel", range: [-6, 6] }] }), "Screw advance and jaw swivel. No grip or friction."],
  M269: [swing, "Two-stage clamp against locating post and workpiece."],
  M271: [study([shaft, joint("turret", "R", 2, [cam(Array.from({ length: 8 }, (_, i) =>
    [[360 * i, i * 45], [360 * i + 120, (i + 1) * 45]] as [number, number][]).flat().concat([[2880, 360]]))], -1, [0, 0.09, 0])],
    [reading("turret reach", 1, 0, [0.06, 0, 0], 0.061)], [0, 2880], { maxDepth: 20 }), "Eight spline indexes. No rib handover or dwell-lock proof."],
  M272: [study([shaft, joint("transfer", "P", 0, [{ op: "cam", driver: 0, law: "cycloidal",
    knots: [[0, 0, 0], [60, 0, 0], [150, 0.06, 0], [240, 0.06, 0], [330, 0, 0], [360, 0, 0]] }], -1, [0, 0.05, 0]),
    joint("pick", "R", 1, [x(0)], -1, [0, 0, 0.09])],
    [reading("slide", 1, 0, o, 0.061), reading("pick depth", 2, 0, [0.05, 0, 0], 0.0061)], [0, 360],
    { seed: [[-91, -89]], constraints: [{ kind: "zero", value: sub(mul(0.05, cos(x(0))),
      { op: "cam", driver: 0, law: "cycloidal", knots: [[0, 0, 0], [90, 0, 0], [120, 0.006, 0], [150, 0, 0],
        [240, 0, 0], [270, 0.006, 0], [300, 0, 0], [360, 0, 0]] }) }] }), "Two cycloidal tracks, 90° azimuth and implicit rocker. No seated-follower force proof."],
  M345: [cardan(false), "Single Hooke phase, speed and ear clearance. Speed row fails."],
  M346: [cardan(true), "In-phase double Hooke coupling, speed, phase and ear clearance."],
  M352: [barrel, "Cycloidal groove, 29.5 mm minimum excursion and strict end-stop clearance."],
  M354: [study([shaft, joint("wheel", "R", 2, [x(0)], -1, [0, 0.04, 0])],
    [reading("rim", 1, 0, [0.025, 0, 0], 0.026)], [0, 720],
    { constraints: [{ kind: "gear", input: driver, output: x(0), factor: -0.025 }], seed: [[-1, 1]] }), "Crossed axes and gear ratio. No self-locking claim."],
};
