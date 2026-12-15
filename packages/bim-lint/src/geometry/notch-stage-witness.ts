// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for the four-notch-hinge flexure stage (notch-stage.ts, schema `mutiny.elastic-notch-stage/2`).
 *
 * ZERO IMPORTS. Its own interval arithmetic (each result rounded to nearest, then stepped one float outward; cos and
 * sin widened by 8 ulps, since ECMA-262 bounds neither), its own canonical JSON and SHA-256. From the declared
 * fixture and factors alone, with the stored boxes and preconditioners as the only hints, it re-derives:
 *
 *  1. The digests: travel, equilibrium and rows from their declared views (every key named `stored` left out), the
 *     envelope's digest and the stored digest of the whole as written.
 *  2. Each hinge's stiffness: H(ρ) by its own midpoint-plus-remainder quadrature and mean-value form over the ρ band
 *     (the Paros–Weisbord integral, restated); the stored H must hold its own (fault "stiffness"), and it then uses
 *     its own H and k = E·b·t²/(24H) everywhere.
 *  3. The tiling of [0, Fmax] in load cells from 0, each starting where the last stopped; only the last may be a stop.
 *  4. Per cell with a box: Krawczyk with the stored X and Y and its own parameters, K(X) ⊂ int X (fault
 *     "krawczyk"); the stored root enclosure must hold its own ("enclosure"); its own root enclosure at the cell's
 *     end load inside X and strictly inside the next cell's X ("join"); the home state z = 0 inside cell 0's X.
 *  5. Per cell: the pen tip, along-stroke travel, sideways error, hinge rotations, leg forces and the eight face
 *     stresses from its own enclosure; each stored value must hold its own ("enclosure"). The reduced Hessian on the
 *     tangent space (fault "stability" if the stored one does not hold its own), the gates and the reversible limit:
 *     the cell's status must be the first failing check in the solver's order (fault "status").
 *  6. The stress histories: per face, the evidence cells going up then coming down, each stored sample holding its
 *     own SIGNED stress (a rectified history fails here: fault "history").
 *  7. Every row, recomputed from its own values: trace-reach, trace-straightness, return-home, the four material
 *     rows (validity first, no default factor, a finite endurance record never "infinite", Goodman with the
 *     compressive mean clamped and the sub-cycle envelope, Langer), stability. Status and limit must match and the
 *     stored value must hold its own (fault "rows").
 *  8. The return route: start and end both cell 0 at load 0, retraced (fault "return"): a return stitched from two
 *     roots, or from anything but the one certified branch, is refused.
 *
 * Stored enclosures are confirmed within SLACK (2^-40 relative, at least 2^-40 absolute); existence, uniqueness and
 * the joins are decided in its own arithmetic, with no slack.
 *
 * Hair edges. Once a stored enclosure is confirmed to hold the checker's own (own ⊆ loose(stored)), the truth lies in
 * loose(stored), so every status is decided on loose(stored): the cell gates, validity, stability, reach and
 * straightness. The solver decides on the same loose(stored) floats with the same comparisons, so a status at a hair
 * edge re-derives the same and is sound here. Three rows are graded in arithmetic the two sides do not share (the
 * allowable Sy/ny and Goodman's sums): there a witness's met or short must be the checker's own grade, and a witness's
 * not_proven is accepted where the checker's own grade flips within ACCEPT_HAIR (2^-30 relative), wider than the
 * solver's own 2^-34 hair. A weaker claim at a hair edge is accepted; a stronger one never.
 */

type Iv = readonly [number, number];
export type NotchFault = "schema" | "digest" | "fixture" | "stiffness" | "tiling" | "krawczyk" | "enclosure" | "join" | "stability" | "status" | "history" | "rows" | "return";
export type NotchCheck =
  | { readonly ok: true; readonly cells: number; readonly stop: string; readonly status: Readonly<Record<string, string>> }
  | { readonly ok: false; readonly fault: NotchFault; readonly detail: string };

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
const Z: Iv = [0, 0];
const add = (a: Iv, b: Iv) => iv(a[0] + b[0], a[1] + b[1]);
const sub = (a: Iv, b: Iv) => iv(a[0] - b[1], a[1] - b[0]);
const neg = (a: Iv): Iv => [-a[1], -a[0]];
function mul(a: Iv, b: Iv): Iv {
  const p0 = a[0] * b[0], p1 = a[0] * b[1], p2 = a[1] * b[0], p3 = a[1] * b[1];
  return iv(Math.min(p0, p1, p2, p3), Math.max(p0, p1, p2, p3));
}
const sc = (s: number, a: Iv) => mul(pt(s), a);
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
const abs = (a: Iv): Iv => (a[0] >= 0 ? a : a[1] <= 0 ? neg(a) : [0, Math.max(-a[0], a[1])]);
const imax = (a: Iv, b: Iv): Iv => [Math.max(a[0], b[0]), Math.max(a[1], b[1])];
const imin = (a: Iv, b: Iv): Iv => [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
const midOf = (x: Iv) => x[0] / 2 + x[1] / 2;
const inside = (x: Iv, y: Iv) => x[0] <= x[1] && x[0] > y[0] && x[1] < y[1];
function widen8(v: number): Iv { let lo = v, hi = v; for (let i = 0; i < 8; i++) { lo = nextDown(lo); hi = nextUp(hi); } return [lo, hi]; }
function trig(f: (x: number) => number, peak: number, t: Iv): Iv {
  if (!(t[1] - t[0] < 6)) return [-1, 1];
  const a = widen8(f(t[0])), b = widen8(f(t[1]));
  let lo = Math.min(a[0], b[0]), hi = Math.max(a[1], b[1]);
  const slack = 1e-9 * Math.max(1, Math.abs(t[0]), Math.abs(t[1]));
  const hits = (off: number) => { const k = Math.ceil((t[0] - slack - off) / (2 * Math.PI)); return off + 2 * k * Math.PI <= t[1] + slack; };
  if (hits(peak)) hi = 1;
  if (hits(peak + Math.PI)) lo = -1;
  return [Math.max(-1, lo), Math.min(1, hi)];
}
const cos = (t: Iv) => trig(Math.cos, 0, t);
const sin = (t: Iv) => trig(Math.sin, Math.PI / 2, t);
const isIv = (x: unknown): x is Iv => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === "number" && Number.isFinite(v)) && x[0] <= x[1];
const SLACK = 2 ** -40;
const loose = (y: Iv): Iv => [y[0] - SLACK * Math.max(1, Math.abs(y[0])), y[1] + SLACK * Math.max(1, Math.abs(y[1]))];
/** own ⊆ stored up to SLACK; an inverted own is never held. */
const held = (own: Iv, stored: unknown) => isIv(stored) && own[0] <= own[1] && own[0] >= loose(stored)[0] && own[1] <= loose(stored)[1];
const near = (a: number, b: number) => Math.abs(a - b) <= SLACK * Math.max(1, Math.abs(a), Math.abs(b));
/** The checker's tolerance for a witness's not_proven on a row graded in unshared arithmetic (header). */
const ACCEPT_HAIR = 2 ** -30;
const hair = (y: Iv): Iv => [y[0] - ACCEPT_HAIR * Math.max(1, Math.abs(y[0])), y[1] + ACCEPT_HAIR * Math.max(1, Math.abs(y[1]))];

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
export const notchSha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;
const declared = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map(declared);
  if (v !== null && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => k !== "stored").map(([k, x]) => [k, declared(x)]));
  return v;
};

// ---------------------------------------------------------------- the fixture, restated
type C = { band: Iv; source: string };
interface Hinge { id: string; t: C; R: C; b: C; KtBend: C; KtAxial: C }
interface Mat {
  E: C; nu: C; Sy: C; Sut: C; density: C; reversibleLimit?: C;
  endurance: { kind: "knee"; Se: C } | { kind: "finite"; Sf: C; cycles: number };
  derating: { kind: "marin"; ka: C; kb: C; kc: C; kd: C; ke: C; Kf: C } | { kind: "component"; source: string };
}
interface Fx { legLength: number; width: number; pen: [number, number]; hinges: Hinge[]; material: Mat; load: { dir: [number, number]; max: number };
  request: { reach: number; straightness: number; returnTol: number }; life: { kind: "infinite" } | { kind: "units"; units: number; miner?: { limit: number; source: string } };
  gates: { rotationMax: { value: number; source: string }; axialRatioMax: { value: number; source: string } } }
type Factors = { ny?: number; nf?: number; nb?: number };
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const cited = (c: unknown, positive = true): c is C => !!c && typeof c === "object" && isIv((c as C).band) && typeof (c as C).source === "string" && (c as C).source.length > 0 && (!positive || (c as C).band[0] > 0);
function fixtureProblem(f: Fx): string | null {
  if (!f || typeof f !== "object") return "no fixture";
  if (!(fin(f.legLength) && f.legLength > 0 && fin(f.width) && f.width > 0)) return "geometry";
  if (!(Array.isArray(f.pen) && f.pen.length === 2 && f.pen.every(fin))) return "pen";
  if (!(Array.isArray(f.hinges) && f.hinges.length === 4 && f.hinges.every((h, i) => h && h.id === "ABCD"[i]))) return "hinges";
  for (const h of f.hinges) if (![h.t, h.R, h.b, h.KtBend, h.KtAxial].every((c) => cited(c)) || !(h.KtBend.band[0] >= 1 && h.KtAxial.band[0] >= 1)) return `hinge ${h.id}`;
  if (!f.material || !cited(f.material.E)) return "E";
  const d = f.load?.dir;
  if (!(Array.isArray(d) && d.length === 2 && d.every(fin) && Math.abs(d[0] * d[0] + d[1] * d[1] - 1) < 1e-12 && fin(f.load.max) && f.load.max > 0)) return "load";
  const q = f.request;
  if (!q || !(fin(q.reach) && q.reach > 0 && fin(q.straightness) && q.straightness >= 0 && fin(q.returnTol) && q.returnTol >= 0)) return "request";
  const g = f.gates, decl = (x: { value: number; source: string } | undefined) => !!x && fin(x.value) && x.value > 0 && typeof x.source === "string" && x.source.length > 0;
  if (!g || !decl(g.rotationMax) || !decl(g.axialRatioMax) || !(g.axialRatioMax.value <= 1)) return "declared gates (never defaulted)";
  return null;
}
/** The cited t/R range and model error (Yong, Lu & Handley, Precision Engineering 32 (2008) §3.1), restated. */
const GATES = { tOverRMin: 0.05, tOverRMax: 0.15 };
const PW_ERROR: Iv = [div(pt(1), pt(1.05))[0], div(pt(1), pt(0.95))[1]];
const PW_STEP = 1 / 512;

// ---------------------------------------------------------------- Paros–Weisbord, restated
function g0(s: Iv, r: Iv): Iv {
  const s2 = sqr(s), D = add(pt(1), mul(add(pt(1), sc(4, r)), s2));
  return div(mul(sc(2, r), sub(pt(1), sqr(s2))), mul(sqr(D), D));
}
function g2(s: Iv, r: Iv): Iv {
  const c = add(pt(1), sc(4, r)), s2 = sqr(s), D = add(pt(1), mul(c, s2)), iD = div(pt(1), D);
  const N = mul(sc(2, r), sub(pt(1), sqr(s2))), N1 = sc(-8, mul(r, mul(s2, s))), N2 = sc(-24, mul(r, s2)), D1 = sc(2, mul(c, s)), D2 = sc(2, c);
  const iD3 = mul(sqr(iD), iD), iD4 = mul(iD3, iD), iD5 = mul(iD4, iD);
  return add(add(mul(N2, iD3), sc(2, mul(N1, sc(-3, mul(iD4, D1))))), mul(N, sub(sc(12, mul(iD5, sqr(D1))), sc(3, mul(iD4, D2)))));
}
function gr(s: Iv, r: Iv): Iv {
  const s2 = sqr(s), D = add(pt(1), mul(add(pt(1), sc(4, r)), s2));
  return div(mul(sc(2, sub(pt(1), sqr(s2))), sub(add(pt(1), s2), sc(8, mul(r, s2)))), sqr(sqr(D)));
}
function ownH(rho: Iv): Iv {
  const s0 = 1 / Math.sqrt(1 + 4 * rho[0]), nodes = [0];
  while (nodes[nodes.length - 1]! < 1) { const s = nodes[nodes.length - 1]!; nodes.push(Math.min(1, s + PW_STEP * (s + s0))); }
  const rm = midOf(rho), r = pt(rm);
  let at: Iv = Z, slope: Iv = Z;
  for (let i = 0; i + 1 < nodes.length; i++) {
    const a = nodes[i]!, b = nodes[i + 1]!, w = sub(pt(b), pt(a)), m = mul(pt(0.5), add(pt(a), pt(b)));
    at = add(at, add(mul(w, g0(m, r)), mul(div(mul(sqr(w), w), pt(24)), g2([a, b], r))));
    slope = add(slope, mul(w, gr([a, b], rho)));
  }
  return add(at, mul(slope, sub(rho, r)));
}

// ---------------------------------------------------------------- the stage, restated
interface HP { H: Iv; k: Iv; t: Iv; b: Iv; KtB: Iv; KtA: Iv; cap: Iv }
interface M { L: number; W: number; px: number; py: number; d: [number, number]; E: Iv; h: HP[] }
const rotations = (z: readonly Iv[]): Iv[] => [neg(z[0]!), add(z[0]!, z[2]!), neg(add(z[1]!, z[2]!)), z[1]!];
function residual(m: M, z: readonly Iv[], F: Iv): Iv[] {
  const [p1, p2, ps, lx, ly] = z as [Iv, Iv, Iv, Iv, Iv];
  const [kA, kB, kC, kD] = m.h.map((h) => h.k) as [Iv, Iv, Iv, Iv];
  const [dA, dB, dC, dD] = rotations(z) as [Iv, Iv, Iv, Iv];
  const c1 = cos(p1), s1 = sin(p1), c2 = cos(p2), s2 = sin(p2), cp = cos(ps), sp = sin(ps), L = pt(m.L), W = pt(m.W);
  const Ppx = sub(sc(-m.px, sp), sc(m.py, cp)), Ppy = sub(sc(m.px, cp), sc(m.py, sp));
  const w1 = mul(F, mul(L, sub(sc(m.d[0], c1), sc(m.d[1], s1)))), w3 = mul(F, add(sc(m.d[0], Ppx), sc(m.d[1], Ppy)));
  return [
    add(sub(add(neg(mul(kA, dA)), mul(kB, dB)), w1), sub(mul(lx, mul(L, c1)), mul(ly, mul(L, s1)))),
    add(add(neg(mul(kC, dC)), mul(kD, dD)), add(neg(mul(lx, mul(L, c2))), mul(ly, mul(L, s2)))),
    add(sub(sub(mul(kB, dB), mul(kC, dC)), w3), add(neg(mul(lx, mul(W, sp))), mul(ly, mul(W, cp)))),
    sub(add(mul(L, s1), mul(W, sub(cp, pt(1)))), mul(L, s2)),
    sub(add(mul(L, c1), mul(W, sp)), mul(L, c2)),
  ];
}
function lagr(m: M, z: readonly Iv[], F: Iv) {
  const [p1, p2, ps, lx, ly] = z as [Iv, Iv, Iv, Iv, Iv];
  const [kA, kB, kC, kD] = m.h.map((h) => h.k) as [Iv, Iv, Iv, Iv];
  const c1 = cos(p1), s1 = sin(p1), c2 = cos(p2), s2 = sin(p2), cp = cos(ps), sp = sin(ps), L = pt(m.L), W = pt(m.W);
  const springs: Iv[][] = [[add(kA, kB), Z, kB], [Z, add(kC, kD), kC], [kB, kC, add(kB, kC)]];
  const H = springs.map((r) => r.slice());
  H[0]![0] = add(add(H[0]![0]!, mul(F, mul(L, add(sc(m.d[0], s1), sc(m.d[1], c1))))), neg(mul(L, add(mul(lx, s1), mul(ly, c1)))));
  H[1]![1] = add(H[1]![1]!, mul(L, add(mul(lx, s2), mul(ly, c2))));
  H[2]![2] = add(add(H[2]![2]!, mul(F, add(sc(m.d[0], sub(sc(m.px, cp), sc(m.py, sp))), sc(m.d[1], add(sc(m.px, sp), sc(m.py, cp)))))), neg(mul(W, add(mul(lx, cp), mul(ly, sp)))));
  const Jg = [[mul(L, c1), neg(mul(L, c2)), neg(mul(W, sp))], [neg(mul(L, s1)), mul(L, s2), mul(W, cp)]];
  return { H, Jg, springs };
}
function jac(m: M, z: readonly Iv[], F: Iv): Iv[][] {
  const { H, Jg } = lagr(m, z, F);
  return [0, 1, 2].map((i) => [H[i]![0]!, H[i]![1]!, H[i]![2]!, Jg[0]![i]!, Jg[1]![i]!]).concat([[...Jg[0]!, Z, Z], [...Jg[1]!, Z, Z]]);
}
function quad(A: Iv[][], v: readonly Iv[]): Iv {
  let s: Iv = Z;
  for (let i = 0; i < v.length; i++) for (let j = 0; j < v.length; j++) s = add(s, mul(mul(v[i]!, A[i]![j]!), v[j]!));
  return s;
}
function reduced(m: M, z: readonly Iv[], F: Iv): { hess: Iv; ratio: Iv } {
  const { H, Jg, springs } = lagr(m, z, F), a = Jg[0]!, b = Jg[1]!;
  const t = [sub(mul(a[1]!, b[2]!), mul(a[2]!, b[1]!)), sub(mul(a[2]!, b[0]!), mul(a[0]!, b[2]!)), sub(mul(a[0]!, b[1]!), mul(a[1]!, b[0]!))];
  const hess = quad(H, t);
  return { hess, ratio: div(hess, quad(springs, t)) };
}
function kraw(m: M, X: readonly Iv[], Y: readonly (readonly number[])[], F: Iv): Iv[] {
  const mid = X.map(midOf), r = residual(m, mid.map(pt), F), J = jac(m, X, F), K: Iv[] = [];
  for (let i = 0; i < 5; i++) {
    let v = pt(mid[i]!);
    for (let j = 0; j < 5; j++) v = sub(v, sc(Y[i]![j]!, r[j]!));
    for (let k = 0; k < 5; k++) {
      let c = pt(i === k ? 1 : 0);
      for (let j = 0; j < 5; j++) c = sub(c, sc(Y[i]![j]!, J[j]![k]!));
      v = add(v, mul(c, sub(X[k]!, pt(mid[k]!))));
    }
    K.push(v);
  }
  return K;
}
function values(m: M, K: readonly Iv[], end: readonly Iv[], F: Iv) {
  const tipOf = (z: readonly Iv[]): [Iv, Iv] => {
    const c1 = cos(z[0]!), s1 = sin(z[0]!), cp = cos(z[2]!), sp = sin(z[2]!);
    return [add(sc(m.L, s1), sub(sc(m.px, cp), sc(m.py, sp))), add(sc(m.L, c1), add(sc(m.px, sp), sc(m.py, cp)))];
  };
  const home: [Iv, Iv] = [pt(m.px), add(pt(m.L), pt(m.py))], [ux, uy] = m.d;
  const rel = (p: [Iv, Iv]): [Iv, Iv] => [sub(p[0], home[0]), sub(p[1], home[1])];
  const along = (p: [Iv, Iv]) => { const q = rel(p); return add(sc(ux, q[0]), sc(uy, q[1])); };
  const side = (p: [Iv, Iv]) => { const q = rel(p); return add(sc(-uy, q[0]), sc(ux, q[1])); };
  const tip = tipOf(K), rot = rotations(K);
  const N2 = add(mul(K[3]!, sin(K[1]!)), mul(K[4]!, cos(K[1]!)));
  const N1 = add(mul(sub(sc(ux, F), K[3]!), sin(K[0]!)), mul(sub(sc(uy, F), K[4]!), cos(K[0]!)));
  const ax = [N1, N1, N2, N2], stress: Iv[] = [];
  m.h.forEach((h, i) => {
    const bend = mul(mul(h.KtB, m.E), div(rot[i]!, sc(4, h.H))), a = mul(h.KtA, div(ax[i]!, mul(h.b, h.t)));
    stress.push(add(bend, a), add(neg(bend), a));
  });
  return { tip, along: along(tip), alongEnd: along(tipOf(end)), error: sc(1000, side(tip)), rot, axial: [N1, N2], stress };
}

// ---------------------------------------------------------------- the material rows, restated
type Row = { id: string; status: string; value: Iv; limit: number; allow?: Iv; edge?: boolean };
const gradeOwn = (v: Iv, a: Iv) => (v[1] <= a[0] ? "met" : v[0] > a[1] ? "short" : "not_proven");
const factorOk = (x: unknown) => fin(x) && x >= 1;
function materialProblem(m: Mat): boolean {
  if (!m || !(["E", "Sy", "Sut", "density"] as const).every((k) => cited(m[k]))) return true;
  if (!cited(m.nu, false) || !(m.nu.band[0] >= 0 && m.nu.band[1] < 0.5) || !(m.Sut.band[1] >= m.Sy.band[0])) return true;
  const e = m.endurance;
  if (!e || (e.kind === "knee" ? !cited(e.Se) : e.kind === "finite" ? !(cited(e.Sf) && fin(e.cycles) && e.cycles >= 1) : true)) return true;
  const d = m.derating;
  if (!d) return true;
  if (d.kind === "marin") return !(["ka", "kb", "kc", "kd", "ke", "Kf"] as const).every((k) => cited(d[k])) || !(d.Kf.band[0] >= 1);
  return d.kind !== "component" || !(typeof d.source === "string" && d.source.length > 0);
}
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
function materialOwn(f: Fx, fac: Factors, peak: Iv, hist: readonly (readonly Iv[])[]): Row[] {
  const m = f.material;
  const rl = m.reversibleLimit;
  const validity: Row = cited(rl) ? { id: "model-validity", status: gradeOwn(peak, rl.band), value: peak, limit: rl.band[0] } : { id: "model-validity", status: "not_proven", value: peak, limit: 0 };
  const np = (id: string, value: Iv = Z): Row => ({ id, status: "not_proven", value, limit: 0 });
  if (materialProblem(m)) return [validity, np("design-margin-yield"), np("first-cycle-yield"), np("fatigue")];
  if (validity.status !== "met") return [validity, np("design-margin-yield", peak), np("first-cycle-yield"), np("fatigue")];
  const out: Row[] = [validity];
  const ny = fac.ny, nf = fac.nf;
  out.push(factorOk(ny) ? (() => { const a = div(m.Sy.band, pt(ny!)); return { id: "design-margin-yield", status: gradeOwn(peak, a), value: peak, limit: a[0], allow: a }; })() : np("design-margin-yield", peak));
  const cyc = hist.filter((s) => s.length > 0).map((s) => {
    let mx = s[0]!, mn = s[0]!;
    for (const x of s) { mx = imax(mx, x); mn = imin(mn, x); }
    const a = mul(pt(0.5), sub(mx, mn));
    return { mx, mn, mean: mul(pt(0.5), add(mx, mn)), amp: [Math.max(0, a[0]), Math.max(0, a[1])] as Iv, turns: turns(s), s };
  });
  if (factorOk(ny) && cyc.length) {
    let w: Iv = Z; for (const c of cyc) w = imax(w, imax(abs(c.mx), abs(c.mn)));
    const a = div(m.Sy.band, pt(ny!));
    out.push({ id: "first-cycle-yield", status: gradeOwn(w, a), value: w, limit: a[0], allow: a });
  } else out.push(np("first-cycle-yield"));
  const life = f.life;
  const lifeOk = life && (life.kind === "infinite" || (life.kind === "units" && fin(life.units) && life.units > 0));
  if (!factorOk(nf) || !lifeOk || !cyc.length) { out.push(np("fatigue")); return out; }
  const e = m.endurance, d = m.derating;
  let Se: Iv = e.kind === "knee" ? e.Se.band : e.Sf.band;
  if (d.kind === "marin") { for (const k of [d.ka, d.kb, d.kc, d.kd, d.ke]) Se = mul(Se, k.band); Se = div(Se, d.Kf.band); }
  let w: Iv = Z;
  for (const c of cyc) {
    const goodman = mul(pt(nf!), add(div(c.amp, Se), div([Math.max(0, c.mean[0]), Math.max(0, c.mean[1])], m.Sut.band)));
    const env = mul(pt(nf!), div([Math.max(0, c.mx[0]), Math.max(0, c.mx[1])], m.Sut.band));
    w = imax(w, imax(goodman, env));
  }
  if (e.kind === "finite") {
    if (life.kind === "infinite") { out.push(np("fatigue")); return out; }
    if (cyc.some((c) => c.turns > 2)) {
      // Rainflow and Miner (elastic-rows.ts, restated): the worst cycle is the main one; the worst count is maxTurns/2.
      const mr = life.miner;
      if (!mr || !(fin(mr.limit) && mr.limit > 0) || !(typeof mr.source === "string" && mr.source.length > 0) || !(Se[1] < m.Sut.band[0])) { out.push(np("fatigue")); return out; }
      const per = Math.max(...cyc.map((c) => (c.turns > 2 ? maxTurns(c.s) / 2 : 1)));
      const D = div(pt(per * life.units), pt(e.cycles)), floor = div(pt(life.units), pt(e.cycles)), g = gradeOwn(w, [1, 1]);
      const status = g === "met" ? (D[1] <= mr.limit ? "met" : "not_proven") : g === "short" ? (floor[0] >= mr.limit ? "short" : "not_proven") : "not_proven";
      const edge = Math.abs(D[1] - mr.limit) <= ACCEPT_HAIR * Math.max(1, mr.limit) || Math.abs(floor[0] - mr.limit) <= ACCEPT_HAIR * Math.max(1, mr.limit);
      out.push({ id: "fatigue", status, value: w, limit: 1, allow: [1, 1], edge });
      return out;
    }
    if (life.units * 1 > e.cycles) { out.push(np("fatigue")); return out; }
  }
  out.push({ id: "fatigue", status: gradeOwn(w, [1, 1]), value: w, limit: 1, allow: [1, 1] });
  return out;
}
/** The most turning points a sequence inside the enclosures can have (elastic-rows.ts maxTurns, restated). */
function maxTurns(samples: readonly Iv[]): number {
  const n = samples.length;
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
          const x = samples[(i - 1) % n]![a]!, y = samples[i % n]![b]!, d = y > x ? 1 : y < x ? 0 : di, t = cur + (d !== di ? 1 : 0);
          if (t > g[b]![d]!) g[b]![d] = t;
        }
      }
      f = g;
    }
    for (let di = 0; di < 2; di++) { const t = f[e0]![di]! + (di !== d0 ? 1 : 0); if (t > best) best = t; }
  }
  return best;
}

// ---------------------------------------------------------------- the check
const STATUSES = ["certified", "unresolved", "out-of-range", "model-validity", "unstable", "stability-unresolved"];
const ROW_IDS = ["trace-reach", "trace-straightness", "return-home", "model-validity", "design-margin-yield", "first-cycle-yield", "fatigue", "stability"];
type W = Record<string, any>;

export function checkNotchStageWitness(w: W): NotchCheck {
  const fail = (fault: NotchFault, detail: string): NotchCheck => ({ ok: false, fault, detail });
  if (!w || w.schema !== "mutiny.elastic-notch-stage/2" || w.kind !== "notch-stage") return fail("schema", "not a notch-stage witness");
  // 1. digests
  {
    const { travelDigest, equilibriumDigest, rowsDigest, digest, storedDigest, ...body } = w;
    const td = notchSha(declared(body.travel)), ed = notchSha(declared(body.equilibrium)), rd = notchSha(declared({ rows: body.rows, stress: body.stress }));
    if (td !== travelDigest || ed !== equilibriumDigest || rd !== rowsDigest) return fail("digest", "a part digest does not match its declared view");
    if (notchSha({ schema: body.schema, kind: body.kind, fixture: body.fixture, factors: body.factors, assumes: body.assumes, travelDigest, equilibriumDigest, rowsDigest }) !== digest) return fail("digest", "envelope digest");
    if (notchSha({ ...body, travelDigest, equilibriumDigest, rowsDigest }) !== storedDigest) return fail("digest", "stored digest");
  }
  const f = w.fixture as Fx, fac = (w.factors ?? {}) as Factors;
  const fp = fixtureProblem(f);
  if (fp) return fail("fixture", fp);
  const travel = w.travel, eq = w.equilibrium, rowsW = w.rows;
  if (!travel || !eq || !Array.isArray(travel.cells) || !Array.isArray(eq.cells) || !Array.isArray(eq.hinges) || !Array.isArray(rowsW)) return fail("schema", "parts missing");
  // 8. the return route (declared: checked before anything else reads it)
  const rr = travel.returnRoute;
  if (!rr || rr.via !== "retrace" || rr.start?.cell !== 0 || rr.end?.cell !== 0 || rr.start?.load !== 0 || rr.end?.load !== 0 || Object.keys(rr).length !== 3)
    return fail("return", "the return must start and end in cell 0's uniqueness box at load 0, on the one retraced branch");
  if (rowsW.length !== ROW_IDS.length || !rowsW.every((r: W, i: number) => r?.id === ROW_IDS[i])) return fail("rows", "the row list");
  const E = f.material.E.band;
  // fixture out of range: no cells, every row not proven.
  const outOfRange = f.hinges.some((h) => { const tr = div(h.t.band, h.R.band); return !(tr[0] >= GATES.tOverRMin && tr[1] < GATES.tOverRMax); });
  if (outOfRange) {
    if (travel.stop !== "out-of-range" || travel.cells.length || eq.cells.length || !rowsW.every((r: W) => r.status === "not_proven")) return fail("rows", "a hinge outside the cited t/R range proves nothing");
    return { ok: true, cells: 0, stop: "out-of-range", status: Object.fromEntries(rowsW.map((r: W) => [r.id, r.status])) };
  }
  // 2. stiffness
  const hs: HP[] = [];
  for (let i = 0; i < 4; i++) {
    const h = f.hinges[i]!, st = eq.hinges[i];
    if (st?.id !== h.id) return fail("stiffness", `hinge ${i}`);
    const H = mul(ownH(div(h.R.band, h.t.band)), PW_ERROR);
    if (!held(H, st.stored?.H)) return fail("stiffness", `hinge ${h.id}: stored H does not hold the Paros–Weisbord enclosure`);
    const k = div(mul(mul(E, h.b.band), sqr(h.t.band)), sc(24, H));
    if (!held(k, st.stored?.k)) return fail("stiffness", `hinge ${h.id}: stored k`);
    const cap = sc(f.gates.axialRatioMax.value, div(k, sc(2, h.R.band)));
    if (!held(cap, st.stored?.cap)) return fail("stiffness", `hinge ${h.id}: stored axial cap`);
    hs.push({ H, k, t: h.t.band, b: h.b.band, KtB: h.KtBend.band, KtA: h.KtAxial.band, cap: loose(st.stored.cap) });
  }
  const m: M = { L: f.legLength, W: f.width, px: f.pen[0], py: f.pen[1], d: f.load.dir, E, h: hs };
  // 3. tiling
  const cells = eq.cells as W[];
  if (cells.length !== travel.cells.length || !cells.every((c, i) => c.from === travel.cells[i].from && c.to === travel.cells[i].to && c.status === travel.cells[i].status && Object.keys(travel.cells[i]).length === 3)) return fail("tiling", "travel and equilibrium cells differ");
  if (!cells.length || cells[0]!.from !== 0) return fail("tiling", "the cells must start at load 0");
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i]!;
    if (!(fin(c.from) && fin(c.to) && c.from < c.to && c.to <= f.load.max) || !STATUSES.includes(c.status)) return fail("tiling", `cell ${i}`);
    if (i > 0 && c.from !== cells[i - 1]!.to) return fail("tiling", `gap before cell ${i}`);
    if (c.status !== "certified" && i !== cells.length - 1) return fail("tiling", `a stop (cell ${i}) must be the last cell`);
  }
  const last = cells[cells.length - 1]!;
  const stop = last.status !== "certified" ? last.status : last.to === f.load.max ? "complete" : "unresolved";
  if (travel.stop !== stop) return fail("tiling", `stop is ${stop}, not ${travel.stop}`);
  // 4–5. cells
  const own: ({ v: ReturnType<typeof values>; hess: Iv; ratio: Iv } | null)[] = [];
  let prevEnd: Iv[] | null = null;
  const rl = cited(f.material.reversibleLimit) ? f.material.reversibleLimit.band : null;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i]!, s = c.stored;
    if (c.status === "unresolved") { if (s !== undefined) return fail("tiling", "an unresolved cell stores no proof"); own.push(null); continue; }
    if (!s || !Array.isArray(s.X) || s.X.length !== 5 || !s.X.every(isIv) || !Array.isArray(s.Y) || s.Y.length !== 5 || !s.Y.every((r: unknown) => Array.isArray(r) && r.length === 5 && r.every(fin))) return fail("krawczyk", `cell ${i}: no box`);
    const X = s.X as Iv[], F: Iv = [c.from, c.to];
    const K = kraw(m, X, s.Y, F);
    if (!K.every((k, j) => inside(k, X[j]!))) return fail("krawczyk", `cell ${i}: K(X) ⊄ int X`);
    if (!K.every((k, j) => held(k, s.K?.[j]))) return fail("enclosure", `cell ${i}: stored root enclosure`);
    const end = kraw(m, X, s.Y, pt(c.to));
    if (!end.every((k, j) => inside(k, X[j]!)) || !end.every((k, j) => held(k, s.end?.[j]))) return fail("join", `cell ${i}: end enclosure`);
    if (i === 0 && !X.every((x) => x[0] < 0 && 0 < x[1])) return fail("join", "home (z = 0) is not in cell 0's box");
    if (prevEnd && !prevEnd.every((e, j) => inside(e, X[j]!))) return fail("join", `cell ${i - 1}'s end is not strictly inside cell ${i}'s box`);
    prevEnd = end;
    const v = values(m, K, end, F), red = reduced(m, K, F);
    const pairs: [Iv, unknown][] = [[v.tip[0], s.tip?.[0]], [v.tip[1], s.tip?.[1]], [v.along, s.along], [v.alongEnd, s.alongEnd], [v.error, s.error],
      ...v.rot.map((r, j): [Iv, unknown] => [r, s.rot?.[j]]), ...v.axial.map((r, j): [Iv, unknown] => [r, s.axial?.[j]]), ...v.stress.map((r, j): [Iv, unknown] => [r, s.stress?.[j]])];
    if (!pairs.every(([o, st]) => held(o, st))) return fail("enclosure", `cell ${i}: a stored value does not hold the checker's own`);
    if (!held(red.hess, s.hess) || !held(red.ratio, s.ratio)) return fail("stability", `cell ${i}: the stored reduced Hessian does not hold the checker's own`);
    // status: the first failing check, in the solver's order, on loose(stored) (the hair-edge rule, header)
    const rotS = (s.rot as Iv[]).map(loose), axS = (s.axial as Iv[]).map(loose), stS = (s.stress as Iv[]).map(loose), hS = loose(s.hess);
    let want = "certified";
    if (rotS.some((r) => abs(r)[1] > f.gates.rotationMax.value)) want = "out-of-range";
    else if ([0, 1, 2, 3].some((j) => { const N = axS[j < 2 ? 0 : 1]!; return Math.max(0, -N[0]) > hs[j]!.cap[0]; })) want = "out-of-range";
    else if (rl && stS.some((x) => abs(x)[1] > rl[0])) want = "model-validity";
    else if (!(hS[0] > 0)) want = hS[1] < 0 ? "unstable" : "stability-unresolved";
    if (want !== c.status) return fail("status", `cell ${i}: own checks say ${want}, the witness says ${c.status}`);
    own.push({ v, hess: red.hess, ratio: red.ratio });
  }
  // 6. histories
  const ev = cells.map((c, i) => ({ c, o: own[i] })).filter((x) => x.o && (x.c.status === "certified" || x.c.status === "model-validity"));
  const hist: Iv[][] = [];
  const H = w.stress?.stored?.histories;
  if (!Array.isArray(H) || H.length !== 8) return fail("history", "eight face histories");
  for (let j = 0; j < 8; j++) {
    const up = ev.map((x) => x.o!.v.stress[j]!), want = [...up, ...up.slice().reverse()], h = H[j];
    if (h?.point !== ["A+", "A-", "B+", "B-", "C+", "C-", "D+", "D-"][j] || h.cyclesPerUnit !== 1 || !Array.isArray(h.samples) || h.samples.length !== want.length) return fail("history", `face ${j}`);
    if (!want.every((x, k) => held(x, h.samples[k]))) return fail("history", `face ${h.point}: a stored sample does not hold the signed stress`);
    hist.push((h.samples as Iv[]).map(loose));
  }
  // 7. rows
  const complete = stop === "complete", q = f.request;
  // Reach and straightness on loose(stored), each stored value already confirmed to hold the checker's own.
  const good = cells.filter((c) => c.status === "certified").map((c) => ({ alongEnd: loose(c.stored.alongEnd), error: abs(loose(c.stored.error)) }));
  const ownRows: Row[] = [];
  {
    const lastA = good.length ? good[good.length - 1]!.alongEnd : null, hit = good.find((x) => x.alongEnd[0] >= q.reach);
    ownRows.push(complete && lastA && lastA[0] >= q.reach ? { id: "trace-reach", status: "met", value: lastA, limit: q.reach }
      : complete && lastA && lastA[1] < q.reach ? { id: "trace-reach", status: "short", value: lastA, limit: q.reach }
      : hit ? { id: "trace-reach", status: "met", value: hit.alongEnd, limit: q.reach }
      : { id: "trace-reach", status: "not_proven", value: lastA ?? Z, limit: q.reach });
  }
  {
    let worst: Iv = Z;
    for (const x of good) worst = imax(worst, x.error);
    const wit = good.find((x) => x.error[0] > q.straightness);
    ownRows.push(wit ? { id: "trace-straightness", status: "short", value: wit.error, limit: q.straightness }
      : complete && worst[1] <= q.straightness ? { id: "trace-straightness", status: "met", value: worst, limit: q.straightness }
      : { id: "trace-straightness", status: "not_proven", value: worst, limit: q.straightness });
  }
  let peak: Iv = Z;
  for (const s of hist) for (const x of s) peak = imax(peak, abs(x));
  let mat = materialOwn(f, fac, peak, hist);
  if (!complete) mat = mat.map((r) => (r.status === "met" ? { ...r, status: "not_proven" } : r));
  ownRows.push({ id: "return-home", status: complete && mat[0]!.status === "met" ? "met" : "not_proven", value: Z, limit: q.returnTol });
  ownRows.push(...mat);
  {
    let r: Iv = [Infinity, Infinity];
    cells.forEach((c, i) => { if (own[i] && (c.status === "certified" || c.status === "unstable" || c.status === "stability-unresolved")) r = imin(r, own[i]!.ratio); });
    if (!Number.isFinite(r[0])) r = Z;
    const bad = cells.findIndex((c) => c.status === "unstable");
    ownRows.push(bad >= 0 ? { id: "stability", status: "short", value: own[bad]!.ratio, limit: 0 } : { id: "stability", status: complete ? "met" : "not_proven", value: r, limit: 0 });
  }
  for (let i = 0; i < ROW_IDS.length; i++) {
    const o = ownRows[i]!, s = rowsW[i];
    // A witness's not_proven where the own grade, graded in unshared arithmetic, flips within the hair (header).
    const hairEdge = s.status === "not_proven" && o.allow !== undefined && (o.status === "met" || o.status === "short") && (o.edge === true || gradeOwn(hair(o.value), hair(o.allow)) === "not_proven");
    if (s.status !== o.status && !hairEdge) return fail("rows", `${o.id}: own status ${o.status}, witness ${s.status}`);
    if (!fin(s.limit) || !near(s.limit, o.limit)) return fail("rows", `${o.id}: limit`);
    if (!held(o.value, s.stored?.value)) return fail("rows", `${o.id}: the stored value does not hold the checker's own`);
  }
  // The statuses as confirmed: the witness's own, each equal to the checker's grade or a not_proven at a hair edge.
  return { ok: true, cells: cells.length, stop, status: Object.fromEntries(rowsW.map((r: W) => [r.id, r.status])) };
}
