// SPDX-License-Identifier: Apache-2.0
/**
 * A path-deviation requirement on a chain run: how far a tracer point strays from a declared straight
 * line (a ruler) over a declared stroke, against a tolerance. Ethel's drawing table: does the pen draw
 * straight to within 0.2 mm from −20° to +20°?
 *
 * Declared: a tracer (a point on a named moving link, in its frame), a ruler (a point and a direction, in
 * the chain's plane), a stroke (a driver range, the driver's units) and a tolerance (> 0, length units).
 * Signed deviation: n̂·(W − at), n̂ = (−dir_y, dir_x)/|dir| (positive to the left of the ruler), W the
 * tracer's world point.
 *
 * Per certified segment, from its root enclosure K (x, y, φ of the tracer's link for every driver value in
 * the segment):
 *   n̂·(W − at) = n̂_x·(x − at_x) + n̂_y·(y − at_y) + f(φ),  f(φ) = A·cos φ + B·sin φ,
 *   A = n̂·p, B = n̂_y·p_x − n̂_x·p_y   (p the tracer in its link's frame).
 * The x, y part is read straight off K. K is a centred form already: parametric Krawczyk's
 * K = m − Y·F(m, Θ) + (I − Y·J(X, Θ))(X − m) is the float root at the segment's middle plus the tangent
 * Y·e·(θ − θm) over the driver interval plus a second-order remainder, so x and y are each enclosed to first
 * order by their own rate times half the segment's width. f(φ) is taken in its mean-value form about φ's
 * midpoint, f(φm) + f'(Φ)·(Φ − φm) with f' = −A·sin + B·cos over Φ, intersected with the plain form. What
 * this does not capture is the cancellation between the x, y and φ parts (each is bounded on its own), so a
 * tracer at its link's origin (p = 0: f vanishes) encloses best; the templates put it there.
 * All in outward-rounded intervals (interval.ts), each stored enclosure first widened by 2⁻³⁸ of its size
 * (four times the checker's slack), so the row is never narrower than the checker's own re-derivation.
 *
 * Over the stroke: the segments that overlap it (with positive length, or touch it when it is one value)
 * give the largest |deviation|, enclosed by [max over segments of the least |d|, max of the most |d|].
 *   short       some segment's least |d| exceeds the tolerance: at every driver value in that segment the
 *               tracer is off the ruler by more (a witnessed failure; `at` names that driver interval). A
 *               witness from the certified part of a stroke stands even when the rest is not certified.
 *   met         the whole stroke is certified and the most |d| over every segment is ≤ the tolerance.
 *   not_proven  otherwise: the tolerance lies inside an enclosure, or the stroke is not fully certified (an
 *               uncertified stroke can never be met). `verified` is the part of the stroke the segments cover.
 *
 * The checker (path-deviation-witness.ts) re-derives the rows in its own arithmetic from the stored segments
 * after chain-witness.ts has accepted them. Pure: types only from chain.ts, arithmetic from interval.ts.
 */
import type { ChainProof, ChainSegment, P2, PlanarChain } from "./chain";
import { add, cosI, mul, out, pt, recip, sinI, sqrtI, sub, type I } from "./interval";

export interface PathDeviation {
  readonly id: string;
  /** A point on a moving link, in that link's frame. */
  readonly tracer: { readonly link: string; readonly point: P2 };
  /** The declared straight line: a point on it and its direction (any length but 0). */
  readonly ruler: { readonly at: P2; readonly dir: P2 };
  /** The declared stroke, a driver range in the driver's units (either order). */
  readonly stroke: { readonly from: number; readonly to: number };
  /** The most |deviation| allowed, length units, > 0. */
  readonly tolerance: number;
}
export type DeviationStatus = "met" | "short" | "not_proven";
/** One segment's signed deviation enclosure over its driver interval. */
export interface DeviationPiece { readonly from: number; readonly to: number; readonly dev: I }
export interface DeviationRow {
  readonly id: string;
  readonly tolerance: number;
  readonly stroke: { readonly from: number; readonly to: number };
  /** The part of the stroke the certified segments cover, low to high; null when none. */
  readonly verified: readonly [number, number] | null;
  /** The largest |deviation| over the verified part: [max least |d|, max most |d|] over the pieces. */
  readonly maxAbs: I;
  readonly status: DeviationStatus;
  /** short: the segment whose least |d| is largest (the witnessed failure). Else the segment whose most |d| is largest. */
  readonly at: readonly [number, number] | null;
  /** One per segment that overlaps the stroke, in run order. */
  readonly pieces: readonly DeviationPiece[];
}

/** Widening applied to every stored enclosure before use: four times the checker's SLACK (2⁻⁴⁰). */
const WIDEN = 2 ** -38;
const widen = (x: I): I => [x[0] - WIDEN * Math.max(1, Math.abs(x[0])), x[1] + WIDEN * Math.max(1, Math.abs(x[1]))];
const meet = (x: I, y: I): I => [Math.max(x[0], y[0]), Math.min(x[1], y[1])];
const absI = (x: I): I => (x[0] >= 0 ? x : x[1] <= 0 ? [-x[1], -x[0]] : [0, Math.max(-x[0], x[1])]);

/** Problems with a declaration, before any arithmetic: an unknown or ground link, a zero direction, a bad tolerance or stroke. */
export function deviationProblem(chain: PlanarChain, d: PathDeviation): string | null {
  const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  const p2 = (p: unknown) => Array.isArray(p) && p.length === 2 && p.every(fin);
  if (!d || typeof d.id !== "string" || !d.tracer || !d.ruler || !d.stroke) return "deviation-shape";
  if (d.tracer.link === chain.ground || !chain.links.some((l) => l.id === d.tracer.link)) return "deviation-link";
  if (!p2(d.tracer.point) || !p2(d.ruler.at) || !p2(d.ruler.dir) || (d.ruler.dir[0] === 0 && d.ruler.dir[1] === 0)) return "deviation-geometry";
  if (!fin(d.tolerance) || !(d.tolerance > 0)) return "deviation-tolerance";
  if (!fin(d.stroke.from) || !fin(d.stroke.to)) return "deviation-stroke";
  return null;
}

/** The signed deviation of the tracer over one segment's root enclosure. */
export function segmentDeviation(chain: PlanarChain, d: PathDeviation, seg: Pick<ChainSegment, "u">): I {
  const k = chain.links.map((l) => l.id).filter((id) => id !== chain.ground).indexOf(d.tracer.link);
  const x = widen(seg.u[3 * k]!), y = widen(seg.u[3 * k + 1]!), phi = widen(seg.u[3 * k + 2]!);
  const [dx, dy] = d.ruler.dir, inv = recip(sqrtI(add(mul(pt(dx), pt(dx)), mul(pt(dy), pt(dy)))));
  const nx = mul(pt(-dy), inv), ny = mul(pt(dx), inv);
  let dev = add(mul(nx, sub(x, pt(d.ruler.at[0]))), mul(ny, sub(y, pt(d.ruler.at[1]))));
  const [px, py] = d.tracer.point;
  if (px !== 0 || py !== 0) {
    const A = add(mul(nx, pt(px)), mul(ny, pt(py))), B = sub(mul(ny, pt(px)), mul(nx, pt(py)));
    const plain = add(mul(A, cosI(phi)), mul(B, sinI(phi)));
    const m = (phi[0] + phi[1]) / 2, at = pt(m);
    const centred = add(add(mul(A, cosI(at)), mul(B, sinI(at))), mul(add(mul(A, mul(pt(-1), sinI(phi))), mul(B, cosI(phi))), sub(phi, at)));
    const f = meet(plain, centred);
    dev = add(dev, f[0] <= f[1] ? f : plain);
  }
  return dev;
}

/** The stroke's low and high ends, and whether a segment [a, b] overlaps it. */
function overlaps(stroke: { from: number; to: number }, a: number, b: number): boolean {
  const lo = Math.min(stroke.from, stroke.to), hi = Math.max(stroke.from, stroke.to), sa = Math.min(a, b), sb = Math.max(a, b);
  return lo === hi ? sa <= lo && lo <= sb : sa < hi && sb > lo;
}

/** The row's verdict from its pieces: shared with the checker's restatement, word for word. */
export function deviationStatus(tolerance: number, stroke: { from: number; to: number }, verified: readonly [number, number] | null, pieces: readonly DeviationPiece[]): { status: DeviationStatus; maxAbs: I; at: readonly [number, number] | null } {
  let lo = 0, hi = 0, atLo: DeviationPiece | null = null, atHi: DeviationPiece | null = null;
  for (const p of pieces) {
    const a = absI(p.dev);
    if (!atLo || a[0] > lo) { lo = a[0]; atLo = p; }
    if (!atHi || a[1] > hi) { hi = a[1]; atHi = p; }
  }
  const whole = verified !== null && verified[0] <= Math.min(stroke.from, stroke.to) && verified[1] >= Math.max(stroke.from, stroke.to);
  const status: DeviationStatus = pieces.length && lo > tolerance ? "short" : whole && pieces.length && hi <= tolerance ? "met" : "not_proven";
  const pick = status === "short" ? atLo : atHi;
  return { status, maxAbs: pieces.length ? [lo, hi] : [0, Infinity], at: pick ? [Math.min(pick.from, pick.to), Math.max(pick.from, pick.to)] : null };
}

/** The part of the stroke that contiguous segments cover, low to high; null when they cover none of it. */
export function verifiedPart(stroke: { from: number; to: number }, segments: readonly { from: number; to: number }[]): [number, number] | null {
  if (!segments.length) return null;
  const a = Math.min(segments[0]!.from, segments.at(-1)!.to), b = Math.max(segments[0]!.from, segments.at(-1)!.to);
  const lo = Math.max(a, Math.min(stroke.from, stroke.to)), hi = Math.min(b, Math.max(stroke.from, stroke.to));
  return lo <= hi ? [lo, hi] : null;
}

/** One deviation row over a chain proof's certified segments (a halted proof's prefix counts as far as it goes). */
export function pathDeviation(chain: PlanarChain, proof: Pick<ChainProof, "segments">, d: PathDeviation): DeviationRow {
  const bad = deviationProblem(chain, d);
  const stroke = { from: d?.stroke?.from, to: d?.stroke?.to };
  if (bad) return { id: d?.id ?? "", tolerance: d?.tolerance, stroke, verified: null, maxAbs: [0, Infinity], status: "not_proven", at: null, pieces: [] };
  const segs = proof.segments.filter((s) => overlaps(d.stroke, s.from, s.to));
  const pieces = segs.map((s) => ({ from: s.from, to: s.to, dev: segmentDeviation(chain, d, s) }));
  const verified = verifiedPart(d.stroke, proof.segments);
  return { id: d.id, tolerance: d.tolerance, stroke: { from: d.stroke.from, to: d.stroke.to }, verified, ...deviationStatus(d.tolerance, d.stroke, verified, pieces), pieces };
}

/** As requirement rows for composeAnswer (move-chain.ts): tolerance − largest |deviation| (≥ 0 is met), mm. */
export function deviationRequirements(chain: PlanarChain, proof: Pick<ChainProof, "segments">, ds: readonly PathDeviation[] | undefined) {
  return (ds ?? []).map((d) => {
    const r = pathDeviation(chain, proof, d), lo = Math.min(d.stroke.from, d.stroke.to), hi = Math.max(d.stroke.from, d.stroke.to);
    // A stroke the run does not cover can never be met: its lower end stays open.
    const covers = r.verified !== null && r.verified[0] <= lo && r.verified[1] >= hi;
    return { id: `deviation-${d.id}`, requirement: `${d.tracer.link}'s tracer stays within ${d.tolerance} of the declared line over [${lo}, ${hi}]: tolerance − largest |deviation|`,
      unit: "mm", required: 0, achieved: (r.pieces.length ? [covers ? out(d.tolerance - r.maxAbs[1], 0)[0] : -Infinity, out(0, d.tolerance - r.maxAbs[0])[1]] : [-Infinity, Infinity]) as I };
  });
}
