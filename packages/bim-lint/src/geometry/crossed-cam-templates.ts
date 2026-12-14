// SPDX-License-Identifier: Apache-2.0
/**
 * Declared templates for cam couplings on crossed axes (crossed-cam.ts), one per corpus row they cover, and the
 * crossed-rocker valve of toy № 66. Lengths mm, angles degrees, forces N, mass kg (inertia kg·mm²).
 *
 *   barrelCam        M352: a barrel (drum) cam's groove drives a roller slide along the cam's axis (form-closed),
 *                    dwell / cycloidal rise / dwell / cycloidal return; an end stop as the housing.
 *   pickAndPlace     M272: one barrel cam, two tracks: a groove drives the transfer slide along the axis, an end face
 *                    lifts a spring-held pick lever on a pivot square to the cam's axis (crossed, skew), down at both
 *                    ends of the transfer.
 *   globoidalIndexer M271 on one roller: a globoidal (roller-gear) cam's rib swings the turret, its axis square to the
 *                    cam's and `centre` from it, through one index of 360/rollers degrees; the next roller's hand-over
 *                    is not modelled.
 *   crossedValve     toy № 66: an end cam on the camshaft lifts a rocker on a crossed pivot whose far arm opens a valve,
 *                    the valve spring holding the roller on the cam; the cam cover's boss over the valve end as housing.
 * Closed forms the tests compare against: a slide's q = c(θ − α); a rocker's cos φ = (c − px)/L; the valve's lift
 * Lv·c/L; an indexer's turret turns from −(90° + half) to −(90° − half), one pitch 2·half = 360/rollers, when
 * a = L·sin(half).
 */
import type { CamFollower, CamHousing, CamPiece, CamRequirement, CamSpec, CamTrack } from "./crossed-cam";
import { portableSinDeg } from "./spatial-schema";

type V3 = readonly [number, number, number];
const box = (c: V3, h: V3): V3[] => {
  const out: V3[] = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const d of [-1, 1]) out.push([c[0] + a * h[0], c[1] + b * h[1], c[2] + d * h[2]]);
  return out;
};
/** A rise-dwell-return track: dwell to `at`, rise `lift` over `rise`°, dwell `top`°, return over `fall`°, dwell to 360. */
export function riseReturn(id: string, base: number, lift: number, at: number, rise: number, top: number, fall: number, law: "cycloidal" | "harmonic" = "cycloidal"): CamTrack {
  const a = at, b = a + rise, c = b + top, d = c + fall;
  const pieces = [
    ...(a > 0 ? [{ from: 0, to: a, rise: 0, law: "dwell" as const }] : []),
    { from: a, to: b, rise: lift, law },
    ...(top > 0 ? [{ from: b, to: c, rise: 0, law: "dwell" as const }] : []),
    { from: c, to: d, rise: -lift, law },
    ...(d < 360 ? [{ from: d, to: 360, rise: 0, law: "dwell" as const }] : []),
  ];
  return { id, base, pieces };
}

// ---------------------------------------------------------------- M352: barrel cam, slide along the axis
export interface BarrelCam { readonly radius: number; readonly stroke: number; readonly endStop: number; readonly atLeast: number; readonly from: number; readonly to: number }
export const BARREL_DEFAULTS: BarrelCam = { radius: 40, stroke: 30, endStop: 36, atLeast: 29.5, from: 0, to: 360 };
export function barrelCam(d: BarrelCam): CamSpec {
  const follower: CamFollower = { id: "slide", kind: "slide", track: "groove", azimuth: 0, radius: d.radius, closure: "groove", zero: 0 };
  const requirements: CamRequirement[] = [{ id: "stroke", kind: "lift", follower: "slide", atLeast: d.atLeast, stroke: { from: d.from, to: d.to } }];
  // The slide's carriage: a block riding outside the drum. The end stop: the frame's material past x = endStop.
  const pieces: CamPiece[] = [{ id: "carriage", follower: "slide", vertices: box([0, 12, 0], [4, 4, 6]) }];
  const housings: CamHousing[] = [{ id: "end-stop", follower: "slide", faces: [{ n: [-1, 0, 0], o: -d.endStop }] }];
  return { tracks: [riseReturn("groove", 0, d.stroke, 60, 90, 60, 90)], followers: [follower], from: d.from, to: d.to, requirements, pieces, housings };
}

// ---------------------------------------------------------------- M272: pick-and-place, transfer slide + pick lever
export interface PickAndPlace { readonly transfer: number; readonly pick: number; readonly lever: number; readonly preload: number; readonly rate: number; readonly inertia: number; readonly rpm: number }
export const PICK_DEFAULTS: PickAndPlace = { transfer: 60, pick: 6, lever: 50, preload: 40, rate: 4, inertia: 400, rpm: 60 };
export function pickAndPlace(d: PickAndPlace): CamSpec {
  // Transfer: across at 60°–150°, back at 240°–330°. Pick: down and up at each end (0°–60° and 150°–240°).
  const transfer: CamTrack = { id: "transfer", base: 0, pieces: [
    { from: 0, to: 60, rise: 0, law: "dwell" }, { from: 60, to: 150, rise: d.transfer, law: "cycloidal" },
    { from: 150, to: 240, rise: 0, law: "dwell" }, { from: 240, to: 330, rise: -d.transfer, law: "cycloidal" }, { from: 330, to: 360, rise: 0, law: "dwell" }] };
  const pick: CamTrack = { id: "pick", base: 0, pieces: [
    { from: 0, to: 30, rise: d.pick, law: "cycloidal" }, { from: 30, to: 60, rise: -d.pick, law: "cycloidal" }, { from: 60, to: 150, rise: 0, law: "dwell" },
    { from: 150, to: 180, rise: d.pick, law: "cycloidal" }, { from: 180, to: 210, rise: -d.pick, law: "cycloidal" }, { from: 210, to: 360, rise: 0, law: "dwell" }] };
  const followers: CamFollower[] = [
    { id: "transfer", kind: "slide", track: "transfer", azimuth: 0, radius: 50, closure: "groove", zero: 0 },
    // The pick lever: pivot axis tangential at the cam's 90° azimuth, 90 mm out (crossed and skew to the camshaft).
    { id: "pick", kind: "rocker", track: "pick", azimuth: 90, pivot: [0, 90], arm: d.lever, reference: -90, closure: "face", side: "minus", zero: -90,
      hold: { spring: { at: [-d.lever, 0], dir: [1, 0], preload: d.preload, rate: d.rate }, mass: d.inertia } },
  ];
  const requirements: CamRequirement[] = [
    { id: "transfer", kind: "lift", follower: "transfer", atLeast: d.transfer - 0.5, stroke: { from: 0, to: 360 } },
    { id: "pick-depth", kind: "lift", follower: "pick", point: [-d.lever, 0], dir: [-1, 0], atLeast: d.pick - 0.5, stroke: { from: 0, to: 360 } },
    { id: "pick-seated", kind: "seated", follower: "pick", stroke: { from: 0, to: 360 } },
  ];
  return { tracks: [transfer, pick], followers, from: 0, to: 360, speed: { omega: d.rpm * 6 }, requirements };
}

// ---------------------------------------------------------------- M271: globoidal indexer, one roller's engagement
export interface GloboidalIndexer { readonly rollers: number; readonly turret: number; readonly centre: number; readonly index: number; readonly from: number; readonly to: number }
export const GLOBOIDAL_DEFAULTS: GloboidalIndexer = { rollers: 8, turret: 60, centre: 90, index: 120, from: 0, to: 200 };
export function globoidalIndexer(d: GloboidalIndexer): CamSpec {
  // The rib swings the roller's centre from x = −a to +a: the turret's φ from −(90° + half) to −(90° − half), one
  // pitch (the roller on the cam's side of the turret, sin φ < 0).
  const half = 180 / d.rollers, a = d.turret * portableSinDeg(half);
  const rib: CamTrack = { id: "rib", base: -a, pieces: [
    { from: 0, to: 30, rise: 0, law: "dwell" }, { from: 30, to: 30 + d.index, rise: 2 * a, law: "cycloidal" },
    { from: 30 + d.index, to: 300, rise: 0, law: "dwell" }, { from: 300, to: 360, rise: -2 * a, law: "cycloidal" }] };
  const start = -(90 + half);
  const turret: CamFollower = { id: "turret", kind: "rocker", track: "rib", azimuth: 0, pivot: [0, d.centre], arm: d.turret, reference: start, closure: "groove", zero: start };
  const requirements: CamRequirement[] = [{ id: "index", kind: "lift", follower: "turret", atLeast: 2 * half - 0.1, stroke: { from: d.from, to: d.to } }];
  return { tracks: [rib], followers: [turret], from: d.from, to: d.to, requirements };
}

// ---------------------------------------------------------------- toy № 66: the crossed-rocker valve
export interface CrossedValve {
  /** Cam lift at the roller, mm, over `rise`° up and `rise`° down. */
  readonly lift: number;
  readonly rise: number;
  /** Rocker arms: to the roller, and to the valve, mm. */
  readonly arm: number;
  readonly valveArm: number;
  /** The valve spring: preload N, rate N/mm. */
  readonly preload: number;
  readonly rate: number;
  /** Rocker and valve, moment of inertia about the pivot, kg·mm². */
  readonly inertia: number;
  /** Camshaft speed, rpm (0: quasi-static). */
  readonly rpm: number;
  /** The cover boss's face, mm past the valve tip's rest position (its material beyond). */
  readonly cover: number;
  /** Valve lift required, mm. */
  readonly minLift: number;
}
export const VALVE_BASE: CrossedValve = { lift: 8, rise: 100, arm: 40, valveArm: 50, preload: 250, rate: 30, inertia: 250, rpm: 3000, cover: 12.6, minLift: 9.5 };
export const VALVE_PRESETS: Readonly<Record<"healthy" | "weak-spring" | "cover-clash" | "edge", Partial<CrossedValve>>> = {
  healthy: {},
  "weak-spring": { preload: 80, rate: 8 },
  "cover-clash": { cover: 9 },
  // The valve tip's pad reaches exactly (valveArm + 3)·lift/arm = 10.6 mm: a cover face there is a graze.
  edge: { cover: 10.6 },
};
/** The pivot's radius from the camshaft: the roller sits at radius 30 on the end face. */
export const VALVE_PIVOT_R = 70;
export function crossedValve(d: CrossedValve): CamSpec {
  const rocker: CamFollower = {
    id: "rocker", kind: "rocker", track: "lobe", azimuth: 0, pivot: [0, VALVE_PIVOT_R], arm: d.arm, reference: -90, closure: "face", side: "minus", zero: -90,
    hold: { spring: { at: [-d.valveArm, 0], dir: [1, 0], preload: d.preload, rate: d.rate }, mass: d.inertia },
  };
  const tip = d.valveArm, rTip = VALVE_PIVOT_R + tip;
  return {
    tracks: [riseReturn("lobe", 0, d.lift, 120, d.rise, 0, d.rise)],
    followers: [rocker], from: 0, to: 360, ...(d.rpm > 0 ? { speed: { omega: d.rpm * 6 } } : {}),
    requirements: [
      { id: "valve-lift", kind: "lift", follower: "rocker", point: [-d.valveArm, 0], dir: [-1, 0], atLeast: d.minLift, stroke: { from: 0, to: 360 } },
      { id: "seated", kind: "seated", follower: "rocker", stroke: { from: 0, to: 360 } },
    ],
    // The valve end's pad, flat in the rocker's plane: its outer corners reach x = −(valveArm + 3)·cos φ.
    pieces: [{ id: "valve-pad", follower: "rocker", vertices: [[-tip - 3, 0, -5], [-tip - 3, 0, 5], [-tip + 3, 0, -5], [-tip + 3, 0, 5]] }],
    housings: [{ id: "cover-boss", follower: "rocker", faces: [
      { n: [1, 0, 0], o: -d.cover }, { n: [0, -1, 0], o: -(rTip - 15) }, { n: [0, 1, 0], o: rTip + 15 }, { n: [0, 0, 1], o: 20 }, { n: [0, 0, -1], o: 20 },
    ] }],
  };
}
