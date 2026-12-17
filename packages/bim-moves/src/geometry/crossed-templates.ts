// SPDX-License-Identifier: Apache-2.0
/**
 * Declared templates for the crossed-axes tier (crossed.ts): a shaft driving through a bored wall by a Cardan joint
 * (single Hooke, or a double Cardan in or out of phase), and the closed forms the tests and the toy compare against.
 *
 * Geometry (mm, degrees). The wall's face is the plane x = 0, its material x ∈ (−thickness, 0) outside a round bore
 * of radius `bore` on the x axis. The input shaft "in" runs along +x through the bore; the first joint's centre sits
 * `gap` in front of the face, at (gap, 0, 0). The shaft after the first joint ("out" for a single joint, "mid" for a
 * double Cardan) leans by β in the x–y plane. Its yoke has two ears reaching back toward the wall: convex boxes
 * centred at (−reach, 0, ±radius) in that shaft's frame (x along its axis, y in the lean plane at angle 0), half-sizes
 * `ear` (along, tangential, radial). A double Cardan's second
 * joint is `span` along the middle shaft, and its output "out" runs parallel to the input (a Z layout).
 *
 * Closed forms (the "+" ear's centre): with θ its shaft's angle,
 *   x(θ) = gap − reach·cos β + radius·sin θ·sin β,   r(θ)² = (reach·sin β + radius·sin θ·cos β)² + (radius·cos θ)²,
 * so it reaches furthest out at θ = 90° (the "−" ear at 270°): r = reach·sin β + radius·cos β, at
 * x = gap − reach·cos β + radius·sin β.
 * Hooke: tan θ₂ = cos β·tan θ₁, ω₂/ω₁ = cos β / (1 − sin²β·sin²θ₁) ∈ [cos β, 1/cos β]. A double Cardan in phase
 * gives θ₃ = θ₁; at a 90° phase error, tan θ₃ = cos²β·tan θ₁.
 *
 * The spec's declared numbers (the leaning axis, the reference pose) come from the portable trig of
 * spatial-schema.ts, so a page and Node declare the same bytes and write the same digests. The closed forms below
 * keep Math's trig: they are what the tests compare against, never written into a witness.
 */
import type { CrossedRequirement, CrossedRow, CrossedSpec, V3 } from "./crossed";
import { portableAtan, portableCosDeg, portableSinCosDeg } from "./spatial-schema";

export interface CardanDrive {
  /** Joint angle, degrees (each joint of a double Cardan). */
  readonly beta: number;
  /** "single": one Hooke joint. "double": two, the second's yoke phase `phase` degrees off (0 is in phase). */
  readonly layout: "single" | "double";
  readonly phase?: number;
  readonly bore: number;
  readonly thickness: number;
  readonly gap: number;
  /** The yoke ears: reach back along the shaft, radius off it, box half-sizes (along, radial, tangential). */
  readonly reach: number;
  readonly radius: number;
  readonly ear: V3;
  /** Middle shaft length (double only). */
  readonly span?: number;
  /** Input shaft range, degrees. */
  readonly from: number;
  readonly to: number;
  /** Output speed band ω_out/ω_in, and output angle error tolerance (degrees). */
  readonly band?: readonly [number, number];
  readonly phaseTolerance?: number;
}

export const CARDAN_DEFAULTS: CardanDrive = {
  beta: 20, layout: "single", phase: 0, bore: 60, thickness: 120, gap: 20, reach: 60, radius: 25, ear: [6, 6, 2], span: 260, from: 0, to: 360,
  band: [0.95, 1.05], phaseTolerance: 1,
};

const box = (c: V3, h: V3): V3[] => {
  const out: V3[] = [];
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const d of [-1, 1]) out.push([c[0] + a * h[0], c[1] + b * h[1], c[2] + d * h[2]]);
  return out;
};

/** The spec for a Cardan drive through a bored wall. */
export function cardanDrive(d: CardanDrive): CrossedSpec {
  const [sb, cb] = portableSinCosDeg(d.beta), lean: V3 = [cb, sb, 0], leanRef: V3 = [-sb, cb, 0];
  const c1: V3 = [d.gap, 0, 0], leaner = d.layout === "single" ? "out" : "mid";
  const bodies = [
    { id: "in", axis: { at: [0, 0, 0] as V3, dir: [1, 0, 0] as V3 }, ref: [0, 1, 0] as V3 },
    { id: leaner, axis: { at: c1, dir: lean }, ref: leanRef },
  ];
  const rows: CrossedRow[] = [{ kind: "hooke", input: "in", output: leaner, phase: 0 }];
  if (d.layout === "double") {
    const L = d.span ?? 260, c2: V3 = [c1[0] + L * lean[0], c1[1] + L * lean[1], 0];
    bodies.push({ id: "out", axis: { at: c2, dir: [1, 0, 0] }, ref: [0, 1, 0] });
    // In phase: the second joint written with its input on the far shaft, so θ_out = θ_in exactly.
    rows.push({ kind: "hooke", input: "out", output: "mid", phase: d.phase ?? 0 });
  }
  const requirements: CrossedRequirement[] = [];
  if (d.band) requirements.push({ id: "speed", kind: "speed", body: "out", band: d.band, stroke: { from: d.from, to: d.to } });
  if (d.phaseTolerance) requirements.push({ id: "phase", kind: "phase", body: "out", offset: 0, tolerance: d.phaseTolerance, stroke: { from: d.from, to: d.to } });
  const reference: Record<string, number> = {};
  for (const x of bodies) if (x.id !== "in") reference[x.id] = d.layout === "double" && x.id === "out" ? (d.phase ? portableDouble(d.beta, d.phase, d.from) : d.from) : portableHooke(d.beta, d.from);
  return {
    bodies, driver: "in", rows, from: d.from, to: d.to, reference, requirements,
    pieces: [
      { id: "ear+", body: leaner, vertices: box([-d.reach, 0, d.radius], d.ear) },
      { id: "ear−", body: leaner, vertices: box([-d.reach, 0, -d.radius], d.ear) },
    ],
    walls: [{ id: "sleeve", axis: { at: [0, 0, 0], dir: [1, 0, 0] }, bore: d.bore, thickness: d.thickness }],
  };
}

/** tan(θo − k·180°) = c·tan(θi − k·180°)^(±1), continuous, in portable trig (degrees). */
function portableTanLaw(c: number, theta: number, inverse: boolean): number {
  const k = Math.round(theta / 180), [s, co] = portableSinCosDeg(theta - 180 * k);
  const t = inverse ? s / (c * co) : (c * s) / co;
  return (portableAtan(t) * 180) / Math.PI + 180 * k;
}
const portableHooke = (betaDeg: number, theta1: number) => portableTanLaw(portableCosDeg(betaDeg), theta1, false);
const portableDouble = (betaDeg: number, phase: number, theta1: number) => portableTanLaw(portableCosDeg(betaDeg), portableHooke(betaDeg, theta1) - phase, true) + phase;

/** Closed form: the Hooke output angle, continuous in θ₁ (degrees), tan θ₂ = cos β·tan θ₁ on the branch through 0. */
export function hookeOut(betaDeg: number, theta1: number): number {
  const c = Math.cos((betaDeg * Math.PI) / 180), t = (theta1 * Math.PI) / 180, k = Math.round(t / Math.PI);
  return ((Math.atan(c * Math.tan(t - k * Math.PI)) + k * Math.PI) * 180) / Math.PI;
}
/** Closed form: ω₂/ω₁ of one Hooke joint at input angle θ₁. */
export const hookeRatio = (betaDeg: number, theta1: number) => {
  const b = (betaDeg * Math.PI) / 180, s = Math.sin((theta1 * Math.PI) / 180);
  return Math.cos(b) / (1 - Math.sin(b) ** 2 * s * s);
};
/** Closed form: a double Cardan's output with its second yoke `phase` off: tan(θ₃ − ψ) = tan(θm − ψ)/cos β, continuous. */
export function closedDouble(betaDeg: number, phase: number, theta1: number): number {
  const m = hookeOut(betaDeg, theta1), c = Math.cos((betaDeg * Math.PI) / 180), u = ((m - phase) * Math.PI) / 180, k = Math.round(u / Math.PI);
  return ((Math.atan(Math.tan(u - k * Math.PI) / c) + k * Math.PI) * 180) / Math.PI + phase;
}
/** Closed form: an ear centre's largest radius about the bore axis and its x there, at joint angle β. */
export function earReach(d: Pick<CardanDrive, "beta" | "gap" | "reach" | "radius">): { r: number; x: number } {
  const b = (d.beta * Math.PI) / 180;
  return { r: d.reach * Math.sin(b) + d.radius * Math.cos(b), x: d.gap - d.reach * Math.cos(b) + d.radius * Math.sin(b) };
}
