import { closestVector, p3, type Convex, type P3 } from "./convex";

const RAD = Math.PI / 180;
const BRACKET_DEG = 0.001;
const GAP_WIDTH_MM = 0.01;
const MAX_POSES = 4096;
const dot = (a: P3, b: P3) => a.x*b.x + a.y*b.y + a.z*b.z;
const cross = (a: P3, b: P3) => p3(a.y*b.z-a.z*b.y, a.z*b.x-a.x*b.z, a.x*b.y-a.y*b.x);
const length = (a: P3) => Math.hypot(a.x, a.y, a.z);
const scale = (a: P3, k: number) => p3(a.x*k, a.y*k, a.z*k);

type TurnResult =
  | { state: "clear"; lowerMm: number; upperMm: number; atDeg: number }
  | { state: "blocked"; loDeg: number; hiDeg: number; atDeg: number; overlapMm: number }
  | { state: "not-proven"; reason: string; travelDeg: number };

/** A fixed separating plane for the ENTIRE interval. Relative to the midpoint,
 * the projection of a rotating vertex changes by A(cos t − 1) + B sin t.
 * For |t| ≤ h this is at least −max(A,0) h²/2 − |B| h. The bound holds
 * for every convex combination of vertices, even if the closest feature
 * changes. The GJK direction is only a hint for choosing the plane. */
function intervalGap(a: Convex, b: Convex, axis: P3, n: P3, h: number) {
  const axial = dot(axis, n);
  let low = Infinity, high = -Infinity;
  for (const p of a.points) {
    const d = dot(p, n), radial = d - dot(axis, p)*axial;
    low = Math.min(low, d - Math.max(0, radial)*h*h/2 - Math.abs(dot(cross(axis, p), n))*h);
  }
  for (const p of b.points) high = Math.max(high, dot(p, n));
  return low - high;
}

/** Near a graze GJK can round a small gap to zero. Test both sets of
 * faces and every nonparallel edge pair, including after a zero overlap.
 * A separating axis still supplies a useful interval direction. */
function poseContact(a: Convex, b: Convex) {
  let overlapMm = Infinity, separating: P3 | null = null;
  const test = (v: P3) => {
    const size = length(v);
    if (!size) return;
    const n = scale(v, 1/size);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const p of a.points) { const d = dot(p, n); a0 = Math.min(a0, d); a1 = Math.max(a1, d); }
    for (const p of b.points) { const d = dot(p, n); b0 = Math.min(b0, d); b1 = Math.max(b1, d); }
    const overlap = Math.min(a1, b1) - Math.max(a0, b0);
    if (overlap < overlapMm) {
      overlapMm = overlap;
      if (overlap < 0) separating = a0 > b1 ? n : scale(n, -1);
    }
  };
  for (const n of a.normals) test(n);
  for (const n of b.normals) test(n);
  for (const u of a.edges) for (const v of b.edges) test(cross(u, v));
  return { separating, overlapMm };
}

/** One convex pair, with A turning about a fixed world-space hinge. Traverse
 * in path order. A later disjoint pose cannot rule out an earlier brief hit.
 * Each discarded interval has a strictly positive lower bound. On a clear
 * path, also refine until the best measured gap and global floor agree to
 * GAP_WIDTH_MM. This precision never acts as a contact tolerance. */
export function sweepTurn(a: Convex, b: Convex, pivot: P3, axis: P3, fromDeg: number, toDeg: number): TurnResult {
  const unknown = (reason: string, travelDeg = 0): TurnResult => ({ state: "not-proven", reason, travelDeg });
  if (!(Math.abs(length(axis)-1) < 1e-12) || !(Math.max(Math.abs(fromDeg), Math.abs(toDeg)) <= 360_000))
    return unknown("invalid-turn-axis-or-angle");
  const shift = (p: P3) => p3(p.x-pivot.x, p.y-pivot.y, p.z-pivot.z);
  const points = a.points.map(shift);
  const fixed = { ...b, points: b.points.map(shift) };
  const direction = toDeg < fromDeg ? -1 : 1;
  // A longer path repeats this same closed revolution.
  const end = Math.abs(toDeg-fromDeg) > 360 ? fromDeg + direction*360 : toDeg;
  let magnitude = Math.max(1, length(pivot));
  for (const p of [...a.points, ...b.points]) magnitude = Math.max(magnitude, length(p));
  // Roundoff is uncertainty, not free space. Reduce angles before taking trig.
  const guard = 512 * Number.EPSILON * magnitude;
  if (!Number.isFinite(guard)) return unknown("non-finite-turn-geometry");
  let poses = 0, upperMm = Infinity, atDeg = fromDeg, lowerMm = Infinity;
  let hit: { atDeg: number; overlapMm: number } | undefined;
  function sample(deg: number) {
    poses++;
    const t = (deg % 360)*RAD;
    const c = deg % 180 === 0 ? (deg % 360 === 0 ? 1 : -1) : deg % 90 === 0 ? 0 : Math.cos(t);
    const s = deg % 180 === 0 ? 0 : Math.sin(t);
    const rotate = (p: P3) => {
      const v = cross(axis, p), k = dot(axis, p)*(1-c);
      return p3(c*p.x + s*v.x + k*axis.x, c*p.y + s*v.y + k*axis.y, c*p.z + s*v.z + k*axis.z);
    };
    const body = { points: points.map(rotate), normals: a.normals.map(rotate), edges: a.edges.map(rotate) };
    const v = closestVector(body, fixed), d = length(v);
    let n = d > 0 ? scale(v, 1/d) : null;
    if (n && intervalGap(body, fixed, axis, n, 0) > guard) {
      if (d + guard < upperMm) { upperMm = d + guard; atDeg = deg; }
    } else {
      const { separating, overlapMm } = poseContact(body, fixed);
      n = separating;
      // At arbitrary angles a nominal zero can be a rounded near miss.
      // Keep it unresolved unless a neighbouring pose proves penetration.
      if (Number.isFinite(overlapMm) && (overlapMm > guard || (overlapMm === 0 && deg % 90 === 0)) &&
          (!hit || direction*(deg-hit.atDeg) < 0)) hit = { atDeg: deg, overlapMm };
    }
    return { body, n };
  }
  function visit(start: number, stop: number, depth: number): TurnResult | undefined {
    const travel = Math.abs(start-fromDeg);
    if (hit && Math.abs(hit.atDeg-start) <= BRACKET_DEG)
      return { state: "blocked", ...hit, loDeg: Math.min(start, hit.atDeg), hiDeg: Math.max(start, hit.atDeg) };
    if (poses >= MAX_POSES) return unknown("turn-step-budget", travel);
    const mid = start + (stop-start)/2;
    const { body, n } = sample(mid);
    const h = Math.max(Math.abs(mid-start), Math.abs(stop-mid))*RAD;
    const floor = n ? intervalGap(body, fixed, axis, n, h) - guard : -Infinity;
    if (floor > 0 && (hit || floor >= upperMm-GAP_WIDTH_MM)) {
      lowerMm = Math.min(lowerMm, floor);
      return;
    }
    if (depth >= 44 || mid === start || mid === stop) return unknown("grazing-or-numerically-unresolved", travel);
    return visit(start, mid, depth+1) ?? visit(mid, stop, depth+1);
  }
  sample(fromDeg);
  if (end !== fromDeg) sample(end);
  const result = visit(fromDeg, end, 0);
  return result ?? { state: "clear", lowerMm, upperMm, atDeg };
}
