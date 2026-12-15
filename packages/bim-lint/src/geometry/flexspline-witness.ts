// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for the flexspline PRESCRIBED-SHAPE study (flexspline.ts, witness `mutiny.flexspline/2`).
 *
 * ZERO IMPORTS. Its own canonical JSON and SHA-256, its own interval arithmetic (each result rounded to nearest, then
 * stepped one float outward), its own π enclosure, its own cos series and ellipse-perimeter series. From the declared
 * fixture alone it re-derives, and compares with the claims:
 *   1. the fixture's problem (a refusal must be one, and only one);
 *   2. the gates: max(t, t_r)/R0, w0/R0 and the peak von Mises against their declared limits; the stop;
 *   3. the modulus by the declared width rule (plane strain E/(1 − ν²), or between E and it);
 *   4. the cycles: 2·z_c/z_f per input turn with the circular spline fixed, 2 with the flexspline fixed;
 *   5. the radial line load q = 9·EI·w0·cos 2θ/R0⁴ per cell, the pull and push arcs, contact-holds' status;
 *   6. the minor axis: R0 − w0 naive, and the stored perimeter-conserving bracket verified (P below 2π·R0 at its low
 *      end; at its high end P above, or the end at R0 − w0, where P ≥ π(a + b) = 2π·R0); the clearances both ways,
 *      their difference, the clearance row's status;
 *   7. the linear curvature term's remainder: C ≥ sup |f″|/2 by its own second-order Taylor arithmetic over the
 *      declared gate's range of ε = w0/R0 (the perimeter-conserving ellipse and the polar curve), the material
 *      point's drift term, rem and A_rem = K_f·E′·(t_r/2)·rem;
 *   8. the signed history: every sample A·cos(2πk/N) ± A_rem, A = K_f·E′·3·w0·t_r/(2R0²), the cycles per unit, the
 *      label ("prescribed-shape study only" whenever contact-holds is not met), the peaks and the torque shear.
 * A stored band must hold this file's own (within SLACK, 2^-40 relative) and agree with it to 2^-30 relative at both
 * ends. Statuses, arcs and labels are decided from this file's own enclosures and must match exactly.
 */
export type FlexsplineFault = "schema" | "digest" | "fixture" | "assumes" | "stop" | "gates" | "modulus" | "cycles" | "remainder" | "contact" | "arcs" | "perimeter" | "clearance" | "history" | "label" | "peaks" | "rows";
export type FlexsplineCheck =
  | { readonly ok: true; readonly stop: string; readonly status: readonly string[]; readonly label: string | null; readonly cyclesPerInput: string | null }
  | { readonly ok: false; readonly fault: FlexsplineFault; readonly detail: string };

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
export const flexWitnessSha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;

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
function div(x: V, y: V): V {
  if (!(y[0] > 0 || y[1] < 0)) return [-Infinity, Infinity];
  const p = [x[0] / y[0], x[0] / y[1], x[1] / y[0], x[1] / y[1]];
  return iv(Math.min(...p), Math.max(...p));
}
/** IEEE 754 √ is correctly rounded: one float outward holds it. */
const root = (x: V): V => iv(Math.sqrt(Math.max(0, x[0])), Math.sqrt(Math.max(0, x[1])));
const hullV = (x: V, y: V): V => [Math.min(x[0], y[0]), Math.max(x[1], y[1])];
/** π lies in [3.141592653589793, 3.1415926535897936]: the double below π and the next one up. */
const PIV: V = [3.141592653589793, 3.1415926535897936];

/** cos(π·r) for a float r: reduced exactly to s ∈ [0, 1/2], then 13 Taylor terms with the remainder enclosed. */
function cosPiC(r: number): V {
  let s = r - 2 * Math.floor(r / 2);
  if (s > 1) s = 2 - s;
  let neg = false;
  if (s > 0.5) { s = 1 - s; neg = true; }
  if (s === 0) return neg ? [-1, -1] : [1, 1];
  if (s === 0.5) return [0, 0];
  const x2 = sq(mul(P(s), PIV));
  let term: V = ONE, sum: V = ONE;
  for (let k = 1; k <= 13; k++) { term = div(mul(term, x2), P(-(2 * k - 1) * (2 * k))); sum = add(sum, term); }
  // Alternating terms that shrink (x² ≤ π²/4 < 27·28): the error is at most the first one left out (Leibniz).
  const next = div(mul(term, x2), P(27 * 28)), rem = Math.max(Math.abs(next[0]), Math.abs(next[1]));
  const c = add(sum, [-rem, rem]), v: V = [Math.max(-1, c[0]), Math.min(1, c[1])];
  return neg ? [-v[1], -v[0]] : v;
}
function cosPiCellC(r0: number, r1: number): V {
  const a = cosPiC(r0), b = cosPiC(r1);
  let lo = Math.min(a[0], b[0]), hi = Math.max(a[1], b[1]);
  for (let k = Math.ceil(r0); k <= r1; k++) { if (k % 2 === 0) hi = 1; else lo = -1; }
  return [lo, hi];
}
/** π(a + b)·Σ C_n hⁿ, h = ((a − b)/(a + b))², C_0 = 1, C_n = C_{n−1}·((2n − 3)/(2n))², non-increasing for n ≥ 1, so
 *  the tail past n = 10 is at most C_11·h¹¹/(1 − h). */
function perimeterC(a: V, b: V): V {
  const s = add(a, b), h = sq(div(sub(a, b), s));
  let C: V = ONE, hp: V = ONE, sum: V = ONE;
  for (let n = 1; n <= 10; n++) { C = mul(C, sq(div(P(2 * n - 3), P(2 * n)))); hp = mul(hp, h); sum = add(sum, mul(C, hp)); }
  const tail = div(mul(mul(C, sq(div(P(19), P(22)))), mul(hp, h)), sub(ONE, h));
  return mul(mul(PIV, s), add(sum, [0, tail[1]]));
}

// ---------------------------------------------------------------- the linear term's remainder, restated
type T2 = readonly [V, V, V];
const tC = (c: V): T2 => [c, [0, 0], [0, 0]];
const tAdd = (x: T2, y: T2): T2 => [add(x[0], y[0]), add(x[1], y[1]), add(x[2], y[2])];
const tMul = (x: T2, y: T2): T2 => [mul(x[0], y[0]), add(mul(x[1], y[0]), mul(x[0], y[1])), add(add(mul(x[2], y[0]), mul(P(2), mul(x[1], y[1]))), mul(x[0], y[2]))];
function tPow32(q: T2): T2 {
  if (!(q[0][0] > 0)) return [[-Infinity, Infinity], [-Infinity, Infinity], [-Infinity, Infinity]];
  const r = div(ONE, root(q[0])), r2 = sq(r), r3 = mul(r2, r), r5 = mul(r3, r2), r7 = mul(r5, r2);
  return [r3, mul(P(-1.5), mul(r5, q[1])), add(mul(P(3.75), mul(r7, sq(q[1]))), mul(P(-1.5), mul(r5, q[2])))];
}
/** C ≥ sup |f″|/2 over ε ∈ [0, εg]: 8 ε slices × 64 angle cells of a quadrant, the ellipse (β ∈ [0, 1]) and the polar curve. */
function remainderC(eg: number): V {
  let worst = 0;
  for (let i = 0; i < 8; i++) {
    const X: V = [(eg * i) / 8, (eg * (i + 1)) / 8], x: T2 = [X, ONE, [0, 0]];
    for (let j = 0; j < 64; j++) {
      const c = cosPiCellC(j / 64, (j + 1) / 64), S = mul(P(0.5), sub(ONE, c)), Cc = mul(P(0.5), add(ONE, c)), beta: V = [0, 1];
      const a = tAdd(tC(ONE), x), b: T2 = [sub(sub(ONE, X), mul(beta, sq(X))), sub([-1, -1], mul(P(2), mul(beta, X))), mul(P(-2), beta)];
      const kE = tMul(tMul(a, b), tPow32(tAdd(tMul(tMul(a, a), tC(S)), tMul(tMul(b, b), tC(Cc)))));
      const s2 = sub(ONE, sq(c)), n2 = add(mul(P(5), sq(c)), mul(P(8), s2)), d2 = add(sq(c), mul(P(4), s2));
      const N: T2 = [add(add(ONE, mul(P(6), mul(c, X))), mul(n2, sq(X))), add(mul(P(6), c), mul(P(2), mul(n2, X))), mul(P(2), n2)];
      const D: T2 = [add(add(ONE, mul(P(2), mul(c, X))), mul(d2, sq(X))), add(mul(P(2), c), mul(P(2), mul(d2, X))), mul(P(2), d2)];
      const kP = tMul(N, tPow32(D));
      for (const k of [kE, kP]) worst = Math.max(worst, Math.abs(k[2][0]), Math.abs(k[2][1]));
    }
  }
  return mul(P(0.5), [worst, worst]);
}

// ---------------------------------------------------------------- comparison
const SLACK = 2 ** -40, AGREE = 2 ** -30;
const isBand = (x: unknown): x is V => Array.isArray(x) && x.length === 2 && x.every((y) => typeof y === "number" && Number.isFinite(y)) && x[0] <= x[1];
/** A stored band holds the own one (within SLACK) and agrees with it at both ends (to AGREE). */
function agrees(stored: unknown, own: V): boolean {
  if (!isBand(stored)) return false;
  const m = (x: number) => Math.max(1, Math.abs(x));
  const holds = stored[0] <= own[0] + SLACK * m(own[0]) && stored[1] >= own[1] - SLACK * m(own[1]);
  return holds && Math.abs(stored[0] - own[0]) <= AGREE * m(own[0]) && Math.abs(stored[1] - own[1]) <= AGREE * m(own[1]);
}
const same = (a: unknown, b: unknown) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isPow2 = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 8 && n <= 4096 && (n & (n - 1)) === 0;
const citedOk = (c: any) => !!c && isBand(c.band) && typeof c.source === "string" && c.source.length > 0;
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const ratC = (n: number, d: number) => { const g = gcd(n, d); return d / g === 1 ? `${n / g}` : `${n / g}/${d / g}`; };

/** The fixture's problem, or null: the same rules as the solver's, restated. */
function problemOf(f: any): string | null {
  const r = f?.ring, z = f?.teeth, m = f?.material;
  if (!r || ![r.R0, r.t, r.tr, r.b].every((x) => fin(x) && x > 0)) return "ring";
  if (!z || !Number.isInteger(z.zf) || !Number.isInteger(z.zc) || z.zf < 4 || z.zc - z.zf !== 2) return "teeth";
  if (z.fixed !== "circular-spline" && z.fixed !== "flexspline") return "teeth";
  if (!isBand(z.flexTipRadius) || !isBand(z.circularTipRadius) || !(fin(z.clearance) && z.clearance >= 0)) return "teeth";
  if (!(fin(f.waveGenerator?.w0) && f.waveGenerator.w0 > 0 && f.waveGenerator.w0 < r.R0)) return "waveGenerator";
  if (!m || !citedOk(m.E) || !citedOk(m.nu) || !citedOk(m.reversibleLimit)) return "material";
  if (!(m.E.band[0] > 0) || !(m.nu.band[0] >= 0 && m.nu.band[1] < 0.5) || !(m.reversibleLimit.band[0] > 0)) return "material";
  if (!citedOk(f.Kf) || !(f.Kf.band[0] >= 1)) return "Kf";
  if (!isBand(f.torque)) return "torque";
  if (!f.point || typeof f.point.id !== "string" || !fin(f.point.angleDeg)) return "point";
  const u = f.rules;
  if (!u || ![u.wideRim, u.thinRing, u.smallW0].every((x) => fin(x) && x > 0)) return "rules";
  if (!isPow2(f.resolution?.contactCells) || !isPow2(f.resolution?.samples)) return "resolution";
  return null;
}
/** The assumptions a flexspline study must carry, by id. */
const REQUIRED_ASSUMES = ["flex-prescribed-shape", "flex-2d-ring", "flex-cup-out-of-scope", "flex-inextensible", "flex-linear-curvature", "flex-ring-load", "flex-linear-elastic", "flex-tooth-root", "flex-torque-shear", "flex-rigid-mates"];
const PRESCRIBED_ONLY = "prescribed-shape study only", FREE_SHAPE = "free shape: contact holds";

/** Read a flexspline witness. */
export function checkFlexsplineWitness(win: unknown): FlexsplineCheck {
  const bad = (fault: FlexsplineFault, detail: string): FlexsplineCheck => ({ ok: false, fault, detail });
  const w = win as any;
  if (!w || w.schema !== "mutiny.flexspline/2" || w.study !== "PRESCRIBED-SHAPE study" || w.scope !== "2D-ring rim bending") return bad("schema", "not a mutiny.flexspline/2 PRESCRIBED-SHAPE study of 2D-ring rim bending");
  const { digest, ...withFixture } = w;
  const { fixtureDigest, ...body } = withFixture;
  if (fixtureDigest !== flexWitnessSha(body.fixture)) return bad("digest", "fixtureDigest");
  if (digest !== flexWitnessSha(withFixture)) return bad("digest", "digest");
  const ids = Array.isArray(w.assumes) ? w.assumes.map((a: any) => a?.id) : [];
  const missing = REQUIRED_ASSUMES.filter((id) => !ids.includes(id));
  if (missing.length) return bad("assumes", `missing ${missing.join(", ")}`);
  const f = w.fixture, rows = w.rows;
  if (!Array.isArray(rows) || rows.length !== 2 || rows[0]?.id !== "contact-holds" || rows[1]?.id !== "minor-axis-clearance") return bad("rows", "two rows: contact-holds, minor-axis-clearance");
  if (rows.some((r: any) => r.basis !== "prescribed-shape") || rows[0].unit !== "N/mm" || rows[1].unit !== "mm") return bad("rows", "every row is on the prescribed shape, in N/mm and mm");
  const allNotProven = () => rows.every((r: any) => r.status === "not_proven" && r.value === null);
  const empty = (keys: string[]) => keys.every((k) => w[k] === null);

  const problem = problemOf(f);
  if (problem) {
    if (w.stop !== "refused") return bad("stop", `the fixture is refused (${problem})`);
    if (!allNotProven() || !empty(["modulus", "cycles", "contact", "clearance", "history", "remainder"])) return bad("stop", "a refusal claims nothing");
    return { ok: true, stop: "refused", status: rows.map((r: any) => r.status), label: null, cyclesPerInput: null };
  }
  if (w.stop === "refused") return bad("stop", "the fixture is well formed");

  const { R0, t, tr, b } = f.ring, w0 = f.waveGenerator.w0, z = f.teeth, m = f.material;
  // Modulus by the declared width rule.
  const E: V = m.E.band, Estrain = div(E, sub(ONE, sq(m.nu.band)));
  const wide = div(P(b), P(t))[0] >= f.rules.wideRim;
  const Ep = wide ? Estrain : hullV(E, Estrain);
  if (!w.modulus || w.modulus.rule !== (wide ? "plane-strain" : "between") || !agrees(w.modulus.E, Ep)) return bad("modulus", `${wide ? "plane strain" : "between plane stress and plane strain"} by b/t against ${f.rules.wideRim}`);
  // Cycles.
  const relN = z.fixed === "circular-spline" ? z.zc : 1, relD = z.fixed === "circular-spline" ? z.zf : 1;
  const cyc = { fixed: z.fixed, relativePerInput: ratC(relN, relD), cyclesPerInput: ratC(2 * relN, relD), cyclesPerUnit: (2 * relN) / relD };
  if (!same(w.cycles, cyc)) return bad("cycles", `2 cycles per relative turn: ${cyc.cyclesPerInput} per input turn with the ${z.fixed} fixed`);
  // Stress amplitude, shear, von Mises; the gates.
  const R02 = sq(P(R0));
  const A = mul(f.Kf.band, mul(Ep, div(mul(P(3), mul(P(w0), P(tr))), mul(P(2), R02))));
  const tau = mul(f.Kf.band, div(f.torque, mul(mul(P(2), PIV), mul(R02, P(tr)))));
  const tau3 = mul(P(3), sq(tau));
  // The linear term's remainder (header, 7).
  const epsMax = Math.max(f.rules.smallW0, w0 / R0), eps = div(P(w0), P(R0)), Crem = remainderC(epsMax);
  const e1 = add(eps, sq(eps)), drift = div(mul(mul(P(1.5), PIV), mul(eps, e1)), sub(ONE, e1));
  const kr = div(add(mul([0, Crem[1]], sq(eps)), drift), P(R0)), kappa: V = [0, kr[1]];
  const Ar0 = mul(f.Kf.band, mul(Ep, mul(P(tr / 2), kappa))), Arem: V = [0, Ar0[1]], pm: V = [-Arem[1], Arem[1]], Aw = add(A, pm);
  const rm = w.remainder;
  if (!rm || rm.epsilonMax !== epsMax || !agrees(rm.epsilon, eps) || !agrees(rm.C, Crem) || !agrees(rm.kappa, kappa) || !agrees(rm.stress, Arem)) return bad("remainder", "the linear curvature term's remainder");
  const vm = root(add(sq(Aw), tau3));
  const own = [
    { id: "thin-ring", value: div(P(Math.max(t, tr)), P(R0)), limit: P(f.rules.thinRing) },
    { id: "small-w0", value: div(P(w0), P(R0)), limit: P(f.rules.smallW0) },
    { id: "linear-elastic", value: vm, limit: m.reversibleLimit.band as V },
  ].map((g) => ({ ...g, status: g.value[1] <= g.limit[0] ? "in" : g.value[0] > g.limit[1] ? "out" : "edge" }));
  if (!Array.isArray(w.gates) || w.gates.length !== 3) return bad("gates", "three gates");
  for (let i = 0; i < 3; i++) {
    const s = w.gates[i], o = own[i]!;
    if (s?.id !== o.id || s.status !== o.status || !agrees(s.value, o.value) || !agrees(s.limit, o.limit)) return bad("gates", `${o.id}: ${o.status}`);
  }
  const inRange = own.every((g) => g.status === "in");
  if (w.stop !== (inRange ? "studied" : "model-out-of-range")) return bad("stop", inRange ? "studied" : "model-out-of-range");
  if (!inRange) {
    if (!allNotProven() || !empty(["contact", "clearance", "history"])) return bad("stop", "out of the model's range: nothing but not proven");
    return { ok: true, stop: "model-out-of-range", status: rows.map((r: any) => r.status), label: null, cyclesPerInput: cyc.cyclesPerInput };
  }

  // Contact: q per cell, arcs, status.
  const c = w.contact, M = f.resolution.contactCells;
  const EI = mul(Ep, div(mul(P(b), mul(P(t), sq(P(t)))), P(12)));
  const Q = div(mul(P(9), mul(EI, P(w0))), sq(R02));
  if (!c || c.cells !== M || !Array.isArray(c.q) || c.q.length !== M) return bad("contact", `${M} cells`);
  const q: V[] = [];
  for (let j = 0; j < M; j++) {
    const cc = cosPiCellC((4 * j) / M, (4 * (j + 1)) / M), v = mul(Q, cc);
    const o: V = !(Q[0] > 0) ? v : [cc[0] >= 0 ? Math.max(0, v[0]) : v[0], cc[1] <= 0 ? Math.min(0, v[1]) : v[1]]; // Q > 0: cos's sign
    if (!agrees(c.q[j], o)) return bad("contact", `cell ${j}: q`);
    q.push(o);
  }
  const runs = (p: (x: V) => boolean) => {
    const outA: number[][] = [];
    for (let j = 0; j < M;) { if (!p(q[j]!)) { j++; continue; } const j0 = j; while (j < M && p(q[j]!)) j++; outA.push([(360 * j0) / M, (360 * j) / M]); }
    return outA;
  };
  const pull = runs((x) => x[1] < 0), push = runs((x) => x[0] >= 0);
  if (!same(c.pullArcs, pull) || !same(c.pushArcs, push)) return bad("arcs", "the pull and push arcs are this file's cells");
  const qAll = q.reduce((h, x) => hullV(h, x));
  const cStatus = q.every((x) => x[0] >= 0) ? "met" : pull.length ? "short" : "not_proven";
  if (rows[0].status !== cStatus || rows[0].limit !== 0 || !agrees(rows[0].value, qAll)) return bad("rows", `contact-holds: ${cStatus}`);

  // The minor axis: naive, and the stored perimeter-conserving bracket.
  const cl = w.clearance;
  if (!cl || !isBand(cl.bInextensible)) return bad("clearance", "no clearance");
  const a = add(P(R0), P(w0)), bNaive = sub(P(R0), P(w0)), target = mul(PIV, P(2 * R0));
  const [blo, bhi] = cl.bInextensible as V;
  const Plo = perimeterC(a, P(blo)), Phi = perimeterC(a, P(bhi));
  if (!(blo > 0 && Plo[1] < target[0])) return bad("perimeter", "the bracket's low end must have a perimeter below 2π·R0");
  if (!(Phi[0] > target[1] || bhi >= bNaive[1])) return bad("perimeter", "the bracket's high end must have a perimeter above 2π·R0, or sit at R0 − w0");
  if (!agrees(cl.bNaive, bNaive) || !agrees(cl.perimeterNaive, perimeterC(a, bNaive)) || !agrees(cl.perimeterTarget, target)
    || !Array.isArray(cl.perimeterAtBracket) || !agrees(cl.perimeterAtBracket[0], Plo) || !agrees(cl.perimeterAtBracket[1], Phi)) return bad("perimeter", "perimeters");
  const tip = sub(z.flexTipRadius, P(R0)), gap = (bm: V) => sub(z.circularTipRadius, add(bm, tip));
  const cIn = gap([blo, bhi]), cNaive = gap(bNaive);
  if (!agrees(cl.inextensible, cIn) || !agrees(cl.naive, cNaive) || !agrees(cl.difference, sub(bNaive, [blo, bhi]))
    || !agrees(cl.engagementMajor, sub(add(a, tip), z.circularTipRadius))) return bad("clearance", "minor-axis gaps");
  const gStatus = cIn[0] >= z.clearance ? "met" : cIn[1] < z.clearance ? "short" : "not_proven";
  if (rows[1].status !== gStatus || rows[1].limit !== z.clearance || !agrees(rows[1].value, cIn)) return bad("rows", `minor-axis-clearance: ${gStatus}`);

  // The signed history at the fixed point.
  const hs = w.history, N = f.resolution.samples;
  if (!hs) return bad("history", "a studied run carries its history");
  const label = cStatus === "met" ? FREE_SHAPE : PRESCRIBED_ONLY;
  if (hs.label !== label) return bad("label", `contact-holds is ${cStatus}: the history is "${label}"`);
  const h = hs.history;
  if (!h || h.cyclesPerUnit !== cyc.cyclesPerUnit) return bad("cycles", `cyclesPerUnit is ${cyc.cyclesPerInput}`);
  if (typeof h.point !== "string" || !h.point.startsWith(`${f.point.id}: outer tooth root`) || typeof h.convention !== "string" || !h.convention.startsWith("signed")) return bad("history", "point and convention");
  if (!Array.isArray(h.samples) || h.samples.length !== N + 1) return bad("history", `${N + 1} samples over one cycle`);
  for (let k = 0; k <= N; k++) if (!agrees(h.samples[k], add(mul(A, cosPiC((2 * k) / N)), pm))) return bad("history", `sample ${k}`);
  const pk = hs.peaks;
  if (!pk || !agrees(pk.max, Aw) || !agrees(pk.min, [-Aw[1], -Aw[0]]) || !agrees(pk.shear, tau) || !agrees(pk.vonMises, vm)
    || !agrees(pk.alternating, Aw) || !agrees(pk.mean, pm) || !agrees(pk.meanEquivalent, root(add(sq(pm), tau3)))) return bad("peaks", "peaks, shear and von Mises");
  return { ok: true, stop: "studied", status: rows.map((r: any) => r.status), label, cyclesPerInput: cyc.cyclesPerInput };
}
