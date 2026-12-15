// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for buckling, snap-through and constant-force proofs (snap.ts, schema `mutiny.snap/1`).
 *
 * ZERO IMPORTS. Its own interval arithmetic (each result rounded to nearest, then stepped one float outward), its own
 * canonical JSON and SHA-256, its own characteristic series and its own shallow-arch equations. It never searches:
 * the stored cells and preconditioners are the only hints, and every decision is made in its own arithmetic.
 *
 * buckling        The digests. The problem restated (bands, a declared elastic limit; follower loads and L/t < 20
 *                 refused). The bracket [μa, μb] has a strict sign change of the characteristic series (its own
 *                 coefficients and its own tail bound), and the cover of [0, μa] is contiguous with the series' enclosure
 *                 missing zero on every cell: so the smallest root lies in the bracket ("root", "cover"). Its own
 *                 P_cr = μ²EI/L², σ_cr and k = π/μ must be held by the stored ones; the row is recomputed (nb declared,
 *                 never defaulted; met needs Euler vouched for by the elastic limit) ("claims", "rows").
 * snap            The digests; the parameters H, R², r, Fu, Eu, εu from the declared bands. Then, per stored part:
 *                 rest and past censuses: analytic tails, a contiguous cover, exclusion cells missing zero, Krawczyk
 *                 cells contracting, each root classified stable / unstable / open by h11 and S ("census");
 *                 the chains: contiguous load faces from 0 (up) or from the past census down to 0, Krawczyk on every
 *                 cell for its whole load band ("krawczyk"), every cell stable ("stability"), and LINKED: the root at
 *                 each face, enclosed by K(X; face), lies inside the next cell's box, from the rest census's cocked
 *                 cell into the first up cell and from the past census's stable cell down to the rest census's fired
 *                 cell ("join"); the wall: proven unstable, above every up box ("wall"); the past census: past the
 *                 chain's end, exactly one stable root, above the wall ("bracket"). A splice across the snap breaks a
 *                 join or a Krawczyk test; a stability claim on the unstable branch breaks "trace" or "stability".
 *                 The status is recomputed from what was proven, and with it both rows.
 * constant-force  The cells tile the stroke exactly; each cell's force, stiffness and S are its own; the three rows
 *                 are recomputed.
 *
 * The lemma used for "only stable state": every equilibrium with one mode n ≥ 2 active has S = −4n² and the
 * (ξ1, ξn) Hessian minor (1 − n² + ξ1²/2)(n⁴ξn²/2) − (n²ξ1ξn/2)² = n⁴ξn²(1 − n²)/2 < 0: a saddle, in closed form.
 *
 * Stored enclosures are confirmed within SLACK (2^-40 relative, at least 2^-40 absolute).
 */

type Iv = readonly [number, number];
export type SnapFault = "schema" | "digest" | "problem" | "root" | "cover" | "census" | "krawczyk" | "join" | "stability" | "wall" | "bracket" | "trace" | "cells" | "claims" | "rows";
export type SnapCheck =
  | { readonly ok: true; readonly kind: string; readonly status: string; readonly rows: Readonly<Record<string, string>> }
  | { readonly ok: false; readonly fault: SnapFault; readonly detail: string };

// ---------------------------------------------------------------- own interval arithmetic
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const nextDown = (x: number) => -nextUp(-x);
const iv = (lo: number, hi: number): Iv => [nextDown(lo), nextUp(hi)];
const pt = (x: number): Iv => [x, x];
const ONE: Iv = [1, 1];
const add = (a: Iv, b: Iv) => iv(a[0] + b[0], a[1] + b[1]);
const sub = (a: Iv, b: Iv) => iv(a[0] - b[1], a[1] - b[0]);
const neg = (a: Iv): Iv => [-a[1], -a[0]];
function mul(a: Iv, b: Iv): Iv {
  const p0 = a[0] * b[0], p1 = a[0] * b[1], p2 = a[1] * b[0], p3 = a[1] * b[1];
  return iv(Math.min(p0, p1, p2, p3), Math.max(p0, p1, p2, p3));
}
function div(a: Iv, b: Iv): Iv {
  if (!(b[0] > 0 || b[1] < 0)) return [-Infinity, Infinity];
  const p0 = a[0] / b[0], p1 = a[0] / b[1], p2 = a[1] / b[0], p3 = a[1] / b[1];
  return iv(Math.min(p0, p1, p2, p3), Math.max(p0, p1, p2, p3));
}
function sqr(a: Iv): Iv {
  if (a[0] >= 0) return iv(a[0] * a[0], a[1] * a[1]);
  if (a[1] <= 0) return iv(a[1] * a[1], a[0] * a[0]);
  return [0, nextUp(Math.max(a[0] * a[0], a[1] * a[1]))];
}
const sqrtIv = (a: Iv): Iv => [Math.max(0, nextDown(Math.sqrt(Math.max(0, a[0])))), nextUp(Math.sqrt(Math.max(0, a[1])))];
const hull = (a: Iv, b: Iv): Iv => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
const midOf = (x: Iv) => x[0] / 2 + x[1] / 2;
const strictlyIn = (x: Iv, y: Iv) => x[0] <= x[1] && x[0] > y[0] && x[1] < y[1];
const within = (x: Iv, y: Iv) => x[0] <= x[1] && x[0] >= y[0] && x[1] <= y[1];
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isIv = (x: unknown): x is Iv => Array.isArray(x) && x.length === 2 && fin(x[0]) && fin(x[1]) && x[0] <= x[1];
const SLACK = 2 ** -40;
const loose = (y: Iv): Iv => [y[0] - SLACK * Math.max(1, Math.abs(y[0])), y[1] + SLACK * Math.max(1, Math.abs(y[1]))];
/** own ⊆ stored up to SLACK. */
const held = (own: Iv, stored: unknown) => isIv(stored) && own[0] <= own[1] && own[0] >= loose(stored)[0] && own[1] <= loose(stored)[1];
const near = (a: number, b: unknown) => fin(b) && Math.abs(a - b) <= SLACK * Math.max(1, Math.abs(a), Math.abs(b));
/** π: Math.PI is the double just below it. */
const PI: Iv = [Math.PI, nextUp(Math.PI)];
const PI2 = sqr(PI), PI3 = mul(PI2, PI), PI4 = sqr(PI2);
const SQRT12 = sqrtIv(pt(12)), SQRT3 = sqrtIv(pt(3));
function widen8(v: number): Iv { let lo = v, hi = v; for (let i = 0; i < 8; i++) { lo = nextDown(lo); hi = nextUp(hi); } return [lo, hi]; }
/** sin over an interval of radians: the ends widened by 8 ulps (ECMA-262 bounds no libm), plus ±1 where a peak may fall. */
function sinIv(t: Iv): Iv {
  if (!(t[1] - t[0] < 6)) return [-1, 1];
  const a = widen8(Math.sin(t[0])), b = widen8(Math.sin(t[1]));
  let lo = Math.min(a[0], b[0]), hi = Math.max(a[1], b[1]);
  const slack = 1e-9 * Math.max(1, Math.abs(t[0]), Math.abs(t[1]));
  const hits = (off: number) => { const k = Math.ceil((t[0] - slack - off) / (2 * Math.PI)); return off + 2 * k * Math.PI <= t[1] + slack; };
  if (hits(Math.PI / 2)) hi = 1;
  if (hits(-Math.PI / 2)) lo = -1;
  return [Math.max(-1, lo), Math.min(1, hi)];
}

// ---------------------------------------------------------------- own canonical JSON + SHA-256
function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v !== null && typeof v === "object") {
    const e = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(e.map(([k, x]) => [k, sortKeys(x)]));
  }
  return v;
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
/** "sha256:" + hex of the canonical JSON (keys sorted). */
export const snapSha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;

// ---------------------------------------------------------------- shared restatements
type W = Record<string, any>;
type Row = { id: string; status: string; value: Iv; limit: number };
const gradeOwn = (v: Iv, a: Iv) => (v[1] <= a[0] ? "met" : v[0] > a[1] ? "short" : "not_proven");
const fail = (fault: SnapFault, detail: string): SnapCheck => ({ ok: false, fault, detail });
const cited = (c: unknown, positive = true): c is { band: Iv; source: string } =>
  !!c && typeof c === "object" && isIv((c as W).band) && typeof (c as W).source === "string" && (c as W).source.length > 0 && (!positive || (c as W).band[0] > 0);
/** Compare stored rows with own: same ids in order, same status, same limit, stored value holding own. */
function rowsMatch(stored: unknown, own: readonly Row[]): string | null {
  if (!Array.isArray(stored) || stored.length !== own.length) return `expected ${own.length} rows`;
  for (let i = 0; i < own.length; i++) {
    const s = stored[i] as W, o = own[i]!;
    if (!s || s.id !== o.id) return `row ${i} should be ${o.id}`;
    if (s.status !== o.status) return `row ${o.id}: stored ${s.status}, own ${o.status}`;
    if (!near(o.limit, s.limit)) return `row ${o.id}: limit ${s.limit} vs own ${o.limit}`;
    if (!held(o.value, s.value)) return `row ${o.id}: stored value does not hold own [${o.value[0]}, ${o.value[1]}]`;
  }
  return null;
}
const statusMap = (rows: readonly Row[]) => Object.fromEntries(rows.map((r) => [r.id, r.status]));
function sealOk(w: W): string | null {
  const { digest, storedDigest, ...body } = w;
  const { proof, ...declared } = body;
  void proof;
  if (digest !== snapSha(declared)) return "declared digest";
  if (storedDigest !== snapSha(body)) return "stored digest";
  return null;
}
const stripOk = (s: W) => !!s && fin(s.L) && s.L > 0 && isIv(s.b) && s.b[0] > 0 && isIv(s.t) && s.t[0] > 0 && isIv(s.E) && s.E[0] > 0;
const factorOk = (f: unknown) => fin(f) && f >= 1;

// ---------------------------------------------------------------- buckling
const SERIES_N = 40;
const ENDS: Record<string, number> = { "clamped-free": 2, "pinned-pinned": 1, "clamped-clamped": 0.5 };
function coefsOwn(ends: string): Iv[] {
  const cs: Iv[] = [];
  for (let m = 0; m <= SERIES_N + 2; m++) {
    const top = ends === "clamped-free" ? 2 * m : ends === "pinned-pinned" ? 2 * m + 1 : 2 * m + 4;
    let c: Iv = pt(ends === "clamped-clamped" ? 2 * m + 2 : 1);
    for (let j = 2; j <= top; j++) c = div(c, pt(j));
    cs.push(m % 2 ? neg(c) : c);
  }
  return cs;
}
/** The characteristic series on μ ⊂ [0, 12], with the tail 2|c_{N+1}|x^{N+1}; the ratio |c_{N+2}/c_{N+1}|·x ≤ 1/2 is
 *  checked here (the ratios fall with m for all three series, so the tail is dominated by a halving geometric sum). */
function charOwn(cs: readonly Iv[], mu: Iv): Iv | null {
  if (!(mu[0] >= 0 && mu[1] <= 12)) return null;
  const x = sqr(mu);
  const c1 = cs[SERIES_N + 1]!, c2 = cs[SERIES_N + 2]!, m1 = Math.max(Math.abs(c1[0]), Math.abs(c1[1]));
  if (!(mul(div([Math.max(Math.abs(c2[0]), Math.abs(c2[1])), Math.max(Math.abs(c2[0]), Math.abs(c2[1]))], [Math.min(Math.abs(c1[0]), Math.abs(c1[1])), Math.min(Math.abs(c1[0]), Math.abs(c1[1]))]), pt(x[1]))[1] <= 0.5)) return null;
  let acc = cs[SERIES_N]!;
  for (let m = SERIES_N - 1; m >= 0; m--) acc = add(mul(acc, x), cs[m]!);
  let xp: Iv = ONE;
  for (let m = 0; m <= SERIES_N; m++) xp = mul(xp, pt(x[1]));
  const T = mul(pt(2 * m1), xp)[1];
  return add(acc, [-T, T]);
}
function checkBuckling(w: W): SnapCheck {
  const p = w.problem as W, c = w.claims as W;
  if (!p || p.kind !== "buckling" || !(p.ends in ENDS)) return fail("problem", "not a buckling problem");
  if (!c || !Array.isArray(c.rows)) return fail("claims", "no claims");
  const valid = stripOk(p.strip) && isIv(p.load?.P) && p.load.P[0] >= 0 && cited(p.elasticLimit);
  const refusal = !valid ? "invalid problem" : p.load.follower ? "follower" : !(p.strip.L / p.strip.t[1] >= 20) ? "slender" : null;
  const np = (why: string): Row => ({ id: "buckling", status: "not_proven", value: [0, 0], limit: 0, ...(why ? {} : {}) });
  if (refusal) {
    if (c.status !== "refused") return fail("claims", `the problem must be refused (${refusal})`);
    const e = rowsMatch(c.rows, [np(refusal)]);
    return e ? fail("rows", e) : { ok: true, kind: "buckling", status: "refused", rows: { buckling: "not_proven" } };
  }
  if (c.status === "refused") {
    // A solver may refuse a valid problem (its search failed); a refusal claims nothing.
    const e = rowsMatch(c.rows, [np("")]);
    return e ? fail("rows", e) : { ok: true, kind: "buckling", status: "refused", rows: { buckling: "not_proven" } };
  }
  if (c.status !== "certified") return fail("claims", "status");
  const br = w.proof?.bracket, cover = w.proof?.cover;
  if (!isIv(br) || !(br[0] > 0) || !isIv(c.mu) || c.mu[0] !== br[0] || c.mu[1] !== br[1]) return fail("root", "the bracket must be the claimed μ");
  const cs = coefsOwn(p.ends);
  const fa = charOwn(cs, pt(br[0])), fb = charOwn(cs, pt(br[1]));
  if (!fa || !fb || !((fa[1] < 0 && fb[0] > 0) || (fa[0] > 0 && fb[1] < 0))) return fail("root", "no proven sign change on the bracket");
  if (!Array.isArray(cover) || cover.length < 2 || cover[0] !== 0 || cover[cover.length - 1] !== br[0]) return fail("cover", "the cover must run from 0 to μa");
  for (let i = 0; i + 1 < cover.length; i++) {
    const a = cover[i], b = cover[i + 1];
    if (!fin(a) || !fin(b) || !(a < b)) return fail("cover", `cell ${i} is not increasing`);
    const f = charOwn(cs, [a, b]);
    if (!f || !(f[0] > 0 || f[1] < 0)) return fail("cover", `cell ${i} [${a}, ${b}] may hold a root`);
  }
  const s = p.strip, mu: Iv = [br[0], br[1]];
  const EI = div(mul(mul(s.E, s.b), mul(s.t, sqr(s.t))), pt(12));
  const Pcr = div(mul(sqr(mu), EI), sqr(pt(s.L))), sigmaCr = div(Pcr, mul(s.b, s.t)), k = div(PI, mu);
  if (!held(Pcr, c.Pcr) || !held(sigmaCr, c.sigmaCr) || !held(k, c.k)) return fail("claims", "P_cr, σ_cr or k does not hold its own");
  let row: Row;
  const nb = p.factors?.nb;
  if (!factorOk(nb)) row = { id: "buckling", status: "not_proven", value: p.load.P, limit: 0 };
  else {
    const v = mul(pt(nb), p.load.P), elastic = sigmaCr[1] <= p.elasticLimit.band[0];
    const g = gradeOwn(v, Pcr);
    row = { id: "buckling", status: g === "met" && !elastic ? "not_proven" : g, value: v, limit: Pcr[0] };
  }
  const e = rowsMatch(c.rows, [row]);
  return e ? fail("rows", e) : { ok: true, kind: "buckling", status: "certified", rows: statusMap([row]) };
}

// ---------------------------------------------------------------- the shallow arch, restated
interface Par { H: Iv; R2: Iv; r: Iv; Fu: Iv; Eu: Iv; epsU: Iv }
function paramsOwn(s: W): Par {
  const r = div(s.t, SQRT12), L = pt(s.L), L3 = mul(L, sqr(L));
  const H = div(s.rise, r);
  const R2 = add(sqr(H), div(mul(pt(4), mul(s.preShorten, L)), mul(PI2, sqr(r))));
  const EI = div(mul(mul(s.E, s.b), mul(s.t, sqr(s.t))), pt(12));
  return { H, R2, r, Fu: div(mul(pt(2), mul(mul(PI3, EI), r)), L3), Eu: div(mul(mul(EI, PI4), sqr(r)), mul(pt(2), L3)), epsU: div(mul(PI2, sqr(r)), sqr(L)) };
}
const g = (x: Iv, lam: Iv, p: Par) => sub(sub(add(x, mul(pt(0.25), mul(x, sub(sqr(x), p.R2)))), p.H), lam);
const h11 = (x: Iv, p: Par) => add(ONE, mul(pt(0.25), sub(mul(pt(3), sqr(x)), p.R2)));
const S = (x: Iv, p: Par) => sub(sqr(x), p.R2);
function stab(X: Iv, p: Par): string {
  const h = h11(X, p), s = S(X, p);
  return h[0] > 0 && s[0] > -16 ? "stable" : h[1] < 0 || s[1] < -16 ? "unstable" : "open";
}
function kraw(X: Iv, lam: Iv, p: Par, y: number): Iv {
  const m = midOf(X), mI = pt(m);
  return add(sub(mI, mul(pt(y), g(mI, lam, p))), mul(sub(ONE, mul(pt(y), h11(X, p))), sub(X, mI)));
}
interface Root { X: Iv; y: number; stab: string }
/** A census: analytic tails, a contiguous cover, every cell proven. Returns its roots, or why it fails. */
function censusOwn(c: W, p: Par): Root[] | string {
  if (!c || !isIv(c.lam) || !fin(c.lo) || !fin(c.hi) || !Array.isArray(c.cells) || !c.cells.length) return "malformed";
  const lam: Iv = c.lam;
  // Below lo (lo < 0, lo² ≥ R²): ξ(1 + (ξ² − R²)/4) ≤ ξ ≤ lo, so g ≤ lo − H − λ.
  if (!(c.lo < 0 && sqr(pt(c.lo))[0] >= p.R2[1] && sub(sub(pt(c.lo), p.H), lam)[1] < 0)) return "the lower tail needs lo < 0, lo² ≥ R² and lo − H − λ < 0";
  if (!(c.hi >= 0 && h11(pt(c.hi), p)[0] > 0 && g(pt(c.hi), lam, p)[0] > 0)) return "the upper tail needs hi ≥ 0, g' > 0 and g > 0 there";
  const roots: Root[] = [];
  let at = c.lo;
  for (let i = 0; i < c.cells.length; i++) {
    const cell = c.cells[i] as W;
    if (!cell || !isIv(cell.X) || cell.X[0] !== at || !(cell.X[0] < cell.X[1])) return `cell ${i} does not continue the cover`;
    const X: Iv = cell.X;
    if (cell.kind === "none") {
      const m = pt(midOf(X)), nat = g(X, lam, p), mv = add(g(m, lam, p), mul(h11(X, p), sub(X, m)));
      if (!(Math.max(nat[0], mv[0]) > 0 || Math.min(nat[1], mv[1]) < 0)) return `exclusion cell ${i} may hold a root`;
    } else if (cell.kind === "root") {
      if (!fin(cell.y) || !strictlyIn(kraw(X, lam, p, cell.y), X)) return `root cell ${i}: Krawczyk does not contract`;
      roots.push({ X, y: cell.y, stab: stab(X, p) });
    } else return `cell ${i} has no kind`;
    at = X[1];
  }
  if (at !== c.hi) return "the cover stops short of hi";
  return roots;
}
/** A chain: contiguous faces, Krawczyk on each cell, every cell stable, joins (from `from` at the first face, between
 *  cells, and into `into` at the last face). dir = +1 for up (faces ascending from lamStart), −1 for down. */
function chainOwn(cells: unknown, p: Par, dir: 1 | -1, lamStart: number, from: Root, into: Root | null): string | null {
  if (!Array.isArray(cells)) return "malformed chain";
  let face = lamStart, prev = { X: from.X, y: from.y };
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i] as W;
    if (!c || !isIv(c.lam) || !isIv(c.X) || !fin(c.y) || !(c.lam[0] < c.lam[1])) return `cell ${i} malformed`;
    if ((dir === 1 ? c.lam[0] : c.lam[1]) !== face) return `cell ${i} does not start at the last face`;
    const X: Iv = c.X;
    if (!within(kraw(prev.X, pt(face), p, prev.y), X)) return `join into cell ${i}: the root at λ = ${face} is not inside its box`;
    if (!strictlyIn(kraw(X, c.lam, p, c.y), X)) return `krawczyk:cell ${i}`;
    if (stab(X, p) !== "stable") return `stability:cell ${i}`;
    face = dir === 1 ? c.lam[1] : c.lam[0];
    prev = { X, y: c.y };
  }
  if (into && !within(kraw(prev.X, pt(face), p, prev.y), into.X)) return "the last join misses the target cell";
  return null;
}
const chainFault = (e: string): SnapCheck => e.includes("krawczyk:") ? fail("krawczyk", e) : e.includes("stability:") ? fail("stability", e) : e.includes("join") ? fail("join", e) : fail("cells", e);
const LAMBDA_CAP = 200, SLOPE_MAX = 0.15;

interface SnapOwn { status: string; rows: Row[]; par: Par; cocked: Root | null; fired: Root | null; foldLam: Iv | null; wall: Iv | null; restRoots: Root[] | null; maxXi: number }
/** Everything the snap proof establishes, in own arithmetic; or a fault. */
function snapOwn(w: W): SnapOwn | SnapCheck {
  const p = w.problem as W, c = w.claims as W, pr = w.proof as W;
  if (!p || !c || !pr) return fail("problem", "malformed");
  const s = p.strip as W;
  const valid = p.ends === "pinned" && stripOk(s) && isIv(s.rise) && s.rise[0] >= 0 && isIv(s.preShorten) && s.preShorten[0] >= 0 && p.load?.kind === "sine-pad";
  const np = (id: string): Row => ({ id, status: "not_proven", value: [0, 0], limit: 0 });
  const par = valid ? paramsOwn(s) : ({ H: [0, 0], R2: [0, 0], r: [0, 0], Fu: [0, 0], Eu: [0, 0], epsU: [0, 0] } as Par);
  const base = { par, cocked: null, fired: null, foldLam: null, wall: null, restRoots: null, maxXi: 0 };
  if (!valid || p.load.follower || !(s.L / s.t[1] >= 20)) {
    if (c.status !== "refused" && c.status !== "out-of-range") return fail("claims", "the problem must be refused");
    return { status: c.status, rows: [np("stability"), np("snap-through")], ...base };
  }
  for (const k of ["H", "R2", "r", "Fu", "Eu", "epsU"] as const) if (!held(par[k], c.params?.[k])) return fail("claims", `parameter ${k} does not hold its own`);
  if (c.status === "refused") return fail("claims", "a valid problem is not refused");
  // rest
  if (!pr.rest) {
    if (c.status !== "unresolved") return fail("claims", "without a rest census the status is unresolved");
    return { status: "unresolved", rows: [np("stability"), np("snap-through")], ...base };
  }
  const rr = censusOwn(pr.rest, par);
  if (typeof rr === "string") return fail("census", `rest: ${rr}`);
  if (!(pr.rest.lam[0] === 0 && pr.rest.lam[1] === 0)) return fail("census", "the rest census is at λ = 0");
  const stableR = rr.filter((x) => x.stab === "stable");
  if (rr.some((x) => x.stab === "open")) {
    if (c.status !== "unresolved") return fail("claims", "an undecided rest root leaves the status unresolved");
    return { status: "unresolved", rows: [np("stability"), np("snap-through")], ...base, restRoots: rr };
  }
  if (stableR.length < 2) {
    if (c.status !== "not-bistable") return fail("claims", `the rest census proves ${stableR.length} stable state(s): not bistable`);
    return { status: "not-bistable", rows: [{ id: "stability", status: "short", value: [0, 0], limit: 0 }, np("snap-through")], ...base, restRoots: rr };
  }
  if (c.status === "not-bistable") return fail("claims", "the rest census proves two stable states");
  const cocked = stableR[0]!, fired = stableR[stableR.length - 1]!;
  if (!held(kraw(cocked.X, [0, 0], par, cocked.y), c.cocked) || !held(kraw(fired.X, [0, 0], par, fired.y), c.fired)) return fail("claims", "the cocked or fired box does not hold its own");
  const stabRow: Row = { id: "stability", status: "met", value: h11(cocked.X, par), limit: 0 };
  const own = { ...base, cocked, fired, restRoots: rr };
  // up
  const up = pr.up as W[];
  const eu = chainOwn(up, par, 1, 0, cocked, null);
  if (eu) return chainFault(`up: ${eu}`);
  const lamA = up.length ? up[up.length - 1]!.lam[1] : 0;
  let maxXi = 0;
  for (const r of rr) maxXi = Math.max(maxXi, Math.abs(r.X[0]), Math.abs(r.X[1]));
  for (const x of up) maxXi = Math.max(maxXi, Math.abs(x.X[0]), Math.abs(x.X[1]));
  if (c.status === "no-fold") {
    if (lamA !== LAMBDA_CAP) return fail("claims", "no-fold needs the chain to reach the load cap");
    return { ...own, maxXi, status: "no-fold", rows: [stabRow, { id: "snap-through", status: "short", value: [0, 0], limit: 0 }] };
  }
  const unresolved = (): SnapOwn => ({ ...own, maxXi, status: "unresolved", rows: [stabRow, np("snap-through")] });
  // wall
  if (!pr.wall) { if (c.status !== "unresolved") return fail("wall", "no wall"); return unresolved(); }
  const W0 = pr.wall;
  if (!isIv(W0) || !(W0[0] < W0[1])) return fail("wall", "malformed wall");
  const hw = h11(W0, par), sw = S(W0, par);
  if (!(hw[1] < 0 || sw[1] < -16)) return fail("wall", "the wall is not proven unstable");
  if (!(cocked.X[1] < W0[0]) || up.some((x) => !(x.X[1] < W0[0]))) return fail("wall", "a stable box reaches the wall");
  // past
  if (!pr.past) { if (c.status !== "unresolved") return fail("bracket", "no past census"); return { ...unresolved(), wall: W0 }; }
  const pc = censusOwn(pr.past, par);
  if (typeof pc === "string") return fail("census", `past: ${pc}`);
  const lamB = pr.past.lam[0];
  if (!(pr.past.lam[1] === lamB && lamB > lamA)) return fail("bracket", "the past census must sit at one load beyond the chain's end");
  const st = pc.filter((x) => x.stab === "stable");
  if (pc.some((x) => x.stab === "open") || st.length !== 1 || !(st[0]!.X[0] > W0[1])) return fail("bracket", "past the fold the census must prove exactly one stable state, above the wall");
  // down
  const down = pr.down as W[];
  if (!Array.isArray(down) || !down.length) return fail("cells", "no far chain");
  const ed = chainOwn(down, par, -1, lamB, st[0]!, fired);
  if (ed) return chainFault(`down: ${ed}`);
  if (down[down.length - 1]!.lam[0] !== 0) return fail("cells", "the far chain must end at λ = 0");
  for (const x of down) maxXi = Math.max(maxXi, Math.abs(x.X[0]), Math.abs(x.X[1]));
  // trace
  const tr = pr.trace as W[];
  if (!Array.isArray(tr) || !tr.length) return fail("trace", "no displacement trace");
  for (let i = 0; i < tr.length; i++) {
    const t = tr[i]!;
    if (!isIv(t.xi) || (i > 0 && t.xi[0] !== tr[i - 1]!.xi[1])) return fail("trace", `cell ${i} does not continue the trace`);
    const x: Iv = t.xi, sb = stab(x, par), Sx = S(x, par);
    const load = sb === "stable" ? "met" : sb === "unstable" ? "short" : "not_proven", heldSt = Sx[0] > -16 ? "met" : Sx[1] < -16 ? "short" : "not_proven";
    if (t.load !== load || t.held !== heldSt) return fail("trace", `cell ${i}: stored ${t.load}/${t.held}, own ${load}/${heldSt}`);
    if (!held(g(x, [0, 0], par), t.lam) || !held(h11(x, par), t.h11) || !held(Sx, t.S)) return fail("trace", `cell ${i}: an enclosure does not hold its own`);
  }
  if (!(tr[0]!.xi[0] <= cocked.X[1] && tr[tr.length - 1]!.xi[1] >= fired.X[0])) return fail("trace", "the trace must run from the cocked to the fired detent");
  // fold claims
  const A = up.length ? (up[up.length - 1]!.X as Iv) : cocked.X;
  const f = c.fold;
  if (!f || !isIv(f.lam) || f.lam[0] !== lamA || f.lam[1] !== lamB) return fail("bracket", "the claimed fold bracket is not [λA, λB]");
  if (!held([mul(pt(lamA), par.Fu)[0], mul(pt(lamB), par.Fu)[1]], f.force)) return fail("bracket", "the fold force does not hold its own");
  if (!isIv(f.xi) || f.xi[0] !== A[0] || f.xi[1] !== W0[0]) return fail("bracket", "the fold's ξ range is not [A.lo, wall.lo]");
  // slope gate
  const slope: Iv = [0, div(mul(mul(PI, par.r), pt(maxXi)), pt(s.L))[1]];
  if (!held(slope, c.slope)) return fail("claims", "slope");
  if (slope[1] > SLOPE_MAX) {
    if (c.status !== "out-of-range") return fail("claims", "the slope gate fails: out of range");
    return { ...own, maxXi, wall: W0, foldLam: [lamA, lamB], status: "out-of-range", rows: [np("stability"), np("snap-through")] };
  }
  if (c.status !== "certified") return fail("claims", `everything is proven: the status is certified, not ${c.status}`);
  return { ...own, maxXi, wall: W0, foldLam: [lamA, lamB], status: "certified", rows: [stabRow, { id: "snap-through", status: "met", value: [lamA, lamB], limit: lamB }] };
}
function checkSnap(w: W): SnapCheck {
  const o = snapOwn(w);
  if ("ok" in o) return o;
  const e = rowsMatch(w.claims.rows, o.rows);
  return e ? fail("rows", e) : { ok: true, kind: "snap", status: o.status, rows: statusMap(o.rows) };
}

// ---------------------------------------------------------------- constant force
function checkConstantForce(w: W): SnapCheck {
  const p = w.problem as W, c = w.claims as W;
  if (!p || !c) return fail("problem", "malformed");
  const s = p.strip as W;
  const valid = stripOk(s) && isIv(s.rise) && s.rise[0] >= 0 && isIv(s.preShorten) && s.preShorten[0] >= 0 && cited(p.leaf?.k, false) && p.leaf.k.band[0] >= 0 && isIv(p.leaf.preload)
    && isIv(p.stroke) && p.stroke[0] < p.stroke[1] && fin(p.target?.force) && fin(p.target?.tol) && p.target.tol > 0 && s.L / s.t[1] >= 20
    && div(mul(PI, pt(Math.max(Math.abs(p.stroke[0]), Math.abs(p.stroke[1])))), pt(s.L))[1] <= SLOPE_MAX;
  const nps: Row[] = ["constant-force", "held-stability", "load-control"].map((id) => ({ id, status: "not_proven", value: [0, 0], limit: 0 }));
  if (!valid || c.status === "refused") {
    if (!valid && c.status !== "refused") return fail("claims", "the problem must be refused");
    const e = rowsMatch(c.rows, nps);
    return e ? fail("rows", e) : { ok: true, kind: "constant-force", status: "refused", rows: statusMap(nps) };
  }
  const par = paramsOwn(s), cells = w.proof?.cells as W[];
  if (!Array.isArray(cells) || !cells.length) return fail("cells", "no cells");
  let F: Iv | null = null, K: Iv | null = null, Sh: Iv | null = null;
  const lo = p.target.force - p.target.tol, hi = p.target.force + p.target.tol;
  let outside: Iv | null = null, negS: Iv | null = null, negK: Iv | null = null;
  for (let i = 0; i < cells.length; i++) {
    const cl = cells[i]!;
    if (!isIv(cl.u) || !(cl.u[0] < cl.u[1]) || cl.u[0] !== (i ? cells[i - 1]!.u[1] : p.stroke[0])) return fail("cells", `cell ${i} does not continue the stroke`);
    const u: Iv = cl.u, xi = div(u, par.r);
    const Fat = (v: Iv) => add(add(p.leaf.preload, mul(p.leaf.k.band, v)), mul(par.Fu, g(div(v, par.r), [0, 0], par)));
    const k = add(p.leaf.k.band, div(mul(par.Fu, h11(xi, par)), par.r)), sx = S(xi, par);
    const m = pt(midOf(u)), nat = Fat(u), mv = add(Fat(m), mul(k, sub(u, m)));
    const f: Iv = [Math.max(nat[0], mv[0]), Math.min(nat[1], mv[1])];
    if (!held(f, cl.F) || !held(k, cl.K) || !held(sx, cl.S)) return fail("cells", `cell ${i}: an enclosure does not hold its own`);
    F = F ? hull(F, f) : f; K = K ? hull(K, k) : k; Sh = Sh ? hull(Sh, sx) : sx;
    if (!outside && (f[0] > hi || f[1] < lo)) outside = f;
    if (!negS && sx[1] < -16) negS = sx;
    if (!negK && k[1] < 0) negK = k;
  }
  if (cells[cells.length - 1]!.u[1] !== p.stroke[1]) return fail("cells", "the cells stop short of the stroke's end");
  if (!held(F!, c.force) || !held(K!, c.stiffness)) return fail("claims", "force or stiffness hull");
  const rows: Row[] = [
    F![0] >= lo && F![1] <= hi ? { id: "constant-force", status: "met", value: F!, limit: p.target.tol } : outside ? { id: "constant-force", status: "short", value: outside, limit: p.target.tol } : { id: "constant-force", status: "not_proven", value: F!, limit: p.target.tol },
    Sh![0] > -16 ? { id: "held-stability", status: "met", value: Sh!, limit: -16 } : negS ? { id: "held-stability", status: "short", value: negS, limit: -16 } : { id: "held-stability", status: "not_proven", value: Sh!, limit: -16 },
    K![0] > 0 ? { id: "load-control", status: "met", value: K!, limit: 0 } : negK ? { id: "load-control", status: "short", value: negK, limit: 0 } : { id: "load-control", status: "not_proven", value: K!, limit: 0 },
  ];
  const e = rowsMatch(c.rows, rows);
  return e ? fail("rows", e) : { ok: true, kind: "constant-force", status: "certified", rows: statusMap(rows) };
}

// ---------------------------------------------------------------- the mousetrap
/**
 * mousetrap: the snap proof first (its own claims and rows, as for kind "snap"), then every row in own arithmetic:
 * fires from its own fold bracket and travel; the released energy from its own detent boxes; the material rows from
 * its own strain samples over the stored graded path (which must hold its own cocked … landing range), E applied once
 * after the reduction, validity first, Langer, Goodman with the compressive mean clamped and the sub-cycle envelope,
 * a finite record never "infinite" and never past its cycles, no defaulted factor; clearance from its own energy bound
 * over every mode (Σ_{n≥2} n⁻⁴ = π⁴/90 − 1) and its own fired detent; then validity gates the elastic rows.
 */
const TAIL_MODES = 0.16465, PATH_CELLS = 32, REACH_CELLS = 256;
const cellsOwn = (a: number, b: number, n: number): Iv[] => Array.from({ length: n }, (_, i) => [a + ((b - a) * i) / n, i === n - 1 ? b : a + ((b - a) * (i + 1)) / n] as Iv);
const absIv = (a: Iv): Iv => (a[0] >= 0 ? a : a[1] <= 0 ? neg(a) : [0, Math.max(-a[0], a[1])]);
const imax = (a: Iv, b: Iv): Iv => [Math.max(a[0], b[0]), Math.max(a[1], b[1])];
const imin = (a: Iv, b: Iv): Iv => [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
const energyOwn = (x: Iv, p: Par) => add(mul(pt(0.5), sqr(sub(x, p.H))), mul(pt(1 / 16), sqr(S(x, p))));
function fibre(x: Iv, sign: number, p: Par): Iv {
  const bend = mul(SQRT3, sub(x, p.H));
  return mul(p.epsU, add(sign === 1 ? bend : neg(bend), mul(pt(0.25), S(x, p))));
}
function turnsOwn(samples: readonly Iv[]): number {
  const s = [...samples, samples[0]!];
  let dir = 0, first = 0, n = 0, pLo = s[0]![0], tHi = s[0]![1];
  for (let i = 1; i < s.length; i++) {
    const [lo, hi] = s[i]!;
    if (dir === 0) { if (lo > tHi) { dir = first = 1; pLo = lo; } else if (hi < pLo) { dir = first = -1; tHi = hi; } else { pLo = Math.max(pLo, lo); tHi = Math.min(tHi, hi); } }
    else if (dir === 1) { if (hi < pLo) { n++; dir = -1; tHi = hi; } else pLo = Math.max(pLo, lo); }
    else if (lo > tHi) { n++; dir = 1; pLo = lo; } else tHi = Math.min(tHi, hi);
  }
  if (first !== 0 && dir !== first) n++;
  return n;
}
function materialBad(m: W): boolean {
  if (!m || !(["E", "Sy", "Sut", "density"] as const).every((k) => cited(m[k]))) return true;
  if (!cited(m.nu, false) || !(m.nu.band[0] >= 0 && m.nu.band[1] < 0.5) || !(m.Sut.band[1] >= m.Sy.band[0])) return true;
  const e = m.endurance;
  if (!e || (e.kind === "knee" ? !cited(e.Se) : e.kind === "finite" ? !(cited(e.Sf) && fin(e.cycles) && e.cycles >= 1) : true)) return true;
  const d = m.derating;
  if (!d) return true;
  if (d.kind === "marin") return !(["ka", "kb", "kc", "kd", "ke", "Kf"] as const).every((k) => cited(d[k])) || !(d.Kf.band[0] >= 1);
  return d.kind !== "component" || !(typeof d.source === "string" && d.source.length > 0);
}
/** The four material rows from strain histories (E applied after the reduction) and the strain peak. */
function materialOwn(m: W, fac: W | undefined, life: W | undefined, E: Iv, peak: Iv, hists: readonly (readonly Iv[])[]): Row[] {
  const npr = (id: string, value: Iv = [0, 0]): Row => ({ id, status: "not_proven", value, limit: 0 });
  const rl = m?.reversibleLimit;
  const validity: Row = cited(rl) ? { id: "model-validity", status: gradeOwn(peak, rl.band), value: peak, limit: rl.band[0] } : { id: "model-validity", status: "not_proven", value: peak, limit: 0 };
  if (materialBad(m)) return [validity, npr("design-margin-yield"), npr("first-cycle-yield"), npr("fatigue")];
  if (validity.status !== "met") return [validity, npr("design-margin-yield", peak), npr("first-cycle-yield"), npr("fatigue")];
  const out: Row[] = [validity];
  const ny = fac?.ny, nf = fac?.nf;
  if (factorOk(ny)) { const a = div(m.Sy.band, pt(ny)); out.push({ id: "design-margin-yield", status: gradeOwn(peak, a), value: peak, limit: a[0] }); }
  else out.push(npr("design-margin-yield", peak));
  const cyc = hists.map((s) => {
    let mx = s[0]!, mn = s[0]!;
    for (const x of s) { mx = imax(mx, x); mn = imin(mn, x); }
    const mean = mul(pt(0.5), add(mx, mn)), a = mul(pt(0.5), sub(mx, mn)), amp = mul(E, [Math.max(0, a[0]), Math.max(0, a[1])]);
    return { mx: mul(E, mx), mn: mul(E, mn), mean: mul(E, mean), amp: [Math.max(0, amp[0]), amp[1]] as Iv, turns: turnsOwn(s) };
  });
  if (factorOk(ny)) {
    let w: Iv = [0, 0]; for (const c of cyc) w = imax(w, imax(absIv(c.mx), absIv(c.mn)));
    const a = div(m.Sy.band, pt(ny));
    out.push({ id: "first-cycle-yield", status: gradeOwn(w, a), value: w, limit: a[0] });
  } else out.push(npr("first-cycle-yield"));
  const lifeOk = life && (life.kind === "infinite" || (life.kind === "units" && fin(life.units) && life.units > 0));
  if (!factorOk(nf) || !lifeOk) { out.push(npr("fatigue")); return out; }
  const e = m.endurance, d = m.derating;
  let Se: Iv = e.kind === "knee" ? e.Se.band : e.Sf.band;
  if (d.kind === "marin") { for (const k of [d.ka, d.kb, d.kc, d.kd, d.ke]) Se = mul(Se, k.band); Se = div(Se, d.Kf.band); }
  if (e.kind === "finite" && (life!.kind === "infinite" || cyc.some((c) => c.turns > 2 || life!.units > e.cycles))) { out.push(npr("fatigue")); return out; }
  let w: Iv = [0, 0];
  for (const c of cyc) {
    const goodman = mul(pt(nf), add(div(c.amp, Se), div([Math.max(0, c.mean[0]), Math.max(0, c.mean[1])], m.Sut.band)));
    const env = mul(pt(nf), div([Math.max(0, c.mx[0]), Math.max(0, c.mx[1])], m.Sut.band));
    w = imax(w, imax(goodman, env));
  }
  out.push({ id: "fatigue", status: gradeOwn(w, [1, 1]), value: w, limit: 1 });
  return out;
}
function checkMousetrap(w: W): SnapCheck {
  const f = w.problem as W, c = w.claims as W;
  if (!f || f.kind !== "mousetrap" || !c || !c.snap) return fail("problem", "not a mousetrap");
  const o = snapOwn({ problem: { kind: "snap", strip: f.strip, ends: "pinned", load: { kind: "sine-pad" } }, claims: c.snap, proof: w.proof });
  if ("ok" in o) return o;
  const es = rowsMatch(c.snap.rows, o.rows);
  if (es) return fail("rows", `snap: ${es}`);
  const npr = (id: string): Row => ({ id, status: "not_proven", value: [0, 0], limit: 0 });
  const stab = o.rows[0]!;
  const MAT = ["model-validity", "design-margin-yield", "first-cycle-yield", "fatigue"];
  const s = f.stop as W, ok = fin;
  const fixtureOk = ok(f.trigger?.force) && f.trigger.force >= 0 && ok(f.trigger.travel) && f.trigger.travel >= 0 && ok(f.energyReq) && f.energyReq >= 0
    && !!s && ok(s.x0) && ok(s.x1) && ok(s.z) && ok(s.clearance) && 0 <= s.x0 && s.x0 < s.x1 && s.x1 <= f.strip.L && s.z > 0 && s.clearance >= 0;
  if (!fixtureOk) {
    const rows = [stab, npr("fires"), npr("released-energy"), ...MAT.map(npr), npr("clearance")];
    const e = rowsMatch(c.rows, rows);
    return e ? fail("rows", e) : { ok: true, kind: "mousetrap", status: o.status, rows: statusMap(rows) };
  }
  const par = o.par, pr = w.proof as W;
  const ck = o.cocked ? kraw(o.cocked.X, [0, 0], par, o.cocked.y) : null, fd = o.fired ? kraw(o.fired.X, [0, 0], par, o.fired.y) : null;
  const certified = o.status === "certified";
  // fires
  let fires: Row;
  if (certified && ck) {
    const up = pr.up as W[], A: Iv = up.length ? up[up.length - 1]!.X : ck, W0 = o.wall!, lam = o.foldLam!;
    const F: Iv = [mul(pt(lam[0]), par.Fu)[0], mul(pt(lam[1]), par.Fu)[1]];
    const T = mul(par.r, [sub(pt(A[0]), pt(ck[1]))[0], sub(pt(W0[0]), pt(ck[0]))[1]]);
    const tr = f.trigger, short = tr.force < F[0] || tr.travel < T[0], met = tr.force >= F[1] && tr.travel >= T[1];
    fires = { id: "fires", status: short ? "short" : met ? "met" : "not_proven", value: F, limit: tr.force };
  } else fires = o.status === "no-fold" ? { id: "fires", status: "short", value: [0, 0], limit: f.trigger.force } : npr("fires");
  // energy
  let energy: Row;
  if (ck && fd) {
    const rel = mul(par.Eu, sub(energyOwn(ck, par), energyOwn(fd, par))), bend = mul(par.Eu, sub(mul(pt(0.5), sqr(sub(ck, par.H))), mul(pt(0.5), sqr(sub(fd, par.H)))));
    if (!held(rel, c.energy?.released) || !held(bend, c.energy?.bending)) return fail("claims", "the released energy does not hold its own");
    energy = { id: "released-energy", status: rel[0] >= f.energyReq ? "met" : rel[1] < f.energyReq ? "short" : "not_proven", value: rel, limit: f.energyReq };
  } else energy = npr("released-energy");
  // material
  let mat: Row[], graded = false;
  const mE = f.material?.E?.band, sE: Iv = f.strip.E;
  if (!ck || !fd || !(isIv(mE) && mE[0] <= sE[0] && sE[1] <= mE[1])) mat = MAT.map(npr);
  else {
    graded = true;
    let top = fd[1];
    for (const x of pr.down as W[]) top = Math.max(top, x.X[1]);
    const path = c.path;
    if (!isIv(path) || !held([ck[0], top], path)) return fail("claims", "the graded path does not cover the cocked detent through the landing");
    const cells = cellsOwn(path[0], path[1], PATH_CELLS);
    let peak: Iv = [0, 0];
    for (const x of cells) peak = imax(peak, mul(par.epsU, add(absIv(mul(SQRT3, sub(x, par.H))), absIv(mul(pt(0.25), S(x, par))))));
    if (!held(peak, c.peakStrain)) return fail("claims", "the strain peak does not hold its own");
    const hists = [1, -1].map((sg) => { const h = cells.map((x) => fibre(x, sg, par)); return [...h, ...h.slice().reverse()]; });
    mat = materialOwn(f.material, f.factors, f.life, sE, mul(sE, peak), hists);
  }
  // clearance
  let clear: Row;
  if (fd) {
    const L = f.strip.L, ang = (a: number, b: number) => sinIv(div(mul(PI, [a, b]), pt(L)));
    const xs = Math.min(Math.max(L / 2, s.x0), s.x1), box = ang(s.x0, s.x1), nearS = ang(xs, xs), halfT = mul(pt(0.5), f.strip.t);
    const rest = add(mul(mul(par.r, fd), nearS), halfT);
    let reach: Iv = [-Infinity, -Infinity];
    if (certified) {
      const up = pr.up as W[], A: Iv = up.length ? up[up.length - 1]!.X : ck!, lam = o.foldLam!, xf: Iv = [A[0], o.wall![0]];
      const E0 = sub(energyOwn(xf, par), mul(lam, xf))[1];
      const D = add(add(mul(pt(2), mul(par.H, lam)), sqr(lam)), mul(pt(2), pt(E0)))[1];
      const sd = sqrtIv(pt(D))[1], qlo = sub(add(par.H, lam), pt(sd))[0], qhi = add(add(par.H, lam), pt(sd))[1];
      let hi = -Infinity;
      for (const x of cellsOwn(qlo, qhi, REACH_CELLS)) {
        const s1 = Math.max(0, S(x, par)[0]), q = mul(pt(1 / 16), sqr(pt(s1)))[0];
        const B = sub(sub(add(pt(E0), mul(lam, x)), mul(pt(0.5), sqr(sub(x, par.H)))), pt(q))[1];
        if (B < 0) continue;
        hi = Math.max(hi, add(mul(x, box), pt(sqrtIv(mul(pt(TAIL_MODES), pt(B)))[1]))[1]);
      }
      reach = add(mul(par.r, pt(hi)), halfT);
    }
    if (!held(rest, c.clearance?.rest) || (certified && !held(reach, c.clearance?.reach))) return fail("claims", "the clearance bound does not hold its own");
    const gap: Iv = [s.z - reach[1], s.z - rest[0]];
    clear = { id: "clearance", status: s.z - rest[0] < s.clearance ? "short" : certified && s.z - reach[1] >= s.clearance ? "met" : "not_proven", value: gap, limit: s.clearance };
  } else clear = npr("clearance");
  const v = mat[0]!;
  const gate = (r: Row): Row => (!graded || v.status === "met" || r.status === "not_proven" ? r : { ...r, status: "not_proven" });
  const rows = [gate(stab), gate(fires), gate(energy), ...mat, gate(clear)];
  const e = rowsMatch(c.rows, rows);
  return e ? fail("rows", e) : { ok: true, kind: "mousetrap", status: o.status, rows: statusMap(rows) };
}

// ---------------------------------------------------------------- entry
export function checkSnapWitness(input: unknown): SnapCheck {
  const w = input as W;
  if (!w || typeof w !== "object" || w.schema !== "mutiny.snap/1") return fail("schema", "not a mutiny.snap/1 witness");
  const d = sealOk(w);
  if (d) return fail("digest", d);
  try {
    if (w.kind === "buckling") return checkBuckling(w);
    if (w.kind === "snap") return checkSnap(w);
    if (w.kind === "constant-force") return checkConstantForce(w);
    if (w.kind === "mousetrap") return checkMousetrap(w);
  } catch (e) {
    return fail("problem", `malformed witness: ${(e as Error).message}`);
  }
  return fail("schema", `unknown kind ${String(w.kind)}`);
}
