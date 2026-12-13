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
import { DEG_TO_RAD, add, cosI, mul, pt, recip, sinI, sqrtI, sub, type I } from "./interval";

type P2 = readonly [number, number];
export type PathPiece =
  | { readonly kind: "line"; readonly from: P2; readonly to: P2 }
  /** Centre, radius, start angle and signed sweep (positive = counter-clockwise), in degrees. */
  | { readonly kind: "arc"; readonly center: P2; readonly radius: number; readonly startDeg: number; readonly sweepDeg: number };

const hull = (a: I | null, b: I): I => (a ? [Math.min(a[0], b[0]), Math.max(a[1], b[1])] : b);
const meet = (a: I, b: I): I | null => { const lo = Math.max(a[0], b[0]), hi = Math.min(a[1], b[1]); return lo <= hi ? [lo, hi] : null; };

/** Interval forms of each piece: its length and, given S − s0, its point and tangent. */
interface Piece { readonly len: I; readonly kappa: I; at(t: I): [I, I]; tangent(t: I): [I, I] }
function piece(p: PathPiece): Piece {
  if (p.kind === "line") {
    const dx = sub(pt(p.to[0]), pt(p.from[0])), dy = sub(pt(p.to[1]), pt(p.from[1]));
    const len = sqrtI(add(mul(dx, dx), mul(dy, dy))), inv = recip(len), ux = mul(dx, inv), uy = mul(dy, inv);
    return { len, kappa: pt(0), at: (t) => [add(pt(p.from[0]), mul(t, ux)), add(pt(p.from[1]), mul(t, uy))], tangent: () => [ux, uy] };
  }
  const sigma = Math.sign(p.sweepDeg), phi0 = mul(pt(p.startDeg), DEG_TO_RAD), invR = recip(pt(p.radius));
  const len = mul(pt(p.radius), mul(pt(Math.abs(p.sweepDeg)), DEG_TO_RAD));
  const phi = (t: I) => add(phi0, mul(pt(sigma), mul(t, invR)));
  return {
    len, kappa: mul(pt(sigma), invR),
    at: (t) => { const f = phi(t); return [add(pt(p.center[0]), mul(pt(p.radius), cosI(f))), add(pt(p.center[1]), mul(pt(p.radius), sinI(f)))]; },
    tangent: (t) => { const f = phi(t); return [mul(pt(-sigma), sinI(f)), mul(pt(sigma), cosI(f))]; },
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
      const l = Math.hypot(p.to[0] - p.from[0], p.to[1] - p.from[1]), t: P2 = [(p.to[0] - p.from[0]) / l, (p.to[1] - p.from[1]) / l];
      return { a: p.from, b: p.to, ta: t, tb: t };
    }
    const s = Math.sign(p.sweepDeg), f0 = p.startDeg * Math.PI / 180, f1 = (p.startDeg + p.sweepDeg) * Math.PI / 180;
    const P = (f: number): P2 => [p.center[0] + p.radius * Math.cos(f), p.center[1] + p.radius * Math.sin(f)];
    const T = (f: number): P2 => [-s * Math.sin(f), s * Math.cos(f)];
    return { a: P(f0), b: P(f1), ta: T(f0), tb: T(f1) };
  });
  for (let k = 0; k + 1 < ends.length + (closed ? 1 : 0); k++) {
    const e = ends[k]!, n = ends[(k + 1) % ends.length]!, scale = Math.max(1, Math.abs(e.b[0]), Math.abs(e.b[1]));
    if (Math.hypot(e.b[0] - n.a[0], e.b[1] - n.a[1]) > 1e-9 * scale || Math.hypot(e.tb[0] - n.ta[0], e.tb[1] - n.ta[1]) > 1e-9) return k;
  }
  return null;
}

export function compilePath(pieces: readonly PathPiece[], closed = false): CompiledPath | null {
  if (!pieces.length || !pieces.every((p) => p.kind === "line"
    ? [...p.from, ...p.to].every(Number.isFinite) && (p.from[0] !== p.to[0] || p.from[1] !== p.to[1])
    : [...p.center, p.radius, p.startDeg, p.sweepDeg].every(Number.isFinite) && p.radius > 0 && p.sweepDeg !== 0)) return null;
  const forms = pieces.map(piece);
  const starts: I[] = [pt(0)];
  for (const f of forms) starts.push(add(starts.at(-1)!, f.len));
  const total = starts.at(-1)!;
  const over = (S: I, pick: (f: Piece, t: I) => [I, I]): [I, I] => {
    if (!closed) return open(S, pick);
    if (!(S[1] - S[0] < 1e6 * total[1])) return [[-Infinity, Infinity], [-Infinity, Infinity]];
    let x: I | null = null, y: I | null = null;
    for (let k = Math.floor(S[0] / total[1]); k <= Math.floor(S[1] / total[0]); k++) {
      const part = meet(sub(S, mul(pt(k), total)), [0, total[1]]);
      if (!part) continue;
      const [px, py] = open(part, pick);
      x = hull(x, px); y = hull(y, py);
    }
    return [x ?? [-Infinity, Infinity], y ?? [-Infinity, Infinity]];
  };
  const open = (S: I, pick: (f: Piece, t: I) => [I, I]): [I, I] => {
    let x: I | null = null, y: I | null = null;
    forms.forEach((f, k) => {
      // The first and last pieces extend past the path's ends (an off-track guard catches roots there).
      const lo = k === 0 ? -Infinity : starts[k]![0], hi = k === forms.length - 1 ? Infinity : starts[k + 1]![1];
      const part = meet(S, [lo, hi]);
      if (!part) return;
      const [px, py] = pick(f, sub(part, starts[k]!));
      x = hull(x, px); y = hull(y, py);
    });
    return [x ?? [-Infinity, Infinity], y ?? [-Infinity, Infinity]];
  };
  const floatPiece = (s: number) => {
    if (closed) { const T = (total[0] + total[1]) / 2; s -= Math.floor(s / T) * T; }
    let k = 0;
    while (k < forms.length - 1 && s > (starts[k + 1]![0] + starts[k + 1]![1]) / 2) k++;
    return { k, t: s - (starts[k]![0] + starts[k]![1]) / 2 };
  };
  const midOf = (v: I) => (v[0] + v[1]) / 2;
  return {
    starts, total,
    at: (S) => over(S, (f, t) => f.at(t)),
    tangent: (S) => over(S, (f, t) => f.tangent(t)),
    curvature: (S) => over(S, (f) => [f.kappa, f.kappa])[0],
    atF: (s) => { const { k, t } = floatPiece(s), [x, y] = forms[k]!.at(pt(t)); return [midOf(x), midOf(y)]; },
    tangentF: (s) => { const { k, t } = floatPiece(s), [x, y] = forms[k]!.tangent(pt(t)); return [midOf(x), midOf(y)]; },
  };
}

/** The arc length of the path point nearest q (float; for start guesses only). */
export function nearestS(path: CompiledPath, q: P2): number {
  const total = path.total[1];
  let best = 0, bestD = Infinity;
  for (let i = 0; i <= 2000; i++) {
    const s = total * i / 2000, [x, y] = path.atF(s), d = (x - q[0]) ** 2 + (y - q[1]) ** 2;
    if (d < bestD) { bestD = d; best = s; }
  }
  for (let it = 0; it < 40; it++) {
    const [x, y] = path.atF(best), [tx, ty] = path.tangentF(best);
    best += (q[0] - x) * tx + (q[1] - y) * ty;
  }
  return best;
}
