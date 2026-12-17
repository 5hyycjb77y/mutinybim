// SPDX-License-Identifier: Apache-2.0
/**
 * Second contact on a cam: does a roller follower touch the cam anywhere but its declared contact?
 *
 * A path joint (kind "C", geometry/chain.ts) holds the roller centre on the pitch curve Γ. Krawczyk
 * proves that contact unique inside its box only, so on a non-convex cam the roller may also reach
 * another lobe (Moves workshop: cam-and-curved-tracks.md §4, §9). This module is that check.
 *
 * The cam body. The pitch curve is the locus of the roller centre, so the cam's profile is Γ offset
 * by the roller radius ρ towards the body: β(t) = Γ(t) + d·n(t), n = (−Γ′y, Γ′x) the left normal and
 * d = +ρ (body on the left: the inside of a counter-clockwise cam) or −ρ (on the right). A groove
 * has both walls. For every t, β(t) is where the roller touches when its centre is at Γ(t), so a
 * form-closed contact at t needs material at β(t): the whole profile curve is body. We prove things
 * about that curve; it is exact for line and arc pieces (a line offsets to a line, an arc of radius
 * r to r − dκr), so nothing is approximated.
 *
 * The claim, for a roller centre at Γ(s), s anywhere in a segment's enclosure S:
 *
 *   h(t) = |Γ(s) − β(t)|² > ρ²  for every t on the profile except t = s, where h(s) = ρ².
 *
 * That is: the roller disc meets the profile curve at its declared contact and nowhere else.
 *
 * Near the contact (the window W = [S.lo − w, S.hi + w], arc length on Γ) intervals cannot prove
 * h > ρ² directly, because h(s) = ρ² exactly. So we use the derivative. With n′ = −κΓ′ (κ the
 * signed curvature), β′ = (1 − dκ)Γ′ and
 *
 *   h′(t) = −2 (1 − dκ(t)) · (Γ(s) − Γ(t))·Γ′(t),  and  (Γ(s) − Γ(t))·Γ′(t) = ∫ₜˢ Γ′(u)·Γ′(t) du.
 *
 * If 1 − dκ > 0 over W (the profile does not fold back: no undercut) and Γ′(u)·Γ′(t) > 0 for all
 * u, t in W (the tangent turns less than 90° across the window), then h falls strictly towards s
 * and rises strictly after it, on every piece: h > ρ² on W except at s. Both conditions are interval
 * tests on hulls of κ(W) and Γ′(W). h is piecewise C¹ across tangent joints, which is all the
 * monotone argument needs.
 *
 * Away from the contact (the rest of the period, or of the open path) a branch-and-bound encloses
 * h over boxes of t, with Γ(s) over the whole of S: a box with h > ρ² is clear; a box with h < ρ²
 * for every s in S and every t in it is a certain overlap; anything else is bisected down to a floor.
 *
 * Verdicts over a run's segments (in run order), driver values from the segments themselves:
 *   - clear: every segment proved. If the run is a full revolution of a closed cam, this also
 *     proves the profile curve simple (a self-crossing β(t₁) = β(t₂) would put the roller at t₁ at
 *     exactly ρ from β(t₂)), so the disc meets the body region at the contact point only.
 *   - blocked: some segment overlaps for every driver value in it: the roller cuts into a second
 *     lobe. The first touch lies in the bracket [clearTo, blocked.from] (touch is a closed condition).
 *   - not-proven: some segment could be neither proved clear nor shown to overlap: a touch is
 *     possible (second-touch-possible), or the window tests failed (window: an undercut or a window
 *     too wide for the curve).
 *
 * Why a separate check and not a chain guard (stopHit): a chain halt can only say Not proven, and
 * this needs Clear and Blocked with a bracket; it is a clearance question about the body, which the
 * design delegates to the clearance layer; and it needs the roller radius, which the path joint does
 * not carry. So the caller runs it over a certified (and witness-checked) run's segments.
 *
 * Pure: no kernel imports, so a Play! page can bundle it. Play (a band on the path joint) is not
 * supported: the roller centre then leaves Γ and the window lemma above does not hold.
 */
import type { ChainSegment, PlanarChain } from "./chain";
import { add, mul, pt, sqr, sub, type I } from "./interval";
import { compilePath, pathKink, type CompiledPath, type PathPiece } from "./path";

/** Which side of the pitch curve the body is on, walking along it. Inside of a CCW cam: "left". */
export type CamSide = "left" | "right" | "both";
export interface CamLobeSpec {
  /** The pitch curve (roller-centre path), in the cam's frame, as on the path joint. */
  readonly path: readonly PathPiece[];
  readonly closed?: boolean;
  /** Roller radius ρ. */
  readonly roller: number;
  readonly side: CamSide;
  /** Half-width of the contact window, arc length on the pitch curve. Default ρ. Narrowed (×0.7, up to seven times) until the window lemma holds. */
  readonly window?: number;
  /** Most t-boxes per scan before giving up as unresolved. Default 4000. */
  readonly budget?: number;
}
/** One certified segment: its driver range in run order and the enclosure of s over it. */
export interface CamLobeSegment { readonly from: number; readonly to: number; readonly s: I }

export type SegmentCheck =
  | { readonly state: "clear"; readonly window: number }
  /** For every s in S, the roller overlaps the profile at some t in `t` (on wall `wall`). */
  | { readonly state: "overlap"; readonly t: I; readonly wall: number; readonly window: number }
  | { readonly state: "unresolved"; readonly reason: "second-touch-possible" | "window"; readonly t?: I; readonly wall?: number };

export type CamLobeVerdict =
  | { readonly state: "clear"; readonly from: number; readonly to: number; readonly segments: number }
  | { readonly state: "blocked"; readonly clearTo: number; readonly bracket: readonly [number, number]; readonly blocked: readonly [number, number]; readonly lobe: I; readonly wall: number; readonly detail: string }
  | { readonly state: "not-proven"; readonly reason: "second-touch-possible" | "window" | "bad-input"; readonly clearTo: number; readonly at: readonly [number, number] | null; readonly detail: string };

interface Prepared { readonly path: CompiledPath; readonly walls: readonly number[]; readonly rho2: I; readonly w0: number; readonly budget: number; readonly closed: boolean }

function prepare(spec: CamLobeSpec): Prepared | string {
  const rho = spec.roller, w0 = spec.window ?? rho;
  if (!(Number.isFinite(rho) && rho > 0)) return "roller radius must be a positive number";
  if (!(Number.isFinite(w0) && w0 > 0)) return "window must be a positive number";
  if (pathKink(spec.path, spec.closed) !== null) return "the pitch curve turns a corner (track-kink)";
  const path = compilePath(spec.path, spec.closed);
  if (!path) return "malformed pitch curve";
  const walls = spec.side === "left" ? [rho] : spec.side === "right" ? [-rho] : [rho, -rho];
  return { path, walls, rho2: mul(pt(rho), pt(rho)), w0, budget: spec.budget ?? 4000, closed: !!spec.closed };
}

/** h(t) = |c − β(t)|² over a box of t, c a box. */
function hOver(path: CompiledPath, c: readonly [I, I], d: number, T: I): I {
  const [gx, gy] = path.at(T), [tx, ty] = path.tangent(T), D = pt(d);
  const bx = sub(gx, mul(D, ty)), by = add(gy, mul(D, tx));
  return add(sqr(sub(c[0], bx)), sqr(sub(c[1], by)));
}

/** The window lemma on W for wall offset d: no undercut and the tangent turns under 90°. */
function windowHolds(path: CompiledPath, d: number, W: I): boolean {
  const f = sub(pt(1), mul(pt(d), path.curvature(W)));
  const [tx, ty] = path.tangent(W);
  // Two independent tangents from the hull: a lower bound of Γ′(u)·Γ′(t) over all pairs u, t ∈ W.
  const dot = add(mul(tx, tx), mul(ty, ty));
  return f[0] > 0 && dot[0] > 0;
}

type Scan = { readonly state: "clear" } | { readonly state: "overlap"; readonly t: I } | { readonly state: "unresolved"; readonly t: I };
function scan(p: Prepared, c: readonly [I, I], d: number, ranges: readonly I[], spread: number): Scan {
  // Bisecting t below the spread of s cannot settle a box: the centre box is that wide.
  const floor = Math.max(1e-9 * Math.max(1, p.path.total[1]), spread / 16), cell = Math.max(Math.abs(d) / 2, 1e-6);
  const stack: I[] = [];
  for (const [lo, hi] of ranges) {
    const n = Math.min(4096, Math.max(1, Math.ceil((hi - lo) / cell)));
    for (let k = n - 1; k >= 0; k--) stack.push([lo + ((hi - lo) * k) / n, k === n - 1 ? hi : lo + ((hi - lo) * (k + 1)) / n]);
  }
  let left = p.budget, open: I | null = null;
  while (stack.length) {
    const T = stack.pop()!;
    if (left-- <= 0) return { state: "unresolved", t: open ?? T };
    const h = hOver(p.path, c, d, T);
    if (h[0] > p.rho2[1]) continue;
    if (h[1] < p.rho2[0]) return { state: "overlap", t: T };
    const m = (T[0] + T[1]) / 2;
    if (T[1] - T[0] < floor || m <= T[0] || m >= T[1]) { open ??= T; continue; }
    stack.push([m, T[1]], [T[0], m]);
  }
  return open ? { state: "unresolved", t: open } : { state: "clear" };
}

/** The t-ranges outside the window [S.lo − w, S.hi + w]: one period of a closed path, or the rest of an open one. */
function outside(p: Prepared, S: I, w: number): I[] {
  const total = p.path.total;
  if (p.closed) return S[1] + w < S[0] - w + total[1] ? [[S[1] + w, S[0] - w + total[1]]] : [];
  return ([[0, S[0] - w], [S[1] + w, total[1]]] as I[]).filter((r) => r[0] < r[1]);
}

/**
 * One enclosure S, one attempt. The window is the widest on the ladder w0·0.7^k (k < 8) where the
 * window lemma holds for every wall: a wider window leaves more margin at its edges.
 */
function checkOnce(p: Prepared, S: I): SegmentCheck {
  const c = p.path.at(S);
  let w = p.w0, lemma = false;
  for (let k = 0; k < 8; k++, w *= 0.7) {
    const W: I = [S[0] - w, S[1] + w];
    if ((!p.closed || outside(p, S, w).length) && p.walls.every((d) => windowHolds(p.path, d, W))) { lemma = true; break; }
  }
  if (!lemma) w = p.w0 * 0.7 ** 7;
  const ranges = outside(p, S, w);
  let touch: SegmentCheck | null = null;
  for (const [i, d] of p.walls.entries()) {
    const out = scan(p, c, d, ranges, S[1] - S[0]);
    // A certain overlap away from the contact needs no window lemma.
    if (out.state === "overlap") return { state: "overlap", t: out.t, wall: i, window: w };
    if (out.state === "unresolved") touch ??= { state: "unresolved", reason: "second-touch-possible", t: out.t, wall: i };
  }
  if (touch) return touch;
  return lemma && (ranges.length || !p.closed) ? { state: "clear", window: w } : { state: "unresolved", reason: "window" };
}

/**
 * The check over one enclosure S of the roller's arc length. An unresolved S is split (each half
 * holds the roller for some of the segment, so Clear needs both halves): a narrower S narrows the
 * roller's centre box. A certain overlap only counts over the whole S (it must hold for every
 * driver value in the segment), so a half that overlaps leaves the segment unresolved.
 */
function checkPrepared(p: Prepared, S: I, depth = 4): SegmentCheck {
  const r = checkOnce(p, S);
  if (r.state !== "unresolved" || depth === 0 || !(S[1] > S[0])) return r;
  const m = (S[0] + S[1]) / 2, a = checkPrepared(p, [S[0], m], depth - 1);
  if (a.state !== "clear") return a.state === "unresolved" ? a : r;
  const b = checkPrepared(p, [m, S[1]], depth - 1);
  if (b.state !== "clear") return b.state === "unresolved" ? b : r;
  return { state: "clear", window: Math.min(a.window, b.window) };
}

/** Check one enclosure S of the roller's arc length against the cam body. */
export function checkCamLobeAt(spec: CamLobeSpec, S: I): SegmentCheck | string {
  const p = prepare(spec);
  return typeof p === "string" ? p : checkPrepared(p, S);
}

/** Check a run's segments, in run order. */
export function checkCamLobe(spec: CamLobeSpec, segments: readonly CamLobeSegment[]): CamLobeVerdict {
  const p = prepare(spec);
  if (typeof p === "string" || !segments.length) return { state: "not-proven", reason: "bad-input", clearTo: segments[0]?.from ?? NaN, at: null, detail: typeof p === "string" ? p : "no segments" };
  let clearTo = segments[0]!.from, first: { at: [number, number]; why: SegmentCheck } | null = null;
  for (const seg of segments) {
    const r = checkPrepared(p, seg.s);
    if (r.state === "clear") { if (!first) clearTo = seg.to; continue; }
    if (r.state === "overlap") {
      const side = p.walls[r.wall]! > 0 ? "left" : "right";
      return {
        state: "blocked", clearTo, bracket: [clearTo, seg.from], blocked: [seg.from, seg.to], lobe: r.t, wall: r.wall,
        detail: `the roller overlaps the ${side} profile at arc length ${r.t[0].toFixed(4)}–${r.t[1].toFixed(4)} for every driver value in [${seg.from}, ${seg.to}]; it first touches in [${clearTo}, ${seg.from}]`,
      };
    }
    first ??= { at: [seg.from, seg.to], why: r };
  }
  if (!first) return { state: "clear", from: segments[0]!.from, to: segments.at(-1)!.to, segments: segments.length };
  const why = first.why as Extract<SegmentCheck, { state: "unresolved" }>;
  return {
    state: "not-proven", reason: why.reason, clearTo, at: first.at,
    detail: why.reason === "window"
      ? `near its contact the profile may fold back (undercut) or the window turns too far, over driver [${first.at[0]}, ${first.at[1]}]`
      : `the roller may touch a second lobe${why.t ? ` near arc length ${why.t[0].toFixed(4)}` : ""} over driver [${first.at[0]}, ${first.at[1]}]`,
  };
}

/**
 * The segments of a certified chain run for one path joint, ready for checkCamLobe; null if the
 * joint is not a path joint or has play (unsupported: see the header).
 */
export function camLobeSegments(chain: PlanarChain, jointId: string, segments: readonly ChainSegment[]): CamLobeSegment[] | null {
  const j = chain.joints.find((x) => x.id === jointId);
  if (!j || j.kind !== "C" || j.play !== undefined) return null;
  const out: CamLobeSegment[] = [];
  for (const seg of segments) {
    const s = seg.joints[jointId];
    if (!s) return null;
    out.push({ from: seg.from, to: seg.to, s });
  }
  return out;
}

/** The profile curve β = Γ + d·n as float points, for drawing (one polyline per wall). */
export function camProfile(spec: CamLobeSpec, samples = 720): [number, number][][] {
  const path = compilePath(spec.path, spec.closed);
  if (!path) return [];
  const walls = spec.side === "left" ? [spec.roller] : spec.side === "right" ? [-spec.roller] : [spec.roller, -spec.roller];
  const T = path.total[0];
  return walls.map((d) => Array.from({ length: samples + 1 }, (_, i) => {
    const s = (T * i) / samples, [x, y] = path.atF(s), [tx, ty] = path.tangentF(s);
    return [x - d * ty, y + d * tx] as [number, number];
  }));
}
