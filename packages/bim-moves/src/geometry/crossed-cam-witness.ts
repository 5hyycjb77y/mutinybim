// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for cam couplings on crossed axes (crossed-cam.ts): a cam turning on one fixed axis drives
 * followers whose own motion lies across it, a slide along the cam's axis (a barrel cam) or a rocker turning on an
 * axis square to the cam's and offset from it (skew: an end-cam rocker, a globoidal indexer's turret). Witness schema
 * `mutiny.spatial/2`, kind "crossed", variant "cam" (spatial-schema.ts: the envelope and its digest rule). A witness
 * of any other kind or variant is refused ("kind"); crossed-witness.ts reads the plain crossed kind and refuses this
 * variant, so neither checker reads the other's witness.
 *
 * ZERO IMPORTS. Its own interval arithmetic (each result rounded to nearest, then stepped one float outward), its own
 * cos and sin (Math's widened by 8 ulps, every peak k·π/2 located against an enclosure of π), its own canonical JSON
 * and SHA-256. Nothing is read from the solver.
 *
 * The model (each follower in its own fixed half-plane through the cam's axis, at the cam azimuth `azimuth` α):
 *   coordinates x (along the cam's axis), r (radial), t (tangential, square to the half-plane).
 *   A track is a lift law c(τ) over the cam's timing angle τ, period 360°: pieces tiling [0, 360), each a dwell, a
 *   harmonic or a cycloidal rise of `rise` (the rises sum to 0). A follower at azimuth α reads τ = θ − α, θ the cam's
 *   angle (the driver). Its pitch surface is { x = c(τ) }: the locus of the roller's centre, the same at every radius
 *   (a groove or rib cut radially, declared: cam-pitch-surface).
 *   slide   the roller's centre at (q, radius, 0): q = c(θ − α). Explicit; its box must hold c over the segment.
 *   rocker  turning on the t direction through (pivot.x, pivot.r) (square to the cam's axis, offset pivot.r from it),
 *           its roller at arm length L along the body's x̂: (px + L·cos φ, pr + L·sin φ, 0). The row
 *             G(φ, c) = px + L·cos φ − c(θ − α) = 0,  ∂G/∂φ = −L·sin φ·π/180 (per degree),
 *           proven per segment by a scalar parametric Krawczyk test with c's enclosure over the segment the parameter:
 *             K = m − y·G(m, C) + (1 − y·∂G/∂φ(X))·(X − m) ⊂ int X.
 *           Boxes stay under 180° wide, consecutive boxes overlap, the reference lies in the first: one branch
 *           (sin φ ≠ 0 over a proven box, so the root cannot cross to the mirror branch).
 *   A body point (bx, by, bt) sits at (q + bx, radius + by, bt) on a slide and at
 *   (px + bx·cos φ − by·sin φ, pr + bx·sin φ + by·cos φ, bt) on a rocker.
 * c over a segment: each piece is monotone, so c is the hull of its values at the box's ends; c′ and c″ in plain
 * interval form. Laws: harmonic c = c₀ + h/2·(1 − cos πξ), cycloidal c = c₀ + h·(ξ − sin 2πξ/(2π)), ξ = (τ − from)/β.
 *
 * Contact on the cam: a groove holds the roller both ways (form closure). A face (closure "face") holds it one way:
 * `side` names the side of the pitch surface the cam's material is on ("minus": x below), and a hold declares the
 * spring and the follower's inertia (mass, kg, for a slide; moment of inertia about the pivot, kg·mm², for a rocker).
 * With q the follower's coordinate (mm, or φ in radians for the dynamics), lengths in mm, forces in N, the cam at a
 * constant `speed.omega` (degrees per second; omitted: quasi-static, cam-quasi-static):
 *   the spring pushes body point `at` along `dir` (follower frame x, r) with F = preload + rate·(−(p(q) − p(zero))·dir),
 *   Q = F·(dir·∂p/∂q),  inertia = mass·q̈/1000 with q̈ = q_θθ·ω², slide q_θθ = c″, rocker φ_θθ = −(c″ + L·cos φ·φ_θ²)/(L·sin φ),
 *   φ_θ = −c′/(L·sin φ) (radians per degree);
 *   the cam pushes (the multiplier λ = (inertia − Q)/G_q has the sign σ the side allows, σ = +1 for "minus") where
 *     S = (inertia − Q)·G_q·σ > 0,  G_q = 1 (slide) or −L·sin φ (rocker, per radian),
 *   over the whole segment: the claim "held". S < 0 over the whole segment is a proven lift-off ("off"): the cam
 *   would have to pull. Anything else "possible".
 *
 * Housings: a convex housing is { p : n_k·p < o_k for every face k } in a follower's frame; a piece is the convex hull
 * of its vertices on that follower's body (convexity declared, not checked). Clear: for each (piece, housing) of one
 * follower a face k with n_k·p > o_k at every vertex over the segment (`forms` names k). Contact: one vertex with
 * n_k·p < o_k for every face k at every driver value in the segment (a vertex of a convex piece lies in it exactly).
 *
 * Per segment one claim: seats (per follower: held, possible, off) and the obstacle (clear with forms, possible,
 * or contact naming piece, housing and vertex). Re-derived: held, off, clear and contact each in this file's own
 * arithmetic; possible is an under-claim, accepted. A contact or an off may stand on the last segment only, and only
 * where its premise held before it: a contact on a follower's piece needs that follower held on every segment up to
 * it and through it (a follower that may have left its cam is not where the contact was computed); an off needs every
 * earlier segment's obstacle clear (a housing contact stops the cam, so nothing after it is a lift-off). Then:
 *   blocked  a contact stands: the first touch lies between the clear prefix's end and the contact segment's start;
 *   clear    the travel is certified to the spec's end and every segment is clear (all seats held, obstacle clear);
 *   else     not_proven (an off is a proven lift-off: not_proven, stop "lift-off", the seated row short).
 * The verified range is the clear prefix: [from, the start of the first segment that is not clear], or the end.
 *
 * Requirement rows, per follower f over the segments where its seat is held (the prefix before its first seat that
 * is not "held"):
 *   lift    the displacement of body point `point` along `dir` from its place at the follower's `zero` (with no
 *           point: the coordinate itself, q − zero, mm or degrees) reaches `atLeast` somewhere in the stroke: met
 *           when one segment's enclosure is wholly ≥ atLeast; short when the stroke is covered and every one is
 *           below; else not_proven.
 *   seated  the follower stays on its cam over the stroke: met when held over all of it; short when an off stands
 *           in it (named); else not_proven.
 * A claim may under-claim not_proven, never more.
 */

export type CIv = readonly [number, number];
type V3 = readonly [number, number, number];
type V2 = readonly [number, number];

export type CamLaw = "dwell" | "harmonic" | "cycloidal";
export interface CamLawPieceC { readonly from: number; readonly to: number; readonly rise: number; readonly law: CamLaw }
export interface CamTrackC { readonly id: string; readonly base: number; readonly pieces: readonly CamLawPieceC[] }
export interface CamHoldC {
  readonly spring: { readonly at: V2; readonly dir: V2; readonly preload: number; readonly rate: number };
  /** kg (slide) or kg·mm² about the pivot (rocker). */
  readonly mass: number;
}
interface CamFollowerBase {
  readonly id: string;
  readonly track: string;
  /** The cam azimuth of the follower's half-plane, degrees: it reads the track at τ = θ − azimuth. */
  readonly azimuth: number;
  readonly closure: "groove" | "face";
  /** A face: the side of the pitch surface the cam's material is on. */
  readonly side?: "minus" | "plus";
  readonly hold?: CamHoldC;
  /** The follower's coordinate where the spring stands at its preload and lift is measured from (mm, or degrees). */
  readonly zero: number;
}
export type CamFollowerC =
  | (CamFollowerBase & { readonly kind: "slide"; readonly radius: number })
  | (CamFollowerBase & { readonly kind: "rocker"; readonly pivot: V2; readonly arm: number; readonly reference: number });
export type CamRequirementC =
  | { readonly id: string; readonly kind: "lift"; readonly follower: string; readonly point?: V2; readonly dir?: V2; readonly atLeast: number; readonly stroke: { readonly from: number; readonly to: number } }
  | { readonly id: string; readonly kind: "seated"; readonly follower: string; readonly stroke: { readonly from: number; readonly to: number } };
export interface CamSpecC {
  readonly tracks: readonly CamTrackC[];
  readonly followers: readonly CamFollowerC[];
  readonly from: number;
  readonly to: number;
  readonly speed?: { readonly omega: number };
  readonly requirements?: readonly CamRequirementC[];
}
export interface CamPieceC { readonly id: string; readonly follower: string; readonly vertices: readonly V3[] }
export interface CamHousingC { readonly id: string; readonly follower: string; readonly faces: readonly { readonly n: V3; readonly o: number }[] }
export interface CamFollowerBox { readonly box: CIv; readonly y?: number }
export interface CamSegmentC { readonly from: number; readonly to: number; readonly followers: readonly CamFollowerBox[] }
export interface CamRowPieceC { readonly from: number; readonly to: number; readonly value: CIv }
export interface CamRowClaimC {
  readonly id: string;
  readonly kind: "lift" | "seated";
  readonly verified: readonly [number, number] | null;
  /** lift: the hull of the pieces. seated: null. */
  readonly enclosure: CIv | null;
  readonly status: "met" | "short" | "not_proven";
  readonly at: readonly [number, number] | null;
  readonly pieces: readonly CamRowPieceC[];
}
export interface CamTravelC {
  readonly spec: CamSpecC;
  readonly segments: readonly CamSegmentC[];
  readonly state: "certified" | "halted";
  readonly certifiedTo: number;
  readonly halt?: { readonly reason: string; readonly detail?: string };
  readonly rows: readonly CamRowClaimC[];
  readonly assumes: readonly { readonly id: string; readonly statement: string }[];
  readonly arithmetic: string;
}
export type CamSeat = "held" | "possible" | "off";
export type CamObstacleClaimC =
  | { readonly status: "clear"; readonly forms: readonly number[] }
  | { readonly status: "possible" }
  | { readonly status: "contact"; readonly piece: string; readonly housing: string; readonly vertex: number };
export interface CamSegmentClaimC { readonly seats: readonly CamSeat[]; readonly obstacle: CamObstacleClaimC }
export interface CamObstaclesC {
  readonly travelDigest: string;
  readonly pieces: readonly CamPieceC[];
  readonly housings: readonly CamHousingC[];
  readonly claims: readonly CamSegmentClaimC[];
  readonly verdict: "clear" | "blocked" | "not_proven";
  readonly stop: string;
  readonly verified: readonly [number, number] | null;
}
export interface CamWitnessC {
  readonly schema: string;
  readonly kind: string;
  readonly variant?: string;
  readonly travel: CamTravelC;
  readonly travelDigest: string;
  readonly obstacles: CamObstaclesC;
  readonly obstacleDigest: string;
  readonly storedDigest: string;
  readonly digest: string;
}
export type CamFault =
  | "schema" | "kind" | "digest" | "travel-digest" | "obstacle-digest" | "stored-digest" | "spec" | "reference" | "segment-range" | "segment-shape" | "box" | "krawczyk" | "join"
  | "travel-state" | "row-input" | "row-missing" | "row-spec" | "row-enclosure" | "row-range" | "row-status"
  | "obstacle-input" | "seat" | "obstacle-clear" | "obstacle-contact" | "premise" | "verdict" | "verified";
export interface CamOwnRow { readonly id: string; readonly status: "met" | "short" | "not_proven"; readonly verified: readonly [number, number] | null; readonly enclosure: CIv | null; readonly at: readonly [number, number] | null; readonly pieces: readonly CamRowPieceC[] }
export type CamVerdictC =
  | { readonly ok: true; readonly verdict: "clear" | "blocked" | "not_proven"; readonly verified: readonly [number, number]; readonly travelTo: number;
      readonly contact?: { readonly segment: number; readonly piece: string; readonly housing: string; readonly vertex: number; readonly at: readonly [number, number] };
      readonly liftOff?: { readonly segment: number; readonly follower: string; readonly at: readonly [number, number] };
      readonly rows: readonly CamOwnRow[] }
  | { readonly ok: false; readonly reason: CamFault; readonly segment?: number; readonly detail?: string };

export const CAM_SCHEMA = "mutiny.spatial/2";
export const CAM_VARIANT = "cam";

// ---------------------------------------------------------------- arithmetic (own)
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function up(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const down = (x: number) => -up(-x);
const iv = (lo: number, hi: number): CIv => [down(lo), up(hi)];
const P = (x: number): CIv => [x, x];
const add = (x: CIv, y: CIv) => iv(x[0] + y[0], x[1] + y[1]);
const sub = (x: CIv, y: CIv) => iv(x[0] - y[1], x[1] - y[0]);
function mul(x: CIv, y: CIv): CIv {
  const a = x[0] * y[0], b = x[0] * y[1], c = x[1] * y[0], d = x[1] * y[1];
  return iv(Math.min(a, b, c, d), Math.max(a, b, c, d));
}
function sq(x: CIv): CIv {
  if (x[0] >= 0) return iv(x[0] * x[0], x[1] * x[1]);
  if (x[1] <= 0) return iv(x[1] * x[1], x[0] * x[0]);
  return [0, up(Math.max(x[0] * x[0], x[1] * x[1]))];
}
const recip = (y: CIv): CIv => (y[0] > 0 || y[1] < 0 ? iv(1 / y[1], 1 / y[0]) : [-Infinity, Infinity]);
const div = (x: CIv, y: CIv) => mul(x, recip(y));
const hull = (x: CIv, y: CIv): CIv => [Math.min(x[0], y[0]), Math.max(x[1], y[1])];
const meet = (x: CIv, y: CIv): CIv => [Math.max(x[0], y[0]), Math.min(x[1], y[1])];
const holds = (outer: CIv, inner: CIv) => outer[0] <= inner[0] && outer[1] >= inner[1];
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isIv = (x: unknown): x is CIv => Array.isArray(x) && x.length === 2 && fin(x[0]) && fin(x[1]) && x[0] <= x[1];
const isV3 = (p: unknown): p is V3 => Array.isArray(p) && p.length === 3 && p.every(fin);
const isV2 = (p: unknown): p is V2 => Array.isArray(p) && p.length === 2 && p.every(fin);

/** π ∈ [Math.PI, Math.PI + 2⁻⁵¹]. */
const PI_C: CIv = [Math.PI, Math.PI + 2 ** -51];
const D2R: CIv = iv(PI_C[0] / 180, PI_C[1] / 180);
const EPS = Number.EPSILON;
const libm = (f: (t: number) => number, t: number): CIv => { const v = f(t), w = 8 * (Math.abs(v) * EPS + 2 ** -1074) + 2 ** -90; return [v - w, v + w]; };
/** Whether some (q/2 + 2k)·π may lie in t, every candidate k enclosed with π's enclosure. */
function peak(t: CIv, q: number): boolean {
  const k0 = Math.floor(t[0] / (2 * Math.PI)) - 2, k1 = Math.ceil(t[1] / (2 * Math.PI)) + 2;
  for (let k = k0; k <= k1; k++) {
    const c = q / 2 + 2 * k, p = c >= 0 ? iv(c * PI_C[0], c * PI_C[1]) : iv(c * PI_C[1], c * PI_C[0]);
    if (p[1] >= t[0] && p[0] <= t[1]) return true;
  }
  return false;
}
function trigC(f: (t: number) => number, t: CIv, maxQ: number, minQ: number): CIv {
  if (!(t[1] - t[0] < 6) || !(Math.abs(t[0]) < 1e6 && Math.abs(t[1]) < 1e6)) return [-1, 1];
  const a = libm(f, t[0]), b = libm(f, t[1]);
  return [peak(t, minQ) ? -1 : Math.max(-1, Math.min(a[0], b[0])), peak(t, maxQ) ? 1 : Math.min(1, Math.max(a[1], b[1]))];
}
const cosC = (t: CIv) => trigC(Math.cos, t, 0, 2);
const sinC = (t: CIv) => trigC(Math.sin, t, 1, 3);

// ---------------------------------------------------------------- digest (own canonical JSON + SHA-256)
function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v !== null && typeof v === "object") {
    const e = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(e.map(([k, x]) => [k, sortKeys(x)]));
  }
  return v;
}
function finiteAll(v: unknown): boolean {
  if (typeof v === "number") return Number.isFinite(v);
  if (Array.isArray(v)) return v.every(finiteAll);
  if (v && typeof v === "object") return Object.values(v).every(finiteAll);
  return true;
}
const K256 = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];
function sha256Hex(s: string): string {
  const msg = new TextEncoder().encode(s), n = ((msg.length + 9 + 63) >> 6) << 6, b = new Uint8Array(n);
  b.set(msg); b[msg.length] = 0x80;
  const dv = new DataView(b.buffer), bits = msg.length * 8;
  dv.setUint32(n - 8, Math.floor(bits / 2 ** 32)); dv.setUint32(n - 4, bits >>> 0);
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], w = new Uint32Array(64);
  const rot = (x: number, r: number) => (x >>> r) | (x << (32 - r));
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + 4 * i);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15]!, y = w[i - 2]!;
      w[i] = (w[i - 16]! + (rot(x, 7) ^ rot(x, 18) ^ (x >>> 3)) + w[i - 7]! + (rot(y, 17) ^ rot(y, 19) ^ (y >>> 10))) >>> 0;
    }
    let [a, bb, c, d, e, f, g, hh] = h as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K256[i]! + w[i]!) >>> 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (h[0]! + a) >>> 0; h[1] = (h[1]! + bb) >>> 0; h[2] = (h[2]! + c) >>> 0; h[3] = (h[3]! + d) >>> 0;
    h[4] = (h[4]! + e) >>> 0; h[5] = (h[5]! + f) >>> 0; h[6] = (h[6]! + g) >>> 0; h[7] = (h[7]! + hh) >>> 0;
  }
  return h.map((x) => x.toString(16).padStart(8, "0")).join("");
}
/** "sha256:" + hex of the canonical JSON (keys sorted). Throws on a non-finite number. */
export function camDigest(part: unknown): string {
  if (!finiteAll(part)) throw new Error("non-finite number in a witness part");
  return `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;
}
/** Stored paths (spatial-schema.ts): the proof's layout and every number through engine trig, sealed as written. */
export const CAM_TRAVEL_STORED: readonly string[] = ["segments", "rows[].enclosure", "rows[].pieces", "rows[].at", "halt.detail"];
export const CAM_OBSTACLES_STORED: readonly string[] = ["claims"];
function declaredView(v: unknown, stored: readonly string[], p = ""): unknown {
  if (Array.isArray(v)) return v.map((x) => declaredView(x, stored, `${p}[]`));
  if (v !== null && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) { const q = p ? `${p}.${k}` : k; if (!stored.includes(q)) o[k] = declaredView(x, stored, q); }
    return o;
  }
  return v;
}
/** The four digests of a cam witness, from the witness as written (its own digests ignored). */
export function camSeals(w: CamWitnessC): { travelDigest: string; obstacleDigest: string; storedDigest: string; digest: string } {
  const travelDigest = camDigest(declaredView(w.travel, CAM_TRAVEL_STORED));
  const obstacleDigest = camDigest(declaredView(w.obstacles, CAM_OBSTACLES_STORED));
  const { digest: _d, storedDigest: _s, ...body } = w;
  const { travel: _t, obstacles: _o, ...head } = body;
  return { travelDigest, obstacleDigest, storedDigest: camDigest(body), digest: camDigest(head) };
}
/** A cam witness with every digest written afresh (the obstacle part's travelDigest too). */
export function sealCam<W extends CamWitnessC>(w: W): W {
  const x = { ...w, schema: CAM_SCHEMA, kind: "crossed", variant: CAM_VARIANT };
  const t = camSeals(x).travelDigest, y = { ...x, travelDigest: t, obstacles: { ...x.obstacles, travelDigest: t } };
  const z = { ...y, obstacleDigest: camSeals(y).obstacleDigest }, s = camSeals(z);
  return { ...z, storedDigest: s.storedDigest, digest: s.digest } as W;
}

// ---------------------------------------------------------------- the spec (own)
/** The spec's problem, or null. Each follower's track index alongside. */
export function camSpecProblem(spec: CamSpecC): string | null {
  if (!spec || !Array.isArray(spec.tracks) || !Array.isArray(spec.followers) || !spec.followers.length || !fin(spec.from) || !fin(spec.to) || spec.from === spec.to) return "spec";
  if (Math.abs(spec.from) > 1e6 || Math.abs(spec.to) > 1e6) return "the cam's range must lie within ±10⁶°";
  if (spec.speed !== undefined && !(spec.speed && fin(spec.speed.omega) && spec.speed.omega >= 0)) return "speed.omega must be a finite number ≥ 0";
  const tids = spec.tracks.map((t) => t?.id);
  if (new Set(tids).size !== tids.length || tids.some((x) => typeof x !== "string")) return "track ids must be distinct strings";
  for (const t of spec.tracks) {
    if (!fin(t.base) || !Array.isArray(t.pieces) || !t.pieces.length) return `track ${t.id}: base and pieces`;
    let at = 0, sum = 0;
    for (const p of t.pieces) {
      if (!p || !fin(p.from) || !fin(p.to) || !fin(p.rise) || p.from !== at || !(p.to > p.from) || !(p.law === "dwell" || p.law === "harmonic" || p.law === "cycloidal")) return `track ${t.id}: the pieces must tile [0, 360) in order`;
      if (p.law === "dwell" && p.rise !== 0) return `track ${t.id}: a dwell has no rise`;
      at = p.to; sum += p.rise;
    }
    if (at !== 360 || sum !== 0) return `track ${t.id}: the pieces must end at 360 and their rises sum to 0`;
  }
  const fids = spec.followers.map((f) => f?.id);
  if (new Set(fids).size !== fids.length || fids.some((x) => typeof x !== "string")) return "follower ids must be distinct strings";
  for (const f of spec.followers) {
    if (!tids.includes(f.track) || !fin(f.azimuth) || !fin(f.zero) || (f.closure !== "groove" && f.closure !== "face")) return `follower ${f.id}: track, azimuth, zero, closure`;
    if (f.closure === "face") {
      if (f.side !== "minus" && f.side !== "plus") return `follower ${f.id}: a face needs its side`;
      const h = f.hold;
      if (!h || !h.spring || !isV2(h.spring.at) || !isV2(h.spring.dir) || !fin(h.spring.preload) || !fin(h.spring.rate) || !fin(h.mass) || !(h.mass >= 0)) return `follower ${f.id}: a face needs a hold (spring at, dir, preload, rate; mass ≥ 0)`;
    } else if (f.hold !== undefined || f.side !== undefined) return `follower ${f.id}: a groove takes no hold and no side`;
    if (f.kind === "slide") { if (!fin(f.radius)) return `follower ${f.id}: radius`; }
    else if (f.kind === "rocker") { if (!isV2(f.pivot) || !fin(f.arm) || !(f.arm > 0) || !fin(f.reference) || Math.abs(f.reference) > 1e5) return `follower ${f.id}: pivot, arm > 0, reference`; }
    else return `follower ${String((f as { id: unknown }).id)}: kind slide or rocker`;
  }
  for (const r of spec.requirements ?? []) {
    if (!r || typeof r.id !== "string" || !fids.includes(r.follower) || !r.stroke || !fin(r.stroke.from) || !fin(r.stroke.to)) return "requirement: id, follower, stroke";
    if (r.kind === "lift") {
      if (!fin(r.atLeast) || (r.point === undefined) !== (r.dir === undefined) || (r.point !== undefined && (!isV2(r.point) || !isV2(r.dir)))) return `requirement ${r.id}: atLeast, point and dir together`;
    } else if (r.kind === "seated") {
      if (spec.followers.find((f) => f.id === r.follower)!.closure !== "face") return `requirement ${r.id}: seated is for a face follower`;
    } else return `requirement ${String((r as { id: unknown }).id)}: kind lift or seated`;
  }
  if (spec.requirements && new Set(spec.requirements.map((r) => r.id)).size !== spec.requirements.length) return "requirement ids must be distinct";
  return null;
}

// ---------------------------------------------------------------- the track (own)
interface LawEnc { c: CIv; c1: CIv; c2: CIv }
const TWO_PI: CIv = iv(2 * PI_C[0], 2 * PI_C[1]);
function pieceAt(p: CamLawPieceC, X: CIv, beta: CIv, c0: CIv, at: (x: number) => CIv): LawEnc {
  const h = P(p.rise);
  if (p.law === "dwell") return { c: c0, c1: [0, 0], c2: [0, 0] };
  const c = hull(at(X[0]), at(X[1]));
  if (p.law === "harmonic") {
    const t = mul(PI_C, X);
    return { c, c1: div(mul(mul(h, PI_C), sinC(t)), mul(P(2), beta)), c2: div(mul(mul(h, sq(PI_C)), cosC(t)), mul(P(2), sq(beta))) };
  }
  const t = mul(TWO_PI, X);
  return { c, c1: mul(div(h, beta), sub(P(1), cosC(t))), c2: div(mul(mul(TWO_PI, h), sinC(t)), sq(beta)) };
}
/** c, c′, c″ over a timing interval U (degrees), the hull over every piece U may touch. */
export function camLawEnclose(track: CamTrackC, U: CIv): LawEnc | null {
  if (!(U[1] - U[0] < 360)) return null;
  const k = Math.floor(U[0] / 360), V = sub(U, P(360 * k));
  let out: LawEnc | null = null, c0: CIv = P(track.base);
  for (const p of track.pieces) {
    const beta = sub(P(p.to), P(p.from)), cStart = c0;
    for (const shift of [-360, 0, 360]) {
      const A = add(P(p.from), P(shift)), B = add(P(p.to), P(shift));
      const W: CIv = [Math.max(V[0], A[0]), Math.min(V[1], B[1])];
      if (!(W[0] <= W[1])) continue;
      const X = meet(div(sub(W, A), beta), [0, 1]);
      if (!(X[0] <= X[1])) continue;
      const at = (x: number): CIv => {
        const xi = P(x), h = P(p.rise);
        if (p.law === "harmonic") return add(cStart, mul(mul(h, P(0.5)), sub(P(1), cosC(mul(PI_C, xi)))));
        return add(cStart, mul(h, sub(xi, div(sinC(mul(TWO_PI, xi)), TWO_PI))));
      };
      const e = pieceAt(p, X, beta, cStart, at);
      out = out ? { c: hull(out.c, e.c), c1: hull(out.c1, e.c1), c2: hull(out.c2, e.c2) } : e;
    }
    c0 = add(c0, P(p.rise));
  }
  return out;
}

// ---------------------------------------------------------------- followers (own)
type Rocker = Extract<CamFollowerC, { kind: "rocker" }>;
/** G(φ; C) and ∂G/∂φ (per degree) for a rocker. */
function rockerG(f: Rocker, X: CIv, C: CIv): { g: CIv; gx: CIv } {
  const t = mul(X, D2R);
  return { g: sub(add(P(f.pivot[0]), mul(P(f.arm), cosC(t))), C), gx: mul(mul(P(-f.arm), sinC(t)), D2R) };
}
function krawczyk(f: Rocker, X: CIv, C: CIv, y: number | undefined): boolean {
  if (!isIv(X)) return false;
  const m = X[0] / 2 + X[1] / 2, J = rockerG(f, X, C).gx;
  let yy = y;
  if (yy === undefined) { const jm = rockerG(f, P(m), C).gx; yy = 1 / (jm[0] / 2 + jm[1] / 2); }
  if (!fin(yy)) return false;
  const Y = P(yy), K = add(sub(P(m), mul(Y, rockerG(f, P(m), C).g)), mul(sub(P(1), mul(Y, J)), sub(X, P(m))));
  return K[0] > X[0] && K[1] < X[1];
}
/** A body point's (x, r, t) over the follower's box. */
function bodyPoint(f: CamFollowerC, q: CIv, b: V3 | V2): [CIv, CIv, CIv] {
  const bt = P(b.length === 3 ? b[2] : 0);
  if (f.kind === "slide") return [add(q, P(b[0])), add(P(f.radius), P(b[1])), bt];
  const t = mul(q, D2R), c = cosC(t), s = sinC(t);
  return [add(P(f.pivot[0]), sub(mul(P(b[0]), c), mul(P(b[1]), s))), add(P(f.pivot[1]), add(mul(P(b[0]), s), mul(P(b[1]), c))), bt];
}
/** ∂p/∂q of a body point: per mm (slide), per radian (rocker). */
function bodyRate(f: CamFollowerC, q: CIv, b: V2): [CIv, CIv] {
  if (f.kind === "slide") return [[1, 1], [0, 0]];
  const t = mul(q, D2R), c = cosC(t), s = sinC(t);
  return [sub(mul(P(-b[0]), s), mul(P(b[1]), c)), sub(mul(P(b[0]), c), mul(P(b[1]), s))];
}
/** S = (inertia − Q)·G_q·σ over a segment: > 0 the cam pushes (held), < 0 it would pull (off). */
function seatS(f: CamFollowerC, q: CIv, law: LawEnc, omega: number): CIv {
  const h = f.hold!, sigma = f.side === "minus" ? 1 : -1, w2 = P(omega * omega);
  let acc: CIv, gq: CIv;
  if (f.kind === "slide") { acc = mul(law.c2, w2); gq = [1, 1]; }
  else {
    const t = mul(q, D2R), s = sinC(t), c = cosC(t), Ls = mul(P(f.arm), s);
    const ft = div(mul(P(-1), law.c1), Ls), ftt = div(mul(P(-1), add(law.c2, mul(mul(P(f.arm), c), sq(ft)))), Ls);
    acc = mul(ftt, w2); gq = mul(P(-f.arm), s);
  }
  const inertia = div(mul(P(h.mass), acc), P(1000));
  const p = bodyPoint(f, q, h.spring.at), p0 = bodyPoint(f, P(f.zero), h.spring.at), d = h.spring.dir;
  const comp = mul(P(-1), add(mul(sub(p[0], p0[0]), P(d[0])), mul(sub(p[1], p0[1]), P(d[1]))));
  const F = add(P(h.spring.preload), mul(P(h.spring.rate), comp)), [vx, vr] = bodyRate(f, q, h.spring.at);
  const Q = mul(F, add(mul(P(d[0]), vx), mul(P(d[1]), vr)));
  return mul(mul(sub(inertia, Q), gq), P(sigma));
}
/** A row's value over a follower box: the point's displacement along dir from its place at zero, or q − zero. */
function liftOf(f: CamFollowerC, q: CIv, point: V2 | undefined, dir: V2 | undefined): CIv {
  if (!point || !dir) return sub(q, P(f.zero));
  const p = bodyPoint(f, q, point), p0 = bodyPoint(f, P(f.zero), point);
  return add(mul(sub(p[0], p0[0]), P(dir[0])), mul(sub(p[1], p0[1]), P(dir[1])));
}
const faceVal = (p: [CIv, CIv, CIv], n: V3, o: number) => sub(add(add(mul(P(n[0]), p[0]), mul(P(n[1]), p[1])), mul(P(n[2]), p[2])), P(o));

// ---------------------------------------------------------------- the check
/** Re-check a crossed-cam witness in this file's own arithmetic. */
export function checkCamWitness(w: CamWitnessC): CamVerdictC {
  if (!w || w.schema !== CAM_SCHEMA) return { ok: false, reason: "schema" };
  if (w.kind !== "crossed" || w.variant !== CAM_VARIANT) return { ok: false, reason: "kind", detail: `a ${String(w.kind)}${w.variant ? `/${String(w.variant)}` : ""} witness: this checker reads kind "crossed", variant "cam"` };
  if (!w.travel || !w.obstacles) return { ok: false, reason: "schema" };
  try {
    if (typeof w.digest !== "string" || typeof w.storedDigest !== "string") return { ok: false, reason: "digest", detail: "no envelope digest" };
    const s = camSeals(w);
    if (s.travelDigest !== w.travelDigest || w.obstacles.travelDigest !== w.travelDigest) return { ok: false, reason: "travel-digest" };
    if (s.obstacleDigest !== w.obstacleDigest) return { ok: false, reason: "obstacle-digest" };
    if (s.storedDigest !== w.storedDigest) return { ok: false, reason: "stored-digest" };
    if (s.digest !== w.digest) return { ok: false, reason: "digest" };
  } catch { return { ok: false, reason: "digest" }; }
  const tr = w.travel, spec = tr.spec;
  const problem = camSpecProblem(spec);
  if (problem) return { ok: false, reason: "spec", detail: problem };
  const fl = spec.followers, nf = fl.length, tracks = fl.map((f) => spec.tracks.find((t) => t.id === f.track)!);
  const omega = spec.speed?.omega ?? 0;
  const segs = tr.segments;
  if (!Array.isArray(segs)) return { ok: false, reason: "segment-shape" };

  // The travel: contiguous segments from the spec's start toward its end; each follower's box proven.
  const dir = Math.sign(spec.to - spec.from), laws: LawEnc[][] = [];
  for (const [i, seg] of segs.entries()) {
    if (!seg || !fin(seg.from) || !fin(seg.to) || Math.sign(seg.to - seg.from) !== dir) return { ok: false, reason: "segment-range", segment: i };
    if (seg.from !== (i ? segs[i - 1]!.to : spec.from) || (seg.to - spec.to) * dir > 0) return { ok: false, reason: "segment-range", segment: i };
    if (!Array.isArray(seg.followers) || seg.followers.length !== nf) return { ok: false, reason: "segment-shape", segment: i };
    const T: CIv = [Math.min(seg.from, seg.to), Math.max(seg.from, seg.to)], own: LawEnc[] = [];
    for (const [k, f] of fl.entries()) {
      const b = seg.followers[k]!;
      if (!b || !isIv(b.box) || (b.y !== undefined && !fin(b.y))) return { ok: false, reason: "segment-shape", segment: i };
      const law = camLawEnclose(tracks[k]!, sub(T, P(f.azimuth)));
      if (!law) return { ok: false, reason: "segment-range", segment: i, detail: "a segment spans a full turn" };
      own.push(law);
      if (f.kind === "slide") { if (!holds(b.box, law.c)) return { ok: false, reason: "box", segment: i, detail: f.id }; continue; }
      if (!(b.box[1] - b.box[0] < 180) || !krawczyk(f, b.box, law.c, b.y)) return { ok: false, reason: "krawczyk", segment: i, detail: f.id };
      if (i) {
        const p = segs[i - 1]!.followers[k]!.box;
        if (!(p[1] >= b.box[0] && b.box[1] >= p[0])) return { ok: false, reason: "join", segment: i, detail: f.id };
      } else if (!(b.box[0] <= f.reference && f.reference <= b.box[1])) return { ok: false, reason: "reference", detail: f.id };
    }
    laws.push(own);
  }
  const end = segs.length ? segs.at(-1)!.to : spec.from;
  if (tr.certifiedTo !== end) return { ok: false, reason: "travel-state" };
  if (tr.state === "certified" ? end !== spec.to || tr.halt !== undefined : tr.state !== "halted" || end === spec.to || !tr.halt || typeof tr.halt.reason !== "string") return { ok: false, reason: "travel-state" };

  // Obstacles and seats: one claim per segment, re-derived.
  const ob = w.obstacles, pieces = ob.pieces, housings = ob.housings;
  if (!Array.isArray(pieces) || !Array.isArray(housings) || !Array.isArray(ob.claims) || ob.claims.length !== segs.length) return { ok: false, reason: "obstacle-input" };
  const fids = fl.map((f) => f.id), pieceF: number[] = [], housingF: number[] = [];
  for (const p of pieces) {
    const k = p ? fids.indexOf(p.follower) : -1;
    if (!p || typeof p.id !== "string" || k < 0 || !Array.isArray(p.vertices) || !p.vertices.length || !p.vertices.every(isV3)) return { ok: false, reason: "obstacle-input" };
    pieceF.push(k);
  }
  for (const h of housings) {
    const k = h ? fids.indexOf(h.follower) : -1;
    if (!h || typeof h.id !== "string" || k < 0 || !Array.isArray(h.faces) || !h.faces.length || !h.faces.every((x: { n: V3; o: number }) => x && isV3(x.n) && fin(x.o))) return { ok: false, reason: "obstacle-input" };
    housingF.push(k);
  }
  if (new Set(pieces.map((p) => p.id)).size !== pieces.length || new Set(housings.map((x) => x.id)).size !== housings.length) return { ok: false, reason: "obstacle-input" };
  const pairs: [number, number][] = [];
  for (const [pi] of pieces.entries()) for (const [hi] of housings.entries()) if (pieceF[pi] === housingF[hi]) pairs.push([pi, hi]);
  let contact: { segment: number; piece: string; housing: string; vertex: number; at: readonly [number, number] } | undefined;
  let liftOff: { segment: number; follower: string; at: readonly [number, number] } | undefined;
  let firstNotClear: number | undefined;
  for (const [i, c] of ob.claims.entries()) {
    const seg = segs[i]!, at: readonly [number, number] = [Math.min(seg.from, seg.to), Math.max(seg.from, seg.to)];
    if (!c || !Array.isArray(c.seats) || c.seats.length !== nf || !c.obstacle) return { ok: false, reason: "obstacle-input", segment: i };
    let offAt = -1;
    for (const [k, f] of fl.entries()) {
      const st = c.seats[k];
      if (st === "possible") continue;
      if (st !== "held" && st !== "off") return { ok: false, reason: "obstacle-input", segment: i };
      if (f.closure === "groove") { if (st === "off") return { ok: false, reason: "seat", segment: i, detail: `${f.id} is in a groove: it cannot lift off` }; continue; }
      const S = seatS(f, seg.followers[k]!.box, laws[i]![k]!, omega);
      if (st === "held" ? !(S[0] > 0) : !(S[1] < 0)) return { ok: false, reason: "seat", segment: i, detail: `${f.id} is not proven ${st}` };
      if (st === "off") { if (offAt >= 0) return { ok: false, reason: "seat", segment: i }; offAt = k; }
    }
    const o = c.obstacle;
    if (o.status === "clear") {
      if (!Array.isArray(o.forms) || o.forms.length !== pairs.length) return { ok: false, reason: "obstacle-clear", segment: i };
      for (const [j, [pi, hi]] of pairs.entries()) {
        const p = pieces[pi]!, h = housings[hi]!, k = pieceF[pi]!, face = h.faces[o.forms[j]!];
        if (!Number.isInteger(o.forms[j]) || !face) return { ok: false, reason: "obstacle-clear", segment: i };
        const box = seg.followers[k]!.box;
        if (!p.vertices.every((v: V3) => faceVal(bodyPoint(fl[k]!, box, v), face.n, face.o)[0] > 0)) return { ok: false, reason: "obstacle-clear", segment: i, detail: `${p.id} / ${h.id}` };
      }
    } else if (o.status === "contact") {
      const pi = pieces.findIndex((p) => p.id === o.piece), hi = housings.findIndex((x) => x.id === o.housing);
      const p = pieces[pi], h = housings[hi];
      if (!p || !h || pieceF[pi] !== housingF[hi] || !Number.isInteger(o.vertex) || !p.vertices[o.vertex]) return { ok: false, reason: "obstacle-contact", segment: i };
      const k = pieceF[pi]!, pt = bodyPoint(fl[k]!, seg.followers[k]!.box, p.vertices[o.vertex]!);
      if (!h.faces.every((x: { n: V3; o: number }) => faceVal(pt, x.n, x.o)[1] < 0)) return { ok: false, reason: "obstacle-contact", segment: i, detail: `${p.id} vertex ${o.vertex} is not proven inside ${h.id}` };
      if (i !== segs.length - 1) return { ok: false, reason: "obstacle-contact", segment: i, detail: "the travel goes on past a contact" };
      // The premise: the piece's follower held on its cam on every segment up to and through this one.
      for (let j = 0; j <= i; j++) if (ob.claims[j]!.seats[k] !== "held") return { ok: false, reason: "premise", segment: j, detail: `a contact on ${fl[k]!.id}, which may have left its cam before it` };
      contact = { segment: i, piece: p.id, housing: h.id, vertex: o.vertex, at };
    } else if (o.status !== "possible") return { ok: false, reason: "obstacle-input", segment: i };
    if (offAt >= 0) {
      if (i !== segs.length - 1) return { ok: false, reason: "seat", segment: i, detail: "the travel goes on past a lift-off" };
      if (contact) return { ok: false, reason: "premise", segment: i, detail: "a lift-off and a contact in one segment" };
      for (let j = 0; j < i; j++) if (ob.claims[j]!.obstacle.status !== "clear") return { ok: false, reason: "premise", segment: j, detail: "a lift-off after a housing contact may have stopped the cam" };
      liftOff = { segment: i, follower: fl[offAt]!.id, at };
    }
    if (firstNotClear === undefined && !(o.status === "clear" && c.seats.every((s: CamSeat) => s === "held"))) firstNotClear = i;
  }
  const verdict = contact ? "blocked" : tr.state === "certified" && firstNotClear === undefined ? "clear" : "not_proven";
  const clearEnd = firstNotClear !== undefined ? segs[firstNotClear]!.from : end;
  const verified: [number, number] = [Math.min(spec.from, clearEnd), Math.max(spec.from, clearEnd)];
  if (ob.verdict !== verdict && ob.verdict !== "not_proven") return { ok: false, reason: "verdict", detail: `claimed ${ob.verdict}, re-derived ${verdict}` };
  // The stop: contact exactly when a contact stands, lift-off exactly when an off does, certified only on a clear.
  if ((ob.stop === "contact") !== !!contact || (ob.stop === "lift-off") !== !!liftOff || (ob.stop === "certified" && ob.verdict !== "clear") || (ob.verdict === "clear" && ob.stop !== "certified"))
    return { ok: false, reason: "verdict", detail: `stop ${String(ob.stop)}` };
  if (!Array.isArray(ob.verified) || ob.verified[0] !== verified[0] || ob.verified[1] !== verified[1]) return { ok: false, reason: "verified" };

  // Requirement rows.
  const reqs = spec.requirements ?? [];
  if (!Array.isArray(tr.rows)) return { ok: false, reason: "row-input" };
  const rows: CamOwnRow[] = reqs.map((r) => rowOwn(r, fl, segs, ob.claims, liftOff));
  if (tr.rows.length !== reqs.length) return { ok: false, reason: "row-missing" };
  for (const [i, r] of reqs.entries()) {
    const o = rows[i]!, c = tr.rows.find((x) => x?.id === r.id);
    if (!c) return { ok: false, reason: "row-missing", detail: r.id };
    if (c.kind !== r.kind) return { ok: false, reason: "row-spec", detail: r.id };
    if (!Array.isArray(c.pieces) || c.pieces.length !== o.pieces.length || (o.enclosure === null ? c.enclosure !== null : !isIv(c.enclosure))) return { ok: false, reason: "row-enclosure", detail: r.id };
    for (const [j, p] of o.pieces.entries()) {
      const q = c.pieces[j]!;
      if (!q || q.from !== p.from || q.to !== p.to || !isIv(q.value) || !holds(q.value, p.value)) return { ok: false, reason: "row-enclosure", detail: r.id, segment: j };
    }
    if (o.enclosure !== null && !holds(c.enclosure!, o.enclosure)) return { ok: false, reason: "row-enclosure", detail: r.id };
    const same = c.verified === null ? o.verified === null : o.verified !== null && Array.isArray(c.verified) && c.verified[0] === o.verified[0] && c.verified[1] === o.verified[1];
    if (!same) return { ok: false, reason: "row-range", detail: r.id };
    if (c.status !== o.status && c.status !== "not_proven") return { ok: false, reason: "row-status", detail: r.id };
    if (c.status === "short" || c.status === "met") {
      if (r.kind === "seated" && c.status === "short" && !(Array.isArray(c.at) && liftOff && c.at[0] === liftOff.at[0] && c.at[1] === liftOff.at[1])) return { ok: false, reason: "row-status", detail: r.id };
      if (r.kind === "lift" && c.status === "met") {
        // A met lift names its witness: a segment this file finds wholly at or above atLeast.
        const wit = o.pieces.find((p) => Array.isArray(c.at) && Math.min(p.from, p.to) === c.at[0] && Math.max(p.from, p.to) === c.at[1]);
        if (!wit || !(wit.value[0] >= r.atLeast)) return { ok: false, reason: "row-status", detail: r.id };
      }
    }
  }
  return { ok: true, verdict, verified, travelTo: end, ...(contact ? { contact } : {}), ...(liftOff ? { liftOff } : {}), rows };
}

function rowOwn(r: CamRequirementC, fl: readonly CamFollowerC[], segs: readonly CamSegmentC[], claims: readonly CamSegmentClaimC[], liftOff: { segment: number; follower: string; at: readonly [number, number] } | undefined): CamOwnRow {
  const k = fl.findIndex((f) => f.id === r.follower), f = fl[k]!;
  const lo = Math.min(r.stroke.from, r.stroke.to), hi = Math.max(r.stroke.from, r.stroke.to);
  // The segments where this follower is held, from the start.
  let n = 0;
  while (n < segs.length && claims[n]!.seats[k] === "held") n++;
  const held = segs.slice(0, n), pieces: CamRowPieceC[] = [];
  let verified: [number, number] | null = null;
  if (held.length) {
    const s0 = Math.min(held[0]!.from, held.at(-1)!.to), s1 = Math.max(held[0]!.from, held.at(-1)!.to), v0 = Math.max(s0, lo), v1 = Math.min(s1, hi);
    verified = v0 <= v1 ? [v0, v1] : null;
  }
  const whole = verified !== null && verified[0] <= lo && verified[1] >= hi;
  if (r.kind === "seated") {
    const off = liftOff && liftOff.follower === f.id && liftOff.at[1] > lo && liftOff.at[0] < hi ? liftOff : undefined;
    return { id: r.id, status: off ? "short" : whole ? "met" : "not_proven", verified, enclosure: null, at: off ? off.at : null, pieces };
  }
  for (const seg of held) {
    const a = Math.min(seg.from, seg.to), b = Math.max(seg.from, seg.to);
    if (!(lo === hi ? a <= lo && lo <= b : a < hi && b > lo)) continue;
    pieces.push({ from: seg.from, to: seg.to, value: liftOf(f, seg.followers[k]!.box, r.point, r.dir) });
  }
  const enclosure = pieces.length ? pieces.map((p) => p.value).reduce(hull) : null;
  const best = pieces.reduce<CamRowPieceC | null>((x, p) => (!x || p.value[0] > x.value[0] ? p : x), null);
  const status = best && best.value[0] >= r.atLeast ? "met" : whole && pieces.length && pieces.every((p) => p.value[1] < r.atLeast) ? "short" : "not_proven";
  const at = best ? ([Math.min(best.from, best.to), Math.max(best.from, best.to)] as const) : null;
  return { id: r.id, status, verified, enclosure, at, pieces };
}
