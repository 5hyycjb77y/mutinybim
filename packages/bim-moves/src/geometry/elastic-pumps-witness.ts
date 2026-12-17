// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for elastic pump answers (elastic-pumps.ts, witness `mutiny.elastic-pumps/1`): M218 peristaltic,
 * M219 AODD, M222 progressing cavity.
 *
 * ZERO IMPORTS. Its own canonical JSON and SHA-256, its own interval arithmetic (each result rounded to nearest, then
 * stepped one float outward), its own π enclosure, its own monotone enclosure of a declared curve, its own turning-point
 * counts (proven, and the most any sequence inside the enclosures can have). From the declared fixture alone it
 * re-derives, and compares with the stored witness:
 *   1. the schema, both digests, the assumes a kind must carry, the defeaters and the label;
 *   2. the fixture's problem: a refusal must be one, and only one, and claims nothing;
 *   3. every row: its id and order, unit, relation and limit exactly; its status from this file's own enclosure;
 *      its value band (stored must hold this file's own within SLACK, and agree to AGREE at both ends) or null;
 *   4. the claims that carry the proof's shape: the witness specimens, the history counts, the cells, the prefixes;
 *   5. the requested range, the verified prefix (exactly), the verdict and the stop.
 * Prose (`why`, `scope`) is not read. Statuses are decided from this file's own enclosures and must match exactly.
 */
export type PumpFault = "schema" | "digest" | "assumes" | "label" | "problem" | "rows" | "claims" | "verified" | "verdict";
export type PumpCheck =
  | { readonly ok: true; readonly kind: string; readonly verdict: string; readonly stop: string; readonly verified: readonly [number, number] | null; readonly rows: readonly { readonly id: string; readonly status: string }[] }
  | { readonly ok: false; readonly fault: PumpFault; readonly detail: string };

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
export const pumpSha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;

// ---------------------------------------------------------------- own interval arithmetic
type V = readonly [number, number];
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const nextDown = (x: number) => -nextUp(-x);
const iv = (lo: number, hi: number): V => [nextDown(lo), nextUp(hi)];
const P = (x: number): V => [x, x];
const ONE: V = [1, 1];
const add = (x: V, y: V): V => iv(x[0] + y[0], x[1] + y[1]);
const sub = (x: V, y: V): V => iv(x[0] - y[1], x[1] - y[0]);
function mul(x: V, y: V): V {
  const p = [x[0] * y[0], x[0] * y[1], x[1] * y[0], x[1] * y[1]];
  return iv(Math.min(...p), Math.max(...p));
}
const sq = (x: V): V => (x[0] >= 0 ? iv(x[0] * x[0], x[1] * x[1]) : x[1] <= 0 ? iv(x[1] * x[1], x[0] * x[0]) : iv(0, Math.max(x[0] * x[0], x[1] * x[1])));
function inv(y: V): V {
  if (!(y[0] > 0 || y[1] < 0)) return [-Infinity, Infinity];
  return iv(1 / y[1], 1 / y[0]);
}
const div = (x: V, y: V): V => mul(x, inv(y));
const k = (c: number, x: V): V => mul(P(c), x);
const hull = (x: V, y: V): V => [Math.min(x[0], y[0]), Math.max(x[1], y[1])];
/** π lies in [3.141592653589793, 3.1415926535897936]. */
const PIV: V = [3.141592653589793, 3.1415926535897936];
/** 1 mL = 1000 mm³: 1e-3 is not a double, so a hair-wide band holds it. */
const MLV: V = [1e-3 * (1 - 2 ** -50), 1e-3 * (1 + 2 ** -50)];

const SLACK = 2 ** -40, AGREE = 2 ** -30;
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isBand = (x: unknown): x is V => Array.isArray(x) && x.length === 2 && fin(x[0]) && fin(x[1]) && x[0] <= x[1];
/** A stored band holds the own one (within SLACK) and agrees with it at both ends (to AGREE). */
function agrees(stored: unknown, own: V): boolean {
  if (!isBand(stored)) return false;
  const m = (x: number) => Math.max(1, Math.abs(x));
  const holds = stored[0] <= own[0] + SLACK * m(own[0]) && stored[1] >= own[1] - SLACK * m(own[1]);
  return holds && Math.abs(stored[0] - own[0]) <= AGREE * m(own[0]) && Math.abs(stored[1] - own[1]) <= AGREE * m(own[1]);
}
const same = (a: unknown, b: unknown) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
const cited = (c: any, positive = false) => !!c && isBand(c.band) && typeof c.source === "string" && c.source.length > 0 && (!positive || c.band[0] > 0);
const num = (d: any) => !!d && fin(d.value) && typeof d.source === "string" && d.source.length > 0;
const pos = (b: unknown) => isBand(b) && b[0] > 0;

// ---------------------------------------------------------------- own declared-curve reading
function curveOver(points: any, dir: string, x: V): V | null {
  if (!Array.isArray(points) || points.length < 2) return null;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!fin(p?.x) || !isBand(p.y)) return null;
    if (i > 0) {
      const q = points[i - 1];
      if (!(p.x > q.x)) return null;
      if (dir === "nondecreasing" ? !(p.y[0] >= q.y[0] && p.y[1] >= q.y[1]) : dir === "nonincreasing" ? !(p.y[0] <= q.y[0] && p.y[1] <= q.y[1]) : true) return null;
    }
  }
  if (!(dir === "nondecreasing" || dir === "nonincreasing")) return null;
  if (!(x[0] >= points[0].x && x[1] <= points[points.length - 1].x)) return null;
  let i0 = 0, i1 = points.length - 1;
  for (let i = 0; i < points.length; i++) if (points[i].x <= x[0]) i0 = i;
  for (let i = points.length - 1; i >= 0; i--) if (points[i].x >= x[1]) i1 = i;
  let y: V = points[i0].y;
  for (let i = i0; i <= i1; i++) y = hull(y, points[i].y);
  return y;
}
/** Hull of every curve of a quantity (both directions) over x; null outside the domain or any curve's points. */
function enclose(r: any, quantity: string, x: V): V | null {
  if (!(x[0] >= r.domain.band[0] && x[1] <= r.domain.band[1])) return null;
  let y: V | null = null;
  for (const c of r.curves) {
    if (c.quantity !== quantity) continue;
    const e = curveOver(c.points, c.monotone, x);
    if (!e) return null;
    y = y ? hull(y, e) : e;
  }
  return y;
}
/** declared-curve.ts's record rules, restated. */
function recordProblem(r: any): boolean {
  if (!r) return true;
  if (!r.loadingDirection?.source || !(r.loadingDirection.value === "loading" || r.loadingDirection.value === "loading-and-unloading")) return true;
  if (!r.history?.source || !r.history.value) return true;
  if (!r.dwell?.source || !(fin(r.dwell.value) && r.dwell.value >= 0)) return true;
  if (!r.temperature?.source || !isBand(r.temperature.band)) return true;
  if (!r.fluids?.source || !Array.isArray(r.fluids.value)) return true;
  if (r.interpolation?.value !== "monotone-enclosure" || !r.interpolation.source) return true;
  if (!r.domain?.source || !isBand(r.domain.band)) return true;
  if (!Array.isArray(r.curves) || r.curves.length === 0) return true;
  for (const c of r.curves) {
    if (!c.source) return true;
    if (c.direction === "unloading" && r.loadingDirection.value === "loading") return true;
    if (!Array.isArray(c.points) || !curveOver(c.points, c.monotone, [c.points[0]?.x ?? NaN, c.points[0]?.x ?? NaN])) return true;
    if (!(c.points[0].x <= r.domain.band[0] && c.points[c.points.length - 1].x >= r.domain.band[1])) return true;
  }
  return false;
}
/** elastic-rows.ts's material record rules, restated. */
function materialProblem(m: any): boolean {
  if (!m || typeof m !== "object") return true;
  for (const key of ["E", "Sy", "Sut", "density"]) if (!cited(m[key], true)) return true;
  if (!cited(m.nu) || !(m.nu.band[0] >= 0 && m.nu.band[1] < 0.5)) return true;
  if (!(m.Sut.band[1] >= m.Sy.band[0])) return true;
  const e = m.endurance;
  if (!e || (e.kind !== "knee" && e.kind !== "finite")) return true;
  if (e.kind === "knee" ? !cited(e.Se, true) : !(cited(e.Sf, true) && fin(e.cycles) && e.cycles >= 1)) return true;
  const d = m.derating;
  if (!d || (d.kind !== "marin" && d.kind !== "component")) return true;
  if (d.kind === "marin" && !["ka", "kb", "kc", "kd", "ke", "Kf"].every((x) => cited(d[x], true))) return true;
  if (d.kind === "marin" && !(d.Kf.band[0] >= 1)) return true;
  if (d.kind === "component" && !(typeof d.source === "string" && d.source.length > 0)) return true;
  return false;
}
function lifeProblem(l: any, measure: string): boolean {
  return !l || l.measure !== measure || !cited(l.range, true) || !(Number.isInteger(l.cycles) && l.cycles >= 1) || !(typeof l.basis === "string" && l.basis.length > 0) || !num(l.miner) || !(l.miner.value > 0 && l.miner.value <= 1);
}

// ---------------------------------------------------------------- own turning-point counts
function provenTurns(s0: readonly V[]): number {
  const s = [...s0, s0[0]!];
  let dir = 0, firstDir = 0, turns = 0, peakLo = s[0]![0], troughHi = s[0]![1];
  for (let i = 1; i < s.length; i++) {
    const lo = s[i]![0], hi = s[i]![1];
    if (dir === 0) {
      if (lo > troughHi) { dir = firstDir = 1; peakLo = lo; } else if (hi < peakLo) { dir = firstDir = -1; troughHi = hi; } else { peakLo = Math.max(peakLo, lo); troughHi = Math.min(troughHi, hi); }
    } else if (dir === 1) { if (hi < peakLo) { turns++; dir = -1; troughHi = hi; } else peakLo = Math.max(peakLo, lo); }
    else if (lo > troughHi) { turns++; dir = 1; peakLo = lo; } else troughHi = Math.min(troughHi, hi);
  }
  if (firstDir !== 0 && dir !== firstDir) turns++;
  return turns;
}
/** The most turning points any cyclic sequence x_i ∈ s_i can have: a DP over (end chosen, direction in). */
function mostTurns(s: readonly V[]): number {
  const n = s.length;
  if (n < 2) return 0;
  let best = 0;
  for (let e0 = 0; e0 < 2; e0++) for (const d0 of [0, 1]) {
    let f = [[-Infinity, -Infinity], [-Infinity, -Infinity]];
    f[e0]![d0] = 0;
    for (let i = 1; i <= n; i++) {
      const g = [[-Infinity, -Infinity], [-Infinity, -Infinity]];
      for (let a = 0; a < 2; a++) for (let di = 0; di < 2; di++) {
        const cur = f[a]![di]!;
        if (cur === -Infinity) continue;
        for (let b = 0; b < 2; b++) {
          if (i === n && b !== e0) continue;
          const x = s[(i - 1) % n]![a]!, y = s[i % n]![b]!, d = y > x ? 1 : y < x ? 0 : di;
          const t = cur + (d !== di ? 1 : 0);
          if (t > g[b]![d]!) g[b]![d] = t;
        }
      }
      f = g;
    }
    for (let di = 0; di < 2; di++) { const t = f[e0]![di]! + (di !== d0 ? 1 : 0); if (t > best) best = t; }
  }
  return best;
}
const pulses = (n: number, top: V): V[] => Array.from({ length: 2 * n }, (_, i) => (i % 2 ? top : [0, 0] as V));
function countOf(samples: V[]) {
  const p = provenTurns(samples), m = mostTurns(samples);
  return { samples, provenTurns: p, maxTurns: m, cycles: m / 2, provenCycles: Math.floor(p / 2) };
}
type Count = ReturnType<typeof countOf>;
function countMatches(stored: any, own: Count): boolean {
  if (!stored || stored.provenTurns !== own.provenTurns || stored.maxTurns !== own.maxTurns || stored.cycles !== own.cycles || stored.provenCycles !== own.provenCycles) return false;
  return Array.isArray(stored.samples) && stored.samples.length === own.samples.length && own.samples.every((s, i) => agrees(stored.samples[i], s));
}

// ---------------------------------------------------------------- rows
type Rel = "le" | "lt" | "ge" | "gt" | "within";
interface Row { id: string; status: string; value: V | null; lowerOnly?: true; limit: number | null; unit: string; relation: Rel }
function grade(v: V, a: V, rel: Rel): string {
  if (rel === "le") return v[1] <= a[0] ? "met" : v[0] > a[1] ? "short" : "not_proven";
  if (rel === "lt") return v[1] < a[0] ? "met" : v[0] >= a[1] ? "short" : "not_proven";
  if (rel === "ge") return v[0] >= a[1] ? "met" : v[1] < a[0] ? "short" : "not_proven";
  return v[0] > a[1] ? "met" : v[1] <= a[0] ? "short" : "not_proven";
}
const limitOf = (a: V, rel: Rel) => (rel === "le" || rel === "lt" ? a[0] : a[1]);
const graded = (id: string, v: V, a: V, rel: Rel, unit: string): Row => ({ id, status: grade(v, a, rel), value: v, limit: limitOf(a, rel), unit, relation: rel });
const unknown = (id: string, unit: string, rel: Rel): Row => ({ id, status: "not_proven", value: null, limit: null, unit, relation: rel });
const within = (id: string, ok: boolean): Row => ({ id, status: ok ? "met" : "not_proven", value: null, limit: null, unit: "", relation: "within" });
function rowsDiffer(stored: any, own: readonly Row[]): string | null {
  if (!Array.isArray(stored) || stored.length !== own.length) return `${own.length} rows`;
  for (let i = 0; i < own.length; i++) {
    const s = stored[i], o = own[i]!;
    if (s?.id !== o.id) return `row ${i} is ${o.id}`;
    if (s.status !== o.status) return `${o.id}: ${o.status}, not ${s.status}`;
    if (s.unit !== o.unit || s.relation !== o.relation || s.limit !== o.limit || (s.lowerOnly === true) !== (o.lowerOnly === true)) return `${o.id}: unit, relation, limit or bound`;
    if (o.value === null ? s.value !== null : !agrees(s.value, o.value)) return `${o.id}: value`;
  }
  return null;
}
function lifeRow(id: string, l: any, range: V, spec: V, c: Count, units: number): { row: Row; unitsVerified: number | null } {
  const N = l.cycles, S = l.miner.value, rated: V = l.range.band;
  if (range[1] <= rated[0]) {
    const D = mul(P(units * c.cycles), inv(P(N)));
    const most = Math.max(0, Math.ceil((S * N) / c.cycles) - 1);
    const v: V = [0, D[1]];
    return { row: { id, status: grade(v, [S, S], "lt"), value: v, limit: S, unit: "Miner sum", relation: "lt" }, unitsVerified: Math.min(units, most) };
  }
  if (spec[0] >= rated[1] && c.provenCycles > 0) {
    const D = mul(P(units * c.provenCycles), inv(P(N)));
    if (D[0] >= S) return { row: { id, status: "short", value: [D[0], D[0]], lowerOnly: true, limit: S, unit: "Miner sum", relation: "lt" }, unitsVerified: null };
  }
  return { row: unknown(id, "Miner sum", "lt"), unitsVerified: null };
}
const verdictOf = (rows: readonly Row[]) => (rows.every((r) => r.status === "met") ? "clear" : rows.some((r) => r.status === "short") ? "blocked" : "not_proven");
function running(parts: readonly Row[]): Row {
  return parts.every((r) => r.status === "met") ? within("keeps-running", true) : parts.some((r) => r.status === "short") ? { ...within("keeps-running", false), status: "short" } : within("keeps-running", false);
}
interface Own { rows: Row[]; claims: Record<string, unknown> | null; claimsOk?: (stored: any) => string | null; verified: V | null; verdict: string; stop: string; requested: V }

// ---------------------------------------------------------------- M218 peristaltic
const PERI_ROWS = ["occlusion", "squeeze-within-rating", "roller-load", "displacement", "fold-fatigue", "declared-domain", "declared-temperature", "declared-fluid", "keeps-running"];
function periProblem(f: any): boolean {
  if (!f || typeof f !== "object") return true;
  if (!(Number.isInteger(f.rollers) && f.rollers >= 2 && f.rollers <= 12)) return true;
  for (const key of ["track", "orbit", "roller", "footprint", "bore", "wall"]) if (!pos(f[key])) return true;
  if (!(isBand(f.wear) && f.wear[0] >= 0) || !(f.wall[0] - f.wear[1] > 0) || !(f.track[0] - f.orbit[1] - f.roller[1] > 0)) return true;
  if (!cited(f.rollerRating, true) || !(fin(f.demand) && f.demand >= 0) || !(Number.isInteger(f.turns) && f.turns >= 1)) return true;
  const h = f.hose;
  if (!h || (h.kind !== "rubber" && h.kind !== "ring")) return true;
  if (h.kind === "ring") return materialProblem(h.material) || !cited(h.material.reversibleLimit, true) || !num(h.thinMax) || !(h.thinMax.value > 0);
  if (recordProblem(h.record) || !h.record.curves.some((c: any) => c.quantity === "force")) return true;
  if (!(isBand(h.foldRadius?.band) && h.foldRadius.band[0] >= 0 && cited(h.foldRadius))) return true;
  for (const key of ["min", "max"]) { const c = h.overCompression?.[key]; if (!cited(c) || !(c.band[0] >= 0 && c.band[1] < 1)) return true; }
  if (!isBand(h.temperature) || typeof h.fluid !== "string") return true;
  return lifeProblem(h.life, "tensile-strain-range");
}
function foldStrain(w: V, bore: V, rf: V): V {
  const u = inv(w), Bh = k(0.5, bore);
  const a = add(ONE, inv(add(ONE, mul(k(2, rf), u))));
  const b = sub(ONE, inv(add(P(2), mul(k(2, Bh), u))));
  return sub(mul(a, b), ONE);
}
function peristaltic(f: any): Own {
  const requested: V = [0, f.turns];
  const g = sub(f.track, add(f.orbit, f.roller)), wAll = sub(f.wall, f.wear), h = f.hose;
  if (h.kind === "ring") {
    const thin = div(wAll, k(0.5, add(f.bore, wAll)));
    const eps = sub(ONE, div(wAll, add(f.bore, wAll)));
    const lin = div(h.material.reversibleLimit.band, h.material.E.band);
    const gate = thin[1] > h.thinMax.value ? "not-thin" : eps[0] > lin[1] ? "linear-elastic" : "ring-model-not-built";
    const claims = { gap: g, wall: wAll, thin, foldStrainAtLeast: eps, linearLimit: lin, gate };
    return { rows: PERI_ROWS.map((id) => unknown(id, "", "within")), claims, verified: null, verdict: "not_proven", stop: "model-out-of-range", requested };
  }
  const c: V = h.overCompression.min.band, cmax: V = h.overCompression.max.band, wall0 = f.wall[0], wall1 = f.wall[1];
  const closed = sub(g, k(2, mul(sub(P(wall0), f.wear), sub(ONE, c))));
  const occ = graded("occlusion", closed, [0, 0], "le", "mm");
  const q = sub(ONE, div(g, k(2, sub(P(wall1), f.wear))));
  const sqz = graded("squeeze-within-rating", q, cmax, "le", "ratio");
  const qAll = sub(ONE, div(g, k(2, wAll))), travel: V = [Math.max(0, qAll[0]), Math.max(0, qAll[1])];
  const r = h.record;
  const dom = travel[0] >= r.domain.band[0] && travel[1] <= r.domain.band[1];
  const declared = [within("declared-domain", dom), within("declared-temperature", h.temperature[0] >= r.temperature.band[0] && h.temperature[1] <= r.temperature.band[1]), within("declared-fluid", r.fluids.value.includes(h.fluid))];
  const F = dom ? enclose(r, "force", travel) : null;
  const load = F ? graded("roller-load", F, f.rollerRating.band, "le", "N") : unknown("roller-load", "N", "le");
  const rf: V = h.foldRadius.band;
  const rangeOf = (w: V): V => { const a = foldStrain(w, f.bore, rf), b = div(w, f.bore); return [Math.max(a[0], b[0], 0), Math.max(a[1], b[1], 0)]; };
  const range = rangeOf(wAll);
  const specs = [wall0, wall1].map((w) => ({ w, r: rangeOf(sub(P(w), f.wear)) }));
  const spec = specs[0]!.r[0] >= specs[1]!.r[0] ? specs[0]! : specs[1]!;
  const count = countOf(pulses(f.rollers, range));
  const life = lifeRow("fold-fatigue", h.life, range, spec.r, count, f.turns);
  const A = mul(PIV, sq(k(0.5, f.bore))), Rc = k(0.5, add(f.track, add(f.orbit, f.roller)));
  const C = mul(k(2, PIV), Rc), L = sub(C, k(f.rollers, f.footprint));
  const Vol = mul(mul(A, [L[0], C[1]]), MLV);
  const disp = occ.status === "met" ? graded("displacement", Vol, [f.demand, f.demand], "ge", "mL/turn") : unknown("displacement", "mL/turn", "ge");
  const run = running([occ, sqz, load, life.row, ...declared]);
  const temp = declared[1]!.status === "met", fluid = declared[2]!.status === "met";
  let rows = [occ, sqz, load, disp, life.row, ...declared, run];
  if (!temp || !fluid) rows = rows.map((x) => (x.relation === "within" && x.id !== "keeps-running" ? x : unknown(x.id, x.unit, x.relation)));
  const base = [occ, sqz, load, ...declared].every((x) => x.status === "met") && temp && fluid;
  const verified: V | null = base && life.unitsVerified !== null && life.unitsVerified >= 1 ? [0, life.unitsVerified] : null;
  const verdict = verdictOf(rows);
  const stop = verdict === "clear" ? "complete" : verdict === "blocked" ? "short" : !declared.every((x) => x.status === "met") ? "outside-declared-data" : verified && verified[1] < f.turns ? "life-limit" : "undecided";
  const claimsOk = (s: any): string | null => {
    if (!s || !agrees(s.gap, g) || !agrees(s.wall, wAll) || !agrees(s.squeezeAll, qAll) || !agrees(s.strainRange, range)) return "gap, wall, squeeze or strain range";
    if (s.occlusionSpecimen !== wall0 || s.squeezeSpecimen !== wall1 || s.strainSpecimen?.wall !== spec.w || !agrees(s.strainSpecimen?.range, spec.r)) return "a witness specimen";
    if (!countMatches(s.count, count)) return "the history count";
    if (s.lifeTurns !== life.unitsVerified) return "the life prefix";
    return null;
  };
  return { rows, claims: null, claimsOk, verified, verdict, stop, requested };
}

// ---------------------------------------------------------------- M219 AODD
const AODD_ROWS = ["stroke-completes", "displacement", "diaphragm-life", "declared-domain", "declared-temperature", "declared-fluid", "keeps-running"];
function aoddProblem(f: any): boolean {
  if (!f || typeof f !== "object" || recordProblem(f.record)) return true;
  if (!f.record.curves.some((c: any) => c.quantity === "force") || !f.record.curves.some((c: any) => c.quantity === "effective-area")) return true;
  if (!(fin(f.shift) && f.shift > 0) || !(Number.isInteger(f.cells) && f.cells >= 2 && f.cells <= 400)) return true;
  for (const key of ["air", "discharge", "suction", "exhaust"]) if (!isBand(f[key])) return true;
  if (!isBand(f.temperature) || typeof f.fluid !== "string" || !(Number.isInteger(f.cycles) && f.cycles >= 1) || !(fin(f.demand) && f.demand >= 0)) return true;
  return lifeProblem(f.life, "stroke-range");
}
function aodd(f: any): Own {
  const S = f.shift, n = f.cells, r = f.record, requested: V = [-S, S];
  const dom = -S >= r.domain.band[0] && S <= r.domain.band[1];
  const temp = f.temperature[0] >= r.temperature.band[0] && f.temperature[1] <= r.temperature.band[1], fluid = r.fluids.value.includes(f.fluid);
  const declared = [within("declared-domain", dom), within("declared-temperature", temp), within("declared-fluid", fluid)];
  const drive = sub(f.air, f.discharge), back = sub(f.suction, f.exhaust);
  const cells: { s: V; net: V | null; A: V | null; status: string }[] = [];
  for (let i = 0; i < n; i++) {
    const s: V = [i === 0 ? -S : -S + (2 * S * i) / n, i === n - 1 ? S : -S + (2 * S * (i + 1)) / n];
    const AL = enclose(r, "effective-area", s), AR = enclose(r, "effective-area", [-s[1], -s[0]]), FL = enclose(r, "force", s), FR = enclose(r, "force", [-s[1], -s[0]]);
    if (!AL || !AR || !FL || !FR || !temp || !fluid) { cells.push({ s, net: null, A: null, status: "not_proven" }); continue; }
    const net = add(add(mul(drive, AL), mul(back, AR)), sub(FR, FL));
    cells.push({ s, net, A: AL, status: grade(net, [0, 0], "gt") });
  }
  let j = 0;
  while (j < n && cells[j]!.status === "met") j++;
  const firstShort = cells.findIndex((c) => c.status === "short");
  const st = j === n ? "met" : firstShort >= 0 ? "short" : "not_proven";
  const known = cells.filter((c) => c.net);
  const low: V | null = known.length ? [Math.min(...known.map((c) => c.net![0])), Math.min(...known.map((c) => c.net![1]))] : null;
  const stroke: Row = st === "short" ? { id: "stroke-completes", status: "short", value: cells[firstShort]!.net, limit: 0, unit: "N", relation: "gt" } : st === "met" ? { id: "stroke-completes", status: "met", value: low, limit: 0, unit: "N", relation: "gt" } : unknown("stroke-completes", "N", "gt");
  let Vol: V = [0, 0];
  for (const c of cells) if (c.A) Vol = add(Vol, mul(c.A, sub(P(c.s[1]), P(c.s[0]))));
  Vol = mul(Vol, MLV);
  const disp = st === "met" ? graded("displacement", Vol, [f.demand, f.demand], "ge", "mL/stroke") : unknown("displacement", "mL/stroke", "ge");
  const count = countOf([[-S, -S], [S, S]]);
  const life = temp && fluid ? lifeRow("diaphragm-life", f.life, [2 * S, 2 * S], [2 * S, 2 * S], count, f.cycles) : { row: unknown("diaphragm-life", "Miner sum", "lt"), unitsVerified: null };
  const run = running([stroke, life.row, ...declared]);
  const rows = [stroke, disp, life.row, ...declared, run];
  const verified: V | null = j === 0 ? null : [-S, cells[j - 1]!.s[1]];
  const verdict = verdictOf(rows);
  const stop = verdict === "clear" ? "complete" : verdict === "blocked" ? "short" : !declared.every((x) => x.status === "met") ? "outside-declared-data" : st === "met" && life.unitsVerified !== null && life.unitsVerified < f.cycles ? "life-limit" : "undecided";
  const claimsOk = (c: any): string | null => {
    if (!c || !Array.isArray(c.cells) || c.cells.length !== n) return `${n} stroke cells`;
    for (let i = 0; i < n; i++) {
      const a = c.cells[i], b = cells[i]!;
      if (!same(a?.s, b.s) || a.status !== b.status) return `stroke cell ${i}`;
      if (b.net === null ? a.net !== null || a.A !== null : !agrees(a.net, b.net) || !agrees(a.A, b.A!)) return `stroke cell ${i}: net drive or area`;
    }
    if (c.firstShort !== firstShort) return "the stall cell";
    if (!countMatches(c.count, count)) return "the history count";
    if (c.lifeCycles !== life.unitsVerified) return "the life prefix";
    return null;
  };
  return { rows, claims: null, claimsOk, verified, verdict, stop, requested };
}

// ---------------------------------------------------------------- M222 progressing cavity
const PC_ROWS = ["seal-holds", "stator-strain", "stage-pressure", "displacement", "stator-life", "declared-domain", "declared-temperature", "declared-fluid", "keeps-running"];
function pcProblem(f: any): boolean {
  if (!f || typeof f !== "object") return true;
  for (const key of ["rotorRadius", "statorRadius", "rotorEcc", "statorEcc", "statorPitch", "lining", "speed"]) if (!pos(f[key])) return true;
  if (!(f.statorRadius[1] < f.rotorRadius[1] + 2 * f.rotorEcc[1]) || !(Number.isInteger(f.stages) && f.stages >= 1)) return true;
  const s = f.set;
  if (!s || !s.method?.value || !s.method.source || !cited(s.temperature) || !cited(s.hours) || !(s.fluids?.source && Array.isArray(s.fluids.value)) || !s.source) return true;
  if (!Array.isArray(s.points) || !curveOver(s.points, "nondecreasing", [s.points[0]?.x ?? NaN, s.points[0]?.x ?? NaN])) return true;
  if (!(s.points[0].x <= s.hours.band[0] && s.points[s.points.length - 1].x >= s.hours.band[1]) || !s.points.every((q: any) => q.y[0] >= 0 && q.y[1] <= 1)) return true;
  if (!isBand(f.temperature) || typeof f.fluid !== "string" || !num(f.minInterference) || !(f.minInterference.value >= 0)) return true;
  if (!cited(f.maxSqueeze, true) || !cited(f.stageRating, true) || !(fin(f.pressure) && f.pressure >= 0)) return true;
  if (!(fin(f.hours) && f.hours > 0) || !(Number.isInteger(f.cells) && f.cells >= 1 && f.cells <= 400) || !(fin(f.demand) && f.demand >= 0)) return true;
  return lifeProblem(f.life, "compressive-strain-range");
}
function pc(f: any): Own {
  const s = f.set, H = f.hours, n = f.cells, req = f.minInterference.value, requested: V = [0, H];
  const temp = f.temperature[0] >= s.temperature.band[0] && f.temperature[1] <= s.temperature.band[1], fluid = s.fluids.value.includes(f.fluid);
  const declared = [within("declared-domain", H <= s.hours.band[1] && s.hours.band[0] <= 0), within("declared-temperature", temp), within("declared-fluid", fluid)];
  const [er0, er1] = f.rotorEcc, [es0, es1] = f.statorEcc;
  const pair = er1 - es0 >= es1 - er0 ? { rotorEcc: er1, statorEcc: es0 } : { rotorEcc: er0, statorEcc: es1 };
  const mism = pair.rotorEcc >= pair.statorEcc ? sub(P(pair.rotorEcc), P(pair.statorEcc)) : sub(P(pair.statorEcc), P(pair.rotorEcc));
  const tight = { rotor: f.rotorRadius[0], stator: f.statorRadius[1], ...pair }, loose = { rotor: f.rotorRadius[1], stator: f.statorRadius[0], ...pair };
  const dMin = sub(sub(P(tight.rotor), P(tight.stator)), k(2, mism)), dMax = add(sub(P(loose.rotor), P(loose.stator)), k(2, mism));
  const cells: { h: V; set: V | null; residual: V | null; status: string }[] = [];
  for (let i = 0; i < n; i++) {
    const h: V = [i === 0 ? 0 : (H * i) / n, i === n - 1 ? H : (H * (i + 1)) / n];
    const c = temp && fluid && h[1] <= s.hours.band[1] ? curveOver(s.points, "nondecreasing", h) : null;
    if (!c) { cells.push({ h, set: null, residual: null, status: "not_proven" }); continue; }
    const res = mul(sub(ONE, c), dMin);
    cells.push({ h, set: c, residual: res, status: grade(res, [req, req], "gt") });
  }
  let j = 0;
  while (j < n && cells[j]!.status === "met") j++;
  const firstShort = cells.findIndex((c) => c.status === "short");
  const st = j === n ? "met" : firstShort >= 0 ? "short" : "not_proven";
  const known = cells.filter((c) => c.residual);
  const sealRow: Row = st === "met" ? { id: "seal-holds", status: "met", value: [Math.min(...known.map((c) => c.residual![0])), Math.min(...known.map((c) => c.residual![1]))], limit: req, unit: "mm", relation: "gt" }
    : st === "short" ? { id: "seal-holds", status: "short", value: cells[firstShort]!.residual, limit: req, unit: "mm", relation: "gt" } : unknown("seal-holds", "mm", "gt");
  const strain = div(dMax, f.lining);
  const strainRow = temp && fluid ? graded("stator-strain", strain, f.maxSqueeze.band, "le", "strain") : unknown("stator-strain", "strain", "le");
  const stageRow = graded("stage-pressure", div(P(f.pressure), P(f.stages)), f.stageRating.band, "le", "MPa/stage");
  const count = countOf(pulses(2, strain));
  const perHour = { ...count, cycles: count.cycles * 60 * f.speed[1], provenCycles: count.provenCycles * 60 * f.speed[0] };
  const life = temp && fluid ? lifeRow("stator-life", f.life, strain, strain, perHour, H) : { row: unknown("stator-life", "Miner sum", "lt"), unitsVerified: null };
  const Vol = mul(mul(k(4, f.rotorEcc), mul([2 * f.statorRadius[0], 2 * f.rotorRadius[1]], f.statorPitch)), MLV);
  const disp = st === "met" ? graded("displacement", Vol, [f.demand, f.demand], "ge", "mL/turn") : unknown("displacement", "mL/turn", "ge");
  const run = running([sealRow, strainRow, stageRow, life.row, ...declared]);
  const rows = [sealRow, strainRow, stageRow, disp, life.row, ...declared, run];
  const sealH = j === 0 ? null : cells[j - 1]!.h[1];
  const base = strainRow.status === "met" && stageRow.status === "met" && temp && fluid;
  const verified: V | null = base && sealH !== null && life.unitsVerified !== null && Math.min(sealH, life.unitsVerified) > 0 ? [0, Math.min(sealH, life.unitsVerified)] : null;
  const verdict = verdictOf(rows);
  const stop = verdict === "clear" ? "complete" : verdict === "blocked" ? "short" : !declared.every((x) => x.status === "met") ? "outside-declared-data" : st === "met" && life.unitsVerified !== null && life.unitsVerified < H ? "life-limit" : "undecided";
  const claimsOk = (c: any): string | null => {
    if (!c || !same(c.tight, tight) || !same(c.loose, loose)) return "a witness specimen";
    if (!agrees(c.interference?.min, dMin) || !agrees(c.interference?.max, dMax)) return "the interference";
    if (!Array.isArray(c.cells) || c.cells.length !== n) return `${n} hour cells`;
    for (let i = 0; i < n; i++) {
      const a = c.cells[i], b = cells[i]!;
      if (!same(a?.h, b.h) || a.status !== b.status) return `hour cell ${i}`;
      if (b.set === null ? a.set !== null || a.residual !== null : !agrees(a.set, b.set) || !agrees(a.residual, b.residual!)) return `hour cell ${i}: set or residual`;
    }
    if (c.firstShort !== firstShort) return "the first open seal";
    if (!countMatches(c.count, count)) return "the history count";
    if (c.lifeHours !== life.unitsVerified) return "the life prefix";
    return null;
  };
  return { rows, claims: null, claimsOk, verified, verdict, stop, requested };
}

// ---------------------------------------------------------------- the reader
const ASSUMES: Record<string, readonly string[]> = {
  peristaltic: ["peri-rigid-rollers", "peri-occlusion-geometry", "peri-wear-outside", "peri-fold-kinematics", "peri-tensile-fatigue", "peri-recovers-round", "peri-displacement", "peri-quasi-static"],
  "progressing-cavity": ["pc-moineau-section", "pc-interference-all-around", "pc-set-fraction", "pc-nominal-squeeze", "pc-two-passes", "pc-displacement"],
  aodd: ["aodd-mirror-pair", "aodd-force-balance", "aodd-effective-area-volume", "aodd-quasi-static", "aodd-spool-shifts", "aodd-check-valves"],
};
const DEFEATERS = ["hysteresis-mullins", "creep-relaxation", "fluid-swell", "temperature", "age", "abrasion-wear", "slip-at-pressure", "heat-build-up"];
const ROWS: Record<string, readonly string[]> = { peristaltic: PERI_ROWS, aodd: AODD_ROWS, "progressing-cavity": PC_ROWS };
const PROBLEM: Record<string, (f: any) => boolean> = { peristaltic: periProblem, aodd: aoddProblem, "progressing-cavity": pcProblem };
const PROVE: Record<string, (f: any) => Own> = { peristaltic, aodd, "progressing-cavity": pc };

/** Read an elastic pump witness. */
export function checkPumpWitness(win: unknown): PumpCheck {
  const bad = (fault: PumpFault, detail: string): PumpCheck => ({ ok: false, fault, detail });
  const w = win as any;
  if (!w || w.schema !== "mutiny.elastic-pumps/1" || !Object.prototype.hasOwnProperty.call(PROVE, w.kind)) return bad("schema", "not a mutiny.elastic-pumps/1 witness of a known pump");
  const { digest, ...withFixture } = w;
  const { fixtureDigest, ...body } = withFixture;
  if (fixtureDigest !== pumpSha(body.fixture)) return bad("digest", "fixtureDigest");
  if (digest !== pumpSha(withFixture)) return bad("digest", "digest");
  const ids = Array.isArray(w.assumes) ? w.assumes.map((a: any) => (typeof a?.statement === "string" && a.statement ? a.id : null)) : [];
  const missing = ASSUMES[w.kind]!.filter((id) => !ids.includes(id));
  if (missing.length) return bad("assumes", `missing ${missing.join(", ")}`);
  if (!same(w.defeaters, DEFEATERS)) return bad("label", "every declared-data answer lists the eight defeaters");
  const f = w.fixture;
  const physics = w.kind === "peristaltic" && f?.hose?.kind === "ring";
  if (w.label !== (physics ? "physics" : "covered on declared data")) return bad("label", physics ? "a ring wall is a physics answer (refused)" : "an elastomer answer is covered on declared data, never physics");
  const rowIds = ROWS[w.kind]!;
  const problem = PROBLEM[w.kind]!(f);
  if (problem) {
    if (w.stop !== "refused" || typeof w.problem !== "string" || !w.problem) return bad("problem", "the fixture is refused");
    const rows = Array.isArray(w.rows) ? w.rows : [];
    if (rows.length !== rowIds.length || rows.some((r: any, i: number) => r?.id !== rowIds[i] || r.status !== "not_proven" || r.value !== null) || w.claims !== null || w.verified !== null || w.verdict !== "not_proven") return bad("problem", "a refusal claims nothing");
    return { ok: true, kind: w.kind, verdict: "not_proven", stop: "refused", verified: null, rows: rows.map((r: any) => ({ id: r.id, status: r.status })) };
  }
  if (w.stop === "refused" || w.problem !== null) return bad("problem", "the fixture is well formed");
  const own = PROVE[w.kind]!(f);
  if (!same(w.requested, own.requested)) return bad("verified", "the requested range");
  const d = rowsDiffer(w.rows, own.rows);
  if (d) return bad("rows", d);
  if (own.claimsOk) { const c = own.claimsOk(w.claims); if (c) return bad("claims", c); }
  else if (own.claims) {
    for (const [key, v] of Object.entries(own.claims)) {
      const s = w.claims?.[key];
      if (isBand(v) ? !agrees(s, v) : !same(s, v)) return bad("claims", key);
    }
  }
  if (!same(w.verified, own.verified)) return bad("verified", own.verified ? `the verified prefix is ${own.verified[0]}–${own.verified[1]}` : "the verified prefix is EMPTY");
  if (w.verdict !== own.verdict || w.stop !== own.stop) return bad("verdict", `${own.verdict}, stop ${own.stop}`);
  return { ok: true, kind: w.kind, verdict: own.verdict, stop: own.stop, verified: own.verified, rows: own.rows.map((r) => ({ id: r.id, status: r.status })) };
}
