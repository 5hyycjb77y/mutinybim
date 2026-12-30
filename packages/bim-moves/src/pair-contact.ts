import { closestVector, p3, type Convex, type P3 } from "@permitzip/bim-lint";
import { slideContactInterval, slideRoundoff } from "./slide-contact";
import { poseContact } from "./turn-contact";

/**
 * When two convex solids first meet while both move, each along its own leg over the same stretch of time.
 * Two slides are one straight slide seen from either, and have a closed form. With a turn in it the stretch is
 * halved until each part of it is proven free by one plane, or a pose in it is found where the solids overlap.
 */
const { abs, min, max, cos, sin, hypot, PI } = Math;
const { EPSILON } = Number;
const RAD = PI / 180;
const INF = Number.POSITIVE_INFINITY;
/** A first contact is narrowed until neither solid moves further than this, both together, between "free" and "touching". */
const BRACKET_MM = 0.01;
const MAX_POSES = 4096;
/** Poses looked at for a certain overlap after the point where the proof gave out. */
const LATER_POSES = 32;

/** One steady stretch of a move: `from` to `to` in mm along a unit direction, or in degrees about a unit axis. */
export type Leg =
  | { readonly kind: "slide"; readonly dir: P3; readonly from: number; readonly to: number }
  | { readonly kind: "turn"; readonly axis: P3; readonly pivot: P3; readonly from: number; readonly to: number };

/** Shares of the stretch, 0 to 1. Everything strictly before `free` is proven apart. At `at` they touch or overlap. */
export type PairMeeting =
  | { readonly state: "clear" }
  | { readonly state: "meet"; readonly free: number; readonly at: number; readonly overlapMm: number }
  /** Not proven from `free` on. `at` is a pose later on where they certainly overlap, when one was found. */
  | { readonly state: "unsure"; readonly free: number; readonly reason: string; readonly at: number | null };

type MutP3 = { x: number; y: number; z: number };
const CLEAR: PairMeeting = { state: "clear" };
const size = (p: P3) => hypot(p.x, p.y, p.z);
const less = (p: P3, o: P3) => p3(p.x - o.x, p.y - o.y, p.z - o.z);
const blank = (n: number): MutP3[] => Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0 }));
const slid = (c: Convex, d: P3, mm: number): Convex =>
  ({ ...c, points: c.points.map((p) => p3(p.x + d.x * mm, p.y + d.y * mm, p.z + d.z * mm)) });

/** Two slides. The first solid seen from the second makes one straight slide, however fast each goes. */
function slidesMeet(a: Convex, la: Extract<Leg, { kind: "slide" }>, b: Convex, lb: Extract<Leg, { kind: "slide" }>): PairMeeting {
  const alongA = la.to - la.from, alongB = lb.to - lb.from;
  const by = p3(la.dir.x * alongA - lb.dir.x * alongB, la.dir.y * alongA - lb.dir.y * alongB, la.dir.z * alongA - lb.dir.z * alongB);
  // The starting poses, the travels and this difference are each rounded on the way here.
  const rounded = slideRoundoff([a, b], max(abs(la.from), abs(la.to)) + max(abs(lb.from), abs(lb.to)));
  const whole = size(by), stroke = whole > rounded ? whole : 0;
  const direction = stroke ? p3(by.x / stroke, by.y / stroke, by.z / stroke) : p3(1, 0, 0);
  const span = slideContactInterval(slid(a, la.dir, la.from), slid(b, lb.dir, lb.from), direction, stroke, rounded + (stroke ? 0 : whole));
  if (!span) return CLEAR;
  const at = stroke ? min(1, max(0, span[0] / stroke)) : 0;
  return { state: "meet", free: at, at, overlapMm: 0 };
}

/** A solid on its leg, about a shared origin near both. `omega` is the whole turn in radians, `along` the whole slide. */
export class Mover {
  readonly body: Convex;
  /** Movement of each point per whole stretch, at the pose last set. */
  readonly speeds: MutP3[];
  readonly omega: number;
  readonly axis: P3;
  readonly pivot: P3;
  /** The furthest any point moves in the whole stretch, and the rounding of angles that far from the axis. */
  readonly pathMm: number;
  readonly reachMm: number;
  private readonly points: readonly P3[];
  private readonly at: MutP3[];
  private readonly normals: MutP3[];
  private readonly edges: MutP3[];

  constructor(private readonly solid: Convex, private readonly leg: Leg, origin: P3) {
    this.at = blank(solid.points.length);
    this.speeds = blank(solid.points.length);
    this.normals = blank(solid.normals.length);
    this.edges = blank(solid.edges.length);
    this.body = { points: this.at, normals: this.normals, edges: this.edges };
    if (leg.kind === "turn") {
      this.axis = leg.axis;
      this.pivot = less(leg.pivot, origin);
      this.omega = (leg.to - leg.from) * RAD;
      this.points = solid.points.map((p) => less(p, leg.pivot));
      this.reachMm = max(...this.points.map(size));
      this.pathMm = abs(this.omega) * this.reachMm;
    } else {
      this.axis = leg.dir;
      this.pivot = p3(0, 0, 0);
      this.omega = 0;
      this.points = solid.points.map((p) => less(p, origin));
      this.reachMm = 0;
      this.pathMm = abs(leg.to - leg.from);
      const mm = leg.to - leg.from;
      for (const v of this.speeds) { v.x = leg.dir.x * mm; v.y = leg.dir.y * mm; v.z = leg.dir.z * mm; }
      for (const [list, out] of [[solid.normals, this.normals], [solid.edges, this.edges]] as const)
        for (const [i, p] of list.entries()) Object.assign(out[i] ?? {}, { x: p.x, y: p.y, z: p.z });
    }
  }

  pose(share: number): void {
    const { leg, axis, pivot, omega } = this, travel = leg.from + (leg.to - leg.from) * share;
    if (leg.kind === "slide") {
      const dx = axis.x * travel, dy = axis.y * travel, dz = axis.z * travel;
      for (const [i, p] of this.points.entries()) {
        const out = this.at[i];
        if (out) { out.x = p.x + dx; out.y = p.y + dy; out.z = p.z + dz; }
      }
      return;
    }
    // Whole turns come off exactly, before the angle is rounded to radians.
    const t = (travel % 360) * RAD, c = cos(t), s = sin(t), ax = axis.x, ay = axis.y, az = axis.z;
    const spin = (p: P3, out: MutP3) => {
      const k = (ax * p.x + ay * p.y + az * p.z) * (1 - c);
      out.x = c * p.x + s * (ay * p.z - az * p.y) + k * ax;
      out.y = c * p.y + s * (az * p.x - ax * p.z) + k * ay;
      out.z = c * p.z + s * (ax * p.y - ay * p.x) + k * az;
    };
    for (const [i, p] of this.points.entries()) {
      const out = this.at[i], v = this.speeds[i];
      if (!out || !v) continue;
      spin(p, out);
      v.x = omega * (ay * out.z - az * out.y); v.y = omega * (az * out.x - ax * out.z); v.z = omega * (ax * out.y - ay * out.x);
      out.x += pivot.x; out.y += pivot.y; out.z += pivot.z;
    }
    for (const [i, p] of this.solid.normals.entries()) { const out = this.normals[i]; if (out) spin(p, out); }
    for (const [i, p] of this.solid.edges.entries()) { const out = this.edges[i]; if (out) spin(p, out); }
  }
}

/**
 * How far `m` reaches along n (the least, for sign 1) or against it (for sign -1), at both ends of a stretch of
 * half-width h about the pose last set. Each point is followed along its own tangent, less all that its curve can add:
 * on a circle that starts at height R over the centre and rises at S, the height at angle x is R cos x + S sin x, and
 * cos x >= 1 - x²/2, |sin x - x| <= |x|³/6.
 * The least of straight lines is concave in time, and the greatest convex, so a gap that is positive at both
 * ends of the stretch is positive all through it.
 */
export function reachAlong(m: Mover, n: P3, sign: 1 | -1, h: number): readonly [number, number] {
  const { axis, pivot, omega, speeds } = m, x = abs(omega) * h, bend = x * x / 2, twist = x === 0 ? 0 : x * x / 6;
  const nx = sign * n.x, ny = sign * n.y, nz = sign * n.z, tilt = axis.x * nx + axis.y * ny + axis.z * nz;
  let before = INF, after = INF;
  for (const [i, p] of m.body.points.entries()) {
    const v = speeds[i];
    if (!v) continue;
    const here = p.x * nx + p.y * ny + p.z * nz, rise = (v.x * nx + v.y * ny + v.z * nz) * h;
    let curve = 0;
    if (x > 0) {
      const rx = p.x - pivot.x, ry = p.y - pivot.y, rz = p.z - pivot.z;
      const over = rx * nx + ry * ny + rz * nz - (rx * axis.x + ry * axis.y + rz * axis.z) * tilt;
      curve = max(0, over) * bend + abs(rise) * twist;
    }
    before = min(before, here - rise - curve);
    after = min(after, here + rise - curve);
  }
  return [before, after];
}

/**
 * The same for `m` as seen from `turner`, which stands still in its own frame while `m` moves and turns back around it.
 * The path's second derivative there is at most |a| + 2 w |v| + w² r, with r the furthest the point gets from the axis.
 */
function reachSeenFrom(turner: Mover, m: Mover, n: P3, sign: 1 | -1, h: number): readonly [number, number] {
  const w = turner.omega, ax = turner.axis, c = turner.pivot, own = abs(m.omega), turn = abs(w);
  let before = INF, after = INF;
  for (const [i, p] of m.body.points.entries()) {
    const v = m.speeds[i];
    if (!v) continue;
    const rx = p.x - c.x, ry = p.y - c.y, rz = p.z - c.z;
    const cx = ax.y * rz - ax.z * ry, cy = ax.z * rx - ax.x * rz, cz = ax.x * ry - ax.y * rx;
    const speed = size(v), bend = own * speed + 2 * turn * speed + turn * turn * (hypot(cx, cy, cz) + speed * h);
    const here = sign * (p.x * n.x + p.y * n.y + p.z * n.z), curve = bend * h * h / 2;
    const rise = sign * h * ((v.x - w * cx) * n.x + (v.y - w * cy) * n.y + (v.z - w * cz) * n.z);
    before = min(before, here - rise - curve);
    after = min(after, here + rise - curve);
  }
  return [before, after];
}
/** `still` doesn't move in its own frame, so its reach is the same all through. */
function reachHere(still: Mover, n: P3, sign: 1 | -1): number {
  let least = INF;
  for (const p of still.body.points) least = min(least, sign * (p.x * n.x + p.y * n.y + p.z * n.z));
  return least;
}
const both = (p: readonly [number, number], q: readonly [number, number]) => min(p[0] + q[0], p[1] + q[1]);

/** A proven least gap all through a stretch of half-width h. n points from b to a. The plane stands still, or turns with either solid. */
function gapThrough(a: Mover, b: Mover, n: P3, h: number, enough: number): number {
  let gap = both(reachAlong(a, n, 1, h), reachAlong(b, n, -1, h));
  if (gap > enough) return gap;
  if (a.omega) { const still = reachHere(a, n, 1); gap = max(gap, both([still, still], reachSeenFrom(a, b, n, -1, h))); }
  if (gap > enough) return gap;
  if (b.omega) { const still = reachHere(b, n, -1); gap = max(gap, both(reachSeenFrom(b, a, n, 1, h), [still, still])); }
  return gap;
}

/** Neither a sine nor a cosine has rounded it, so two faces drawn in one plane still are. */
const unturned = (leg: Leg, share: number) => leg.kind === "slide" || (leg.from + (leg.to - leg.from) * share) % 360 === 0;
const holds = (leg: Leg) => leg.from === leg.to;
/** Past one whole turn beside something that stays still, the path only repeats. */
function oneTurn(leg: Leg): number {
  const deg = abs(leg.to - leg.from);
  return leg.kind === "turn" && deg > 360 ? min(1, 360 * (1 + 1e-9) / deg) : 1;
}

/** Both on their legs about one origin, and the most that rounding can have hidden between them. */
export function placed(a: Convex, la: Leg, b: Convex, lb: Leg) {
  const origin = la.kind === "turn" ? la.pivot : lb.kind === "turn" ? lb.pivot : p3(0, 0, 0);
  const A = new Mover(a, la, origin), B = new Mover(b, lb, origin);
  // Roundoff is uncertainty, not free space: of coordinates, of slides, and of angles at the end of a long arm.
  let magnitude = max(1, size(origin), size(A.pivot), size(B.pivot));
  for (const c of [a, b]) for (const p of c.points) magnitude = max(magnitude, size(p));
  for (const [m, leg] of [[A, la], [B, lb]] as const) {
    const furthest = max(abs(leg.from), abs(leg.to));
    magnitude = max(magnitude, leg.kind === "slide" ? furthest : furthest * RAD * m.reachMm);
  }
  return { A, B, guard: 512 * EPSILON * magnitude };
}

/** A direction from b to a along which the solids as posed are apart by more than `guard`, or how deep they overlap. */
export function apartAt(A: Mover, B: Mover, guard: number): { readonly n: P3 | null; readonly overlapMm: number } {
  const v = closestVector(A.body, B.body), d = size(v);
  if (d > 0) {
    const n = p3(v.x / d, v.y / d, v.z / d);
    if (reachHere(A, n, 1) + reachHere(B, n, -1) > guard) return { n, overlapMm: -d };
  }
  // The nearest-point search can round a small gap to nothing, or stop short. Every face and edge pair settles it.
  const { separating, overlapMm } = poseContact(A.body, B.body);
  return { n: separating, overlapMm };
}

export function pairMeeting(a: Convex, la: Leg, b: Convex, lb: Leg): PairMeeting {
  if (la.kind === "slide" && lb.kind === "slide") return slidesMeet(a, la, b, lb);
  const cut = holds(lb) ? oneTurn(la) : holds(la) ? oneTurn(lb) : 1;
  const legA = cut < 1 ? { ...la, to: la.from + (la.to - la.from) * cut } : la, legB = cut < 1 ? { ...lb, to: lb.from + (lb.to - lb.from) * cut } : lb;
  const { A, B, guard } = placed(a, legA, b, legB), pathMm = A.pathMm + B.pathMm;
  if (!Number.isFinite(guard) || !Number.isFinite(pathMm)) return { state: "unsure", free: 0, reason: "non-finite-geometry", at: null };

  let poses = 0, hit: { at: number; overlapMm: number } | null = null;
  const sample = (share: number): P3 | null => {
    poses++;
    A.pose(share); B.pose(share);
    const { n, overlapMm } = apartAt(A, B, guard);
    const touching = overlapMm === 0 && unturned(legA, share) && unturned(legB, share);
    if ((overlapMm > guard || touching) && overlapMm < INF && (!hit || share < hit.at)) hit = { at: share, overlapMm };
    return n;
  };
  const visit = (start: number, stop: number): PairMeeting | null => {
    if (hit && (hit.at - start) * pathMm <= BRACKET_MM) return { state: "meet", free: start, ...hit };
    if (poses >= MAX_POSES) return hit ? { state: "meet", free: start, ...hit } : { state: "unsure", free: start, reason: "step-budget", at: null };
    const mid = start + (stop - start) / 2, h = max(mid - start, stop - mid) * (1 + 4 * EPSILON), n = sample(mid);
    if (n && gapThrough(A, B, n, h, guard) > guard) return null;
    if (h * pathMm <= guard || mid === start || mid === stop) return { state: "unsure", free: start, reason: "grazing-or-numerically-unresolved", at: null };
    return visit(start, mid) ?? visit(mid, stop);
  };
  sample(0);
  sample(1);
  const found = visit(0, 1) ?? CLEAR;
  // A pose seen overlapping can't be in a clear stretch. If the two ever disagree, say neither.
  if (found.state === "clear") return hit ? { state: "unsure", free: 0, reason: "proofs-disagree", at: (hit as { at: number }).at * cut } : CLEAR;
  if (found.state === "unsure") {
    // Too close to call here. A certain overlap later on is still worth naming.
    for (let k = 1; k <= LATER_POSES && !hit; k++) sample(found.free + (1 - found.free) * k / LATER_POSES);
    const later = hit as { at: number } | null;
    return { ...found, free: found.free * cut, at: later && later.at * cut };
  }
  return { ...found, free: found.free * cut, at: found.at * cut };
}
