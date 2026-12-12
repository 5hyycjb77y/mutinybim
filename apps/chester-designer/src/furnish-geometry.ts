import type { Point, Wall } from "./house";

// Plan-space metres. Turn is counterclockwise from +X in degrees.
export interface Pose { at: Point; turn: number; depth: number; width: number }
export type Surface = Pick<Wall, "from" | "to" | "thickness">;
export type Snap = { at: Point; guide: "wall" | "rug grid" | "free" };
export const rugPitch = .1;
const radians = (turn: number) => turn * Math.PI / 180;
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const diff = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y });
export function offset(p: Point, x: number, y: number, angle: number): Point {
  const c = Math.cos(radians(angle)), s = Math.sin(radians(angle));
  return { x: p.x + x * c - y * s, y: p.y + x * s + y * c };
}
export function rectangle(p: Pose): Point[] {
  const a = p.depth / 2, b = p.width / 2;
  return [[-a, -b], [a, -b], [a, b], [-a, b]].map(([x, y]) => offset(p.at, x, y, p.turn));
}
export function wallShape(w: Surface): Pose {
  const { x, y } = diff(w.to, w.from);
  return {
    at: { x: w.from.x + x / 2, y: w.from.y + y / 2 }, depth: Math.hypot(x, y),
    width: w.thickness, turn: Math.atan2(y, x) * 180 / Math.PI,
  };
}

export function snap(p: Pose, walls: Surface[], rugs: Pose[]): Snap {
  let nearest = .085, target: Point | undefined;
  for (const w of walls) {
    const v = diff(w.to, w.from), length = Math.hypot(v.x, v.y);
    if (length < 1e-6) continue;
    const tangent = { x: v.x / length, y: v.y / length }, normal = { x: -tangent.y, y: tangent.x };
    const delta = diff(p.at, w.from), along = dot(delta, tangent), across = dot(delta, normal);
    if (along < 0 || along > length) continue;
    // Support of a turned box along the wall normal. Snap either side, never through the centreline.
    const angle = radians(p.turn) - Math.atan2(v.y, v.x);
    const radius = (Math.abs(Math.sin(angle)) * p.depth + Math.abs(Math.cos(angle)) * p.width) / 2;
    const correction = (across < 0 ? -1 : 1) * (radius + w.thickness / 2 + .002) - across;
    if (Math.abs(correction) < nearest) {
      nearest = Math.abs(correction);
      target = { x: p.at.x + correction * normal.x, y: p.at.y + correction * normal.y };
    }
  }
  if (target) return { at: target, guide: "wall" };
  for (const rug of rugs) {
    const local = offset({ x: 0, y: 0 }, p.at.x - rug.at.x, p.at.y - rug.at.y, -rug.turn);
    if (Math.abs(local.x) > rug.depth / 2 + 1e-10 || Math.abs(local.y) > rug.width / 2 + 1e-10) continue;
    const toGrid = (v: number, size: number) => {
      const last = Math.floor((size / 2 + 1e-10) / rugPitch);
      return Math.max(-last, Math.min(last, Math.round(v / rugPitch))) * rugPitch;
    };
    return { at: offset(rug.at, toGrid(local.x, rug.depth), toGrid(local.y, rug.width), rug.turn), guide: "rug grid" };
  }
  return { at: p.at, guide: "free" };
}

// Separating axes for convex plan envelopes. Face-to-face contact is allowed.
export function overlaps(a: Point[], b: Point[]) {
  if (a.length < 3 || b.length < 3) return false;
  for (const ring of [a, b]) for (let i = 0; i < ring.length; i++) {
    const v = diff(ring[(i + 1) % ring.length], ring[i]);
    const n = { x: -v.y, y: v.x };
    if (!n.x && !n.y) continue;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const q of a) { const t = dot(q, n); a0 = Math.min(t, a0); a1 = Math.max(t, a1); }
    for (const q of b) { const t = dot(q, n); b0 = Math.min(t, b0); b1 = Math.max(t, b1); }
    if (a1 <= b0 + 1e-10 || b1 <= a0 + 1e-10) return false;
  }
  return true;
}

export function twist(start: Point[], end: Point[]): number {
  const vector = ([a, b]: Point[]) => diff(b, a);
  const a = vector(start), b = vector(end);
  // Screen Y is down. Plan Y increases up the screen.
  return Math.atan2(a.y * b.x - a.x * b.y, dot(a, b)) * 180 / Math.PI;
}
