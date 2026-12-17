// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for round 20's soft elastic answers: the vane paddle (paddle.ts, `mutiny.paddle/1`), the spider
 * coupling on declared data (spider.ts, `mutiny.spider/1`) and the flexspline's first-order free shape
 * (flexspline-free.ts, `mutiny.flexspline-free/1`).
 *
 * ZERO IMPORTS. Its own canonical JSON and SHA-256, its own interval arithmetic (each result rounded to nearest, then
 * stepped one float outward through a BigUint64Array view), its own π enclosure and its own sin/cos series with their
 * remainders. It never searches: the only hints it reads are the ones a witness stores (the flexspline's root
 * bracket and its edge-zone width), and every decision is made in its own arithmetic. A stored number must agree with
 * this file's own to 2^-30 relative; a status must be this file's own, except that a witness's not_proven is accepted
 * where this file's own grade flips within that same hair (the two sides round differently).
 *
 * The material rows (validity, margin, Langer, Goodman on the derated endurance; a finite record refuses infinite
 * life and counts units × cycles against its N) are restated here for single rise-and-fall histories, which is all
 * these three answers make; a history with more proven turns is refused ("material").
 */
type Iv = readonly [number, number];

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
/** "sha256:" + hex of the canonical JSON (keys sorted, as bim-kernel's canonicalJson). */
export const softSha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;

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
const P = (x: number): Iv => [x, x];
const Z: Iv = [0, 0], ONE: Iv = [1, 1];
const add = (a: Iv, b: Iv): Iv => iv(a[0] + b[0], a[1] + b[1]);
const sub = (a: Iv, b: Iv): Iv => iv(a[0] - b[1], a[1] - b[0]);
const neg = (a: Iv): Iv => [-a[1], -a[0]];
function mul(a: Iv, b: Iv): Iv {
  if ((a[0] === 0 && a[1] === 0) || (b[0] === 0 && b[1] === 0)) return Z;
  const p0 = a[0] * b[0], p1 = a[0] * b[1], p2 = a[1] * b[0], p3 = a[1] * b[1];
  return iv(Math.min(p0, p1, p2, p3), Math.max(p0, p1, p2, p3));
}
function div(a: Iv, b: Iv): Iv {
  if (!(b[0] > 0 || b[1] < 0)) return [-Infinity, Infinity];
  const p = [a[0] / b[0], a[0] / b[1], a[1] / b[0], a[1] / b[1]];
  return iv(Math.min(...p), Math.max(...p));
}
const sq = (a: Iv): Iv => (a[0] >= 0 ? iv(a[0] * a[0], a[1] * a[1]) : a[1] <= 0 ? iv(a[1] * a[1], a[0] * a[0]) : [0, nextUp(Math.max(a[0] * a[0], a[1] * a[1]))]);
const imax = (a: Iv, b: Iv): Iv => [Math.max(a[0], b[0]), Math.max(a[1], b[1])];
const imin = (a: Iv, b: Iv): Iv => [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
const iabs = (a: Iv): Iv => (a[0] >= 0 ? a : a[1] <= 0 ? neg(a) : [0, Math.max(-a[0], a[1])]);
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isIv = (x: unknown): x is Iv => Array.isArray(x) && x.length === 2 && fin(x[0]) && fin(x[1]) && (x[0] as number) <= (x[1] as number);
const cited = (c: any, pos = true): boolean => !!c && typeof c === "object" && isIv(c.band) && typeof c.source === "string" && c.source.length > 0 && (!pos || c.band[0] > 0);

// ---------------------------------------------------------------- own π and trig (series with remainders)
const PI: Iv = [3.141592653589793, 3.1415926535897936];
const HALF_PI: Iv = [PI[0] / 2, PI[1] / 2];
/** [sin r, cos r] for |r| ≤ 1, by 14 terms each and the Lagrange remainder |r|^n/n!. */
function sinCosSmall(r: Iv): [Iv, Iv] {
  const r2 = sq(r);
  let s: Iv = ONE, c: Iv = ONE;
  for (let j = 14; j >= 1; j--) {
    s = sub(ONE, div(mul(r2, s), P((2 * j) * (2 * j + 1))));
    c = sub(ONE, div(mul(r2, c), P((2 * j - 1) * (2 * j))));
  }
  s = mul(r, s);
  const m = Math.max(Math.abs(r[0]), Math.abs(r[1]));
  let p: Iv = ONE;
  for (let k = 1; k <= 30; k++) p = div(mul(p, P(m)), P(k));
  const e = p[1];
  return [[s[0] - e, s[1] + e], [c[0] - e, c[1] + e]];
}
const clamp1 = (x: Iv): Iv => [Math.max(-1, x[0]), Math.min(1, x[1])];
function sinCosPt(x: number): [Iv, Iv] {
  if (!(Math.abs(x) <= 64)) return [[-1, 1], [-1, 1]];
  const k = Math.round(x / HALF_PI[0]);
  const r = sub(P(x), mul(P(k), HALF_PI));
  const [s, c] = sinCosSmall(r);
  const q = (((k % 4) + 4) % 4) | 0;
  const pr: [Iv, Iv] = q === 0 ? [s, c] : q === 1 ? [c, neg(s)] : q === 2 ? [neg(s), neg(c)] : [neg(c), s];
  return [clamp1(pr[0]), clamp1(pr[1])];
}
/** Whether at + 2kπ may lie in t. */
function mayHit(t: Iv, at: Iv): boolean {
  const k0 = Math.floor((t[0] - at[1]) / (2 * PI[0])) - 1, k1 = Math.ceil((t[1] - at[0]) / (2 * PI[0])) + 1;
  if (!(k1 - k0 < 40)) return true;
  for (let k = k0; k <= k1; k++) { const p = add(at, mul(P(2 * k), PI)); if (p[1] >= t[0] && p[0] <= t[1]) return true; }
  return false;
}
/** [sin, cos] over an interval: the ends (monotone between extrema) plus ±1 where an extremum may fall inside. */
function sinCosI(t: Iv): [Iv, Iv] {
  if (!(t[1] - t[0] < 6) || !(Math.abs(t[0]) <= 64 && Math.abs(t[1]) <= 64)) return [[-1, 1], [-1, 1]];
  const [sa, ca] = sinCosPt(t[0]);
  if (t[0] === t[1]) return [sa, ca];
  const [sb, cb] = sinCosPt(t[1]);
  const s: Iv = [mayHit(t, neg(HALF_PI)) ? -1 : Math.min(sa[0], sb[0]), mayHit(t, HALF_PI) ? 1 : Math.max(sa[1], sb[1])];
  const c: Iv = [mayHit(t, PI) ? -1 : Math.min(ca[0], cb[0]), mayHit(t, Z) ? 1 : Math.max(ca[1], cb[1])];
  return [clamp1(s), clamp1(c)];
}
const cosI = (t: Iv) => sinCosI(t)[1];

// ---------------------------------------------------------------- agreement and grading
const REL = 2 ** -30;
const near = (a: unknown, b: number) => fin(a) && Math.abs(a - b) <= REL * Math.max(1, Math.abs(a), Math.abs(b));
const nearIv = (a: unknown, b: Iv) => isIv(a) && near(a[0], b[0]) && near(a[1], b[1]);
const hair = (y: Iv): Iv => [y[0] - REL * Math.max(1, Math.abs(y[0])), y[1] + REL * Math.max(1, Math.abs(y[1]))];
const gradeOwn = (v: Iv, a: Iv) => (v[1] <= a[0] ? "met" : v[0] > a[1] ? "short" : "not_proven");
/** A witness's status against this file's own: equal, or a witness not_proven where the own grade flips in the hair. */
const statusOk = (w: unknown, own: string, hairOwn: string) => w === own || (w === "not_proven" && hairOwn === "not_proven");

// ---------------------------------------------------------------- the material rows, restated (single rise and fall)
type MRow = { id: string; status: string; value: Iv; hairStatus: string };
function turns(samples: readonly Iv[]): number {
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
function materialBad(m: any): boolean {
  if (!m || !(["E", "Sy", "Sut", "density"] as const).every((k) => cited(m[k]))) return true;
  if (!cited(m.nu, false) || !(m.nu.band[0] >= 0 && m.nu.band[1] < 0.5) || !(m.Sut.band[1] >= m.Sy.band[0])) return true;
  const e = m.endurance;
  if (!e || (e.kind === "knee" ? !cited(e.Se) : e.kind === "finite" ? !(cited(e.Sf) && fin(e.cycles) && e.cycles >= 1) : true)) return true;
  const d = m.derating;
  if (!d) return true;
  if (d.kind === "marin") return !(["ka", "kb", "kc", "kd", "ke", "Kf"] as const).every((k) => cited(d[k])) || !(d.Kf.band[0] >= 1);
  return d.kind !== "component" || !(typeof d.source === "string" && d.source.length > 0);
}
const factorOk = (x: unknown) => fin(x) && x >= 1;
/** The four rows on a peak and one history (samples, cycles per unit), restated from elastic-rows.ts. */
function materialOwn(m: any, fac: any, life: any, peak: Iv, samples: readonly Iv[], perUnit: number): MRow[] | string {
  const row = (id: string, v: Iv, a: Iv): MRow => ({ id, status: gradeOwn(v, a), value: v, hairStatus: gradeOwn(hair(v), hair(a)) });
  const np = (id: string, v: Iv = Z): MRow => ({ id, status: "not_proven", value: v, hairStatus: "not_proven" });
  const rl = m?.reversibleLimit;
  const validity = cited(rl) ? row("model-validity", peak, rl.band) : np("model-validity", peak);
  if (materialBad(m)) return [validity, np("design-margin-yield"), np("first-cycle-yield"), np("fatigue")];
  if (validity.status !== "met") return [validity, np("design-margin-yield", peak), np("first-cycle-yield"), np("fatigue")];
  const out: MRow[] = [validity];
  const ny = fac?.ny, nf = fac?.nf;
  out.push(factorOk(ny) ? row("design-margin-yield", peak, div(m.Sy.band, P(ny))) : np("design-margin-yield", peak));
  if (turns(samples) > 2) return "a history with more than one rise and fall (rainflow) is not restated here";
  let mx = samples[0]!, mn = samples[0]!;
  for (const x of samples) { mx = imax(mx, x); mn = imin(mn, x); }
  const a0 = mul(P(0.5), sub(mx, mn)), amp: Iv = [Math.max(0, a0[0]), Math.max(0, a0[1])], mean = mul(P(0.5), add(mx, mn));
  out.push(factorOk(ny) ? row("first-cycle-yield", imax(iabs(mx), iabs(mn)), div(m.Sy.band, P(ny))) : np("first-cycle-yield"));
  const lifeOk = life && (life.kind === "infinite" || (life.kind === "units" && fin(life.units) && life.units > 0));
  if (!factorOk(nf) || !lifeOk) { out.push(np("fatigue")); return out; }
  const e = m.endurance, d = m.derating;
  let Se: Iv = e.kind === "knee" ? e.Se.band : e.Sf.band;
  if (d.kind === "marin") { for (const k of [d.ka, d.kb, d.kc, d.kd, d.ke]) Se = mul(Se, k.band); Se = div(Se, d.Kf.band); }
  if (e.kind === "finite" && (life.kind === "infinite" || life.units * perUnit > e.cycles)) { out.push(np("fatigue")); return out; }
  const pos = (x: Iv): Iv => [Math.max(0, x[0]), Math.max(0, x[1])];
  const goodman = mul(P(nf), add(div(amp, Se), div(pos(mean), m.Sut.band)));
  const env = mul(P(nf), div(pos(mx), m.Sut.band));
  out.push(row("fatigue", imax(goodman, env), ONE));
  return out;
}
/** Compare a stored material-row list with this file's own. */
function materialMatch(stored: unknown, own: MRow[] | string): string | null {
  if (typeof own === "string") return own;
  if (!Array.isArray(stored) || stored.length !== own.length) return "material rows: wrong count";
  for (let i = 0; i < own.length; i++) {
    const s = stored[i] as any, o = own[i]!;
    if (s?.id !== o.id) return `material row ${i}: id ${s?.id} where ${o.id}`;
    if (!statusOk(s.status, o.status, o.hairStatus)) return `material row ${o.id}: ${s.status} where this reader finds ${o.status}`;
    if (o.status !== "not_proven" && !nearIv(s.value, o.value)) return `material row ${o.id}: value differs`;
  }
  return null;
}

// ================================================================ the paddle (M235)
export type SoftFault = "schema" | "digest" | "fixture" | "assumes" | "stop" | "bounds" | "rows" | "material" | "record" | "root" | "complementarity" | "stress";
export type SoftCheck =
  | { readonly ok: true; readonly kind: "paddle" | "spider" | "flexspline-free"; readonly stop: string; readonly status: Readonly<Record<string, string>> }
  | { readonly ok: false; readonly fault: SoftFault; readonly detail: string };
const bad = (fault: SoftFault, detail: string): SoftCheck => ({ ok: false, fault, detail });
const PADDLE_ASSUME_IDS = ["quasi-static-no-flutter", "paddle-follower-bracket", "paddle-drag-law", "paddle-euler-bernoulli", "paddle-stem"];

function paddleProblemOwn(f: any): boolean {
  if (!f || typeof f.id !== "string") return true;
  if (!f.pipe || !isIv(f.pipe.D) || !(f.pipe.D[0] > 0)) return true;
  if (!f.fluid || !cited(f.fluid.rho)) return true;
  const v = f.vane;
  if (!v || !fin(v.L) || !fin(v.s0) || !(v.L > 0) || !(v.s0 >= 0 && v.s0 < v.L) || !isIv(v.b) || !isIv(v.t) || !(v.b[0] > 0) || !(v.t[0] > 0)) return true;
  if (!f.drag || !cited(f.drag.CN) || !cited(f.drag.maxIncidenceDeg) || !(f.drag.maxIncidenceDeg.band[1] < 90)) return true;
  const s = f.stem;
  if (!s || !cited(s.k) || !cited(s.preload, false) || !cited(s.friction, false) || !(s.preload.band[0] >= 0) || !(s.friction.band[0] >= 0)) return true;
  if (!fin(s.tripDeg) || !fin(s.stopDeg) || !(s.tripDeg > 0 && s.tripDeg < s.stopDeg && s.stopDeg < 90)) return true;
  const q = f.flows;
  if (!q || ![q.quiet, q.alarm, q.max].every((x: unknown) => fin(x) && x >= 0) || !(q.quiet < q.alarm)) return true;
  if (!f.material || !cited(f.material.E) || !cited(f.material.reversibleLimit)) return true;
  return !f.rules || !(fin(f.rules.slender) && f.rules.slender > 0);
}
const degOwn = (x: number): Iv => div(mul(P(x), PI), P(180));
interface AtOwn { qHi: number; MHi: number; bendHi: number; stemHi: number; theta: number; incidence: string; qLo: number | null; MLo: number | null; stemLo: number | null; stress: Iv }
function paddleAtOwn(f: any, Q: number): AtOwn {
  const { L, s0 } = f.vane, b: Iv = f.vane.b, t: Iv = f.vane.t, D: Iv = f.pipe.D;
  const A = mul(P(0.25), mul(PI, sq(D)));
  const v = div(div(mul(P(Q), P(1e6)), P(60)), A);
  const pd = mul(P(0.5), mul(f.fluid.rho.band, sq(v)));
  const CN: Iv = f.drag.CN.band;
  const lever = mul(P(0.5), sub(sq(P(L)), sq(P(s0))));
  const bendInt = add(div(mul(sq(P(L - s0)), P(L - s0)), P(6)), mul(P(0.5), mul(P(s0), mul(P(L), P(L - s0)))));
  const qHi = mul(mul(pd, CN), b)[1];
  const MHi = mul(P(qHi), lever)[1];
  const EIlo = div(mul(mul(P(f.material.E.band[0]), P(b[0])), mul(sq(P(t[0])), P(t[0]))), P(12))[0];
  const bendHi = div(mul(P(qHi), bendInt), P(EIlo))[1];
  const k: Iv = f.stem.k.band, Mp: Iv = f.stem.preload.band, Mf: Iv = f.stem.friction.band, stop = degOwn(f.stem.stopDeg);
  const stemHi = Math.min(stop[1], Math.max(0, div(add(sub(P(MHi), P(Mp[0])), P(Mf[1])), P(k[0]))[1]));
  const theta = add(P(stemHi), P(bendHi))[1];
  const sHi = div(mul(P(6), P(MHi)), mul(P(b[0]), sq(P(t[0]))))[1];
  const maxInc = degOwn(f.drag.maxIncidenceDeg.band[0])[0];
  const incidence = !(sHi <= f.material.reversibleLimit.band[0]) ? "past-reversible" : !(theta <= maxInc) ? "out-of-data" : "in";
  if (incidence !== "in") return { qHi, MHi, bendHi, stemHi, theta, incidence, qLo: null, MLo: null, stemLo: null, stress: [0, sHi] };
  const cT = cosI(P(theta))[0], cB = cosI(P(bendHi))[0];
  const qLo = Math.max(0, mul(mul(mul(pd, CN), b), sq(P(cT)))[0]);
  const MLo = Math.max(0, mul(mul(P(qLo), lever), P(cB))[0]);
  const stemLo = Math.min(stop[0], Math.max(0, div(sub(sub(P(MLo), P(Mp[1])), P(Mf[1])), P(k[1]))[0]));
  const sLo = Math.max(0, div(mul(P(6), P(MLo)), mul(P(b[1]), sq(P(t[1]))))[0]);
  return { qHi, MHi, bendHi, stemHi, theta, incidence, qLo, MLo, stemLo, stress: [sLo, sHi] };
}
const nearOrNull = (a: unknown, b: number | null) => (b === null ? a === null : near(a, b));

/** Check a paddle witness (paddle.ts). */
export function checkPaddleWitness(input: unknown): SoftCheck {
  const w = input as any;
  if (!w || w.schema !== "mutiny.paddle/1") return bad("schema", "not a mutiny.paddle/1 witness");
  const { digest, ...body } = w;
  if (softSha(body) !== digest) return bad("digest", "the witness digest does not match its body");
  if (softSha(w.fixture) !== w.fixtureDigest) return bad("digest", "the fixture digest does not match the fixture");
  if (!Array.isArray(w.assumes) || PADDLE_ASSUME_IDS.some((id) => !w.assumes.some((a: any) => a?.id === id && typeof a.statement === "string" && a.statement.length > 0))) return bad("assumes", "an assumption the bracket rests on is missing");
  const f = w.fixture;
  const problem = paddleProblemOwn(f);
  const rowsNp = () => Array.isArray(w.rows) && w.rows.length === 2 && w.rows.every((r: any) => r?.status === "not_proven") && Array.isArray(w.material) && w.material.every((r: any) => r?.status === "not_proven");
  if (problem) return w.stop === "refused" && rowsNp() ? { ok: true, kind: "paddle", stop: "refused", status: {} } : bad("stop", "the fixture is malformed, so the answer must be a refusal with every row not proven");
  if (w.stop === "refused") return bad("stop", "a refusal of a well-formed fixture");
  if (!(f.vane.L / f.vane.t[1] >= f.rules.slender)) return w.stop === "model-out-of-range" && rowsNp() ? { ok: true, kind: "paddle", stop: "model-out-of-range", status: {} } : bad("stop", "L/t below the declared slenderness: the answer must stop model-out-of-range");
  if (w.stop !== "checked") return bad("stop", `stop ${w.stop} where the fixture is in range`);
  const own = { quiet: paddleAtOwn(f, f.flows.quiet), alarm: paddleAtOwn(f, f.flows.alarm), max: paddleAtOwn(f, f.flows.max) };
  for (const k of ["quiet", "alarm", "max"] as const) {
    const s = w.at?.[k], o = own[k];
    if (!s || s.Q !== f.flows[k]) return bad("bounds", `${k}: the flow is not the fixture's`);
    if (s.incidence !== o.incidence) return bad("bounds", `${k}: incidence ${s.incidence} where this reader finds ${o.incidence}`);
    for (const key of ["qHi", "MHi", "bendHi", "stemHi", "theta"] as const) if (!near(s[key], o[key])) return bad("bounds", `${k}.${key} differs from this reader's ${o[key]}`);
    for (const key of ["qLo", "MLo", "stemLo"] as const) if (!nearOrNull(s[key], o[key])) return bad("bounds", `${k}.${key} differs from this reader's ${o[key]}`);
    if (!nearIv(s.stress, o.stress)) return bad("bounds", `${k}: root stress differs`);
  }
  // The switch rows.
  const trip = degOwn(f.stem.tripDeg);
  const tripStatus = (lo: number | null, hi: number, h: number) => (lo !== null && lo - h >= trip[1] ? "met" : hi + h < trip[0] ? "short" : "not_proven");
  const quietStatus = (lo: number | null, hi: number, h: number) => (hi + h < trip[0] ? "met" : lo !== null && lo - h >= trip[1] ? "short" : "not_proven");
  const hr = (x: number) => REL * Math.max(1, Math.abs(x));
  const a = own.alarm, q = own.quiet;
  const tOwn = tripStatus(a.stemLo, a.stemHi, 0), tHair = tripStatus(a.stemLo, a.stemHi, hr(trip[1]));
  const qOwn = quietStatus(q.stemLo, q.stemHi, 0), qHair = quietStatus(q.stemLo, q.stemHi, hr(trip[1]));
  const rows = w.rows;
  if (!Array.isArray(rows) || rows.length !== 2 || rows[0]?.id !== "trips-at-alarm" || rows[1]?.id !== "quiet-below-no-alarm") return bad("rows", "the two switch rows, in order");
  if (rows[0].relation !== "≥" || rows[1].relation !== "<" || rows[0].limit !== f.stem.tripDeg || rows[1].limit !== f.stem.tripDeg) return bad("rows", "a switch row's relation or limit is not the declared trip angle");
  if (!statusOk(rows[0].status, tOwn, tHair)) return bad("rows", `trips-at-alarm ${rows[0].status} where this reader finds ${tOwn}`);
  if (!statusOk(rows[1].status, qOwn, qHair)) return bad("rows", `quiet-below-no-alarm ${rows[1].status} where this reader finds ${qOwn}`);
  // The material rows at the service maximum.
  const s = own.max.stress, samples: Iv[] = [Z, s, Z];
  const h = w.history;
  if (!h || h.cyclesPerUnit !== 1 || !Array.isArray(h.samples) || h.samples.length !== 3 || !nearIv(h.samples[1], s) || !nearIv(h.samples[0], Z) || !nearIv(h.samples[2], Z)) return bad("material", "the stress history is not 0 → σ(max flow) → 0, once per flow event");
  const mm = materialMatch(w.material, materialOwn(f.material, f.factors, f.life, s, samples, 1));
  if (mm) return bad("material", mm);
  const status: Record<string, string> = {};
  for (const r of [...rows, ...w.material]) status[r.id] = r.status;
  return { ok: true, kind: "paddle", stop: "checked", status };
}

// ================================================================ the spider coupling on declared data (M349)
const cvOk = (c: any) => !!c && typeof c.source === "string" && c.source.length > 0;
function spiderBad(r: any, u: any): boolean {
  if (!r || typeof r.id !== "string") return true;
  if (!cvOk(r.loadingDirection) || !(r.loadingDirection.value === "loading" || r.loadingDirection.value === "loading-and-unloading")) return true;
  if (!cvOk(r.history) || !r.history.value || !cvOk(r.dwell) || !(fin(r.dwell.value) && r.dwell.value >= 0)) return true;
  if (!cited(r.temperature, false) || !cvOk(r.fluids) || !Array.isArray(r.fluids.value)) return true;
  if (r.interpolation?.value !== "monotone-enclosure" || !cvOk(r.interpolation)) return true;
  if (!cited(r.domain, false) || r.domain.band[0] !== 0) return true;
  if (!Array.isArray(r.curves) || !r.curves.some((c: any) => c?.direction === "loading")) return true;
  for (const c of r.curves) {
    if (!c?.source || (c.direction !== "loading" && c.direction !== "unloading")) return true;
    if (c.direction === "unloading" && r.loadingDirection.value === "loading") return true;
    const p = c.points;
    if (!Array.isArray(p) || p.length < 2 || p[0]?.x !== 0) return true;
    for (let i = 0; i < p.length; i++) {
      if (!fin(p[i]?.x) || !isIv(p[i].y) || !(p[i].y[0] >= 0)) return true;
      if (i > 0 && !(p[i].x > p[i - 1].x && p[i].y[0] >= p[i - 1].y[0] && p[i].y[1] >= p[i - 1].y[1])) return true;
    }
    if (!(p[p.length - 1].x >= r.domain.band[1])) return true;
  }
  const m = r.misalignment;
  if (!m || !cited(m.angularDeg) || !cited(m.parallel) || !cited(m.axial) || !r.jaws || !cited(r.jaws.metalDeg)) return true;
  if (!u || !isIv(u.torque?.rated) || !isIv(u.torque?.max) || !(u.torque.rated[0] >= 0) || !(fin(u.windupAllowDeg) && u.windupAllowDeg > 0)) return true;
  if (!u.misalignment || ![u.misalignment.angularDeg, u.misalignment.parallel, u.misalignment.axial].every((x: unknown) => fin(x) && x >= 0)) return true;
  return !isIv(u.temperature) || typeof u.fluid !== "string";
}
/** Wind-up enclosure on the monotone bands (spider.ts's rule, restated): hull over every curve; hi null beyond. */
function windupOwn(r: any, T: Iv): [number, number | null] {
  let lo = Infinity, hi: number | null = -Infinity;
  for (const c of r.curves) {
    let a = 0, b: number | null = null;
    for (const p of c.points) { if (p.y[1] <= T[0]) a = Math.max(a, p.x); if (b === null && p.y[0] >= T[1]) b = p.x; }
    lo = Math.min(lo, a);
    hi = hi === null || b === null ? null : Math.max(hi, b);
  }
  return [lo, hi];
}
const SPIDER_IDS = ["declared-temperature", "declared-fluid", "misalignment", "windup-band", "jaws-clear"];
const DEFEATER_IDS = ["hysteresis-mullins", "creep-relaxation", "fluid-swell", "temperature", "age"];

/** Check a spider witness (spider.ts): the record's fields, the inversions and every row, on declared data. */
export function checkSpiderWitness(input: unknown): SoftCheck {
  const w = input as any;
  if (!w || w.schema !== "mutiny.spider/1") return bad("schema", "not a mutiny.spider/1 witness");
  const { digest, ...body } = w;
  if (softSha(body) !== digest) return bad("digest", "the witness digest does not match its body");
  if (!Array.isArray(w.defeaters) || DEFEATER_IDS.some((id) => !w.defeaters.some((d: any) => d?.id === id && typeof d.statement === "string" && d.statement.length > 0))) return bad("assumes", "a declared-data defeater is missing");
  const rows = w.rows;
  if (!Array.isArray(rows) || rows.length !== 5 || rows.some((r: any, i: number) => r?.id !== SPIDER_IDS[i] || r.label !== "covered on declared data")) return bad("rows", "the five rows, in order, each labelled covered on declared data");
  const r = w.record, u = w.use;
  if (spiderBad(r, u)) return w.problem && rows.every((x: any) => x.status === "not_proven") ? { ok: true, kind: "spider", stop: "refused", status: {} } : bad("record", "the record or use is malformed: the answer must refuse");
  if (w.problem !== null) return bad("record", "a refusal of a well-formed record");
  const rated = windupOwn(r, u.torque.rated), max = windupOwn(r, u.torque.max);
  const same = (a: any, b: [number, number | null]) => Array.isArray(a) && a[0] === b[0] && a[1] === b[1];
  if (!same(w.windup?.rated, rated) || !same(w.windup?.max, max)) return bad("bounds", `wind-up enclosures differ from this reader's rated ${JSON.stringify(rated)}, max ${JSON.stringify(max)}`);
  const t = u.temperature, rt = r.temperature.band, m = r.misalignment, um = u.misalignment;
  const A = u.windupAllowDeg, metal: Iv = r.jaws.metalDeg.band;
  const own = [
    t[0] >= rt[0] && t[1] <= rt[1] ? "met" : "not_proven",
    r.fluids.value.includes(u.fluid) ? "met" : "not_proven",
    um.angularDeg <= m.angularDeg.band[0] && um.parallel <= m.parallel.band[0] && um.axial <= m.axial.band[0] ? "met" : "not_proven",
    rated[1] !== null && rated[1] <= A ? "met" : rated[0] > A ? "short" : "not_proven",
    max[1] !== null && max[1] < metal[0] ? "met" : max[0] >= metal[1] ? "short" : "not_proven",
  ];
  for (let i = 0; i < 5; i++) if (rows[i].status !== own[i]) return bad("rows", `${SPIDER_IDS[i]} ${rows[i].status} where this reader finds ${own[i]}`);
  if (rows[3].relation !== "≤" || rows[3].limit !== A || rows[4].relation !== ">" || rows[4].limit !== 0) return bad("rows", "a row's relation or limit is not the declared one");
  const clear: Iv | null = max[1] === null ? null : [metal[0] - max[1], metal[1] - max[0]];
  if (clear === null ? rows[4].value !== null : !nearIv(rows[4].value, clear)) return bad("rows", "jaws-clear's clearance differs");
  if (rated[1] === null ? rows[3].value !== null : !(rows[3].value?.[0] === rated[0] && rows[3].value?.[1] === rated[1])) return bad("rows", "windup-band's enclosure differs");
  const status: Record<string, string> = {};
  for (const x of rows) status[x.id] = x.status;
  return { ok: true, kind: "spider", stop: "checked", status };
}

// ================================================================ the flexspline's first-order free shape (M356)
const sc = (s: number, a: Iv): Iv => mul(P(s), a);
const sqrtC = (a: Iv): Iv => iv(Math.sqrt(Math.max(0, a[0])), Math.sqrt(Math.max(0, a[1])));
const hullI = (a: Iv, b: Iv): Iv => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
const FREE_ASSUME_IDS = ["flex-first-order-free", "flex-cam-first-order", "flex-unilateral", "flex-2d-ring", "flex-linear-elastic", "flex-tooth-root"];
const pow2 = (n: unknown) => Number.isInteger(n) && (n as number) >= 8 && (n as number) <= 4096 && (((n as number) & ((n as number) - 1)) === 0);
function freeBad(f: any): boolean {
  const r = f?.ring, z = f?.teeth, m = f?.material;
  if (!r || ![r.R0, r.t, r.tr, r.b].every((x: unknown) => fin(x) && x > 0)) return true;
  if (!z || !Number.isInteger(z.zf) || !Number.isInteger(z.zc) || z.zf < 4 || z.zc - z.zf !== 2 || (z.fixed !== "circular-spline" && z.fixed !== "flexspline")) return true;
  if (!isIv(z.flexTipRadius) || !isIv(z.circularTipRadius) || !(fin(z.clearance) && z.clearance >= 0)) return true;
  if (!f.waveGenerator || !(fin(f.waveGenerator.w0) && f.waveGenerator.w0 > 0 && f.waveGenerator.w0 < r.R0)) return true;
  if (!m || !cited(m.E) || !cited(m.nu, false) || !cited(m.reversibleLimit) || !(m.nu.band[0] >= 0 && m.nu.band[1] < 0.5)) return true;
  if (!cited(f.Kf) || !(f.Kf.band[0] >= 1) || !isIv(f.torque) || !f.point || typeof f.point.id !== "string" || !fin(f.point.angleDeg)) return true;
  const u = f.rules;
  if (!u || ![u.wideRim, u.thinRing, u.smallW0].every((x: unknown) => fin(x) && x > 0)) return true;
  if (!f.resolution || !pow2(f.resolution.contactCells) || !pow2(f.resolution.samples)) return true;
  return !f.fit || !fin(f.fit.delta) || typeof f.fit.source !== "string" || !f.fit.source || m.derating?.kind !== "component";
}
function freeArcOwn(Phi: Iv, D: Iv, k: Iv) {
  const psi = sub(Phi, HALF_PI), [s, c] = sinCosI(psi), [s2, c2] = sinCosI(sc(2, Phi));
  const a11 = neg(s), a12 = add(s, mul(psi, c)), a21 = neg(c), a22 = sub(sc(2, c), mul(psi, s)), b1 = sc(-2, s2), b2 = sc(-4, c2);
  const det = sub(psi, mul(s, c));
  const C1 = div(sub(mul(b1, a22), mul(a12, b2)), det), C2 = div(sub(mul(a11, b2), mul(a21, b1)), det);
  const C0 = sub(sub(add(D, c2), mul(C1, c)), mul(C2, mul(psi, s)));
  const integ = add(add(add(add(mul(D, Phi), mul(P(0.5), s2)), mul(C0, neg(psi))), mul(C1, neg(s))), mul(C2, neg(sub(s, mul(psi, c)))));
  const Wbar = div(integ, HALF_PI);
  return { psi, s, c, s2, c2, C0, C1, C2, Wbar, f: add(C0, mul(sub(k, ONE), Wbar)) };
}
function gapOwn(th: Iv, D: Iv, C0: Iv, C1: Iv, C2: Iv) {
  const psi = sub(th, HALF_PI), [s, c] = sinCosI(psi), [s2, c2] = sinCosI(sc(2, th));
  return {
    gap: sub(sub(add(add(C0, mul(C1, c)), mul(C2, mul(psi, s))), D), c2),
    d1: add(add(mul(neg(C1), s), mul(C2, add(s, mul(psi, c)))), sc(2, s2)),
    d4: sub(add(mul(C1, c), mul(C2, add(sc(-4, c), mul(psi, s)))), sc(16, c2)),
  };
}
const nearAll = (a: unknown, b: readonly Iv[]) => Array.isArray(a) && a.length === b.length && b.every((x, i) => nearIv(a[i], x));

/** Check a free-shape witness (flexspline-free.ts): the root, complementarity, the stresses and every row. */
export function checkFlexsplineFreeWitness(input: unknown): SoftCheck {
  const w = input as any;
  if (!w || w.schema !== "mutiny.flexspline-free/1" || w.label !== "first-order free shape") return bad("schema", "not a mutiny.flexspline-free/1 witness labelled first-order free shape");
  const { digest, ...body } = w;
  if (softSha(body) !== digest) return bad("digest", "the witness digest does not match its body");
  if (!Array.isArray(w.assumes) || FREE_ASSUME_IDS.some((id) => !w.assumes.some((a: any) => a?.id === id && typeof a.statement === "string" && a.statement.length > 0))) return bad("assumes", "an assumption of the first-order model is missing");
  const f = w.fixture;
  const allNp = () => Array.isArray(w.rows) && w.rows.length === 2 && w.rows.every((r: any) => r?.status === "not_proven") && Array.isArray(w.material) && w.material.every((r: any) => r?.status === "not_proven");
  if (freeBad(f)) return w.stop === "refused" && allNp() ? { ok: true, kind: "flexspline-free", stop: "refused", status: {} } : bad("stop", "a malformed fixture must be refused");
  if (w.stop === "refused") return bad("stop", "a refusal of a well-formed fixture");
  const { R0, t, tr, b } = f.ring, w0 = f.waveGenerator.w0, z = f.teeth, m = f.material;
  const E: Iv = m.E.band, Es = div(E, sub(ONE, sq(m.nu.band)));
  const Ep: Iv = div(P(b), P(t))[0] >= f.rules.wideRim ? Es : hullI(E, Es);
  const k = div(mul(P(12), sq(P(R0))), sq(P(t))), D = div(P(f.fit.delta), P(w0));
  const gIn = (v: Iv, l: number) => v[1] <= l;
  if (!gIn(div(P(Math.max(t, tr)), P(R0)), f.rules.thinRing) || !gIn(div(P(w0), P(R0)), f.rules.smallW0)) return w.stop === "model-out-of-range" && allNp() ? { ok: true, kind: "flexspline-free", stop: "model-out-of-range", status: {} } : bad("stop", "a gate is out: the answer must stop model-out-of-range");
  const kD = mul(k, D);
  const c = w.claims;
  let C0: Iv, C1: Iv, C2: Iv, Wbar: Iv, Wminor: Iv, Phi: Iv;
  if (kD[0] >= 9) {
    if (w.stop !== "solved" || w.regime !== "full-contact") return bad("stop", "kΔ ≥ 9: the answer is full contact");
    Phi = HALF_PI; C0 = mul(neg(sub(k, ONE)), D); C1 = Z; C2 = Z; Wbar = D; Wminor = sub(D, ONE);
    if (!nearIv(c?.pEdge, sub(kD, P(9))) || !(c.pEdge[0] >= 0)) return bad("complementarity", "the full-contact pressure kΔ − 9 differs or is not ≥ 0");
  } else if (kD[1] < 9) {
    if (w.stop !== "solved") return allNp() && (w.stop === "not-proven") ? { ok: true, kind: "flexspline-free", stop: "not-proven", status: {} } : bad("stop", "an unproven answer must leave every row not proven");
    if (w.regime !== "lift-off") return bad("stop", "kΔ < 9: the answer is lift-off");
    const ph = c?.phi;
    if (!isIv(ph) || !(ph[0] > 0 && ph[1] < HALF_PI[0])) return bad("root", "no contact-edge bracket inside (0, π/2)");
    const fa = freeArcOwn(P(ph[0]), D, k).f, fb = freeArcOwn(P(ph[1]), D, k).f;
    if (!((fa[1] < 0 && fb[0] > 0) || (fa[0] > 0 && fb[1] < 0))) return bad("root", "f does not change sign strictly across the stored bracket");
    Phi = ph;
    const A = freeArcOwn(Phi, D, k);
    C0 = A.C0; C1 = A.C1; C2 = A.C2; Wbar = A.Wbar; Wminor = add(A.C0, A.C1);
    const pEdge = sub(add(D, sc(9, A.c2)), A.C0);
    const F = sub(add(mul(A.C1, A.s), mul(A.C2, sub(sc(-3, A.s), mul(A.psi, A.c)))), sc(8, A.s2));
    if (!(pEdge[0] > 0)) return bad("complementarity", "the contact pressure at the arc's edge is not proven > 0");
    if (!(F[0] > 0)) return bad("complementarity", "the edge line force is not proven > 0");
    const h1 = c.h1;
    if (!(fin(h1) && h1 > ph[1] - ph[0] && h1 < 1)) return bad("complementarity", "the edge zone must be wider than the bracket");
    const d4 = gapOwn([ph[0], ph[1] + h1], D, A.C0, A.C1, A.C2).d4, G4: Iv = [0, Math.max(Math.abs(d4[0]), Math.abs(d4[1]))];
    if (!(sub(div(F, P(6)), div(mul(G4, P(h1)), P(24)))[0] > 0)) return bad("complementarity", "the edge zone's Taylor bound does not keep the gap > 0");
    const cells: number[] = c.cells;
    if (!Array.isArray(cells) || cells.length < 2 || !cells.every(fin) || !(sub(P(cells[0]!), P(h1))[1] <= ph[0]) || !(cells[cells.length - 1]! >= HALF_PI[1])) return bad("complementarity", "the far cells must run from φa + h1 to π/2");
    for (let i = 0; i + 1 < cells.length; i++) {
      const u = cells[i]!, v = cells[i + 1]!;
      if (!(v > u)) return bad("complementarity", "the far cells must increase");
      const mm = (u + v) / 2, g = gapOwn(P(mm), D, A.C0, A.C1, A.C2).gap, d1 = gapOwn([u, v], D, A.C0, A.C1, A.C2).d1;
      if (!(add(g, mul(d1, sub([u, v], P(mm))))[0] > 0)) return bad("complementarity", `the gap is not proven > 0 on [${u}, ${v}]`);
    }
    if (!nearIv(c.pEdge, pEdge) || !nearIv(c.edgeForce, F)) return bad("complementarity", "stored edge pressure or force differs");
  } else return w.stop === "not-proven" && allNp() ? { ok: true, kind: "flexspline-free", stop: "not-proven", status: {} } : bad("stop", "on the threshold: not proven");
  if (!nearAll(c.C, [C0, C1, C2]) || !nearIv(c.Wbar, Wbar) || !nearIv(c.k, k) || !nearIv(c.Delta, D)) return bad("root", "stored C0, C1, C2, W̄, k or Δ differ from this reader's");
  if (!nearIv(c.liftoff, kD[0] >= 9 ? Z : mul(P(w0), sub(Wminor, sub(D, ONE))))) return bad("root", "the stored lift-off differs");
  // Stresses.
  const N = f.resolution.samples, Kf: Iv = f.Kf.band, R0i = P(R0);
  const fib = add(P(tr / 2), div(P(t * t), P(12 * R0)));
  const hoop = add(div(mul(P(t * t / (12 * R0)), mul(P(w0), Wbar)), sq(R0i)), div(mul(P(w0), Wbar), R0i));
  const sig = (WW: Iv): Iv => mul(mul(Kf, Ep), add(mul(fib, div(mul(P(-w0), WW), sq(R0i))), hoop));
  const cWW = (th: Iv) => sub(D, sc(3, cosI(sc(2, th))));
  const fWW = (th: Iv) => add(C0, sc(2, mul(C2, cosI(sub(th, HALF_PI)))));
  const quarter: Iv[] = [];
  for (let j = 0; j < N; j++) {
    const u = (HALF_PI[0] * j) / N, v = j + 1 === N ? HALF_PI[1] : (HALF_PI[1] * (j + 1)) / N;
    quarter.push(kD[0] >= 9 || v <= Phi[0] ? sig(cWW([u, v])) : u >= Phi[1] ? sig(fWW([u, v])) : hullI(sig(cWW([u, Math.min(v, Phi[1])])), sig(fWW([Math.max(u, Phi[0]), v]))));
  }
  const samples = [...quarter, ...[...quarter].reverse()];
  const h = w.history, perUnit = z.fixed === "circular-spline" ? (2 * z.zc) / z.zf : 2;
  if (!h || h.cyclesPerUnit !== perUnit || !nearAll(h.samples, samples)) return bad("stress", "the stress history differs from this reader's (or its cycles per input turn)");
  const tau = mul(Kf, div(f.torque, mul(mul(P(2), PI), mul(sq(R0i), P(tr)))));
  let smax = samples[0]!, smin = samples[0]!;
  for (const x of samples) { smax = imax(smax, x); smin = imin(smin, x); }
  const absMax: Iv = [Math.max(0, smax[0], -smin[1]), Math.max(Math.abs(smax[1]), Math.abs(smin[0]))];
  const peak = sqrtC(add(sq(absMax), mul(P(3), sq(tau))));
  if (!nearIv(w.peak, peak) || !nearIv(w.shear, tau)) return bad("stress", "the peak von Mises or the torque shear differs");
  const mm = materialMatch(w.material, materialOwn(m, f.factors, f.life, peak, samples, perUnit));
  if (mm) return bad("material", mm);
  // Rows.
  const rows = w.rows;
  if (!Array.isArray(rows) || rows.length !== 2 || rows[0]?.id !== "contact-set" || rows[1]?.id !== "minor-axis-clearance" || rows.some((r: any) => r.basis !== "first-order free shape")) return bad("rows", "the two rows, in order, on the first-order free shape");
  if (rows[0].status !== "met") return bad("rows", "contact-set is proven here: met");
  const gapMinor = sub(sub(z.circularTipRadius, R0i), add(sub(z.flexTipRadius, R0i), mul(P(w0), Wminor)));
  const cOwn = gapMinor[0] >= z.clearance ? "met" : gapMinor[1] < z.clearance ? "short" : "not_proven";
  const cHair = gapMinor[0] - REL * Math.max(1, Math.abs(gapMinor[0])) >= z.clearance ? "met" : gapMinor[1] + REL * Math.max(1, Math.abs(gapMinor[1])) < z.clearance ? "short" : "not_proven";
  if (!statusOk(rows[1].status, cOwn, cHair) || rows[1].limit !== z.clearance || rows[1].relation !== "≥") return bad("rows", `minor-axis-clearance ${rows[1].status} where this reader finds ${cOwn}`);
  if (!nearIv(rows[1].value, gapMinor)) return bad("rows", "the minor-axis gap differs");
  const status: Record<string, string> = {};
  for (const r of [...rows, ...w.material]) status[r.id] = r.status;
  return { ok: true, kind: "flexspline-free", stop: "solved", status };
}
