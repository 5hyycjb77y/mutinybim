import { closestVector, p3, type Convex, type P3 } from "@permitzip/bim-lint";

// Local bindings: under Jest's vm context every Math.x / Number.x is a global-interceptor lookup.
// Bounds fold with min and max, not <, so a NaN still poisons them and −0 stays −0.
const { abs, min, max, cos, sin, hypot, PI } = Math;
const { EPSILON, isFinite: isFin } = Number;
const INF = Number.POSITIVE_INFINITY;

const RAD = PI / 180;
const BRACKET_DEG = 0.001;
const GAP_WIDTH_MM = 0.01;
const MAX_POSES = 4096;
const length = (a: P3) => hypot(a.x, a.y, a.z);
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
  const ap = a.points, bp = b.points;
  const nx = n.x, ny = n.y, nz = n.z;
  let low = INF, high = -INF;
  const ax = axis.x, ay = axis.y, az = axis.z;
  const axial = ax * nx + ay * ny + az * nz;
  for (let i = 0; i < ap.length; i++) {
    const p = ap[i]!;
    const px = p.x, py = p.y, pz = p.z;
    const d = px * nx + py * ny + pz * nz;
    const radial = d - (ax * px + ay * py + az * pz) * axial;
    const cx = ay * pz - az * py, cy = az * px - ax * pz, cz = ax * py - ay * px;
    low = min(low, d - max(0, radial) * h * h / 2 - abs(cx * nx + cy * ny + cz * nz) * h);
  }
  for (let i = 0; i < bp.length; i++) {
    const p = bp[i]!;
    high = max(high, p.x * nx + p.y * ny + p.z * nz);
  }
  return low - high;
}

/** Near a graze GJK can round a small gap to zero. Test both sets of
 * faces and every nonparallel edge pair, including after a zero overlap.
 * A separating axis still supplies a useful interval direction. */
function poseContact(a: Convex, b: Convex) {
  const ap = a.points, bp = b.points;
  let overlapMm = INF, separating: P3 | null = null;
  const test = (vx: number, vy: number, vz: number) => {
    const size = hypot(vx, vy, vz);
    if (!size) return;
    const inv = 1 / size;
    const nx = vx * inv, ny = vy * inv, nz = vz * inv;
    let a0 = INF, a1 = -INF, b0 = INF, b1 = -INF;
    for (let i = 0; i < ap.length; i++) {
      const p = ap[i]!;
      const d = p.x * nx + p.y * ny + p.z * nz;
      a0 = min(a0, d); a1 = max(a1, d);
    }
    for (let i = 0; i < bp.length; i++) {
      const p = bp[i]!;
      const d = p.x * nx + p.y * ny + p.z * nz;
      b0 = min(b0, d); b1 = max(b1, d);
    }
    const overlap = min(a1, b1) - max(a0, b0);
    if (overlap < overlapMm) {
      overlapMm = overlap;
      if (overlap < 0) separating = a0 > b1 ? p3(nx, ny, nz) : p3(-nx, -ny, -nz);
    }
  };
  const an = a.normals, bn = b.normals, ae = a.edges, be = b.edges;
  for (let i = 0; i < an.length; i++) { const n = an[i]!; test(n.x, n.y, n.z); }
  for (let i = 0; i < bn.length; i++) { const n = bn[i]!; test(n.x, n.y, n.z); }
  for (let i = 0; i < ae.length; i++) {
    const u = ae[i]!;
    for (let j = 0; j < be.length; j++) {
      const v = be[j]!;
      test(u.y * v.z - u.z * v.y, u.z * v.x - u.x * v.z, u.x * v.y - u.y * v.x);
    }
  }
  return { separating, overlapMm };
}

/** One convex pair, with A turning about a fixed world-space hinge. Traverse
 * in path order. A later disjoint pose cannot rule out an earlier brief hit.
 * Each discarded interval has a strictly positive lower bound. On a clear
 * path, also refine until the best measured gap and global floor agree to
 * GAP_WIDTH_MM. This precision never acts as a contact tolerance. */
export function sweepTurn(a: Convex, b: Convex, pivot: P3, axis: P3, fromDeg: number, toDeg: number): TurnResult {
  const unknown = (reason: string, travelDeg = 0): TurnResult => ({ state: "not-proven", reason, travelDeg });
  if (!(abs(length(axis)-1) < 1e-12) || !(max(abs(fromDeg), abs(toDeg)) <= 360_000))
    return unknown("invalid-turn-axis-or-angle");
  const px0 = pivot.x, py0 = pivot.y, pz0 = pivot.z;
  const shift = (p: P3) => p3(p.x - px0, p.y - py0, p.z - pz0);
  const points = a.points.map(shift);
  const fixed: Convex = { points: b.points.map(shift), normals: b.normals, edges: b.edges };
  const direction = toDeg < fromDeg ? -1 : 1;
  // A longer path repeats this same closed revolution.
  const end = abs(toDeg-fromDeg) > 360 ? fromDeg + direction*360 : toDeg;
  let magnitude = max(1, length(pivot));
  for (let i = 0; i < a.points.length; i++) magnitude = max(magnitude, length(a.points[i]!));
  for (let i = 0; i < b.points.length; i++) magnitude = max(magnitude, length(b.points[i]!));
  // Roundoff is uncertainty, not free space. Reduce angles before taking trig.
  const guard = 512 * EPSILON * magnitude;
  if (!isFin(guard)) return unknown("non-finite-turn-geometry");
  let poses = 0, upperMm = INF, atDeg = fromDeg, lowerMm = INF;
  let hit: { atDeg: number; overlapMm: number } | undefined;
  const ax = axis.x, ay = axis.y, az = axis.z;
  const an = a.normals, ae = a.edges;
  // Reusable rotated-body buffers: each sample pose is consumed before the next call.
  type MutP3 = { x: number; y: number; z: number };
  const rotPoints: MutP3[] = points.map(() => ({ x: 0, y: 0, z: 0 }));
  const rotNormals: MutP3[] = an.map(() => ({ x: 0, y: 0, z: 0 }));
  const rotEdges: MutP3[] = ae.map(() => ({ x: 0, y: 0, z: 0 }));
  const body: Convex = { points: rotPoints, normals: rotNormals, edges: rotEdges };
  const rotateList = (src: readonly P3[], dst: MutP3[], c: number, s: number, omc: number) => {
    for (let i = 0; i < src.length; i++) {
      const p = src[i]!, out = dst[i]!;
      const x = p.x, y = p.y, z = p.z;
      const vx = ay * z - az * y, vy = az * x - ax * z, vz = ax * y - ay * x;
      const k = (ax * x + ay * y + az * z) * omc;
      out.x = c * x + s * vx + k * ax;
      out.y = c * y + s * vy + k * ay;
      out.z = c * z + s * vz + k * az;
    }
  };
  function sample(deg: number) {
    poses++;
    const t = (deg % 360)*RAD;
    const c = deg % 180 === 0 ? (deg % 360 === 0 ? 1 : -1) : deg % 90 === 0 ? 0 : cos(t);
    const s = deg % 180 === 0 ? 0 : sin(t);
    const omc = 1 - c;
    rotateList(points, rotPoints, c, s, omc);
    rotateList(an, rotNormals, c, s, omc);
    rotateList(ae, rotEdges, c, s, omc);
    const v = closestVector(body, fixed), d = length(v);
    let n = d > 0 ? scale(v, 1/d) : null;
    if (n && intervalGap(body, fixed, axis, n, 0) > guard) {
      if (d + guard < upperMm) { upperMm = d + guard; atDeg = deg; }
    } else {
      const { separating, overlapMm } = poseContact(body, fixed);
      n = separating;
      // At arbitrary angles a nominal zero can be a rounded near miss.
      // Keep it unresolved unless a neighbouring pose proves penetration.
      if (isFin(overlapMm) && (overlapMm > guard || (overlapMm === 0 && deg % 90 === 0)) &&
          (!hit || direction*(deg-hit.atDeg) < 0)) hit = { atDeg: deg, overlapMm };
    }
    return n;
  }
  function visit(start: number, stop: number, depth: number): TurnResult | undefined {
    const travel = abs(start-fromDeg);
    if (hit && abs(hit.atDeg-start) <= BRACKET_DEG)
      return { state: "blocked", ...hit, loDeg: min(start, hit.atDeg), hiDeg: max(start, hit.atDeg) };
    if (poses >= MAX_POSES) return unknown("turn-step-budget", travel);
    const mid = start + (stop-start)/2;
    const n = sample(mid);
    const h = max(abs(mid-start), abs(stop-mid))*RAD;
    const floor = n ? intervalGap(body, fixed, axis, n, h) - guard : -INF;
    if (floor > 0 && (hit || floor >= upperMm-GAP_WIDTH_MM)) {
      lowerMm = min(lowerMm, floor);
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
