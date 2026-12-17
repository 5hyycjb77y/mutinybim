// SPDX-License-Identifier: Apache-2.0
/**
 * Least clearance over a chain run: an enclosure [lo, hi] of min over t of dist(moving(t), held).
 *
 * Per certified segment, with the moving piece given by its points in its link frame and the
 * segment's pose enclosure (x, y, φ intervals; every admissible pose lies inside):
 *
 *  lo  For an axis n, every pose in the enclosure projects each moving vertex to
 *        n_u x + n_v y + n_w w + (A cos φ + B sin φ),  A = n·(l_x, l_y), B = n⊥·(l_x, l_y)
 *      and the trig term is bounded over the φ interval by its endpoints plus ±ρ where a peak
 *      may fall inside (so a turning piece is bounded to second order, not by how far its
 *      points stray). The gap between that and the held piece's projection, over |n|, is a lower
 *      bound on the distance for the whole segment, in outward-rounded intervals. Axes: the GJK
 *      direction at the witness pose, and the held piece's face normals. The swept outer box's
 *      gap to the held box is one more lower bound.
 *  hi  A witness pose: the chain certified over a tiny range at the segment's middle driver
 *      value, the piece posed at its float mid, and GJK's last point v of the Minkowski
 *      difference there (an actual pair of points): dist ≤ |v| + the most a point can stray from
 *      that float pose (+ float slack for GJK's simplex algebra). Some driver value in the run
 *      comes that close, so it bounds the run's least from above. It needs both bodies exact: an
 *      outer body is bigger than the real one, so a distance to it bounds nothing from above.
 *
 * A segment whose lower bound could still undercut the best upper bound is re-certified in
 * halves until lo and hi agree to `tol` (or, with no upper bound possible, lo reaches `enough`)
 * or the split budget runs out. The answer stays sound either way: it only gets wider.
 *
 * Pure: no kernel imports, so a Play! page can bundle it.
 */
import { closestVector, type Convex, type P3 } from "@permitzip/bim-lint";
import { add, cosI, mayReach, mul, out, recip, sinI, sqr, sqrtI, sub, type I } from "./interval";

/** A plane box (u, v, w), as move-chain.ts keeps them. */
export interface PlaneBox { readonly u: I; readonly v: I; readonly w: I }
/** A pose enclosure in plane mm and radians. */
export interface PoseEnclosure { readonly x: I; readonly y: I; readonly phi: I }
/** A moving piece: plane points in its link frame (float, held to ±`slack`), and its w range. */
export interface LocalPiece { readonly local: readonly (readonly [number, number])[]; readonly w: I; readonly slack: number }
/** A held piece in plane coordinates, each coordinate an interval. */
export type HeldPlane = readonly (readonly [I, I, I])[];
type V3 = readonly [number, number, number];

const pt = (x: number): I => [x, x];

/** A held piece's points in plane coordinates, widened by the one rounding that got them there. */
export function heldPlane(points: readonly (readonly [number, number, number])[]): HeldPlane {
  return points.map(([u, v, w]) => [out(u, u), out(v, v), pt(w)] as const);
}

/** A rigorous lower bound on the distance between two boxes: the widest per-axis gap, else 0. */
export function boxGapLo(a: PlaneBox, b: PlaneBox): number {
  let g = 0;
  for (const k of ["u", "v", "w"] as const) g = Math.max(g, sub(pt(b[k][0]), pt(a[k][1]))[0], sub(pt(a[k][0]), pt(b[k][1]))[0]);
  return g;
}

/** Whether some at + 2kπ may lie within δ of t. Errs towards yes: the rounded period, then mayReach's proved test. */
function reaches(t: I, at: number, d: number): boolean {
  const TAU = 2 * Math.PI;
  return Math.floor((t[1] + d - at) / TAU + 1e-9) >= Math.ceil((t[0] - d - at) / TAU - 1e-9) || mayReach(out(t[0] - d, t[1] + d), out(at, at));
}

/** The range of A cos φ + B sin φ over A ∈ a, B ∈ b, φ ∈ phi. */
export function trigRange(a: I, b: I, phi: I): I {
  const rho = sqrtI(add(sqr(a), sqr(b)));
  if (!(phi[1] - phi[0] < 2 * Math.PI)) return [-rho[1], rho[1]];
  const end = (t: number) => add(mul(a, cosI(pt(t))), mul(b, sinI(pt(t))));
  const e0 = end(phi[0]), e1 = end(phi[1]);
  let lo = Math.min(e0[0], e1[0]), hi = Math.max(e0[1], e1[1]);
  // The peak of ρ cos(φ − ψ) sits at ψ = atan2(B, A), the trough at ψ + π. A and B wobble a
  // little, so ψ does: include ±ρ when either may fall within δ of the interval (errs to yes).
  const wobble = (a[1] - a[0]) + (b[1] - b[0]);
  const both = !(rho[0] > 0) || wobble >= 0.5 * rho[0];
  const psi = Math.atan2((b[0] + b[1]) / 2, (a[0] + a[1]) / 2), d = (both ? 0 : 2 * wobble / rho[0]) + 1e-9;
  if (both || reaches(phi, psi + Math.PI, d)) lo = Math.min(lo, -rho[1]);
  if (both || reaches(phi, psi, d)) hi = Math.max(hi, rho[1]);
  return [lo, hi];
}

/** A rigorous lower bound on the distance from a moving piece, at every pose in an enclosure,
 * to a held piece, along the axis n (plane coordinates, any length). 0 when they may overlap. */
export function sweptAxisGapLo(m: LocalPiece, pose: PoseEnclosure, held: HeldPlane, n: V3): number {
  const [nu, nv, nw] = n.map(pt) as [I, I, I];
  const nn = sqrtI(add(add(sqr(nu), sqr(nv)), sqr(nw)));
  if (!(nn[0] > 0)) return 0;
  const base = add(add(mul(nu, pose.x), mul(nv, pose.y)), mul(nw, m.w));
  let mLo = Infinity, mHi = -Infinity;
  for (const [lx, ly] of m.local) {
    const x: I = [lx - m.slack, lx + m.slack], y: I = [ly - m.slack, ly + m.slack];
    const p = add(base, trigRange(add(mul(nu, x), mul(nv, y)), sub(mul(nv, x), mul(nu, y)), pose.phi));
    mLo = Math.min(mLo, p[0]); mHi = Math.max(mHi, p[1]);
  }
  let hLo = Infinity, hHi = -Infinity;
  for (const [u, v, w] of held) {
    const p = add(add(mul(nu, u), mul(nv, v)), mul(nw, w));
    hLo = Math.min(hLo, p[0]); hHi = Math.max(hHi, p[1]);
  }
  const gap = Math.max(sub(pt(mLo), pt(hHi))[0], sub(pt(hLo), pt(mHi))[0]);
  return gap > 0 ? mul(pt(gap), recip(nn))[0] : 0;
}

/** Float slack for an upper bound computed in floats (GJK's simplex algebra), mm. */
const hiSlack = (points: readonly P3[]) => {
  let m = 1;
  for (const p of points) m = Math.max(m, Math.abs(p.x), Math.abs(p.y), Math.abs(p.z));
  return 1e-9 * m + 1e-6;
};

/** An upper bound on the distance between two convex pieces (GJK's last point of the Minkowski
 * difference, plus float slack), and that point: a candidate separating direction. */
export function distanceHi(a: Convex, b: Convex): { hi: number; v: P3 } {
  const v = closestVector(a, b);
  const vl = Math.hypot(v.x, v.y, v.z);
  return { hi: out(vl, vl)[1] + hiSlack(a.points) + hiSlack(b.points), v };
}

/** One segment's bounds: the least distance over every pose in it lies at or above lo, and some
 * pose in the run comes within hi. */
export interface SegmentBounds { readonly lo: number; readonly hi: number }

export interface PairInput {
  readonly moving: LocalPiece; readonly enclosure: PoseEnclosure; readonly swept: PlaneBox;
  readonly held: Convex; readonly heldPlane: HeldPlane; readonly heldBox: PlaneBox;
  /** The piece at a witness pose (a real driver value in the segment), and how far any point of
   * it can be from the true pose there. Lazy: only built when the box gap doesn't settle it. */
  readonly witness: () => { readonly posed: Convex; readonly stray: number } | null;
  /** World direction → plane direction (any linear map that is the plane map's). */
  readonly toPlaneDir: (d: P3) => V3;
  /** Both bodies exact: only then does the witness bound the distance from above. */
  readonly exact: boolean;
}

/** Bounds for one moving piece against one held piece over one segment. */
export function pairBounds(p: PairInput, cutoff = Infinity): SegmentBounds {
  let lo = boxGapLo(p.swept, p.heldBox);
  // A box gap already past the best known upper bound can't set the least: skip the rest.
  if (lo >= cutoff) return { lo, hi: Infinity };
  let hi = Infinity;
  const axes: V3[] = p.held.normals.map(p.toPlaneDir);
  const w = p.witness();
  if (w) {
    const d = distanceHi(w.posed, p.held);
    if (p.exact) hi = d.hi + w.stray * (1 + 1e-9) + 1e-9;
    if (d.v.x || d.v.y || d.v.z) axes.unshift(p.toPlaneDir(d.v));
  }
  for (const n of axes) lo = Math.max(lo, sweptAxisGapLo(p.moving, p.enclosure, p.heldPlane, n));
  return { lo: Math.min(lo, hi), hi };
}

/** The least over a run, with where the upper bound was found. */
export interface LeastClearance { readonly lo: number; readonly hi: number; readonly at: readonly [number, number] | null; readonly splits: number }

/**
 * Branch and bound over segments: lo = min of segment lower bounds, hi = min of upper bounds.
 * The segment with the smallest lower bound is split first while it could still undercut hi by
 * more than `tol`. `split` returns the halves, or null when they won't certify (that segment
 * then keeps its bounds, which stay sound).
 */
export function leastClearance<S extends { readonly from: number; readonly to: number }>(
  segments: readonly S[], bounds: (s: S, cutoff: number) => SegmentBounds, split: (s: S) => readonly S[] | null,
  opts: { tol?: number; maxSplits?: number; maxDepth?: number; enough?: number } = {},
): LeastClearance {
  const tol = opts.tol ?? 1e-3, maxSplits = opts.maxSplits ?? 200, maxDepth = opts.maxDepth ?? 30;
  type Item = { s: S; b: SegmentBounds; depth: number; final: boolean };
  let hi = Infinity, splits = 0;
  let at: readonly [number, number] | null = null;
  const items: Item[] = [];
  const push = (s: S, depth: number) => {
    const b = bounds(s, hi);
    if (b.hi < hi) { hi = b.hi; at = [Math.min(s.from, s.to), Math.max(s.from, s.to)]; }
    items.push({ s, b, depth, final: false });
  };
  for (const s of segments) push(s, 0);
  for (;;) {
    let k = -1;
    for (let i = 0; i < items.length; i++) if (!items[i]!.final && (k < 0 || items[i]!.b.lo < items[k]!.b.lo)) k = i;
    if (k < 0) break;
    const it = items[k]!;
    // Tight enough; or no upper bound can come (outer bodies) and lo already decides the row.
    if (it.b.lo >= hi - tol || (hi === Infinity && it.b.lo >= (opts.enough ?? Infinity))) break;
    if (splits >= maxSplits || it.depth >= maxDepth) { it.final = true; continue; }
    const halves = split(it.s);
    splits++;
    if (!halves || !halves.length) { it.final = true; continue; }
    items.splice(k, 1);
    for (const h of halves) push(h, it.depth + 1);
  }
  const lo = items.reduce((m, it) => Math.min(m, it.b.lo), Infinity);
  return { lo: Math.min(lo, hi), hi, at, splits };
}
