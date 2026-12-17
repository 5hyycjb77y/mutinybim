// SPDX-License-Identifier: Apache-2.0
/**
 * Piecewise arc-length paths for path joints: a roller in a curved track, a roller follower on a
 * cam's pitch curve (Moves workshop: cam-and-curved-tracks.md).
 *
 * A path is line and circular-arc pieces joined end to tangent. Γ(s) is the point at arc length
 * s, Γ′(s) its unit tangent. Piece starts B_i are cumulative sums, carried as outward-rounded
 * intervals (an arc length r·k·π is not exact in floats). To enclose Γ(S) or Γ′(S) we hull each
 * piece's formula over S ∩ [B_i.lo, B_{i+1}.hi], each formula extended past its own ends: the
 * true value at s comes from the piece whose true domain holds s, which lies inside that range.
 *
 * Krawczyk needs only a mean-value slope: Γ is continuous and piecewise C¹, so Γ(x) − Γ(m) lies
 * in hull(Γ′ over X)·(x − m) even where curvature jumps. A kink (a joint that is not tangent)
 * would pass that test too, but a roller cannot pass one without changing contact: kinks are
 * refused before solving (track-kink).
 *
 * A closed path (a cam's pitch curve) repeats: s is any real, and Γ(s) = Γ(s − k·T) for the
 * total length T. Over an interval S we hull the open-path rule on S − k·T ∩ [0, T.hi] for
 * every k that can matter (T is an interval, so k runs from ⌊S.lo / T.hi⌋ to ⌊S.hi / T.lo⌋).
 */
import { DEG_TO_RAD, add, cosI, mul, pt, recip, scale, sinI, sqrtI, sub, type I } from "./interval";

// Local bindings: under Jest's vm context every Math.x / Number.x is a global-interceptor lookup.
const { abs, min, max, cos, sin, floor, hypot, sign, PI } = Math;
const isFin = Number.isFinite;
const INF = Number.POSITIVE_INFINITY;

type P2 = readonly [number, number];
export type PathPiece =
  | { readonly kind: "line"; readonly from: P2; readonly to: P2 }
  /** Centre, radius, start angle and signed sweep (positive = counter-clockwise), in degrees. */
  | { readonly kind: "arc"; readonly center: P2; readonly radius: number; readonly startDeg: number; readonly sweepDeg: number };

/** Interval forms of each piece: its length and, given S − s0, its point and tangent. */
interface Piece { readonly len: I; readonly kappa: I; at(t: I): [I, I]; tangent(t: I): [I, I] }
function piece(p: PathPiece): Piece {
  if (p.kind === "line") {
    const fx = p.from[0], fy = p.from[1], tx = p.to[0], ty = p.to[1];
    const dx = sub(pt(tx), pt(fx)), dy = sub(pt(ty), pt(fy));
    const len = sqrtI(add(mul(dx, dx), mul(dy, dy))), inv = recip(len), ux = mul(dx, inv), uy = mul(dy, inv);
    const fxI = pt(fx), fyI = pt(fy);
    return { len, kappa: pt(0), at: (t) => [add(fxI, mul(t, ux)), add(fyI, mul(t, uy))], tangent: () => [ux, uy] };
  }
  const cx = p.center[0], cy = p.center[1], r = p.radius;
  // scale(k, x) is mul(pt(k), x) bit for bit when k ≠ 0 and x ≠ [0, 0], as for r > 0, the sweep ≠ 0,
  // σ = ±1 and every outward-rounded product here. startDeg can be 0, so φ0 keeps mul.
  const sigma = sign(p.sweepDeg), phi0 = mul(pt(p.startDeg), DEG_TO_RAD), invR = recip(pt(r));
  const len = scale(r, scale(abs(p.sweepDeg), DEG_TO_RAD));
  const cxI = pt(cx), cyI = pt(cy);
  const phi = (t: I) => add(phi0, scale(sigma, mul(t, invR)));
  return {
    len, kappa: mul(pt(sigma), invR),
    at: (t) => { const f = phi(t); return [add(cxI, scale(r, cosI(f))), add(cyI, scale(r, sinI(f)))]; },
    tangent: (t) => { const f = phi(t); return [scale(-sigma, sinI(f)), scale(sigma, cosI(f))]; },
  };
}

export interface CompiledPath {
  /** Cumulative piece starts; starts[k] for piece k, starts[n] = total. */
  readonly starts: readonly I[];
  readonly total: I;
  /** Γ(S) and Γ′(S) for an interval S (either may be the whole line if S is empty of pieces). */
  at(S: I): [I, I];
  tangent(S: I): [I, I];
  /** Signed curvature κ over S (Γ″ = κ·n, n the left normal): 0 on lines, ±1/r on arcs. */
  curvature(S: I): I;
  /** Float point and tangent, for Newton and drawing. */
  atF(s: number): [number, number];
  tangentF(s: number): [number, number];
}

/** The first joint that isn't position- and tangent-continuous (tolerance 1e-9 relative), or null. */
export function pathKink(pieces: readonly PathPiece[], closed = false): number | null {
  const ends = pieces.map((p) => {
    if (p.kind === "line") {
      const l = hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]), t: P2 = [(p.to[0] - p.from[0]) / l, (p.to[1] - p.from[1]) / l];
      return { a: p.from, b: p.to, ta: t, tb: t };
    }
    const s = sign(p.sweepDeg), f0 = p.startDeg * PI / 180, f1 = (p.startDeg + p.sweepDeg) * PI / 180;
    const P = (f: number): P2 => [p.center[0] + p.radius * cos(f), p.center[1] + p.radius * sin(f)];
    const T = (f: number): P2 => [-s * sin(f), s * cos(f)];
    return { a: P(f0), b: P(f1), ta: T(f0), tb: T(f1) };
  });
  for (let k = 0; k + 1 < ends.length + (closed ? 1 : 0); k++) {
    const e = ends[k]!, n = ends[(k + 1) % ends.length]!, sc = max(1, abs(e.b[0]), abs(e.b[1]));
    if (hypot(e.b[0] - n.a[0], e.b[1] - n.a[1]) > 1e-9 * sc || hypot(e.tb[0] - n.ta[0], e.tb[1] - n.ta[1]) > 1e-9) return k;
  }
  return null;
}

export function compilePath(pieces: readonly PathPiece[], closed = false): CompiledPath | null {
  if (!pieces.length || !pieces.every((p) => p.kind === "line"
    ? isFin(p.from[0]) && isFin(p.from[1]) && isFin(p.to[0]) && isFin(p.to[1]) && (p.from[0] !== p.to[0] || p.from[1] !== p.to[1])
    : isFin(p.center[0]) && isFin(p.center[1]) && isFin(p.radius) && isFin(p.startDeg) && isFin(p.sweepDeg) && p.radius > 0 && p.sweepDeg !== 0)) return null;
  const forms = pieces.map(piece);
  const nForms = forms.length;
  const starts: I[] = [pt(0)];
  for (let k = 0; k < nForms; k++) starts.push(add(starts[k]!, forms[k]!.len));
  const total = starts[nForms]!;
  const startMids = starts.map((v) => (v[0] + v[1]) / 2);
  const totalMid = startMids[nForms]!;

  const openEval = (s0: number, s1: number, field: "point" | "tangent" | "curvature"): [I, I] => {
    let x0 = INF, x1 = -INF, y0 = INF, y1 = -INF, any = false;
    for (let k = 0; k < nForms; k++) {
      // The first and last pieces extend past the path's ends (an off-track guard catches roots there).
      const lo = k === 0 ? s0 : max(s0, starts[k]![0]);
      const hi = k === nForms - 1 ? s1 : min(s1, starts[k + 1]![1]);
      if (!(lo <= hi)) continue;
      const t = sub([lo, hi], starts[k]!);
      const res = field === "curvature" ? [forms[k]!.kappa, forms[k]!.kappa] as const : field === "tangent" ? forms[k]!.tangent(t) : forms[k]!.at(t);
      const px = res[0], py = res[1];
      // min and max (not <): a NaN end must poison the hull, as it always has.
      if (!any) { x0 = px[0]; x1 = px[1]; y0 = py[0]; y1 = py[1]; any = true; }
      else { x0 = min(x0, px[0]); x1 = max(x1, px[1]); y0 = min(y0, py[0]); y1 = max(y1, py[1]); }
    }
    return any ? [[x0, x1], [y0, y1]] : [[-INF, INF], [-INF, INF]];
  };

  const over = (S: I, field: "point" | "tangent" | "curvature"): [I, I] => {
    const s0 = S[0], s1 = S[1];
    if (!closed) return openEval(s0, s1, field);
    if (!(s1 - s0 < 1e6 * total[1])) return [[-INF, INF], [-INF, INF]];
    let x0 = INF, x1 = -INF, y0 = INF, y1 = -INF, any = false;
    const kLo = floor(s0 / total[1]), kHi = floor(s1 / total[0]);
    for (let k = kLo; k <= kHi; k++) {
      // Not scale(k, total): k = 0 must keep the outward step it has always had.
      const shifted = sub(S, mul(pt(k), total));
      const p0 = max(shifted[0], 0), p1 = min(shifted[1], total[1]);
      if (!(p0 <= p1)) continue;
      const res = openEval(p0, p1, field);
      const px = res[0], py = res[1];
      // min and max (not <): a NaN end must poison the hull, as it always has.
      if (!any) { x0 = px[0]; x1 = px[1]; y0 = py[0]; y1 = py[1]; any = true; }
      else { x0 = min(x0, px[0]); x1 = max(x1, px[1]); y0 = min(y0, py[0]); y1 = max(y1, py[1]); }
    }
    return any ? [[x0, x1], [y0, y1]] : [[-INF, INF], [-INF, INF]];
  };

  // The float forms stay the midpoints of the interval forms: a closed-form float would differ in
  // the last bits, and these start guesses steer which float Newton iterate the solver proves around.
  const findPiece = (s: number): [number, number] => {
    if (closed) s -= floor(s / totalMid) * totalMid;
    let k = 0;
    while (k < nForms - 1 && s > startMids[k + 1]!) k++;
    return [k, s - startMids[k]!];
  };
  const midOf = (v: I) => (v[0] + v[1]) / 2;

  return {
    starts, total,
    at: (S) => over(S, "point"),
    tangent: (S) => over(S, "tangent"),
    curvature: (S) => over(S, "curvature")[0],
    atF: (s) => { const [k, t] = findPiece(s), [x, y] = forms[k]!.at(pt(t)); return [midOf(x), midOf(y)]; },
    tangentF: (s) => { const [k, t] = findPiece(s), [x, y] = forms[k]!.tangent(pt(t)); return [midOf(x), midOf(y)]; },
  };
}

/** The arc length of the path point nearest q (float; for start guesses only). */
export function nearestS(path: CompiledPath, q: P2): number {
  const total = path.total[1], qx = q[0], qy = q[1];
  let best = 0, bestD = INF;
  for (let i = 0; i <= 2000; i++) {
    const s = total * i / 2000, [x, y] = path.atF(s), d = (x - qx) ** 2 + (y - qy) ** 2;
    if (d < bestD) { bestD = d; best = s; }
  }
  for (let it = 0; it < 40; it++) {
    const [x, y] = path.atF(best), [tx, ty] = path.tangentF(best);
    best += (qx - x) * tx + (qy - y) * ty;
  }
  return best;
}
