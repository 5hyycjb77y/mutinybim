// SPDX-License-Identifier: Apache-2.0
/**
 * Vehicle swept paths (workshop: ROLL.md, roadmap step 9). Tyres on a floor are not a joint: the
 * pose depends on the whole path. Under the stop-to-steer contract, with the low-speed single-track
 * model and its reference point at the rear-axle midpoint, every path segment is a rigid move of the
 * body: a straight is a translation, and an arc is a turn about a fixed centre (the ICR), which sits
 * on the rear-axle line at (0, ±R) in the body frame. Offtracking falls out of that geometry.
 *
 * So no unknown is solved and nothing here needs Krawczyk. Each segment is checked in closed form,
 * in outward-rounded intervals, both ways round:
 *  - each obstacle vertex (or post centre) traced in the BODY frame against each body layer, and
 *  - each body-layer corner traced in the WORLD frame against each box obstacle.
 * Two convex shapes that start apart can first meet only as a vertex of one on an edge of the
 * other, so the least of those traces is the least clearance of the move. A trace's least distance
 * to a rectangle lies at an end, an axis point or a corner-ray point (on an arc), or at the foot of
 * a corner (on a straight). Crossing an edge is also tested, as a backstop: in 200,000 random boxes
 * (13 Dec, sampled) it never caught a touch the candidate points had missed.
 *
 * Verdicts (D1–D3): Blocked needs a pose surely on the path whose point is surely inside (a post:
 * surely nearer than its radius), on exact geometry. Contact that is only possible is Not proven.
 * Less than the required clearance stays Clear on travel and gives a "short" requirement row.
 * The path itself can fail: a radius tighter than the steering lock allows, or poses that drift.
 * What this does not cover fails closed or is listed: rolling steering changes (clothoids), slip,
 * trailers, folding mirrors. A rear tandem is declared, not modelled: its midpoint stands in for one
 * axle (TANDEM_MIDPOINT, an assumption the caller lists).
 *
 * Obstacle boxes are axis-aligned in the world, or turned about the vertical by rotDeg about their
 * plan centre. A turned box is checked exactly, in its own frame: turning the whole plane by −rotDeg
 * about that centre is a rigid motion, so the box becomes axis-aligned there, the vehicle's moves stay
 * straights and arcs, and every distance and witness is the same. The turned pose is an outward-
 * rounded interval like any other, so nothing is lost but a few ulps.
 */
import { DEG_TO_RAD, add, cosI, mul, neg, out, pt, recip, sinI, sqr, sqrtI, sub, type I } from "./interval";

export interface VehicleLayer { readonly id: string; readonly x: readonly [number, number]; readonly y: readonly [number, number]; readonly z: readonly [number, number] }
export interface Vehicle {
  /** mm, rear axle to front axle. */
  readonly wheelbase: number;
  /** mm, wheel centre to wheel centre (reported, not swept). */
  readonly track: number;
  /** A rear tandem: two axles `spread` mm apart, centre to centre. The body frame origin and the
   * wheelbase are then measured to the tandem's midpoint, the effective rear axle (an assumption). */
  readonly tandem?: { readonly spread: number };
  readonly maxSteerDeg: number;
  /** Plan rectangles in the body frame (origin at the rear-axle midpoint, x forward, y left), each with a height band. */
  readonly layers: readonly VehicleLayer[];
}
/** length and deg are signed: negative is reversing. side is the way the front wheels are turned. */
export type PathSegment =
  | { readonly kind: "straight"; readonly length: number }
  | { readonly kind: "arc"; readonly radius: number; readonly side: "left" | "right"; readonly deg: number };
export type PathObstacle =
  /** x and y are the box's spans before it is turned rotDeg (ccw, about the vertical) about their centre. */
  | { readonly id: string; readonly kind: "box"; readonly x: readonly [number, number]; readonly y: readonly [number, number]; readonly z: readonly [number, number]; readonly rotDeg?: number; readonly clearance?: number; readonly grade?: "exact" | "outer" }
  | { readonly id: string; readonly kind: "post"; readonly at: readonly [number, number]; readonly radius: number; readonly z: readonly [number, number]; readonly clearance?: number; readonly grade?: "exact" | "outer" };
export interface VehiclePath {
  readonly vehicle: Vehicle;
  readonly start: { readonly x: number; readonly y: number; readonly headingDeg: number };
  readonly segments: readonly PathSegment[];
  readonly obstacles: readonly PathObstacle[];
}
export type PathHalt = "steer-lock-exceeded" | "steer-lock-unresolved" | "pose-drift" | "path-invalid";
/** Heading h in radians; c and s are cos h and sin h, recomputed from h so they never compound. */
export interface PathPose { readonly x: I; readonly y: I; readonly h: I; readonly c: I; readonly s: I }
export interface PairResult {
  readonly layer: string; readonly obstacle: string;
  /** Certified least distance over the segment (a post: from its surface). ≤ 0 when touching can't be ruled out. */
  readonly lower: number;
  /** A distance surely reached on the segment, and where (route length, mm). */
  readonly upper: number; readonly upperAt: number;
  /** Route length of a witnessed contact pose, if any. */
  readonly contactAt: number | null;
}
export interface SegmentResult {
  readonly index: number; readonly from: number; readonly to: number;
  readonly start: PathPose; readonly end: PathPose;
  readonly pairs: readonly PairResult[];
  /** For an arc: steady-state offtracking (front-axle mid radius − rear) and the swept annulus. */
  readonly offtracking?: { readonly radius: number; readonly frontAxle: number; readonly offtrack: number; readonly inner: number; readonly outer: number; readonly sweptWidth: number };
}
export interface PathResult {
  readonly state: "clear" | "blocked" | "not-proven";
  readonly length: number;
  /** Route length up to which the path itself is valid (steering lock, drift). */
  readonly validTo: number;
  readonly halt?: { readonly reason: PathHalt; readonly segment: number; readonly detail?: string };
  readonly segments: readonly SegmentResult[];
  readonly firstContact: { readonly obstacle: string; readonly layer: string; readonly at: number; readonly grade: "exact" | "outer" } | null;
  readonly touchPossible: readonly { readonly obstacle: string; readonly layer: string; readonly segment: number; readonly from: number }[];
  /** Least clearance to each obstacle, over every layer and segment, as [certified lower, reached upper]. */
  readonly clearance: readonly { readonly obstacle: string; readonly lower: number; readonly upper: number; readonly at: number; readonly required: number }[];
}

// ---------------------------------------------------------------- interval plane geometry
type V = { readonly x: I; readonly y: I };
const V = (x: I, y: I): V => ({ x, y });
const P = (x: number, y: number): V => V(pt(x), pt(y));
const vadd = (a: V, b: V) => V(add(a.x, b.x), add(a.y, b.y));
const vsub = (a: V, b: V) => V(sub(a.x, b.x), sub(a.y, b.y));
const cross = (a: V, b: V) => sub(mul(a.x, b.y), mul(a.y, b.x));
const dot = (a: V, b: V) => add(mul(a.x, b.x), mul(a.y, b.y));
const scale = (k: I, a: V) => V(mul(k, a.x), mul(k, a.y));
/** Rotate u by the angle whose cosine and sine are c, s. */
const rot = (u: V, c: I, s: I) => V(sub(mul(c, u.x), mul(s, u.y)), add(mul(s, u.x), mul(c, u.y)));
const maxI = (...xs: I[]): I => [Math.max(...xs.map((x) => x[0])), Math.max(...xs.map((x) => x[1]))];
const hull = (a: I, b: I): I => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
const width = (x: I) => x[1] - x[0];
const mid = (x: I) => (x[0] + x[1]) / 2;

interface Rect { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number }
/** Distance from every point of q to r, enclosed (0 inside). */
function distRect(q: V, r: Rect): I {
  const dx = maxI(sub(pt(r.x0), q.x), pt(0), sub(q.x, pt(r.x1)));
  const dy = maxI(sub(pt(r.y0), q.y), pt(0), sub(q.y, pt(r.y1)));
  const d = sqrtI(add(sqr(dx), sqr(dy)));
  return [Math.max(0, d[0]), d[1]];
}
const surelyIn = (q: V, r: Rect) => q.x[0] > r.x0 && q.x[1] < r.x1 && q.y[0] > r.y0 && q.y[1] < r.y1;
const corners = (r: Rect): V[] => [P(r.x0, r.y0), P(r.x1, r.y0), P(r.x1, r.y1), P(r.x0, r.y1)];

/** A traced point against a rectangle: certified least distance, a reached distance, a witness. */
interface Trace { lower: number; upper: number; upperF: number; contactF: number | null }
/** `post` > 0: the obstacle is a disc of that radius about the traced point, so contact is d < post. */
const contactAt = (q: V, d: I, r: Rect, post: number) => (post > 0 ? d[1] < post : surelyIn(q, r));

/** Point P0 turning about C (dir +1 ccw, −1 cw) through the angle A (radians, an interval), against r. */
function arcTrace(C: V, P0: V, dir: 1 | -1, A: I, r: Rect, post: number): Trace {
  const u0 = vsub(P0, C), rho2 = add(sqr(u0.x), sqr(u0.y)), rho = sqrtI(rho2);
  const n = Math.max(1, Math.ceil(A[1] / (Math.PI / 2)));
  const t: Trace = { lower: Infinity, upper: Infinity, upperF: 0, contactF: null };
  const sgn = (x: I): I => (dir > 0 ? x : neg(x));
  const inSpan = (ua: V, ub: V, v: V, sure: boolean) => {
    const a = sgn(cross(ua, v)), b = sgn(cross(v, ub));
    return sure ? a[0] > 0 && b[0] > 0 : a[1] >= 0 && b[1] >= 0;
  };
  const rotBy = (f: I) => { const ang = mul(A, f); return rot(u0, cosI(ang), sgn(sinI(ang))); };
  const fracOf = (v: V) => { // where along the arc a direction lies: reporting only
    const a = Math.atan2(dir * mid(cross(u0, v)), mid(dot(u0, v)));
    return Math.min(1, Math.max(0, (a < 0 ? a + 2 * Math.PI : a) / mid(A)));
  };
  let touch = false;
  for (let k = 0; k < n; k++) {
    const fa: I = out(k / n, k / n), fb: I = out((k + 1) / n, (k + 1) / n);
    const ua = k === 0 ? u0 : rotBy(fa), ub = rotBy(fb);
    const pts: { q: V; f: number; sure: boolean }[] = [{ q: vadd(C, ua), f: k / n, sure: true }, { q: vadd(C, ub), f: (k + 1) / n, sure: true }];
    const dirs: V[] = [P(1, 0), P(-1, 0), P(0, 1), P(0, -1)].map((e) => scale(rho, e));
    for (const K of corners(r)) {
      const w = vsub(K, C), len = sqrtI(add(sqr(w.x), sqr(w.y)));
      if (!(len[0] > 0)) { touch = true; continue; } // C on a corner: no direction, fail closed
      const sc = mul(rho, recip(len));
      dirs.push(scale(sc, w), scale(neg(sc), w));
    }
    for (const v of dirs) if (inSpan(ua, ub, v, false)) pts.push({ q: vadd(C, v), f: fracOf(v), sure: inSpan(ua, ub, v, true) });
    for (const { q, f, sure } of pts) {
      const d = distRect(q, r);
      t.lower = Math.min(t.lower, d[0] - post);
      if (sure && d[1] - post < t.upper) { t.upper = d[1] - post; t.upperF = f; }
      if (sure && t.contactF === null && contactAt(q, d, r, post)) t.contactF = f;
    }
    // Crossing an edge of r between candidates (only possible contact; a witness needs a sure pose).
    if (post === 0) {
      for (const [X, lo, hi, alongY] of [[r.x0, r.y0, r.y1, true], [r.x1, r.y0, r.y1, true], [r.y0, r.x0, r.x1, false], [r.y1, r.x0, r.x1, false]] as const) {
        const dd = sub(pt(X), alongY ? C.x : C.y), disc = sub(rho2, sqr(dd));
        if (disc[1] < 0) continue;
        const h = sqrtI(disc);
        for (const hh of [h, neg(h)]) {
          const v = alongY ? V(dd, hh) : V(hh, dd), q = vadd(C, v), along = alongY ? q.y : q.x;
          if (along[1] >= lo && along[0] <= hi && inSpan(ua, ub, v, false)) touch = true;
        }
      }
    }
    // Certified sample poses, for a witness only.
    if (t.contactF === null) for (let j = 1; j < 32; j++) {
      const f = (k + j / 32) / n, q = vadd(C, rotBy(out(f, f))), d = distRect(q, r);
      if (contactAt(q, d, r, post)) { t.contactF = f; break; }
    }
  }
  if (touch) t.lower = Math.min(t.lower, 0);
  return t;
}

/** Point K moving by D (straight), against r. */
function lineTrace(K: V, D: V, r: Rect, post: number): Trace {
  const t: Trace = { lower: Infinity, upper: Infinity, upperF: 0, contactF: null };
  const pts: { q: V; f: number; sure: boolean }[] = [{ q: K, f: 0, sure: true }, { q: vadd(K, D), f: 1, sure: true }];
  const dd = dot(D, D);
  if (dd[0] > 0) for (const Q of corners(r)) {
    const f = mul(dot(vsub(Q, K), D), recip(dd));
    if (f[1] < 0 || f[0] > 1) continue;
    const fc: I = [Math.max(0, f[0]), Math.min(1, f[1])];
    pts.push({ q: vadd(K, scale(fc, D)), f: mid(fc), sure: f[0] >= 0 && f[1] <= 1 });
  }
  for (const { q, f, sure } of pts) {
    const d = distRect(q, r);
    t.lower = Math.min(t.lower, d[0] - post);
    if (sure && d[1] - post < t.upper) { t.upper = d[1] - post; t.upperF = f; }
    if (sure && t.contactF === null && contactAt(q, d, r, post)) t.contactF = f;
  }
  if (post === 0) {
    // The segment meets r unless an axis separates them: x, y, or the segment's normal.
    const xs = hull(K.x, add(K.x, D.x)), ys = hull(K.y, add(K.y, D.y)), nrm = V(neg(D.y), D.x);
    const side = corners(r).map((Q) => dot(vsub(Q, K), nrm));
    const apart = xs[1] < r.x0 || xs[0] > r.x1 || ys[1] < r.y0 || ys[0] > r.y1 || side.every((s) => s[0] > 0) || side.every((s) => s[1] < 0);
    if (!apart) t.lower = Math.min(t.lower, 0);
  }
  if (t.contactF === null) for (let j = 1; j < 32; j++) {
    const f = j / 32, q = vadd(K, scale(out(f, f), D)), d = distRect(q, r);
    if (contactAt(q, d, r, post)) { t.contactF = f; break; }
  }
  return t;
}

// ---------------------------------------------------------------- the path
const toWorld = (p: PathPose, b: V) => V(add(p.x, sub(mul(p.c, b.x), mul(p.s, b.y))), add(p.y, add(mul(p.s, b.x), mul(p.c, b.y))));
const toBody = (p: PathPose, w: V) => { const d = V(sub(w.x, p.x), sub(w.y, p.y)); return V(add(mul(p.c, d.x), mul(p.s, d.y)), sub(mul(p.c, d.y), mul(p.s, d.x))); };
const layerRect = (l: VehicleLayer): Rect => ({ x0: l.x[0], x1: l.x[1], y0: l.y[0], y1: l.y[1] });
const zMeets = (a: readonly [number, number], b: readonly [number, number]) => a[0] <= b[1] && b[0] <= a[1];
export const DRIFT_MM = 1e-3;

const headed = (x: I, y: I, h: I): PathPose => ({ x, y, h, c: cosI(h), s: sinI(h) });
/** The start pose as intervals. */
export function startPose(start: VehiclePath["start"]): PathPose {
  return headed(pt(start.x), pt(start.y), mul(pt(start.headingDeg), DEG_TO_RAD));
}
/** Least turning radius the steering lock allows: wheelbase / tan(lock). */
export function minRadius(v: Vehicle): I {
  const a = mul(pt(v.maxSteerDeg), DEG_TO_RAD);
  return mul(mul(pt(v.wheelbase), cosI(a)), recip(sinI(a)));
}
/** One segment's motion: the end pose, and how to trace a body point and a world point. */
function motion(p: PathPose, seg: PathSegment) {
  if (seg.kind === "straight") {
    const D = V(mul(pt(seg.length), p.c), mul(pt(seg.length), p.s));
    return {
      end: { ...p, x: add(p.x, D.x), y: add(p.y, D.y) } as PathPose, length: Math.abs(seg.length),
      world: (K: V, r: Rect, post: number) => lineTrace(K, D, r, post),
      body: (Q: V, r: Rect, post: number) => lineTrace(Q, P(-seg.length, 0), r, post),
    };
  }
  const side = seg.side === "left" ? 1 : -1, dir = (side * Math.sign(seg.deg)) as 1 | -1, R = pt(seg.radius);
  const A = mul(pt(Math.abs(seg.deg)), DEG_TO_RAD);
  const cB = P(0, side * seg.radius), C = toWorld(p, cB);
  // The rear-axle midpoint sits at −side·R·(−sin h, cos h) from the ICR, before and after; so
  // p' = p + side·R·(sin h' − sin h, cos h − cos h'). Closed form: no rotation compounds.
  const q = headed(p.x, p.y, dir > 0 ? add(p.h, A) : sub(p.h, A)), sR = pt(side * seg.radius);
  const end: PathPose = { ...q, x: add(p.x, mul(sR, sub(q.s, p.s))), y: add(p.y, mul(sR, sub(p.c, q.c))) };
  return {
    end, length: seg.radius * Math.abs(seg.deg) * Math.PI / 180,
    // A body corner turns with the body about the world ICR; a world point turns the other way about the body ICR.
    world: (K: V, r: Rect, post: number) => arcTrace(C, K, dir, A, r, post),
    body: (Q: V, r: Rect, post: number) => arcTrace(cB, Q, (-dir) as 1 | -1, A, r, post),
    R,
  };
}

/** The mean corner of a convex polygon clipped to a rectangle (Sutherland–Hodgman), or null if empty. */
function clipMean(poly: { x: number; y: number }[], r: Rect): V | null {
  let ps = poly;
  for (const [axis, bound, keepBelow] of [["x", r.x0, false], ["x", r.x1, true], ["y", r.y0, false], ["y", r.y1, true]] as const) {
    const inside = (p: { x: number; y: number }) => (keepBelow ? p[axis] <= bound : p[axis] >= bound), next: typeof ps = [];
    ps.forEach((p, i) => {
      const q = ps[(i + 1) % ps.length]!;
      if (inside(p)) next.push(p);
      if (inside(p) !== inside(q)) { const t = (bound - p[axis]) / (q[axis] - p[axis]); next.push({ x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) }); }
    });
    ps = next;
    if (!ps.length) return null;
  }
  return P(ps.reduce((s, p) => s + p.x, 0) / ps.length, ps.reduce((s, p) => s + p.y, 0) / ps.length);
}

type BoxObstacle = Extract<PathObstacle, { kind: "box" }>;
/** The obstacle's own frame: the plane turned by −rotDeg about the box's plan centre, where the box is
 * axis-aligned. Identity for an unturned box; null (fail closed) for a rotation that is not finite. */
function boxFrame(o: BoxObstacle): ((p: PathPose) => PathPose) | null {
  const deg = o.rotDeg ?? 0;
  if (!Number.isFinite(deg)) return null;
  if (deg === 0) return (p) => p;
  const t = mul(pt(deg), DEG_TO_RAD), c = cosI(t), s = sinI(t);
  const kx = pt((o.x[0] + o.x[1]) / 2), ky = pt((o.y[0] + o.y[1]) / 2);
  return (p) => {
    const dx = sub(p.x, kx), dy = sub(p.y, ky);
    return headed(add(kx, add(mul(c, dx), mul(s, dy))), add(ky, sub(mul(c, dy), mul(s, dx))), sub(p.h, t));
  };
}

/** Is a box obstacle surely apart from a layer at a pose? (separating axes: world x, y; body x, y) */
function apartAt(p: PathPose, l: VehicleLayer, o: BoxObstacle): boolean {
  const lr = layerRect(l), orr: Rect = { x0: o.x[0], x1: o.x[1], y0: o.y[0], y1: o.y[1] };
  const wc = corners(lr).map((b) => toWorld(p, b)), bc = corners(orr).map((w) => toBody(p, w));
  const sep = (vals: I[], lo: number, hi: number) => vals.every((v) => v[1] < lo) || vals.every((v) => v[0] > hi);
  return sep(wc.map((q) => q.x), orr.x0, orr.x1) || sep(wc.map((q) => q.y), orr.y0, orr.y1) || sep(bc.map((q) => q.x), lr.x0, lr.x1) || sep(bc.map((q) => q.y), lr.y0, lr.y1);
}

export function checkSweptPath(path: VehiclePath): PathResult {
  const { vehicle: veh } = path;
  const Rmin = minRadius(veh);
  let pose = startPose(path.start), at = 0, validTo = Infinity;
  let halt: PathResult["halt"];
  const segs: SegmentResult[] = [];
  const contacts: { obstacle: string; layer: string; at: number; grade: "exact" | "outer" }[] = [];
  const touchPossible: PathResult["touchPossible"][number][] = [];
  const best = new Map<string, { lower: number; upper: number; at: number }>();
  const tally = (id: string, lower: number, upper: number, uAt: number) => {
    const b = best.get(id) ?? { lower: Infinity, upper: Infinity, at: 0 };
    best.set(id, { lower: Math.min(b.lower, lower), upper: Math.min(b.upper, upper), at: upper < b.upper ? uAt : b.at });
  };
  const total = path.segments.reduce((s, g) => s + (g.kind === "straight" ? Math.abs(g.length) : g.radius * Math.abs(g.deg) * Math.PI / 180), 0);
  const frames = new Map<string, (p: PathPose) => PathPose>();
  for (const o of path.obstacles) if (o.kind === "box") {
    const f = boxFrame(o);
    if (f) frames.set(o.id, f);
    else for (const l of veh.layers) if (zMeets(l.z, o.z)) touchPossible.push({ obstacle: o.id, layer: l.id, segment: 0, from: 0 });
  }
  const bad = (g: PathSegment) => g.kind === "straight" ? !Number.isFinite(g.length) : !(g.radius > 0 && Number.isFinite(g.radius) && Number.isFinite(g.deg));
  const tandemBad = veh.tandem !== undefined && !(veh.tandem.spread > 0 && veh.tandem.spread < veh.wheelbase);
  // A path that starts overlapping something is blocked (or unresolved) before it moves. The traces
  // below assume the shapes start apart, so segment 0's pair carries the start's finding too: its
  // stored lower bound must not claim a clearance the start pose already lacks (path-witness.ts).
  const startHit = new Map<string, "sure" | "possible">();
  for (const o of path.obstacles) for (const l of veh.layers) {
    const frame = o.kind === "box" ? frames.get(o.id) : undefined;
    if (o.kind !== "box" || !frame || !zMeets(l.z, o.z)) continue;
    const pose = frame(startPose(path.start));
    if (apartAt(pose, l, o)) continue;
    const orr: Rect = { x0: o.x[0], x1: o.x[1], y0: o.y[0], y1: o.y[1] };
    const lr = layerRect(l), wc = corners(lr).map((b) => toWorld(pose, b));
    const bx: Rect = { x0: Math.max(orr.x0, Math.min(...wc.map((q) => q.x[0]))), x1: Math.min(orr.x1, Math.max(...wc.map((q) => q.x[1]))), y0: Math.max(orr.y0, Math.min(...wc.map((q) => q.y[0]))), y1: Math.min(orr.y1, Math.max(...wc.map((q) => q.y[1]))) };
    // Witnesses: a corner of one surely inside the other, or (two bars crossing) the centre of the
    // overlap of the layer's world box with the obstacle, surely inside both, or the mean of the
    // overlap polygon's corners (clipped in floats: only a candidate, tested in intervals).
    const centre = P((bx.x0 + bx.x1) / 2, (bx.y0 + bx.y1) / 2), mean = clipMean(wc.map((q) => ({ x: mid(q.x), y: mid(q.y) })), orr);
    const sure = wc.some((q) => surelyIn(q, orr)) || corners(orr).some((w) => surelyIn(toBody(pose, w), lr)) ||
      (bx.x0 < bx.x1 && bx.y0 < bx.y1 && surelyIn(centre, orr) && surelyIn(toBody(pose, centre), lr)) ||
      (mean !== null && surelyIn(mean, orr) && surelyIn(toBody(pose, mean), lr));
    tally(o.id, 0, sure ? 0 : Infinity, 0);
    startHit.set(`${o.id}\u0000${l.id}`, sure ? "sure" : "possible");
    if (sure) contacts.push({ obstacle: o.id, layer: l.id, at: 0, grade: o.grade ?? "exact" });
    else touchPossible.push({ obstacle: o.id, layer: l.id, segment: 0, from: 0 });
  }
  if (tandemBad) { halt = { reason: "path-invalid", segment: 0, detail: "tandem spread must be > 0 and < wheelbase" }; validTo = 0; }
  else for (const [i, seg] of path.segments.entries()) {
    if (bad(seg)) { halt = { reason: "path-invalid", segment: i }; validTo = at; break; }
    if (seg.kind === "arc") {
      const R = pt(seg.radius);
      if (R[1] < Rmin[0]) { halt = { reason: "steer-lock-exceeded", segment: i, detail: `radius ${seg.radius} < ${Rmin[0].toFixed(1)}` }; validTo = at; break; }
      if (R[0] < Rmin[1]) { halt = { reason: "steer-lock-unresolved", segment: i }; validTo = at; break; }
    }
    const m = motion(pose, seg), pairs: PairResult[] = [];
    for (const o of path.obstacles) {
      const frame = o.kind === "box" ? frames.get(o.id) : (p: PathPose) => p;
      if (!frame) continue; // a box with no finite frame: already touch-possible
      // In the obstacle's frame (identity unless it is turned) the box is axis-aligned.
      const fp = frame(pose), fm = fp === pose ? m : motion(fp, seg);
      for (const l of veh.layers) {
        if (!zMeets(l.z, o.z)) continue;
        const lr = layerRect(l), traces: Trace[] = [];
        if (o.kind === "post") traces.push(fm.body(toBody(fp, P(o.at[0], o.at[1])), lr, o.radius));
        else {
          const orr: Rect = { x0: o.x[0], x1: o.x[1], y0: o.y[0], y1: o.y[1] };
          for (const w of corners(orr)) traces.push(fm.body(toBody(fp, w), lr, 0));
          for (const b of corners(lr)) traces.push(fm.world(toWorld(fp, b), orr, 0));
        }
        let lower = Infinity, upper = Infinity, upperAt = at, cF: number | null = null;
        for (const t of traces) {
          lower = Math.min(lower, t.lower);
          if (t.upper < upper) { upper = t.upper; upperAt = at + t.upperF * m.length; }
          if (t.contactF !== null && (cF === null || t.contactF < cF)) cF = t.contactF;
        }
        const hit = i === 0 ? startHit.get(`${o.id}\u0000${l.id}`) : undefined;
        if (hit) lower = Math.min(lower, 0);
        if (hit === "sure") { upper = 0; upperAt = at; }
        const contactAtLen = hit === "sure" ? at : cF === null ? null : at + cF * m.length;
        pairs.push({ layer: l.id, obstacle: o.id, lower, upper, upperAt, contactAt: contactAtLen });
        if (hit === "sure") { /* recorded by the start check */ }
        else if (contactAtLen !== null) contacts.push({ obstacle: o.id, layer: l.id, at: contactAtLen, grade: o.grade ?? "exact" });
        else if (lower <= 0 && !hit) touchPossible.push({ obstacle: o.id, layer: l.id, segment: i, from: at });
        tally(o.id, lower, upper, upperAt);
      }
    }
    let offtracking: SegmentResult["offtracking"];
    if (seg.kind === "arc") {
      const R = seg.radius, W = veh.wheelbase, cBy = (seg.side === "left" ? 1 : -1) * R;
      const fa = Math.hypot(R, W);
      const rs = veh.layers.flatMap((l) => corners(layerRect(l)).map((q) => Math.hypot(mid(q.x), mid(q.y) - cBy)));
      const inner = Math.min(...veh.layers.map((l) => (l.x[0] <= 0 && l.x[1] >= 0 ? Math.max(0, Math.min(Math.abs(cBy - l.y[0]), Math.abs(cBy - l.y[1]))) : Infinity)), ...rs);
      const outer = Math.max(...rs);
      offtracking = { radius: R, frontAxle: fa, offtrack: fa - R, inner, outer, sweptWidth: outer - inner };
    }
    segs.push({ index: i, from: at, to: at + m.length, start: pose, end: m.end, pairs, ...(offtracking ? { offtracking } : {}) });
    pose = m.end; at += m.length;
    if (Math.max(width(pose.x), width(pose.y)) > DRIFT_MM) { halt = { reason: "pose-drift", segment: i }; validTo = at; break; }
  }
  if (validTo === Infinity) validTo = total;
  contacts.sort((a, b) => a.at - b.at);
  const exact = contacts.find((c) => c.grade === "exact" && c.at <= validTo) ?? null;
  const firstContact = exact ?? contacts.find((c) => c.at <= validTo) ?? null;
  const state = exact ? "blocked" : firstContact || touchPossible.length || halt ? "not-proven" : "clear";
  const clearance = path.obstacles.flatMap((o) => { const b = best.get(o.id); return b ? [{ obstacle: o.id, lower: b.lower, upper: b.upper, at: b.at, required: o.clearance ?? 0 }] : []; });
  return { state, length: total, validTo, ...(halt ? { halt } : {}), segments: segs, firstContact, touchPossible, clearance };
}
