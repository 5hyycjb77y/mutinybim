// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for a globoidal (roller-gear) cam indexer with roller hand-over (crossed-globoid.ts): an input
 * shaft turns a globoidal cam whose rib drives a turret, its axis square to the cam's, that carries N rollers. Witness
 * schema `mutiny.spatial/2`, kind "crossed", variant "cam/globoid" (spatial-schema.ts: the envelope and its digest
 * rule). A witness of any other kind or variant is refused ("kind"); crossed-cam-witness.ts reads variant "cam" and
 * refuses this one, so neither checker reads the other's witness.
 *
 * ZERO IMPORTS. Its own interval arithmetic (each result rounded to nearest, then stepped one float outward), its own
 * cos and sin (Math's widened by 8 ulps, every peak k·π/2 located against an enclosure of π), its own canonical JSON
 * and SHA-256. Nothing is read from the solver.
 *
 * The model, in the turret's plane (the plane through the cam's axis at the turret: x along the cam's axis, angles
 * about the turret's axis, −90° pointing at the cam's axis, the throat's bottom):
 *   Turret: N rollers (8 to 24) on the pitch circle of radius L (`arm`), roller j at φ_j = ψ + j·p, p = 360°/N, of
 *   radius ρ_j (`radii`). ψ, roller 0's angle, is the turret angle.
 *   Rib: seen in the turret's plane, the cam's rib crosses the pitch circle at angles γ_m = g(θ) + m·p for every
 *   integer m (one crossing per wrap of the rib's thread; crossings m and m + N are the same place), θ the input
 *   (cam) angle. Each crossing has two flanks, radial lines at γ_m + β ("+", the side above it) and γ_m − β ("−"),
 *   β the rib's half-thickness at the pitch circle (`rib`, degrees).
 *   Motion law: g(θ) = phase + p·(n + s(ξ)), n = ⌊θ/360⌋, ξ = (θ − 360n − index.from)/(index.to − index.from)
 *   clamped to [0, 1]: one index of one pitch per input turn, a dwell for the rest. s is the declared law,
 *   cycloidal s = ξ − sin 2πξ/(2π), or modified sine (Tesar's three pieces at ξ = 1/8 and 7/8, over 4 + π). Both rise
 *   monotonically from 0 to 1, so g is nondecreasing and its enclosure over a segment is the hull of its values at
 *   the ends.
 *   Presence: a flank is there where its pitch point, at angle λ on the pitch circle, lies on the cam's face:
 *   x = L·cos λ inside (−F/2, F/2) (`face` F, the rib's length along the cam's axis) and sin λ < 0 (on the cam's side
 *   of the turret). Proven present: the whole enclosure inside, over the segment; proven absent: wholly outside
 *   (x beyond ±F/2, or sin λ > 0).
 *   Engagement: crossing m sits between roller m − 1 (below it) and roller m (above it), indices mod N. A present +
 *   flank of crossing m bounds roller m from below, a present − flank bounds roller m − 1 from above. A roller of
 *   radius ρ touches a radial line when its centre is δ = asin(ρ/L) from it, so
 *     + flank of m:  ψ ≥ g + β + δ_m,      − flank of m:  ψ ≤ g + p − β − δ_{m−1};
 *   every bound is the same up to its roller's δ, so the turret's free band is [g + β + max δ₊, g + p − β − max δ₋]
 *   over the flanks present on each side. The stored δ_j enclosures are checked: sin δ_lo ≤ ρ/L ≤ sin δ_hi, δ in [0, 90°).
 *
 * Per segment one claim, re-derived:
 *   flanks   every flank claimed present or possible, each crossing named by one representative m; a flank not
 *            claimed must be proven absent here (so no flank, and no roller, can be dropped). Possible is an
 *            under-claim, accepted.
 *   held     a + flank and a − flank present, and every pair of claimed + and − flanks proven to leave room for
 *            their rollers: p − 2β − δ₊ − δ₋ > 0.
 *   float    no flank claimed on one side (each proven absent): the turret is free to turn that way. Exactly then.
 *   interference  a present + flank and a present − flank whose rollers cannot both fit: p − 2β − δ₊ − δ₋ < 0
 *            (an oversized roller jammed against the rib). It names the pair.
 *   possible anything else (an under-claim of held).
 *   below / above  the turret's bounds over the segment, ψ ≥ below and ψ ≤ above: each at or outside this file's own
 *            (null exactly when no flank on that side is present).
 *   A float or an interference stands on the last segment only: the travel stops there. Then:
 *     blocked     an interference stands;
 *     clear       the travel reaches the spec's end and every segment is held;
 *     else        not_proven (a float: stop "float", the held row short, witnessed at its input and turret angles).
 *   The verified range is [from, the start of the first segment that is not held], or the end.
 *
 * Requirement rows, over the held prefix (the segments up to the first not held):
 *   held    the turret is held every way, every input angle of the stroke: met when the held prefix covers it; short
 *           when a float stands in it (named); else not_proven. Its hand-overs: per side, each run of segments with
 *           two flanks of that side present at once, the leaving roller (the higher flank) and the entering one.
 *   index   each index in the stroke (input angles 360n + index.from to 360n + index.to) turns the turret one pitch,
 *           within `arcmin`: the turret's band on the segment ending at the index's start and on the one starting at
 *           its end, Δ = after − before. Met when the held prefix covers the stroke, every index has both segments
 *           and every Δ lies in p ± arcmin/60; short when some Δ lies wholly outside it; else not_proven.
 *   lock    in every dwell segment of the stroke (a segment inside one dwell) the turret stays within `arcmin` of its
 *           nominal angle g + p/2: the band's offset (ψ − g − p/2)·60. Met when the held prefix covers the stroke,
 *           some dwell segment is in it and every offset lies in ±arcmin; short when a dwell segment with no
 *           possible flank has a band edge proven beyond ±arcmin, or a float stands in a dwell of the stroke; else
 *           not_proven.
 * A claim may under-claim not_proven, never more.
 */

export type GIv = readonly [number, number];
export type GlobLaw = "cycloidal" | "modified-sine";
export type GlobSide = "+" | "-";
export type GlobRequirementC =
  | { readonly id: string; readonly kind: "held"; readonly stroke: { readonly from: number; readonly to: number } }
  | { readonly id: string; readonly kind: "index"; readonly arcmin: number; readonly stroke: { readonly from: number; readonly to: number } }
  | { readonly id: string; readonly kind: "lock"; readonly arcmin: number; readonly stroke: { readonly from: number; readonly to: number } };
export interface GlobSpecC {
  /** Rollers on the turret, 8 to 24. */
  readonly rollers: number;
  /** The rollers' pitch radius on the turret, mm. */
  readonly arm: number;
  /** Each roller's radius, mm (0 < ρ < arm). */
  readonly radii: readonly number[];
  /** The rib's half-thickness at the pitch circle, degrees (0 < β < p/2). */
  readonly rib: number;
  /** The cam's face: the rib's length along the cam's axis, mm (0 < F < 2·arm). */
  readonly face: number;
  /** g at input angle 0, degrees: the place of crossing 0 (−90: at the throat's bottom). */
  readonly phase: number;
  readonly law: GlobLaw;
  /** The index window of each input turn, degrees (0 ≤ from < to ≤ 360); a dwell for the rest. */
  readonly index: { readonly from: number; readonly to: number };
  readonly from: number;
  readonly to: number;
  readonly requirements?: readonly GlobRequirementC[];
}
export interface GlobFlankC { readonly m: number; readonly side: GlobSide; readonly status: "present" | "possible" }
export type GlobState = "held" | "possible" | "float" | "interference";
export interface GlobSegmentC {
  readonly from: number;
  readonly to: number;
  /** g over the segment, degrees. */
  readonly g: GIv;
  readonly flanks: readonly GlobFlankC[];
  readonly state: GlobState;
  /** ψ ≥ below and ψ ≤ above over the segment, degrees; null where no flank on that side is present. */
  readonly below: number | null;
  readonly above: number | null;
  /** float: the side with no flank. */
  readonly side?: GlobSide;
  /** interference: the + and − flanks (indices into flanks). */
  readonly pair?: readonly [number, number];
}
export interface GlobRowPieceC { readonly from: number; readonly to: number; readonly value: GIv }
export interface GlobHandoverC { readonly side: GlobSide; readonly leaving: number; readonly entering: number; readonly from: number; readonly to: number }
export interface GlobRowC {
  readonly id: string;
  readonly kind: "held" | "index" | "lock";
  readonly status: "met" | "short" | "not_proven";
  readonly verified: readonly [number, number] | null;
  readonly enclosure: GIv | null;
  readonly at: readonly [number, number] | null;
  readonly pieces: readonly GlobRowPieceC[];
  readonly handovers?: readonly GlobHandoverC[];
}
export interface GlobTravelC {
  readonly spec: GlobSpecC;
  /** δ_j = asin(ρ_j/L) per roller, degrees. */
  readonly deltas: readonly GIv[];
  readonly segments: readonly GlobSegmentC[];
  readonly state: "certified" | "halted";
  readonly certifiedTo: number;
  readonly halt?: { readonly reason: string; readonly detail?: string };
  readonly rows: readonly GlobRowC[];
  readonly assumes: readonly { readonly id: string; readonly statement: string }[];
  readonly arithmetic: string;
}
export type GlobEventC = { readonly kind: "interference"; readonly plus: number; readonly minus: number } | { readonly kind: "float"; readonly side: GlobSide };
export interface GlobObstaclesC {
  readonly travelDigest: string;
  readonly verdict: "clear" | "blocked" | "not_proven";
  readonly stop: string;
  readonly verified: readonly [number, number] | null;
  readonly event?: GlobEventC;
}
export interface GlobWitnessC {
  readonly schema: string;
  readonly kind: string;
  readonly variant?: string;
  readonly travel: GlobTravelC;
  readonly travelDigest: string;
  readonly obstacles: GlobObstaclesC;
  readonly obstacleDigest: string;
  readonly storedDigest: string;
  readonly digest: string;
}
export type GlobFault =
  | "schema" | "kind" | "digest" | "travel-digest" | "obstacle-digest" | "stored-digest" | "spec" | "delta" | "segment-range" | "segment-shape" | "law"
  | "flank" | "state" | "turret" | "travel-state" | "verdict" | "verified" | "row-input" | "row-missing" | "row-spec" | "row-enclosure" | "row-range"
  | "row-status" | "row-handover";
export interface GlobOwnRow { readonly id: string; readonly status: "met" | "short" | "not_proven"; readonly verified: readonly [number, number] | null; readonly enclosure: GIv | null; readonly at: readonly [number, number] | null; readonly pieces: readonly GlobRowPieceC[]; readonly handovers?: readonly GlobHandoverC[] }
export type GlobVerdictC =
  | { readonly ok: true; readonly verdict: "clear" | "blocked" | "not_proven"; readonly verified: readonly [number, number]; readonly travelTo: number;
      readonly interference?: { readonly segment: number; readonly plus: number; readonly minus: number; readonly at: readonly [number, number] };
      readonly float?: { readonly segment: number; readonly side: GlobSide; readonly at: readonly [number, number]; readonly turret: readonly [number | null, number | null] };
      readonly handovers: readonly GlobHandoverC[];
      readonly rows: readonly GlobOwnRow[] }
  | { readonly ok: false; readonly reason: GlobFault; readonly segment?: number; readonly detail?: string };

export const GLOB_SCHEMA = "mutiny.spatial/2";
export const GLOB_VARIANT = "cam/globoid";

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
const iv = (lo: number, hi: number): GIv => [down(lo), up(hi)];
const P = (x: number): GIv => [x, x];
const add = (x: GIv, y: GIv) => iv(x[0] + y[0], x[1] + y[1]);
const sub = (x: GIv, y: GIv) => iv(x[0] - y[1], x[1] - y[0]);
function mul(x: GIv, y: GIv): GIv {
  const a = x[0] * y[0], b = x[0] * y[1], c = x[1] * y[0], d = x[1] * y[1];
  return iv(Math.min(a, b, c, d), Math.max(a, b, c, d));
}
const recip = (y: GIv): GIv => (y[0] > 0 || y[1] < 0 ? iv(1 / y[1], 1 / y[0]) : [-Infinity, Infinity]);
const div = (x: GIv, y: GIv) => mul(x, recip(y));
const hull = (x: GIv, y: GIv): GIv => [Math.min(x[0], y[0]), Math.max(x[1], y[1])];
const holds = (outer: GIv, inner: GIv) => outer[0] <= inner[0] && outer[1] >= inner[1];
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isIv = (x: unknown): x is GIv => Array.isArray(x) && x.length === 2 && fin(x[0]) && fin(x[1]) && x[0] <= x[1];

/** π ∈ [Math.PI, Math.PI + 2⁻⁵¹]. */
const PI_C: GIv = [Math.PI, Math.PI + 2 ** -51];
const D2R: GIv = iv(PI_C[0] / 180, PI_C[1] / 180);
const EPS = Number.EPSILON;
const libm = (f: (t: number) => number, t: number): GIv => { const v = f(t), w = 8 * (Math.abs(v) * EPS + 2 ** -1074) + 2 ** -90; return [v - w, v + w]; };
/** Whether some (q/2 + 2k)·π may lie in t, every candidate k enclosed with π's enclosure. */
function peak(t: GIv, q: number): boolean {
  const k0 = Math.floor(t[0] / (2 * Math.PI)) - 2, k1 = Math.ceil(t[1] / (2 * Math.PI)) + 2;
  for (let k = k0; k <= k1; k++) {
    const c = q / 2 + 2 * k, p = c >= 0 ? iv(c * PI_C[0], c * PI_C[1]) : iv(c * PI_C[1], c * PI_C[0]);
    if (p[1] >= t[0] && p[0] <= t[1]) return true;
  }
  return false;
}
function trigC(f: (t: number) => number, t: GIv, maxQ: number, minQ: number): GIv {
  if (!(t[1] - t[0] < 6) || !(Math.abs(t[0]) < 1e6 && Math.abs(t[1]) < 1e6)) return [-1, 1];
  const a = libm(f, t[0]), b = libm(f, t[1]);
  return [peak(t, minQ) ? -1 : Math.max(-1, Math.min(a[0], b[0])), peak(t, maxQ) ? 1 : Math.min(1, Math.max(a[1], b[1]))];
}
const cosC = (t: GIv) => trigC(Math.cos, t, 0, 2);
const sinC = (t: GIv) => trigC(Math.sin, t, 1, 3);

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
export function globDigest(part: unknown): string {
  if (!finiteAll(part)) throw new Error("non-finite number in a witness part");
  return `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;
}
/** Stored paths (spatial-schema.ts): the proof's layout and every number through engine trig, sealed as written. */
export const GLOB_TRAVEL_STORED: readonly string[] = ["deltas", "segments", "rows[].enclosure", "rows[].pieces", "rows[].at", "rows[].handovers", "halt.detail"];
export const GLOB_OBSTACLES_STORED: readonly string[] = [];
function declaredView(v: unknown, stored: readonly string[], p = ""): unknown {
  if (Array.isArray(v)) return v.map((x) => declaredView(x, stored, `${p}[]`));
  if (v !== null && typeof v === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) { const q = p ? `${p}.${k}` : k; if (!stored.includes(q)) o[k] = declaredView(x, stored, q); }
    return o;
  }
  return v;
}
/** The four digests of a globoid witness, from the witness as written (its own digests ignored). */
export function globSeals(w: GlobWitnessC): { travelDigest: string; obstacleDigest: string; storedDigest: string; digest: string } {
  const travelDigest = globDigest(declaredView(w.travel, GLOB_TRAVEL_STORED));
  const obstacleDigest = globDigest(declaredView(w.obstacles, GLOB_OBSTACLES_STORED));
  const { digest: _d, storedDigest: _s, ...body } = w;
  const { travel: _t, obstacles: _o, ...head } = body;
  return { travelDigest, obstacleDigest, storedDigest: globDigest(body), digest: globDigest(head) };
}
/** A globoid witness with every digest written afresh (the obstacle part's travelDigest too). */
export function sealGlob<W extends GlobWitnessC>(w: W): W {
  const x = { ...w, schema: GLOB_SCHEMA, kind: "crossed", variant: GLOB_VARIANT };
  const t = globSeals(x).travelDigest, y = { ...x, travelDigest: t, obstacles: { ...x.obstacles, travelDigest: t } };
  const z = { ...y, obstacleDigest: globSeals(y).obstacleDigest }, s = globSeals(z);
  return { ...z, storedDigest: s.storedDigest, digest: s.digest } as W;
}

// ---------------------------------------------------------------- the spec (own)
/** The spec's problem, or null. */
export function globSpecProblem(spec: GlobSpecC): string | null {
  if (!spec || !fin(spec.from) || !fin(spec.to) || !(spec.from < spec.to)) return "spec: from < to";
  if (Math.abs(spec.from) > 1e6 || Math.abs(spec.to) > 1e6) return "the input range must lie within ±10⁶°";
  const n = spec.rollers;
  if (!Number.isInteger(n) || n < 8 || n > 24) return "rollers: an integer from 8 to 24";
  if (!fin(spec.arm) || !(spec.arm > 0) || spec.arm > 1e5) return "arm > 0";
  if (!Array.isArray(spec.radii) || spec.radii.length !== n || !spec.radii.every((r) => fin(r) && r > 0 && r < spec.arm)) return "radii: one per roller, 0 < ρ < arm";
  const p = 360 / n;
  if (!fin(spec.rib) || !(spec.rib > 0) || !(2 * spec.rib < p)) return "rib: 0 < β < half a pitch";
  if (!fin(spec.face) || !(spec.face > 0) || !(spec.face < 2 * spec.arm)) return "face: 0 < F < 2·arm";
  if (!fin(spec.phase) || Math.abs(spec.phase) > 1e5) return "phase";
  if (spec.law !== "cycloidal" && spec.law !== "modified-sine") return "law: cycloidal or modified-sine";
  const ix = spec.index;
  if (!ix || !fin(ix.from) || !fin(ix.to) || !(ix.from >= 0) || !(ix.to > ix.from) || !(ix.to <= 360)) return "index: 0 ≤ from < to ≤ 360";
  for (const r of spec.requirements ?? []) {
    if (!r || typeof r.id !== "string" || !r.stroke || !fin(r.stroke.from) || !fin(r.stroke.to) || !(r.stroke.from <= r.stroke.to)) return "requirement: id, stroke from ≤ to";
    if (r.kind === "index" || r.kind === "lock") { if (!fin(r.arcmin) || !(r.arcmin >= 0)) return `requirement ${r.id}: arcmin ≥ 0`; }
    else if (r.kind !== "held") return `requirement ${String((r as { id: unknown }).id)}: kind held, index or lock`;
  }
  if (spec.requirements && new Set(spec.requirements.map((r) => r.id)).size !== spec.requirements.length) return "requirement ids must be distinct";
  return null;
}

// ---------------------------------------------------------------- the law (own)
const PI3: GIv = iv(PI_C[0] / 3, PI_C[1] / 3);
const FOUR_PI: GIv = iv(4 * PI_C[0], 4 * PI_C[1]);
const TWO_PI: GIv = iv(2 * PI_C[0], 2 * PI_C[1]);
const MS_DEN: GIv = add(P(4), PI_C);
/** s(x) at one float x in [0, 1], enclosed. */
function lawAt(law: GlobLaw, x: number): GIv {
  const X = P(x);
  if (law === "cycloidal") return sub(X, div(sinC(mul(TWO_PI, X)), TWO_PI));
  const quarter = (c: number) => div(sub(add(P(c), mul(PI_C, X)), mul(P(0.25), sinC(mul(FOUR_PI, X)))), MS_DEN);
  if (x <= 0.125) return quarter(0);
  if (x >= 0.875) return quarter(4);
  return div(sub(add(P(2), mul(PI_C, X)), mul(P(2.25), sinC(add(PI3, div(mul(FOUR_PI, X), P(3)))))), MS_DEN);
}
/** g(θ), enclosed. */
export function globGAt(spec: GlobSpecC, theta: number): GIv {
  const n = Math.floor(theta / 360), tau = sub(P(theta), P(360 * n)), a = spec.index.from, b = spec.index.to;
  const xi = div(sub(tau, P(a)), sub(P(b), P(a)));
  const lo = xi[0] <= 0 ? P(0) : xi[0] >= 1 ? P(1) : lawAt(spec.law, xi[0]);
  const hi = xi[1] <= 0 ? P(0) : xi[1] >= 1 ? P(1) : lawAt(spec.law, xi[1]);
  const s: GIv = [Math.max(0, lo[0]), Math.min(1, hi[1])];
  return add(P(spec.phase), mul(div(P(360), P(spec.rollers)), add(P(n), s)));
}
/** g over [t0, t1]: g is nondecreasing, so the hull of its ends. */
export const globGEnclose = (spec: GlobSpecC, t0: number, t1: number): GIv => [globGAt(spec, t0)[0], globGAt(spec, t1)[1]];

// ---------------------------------------------------------------- flanks (own)
type Presence = "present" | "absent" | "unknown";
function presence(spec: GlobSpecC, G: GIv, m: number, side: GlobSide): Presence {
  const c = add(G, mul(P(m), div(P(360), P(spec.rollers)))), lam = side === "+" ? add(c, P(spec.rib)) : sub(c, P(spec.rib));
  const t = mul(lam, D2R), x = mul(P(spec.arm), cosC(t)), s = sinC(t), h = spec.face / 2;
  if (x[0] > h || x[1] < -h || s[0] > 0) return "absent";
  return x[0] > -h && x[1] < h && s[1] < 0 ? "present" : "unknown";
}
const mod = (a: number, n: number) => ((a % n) + n) % n;
/** The roller a flank bounds: + of crossing m bounds roller m, − bounds roller m − 1. */
export const globRollerOf = (n: number, m: number, side: GlobSide) => mod(side === "+" ? m : m - 1, n);
/** A representative m of crossing class c whose centre lies near −90° (any representative gives the same presence). */
export const globRepresentative = (n: number, gMid: number, c: number) => c + n * Math.round((-90 - gMid - (c * 360) / n) / 360);
const room = (spec: GlobSpecC, dp: GIv, dm: GIv) => sub(sub(sub(div(P(360), P(spec.rollers)), P(2 * spec.rib)), dp), dm);
const maxIv = (xs: readonly GIv[]): GIv => [Math.max(...xs.map((x) => x[0])), Math.max(...xs.map((x) => x[1]))];

// ---------------------------------------------------------------- the check
interface OwnSeg { G: GIv; plus: number[]; minus: number[]; plusAny: number[]; minusAny: number[]; lo: GIv | null; hi: GIv | null; possible: boolean; flanks: readonly GlobFlankC[] }
/** Re-check a globoid witness in this file's own arithmetic. */
export function checkGloboidWitness(w: GlobWitnessC): GlobVerdictC {
  if (!w || w.schema !== GLOB_SCHEMA) return { ok: false, reason: "schema" };
  if (w.kind !== "crossed" || w.variant !== GLOB_VARIANT) return { ok: false, reason: "kind", detail: `a ${String(w.kind)}${w.variant ? `/${String(w.variant)}` : ""} witness: this checker reads kind "crossed", variant "${GLOB_VARIANT}"` };
  if (!w.travel || !w.obstacles) return { ok: false, reason: "schema" };
  try {
    if (typeof w.digest !== "string" || typeof w.storedDigest !== "string") return { ok: false, reason: "digest", detail: "no envelope digest" };
    const s = globSeals(w);
    if (s.travelDigest !== w.travelDigest || w.obstacles.travelDigest !== w.travelDigest) return { ok: false, reason: "travel-digest" };
    if (s.obstacleDigest !== w.obstacleDigest) return { ok: false, reason: "obstacle-digest" };
    if (s.storedDigest !== w.storedDigest) return { ok: false, reason: "stored-digest" };
    if (s.digest !== w.digest) return { ok: false, reason: "digest" };
  } catch { return { ok: false, reason: "digest" }; }
  const tr = w.travel, spec = tr.spec;
  const problem = globSpecProblem(spec);
  if (problem) return { ok: false, reason: "spec", detail: problem };
  const N = spec.rollers, pI = div(P(360), P(N));

  // Each roller's δ = asin(ρ/L): sin is increasing on [0°, 90°).
  if (!Array.isArray(tr.deltas) || tr.deltas.length !== N) return { ok: false, reason: "delta" };
  for (const [j, d] of tr.deltas.entries()) {
    const r = div(P(spec.radii[j]!), P(spec.arm));
    if (!isIv(d) || !(d[0] >= 0) || !(d[1] < 90) || !(sinC(mul(P(d[0]), D2R))[1] <= r[0]) || !(sinC(mul(P(d[1]), D2R))[0] >= r[1])) return { ok: false, reason: "delta", detail: `roller ${j}` };
  }
  const D = tr.deltas;

  // The travel: contiguous segments from the spec's start toward its end, each claim re-derived.
  const segs = tr.segments;
  if (!Array.isArray(segs)) return { ok: false, reason: "segment-shape" };
  const own: OwnSeg[] = [];
  let interference: { segment: number; plus: number; minus: number; at: readonly [number, number] } | undefined;
  let float: { segment: number; side: GlobSide; at: readonly [number, number]; turret: readonly [number | null, number | null] } | undefined;
  for (const [i, seg] of segs.entries()) {
    if (!seg || !fin(seg.from) || !fin(seg.to) || !(seg.to > seg.from) || seg.from !== (i ? segs[i - 1]!.to : spec.from) || seg.to > spec.to) return { ok: false, reason: "segment-range", segment: i };
    if (!isIv(seg.g) || !Array.isArray(seg.flanks) || (seg.below !== null && !fin(seg.below)) || (seg.above !== null && !fin(seg.above))) return { ok: false, reason: "segment-shape", segment: i };
    const G = globGEnclose(spec, seg.from, seg.to);
    if (!holds(seg.g, G)) return { ok: false, reason: "law", segment: i };
    // Flanks: each claimed one a distinct (crossing, side); a claimed present one proven present; every other proven absent.
    const seen = new Set<string>(), at: readonly [number, number] = [seg.from, seg.to];
    for (const f of seg.flanks) {
      if (!f || !Number.isInteger(f.m) || Math.abs(f.m) > 1e7 || (f.side !== "+" && f.side !== "-") || (f.status !== "present" && f.status !== "possible")) return { ok: false, reason: "segment-shape", segment: i };
      const key = `${mod(f.m, N)}${f.side}`;
      if (seen.has(key)) return { ok: false, reason: "flank", segment: i, detail: `crossing ${f.m} ${f.side} twice` };
      seen.add(key);
      if (f.status === "present" && presence(spec, G, f.m, f.side) !== "present") return { ok: false, reason: "flank", segment: i, detail: `crossing ${f.m} ${f.side} is not proven present` };
    }
    const gMid = G[0] / 2 + G[1] / 2;
    for (let c = 0; c < N; c++) for (const side of ["+", "-"] as const) {
      if (seen.has(`${c}${side}`)) continue;
      if (presence(spec, G, globRepresentative(N, gMid, c), side) !== "absent") return { ok: false, reason: "flank", segment: i, detail: `crossing ${c} ${side} is not claimed and not proven absent` };
    }
    const roll = (side: GlobSide, st?: string): number[] => seg.flanks.filter((f: GlobFlankC) => f.side === side && (!st || f.status === st)).map((f: GlobFlankC) => globRollerOf(N, f.m, side));
    const plus = roll("+", "present"), minus = roll("-", "present"), plusAny = roll("+"), minusAny = roll("-");
    const lo = plus.length ? add(add(G, P(spec.rib)), maxIv(plus.map((j: number) => D[j]!))) : null;
    const hi = minus.length ? sub(add(G, sub(pI, P(spec.rib))), maxIv(minus.map((j: number) => D[j]!))) : null;
    const o: OwnSeg = { G, plus, minus, plusAny, minusAny, lo, hi, possible: seg.flanks.some((f: GlobFlankC) => f.status === "possible"), flanks: seg.flanks };
    own.push(o);
    // The turret's bounds: at or outside this file's own, null exactly where no flank on that side is present.
    if ((seg.below === null) !== (lo === null) || (seg.above === null) !== (hi === null) || (lo && !(seg.below! <= lo[0])) || (hi && !(seg.above! >= hi[1]))) return { ok: false, reason: "turret", segment: i };
    const floatSide: GlobSide | null = !plusAny.length ? "+" : !minusAny.length ? "-" : null;
    const last = i === segs.length - 1;
    if (seg.state === "float" || floatSide) {
      if (seg.state !== "float" || seg.side !== floatSide) return { ok: false, reason: "state", segment: i, detail: floatSide ? `no ${floatSide} flank: a float` : "a float claimed with flanks on both sides" };
      if (!last) return { ok: false, reason: "state", segment: i, detail: "the travel goes on past a float" };
      float = { segment: i, side: floatSide!, at, turret: [seg.below, seg.above] };
    } else if (seg.state === "interference") {
      const pr = seg.pair, fp = pr && seg.flanks[pr[0]], fm = pr && seg.flanks[pr[1]];
      if (!fp || !fm || fp.side !== "+" || fm.side !== "-" || fp.status !== "present" || fm.status !== "present") return { ok: false, reason: "state", segment: i, detail: "an interference names a present + flank and a present − flank" };
      const jp = globRollerOf(N, fp.m, "+"), jm = globRollerOf(N, fm.m, "-");
      if (!(room(spec, D[jp]!, D[jm]!)[1] < 0)) return { ok: false, reason: "state", segment: i, detail: `rollers ${jp} and ${jm} are not proven jammed` };
      if (!last) return { ok: false, reason: "state", segment: i, detail: "the travel goes on past an interference" };
      interference = { segment: i, plus: jp, minus: jm, at };
    } else if (seg.state === "held") {
      if (!plus.length || !minus.length) return { ok: false, reason: "state", segment: i, detail: "held needs a present flank on each side" };
      for (const a of plusAny) for (const b of minusAny) if (!(room(spec, D[a]!, D[b]!)[0] > 0)) return { ok: false, reason: "state", segment: i, detail: `rollers ${a} and ${b} are not proven to fit` };
    } else if (seg.state !== "possible") return { ok: false, reason: "segment-shape", segment: i };
  }
  const end = segs.length ? segs.at(-1)!.to : spec.from;
  if (tr.certifiedTo !== end) return { ok: false, reason: "travel-state" };
  if (tr.state === "certified" ? end !== spec.to || tr.halt !== undefined : tr.state !== "halted" || end === spec.to || !tr.halt || typeof tr.halt.reason !== "string") return { ok: false, reason: "travel-state" };

  // The verdict, the stop and the verified range.
  const firstNot = segs.findIndex((s) => s.state !== "held");
  const verdict = interference ? "blocked" : tr.state === "certified" && firstNot < 0 ? "clear" : "not_proven";
  const clearEnd = firstNot >= 0 ? segs[firstNot]!.from : end;
  const verified: [number, number] = [spec.from, clearEnd];
  const ob = w.obstacles;
  if (ob.verdict !== verdict && ob.verdict !== "not_proven") return { ok: false, reason: "verdict", detail: `claimed ${String(ob.verdict)}, re-derived ${verdict}` };
  if ((ob.stop === "interference") !== !!interference || (ob.stop === "float") !== !!float || (ob.stop === "certified") !== (ob.verdict === "clear") || typeof ob.stop !== "string")
    return { ok: false, reason: "verdict", detail: `stop ${String(ob.stop)}` };
  const ev = ob.event;
  const evOk = interference ? ev?.kind === "interference" && ev.plus === interference.plus && ev.minus === interference.minus
    : float ? ev?.kind === "float" && ev.side === float.side : ev === undefined;
  if (!evOk) return { ok: false, reason: "verdict", detail: "event" };
  if (!Array.isArray(ob.verified) || ob.verified[0] !== verified[0] || ob.verified[1] !== verified[1]) return { ok: false, reason: "verified" };

  // Hand-overs and requirement rows.
  const handovers = globHandovers(N, segs, own.map((o) => o.G));
  const reqs = spec.requirements ?? [];
  if (!Array.isArray(tr.rows)) return { ok: false, reason: "row-input" };
  if (tr.rows.length !== reqs.length) return { ok: false, reason: "row-missing" };
  const rows: GlobOwnRow[] = reqs.map((r) => globRowOwn(spec, r, segs, own, float, handovers));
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
    if (r.kind === "held" && JSON.stringify(c.handovers ?? null) !== JSON.stringify(o.handovers ?? null)) return { ok: false, reason: "row-handover", detail: r.id };
    if (c.status !== o.status && c.status !== "not_proven") return { ok: false, reason: "row-status", detail: r.id };
    const atSame = c.at === null ? o.at === null : Array.isArray(c.at) && o.at !== null && c.at[0] === o.at[0] && c.at[1] === o.at[1];
    if (c.status !== "not_proven" && !atSame) return { ok: false, reason: "row-status", detail: `${r.id}: at` };
  }
  return { ok: true, verdict, verified, travelTo: end, ...(interference ? { interference } : {}), ...(float ? { float } : {}), handovers, rows };
}

/** Per side, each run of segments with two flanks of that side present: the leaving roller (the higher flank) and the entering one. */
export function globHandovers(N: number, segs: readonly GlobSegmentC[], gs: readonly GIv[]): GlobHandoverC[] {
  const out: GlobHandoverC[] = [];
  for (const side of ["+", "-"] as const) {
    let run: { from: number; to: number; leaving: number; entering: number } | null = null;
    for (const [i, s] of segs.entries()) {
      const pres = s.flanks.filter((f) => f.side === side && f.status === "present");
      if (pres.length >= 2) {
        const gMid = gs[i]![0] / 2 + gs[i]![1] / 2, ang = (m: number) => { const a = gMid + (m * 360) / N; return a - 360 * Math.ceil((a - 90) / 360); };
        const sorted = pres.map((f) => f.m).sort((a, b) => ang(a) - ang(b));
        const leaving = globRollerOf(N, sorted.at(-1)!, side), entering = globRollerOf(N, sorted[0]!, side);
        if (run && run.leaving === leaving && run.entering === entering && run.to === segs[i]!.from) run.to = segs[i]!.to;
        else { if (run) out.push({ side, ...run }); run = { from: segs[i]!.from, to: segs[i]!.to, leaving, entering }; }
      } else if (run) { out.push({ side, ...run }); run = null; }
    }
    if (run) out.push({ side, ...run });
  }
  return out.sort((a, b) => a.from - b.from || (a.side < b.side ? -1 : 1)).map((h) => ({ side: h.side, leaving: h.leaving, entering: h.entering, from: h.from, to: h.to }));
}

/** Whether [s0, s1] lies inside one dwell (between one index's end and the next one's start). */
export function globInDwell(spec: GlobSpecC, s0: number, s1: number): boolean {
  const a = spec.index.from, b = spec.index.to, k = Math.floor((s0 - b) / 360);
  return s0 >= 360 * k + b && s1 <= 360 * (k + 1) + a;
}

function globRowOwn(spec: GlobSpecC, r: GlobRequirementC, segs: readonly GlobSegmentC[], own: readonly OwnSeg[], float: { segment: number; side: GlobSide; at: readonly [number, number] } | undefined, handovers: readonly GlobHandoverC[]): GlobOwnRow {
  const lo = r.stroke.from, hi = r.stroke.to;
  let n = 0;
  while (n < segs.length && segs[n]!.state === "held") n++;
  let verified: [number, number] | null = null;
  if (n) { const v0 = Math.max(segs[0]!.from, lo), v1 = Math.min(segs[n - 1]!.to, hi); verified = v0 <= v1 ? [v0, v1] : null; }
  const whole = verified !== null && verified[0] <= lo && verified[1] >= hi;
  const floatIn = float && float.at[1] > lo && float.at[0] < hi ? float : undefined;
  const p = 360 / spec.rollers, pI = div(P(360), P(spec.rollers));
  if (r.kind === "held") {
    const hs = handovers.filter((h) => h.to > lo && h.from < hi);
    return { id: r.id, status: floatIn ? "short" : whole ? "met" : "not_proven", verified, enclosure: null, at: floatIn ? floatIn.at : null, pieces: [], handovers: hs };
  }
  const tol = div(P(r.arcmin), P(60)), pieces: GlobRowPieceC[] = [];
  if (r.kind === "index") {
    let count = 0, shortAt: readonly [number, number] | null = null;
    const band = (k: number): GIv | null => (k < n && own[k]!.lo && own[k]!.hi ? [own[k]!.lo![0], own[k]!.hi![1]] : null);
    for (let t = Math.floor((lo - spec.index.from) / 360) - 1; 360 * t + spec.index.from <= hi; t++) {
      const s = 360 * t + spec.index.from, e = 360 * t + spec.index.to;
      if (s < lo || e > hi) continue;
      count++;
      const kb = segs.findIndex((g) => g.to === s), ka = segs.findIndex((g) => g.from === e);
      const B = kb >= 0 ? band(kb) : null, A = ka >= 0 ? band(ka) : null;
      if (!B || !A) continue;
      const value = sub(A, B);
      pieces.push({ from: s, to: e, value });
      if (!shortAt && (value[0] > add(pI, tol)[1] || value[1] < sub(pI, tol)[0])) shortAt = [s, e];
    }
    const within = pieces.every((x) => x.value[0] >= sub(pI, tol)[1] && x.value[1] <= add(pI, tol)[0]);
    const status = shortAt ? "short" : whole && count > 0 && pieces.length === count && within ? "met" : "not_proven";
    return { id: r.id, status, verified, enclosure: pieces.length ? pieces.map((x) => x.value).reduce(hull) : null, at: shortAt, pieces };
  }
  // lock: the band's offset from the nominal g + p/2, arcmin, in every dwell segment of the stroke.
  let shortAt: readonly [number, number] | null = null;
  for (let k = 0; k < n; k++) {
    const s = segs[k]!, o = own[k]!;
    if (!(s.to > lo && s.from < hi) || !globInDwell(spec, s.from, s.to)) continue;
    const nominal = add(o.G, P(p / 2));
    const offLo = mul(sub(o.lo!, nominal), P(60)), offHi = mul(sub(o.hi!, nominal), P(60));
    pieces.push({ from: s.from, to: s.to, value: [offLo[0], offHi[1]] });
    if (!shortAt && !o.possible && (offHi[0] > r.arcmin || offLo[1] < -r.arcmin)) shortAt = [s.from, s.to];
  }
  if (!shortAt && floatIn && globInDwell(spec, floatIn.at[0], floatIn.at[1])) shortAt = floatIn.at;
  const within = pieces.every((x) => x.value[0] >= -r.arcmin && x.value[1] <= r.arcmin);
  const status = shortAt ? "short" : whole && pieces.length > 0 && within ? "met" : "not_proven";
  return { id: r.id, status, verified, enclosure: pieces.length ? pieces.map((x) => x.value).reduce(hull) : null, at: shortAt, pieces };
}
