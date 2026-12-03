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
  /** Unit edge directions, deduplicated. */
  readonly edges: readonly P3[];
}

export interface Aabb {
  readonly min: P3;
  readonly max: P3;
}

export const p3 = (x: number, y: number, z: number): P3 => ({ x, y, z });
const sub = (a: P3, b: P3): P3 => p3(a.x - b.x, a.y - b.y, a.z - b.z);
const scale = (a: P3, k: number): P3 => p3(a.x * k, a.y * k, a.z * k);
const dot = (a: P3, b: P3): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: P3, b: P3): P3 => p3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
const len = (a: P3): number => Math.hypot(a.x, a.y, a.z);

function unit(a: P3): P3 | null {
  const l = len(a);
  return l > 1e-9 ? scale(a, 1 / l) : null;
}

/** Adds a direction unless it (or its opposite) is already there. */
function addDirection(list: P3[], d: P3 | null): void {
  if (!d) return;
  for (const e of list) if (Math.abs(Math.abs(dot(e, d)) - 1) < 1e-9) return;
  list.push(d);
}

/**
 * A loft between two rings with the same number of points (a box is two
 * four-point rings, a round sixteen): the caps, the side quads, the ring
 * edges and the lengthwise edges.
 */
export function loftConvex(r0: readonly P3[], r1: readonly P3[]): Convex {
  const n = r0.length;
  const normals: P3[] = [];
  const edges: P3[] = [];
  if (n >= 3) {
    addDirection(normals, unit(cross(sub(r0[1] as P3, r0[0] as P3), sub(r0[2] as P3, r0[0] as P3))));
    addDirection(normals, unit(cross(sub(r1[1] as P3, r1[0] as P3), sub(r1[2] as P3, r1[0] as P3))));
  }
  for (let i = 0; i < n; i++) {
    const a0 = r0[i] as P3;
    const b0 = r0[(i + 1) % n] as P3;
    const a1 = r1[i] as P3;
    const b1 = r1[(i + 1) % n] as P3;
    const e0 = sub(b0, a0);
    const along = sub(a1, a0);
    addDirection(normals, unit(cross(e0, along)) ?? unit(cross(sub(b1, a1), sub(b1, b0))));
    addDirection(edges, unit(e0));
    addDirection(edges, unit(sub(b1, a1)));
    addDirection(edges, unit(along));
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
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const p of points) {
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.z < z0) z0 = p.z;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
    if (p.z > z1) z1 = p.z;
  }
  return { min: p3(x0, y0, z0), max: p3(x1, y1, z1) };
}

export function unionAabb(a: Aabb, b: Aabb): Aabb {
  return { min: p3(Math.min(a.min.x, b.min.x), Math.min(a.min.y, b.min.y), Math.min(a.min.z, b.min.z)), max: p3(Math.max(a.max.x, b.max.x), Math.max(a.max.y, b.max.y), Math.max(a.max.z, b.max.z)) };
}

export function growAabb(a: Aabb, by: number): Aabb {
  return { min: p3(a.min.x - by, a.min.y - by, a.min.z - by), max: p3(a.max.x + by, a.max.y + by, a.max.z + by) };
}

export function aabbOverlap(a: Aabb, b: Aabb): boolean {
  return a.min.x <= b.max.x && a.max.x >= b.min.x && a.min.y <= b.max.y && a.max.y >= b.min.y && a.min.z <= b.max.z && a.max.z >= b.min.z;
}

/** Centre of the box two boxes share (or the midpoint between them when they don't). */
export function sharedCentre(a: Aabb, b: Aabb): P3 {
  const mid = (lo0: number, hi0: number, lo1: number, hi1: number) => (Math.max(lo0, lo1) + Math.min(hi0, hi1)) / 2;
  return p3(mid(a.min.x, a.max.x, b.min.x, b.max.x), mid(a.min.y, a.max.y, b.min.y, b.max.y), mid(a.min.z, a.max.z, b.min.z, b.max.z));
}

function writeAxis(cache: Float64Array | undefined, offset: number, x: number, y: number, z: number): void {
  if (!cache || offset < 0 || offset + 2 >= cache.length) return;
  cache[offset] = x;
  cache[offset + 1] = y;
  cache[offset + 2] = z;
}

/**
 * Separating-axis test. Positive: the pieces overlap by that much along the
 * shallowest axis. Zero or negative: they don't overlap; the magnitude is a
 * lower bound on the gap.
 *
 * On each axis the overlap is the length both projections share, unless
 * `separating`: then it is how far one piece must move to clear the other
 * (the shorter way), which is more when one projection lies inside the
 * other. A small cube in the middle of a big one shares the small cube's
 * width but must move half of both to clear it. Clash checks that cut a
 * solid into pieces (a slab's seams) measure shared length, so a piece
 * reads the same depth as the whole; a moving part measures how far it is
 * into what it passes, so a part wholly inside something is never a touch.
 */
export function penetration(a: Convex, b: Convex, separating = false, axisCache?: Float64Array, axisOff = 0, earlyExitThreshold = 0): number {
  // Same arithmetic as projecting with `dot` and normalising with `unit(cross(…))`, without allocating per axis.
  const ap = a.points;
  const bp = b.points;
  const an = a.normals;
  const bn = b.normals;
  const ae = a.edges;
  const be = b.edges;
  let least = Infinity;
  if (axisCache && earlyExitThreshold >= 0 && axisOff >= 0 && axisOff + 2 < axisCache.length) {
    const cx = axisCache[axisOff]!;
    const cy = axisCache[axisOff + 1]!;
    const cz = axisCache[axisOff + 2]!;
    const lengthSquared = cx * cx + cy * cy + cz * cz;
    if (Math.abs(lengthSquared - 1) <= 2e-12) {
      const overlap = axisOverlap(ap, bp, cx, cy, cz, separating);
      if (overlap < 0) {
        // The previous world axis may no longer be a face or edge axis at this pose.
        const certifiedGap = -overlap / Math.sqrt(lengthSquared) - (pieceBox(a)[6]! + pieceBox(b)[6]!);
        if (certifiedGap > earlyExitThreshold) return -certifiedGap;
      }
    }
  }
  for (let i = 0, len = an.length; i < len; i++) {
    const n = an[i]!;
    const overlap = axisOverlap(ap, bp, n.x, n.y, n.z, separating);
    if (overlap < least) least = overlap;
    if (!(overlap > 0)) {
      writeAxis(axisCache, axisOff, n.x, n.y, n.z);
      return least;
    }
  }
  for (let i = 0, len = bn.length; i < len; i++) {
    const n = bn[i]!;
    const overlap = axisOverlap(ap, bp, n.x, n.y, n.z, separating);
    if (overlap < least) least = overlap;
    if (!(overlap > 0)) {
      writeAxis(axisCache, axisOff, n.x, n.y, n.z);
      return least;
    }
  }
  for (let i = 0, al = ae.length; i < al; i++) {
    const ea = ae[i]!;
    const eax = ea.x, eay = ea.y, eaz = ea.z;
    for (let j = 0, bl = be.length; j < bl; j++) {
      const eb = be[j]!;
      const cx = eay * eb.z - eaz * eb.y;
      const cy = eaz * eb.x - eax * eb.z;
      const cz = eax * eb.y - eay * eb.x;
      const l2 = cx * cx + cy * cy + cz * cz;
      if (!(l2 > 1e-18)) continue;
      const k = 1 / Math.sqrt(l2);
      const overlap = axisOverlap(ap, bp, cx * k, cy * k, cz * k, separating);
      if (overlap < least) least = overlap;
      if (!(overlap > 0)) {
        writeAxis(axisCache, axisOff, cx * k, cy * k, cz * k);
        return least;
      }
    }
  }
  writeAxis(axisCache, axisOff, 0, 0, 0);
  return least;
}

/** How far two point sets' projections on an axis overlap, or with `separating` how far one must move to clear the other (negative: the gap between them). */
function axisOverlap(ap: readonly P3[], bp: readonly P3[], x: number, y: number, z: number, separating: boolean): number {
  let a0 = Infinity;
  let a1 = -Infinity;
  for (let i = 0, len = ap.length; i < len; i++) {
    const p = ap[i]!;
    const d = p.x * x + p.y * y + p.z * z;
    if (d < a0) a0 = d;
    if (d > a1) a1 = d;
  }
  let b0 = Infinity;
  let b1 = -Infinity;
  for (let i = 0, len = bp.length; i < len; i++) {
    const p = bp[i]!;
    const d = p.x * x + p.y * y + p.z * z;
    if (d < b0) b0 = d;
    if (d > b1) b1 = d;
  }
  return separating ? Math.min(a1 - b0, b1 - a0) : Math.min(a1, b1) - Math.max(a0, b0);
}

// ---------------------------------------------------------------------------
// GJK distance (Ericson, Real-Time Collision Detection §9.5, closest point on
// the simplex by its Voronoi regions). Zero-allocation module-level scratch.

function support(c: Convex, dx: number, dy: number, dz: number): P3 {
  const pts = c.points;
  let best = pts[0] as P3;
  let bestDot = best.x * dx + best.y * dy + best.z * dz;
  for (let i = 1, len = pts.length; i < len; i++) {
    const p = pts[i]!;
    const v = p.x * dx + p.y * dy + p.z * dz;
    if (v > bestDot) {
      bestDot = v;
      best = p;
    }
  }
  return best;
}

const sx = new Float64Array(4);
const sy = new Float64Array(4);
const sz = new Float64Array(4);
const tkx = new Float64Array(3);
const tky = new Float64Array(3);
const tkz = new Float64Array(3);
const bkx = new Float64Array(3);
const bky = new Float64Array(3);
const bkz = new Float64Array(3);

let tcx = 0, tcy = 0, tcz = 0, tDd = 0, tkLen = 0;
let bcx = 0, bcy = 0, bcz = 0, bkLen = 0;

function segClosest(): void {
  const ax = sx[0]!, ay = sy[0]!, az = sz[0]!;
  const abx = sx[1]! - ax, aby = sy[1]! - ay, abz = sz[1]! - az;
  const ab2 = abx * abx + aby * aby + abz * abz;
  const t = -(ax * abx + ay * aby + az * abz) / (ab2 > 1e-18 ? ab2 : 1e-18);
  if (t <= 0) {
    tcx = ax; tcy = ay; tcz = az;
    tkx[0] = ax; tky[0] = ay; tkz[0] = az; tkLen = 1;
  } else if (t >= 1) {
    const bx = sx[1]!, by = sy[1]!, bz = sz[1]!;
    tcx = bx; tcy = by; tcz = bz;
    tkx[0] = bx; tky[0] = by; tkz[0] = bz; tkLen = 1;
  } else {
    tcx = ax + abx * t; tcy = ay + aby * t; tcz = az + abz * t;
    tkx[0] = ax; tky[0] = ay; tkz[0] = az;
    tkx[1] = sx[1]!; tky[1] = sy[1]!; tkz[1] = sz[1]!;
    tkLen = 2;
  }
}

function triClosest(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number): void {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const d1 = -(abx * ax + aby * ay + abz * az);
  const d2 = -(acx * ax + acy * ay + acz * az);
  if (d1 <= 0 && d2 <= 0) {
    tcx = ax; tcy = ay; tcz = az;
    tDd = ax * ax + ay * ay + az * az;
    tkx[0] = ax; tky[0] = ay; tkz[0] = az; tkLen = 1;
    return;
  }
  const d3 = -(abx * bx + aby * by + abz * bz);
  const d4 = -(acx * bx + acy * by + acz * bz);
  if (d3 >= 0 && d4 <= d3) {
    tcx = bx; tcy = by; tcz = bz;
    tDd = bx * bx + by * by + bz * bz;
    tkx[0] = bx; tky[0] = by; tkz[0] = bz; tkLen = 1;
    return;
  }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    tcx = ax + abx * v; tcy = ay + aby * v; tcz = az + abz * v;
    tDd = tcx * tcx + tcy * tcy + tcz * tcz;
    tkx[0] = ax; tky[0] = ay; tkz[0] = az;
    tkx[1] = bx; tky[1] = by; tkz[1] = bz;
    tkLen = 2;
    return;
  }
  const d5 = -(abx * cx + aby * cy + abz * cz);
  const d6 = -(acx * cx + acy * cy + acz * cz);
  if (d6 >= 0 && d5 <= d6) {
    tcx = cx; tcy = cy; tcz = cz;
    tDd = cx * cx + cy * cy + cz * cz;
    tkx[0] = cx; tky[0] = cy; tkz[0] = cz; tkLen = 1;
    return;
  }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    tcx = ax + acx * w; tcy = ay + acy * w; tcz = az + acz * w;
    tDd = tcx * tcx + tcy * tcy + tcz * tcz;
    tkx[0] = ax; tky[0] = ay; tkz[0] = az;
    tkx[1] = cx; tky[1] = cy; tkz[1] = cz;
    tkLen = 2;
    return;
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    tcx = bx + (cx - bx) * w; tcy = by + (cy - by) * w; tcz = bz + (cz - bz) * w;
    tDd = tcx * tcx + tcy * tcy + tcz * tcz;
    tkx[0] = bx; tky[0] = by; tkz[0] = bz;
    tkx[1] = cx; tky[1] = cy; tkz[1] = cz;
    tkLen = 2;
    return;
  }
  const denom = 1 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  tcx = ax + abx * v + acx * w; tcy = ay + aby * v + acy * w; tcz = az + abz * v + acz * w;
  tDd = tcx * tcx + tcy * tcy + tcz * tcz;
  tkx[0] = ax; tky[0] = ay; tkz[0] = az;
  tkx[1] = bx; tky[1] = by; tkz[1] = bz;
  tkx[2] = cx; tky[2] = cy; tkz[2] = cz;
  tkLen = 3;
}

function outsideFace(px: number, py: number, pz: number, qx: number, qy: number, qz: number, rx: number, ry: number, rz: number, ox: number, oy: number, oz: number): boolean {
  const qpx = qx - px, qpy = qy - py, qpz = qz - pz;
  const rpx = rx - px, rpy = ry - py, rpz = rz - pz;
  const nx = qpy * rpz - qpz * rpy;
  const ny = qpz * rpx - qpx * rpz;
  const nz = qpx * rpy - qpy * rpx;
  const sp = -(px * nx + py * ny + pz * nz);
  const ss = (ox - px) * nx + (oy - py) * ny + (oz - pz) * nz;
  return sp * ss < 0;
}

function tetraClosest(): boolean {
  const ax = sx[0]!, ay = sy[0]!, az = sz[0]!;
  const bx = sx[1]!, by = sy[1]!, bz = sz[1]!;
  const cx = sx[2]!, cy = sy[2]!, cz = sz[2]!;
  const dx = sx[3]!, dy = sy[3]!, dz = sz[3]!;
  let bestD = Infinity;
  let found = false;
  if (outsideFace(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz)) {
    triClosest(ax, ay, az, bx, by, bz, cx, cy, cz);
    bestD = tDd; found = true;
    bcx = tcx; bcy = tcy; bcz = tcz; bkLen = tkLen;
    for (let i = 0; i < tkLen; i++) { bkx[i] = tkx[i]!; bky[i] = tky[i]!; bkz[i] = tkz[i]!; }
  }
  if (outsideFace(ax, ay, az, cx, cy, cz, dx, dy, dz, bx, by, bz)) {
    triClosest(ax, ay, az, cx, cy, cz, dx, dy, dz);
    if (tDd < bestD) {
      bestD = tDd; found = true;
      bcx = tcx; bcy = tcy; bcz = tcz; bkLen = tkLen;
      for (let i = 0; i < tkLen; i++) { bkx[i] = tkx[i]!; bky[i] = tky[i]!; bkz[i] = tkz[i]!; }
    }
  }
  if (outsideFace(ax, ay, az, dx, dy, dz, bx, by, bz, cx, cy, cz)) {
    triClosest(ax, ay, az, dx, dy, dz, bx, by, bz);
    if (tDd < bestD) {
      bestD = tDd; found = true;
      bcx = tcx; bcy = tcy; bcz = tcz; bkLen = tkLen;
      for (let i = 0; i < tkLen; i++) { bkx[i] = tkx[i]!; bky[i] = tky[i]!; bkz[i] = tkz[i]!; }
    }
  }
  if (outsideFace(bx, by, bz, dx, dy, dz, cx, cy, cz, ax, ay, az)) {
    triClosest(bx, by, bz, dx, dy, dz, cx, cy, cz);
    if (tDd < bestD) {
      bestD = tDd; found = true;
      bcx = tcx; bcy = tcy; bcz = tcz; bkLen = tkLen;
      for (let i = 0; i < tkLen; i++) { bkx[i] = tkx[i]!; bky[i] = tky[i]!; bkz[i] = tkz[i]!; }
    }
  }
  return found;
}

interface GjkResult {
  distance: number;
  lower: number;
}

function gjkDistance(a: Convex, b: Convex, computeLower: boolean, out: GjkResult): void {
  const p0a = support(a, 1, 0, 0);
  const p0b = support(b, -1, 0, 0);
  let vx = p0a.x - p0b.x, vy = p0a.y - p0b.y, vz = p0a.z - p0b.z;
  sx[0] = vx; sy[0] = vy; sz[0] = vz;
  let sLen = 1;
  let lower = 0;
  for (let iter = 0; iter < 64; iter++) {
    const vv = vx * vx + vy * vy + vz * vz;
    if (vv < 1e-12) {
      out.distance = 0;
      out.lower = 0;
      return;
    }
    const wa = support(a, -vx, -vy, -vz);
    const wb = support(b, vx, vy, vz);
    const wx = wa.x - wb.x, wy = wa.y - wb.y, wz = wa.z - wb.z;
    const vw = vx * wx + vy * wy + vz * wz;
    // The supporting plane normal to v separates the pieces by at least this distance.
    if (computeLower) {
      const l = vw / Math.sqrt(vv);
      if (l > lower) lower = l;
    }
    if (vv - vw <= 1e-9 * vv + 1e-9) {
      out.distance = Math.sqrt(vv);
      out.lower = lower;
      return;
    }
    sx[sLen] = wx; sy[sLen] = wy; sz[sLen] = wz;
    sLen++;
    let nx: number, ny: number, nz: number, kl: number;
    let kx: Float64Array, ky: Float64Array, kz: Float64Array;
    if (sLen === 2) {
      segClosest();
      nx = tcx; ny = tcy; nz = tcz; kl = tkLen; kx = tkx; ky = tky; kz = tkz;
    } else if (sLen === 3) {
      triClosest(sx[0]!, sy[0]!, sz[0]!, sx[1]!, sy[1]!, sz[1]!, sx[2]!, sy[2]!, sz[2]!);
      nx = tcx; ny = tcy; nz = tcz; kl = tkLen; kx = tkx; ky = tky; kz = tkz;
    } else {
      if (!tetraClosest()) {
        out.distance = 0;
        out.lower = 0;
        return;
      }
      nx = bcx; ny = bcy; nz = bcz; kl = bkLen; kx = bkx; ky = bky; kz = bkz;
    }
    const nn = nx * nx + ny * ny + nz * nz;
    if (nn >= vv - 1e-12) {
      out.distance = Math.sqrt(vv < nn ? vv : nn);
      out.lower = lower;
      return;
    }
    vx = nx; vy = ny; vz = nz;
    sLen = kl;
    for (let i = 0; i < kl; i++) {
      sx[i] = kx[i]!; sy[i] = ky[i]!; sz[i] = kz[i]!;
    }
  }
  out.distance = Math.sqrt(vx * vx + vy * vy + vz * vz);
  out.lower = lower;
}

/** Exact distance between two convex pieces; 0 when they touch or overlap. */
export function distance(a: Convex, b: Convex, lowerBound = false): number {
  const out: GjkResult = { distance: 0, lower: 0 };
  gjkDistance(a, b, lowerBound, out);
  return lowerBound ? out.lower : out.distance;
}

const pieceBoxes = new WeakMap<Convex, Float64Array>();

function pieceBox(c: Convex): Float64Array {
  let b = pieceBoxes.get(c);
  if (b) return b;
  const pts = c.points;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0, len = pts.length; i < len; i++) {
    const p = pts[i]!;
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.z < z0) z0 = p.z;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
    if (p.z > z1) z1 = p.z;
  }
  const padding = 16 * Number.EPSILON * Math.max(Math.abs(x0), Math.abs(y0), Math.abs(z0), Math.abs(x1), Math.abs(y1), Math.abs(z1));
  // The seventh slot keeps roundoff padding beside the six bounds without an object wrapper.
  b = new Float64Array([x0, y0, z0, x1, y1, z1, padding]);
  pieceBoxes.set(c, b);
  return b;
}

export type PairMeasure = { readonly kind: "overlap"; readonly depthMm: number; readonly depthIsUpperBound?: true } | { readonly kind: "gap"; readonly gapMm: number };

/**
 * The closest two bodies (each a union of convex pieces) come: the deepest
 * overlap of any two pieces, else the smallest gap. Gaps wider than
 * `farMm` are not measured exactly (only "farther than that"). An overlap
 * is the length the pieces share, or with `separating` how far one must
 * move to clear the other (`penetration`); with several pieces, how far one
 * whole body must move to clear the other at most (`unionDepth`).
 */
export function measurePair(a: readonly Convex[], b: readonly Convex[], farMm: number, separating = false, axisCache?: Float64Array): PairMeasure {
  return measureMotionPair(a, b, farMm, separating, true, false, false, 0, 0, 0, axisCache).measure!;
}

export interface MotionPairResult {
  readonly measure: PairMeasure | null;
  readonly uncertainGap: boolean;
  readonly uncertainClash: boolean;
}

/**
 * Combined clash/near-miss measurement and GJK sampling-uncertainty check for motion rules:
 * culls piece pairs by per-piece AABB, skips GJK when SAT already bounds distance beyond
 * `requiredMm`/`farMm`, and shares one GJK pass when both exact gap and lower bound are needed.
 */
export function measureMotionPair(
  a: readonly Convex[],
  b: readonly Convex[],
  farMm: number,
  separating: boolean,
  needMeasure: boolean,
  checkUncertainGap: boolean,
  checkUncertainClash: boolean,
  boxGapMm: number,
  requiredMm: number,
  missedMm: number,
  axisCache?: Float64Array,
  allowFarAxisExit = false,
): MotionPairResult {
  const gjkOut: GjkResult = { distance: 0, lower: 0 };
  let deepest = 0;
  let nearest = Infinity;
  let uncertainGap = false;
  let uncertainClash = false;
  const multi = a.length > 1 || b.length > 1;
  // Exact gap callers distinguish a measured distance from Infinity. The motion
  // rule only discards far gaps. Keep the original SAT order for open uncertainty checks.
  const canExitFromCachedAxis = !checkUncertainGap && !checkUncertainClash &&
    (!needMeasure || farMm === 0 || allowFarAxisExit);
  const earlyExitThreshold = canExitFromCachedAxis ? (needMeasure ? farMm : 0) : -1;
  let inA: Set<Convex> | null = null;
  let inB: Set<Convex> | null = null;
  for (let i = 0, al = a.length; i < al; i++) {
    const pa = a[i]!;
    let ax0 = 0, ay0 = 0, az0 = 0, ax1 = 0, ay1 = 0, az1 = 0;
    if (multi) {
      const pts = pa.points;
      ax0 = ay0 = az0 = Infinity;
      ax1 = ay1 = az1 = -Infinity;
      for (let k = 0, pl = pts.length; k < pl; k++) {
        const p = pts[k]!;
        if (p.x < ax0) ax0 = p.x;
        if (p.y < ay0) ay0 = p.y;
        if (p.z < az0) az0 = p.z;
        if (p.x > ax1) ax1 = p.x;
        if (p.y > ay1) ay1 = p.y;
        if (p.z > az1) az1 = p.z;
      }
    }
    const aPadding = multi ? 16 * Number.EPSILON * Math.max(Math.abs(ax0), Math.abs(ay0), Math.abs(az0), Math.abs(ax1), Math.abs(ay1), Math.abs(az1)) : 0;
    for (let j = 0, bl = b.length; j < bl; j++) {
      const pb = b[j]!;
      let pg = boxGapMm;
      if (multi) {
        const bb = pieceBox(pb);
        const dx = Math.max(0, ax0 - bb[3]!, bb[0]! - ax1);
        const dy = Math.max(0, ay0 - bb[4]!, bb[1]! - ay1);
        const dz = Math.max(0, az0 - bb[5]!, bb[2]! - az1);
        if (dx > 0 || dy > 0 || dz > 0) {
          const g = Math.max(0, Math.hypot(dx, dy, dz) - aPadding - bb[6]!);
          if (g > pg) pg = g;
        }
      }
      const skipForMeasure = !needMeasure || (deepest > 0 ? pg > 0 : pg > 0 && (pg >= farMm || pg >= nearest));
      const skipForUncertain = (!checkUncertainGap || uncertainGap || pg >= requiredMm) && (!checkUncertainClash || uncertainClash || pg >= missedMm);
      if (skipForMeasure && skipForUncertain) continue;
      // Disjoint boxes prove separation. Go straight to distance when the box bound
      // alone can't settle the measurement.
      const axisOff = axisCache ? (i * b.length + j) * 3 : 0;
      const s = pg > 0 ? -pg : penetration(pa, pb, separating, axisCache, axisOff, earlyExitThreshold);
      if (s > 0) {
        if (s > deepest) deepest = s;
        if (multi) {
          (inA ??= new Set()).add(pa);
          (inB ??= new Set()).add(pb);
        }
        if (checkUncertainGap) uncertainGap = true;
        if (checkUncertainClash) uncertainClash = true;
        continue;
      }
      const satLb = pg > -s ? pg : -s;
      const uGapNeeded = checkUncertainGap && !uncertainGap && satLb < requiredMm;
      const uClashNeeded = checkUncertainClash && !uncertainClash && satLb < missedMm;
      const mNeeded = needMeasure && deepest === 0 && -s < farMm && -s < nearest && pg < farMm && pg < nearest;
      if (!uGapNeeded && !uClashNeeded && !mNeeded) continue;
      const wantLower = uGapNeeded || uClashNeeded;
      gjkDistance(pa, pb, wantLower, gjkOut);
      let separation = satLb;
      const lower = Math.max(separation, gjkOut.lower);
      // GJK can round a tiny gap to zero or stop short of an uncertainty
      // threshold. Retain the SAT certificate whenever either result needs it.
      if (pg > 0 && ((mNeeded && gjkOut.distance < pg) ||
          (uGapNeeded && lower < requiredMm) || (uClashNeeded && lower < missedMm))) {
        separation = Math.max(separation, -penetration(pa, pb, separating));
      }
      if (mNeeded && separation < farMm && separation < nearest && gjkOut.distance < nearest) nearest = gjkOut.distance;
      if (wantLower) {
        const lb = Math.max(separation, lower);
        if (checkUncertainGap && lb < requiredMm) uncertainGap = true;
        if (checkUncertainClash && lb < missedMm) uncertainClash = true;
      }
    }
  }
  if (!needMeasure) return { measure: null, uncertainGap, uncertainClash };
  // A body in pieces (a mesh engine's seams, a split profile) is read as the union of its pieces, conservatively: a piece
  // pair's depth can be less than the material overlaps (a seam through the overlap, both bodies cut), never more.
  if (separating && deepest > 0 && multi && inA && inB) {
    return { measure: { kind: "overlap", depthMm: Math.max(deepest, unionDepth(a, b, inA, inB, deepest)), depthIsUpperBound: true }, uncertainGap, uncertainClash };
  }
  if (deepest > 0) return { measure: { kind: "overlap", depthMm: deepest }, uncertainGap, uncertainClash };
  return { measure: { kind: "gap", gapMm: nearest }, uncertainGap, uncertainClash };
}

function unionAxisOverlap(a: readonly Convex[], b: readonly Convex[], nx: number, ny: number, nz: number): number {
  let a0 = Infinity, a1 = -Infinity;
  for (let i = 0, al = a.length; i < al; i++) {
    const pts = a[i]!.points;
    for (let k = 0, pl = pts.length; k < pl; k++) {
      const p = pts[k]!;
      const d = p.x * nx + p.y * ny + p.z * nz;
      if (d < a0) a0 = d;
      if (d > a1) a1 = d;
    }
  }
  let b0 = Infinity, b1 = -Infinity;
  for (let i = 0, bl = b.length; i < bl; i++) {
    const pts = b[i]!.points;
    for (let k = 0, pl = pts.length; k < pl; k++) {
      const p = pts[k]!;
      const d = p.x * nx + p.y * ny + p.z * nz;
      if (d < b0) b0 = d;
      if (d > b1) b1 = d;
    }
  }
  const o = Math.min(a1 - b0, b1 - a0);
  return o > 0 ? o : 0;
}

const uAx = new Float64Array(256);
const uAy = new Float64Array(256);
const uAz = new Float64Array(256);

function hasAxis(count: number, nx: number, ny: number, nz: number): boolean {
  for (let i = 0; i < count; i++) {
    const d = uAx[i]! * nx + uAy[i]! * ny + uAz[i]! * nz;
    if (Math.abs((d < 0 ? -d : d) - 1) < 1e-9) return true;
  }
  return false;
}

/**
 * How far one body must move to clear another, both unions of pieces, at most: on each axis (every piece's face
 * normals, and the crossed edges of the pieces that overlap), the shorter move that takes the whole of one body's
 * projection off the whole of the other's; the least of those. Moved that far along that axis, nothing of one meets
 * anything of the other, so it is never less than the move that truly clears them. It can be more (round an inside
 * corner, a whole L must clear, where a small move off the corner would do): a clash read too deep, never too shallow.
 */
function unionDepth(a: readonly Convex[], b: readonly Convex[], inA: ReadonlySet<Convex>, inB: ReadonlySet<Convex>, floorDepth: number): number {
  let least = Infinity;
  let axisCount = 0;
  const tryAxis = (nx: number, ny: number, nz: number): boolean => {
    if (axisCount < 256) {
      if (hasAxis(axisCount, nx, ny, nz)) return false;
      uAx[axisCount] = nx;
      uAy[axisCount] = ny;
      uAz[axisCount] = nz;
      axisCount++;
    }
    const o = unionAxisOverlap(a, b, nx, ny, nz);
    if (o < least) {
      least = o;
      if (least <= floorDepth) return true;
    }
    return false;
  };
  for (let i = 0, al = a.length; i < al; i++) {
    const ns = a[i]!.normals;
    for (let k = 0, nl = ns.length; k < nl; k++) {
      const n = ns[k]!;
      if (tryAxis(n.x, n.y, n.z)) return floorDepth;
    }
  }
  for (let i = 0, bl = b.length; i < bl; i++) {
    const ns = b[i]!.normals;
    for (let k = 0, nl = ns.length; k < nl; k++) {
      const n = ns[k]!;
      if (tryAxis(n.x, n.y, n.z)) return floorDepth;
    }
  }
  for (const pa of inA) {
    const ae = pa.edges;
    for (const pb of inB) {
      const be = pb.edges;
      for (let i = 0, al = ae.length; i < al; i++) {
        const ea = ae[i]!;
        const eax = ea.x, eay = ea.y, eaz = ea.z;
        for (let j = 0, bl = be.length; j < bl; j++) {
          const eb = be[j]!;
          const cx = eay * eb.z - eaz * eb.y;
          const cy = eaz * eb.x - eax * eb.z;
          const cz = eax * eb.y - eay * eb.x;
          const l2 = cx * cx + cy * cy + cz * cz;
          if (!(l2 > 1e-18)) continue;
          const k = 1 / Math.sqrt(l2);
          if (tryAxis(cx * k, cy * k, cz * k)) return floorDepth;
        }
      }
    }
  }
  return least === Infinity ? 0 : least;
}
