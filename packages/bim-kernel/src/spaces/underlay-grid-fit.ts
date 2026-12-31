// SPDX-License-Identifier: Apache-2.0
import type { Vec2 } from "../types";

/** A point picked on a linked sheet and where it belongs in the model, such as a grid intersection. */
export interface UnderlayFitPoint {
  readonly label: string;
  /** Source units: PDF points or image pixels, with Y up. */
  readonly sheet: Vec2;
  readonly modelMm: Vec2;
}

export interface UnderlayFit {
  /** What `calibrate_underlay` takes, with `modelAt` and `rotationDeg`. The fit stores nothing new. */
  readonly calibration: { readonly method: "two_points"; readonly a: Vec2; readonly b: Vec2; readonly distanceMm: number };
  readonly modelAt: Vec2;
  readonly rotationDeg: number;
  readonly mmPerUnit: number;
  /** How far each point lands from where it belongs, in the order given. */
  readonly points: readonly { readonly label: string; readonly missMm: number }[];
  readonly worst: { readonly label: string; readonly missMm: number };
  /** True when every point lands within the tolerance. */
  readonly within: boolean;
  /**
   * The one point that, left out, brings every other within tolerance: probably misread. Needs four points. Null when
   * they all fit, when leaving out no single point (or more than one) would do it, as on a stretched scan, or when the
   * others are all on one line, which can't tell a misread point from a mirrored sheet.
   */
  readonly suspect: string | null;
}

interface Similarity { readonly c: number; readonly s: number; readonly sheet: Vec2; readonly model: Vec2 }

/** Least squares scale, turn and shift. No mirror and no stretch, so a mirrored or stretched sheet shows up as misses. */
function similarity(points: readonly UnderlayFitPoint[]): Similarity | null {
  const n = points.length;
  const mean = (of: (p: UnderlayFitPoint) => Vec2): Vec2 => ({ x: points.reduce((t, p) => t + of(p).x, 0) / n, y: points.reduce((t, p) => t + of(p).y, 0) / n });
  const sheet = mean((p) => p.sheet), model = mean((p) => p.modelMm);
  let dot = 0, cross = 0, spread = 0;
  for (const p of points) {
    const x = p.sheet.x - sheet.x, y = p.sheet.y - sheet.y, u = p.modelMm.x - model.x, v = p.modelMm.y - model.y;
    dot += x * u + y * v;
    cross += x * v - y * u;
    spread += x * x + y * y;
  }
  if (!(spread > 1e-9) || !(Math.hypot(dot, cross) > 1e-9)) return null;
  return { c: dot / spread, s: cross / spread, sheet, model };
}

const place = (f: Similarity, p: Vec2): Vec2 => ({
  x: f.model.x + f.c * (p.x - f.sheet.x) - f.s * (p.y - f.sheet.y),
  y: f.model.y + f.s * (p.x - f.sheet.x) + f.c * (p.y - f.sheet.y),
});
function missOf(f: Similarity, p: UnderlayFitPoint): number {
  const at = place(f, p.sheet);
  return Math.hypot(at.x - p.modelMm.x, at.y - p.modelMm.y);
}

/** The farthest any point stands off the line through the two farthest apart, model mm. */
function offLine(points: readonly Vec2[]): number {
  let a: Vec2 | undefined, b: Vec2 | undefined, far = 0;
  for (const p of points) for (const q of points) {
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d > far) [a, b, far] = [p, q, d];
  }
  if (!a || !b) return 0;
  const [from, to] = [a, b];
  return Math.max(...points.map((p) => Math.abs((to.x - from.x) * (p.y - from.y) - (to.y - from.y) * (p.x - from.x)) / far));
}

export const UNDERLAY_FIT_MAX_POINTS = 100;

/** Fit a linked sheet to three or more known points and say how far each one misses, or why it can't. */
export function fitUnderlayPoints(points: readonly UnderlayFitPoint[], toleranceMm: number): UnderlayFit | string {
  const first = points[0];
  if (!first || points.length < 3) return "Give at least three points. Two always fit exactly, so they can't show a mistake.";
  if (points.length > UNDERLAY_FIT_MAX_POINTS) return `Give at most ${UNDERLAY_FIT_MAX_POINTS} points.`;
  if (points.some((p) => !p.label.trim()) || new Set(points.map((p) => p.label)).size !== points.length) return "Give each point its own label, such as its grid intersection.";
  if (!Number.isFinite(toleranceMm) || !(toleranceMm > 0)) return "Give a tolerance above zero, in mm.";
  if (points.some((p) => ![p.sheet.x, p.sheet.y, p.modelMm.x, p.modelMm.y].every(Number.isFinite))) return "Give every point finite sheet and model coordinates.";
  const fit = similarity(points);
  if (!fit) return "The points are on top of each other. Pick points far apart.";
  if (offLine(points.map((p) => p.modelMm)) <= toleranceMm) return "The points are all on one line. Add one off it, or a mirrored sheet would look right.";
  const misses = points.map((p) => ({ label: p.label, missMm: missOf(fit, p) }));
  const worst = misses.reduce((w, m) => (m.missMm > w.missMm ? m : w));
  const within = worst.missMm <= toleranceMm;
  let suspect: string | null = null;
  if (!within && points.length >= 4) {
    const clears = points.filter((out) => {
      const rest = points.filter((p) => p !== out);
      // Points on one line fit a mirrored sheet too, so they can't clear the one left out.
      if (offLine(rest.map((p) => p.modelMm)) <= toleranceMm) return false;
      const without = similarity(rest);
      return without !== null && rest.every((p) => missOf(without, p) <= toleranceMm);
    });
    suspect = clears.length === 1 ? (clears[0]?.label ?? null) : null;
  }
  const mmPerUnit = Math.hypot(fit.c, fit.s);
  const a = { x: first.sheet.x, y: first.sheet.y };
  return {
    calibration: { method: "two_points", a, b: { x: a.x + 100, y: a.y }, distanceMm: 100 * mmPerUnit },
    modelAt: place(fit, a), rotationDeg: (Math.atan2(fit.s, fit.c) * 180) / Math.PI,
    mmPerUnit, points: misses, worst, within, suspect,
  };
}
