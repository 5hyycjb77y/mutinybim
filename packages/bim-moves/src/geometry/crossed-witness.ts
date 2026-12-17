// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for the 3D tier "M" (crossed.ts): bodies turning on fixed axes in different world planes,
 * coupled by ratio rows (bevel, worm) and the Hooke closed-form row (Cardan joint), with requirement rows and
 * contact against fixed bored walls. Witness schema `mutiny.spatial/2`, kind "crossed" (the envelope and its digest
 * rule are spatial-schema.ts; this file keeps the literal and its own stored-path table). Any other kind is refused
 * ("kind"). Read as "legacy schema", digests checked as they were written then: `mutiny.spatial/1` (round 14, digests
 * over every number, engine trig included) and `mutiny.witness.spatial/1` (no envelope `digest`).
 *
 * ZERO IMPORTS. Its own interval arithmetic (each result rounded to nearest, then stepped one float outward), its
 * own cos and sin (Math.cos/sin widened by 8 ulps, with every peak k·π/2 located against an enclosure of π), its
 * own canonical JSON and SHA-256 for the digests (over the witness as written, never over a number it computed). Nothing is read from the solver; every number the witness
 * states is either an input (the spec), a certificate this file re-verifies (boxes, preconditioners), or a claim
 * this file re-derives and compares (β, requirement rows, obstacle forms, the verdict, the verified range).
 *
 * What it re-derives, per stored segment [t0, t1] of the driver (degrees), bodies in solve order:
 *   - the solve order from the spec: the driver first, then each row brings in exactly one new body (the child);
 *   - each Hooke row's cos β from the two axes, cos β = d̂_in·d̂_out; it must exceed cos 75° (β near or past 90°
 *     refuses: a witness that certifies travel there is rejected "beta");
 *   - each child's box X and midpoint box: a scalar parametric Krawczyk test
 *       K = m − y·G(m, P) + (1 − y·∂G/∂x(X, P))·(X − m) ⊂ int X,
 *     P the parent's box over the segment (or its midpoint box), y the stored preconditioner if any (any finite
 *     float is sound) else this file's own. This proves: for every driver value in the segment, exactly one root
 *     of the row in X;
 *   - joins: consecutive segments meet end to end from the spec's start; a child's boxes in consecutive segments
 *     overlap and their hull is narrower than 180° (Hooke roots repeat every 180°: that keeps one branch, so the
 *     angle follows the input continuously through 90°, never an atan jump); the reference pose lies in the
 *     first segment's boxes, which names the branch;
 *   - rates dθ/dt over each segment: the driver's is 1; a Hooke child's is −(∂G/∂parent)/(∂G/∂child) times the
 *     parent's; a ratio child's is ratio times the parent's. Each body's angle over the segment is then enclosed
 *     by box ∩ (mid + rate·(T − tm)) (mean value);
 *   - requirement rows: "speed" encloses ω_body/ω_driver per segment (the rate) against a declared band;
 *     "phase" encloses θ_body − θ_driver − offset (mean value about the midpoint) against a tolerance. Status as
 *     the planar deviation row: short (a segment wholly outside, named), met (the whole stroke verified and every
 *     segment inside), else not_proven; a claim may under-claim not_proven, never more;
 *   - obstacle claims, one per segment: "clear" names for every (piece, wall) pair a convex free region that
 *     holds all the piece's vertices over the segment (bore: r² < bore², front: s > 0, behind: s < −thickness);
 *     "contact" names a vertex proven strictly inside the wall's material (−thickness < s < 0 and r² > bore²)
 *     at every driver value in the segment (only the last segment may say so); "possible" is an under-claim,
 *     accepted as is. s = (p − at)·n̂ and r² = ((p − at)·f̂₁)² + ((p − at)·f̂₂)² are each taken in centred form
 *     about the body's midpoint angle, intersected with the plain form;
 *   - the verdict: blocked if a contact claim stands; clear if the travel is certified to the spec's end and
 *     every segment is clear; else not_proven. The verified range is the clear prefix: [from, the start of the
 *     first segment that is not clear], or the last segment's end.
 *
 * Contact form: pieces are convex (declared, assumed). A vertex is in its piece exactly, so a vertex shown in the
 * open wall material is the point-in-two-tetrahedra certificate with the moving piece's tetrahedron collapsed
 * to that vertex and the wall's side given in closed form; it proves positive-volume overlap (Pro §4). Clear is
 * the containment of conv(vertices) in one convex free region (an infinite bore cylinder, or a half-space).
 */

export type CIv = readonly [number, number];
type V3 = readonly [number, number, number];

export interface CrossedAxisC { readonly at: V3; readonly dir: V3 }
export interface CrossedBodyC { readonly id: string; readonly axis: CrossedAxisC; readonly ref: V3 }
export type CrossedRowC =
  | { readonly kind: "ratio"; readonly from: string; readonly to: string; readonly ratio: number; readonly offset: number }
  | { readonly kind: "hooke"; readonly input: string; readonly output: string; readonly phase: number };
export interface CrossedPieceC { readonly id: string; readonly body: string; readonly vertices: readonly V3[] }
export interface BoredWallC { readonly id: string; readonly axis: CrossedAxisC; readonly bore: number; readonly thickness: number }
export type CrossedRequirementC =
  | { readonly id: string; readonly kind: "speed"; readonly body: string; readonly band: readonly [number, number]; readonly stroke: { readonly from: number; readonly to: number } }
  | { readonly id: string; readonly kind: "phase"; readonly body: string; readonly offset: number; readonly tolerance: number; readonly stroke: { readonly from: number; readonly to: number } };
export interface CrossedSpecC {
  readonly bodies: readonly CrossedBodyC[];
  readonly driver: string;
  readonly rows: readonly CrossedRowC[];
  readonly from: number;
  readonly to: number;
  readonly reference: Readonly<Record<string, number>>;
  readonly requirements?: readonly CrossedRequirementC[];
}
export interface CrossedBodyBox { readonly box: CIv; readonly mid: CIv; readonly y?: number }
export interface CrossedSegmentC { readonly from: number; readonly to: number; readonly bodies: readonly CrossedBodyBox[] }
export interface CrossedRowPieceC { readonly from: number; readonly to: number; readonly value: CIv }
export interface CrossedRowClaimC {
  readonly id: string;
  readonly kind: "speed" | "phase";
  readonly verified: readonly [number, number] | null;
  /** speed: the hull of the rate pieces. phase: [max least |e|, max most |e|]. null when no segment overlaps the stroke. */
  readonly enclosure: CIv | null;
  readonly status: "met" | "short" | "not_proven";
  readonly at: readonly [number, number] | null;
  readonly pieces: readonly CrossedRowPieceC[];
}
export interface CrossedBetaC { readonly row: number; readonly deg: number; readonly cos: CIv }
export interface CrossedTravelC {
  readonly spec: CrossedSpecC;
  readonly segments: readonly CrossedSegmentC[];
  readonly state: "certified" | "halted";
  readonly certifiedTo: number;
  readonly halt?: { readonly reason: string; readonly detail?: string };
  readonly betas: readonly CrossedBetaC[];
  readonly rows: readonly CrossedRowClaimC[];
  readonly assumes: readonly { readonly id: string; readonly statement: string }[];
  readonly arithmetic: string;
}
export type ObstacleFormC = "bore" | "front" | "behind";
export type CrossedSegmentClaimC =
  | { readonly status: "clear"; readonly forms: readonly ObstacleFormC[] }
  | { readonly status: "contact"; readonly piece: string; readonly wall: string; readonly vertex: number }
  /** Neither ruled out nor proven: an under-claim, accepted as is; no Clear past it. */
  | { readonly status: "possible" };
export interface CrossedObstaclesC {
  readonly travelDigest: string;
  readonly pieces: readonly CrossedPieceC[];
  readonly walls: readonly BoredWallC[];
  readonly claims: readonly CrossedSegmentClaimC[];
  readonly verdict: "clear" | "blocked" | "not_proven";
  readonly stop: string;
  readonly verified: readonly [number, number] | null;
}
export interface CrossedWitnessC {
  readonly schema: string;
  readonly kind: string;
  readonly travel: CrossedTravelC;
  readonly travelDigest: string;
  readonly obstacles: CrossedObstaclesC;
  readonly obstacleDigest: string;
  /** The envelope's declared digest (absent only under `mutiny.witness.spatial/1`). */
  readonly digest?: string;
  /** Every number as written (absent under the legacy schemas). */
  readonly storedDigest?: string;
}

export type CrossedFault =
  | "schema" | "kind" | "digest" | "travel-digest" | "obstacle-digest" | "stored-digest" | "spec" | "beta" | "reference" | "segment-range" | "segment-shape" | "krawczyk" | "join"
  | "travel-state" | "row-input" | "row-missing" | "row-spec" | "row-enclosure" | "row-range" | "row-status"
  | "obstacle-input" | "obstacle-clear" | "obstacle-contact" | "verdict" | "verified";
export interface CrossedOwnRow { readonly id: string; readonly status: "met" | "short" | "not_proven"; readonly verified: readonly [number, number] | null; readonly enclosure: CIv | null; readonly at: readonly [number, number] | null; readonly pieces: readonly CrossedRowPieceC[] }
export type CrossedVerdictC =
  | { readonly ok: true; readonly verdict: "clear" | "blocked" | "not_proven"; readonly verified: readonly [number, number] | null; readonly travelTo: number;
      readonly contact?: { readonly segment: number; readonly piece: string; readonly wall: string; readonly vertex: number; readonly at: readonly [number, number] };
      readonly betas: readonly { readonly row: number; readonly cos: CIv }[]; readonly rows: readonly CrossedOwnRow[];
      /** Set for a witness under the legacy schema string. */
      readonly legacy?: string }
  | { readonly ok: false; readonly reason: CrossedFault; readonly segment?: number; readonly detail?: string };

export const SPATIAL_SCHEMA = "mutiny.spatial/2";
/** The string crossed witnesses carried before the spatial envelope was unified (14 Dec 2026); still read. */
export const LEGACY_CROSSED_SCHEMA = "mutiny.witness.spatial/1";
/** Round 14's envelope (14 Dec 2026): digests over every number as written, engine trig included; still read. */
export const ROUND14_SPATIAL_SCHEMA = "mutiny.spatial/1";
/** β must stay below 75°: cos β above this (cos 75°). At 90° the Hooke row's ∂/∂θ₂ vanishes. */
export const COS_BETA_LIMIT = 0.25881904510252074;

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
const neg = (x: CIv): CIv => [-x[1], -x[0]];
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
const sqrtC = (x: CIv): CIv => iv(Math.sqrt(Math.max(0, x[0])), Math.sqrt(Math.max(0, x[1])));
const hull = (x: CIv, y: CIv): CIv => [Math.min(x[0], y[0]), Math.max(x[1], y[1])];
const meet = (x: CIv, y: CIv): CIv => [Math.max(x[0], y[0]), Math.min(x[1], y[1])];
const holds = (outer: CIv, inner: CIv) => outer[0] <= inner[0] && outer[1] >= inner[1];
const absC = (x: CIv): CIv => (x[0] >= 0 ? x : x[1] <= 0 ? [-x[1], -x[0]] : [0, Math.max(-x[0], x[1])]);
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isIv = (x: unknown): x is CIv => Array.isArray(x) && x.length === 2 && fin(x[0]) && fin(x[1]) && x[0] <= x[1];
const isV3 = (p: unknown): p is V3 => Array.isArray(p) && p.length === 3 && p.every(fin);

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
/** "sha256:" + hex of the canonical JSON (keys sorted, as bim-kernel's canonicalJson). Throws on a non-finite number. */
export function spatialDigest(part: unknown): string {
  if (!finiteAll(part)) throw new Error("non-finite number in a witness part");
  return `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;
}

/**
 * Stored paths (spatial-schema.ts): the proof's layout and every number that comes through engine trig, left out of
 * travelDigest, obstacleDigest and digest, and sealed as written by storedDigest. The rest is the question and its
 * answer.
 */
export const CROSSED_TRAVEL_STORED: readonly string[] = ["segments", "betas[].deg", "betas[].cos", "rows[].enclosure", "rows[].pieces", "rows[].at", "halt.detail"];
export const CROSSED_OBSTACLES_STORED: readonly string[] = ["claims"];
/** The declared view of a witness part: the part with its stored paths left out. */
export function declaredView(v: unknown, stored: readonly string[], p = ""): unknown {
  if (Array.isArray(v)) return v.map((x) => declaredView(x, stored, `${p}[]`));
  if (v !== null && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) { const q = p ? `${p}.${k}` : k; if (!stored.includes(q)) o[k] = declaredView(x, stored, q); }
    return o;
  }
  return v;
}
/** The four digests of a `mutiny.spatial/2` crossed witness, from the witness as written (its own digests ignored). */
export function crossedSeals(w: CrossedWitnessC): { travelDigest: string; obstacleDigest: string; storedDigest: string; digest: string } {
  const travelDigest = spatialDigest(declaredView(w.travel, CROSSED_TRAVEL_STORED));
  const obstacleDigest = spatialDigest(declaredView(w.obstacles, CROSSED_OBSTACLES_STORED));
  const { digest: _d, storedDigest: _s, ...body } = w;
  const { travel: _t, obstacles: _o, ...head } = body;
  return { travelDigest, obstacleDigest, storedDigest: spatialDigest(body), digest: spatialDigest(head) };
}
/** A crossed witness with every digest written afresh (the obstacle part's travelDigest too). */
export function sealCrossed<W extends CrossedWitnessC>(w: W): W {
  const x = { ...w, schema: SPATIAL_SCHEMA };
  const t = crossedSeals(x).travelDigest, y = { ...x, travelDigest: t, obstacles: { ...x.obstacles, travelDigest: t } };
  const z = { ...y, obstacleDigest: crossedSeals(y).obstacleDigest }, s = crossedSeals(z);
  return { ...z, storedDigest: s.storedDigest, digest: s.digest } as W;
}

// ---------------------------------------------------------------- geometry (own)
type IV3 = readonly [CIv, CIv, CIv];
const dot3 = (a: IV3, b: IV3) => add(add(mul(a[0], b[0]), mul(a[1], b[1])), mul(a[2], b[2]));
const cross3 = (a: IV3, b: IV3): IV3 => [sub(mul(a[1], b[2]), mul(a[2], b[1])), sub(mul(a[2], b[0]), mul(a[0], b[2])), sub(mul(a[0], b[1]), mul(a[1], b[0]))];
const scl3 = (s: CIv, a: IV3): IV3 => [mul(s, a[0]), mul(s, a[1]), mul(s, a[2])];
const add3 = (a: IV3, b: IV3): IV3 => [add(a[0], b[0]), add(a[1], b[1]), add(a[2], b[2])];
const sub3 = (a: IV3, b: IV3): IV3 => [sub(a[0], b[0]), sub(a[1], b[1]), sub(a[2], b[2])];
const pv = (v: V3): IV3 => [P(v[0]), P(v[1]), P(v[2])];
function unit(v: IV3): IV3 | null { const n = sqrtC(dot3(v, v)); return n[0] > 0 ? scl3(recip(n), v) : null; }
/** An orthonormal frame (d̂, ê₁, ê₂) from an axis direction and a reference vector, in intervals. */
function frame(dir: V3, ref: V3): { d: IV3; e1: IV3; e2: IV3 } | null {
  const d = unit(pv(dir)); if (!d) return null;
  const r = pv(ref), e1 = unit(sub3(r, scl3(dot3(r, d), d))); if (!e1) return null;
  return { d, e1, e2: cross3(d, e1) };
}
function wallFrame(dir: V3): { n: IV3; f1: IV3; f2: IV3 } | null {
  const h: V3 = Math.abs(dir[0]) < 0.9 * Math.hypot(dir[0], dir[1], dir[2]) ? [1, 0, 0] : [0, 1, 0];
  const f = frame(dir, h); return f && { n: f.d, f1: f.e1, f2: f.e2 };
}

// ---------------------------------------------------------------- the rows (own)
interface Step { readonly body: number; readonly parent: number; readonly row: CrossedRowC; readonly childIsInput: boolean; readonly c: CIv }
/** G and its two partials over child X and parent Pp (degrees), Hooke or ratio. */
function rowEval(s: Step, X: CIv, Pp: CIv): { g: CIv; gx: CIv; gp: CIv } {
  if (s.row.kind === "ratio") return { g: sub(sub(X, mul(P(s.row.ratio), Pp)), P(s.row.offset)), gx: [1, 1], gp: P(-s.row.ratio) };
  const ph = P(s.row.phase), a = mul(sub(s.childIsInput ? X : Pp, ph), D2R), b = mul(sub(s.childIsInput ? Pp : X, ph), D2R);
  const sa = sinC(a), ca = cosC(a), sb = sinC(b), cb = cosC(b), c = s.c;
  const g = sub(mul(c, mul(sa, cb)), mul(ca, sb));
  const ga = mul(D2R, add(mul(c, mul(ca, cb)), mul(sa, sb)));
  const gb = neg(mul(D2R, add(mul(c, mul(sa, sb)), mul(ca, cb))));
  return s.childIsInput ? { g, gx: ga, gp: gb } : { g, gx: gb, gp: ga };
}
/** Strict Krawczyk: does K ⊂ int X? y: the stored preconditioner, or this file's own. */
function krawczyk(s: Step, X: CIv, Pp: CIv, y: number | undefined): boolean {
  if (!(X[0] <= X[1]) || !fin(X[0]) || !fin(X[1])) return false;
  const m = X[0] / 2 + X[1] / 2, J = rowEval(s, X, Pp).gx;
  let yy = y;
  if (yy === undefined) { const jm = rowEval(s, P(m), P(Pp[0] / 2 + Pp[1] / 2)).gx; yy = 1 / (jm[0] / 2 + jm[1] / 2); }
  if (!fin(yy)) return false;
  const Y = P(yy), K = add(sub(P(m), mul(Y, rowEval(s, P(m), Pp).g)), mul(sub(P(1), mul(Y, J)), sub(X, P(m))));
  return K[0] > X[0] && K[1] < X[1];
}

function solveOrder(spec: CrossedSpecC): { steps: Step[]; ids: string[] } | string {
  if (!spec || !Array.isArray(spec.bodies) || !Array.isArray(spec.rows) || typeof spec.driver !== "string" || !fin(spec.from) || !fin(spec.to) || spec.from === spec.to || !spec.reference || typeof spec.reference !== "object") return "spec";
  const ids = spec.bodies.map((b) => b?.id);
  if (new Set(ids).size !== ids.length || ids.some((x) => typeof x !== "string")) return "spec";
  const idx = new Map(ids.map((id, i) => [id, i]));
  const frames = spec.bodies.map((b) => (b && b.axis && isV3(b.axis.at) && isV3(b.axis.dir) && isV3(b.ref) ? frame(b.axis.dir, b.ref) : null));
  if (frames.some((f) => !f) || !idx.has(spec.driver)) return "spec";
  const known = new Set([idx.get(spec.driver)!]), steps: Step[] = [];
  for (const r of spec.rows) {
    if (!r) return "spec";
    let a: number | undefined, b: number | undefined, c: CIv = [1, 1], childIsInput = false;
    if (r.kind === "ratio") {
      if (!fin(r.ratio) || !fin(r.offset)) return "spec";
      a = idx.get(r.from); b = idx.get(r.to);
      if (a === undefined || b === undefined || !known.has(a) || known.has(b)) return "spec";
      steps.push({ body: b, parent: a, row: r, childIsInput: false, c }); known.add(b); continue;
    }
    if (r.kind !== "hooke" || !fin(r.phase)) return "spec";
    a = idx.get(r.input); b = idx.get(r.output);
    if (a === undefined || b === undefined || a === b || known.has(a) === known.has(b)) return "spec";
    c = dot3(frames[a]!.d, frames[b]!.d);
    childIsInput = !known.has(a);
    const child = childIsInput ? a : b;
    steps.push({ body: child, parent: childIsInput ? b : a, row: r, childIsInput, c }); known.add(child);
  }
  if (known.size !== ids.length) return "spec";
  return { steps, ids: ids as string[] };
}

// ---------------------------------------------------------------- the check
interface Own { box: CIv; mid: CIv; rate: CIv; theta: CIv }

/** Each body's angle, rate and midpoint over one verified segment (index by body). */
function enclose(steps: readonly Step[], seg: CrossedSegmentC, nb: number, driver: number): Own[] | string {
  const T: CIv = [Math.min(seg.from, seg.to), Math.max(seg.from, seg.to)], tm = seg.from / 2 + seg.to / 2;
  const own: Own[] = new Array(nb);
  own[driver] = { box: T, mid: P(tm), rate: [1, 1], theta: T };
  for (const [k, s] of steps.entries()) {
    const st = seg.bodies[k]!, par = own[s.parent]!;
    if (!isIv(st.box) || !isIv(st.mid) || (st.y !== undefined && !fin(st.y))) return "segment-shape";
    if (!krawczyk(s, st.box, par.box, st.y) || !krawczyk(s, st.mid, par.mid, st.y)) return "krawczyk";
    if (!(st.box[0] <= st.mid[0] && st.mid[1] <= st.box[1])) return "krawczyk";
    let rate: CIv;
    if (s.row.kind === "ratio") rate = mul(P(s.row.ratio), par.rate);
    else {
      // −G_parent/G_child, met with its root-manifold value c/(1 − (1 − c²)·sin²(θi − ψ)) (or its inverse when the child is the input).
      const e = rowEval(s, st.box, par.box), plain = neg(div(e.gp, e.gx));
      const si = sinC(mul(sub(s.childIsInput ? st.box : par.theta, P(s.row.phase)), D2R)), n = sub(P(1), mul(sub(P(1), sq(s.c)), sq(si)));
      const m = meet(plain, s.childIsInput ? div(n, s.c) : div(s.c, n));
      rate = mul(m[0] <= m[1] ? m : plain, par.rate);
    }
    const mv = add(st.mid, mul(rate, sub(T, P(tm)))), th = meet(st.box, mv);
    own[s.body] = { box: st.box, mid: st.mid, rate, theta: th[0] <= th[1] ? th : st.box };
  }
  return own;
}

/** A vertex's s, a₁, a₂ (wall frame) as functions of its body's angle: g = g0 + gc·cos θ + gs·sin θ, each in centred form. */
function vertexScalars(bf: { at: IV3; d: IV3; e1: IV3; e2: IV3 }, wf: { at: IV3; n: IV3; f1: IV3; f2: IV3 }, v: V3, th: CIv, thm: CIv): CIv[] {
  const base = sub3(add3(bf.at, scl3(P(v[0]), bf.d)), wf.at);
  const U = add3(scl3(P(v[1]), bf.e1), scl3(P(v[2]), bf.e2)), V = sub3(scl3(P(v[1]), bf.e2), scl3(P(v[2]), bf.e1));
  const t = mul(th, D2R), tmr = mul(thm, D2R), ct = cosC(t), st = sinC(t), cm = cosC(tmr), sm = sinC(tmr);
  return [wf.n, wf.f1, wf.f2].map((ax) => {
    const g0 = dot3(base, ax), gc = dot3(U, ax), gs = dot3(V, ax);
    const plain = add(g0, add(mul(gc, ct), mul(gs, st)));
    const slope = mul(D2R, sub(mul(gs, ct), mul(gc, st)));
    const centred = add(add(g0, add(mul(gc, cm), mul(gs, sm))), mul(slope, sub(th, thm)));
    const m = meet(plain, centred);
    return m[0] <= m[1] ? m : plain;
  });
}

function rowOwn(req: CrossedRequirementC, segments: readonly CrossedSegmentC[], owns: readonly Own[][], k: number, driver: number): CrossedOwnRow {
  const lo = Math.min(req.stroke.from, req.stroke.to), hi = Math.max(req.stroke.from, req.stroke.to);
  const pieces: CrossedRowPieceC[] = [];
  for (const [i, seg] of segments.entries()) {
    const a = Math.min(seg.from, seg.to), b = Math.max(seg.from, seg.to);
    if (!(lo === hi ? a <= lo && lo <= b : a < hi && b > lo)) continue;
    const o = owns[i]![k]!, T: CIv = [a, b], tm = P(seg.from / 2 + seg.to / 2);
    if (req.kind === "speed") pieces.push({ from: seg.from, to: seg.to, value: o.rate });
    else {
      const centred = add(sub(sub(o.mid, tm), P(req.offset)), mul(sub(o.rate, P(1)), sub(T, tm)));
      const plain = sub(sub(o.theta, T), P(req.offset)), e = meet(centred, plain);
      pieces.push({ from: seg.from, to: seg.to, value: k === driver ? P(-req.offset) : e[0] <= e[1] ? e : plain });
    }
  }
  let verified: [number, number] | null = null;
  if (segments.length) {
    const s0 = Math.min(segments[0]!.from, segments.at(-1)!.to), s1 = Math.max(segments[0]!.from, segments.at(-1)!.to);
    const v0 = Math.max(s0, lo), v1 = Math.min(s1, hi);
    verified = v0 <= v1 ? [v0, v1] : null;
  }
  const whole = verified !== null && verified[0] <= lo && verified[1] >= hi;
  let status: "met" | "short" | "not_proven" = "not_proven", at: CrossedRowPieceC | null = null, enclosure: CIv | null = null;
  if (req.kind === "speed") {
    const [blo, bhi] = req.band;
    const outside = pieces.find((p) => p.value[1] < blo || p.value[0] > bhi);
    if (outside) { status = "short"; at = outside; }
    else if (whole && pieces.length && pieces.every((p) => p.value[0] >= blo && p.value[1] <= bhi)) status = "met";
    if (pieces.length) enclosure = pieces.map((p) => p.value).reduce(hull);
    if (!at) at = pieces.find((p) => !(p.value[0] >= blo && p.value[1] <= bhi)) ?? null;
  } else {
    let mlo = 0, mhi = 0, atLo: CrossedRowPieceC | null = null, atHi: CrossedRowPieceC | null = null;
    for (const p of pieces) { const m = absC(p.value); if (!atLo || m[0] > mlo) { mlo = m[0]; atLo = p; } if (!atHi || m[1] > mhi) { mhi = m[1]; atHi = p; } }
    status = pieces.length && mlo > req.tolerance ? "short" : whole && pieces.length && mhi <= req.tolerance ? "met" : "not_proven";
    at = status === "short" ? atLo : atHi;
    if (pieces.length) enclosure = [mlo, mhi];
  }
  return { id: req.id, status, verified, enclosure, at: at ? [Math.min(at.from, at.to), Math.max(at.from, at.to)] : null, pieces };
}

/** Re-check a crossed-axes witness in this file's own arithmetic. */
export function checkCrossedWitness(w: CrossedWitnessC): CrossedVerdictC {
  if (!w || (w.schema !== SPATIAL_SCHEMA && w.schema !== ROUND14_SPATIAL_SCHEMA && w.schema !== LEGACY_CROSSED_SCHEMA)) return { ok: false, reason: "schema" };
  if (w.kind !== "crossed") return { ok: false, reason: "kind", detail: `a ${String(w.kind)} witness: this checker reads kind "crossed"` };
  // A variant (cam couplings: crossed-cam-witness.ts) is another checker's to read.
  if ((w as { variant?: unknown }).variant !== undefined) return { ok: false, reason: "kind", detail: `a crossed/${String((w as { variant?: unknown }).variant)} witness: this checker reads plain crossed witnesses` };
  if (!w.travel || !w.obstacles) return { ok: false, reason: "schema" };
  const legacy = w.schema === LEGACY_CROSSED_SCHEMA ? "legacy schema: mutiny.witness.spatial/1 (written before the spatial envelope)"
    : w.schema === ROUND14_SPATIAL_SCHEMA ? "legacy schema: mutiny.spatial/1 (round 14: digests over engine trig)" : undefined;
  try {
    if (w.schema === SPATIAL_SCHEMA) {
      if (typeof w.digest !== "string" || typeof w.storedDigest !== "string") return { ok: false, reason: "digest", detail: "no envelope digest" };
      const s = crossedSeals(w);
      if (s.travelDigest !== w.travelDigest || w.obstacles.travelDigest !== w.travelDigest) return { ok: false, reason: "travel-digest" };
      if (s.obstacleDigest !== w.obstacleDigest) return { ok: false, reason: "obstacle-digest" };
      if (s.storedDigest !== w.storedDigest) return { ok: false, reason: "stored-digest" };
      if (s.digest !== w.digest) return { ok: false, reason: "digest" };
    } else {
      if (w.schema === ROUND14_SPATIAL_SCHEMA && typeof w.digest !== "string") return { ok: false, reason: "digest", detail: "no envelope digest" };
      if (w.digest !== undefined) { const { digest, ...body } = w; if (spatialDigest(body) !== digest) return { ok: false, reason: "digest" }; }
      if (spatialDigest(w.travel) !== w.travelDigest || spatialDigest(w.obstacles) !== w.obstacleDigest || w.obstacles.travelDigest !== w.travelDigest) return { ok: false, reason: "digest" };
    }
  } catch { return { ok: false, reason: "digest" }; }
  const tr = w.travel, spec = tr.spec, order = solveOrder(spec);
  if (typeof order === "string") return { ok: false, reason: "spec" };
  const { steps, ids } = order, driver = ids.indexOf(spec.driver), nb = ids.length;
  const segs = tr.segments;
  if (!Array.isArray(segs)) return { ok: false, reason: "segment-shape" };
  // β per Hooke row, re-derived from the axes; a claimed β must sit in it.
  const betas = steps.flatMap((s) => (s.row.kind === "hooke" ? [{ row: spec.rows.indexOf(s.row), cos: s.c }] : []));
  if (!Array.isArray(tr.betas) || tr.betas.length !== betas.length) return { ok: false, reason: "beta" };
  for (const [i, b] of betas.entries()) {
    const c = tr.betas[i]!;
    if (!c || c.row !== b.row || !isIv(c.cos) || !holds(c.cos, b.cos) || !fin(c.deg)) return { ok: false, reason: "beta", detail: `row ${b.row}` };
    const cd = Math.cos((c.deg * Math.PI) / 180);
    if (!(cd >= b.cos[0] - 1e-9 && cd <= b.cos[1] + 1e-9)) return { ok: false, reason: "beta", detail: `row ${b.row}: ${c.deg}° is not the axes' angle` };
  }
  const betaRefused = betas.some((b) => !(b.cos[0] > COS_BETA_LIMIT));
  if (betaRefused && segs.length) return { ok: false, reason: "beta", detail: "β at or past 75°: no travel may be certified" };
  // The segments: contiguous from the spec's start, toward its end, never past it.
  const dir = Math.sign(spec.to - spec.from), owns: Own[][] = [];
  for (const [i, seg] of segs.entries()) {
    if (!seg || !fin(seg.from) || !fin(seg.to) || Math.sign(seg.to - seg.from) !== dir) return { ok: false, reason: "segment-range", segment: i };
    if (seg.from !== (i ? segs[i - 1]!.to : spec.from) || (seg.to - spec.to) * dir > 0) return { ok: false, reason: "segment-range", segment: i };
    if (!Array.isArray(seg.bodies) || seg.bodies.length !== steps.length) return { ok: false, reason: "segment-shape", segment: i };
    const o = enclose(steps, seg, nb, driver);
    if (typeof o === "string") return { ok: false, reason: o as CrossedFault, segment: i };
    for (const s of steps) {
      // Hooke roots repeat every 180°: one box, and two neighbours together, stay narrower. A ratio row's root is unique.
      if (s.row.kind === "hooke" && !(o[s.body]!.box[1] - o[s.body]!.box[0] < 180)) return { ok: false, reason: "join", segment: i, detail: "a box spans 180°" };
      if (i && s.row.kind === "hooke") {
        const p = owns[i - 1]![s.body]!.box, q = o[s.body]!.box;
        if (!(p[1] >= q[0] && q[1] >= p[0]) || !(Math.max(p[1], q[1]) - Math.min(p[0], q[0]) < 180)) return { ok: false, reason: "join", segment: i };
      } else if (!i) {
        const r = spec.reference[ids[s.body]!];
        if (!fin(r) || !(o[s.body]!.box[0] <= r && r <= o[s.body]!.box[1])) return { ok: false, reason: "reference" };
      }
    }
    owns.push(o);
  }
  const end = segs.length ? segs.at(-1)!.to : spec.from;
  if (tr.certifiedTo !== end) return { ok: false, reason: "travel-state" };
  if (tr.state === "certified" ? end !== spec.to || tr.halt !== undefined : tr.state !== "halted" || end === spec.to || !tr.halt || typeof tr.halt.reason !== "string") return { ok: false, reason: "travel-state" };

  // Requirement rows.
  const reqs = spec.requirements ?? [];
  if (!Array.isArray(reqs) || !Array.isArray(tr.rows)) return { ok: false, reason: "row-input" };
  const rows: CrossedOwnRow[] = [];
  for (const r of reqs) {
    const k = r ? ids.indexOf(r.body) : -1;
    if (!r || typeof r.id !== "string" || k < 0 || !r.stroke || !fin(r.stroke.from) || !fin(r.stroke.to)) return { ok: false, reason: "row-input" };
    if (r.kind === "speed" ? !(Array.isArray(r.band) && fin(r.band[0]) && fin(r.band[1]) && r.band[0] <= r.band[1]) : r.kind !== "phase" || !fin(r.offset) || !fin(r.tolerance) || !(r.tolerance > 0)) return { ok: false, reason: "row-input", detail: r.id };
    rows.push(rowOwn(r, segs, owns, k, driver));
  }
  if (new Set(reqs.map((r) => r.id)).size !== reqs.length || tr.rows.length !== reqs.length) return { ok: false, reason: "row-missing" };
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
    if (c.status === "short") {
      // A short names its witness: a segment this file itself finds wholly outside.
      const wit = o.pieces.find((p) => Array.isArray(c.at) && Math.min(p.from, p.to) === c.at[0] && Math.max(p.from, p.to) === c.at[1]);
      const out = wit && (r.kind === "speed" ? wit.value[1] < r.band[0] || wit.value[0] > r.band[1] : absC(wit.value)[0] > r.tolerance);
      if (!out) return { ok: false, reason: "row-status", detail: r.id };
    }
  }

  // Obstacles: one claim per segment, re-derived.
  const ob = w.obstacles, pieces = ob.pieces, walls = ob.walls;
  if (!Array.isArray(pieces) || !Array.isArray(walls) || !Array.isArray(ob.claims) || ob.claims.length !== segs.length) return { ok: false, reason: "obstacle-input" };
  const bodyFrames = spec.bodies.map((b) => ({ at: pv(b.axis.at), ...frame(b.axis.dir, b.ref)! }));
  const pieceBody: number[] = [];
  for (const p of pieces) {
    const k = p ? ids.indexOf(p.body) : -1;
    if (!p || typeof p.id !== "string" || k < 0 || !Array.isArray(p.vertices) || !p.vertices.length || !p.vertices.every(isV3)) return { ok: false, reason: "obstacle-input" };
    pieceBody.push(k);
  }
  const wallFrames: { at: IV3; n: IV3; f1: IV3; f2: IV3 }[] = [];
  for (const wl of walls) {
    const f = wl && wl.axis && isV3(wl.axis.at) && isV3(wl.axis.dir) ? wallFrame(wl.axis.dir) : null;
    if (!f || typeof wl.id !== "string" || !fin(wl.bore) || !(wl.bore > 0) || !fin(wl.thickness) || !(wl.thickness > 0)) return { ok: false, reason: "obstacle-input" };
    wallFrames.push({ at: pv(wl.axis.at), ...f });
  }
  if (new Set(pieces.map((p) => p.id)).size !== pieces.length || new Set(walls.map((x) => x.id)).size !== walls.length) return { ok: false, reason: "obstacle-input" };
  let contact: { segment: number; piece: string; wall: string; vertex: number; at: readonly [number, number] } | undefined, firstPossible: number | undefined;
  for (const [i, c] of ob.claims.entries()) {
    const seg = segs[i]!, o = owns[i]!;
    if (c?.status === "clear") {
      if (!Array.isArray(c.forms) || c.forms.length !== pieces.length * walls.length) return { ok: false, reason: "obstacle-clear", segment: i };
      for (const [pi, p] of pieces.entries()) {
        const k = pieceBody[pi]!, th = o[k]!.theta, thm = o[k]!.mid;
        for (const [wi, wl] of walls.entries()) {
          const form = c.forms[pi * walls.length + wi];
          const ok = p.vertices.every((v: V3) => {
            const [s, a1, a2] = vertexScalars(bodyFrames[k]!, wallFrames[wi]!, v, th, thm) as [CIv, CIv, CIv];
            return form === "bore" ? add(sq(a1), sq(a2))[1] < iv(wl.bore * wl.bore, wl.bore * wl.bore)[0]
              : form === "front" ? s[0] > 0 : form === "behind" ? s[1] < -wl.thickness : false;
          });
          if (!ok) return { ok: false, reason: "obstacle-clear", segment: i, detail: `${p.id} / ${wl.id}` };
        }
      }
    } else if (c?.status === "contact") {
      const pi = pieces.findIndex((p) => p.id === c.piece), wi = walls.findIndex((x) => x.id === c.wall);
      const p = pieces[pi], wl = walls[wi];
      if (!p || !wl || !Number.isInteger(c.vertex) || !p.vertices[c.vertex]) return { ok: false, reason: "obstacle-contact", segment: i };
      const k = pieceBody[pi]!, [s, a1, a2] = vertexScalars(bodyFrames[k]!, wallFrames[wi]!, p.vertices[c.vertex]!, o[k]!.theta, o[k]!.mid) as [CIv, CIv, CIv];
      const r2 = add(sq(a1), sq(a2)), b2 = iv(wl.bore * wl.bore, wl.bore * wl.bore);
      if (!(s[0] > -wl.thickness && s[1] < 0 && r2[0] > b2[1])) return { ok: false, reason: "obstacle-contact", segment: i, detail: `${p.id} vertex ${c.vertex} is not proven inside ${wl.id}` };
      if (i !== segs.length - 1) return { ok: false, reason: "obstacle-contact", segment: i, detail: "the travel goes on past a contact" };
      contact ??= { segment: i, piece: p.id, wall: wl.id, vertex: c.vertex, at: [Math.min(seg.from, seg.to), Math.max(seg.from, seg.to)] };
    } else if (c?.status === "possible") firstPossible ??= i;
    else return { ok: false, reason: "obstacle-input", segment: i };
  }
  const verdict = contact ? "blocked" : tr.state === "certified" && firstPossible === undefined ? "clear" : "not_proven";
  const clearEnd = firstPossible !== undefined ? segs[firstPossible]!.from : contact ? segs[contact.segment]!.from : end;
  const verified: [number, number] | null = [Math.min(spec.from, clearEnd), Math.max(spec.from, clearEnd)];
  if (ob.verdict !== verdict && ob.verdict !== "not_proven") return { ok: false, reason: "verdict", detail: `claimed ${ob.verdict}, re-derived ${verdict}` };
  if (contact && ob.stop !== "contact") return { ok: false, reason: "verdict", detail: "a blocked run's stop reason is contact" };
  if (!Array.isArray(ob.verified) || ob.verified[0] !== verified[0] || ob.verified[1] !== verified[1]) return { ok: false, reason: "verified" };
  return { ok: true, verdict, verified, travelTo: end, ...(contact ? { contact } : {}), betas: betas.map((b) => ({ row: b.row, cos: b.cos })), rows, ...(legacy ? { legacy } : {}) };
}
