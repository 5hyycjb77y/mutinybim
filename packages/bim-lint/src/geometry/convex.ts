/**
 * Convex solids and the two exact tests the clash rules need.
 *
 * Every body the lint reads is a union of convex pieces: a straight run is
 * one oriented box (or a sampled round), a fitting is one piece per port, a
 * part is one piece per feature box, and a linked element is an upright
 * prism over its plan hull. A piece keeps its points, its face normals and
 * its edge directions, which is everything both tests use:
 *
 * - `penetration` is the separating-axis test. For two convex polyhedra the
 *   smallest overlap over the face normals of both and the cross products of
 *   their edge directions is the exact penetration depth; a positive gap on
 *   any axis means they don't touch.
 * - `distance` is GJK on the same points, the exact gap between two
 *   separated pieces (the separating-axis gap is only a lower bound at
 *   corners).
 *
 * Millimetres, world frame (plan x/y, z above project zero).
 */

export interface P3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Convex {
  readonly points: readonly P3[];
  /** Unit face normals (one per distinct face direction is enough). */
  readonly normals: readonly P3[];
  /** Unit edge directions. */
  readonly edges: readonly P3[];
}

export interface Aabb {
  readonly min: P3;
  readonly max: P3;
}

// Local bindings: under Jest's vm context every Math.x / Number.x is a global-interceptor lookup.
const { abs, min, max, sqrt, hypot } = Math;
const INF = Number.POSITIVE_INFINITY;

export const p3 = (x: number, y: number, z: number): P3 => ({ x, y, z });
const sub = (a: P3, b: P3): P3 => p3(a.x - b.x, a.y - b.y, a.z - b.z);
const scale = (a: P3, k: number): P3 => p3(a.x * k, a.y * k, a.z * k);
const dot = (a: P3, b: P3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: P3, b: P3): P3 => p3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const len = (a: P3): number => hypot(a.x, a.y, a.z);

function unit(a: P3): P3 | null {
  const l = len(a);
  return l > 1e-9 ? scale(a, 1 / l) : null;
}

/** Adds a direction unless it (or its opposite) is already there. */
function addDirection(list: P3[], d: P3 | null): void {
  if (!d) return;
  for (const e of list) if (abs(abs(dot(e, d)) - 1) < 1e-9) return;
  list.push(d);
}

/**
 * A loft between two rings with the same number of points (a box is two
 * four-point rings, a round sixteen): the caps, the side quads, the ring
 * edges and the lengthwise edges. For long, slightly tapered plates even
 * nearly parallel sides may separate the solids. Keep all their directions
 * when requested, without changing the clash engine's usual deduplication.
 */
export function loftConvex(r0: readonly P3[], r1: readonly P3[], options?: { preserveDirections: boolean }): Convex {
  const include = options?.preserveDirections ? (list: P3[], d: P3 | null) => { if (d) list.push(d); } : addDirection;
  const n = r0.length;
  const normals: P3[] = [];
  const edges: P3[] = [];
  if (n >= 3) {
    include(normals, unit(cross(sub(r0[1] as P3, r0[0] as P3), sub(r0[2] as P3, r0[0] as P3))));
    include(normals, unit(cross(sub(r1[1] as P3, r1[0] as P3), sub(r1[2] as P3, r1[0] as P3))));
  }
  for (let i = 0; i < n; i++) {
    const a0 = r0[i] as P3;
    const b0 = r0[(i + 1) % n] as P3;
    const a1 = r1[i] as P3;
    const b1 = r1[(i + 1) % n] as P3;
    const e0 = sub(b0, a0);
    const along = sub(a1, a0);
    include(normals, unit(cross(e0, along)) ?? unit(cross(sub(b1, a1), sub(b1, b0))));
    include(edges, unit(e0));
    include(edges, unit(sub(b1, a1)));
    include(edges, unit(along));
  }
  return { points: [...r0, ...r1], normals, edges };
}

/**
 * A convex hull given as triangles (a modeled part's convex piece, already
 * placed): its corners, its face directions, and the directions of its real
 * edges (an edge between two triangles of one flat face is not an edge).
 */
export function hullConvex(points: readonly P3[], indices: ArrayLike<number>): Convex {
  const normals: P3[] = [];
  const edges: P3[] = [];
  const near = (list: P3[], d: P3 | null) => {
    if (!d) return;
    for (const e of list) if (Math.abs(Math.abs(dot(e, d)) - 1) < 1e-6) return;
    list.push(d);
  };
  const triNormal: Array<P3 | null> = [];
  const byEdge = new Map<string, number[]>();
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const ia = indices[t] ?? 0;
    const ib = indices[t + 1] ?? 0;
    const ic = indices[t + 2] ?? 0;
    const a = points[ia];
    const b = points[ib];
    const c = points[ic];
    if (!a || !b || !c) continue;
    const n = unit(cross(sub(b, a), sub(c, a)));
    const ti = triNormal.length;
    triNormal.push(n);
    near(normals, n);
    for (const [p, q] of [[ia, ib], [ib, ic], [ic, ia]] as const) {
      const key = p < q ? `${p},${q}` : `${q},${p}`;
      const list = byEdge.get(key) ?? [];
      list.push(ti);
      byEdge.set(key, list);
    }
  }
  for (const [key, tris] of byEdge) {
    const [na, nb] = [triNormal[tris[0] ?? -1], triNormal[tris[1] ?? -1]];
    if (na && nb && dot(na, nb) > 1 - 1e-6) continue;
    const [p, q] = key.split(",").map(Number) as [number, number];
    const a = points[p];
    const b = points[q];
    if (a && b) near(edges, unit(sub(b, a)));
  }
  return { points, normals, edges };
}

/** An upright prism over a convex plan outline (counter-clockwise or not), from z0 to z1. */
export function prismConvex(outline: ReadonlyArray<{ readonly x: number; readonly y: number }>, z0: number, z1: number): Convex {
  return loftConvex(
    outline.map((q) => p3(q.x, q.y, z0)),
    outline.map((q) => p3(q.x, q.y, z1)),
  );
}

export function boxConvex(b: Aabb): Convex {
  const { min, max } = b;
  return prismConvex(
    [
      { x: min.x, y: min.y },
      { x: max.x, y: min.y },
      { x: max.x, y: max.y },
      { x: min.x, y: max.y },
    ],
    min.z,
    max.z,
  );
}

export function aabbOfPoints(points: readonly P3[]): Aabb {
  let x0 = INF, y0 = INF, z0 = INF, x1 = -INF, y1 = -INF, z1 = -INF;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.z < z0) z0 = p.z;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
    if (p.z > z1) z1 = p.z;
  }
  return { min: p3(x0, y0, z0), max: p3(x1, y1, z1) };
}

/**
 * Where the vertical line through plan point (x, y) passes through a convex
 * piece: the lowest and highest z inside it, or null when the line misses.
 * A convex piece is the intersection of the slabs between its two support
 * planes along each face direction, so its face normals are all it takes
 * (pieces built by `loftConvex`, `prismConvex`, `boxConvex` and `hullConvex`
 * keep every face direction). Used to read a deck's top, a beam's underside
 * or a guard's top at a point without building a mesh.
 */
export function verticalSpan(piece: Convex, x: number, y: number, eps = 1e-6): { readonly lo: number; readonly hi: number } | null {
  if (piece.points.length === 0) return null;
  let lo = -Infinity;
  let hi = Infinity;
  for (const n of piece.normals) {
    let min = Infinity;
    let max = -Infinity;
    for (const p of piece.points) {
      const d = n.x * p.x + n.y * p.y + n.z * p.z;
      if (d < min) min = d;
      if (d > max) max = d;
    }
    const c = n.x * x + n.y * y;
    if (Math.abs(n.z) < 1e-9) {
      if (c < min - eps || c > max + eps) return null;
      continue;
    }
    const a = (min - c) / n.z;
    const b = (max - c) / n.z;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
    if (lo > hi + eps) return null;
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    // No face leans out of the vertical: the piece is flat in plan. Read its height from its points.
    lo = Infinity;
    hi = -Infinity;
    for (const p of piece.points) {
      if (p.z < lo) lo = p.z;
      if (p.z > hi) hi = p.z;
    }
  }
  return { lo, hi: Math.max(lo, hi) };
}

export function unionAabb(a: Aabb, b: Aabb): Aabb {
  return { min: p3(min(a.min.x, b.min.x), min(a.min.y, b.min.y), min(a.min.z, b.min.z)), max: p3(max(a.max.x, b.max.x), max(a.max.y, b.max.y), max(a.max.z, b.max.z)) };
}

export function growAabb(a: Aabb, by: number): Aabb {
  return { min: p3(a.min.x - by, a.min.y - by, a.min.z - by), max: p3(a.max.x + by, a.max.y + by, a.max.z + by) };
}

export function aabbOverlap(a: Aabb, b: Aabb): boolean {
  return a.min.x <= b.max.x && a.max.x >= b.min.x && a.min.y <= b.max.y && a.max.y >= b.min.y && a.min.z <= b.max.z && a.max.z >= b.min.z;
}

/** Centre of the box two boxes share (or the midpoint between them when they don't). */
export function sharedCentre(a: Aabb, b: Aabb): P3 {
  return p3(
    (max(a.min.x, b.min.x) + min(a.max.x, b.max.x)) / 2,
    (max(a.min.y, b.min.y) + min(a.max.y, b.max.y)) / 2,
    (max(a.min.z, b.min.z) + min(a.max.z, b.max.z)) / 2,
  );
}

/**
 * Separating-axis test. Positive: the pieces overlap by that much along the
 * shallowest axis (the exact penetration depth). Zero or negative: they
 * don't overlap; the magnitude is a lower bound on the gap.
 */
export function penetration(a: Convex, b: Convex): number {
  // Same arithmetic as projecting with `dot` and normalising with `unit(cross(…))`, without allocating per axis.
  const ap = a.points;
  const bp = b.points;
  const an = a.normals;
  const bn = b.normals;
  const ae = a.edges;
  const be = b.edges;
  let least = INF;
  for (let i = 0; i < an.length; i++) {
    const n = an[i]!;
    const overlap = axisOverlap(ap, bp, n.x, n.y, n.z);
    if (overlap < least) least = overlap;
    if (!(overlap > 0)) return least;
  }
  for (let i = 0; i < bn.length; i++) {
    const n = bn[i]!;
    const overlap = axisOverlap(ap, bp, n.x, n.y, n.z);
    if (overlap < least) least = overlap;
    if (!(overlap > 0)) return least;
  }
  for (let i = 0; i < ae.length; i++) {
    const ea = ae[i]!;
    for (let j = 0; j < be.length; j++) {
      const eb = be[j]!;
      let cx = ea.y * eb.z - ea.z * eb.y;
      let cy = ea.z * eb.x - ea.x * eb.z;
      let cz = ea.x * eb.y - ea.y * eb.x;
      let l = hypot(cx, cy, cz);
      // Near parallel or antiparallel, direct products nearly cancel.
      // (a + b) × (b - a) = 2(a × b) uses a small vector instead, so
      // normalizing keeps the axis perpendicular even along long edges.
      if (l > 0 && l < 1e-4) {
        const sx = ea.x + eb.x, sy = ea.y + eb.y, sz = ea.z + eb.z;
        const dx = eb.x - ea.x, dy = eb.y - ea.y, dz = eb.z - ea.z;
        cx = sy * dz - sz * dy;
        cy = sz * dx - sx * dz;
        cz = sx * dy - sy * dx;
        l = hypot(cx, cy, cz);
      }
      if (!(l > 2 * Number.EPSILON)) continue;
      const k = 1 / l;
      const overlap = axisOverlap(ap, bp, cx * k, cy * k, cz * k);
      if (overlap < least) least = overlap;
      if (!(overlap > 0)) return least;
    }
  }
  return least;
}

/** How far two point sets' projections on an axis overlap (negative: the gap between them). */
function axisOverlap(ap: readonly P3[], bp: readonly P3[], x: number, y: number, z: number): number {
  let a0 = INF;
  let a1 = -INF;
  for (let i = 0; i < ap.length; i++) {
    const p = ap[i]!;
    const d = p.x * x + p.y * y + p.z * z;
    if (d < a0) a0 = d;
    if (d > a1) a1 = d;
  }
  let b0 = INF;
  let b1 = -INF;
  for (let i = 0; i < bp.length; i++) {
    const p = bp[i]!;
    const d = p.x * x + p.y * y + p.z * z;
    if (d < b0) b0 = d;
    if (d > b1) b1 = d;
  }
  return min(a1, b1) - max(a0, b0);
}

// ---------------------------------------------------------------------------
// GJK distance (Ericson, Real-Time Collision Detection §9.5, closest point on
// the simplex by its Voronoi regions).

function support(points: readonly P3[], dx: number, dy: number, dz: number): P3 {
  let best = points[0] as P3;
  let bestDot = best.x * dx + best.y * dy + best.z * dz;
  for (let i = 1; i < points.length; i++) {
    const p = points[i] as P3;
    const v = p.x * dx + p.y * dy + p.z * dz;
    if (v > bestDot) {
      bestDot = v;
      best = p;
    }
  }
  return best;
}

interface ClosestMut {
  px: number; py: number; pz: number;
  n: number;
  k0: P3; k1: P3; k2: P3;
}

function closestOnSegment(a: P3, b: P3, out: ClosestMut): void {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const ab2 = abx * abx + aby * aby + abz * abz;
  const t = -(a.x * abx + a.y * aby + a.z * abz) / max(ab2, 1e-18);
  if (t <= 0) { out.px = a.x; out.py = a.y; out.pz = a.z; out.n = 1; out.k0 = a; return; }
  if (t >= 1) { out.px = b.x; out.py = b.y; out.pz = b.z; out.n = 1; out.k0 = b; return; }
  out.px = a.x + abx * t; out.py = a.y + aby * t; out.pz = a.z + abz * t;
  out.n = 2; out.k0 = a; out.k1 = b;
}

function closestOnTriangle(a: P3, b: P3, c: P3, out: ClosestMut): void {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const acx = c.x - a.x, acy = c.y - a.y, acz = c.z - a.z;
  const apx = -a.x, apy = -a.y, apz = -a.z;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) { out.px = a.x; out.py = a.y; out.pz = a.z; out.n = 1; out.k0 = a; return; }
  const bpx = -b.x, bpy = -b.y, bpz = -b.z;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { out.px = b.x; out.py = b.y; out.pz = b.z; out.n = 1; out.k0 = b; return; }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    out.px = a.x + abx * v; out.py = a.y + aby * v; out.pz = a.z + abz * v;
    out.n = 2; out.k0 = a; out.k1 = b; return;
  }
  const cpx = -c.x, cpy = -c.y, cpz = -c.z;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) { out.px = c.x; out.py = c.y; out.pz = c.z; out.n = 1; out.k0 = c; return; }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    out.px = a.x + acx * w; out.py = a.y + acy * w; out.pz = a.z + acz * w;
    out.n = 2; out.k0 = a; out.k1 = c; return;
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    out.px = b.x + (c.x - b.x) * w; out.py = b.y + (c.y - b.y) * w; out.pz = b.z + (c.z - b.z) * w;
    out.n = 2; out.k0 = b; out.k1 = c; return;
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  out.px = a.x + (abx * v + acx * w);
  out.py = a.y + (aby * v + acy * w);
  out.pz = a.z + (abz * v + acz * w);
  out.n = 3; out.k0 = a; out.k1 = b; out.k2 = c;
}

function faceOutside(p: P3, q: P3, r: P3, s: P3): boolean {
  const qpx = q.x - p.x, qpy = q.y - p.y, qpz = q.z - p.z;
  const rpx = r.x - p.x, rpy = r.y - p.y, rpz = r.z - p.z;
  const nx = qpy * rpz - qpz * rpy;
  const ny = qpz * rpx - qpx * rpz;
  const nz = qpx * rpy - qpy * rpx;
  const sp = -p.x * nx - p.y * ny - p.z * nz;
  const ss = (s.x - p.x) * nx + (s.y - p.y) * ny + (s.z - p.z) * nz;
  return sp * ss < 0;
}

function closestOnTetra(a: P3, b: P3, c: P3, d: P3, out: ClosestMut, tmp: ClosestMut): boolean {
  let found = false;
  let bestD = INF;
  const check = (p: P3, q: P3, r: P3, s: P3) => {
    if (!faceOutside(p, q, r, s)) return;
    closestOnTriangle(p, q, r, tmp);
    const dd = tmp.px * tmp.px + tmp.py * tmp.py + tmp.pz * tmp.pz;
    if (dd < bestD) {
      bestD = dd;
      found = true;
      out.px = tmp.px; out.py = tmp.py; out.pz = tmp.pz;
      out.n = tmp.n; out.k0 = tmp.k0; out.k1 = tmp.k1; out.k2 = tmp.k2;
    }
  };
  check(a, b, c, d);
  check(a, c, d, b);
  check(a, d, b, c);
  check(b, d, c, a);
  return found; // false: the origin is inside
}

/** Closest simplex point (A minus B). A candidate separating direction, never
 * in itself a certified lower bound when the iteration stops early. */
export function closestVector(a: Convex, b: Convex): P3 {
  const ap = a.points, bp = b.points;
  const minkowski = (dx: number, dy: number, dz: number): P3 => {
    const sa = support(ap, dx, dy, dz);
    const sb = support(bp, -dx, -dy, -dz);
    return p3(sa.x - sb.x, sa.y - sb.y, sa.z - sb.z);
  };
  let s0 = minkowski(1, 0, 0);
  let s1 = s0, s2 = s0;
  let size = 1;
  let vx = s0.x, vy = s0.y, vz = s0.z;
  const cl: ClosestMut = { px: 0, py: 0, pz: 0, n: 0, k0: s0, k1: s0, k2: s0 };
  const tmp: ClosestMut = { px: 0, py: 0, pz: 0, n: 0, k0: s0, k1: s0, k2: s0 };
  for (let iter = 0; iter < 64; iter++) {
    const vv = vx * vx + vy * vy + vz * vz;
    if (vv < 1e-12) return p3(0, 0, 0);
    const w = minkowski(-vx, -vy, -vz);
    if (vv - (vx * w.x + vy * w.y + vz * w.z) <= 1e-9 * vv + 1e-9) return p3(vx, vy, vz);
    if (size === 1) closestOnSegment(s0, w, cl);
    else if (size === 2) closestOnTriangle(s0, s1, w, cl);
    else if (!closestOnTetra(s0, s1, s2, w, cl, tmp)) return p3(0, 0, 0);
    const next2 = cl.px * cl.px + cl.py * cl.py + cl.pz * cl.pz;
    if (next2 >= vv - 1e-12) return next2 < vv ? p3(cl.px, cl.py, cl.pz) : p3(vx, vy, vz);
    vx = cl.px; vy = cl.py; vz = cl.pz;
    size = cl.n;
    s0 = cl.k0; s1 = cl.k1; s2 = cl.k2;
  }
  return p3(vx, vy, vz);
}

/** Euclidean distance estimate between two convex pieces, zero at contact. */
export function distance(a: Convex, b: Convex): number {
  const v = closestVector(a, b);
  return sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

export type PairMeasure = { readonly kind: "overlap"; readonly depthMm: number } | { readonly kind: "gap"; readonly gapMm: number };

/**
 * The closest two bodies (each a union of convex pieces) come: the deepest
 * overlap of any two pieces, else the smallest gap. Gaps wider than
 * `farMm` are not measured exactly (only "farther than that").
 */
export function measurePair(a: readonly Convex[], b: readonly Convex[], farMm: number): PairMeasure {
  let deepest = 0;
  let nearest = INF;
  for (let i = 0; i < a.length; i++) {
    const pa = a[i]!;
    for (let j = 0; j < b.length; j++) {
      const pb = b[j]!;
      const s = penetration(pa, pb);
      if (s > 0) {
        if (s > deepest) deepest = s;
        continue;
      }
      if (deepest > 0 || -s >= farMm || -s >= nearest) continue;
      const d = distance(pa, pb);
      if (d < nearest) nearest = d;
    }
  }
  if (deepest > 0) return { kind: "overlap", depthMm: deepest };
  return { kind: "gap", gapMm: nearest };
}

/** Closed distance interval (mm from the start) in which translating a solid touches
 * another convex solid. Fixed orientation only: the projection on each separating
 * axis moves linearly. Intersect those intervals, including contact at either end.
 * The caller supplies valid convex solids and a unit translation direction. */
export function slideContactInterval(a: Convex, b: Convex, d: P3, stroke: number): [number, number] | null {
  let lo = 0, hi = stroke;
  const ap = a.points, bp = b.points;
  // Shift the common origin before projection (models can have large site coordinates).
  const origin = ap[0]!;
  const ox = origin.x, oy = origin.y, oz = origin.z;
  const dx = d.x, dy = d.y, dz = d.z;
  const on = (nx: number, ny: number, nz: number): boolean => {
    const l = hypot(nx, ny, nz);
    if (l === 0) return true;
    const ax = nx / l, ay = ny / l, az = nz / l;
    // min and max as before (not <): NaN and −0 fold exactly as they always have.
    let amin = INF, amax = -INF;
    for (let i = 0; i < ap.length; i++) {
      const p = ap[i]!;
      const val = (p.x - ox) * ax + (p.y - oy) * ay + (p.z - oz) * az;
      amin = min(amin, val); amax = max(amax, val);
    }
    let bmin = INF, bmax = -INF;
    for (let i = 0; i < bp.length; i++) {
      const p = bp[i]!;
      const val = (p.x - ox) * ax + (p.y - oy) * ay + (p.z - oz) * az;
      bmin = min(bmin, val); bmax = max(bmax, val);
    }
    const v = dx * ax + dy * ay + dz * az;
    if (v === 0) return amax >= bmin && bmax >= amin;
    const u = (bmin - amax) / v, w = (bmax - amin) / v;
    lo = max(lo, min(u, w));
    hi = min(hi, max(u, w));
    return lo <= hi;
  };
  const an = a.normals, bn = b.normals, ae = a.edges, be = b.edges;
  for (let i = 0; i < an.length; i++) { const n = an[i]!; if (!on(n.x, n.y, n.z)) return null; }
  for (let i = 0; i < bn.length; i++) { const n = bn[i]!; if (!on(n.x, n.y, n.z)) return null; }
  for (let i = 0; i < ae.length; i++) {
    const u = ae[i]!;
    for (let j = 0; j < be.length; j++) {
      const v = be[j]!;
      if (!on(u.y * v.z - u.z * v.y, u.z * v.x - u.x * v.z, u.x * v.y - u.y * v.x)) return null;
    }
  }
  return [lo, hi];
}
