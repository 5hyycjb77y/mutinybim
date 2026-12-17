// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for a rotating-chain paving witness (`mutiny.pave-chain/1`, kind "rotating-chain";
 * pave-chain.ts makes them).
 *
 * ZERO IMPORTS. Its own canonical JSON and SHA-256, its own outward-rounded interval arithmetic, its own cos and sin
 * (Taylor enclosures from + − × ÷ after reducing by an interval π/2; no Math.sin), its own forward kinematics.
 *
 *  0. Envelope: schema and kind.
 *  1. Digests: inputsDigest over the declared inputs, digest over the whole witness without itself. Every number
 *     in a witness is declared or an integer or an axis the solver formed with + − × ÷ alone: the same on every engine.
 *  2. Stale: given the receiving fixture (the scene as it stands now), its digest must be inputsDigest.
 *  3. Inputs: one to three joints (R, P or L, parents earlier), one root count per driver, the finest level, convex
 *     pieces and obstacles.
 *  4. Coverage: every key [L, i…] lies in the grid at a level ≤ maxLevel; no key repeats and none has an ancestor
 *     among the keys (one hash lookup per level); the cells' volumes, in finest cells, sum exactly to the box's.
 *  5. Each cell, re-derived from its key: the frames over the cell's driver box, each piece's vertex boxes; clear holds
 *     one axis per (piece, obstacle) that keeps them strictly apart; blocked holds a body point strictly inside its
 *     obstacle at every setting in the cell; undecided sits at the finest level.
 *  6. Counts and the envelope row are re-derived and must equal the stated ones.
 */

type Iv = readonly [number, number];
type P2 = readonly [number, number];
export type PaveChainFault = "schema" | "digest" | "inputs-digest" | "stale" | "inputs" | "key" | "overlap" | "coverage" | "separator" | "contact" | "refine" | "count" | "row";
export type PaveChainCheck =
  | { readonly status: "ok"; readonly verdict: "clear" | "blocked" | "not_proven"; readonly cells: number;
      readonly count: { readonly clear: number; readonly blocked: number; readonly undecided: number };
      /** Share of the driver box's volume in cells this reader proved clear / blocked. */
      readonly verified: { readonly clear: number; readonly blocked: number };
      readonly row: "met" | "short" | "not_proven" | null }
  | { readonly status: "rejected"; readonly reason: PaveChainFault; readonly cell?: number; readonly detail?: string };

// --- own canonical JSON + SHA-256 --------------------------------------------------------------------------------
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
/** "sha256:" + hex of the canonical JSON (keys sorted, undefined dropped), as bim-kernel's canonicalJson. */
export const paveChainSha = (v: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(v)))}`;
const canon = (v: unknown) => JSON.stringify(sortKeys(v));
function allFinite(v: unknown): boolean {
  if (typeof v === "number") return Number.isFinite(v);
  if (Array.isArray(v)) return v.every(allFinite);
  if (v && typeof v === "object") return Object.values(v).every(allFinite);
  return true;
}

// --- own interval arithmetic ---------------------------------------------------------------------------------------
const EPS = 2.220446049250313e-16, TINY = 5e-324;
const up = (x: number) => (x === -Infinity ? -Number.MAX_VALUE : x + (Math.abs(x) * EPS + TINY));
const down = (x: number) => -up(-x);
const iv = (lo: number, hi: number): Iv => [down(lo), up(hi)];
const P = (x: number): Iv => [x, x];
const add = (x: Iv, y: Iv) => iv(x[0] + y[0], x[1] + y[1]);
const sub = (x: Iv, y: Iv) => iv(x[0] - y[1], x[1] - y[0]);
function mul(x: Iv, y: Iv): Iv {
  const a = x[0] * y[0], b = x[0] * y[1], c = x[1] * y[0], d = x[1] * y[1];
  return iv(Math.min(a, b, c, d), Math.max(a, b, c, d));
}
function sq(x: Iv): Iv {
  const a = x[0] * x[0], b = x[1] * x[1];
  return iv(x[0] <= 0 && x[1] >= 0 ? 0 : Math.min(a, b), Math.max(a, b));
}
const divN = (x: Iv, n: number): Iv => iv(x[0] / n, x[1] / n);
const apart = (a: Iv, b: Iv) => a[1] < b[0] || b[1] < a[0];
// A cell bound, as pave3.ts writes it: rounded to nearest, then exactly one float outward (bit step).
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function step(x: number, dir: 1 | -1): number {
  if (Number.isNaN(x) || x === dir * Infinity) return x;
  if (x === 0) return dir * Number.MIN_VALUE;
  f64[0] = x; u64[0] = u64[0]! + ((x > 0) === (dir > 0) ? 1n : -1n);
  return f64[0]!;
}
const biv = (lo: number, hi: number): Iv => [step(lo, -1), step(hi, 1)];
function bound(r: P2, N: number, m: number): Iv {
  if (m === 0) return P(r[0]);
  if (m === N) return P(r[1]);
  const t = m / N, w = biv(r[1] - r[0], r[1] - r[0]), tt = biv(t, t);
  const a = w[0] * tt[0], b = w[0] * tt[1], c = w[1] * tt[0], d = w[1] * tt[1], prod = biv(Math.min(a, b, c, d), Math.max(a, b, c, d));
  return biv(r[0] + prod[0], r[0] + prod[1]);
}

// --- own cos and sin -------------------------------------------------------------------------------------------------
const H = 1.5707963267948966, HPI: Iv = [H, up(H)], ONE = P(1);
const DEG: Iv = divN([3.141592653589793, up(3.141592653589793)], 180);
const lim = (x: Iv): Iv => [Math.max(-1, x[0]), Math.min(1, x[1])];
function trigAt(x: Iv): [Iv, Iv] {
  const k = Math.round((x[0] + x[1]) / 2 / H), r = sub(x, mul(P(k), HPI));
  if (!(Math.abs(r[0]) <= 0.8 && Math.abs(r[1]) <= 0.8)) return [[-1, 1], [-1, 1]];
  const r2 = sq(r);
  let s = ONE, c = ONE;
  for (let n = 9; n >= 1; n--) s = sub(ONE, divN(mul(r2, s), 2 * n * (2 * n + 1)));
  for (let n = 10; n >= 1; n--) c = sub(ONE, divN(mul(r2, c), (2 * n - 1) * (2 * n)));
  s = mul(r, s);
  s = [down(s[0] - 1e-21), up(s[1] + 1e-21)]; c = [down(c[0] - 1e-21), up(c[1] + 1e-21)];
  const ng = (v: Iv): Iv => [-v[1], -v[0]], q = ((k % 4) + 4) % 4;
  const [S, C] = q === 0 ? [s, c] : q === 1 ? [c, ng(s)] : q === 2 ? [ng(s), ng(c)] : [ng(c), s];
  return [lim(S), lim(C)];
}
function trigOver(lo: Iv, hi: Iv): [Iv, Iv] {
  if (hi[1] - lo[0] >= 6.2) return [[-1, 1], [-1, 1]];
  const a = trigAt(lo), b = trigAt(hi);
  let S: Iv = [Math.min(a[0][0], b[0][0]), Math.max(a[0][1], b[0][1])], C: Iv = [Math.min(a[1][0], b[1][0]), Math.max(a[1][1], b[1][1])];
  for (let m = Math.floor(lo[0] / HPI[1]) - 1; m <= Math.ceil(hi[1] / HPI[0]) + 1; m++) {
    const p = mul(P(m), HPI);
    if (p[1] < lo[0] || p[0] > hi[1]) continue;
    const q = ((m % 4) + 4) % 4;
    if (q === 0) C = [C[0], 1]; else if (q === 1) S = [S[0], 1]; else if (q === 2) C = [-1, C[1]]; else S = [-1, S[1]];
  }
  return [S, C];
}

// --- shapes ------------------------------------------------------------------------------------------------------------
interface Joint { id: string; kind: string; parent: number; at: P2; dir?: P2; range: P2 }
interface Piece { id: string; joint: number; points: readonly P2[]; w?: P2 }
type Obstacle = { id: string; kind: "polygon"; points: readonly P2[]; w?: P2 } | { id: string; kind: "circle"; center: P2; radius: number; w?: P2 };
interface Fixture { joints: readonly Joint[]; grid: readonly number[]; maxLevel: number; pieces: readonly Piece[]; obstacles: readonly Obstacle[] }
type Cell = { key: readonly number[]; verdict: string; axes?: readonly unknown[]; contact?: readonly number[] };
export interface PaveChainWitnessIn {
  schema: string; kind: string; inputs: Fixture; inputsDigest: string; cells: readonly Cell[];
  request: readonly P2[] | null;
  row: { id: string; requirement: string; status: string; witness: { cells: readonly number[]; covering: number; reason: string } } | null;
  count: { clear: number; blocked: number; undecided: number }; assumes: unknown; digest: string;
}
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isP2 = (v: unknown): v is P2 => Array.isArray(v) && v.length === 2 && v.every(fin);
const isRange = (r: unknown): r is P2 => isP2(r) && r[0] < r[1];
function convex(ps: unknown): boolean {
  if (!Array.isArray(ps) || ps.length < 3 || !ps.every(isP2)) return false;
  let sign = 0;
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]!, b = ps[(i + 1) % ps.length]!, c = ps[(i + 2) % ps.length]!;
    const t = sub(mul(sub(P(b[0]), P(a[0])), sub(P(c[1]), P(b[1]))), mul(sub(P(b[1]), P(a[1])), sub(P(c[0]), P(b[0]))));
    const sg = t[0] > 0 ? 1 : t[1] < 0 ? -1 : 0;
    if (sg === 0 || (sign !== 0 && sg !== sign)) return false;
    sign = sg;
  }
  return true;
}
const MAX_LEVEL = 10, MAX_ROOTS = 4096;
function inputsProblem(f: Fixture): string | null {
  if (!f || typeof f !== "object" || !Array.isArray(f.joints) || !Array.isArray(f.grid) || !Array.isArray(f.pieces) || !Array.isArray(f.obstacles)) return "shape";
  const n = f.joints.length;
  if (!(n >= 1 && n <= 3)) return "one to three joints";
  for (const [j, J] of f.joints.entries()) {
    if (!J || !(J.kind === "R" || J.kind === "P" || J.kind === "L") || !Number.isInteger(J.parent) || J.parent < -1 || J.parent >= j || !isP2(J.at) || !isRange(J.range)) return `joint ${j}`;
    if (J.kind === "P" && !(isP2(J.dir) && (J.dir[0] !== 0 || J.dir[1] !== 0))) return `joint ${j}: slide direction`;
    if (J.kind === "R" && !(J.range[1] - J.range[0] <= 360)) return `joint ${j}: hinge range`;
  }
  if (!(f.grid.length === n && f.grid.every((g) => Number.isInteger(g) && g >= 1) && f.grid.reduce((a, b) => a * b, 1) <= MAX_ROOTS)) return "grid";
  if (!(Number.isInteger(f.maxLevel) && f.maxLevel >= 0 && f.maxLevel <= MAX_LEVEL)) return "maxLevel";
  if (!f.pieces.length) return "pieces";
  for (const p of f.pieces) {
    if (!p || !Number.isInteger(p.joint) || p.joint < 0 || p.joint >= n || !Array.isArray(p.points)) return "piece";
    if (!((p.points.length >= 1 && p.points.length <= 2 && p.points.every(isP2)) || convex(p.points))) return `piece ${p.id}: convex`;
    if (p.w !== undefined && !(isP2(p.w) && p.w[0] <= p.w[1])) return `piece ${p.id}: w`;
  }
  const ids = new Set<string>();
  for (const o of f.obstacles) {
    if (!o || typeof o.id !== "string" || ids.has(o.id)) return "obstacle ids";
    ids.add(o.id);
    const ok = o.kind === "polygon" ? convex(o.points) : o.kind === "circle" ? isP2(o.center) && fin(o.radius) && o.radius > 0 : false;
    if (!ok || (o.w !== undefined && !isRange(o.w))) return `obstacle ${o.id}`;
  }
  return null;
}

// --- own forward kinematics ---------------------------------------------------------------------------------------------
interface Fr { x: Iv; y: Iv; w: Iv; s: Iv; c: Iv }
function framesOf(f: Fixture, key: readonly number[]): { F: Fr[]; B: { lo: Iv; hi: Iv }[] } {
  const L = key[0]!;
  const B = f.joints.map((J, d) => { const N = f.grid[d]! * 2 ** L, m = key[d + 1]!; return { lo: bound(J.range, N, m), hi: bound(J.range, N, m + 1) }; });
  const F: Fr[] = [], G: Fr = { x: [0, 0], y: [0, 0], w: [0, 0], s: [0, 0], c: [1, 1] };
  for (const [j, J] of f.joints.entries()) {
    const p = J.parent < 0 ? G : F[J.parent]!, d: Iv = [B[j]!.lo[0], B[j]!.hi[1]];
    let lx = P(J.at[0]), ly = P(J.at[1]);
    if (J.kind === "P") { lx = add(lx, mul(d, P(J.dir![0]))); ly = add(ly, mul(d, P(J.dir![1]))); }
    const x = add(p.x, sub(mul(p.c, lx), mul(p.s, ly))), y = add(p.y, add(mul(p.s, lx), mul(p.c, ly)));
    const w = J.kind === "L" ? add(p.w, d) : p.w;
    if (J.kind !== "R") { F.push({ x, y, w, s: p.s, c: p.c }); continue; }
    let lo: Iv = [0, 0], hi: Iv = [0, 0];
    const hs: number[] = [];
    for (let k = j; k >= 0; k = f.joints[k]!.parent) if (f.joints[k]!.kind === "R") hs.unshift(k);
    for (const h of hs) { lo = add(lo, B[h]!.lo); hi = add(hi, B[h]!.hi); }
    const [s, c] = trigOver(mul(lo, DEG), mul(hi, DEG));
    F.push({ x, y, w, s, c });
  }
  return { F, B };
}
const onFrame = (F: Fr, lx: Iv, ly: Iv): [Iv, Iv] => [add(F.x, sub(mul(F.c, lx), mul(F.s, ly))), add(F.y, add(mul(F.s, lx), mul(F.c, ly)))];
function project(n: P2, pts: readonly (readonly [Iv, Iv])[]): Iv {
  let lo = Infinity, hi = -Infinity;
  for (const [x, y] of pts) { const p = add(mul(P(n[0]), x), mul(P(n[1]), y)); lo = Math.min(lo, p[0]); hi = Math.max(hi, p[1]); }
  return [lo, hi];
}
function span(o: Obstacle, n: P2): Iv {
  if (o.kind === "polygon") return project(n, o.points.map((q) => [P(q[0]), P(q[1])] as const));
  const c = add(mul(P(n[0]), P(o.center[0])), mul(P(n[1]), P(o.center[1])));
  const r2 = add(sq(P(n[0])), sq(P(n[1]))), r = mul(P(o.radius), [Math.max(0, down(Math.sqrt(r2[0]))), up(Math.sqrt(r2[1]))]);
  return [sub(c, r)[0], add(c, r)[1]];
}
function inside(o: Obstacle, q: readonly [Iv, Iv], w: Iv): boolean {
  if (o.w && !(w[0] > o.w[0] && w[1] < o.w[1])) return false;
  if (o.kind === "circle") return add(sq(sub(q[0], P(o.center[0]))), sq(sub(q[1], P(o.center[1]))))[1] < mul(P(o.radius), P(o.radius))[0];
  let sign = 0;
  for (let i = 0; i < o.points.length; i++) {
    const a = o.points[i]!, b = o.points[(i + 1) % o.points.length]!;
    const c = sub(mul(sub(P(b[0]), P(a[0])), sub(q[1], P(a[1]))), mul(sub(P(b[1]), P(a[1])), sub(q[0], P(a[0]))));
    const sg = c[0] > 0 ? 1 : c[1] < 0 ? -1 : 0;
    if (sg === 0 || (sign !== 0 && sg !== sign)) return false;
    sign = sg;
  }
  return sign !== 0;
}
/** Does one stated axis keep the piece (vertex boxes V, extent W) strictly off o? */
function holds(a: unknown, V: readonly (readonly [Iv, Iv])[], W: Iv, o: Obstacle): boolean {
  if (a === 0) return !!o.w && apart(W, o.w);
  let n: P2;
  if (isP2(a)) n = a;
  else if (a === 1) n = [1, 0];
  else if (a === 2) n = [0, 1];
  else if (Number.isInteger(a) && (a as number) >= 3 && o.kind === "polygon" && (a as number) - 3 < o.points.length) {
    const k = (a as number) - 3, p = o.points[k]!, q = o.points[(k + 1) % o.points.length]!;
    n = [p[1] - q[1], q[0] - p[0]];
  } else return false;
  if (n[0] === 0 && n[1] === 0) return false;
  return apart(project(n, V), span(o, n));
}

/** Check a rotating-chain paving witness; `receiving`, when given, is the fixture as it stands now. */
export function checkPaveChainWitness(w: PaveChainWitnessIn, opts: { receiving?: unknown } = {}): PaveChainCheck {
  const no = (reason: PaveChainFault, detail?: string, cell?: number): PaveChainCheck =>
    ({ status: "rejected", reason, ...(cell === undefined ? {} : { cell }), ...(detail === undefined ? {} : { detail }) });
  if (!w || w.schema !== "mutiny.pave-chain/1" || w.kind !== "rotating-chain" || !Array.isArray(w.cells)) return no("schema");
  const { digest, ...body } = w;
  if (!allFinite(body)) return no("digest", "a number is not finite");
  if (paveChainSha(body) !== digest) return no("digest");
  if (paveChainSha(w.inputs) !== w.inputsDigest) return no("inputs-digest");
  if (opts.receiving !== undefined && paveChainSha(opts.receiving) !== w.inputsDigest) {
    const r = opts.receiving as Partial<Fixture>, parts = (["joints", "pieces", "obstacles", "grid", "maxLevel"] as const).filter((k) => canon(r?.[k]) !== canon(w.inputs[k]));
    return no("stale", `the witness was proved against another scene (changed: ${parts.join(", ") || "other"})`);
  }
  const f = w.inputs, bad = inputsProblem(f);
  if (bad) return no("inputs", bad);
  const n = f.joints.length, Lmax = f.maxLevel, NP = f.pieces.length, NO = f.obstacles.length;

  // 4. Coverage.
  const levels: Set<number>[] = Array.from({ length: Lmax + 1 }, () => new Set<number>());
  const id = (L: number, idx: readonly number[]) => { let v = 0; for (let d = n - 1; d >= 0; d--) v = v * f.grid[d]! * 2 ** L + idx[d]!; return v; };
  const unit = (L: number) => 2 ** (n * (Lmax - L));
  let volume = 0;
  const roots = f.grid.reduce((a, b) => a * b, 1), total = roots * unit(0);
  for (const [ci, c] of w.cells.entries()) {
    const key = c?.key;
    if (!Array.isArray(key) || key.length !== n + 1 || !key.every((v) => Number.isInteger(v) && v >= 0)) return no("key", `a key is ${n + 1} non-negative integers`, ci);
    const L = key[0]!;
    if (L > Lmax || key.slice(1).some((v, d) => v >= f.grid[d]! * 2 ** L)) return no("key", "outside the grid or finer than maxLevel", ci);
    const s = levels[L]!, me = id(L, key.slice(1));
    if (s.has(me)) return no("overlap", "a key repeats", ci);
    s.add(me);
    volume += unit(L);
  }
  for (const [ci, c] of w.cells.entries()) {
    const L = c.key[0]!, idx = c.key.slice(1);
    for (let a = 1; a <= L; a++) if (levels[L - a]!.has(id(L - a, idx.map((v: number) => Math.floor(v / 2 ** a))))) return no("overlap", "a cell lies inside another listed cell", ci);
  }
  if (volume !== total) return no("coverage", `the cells fill ${volume} of ${total} finest cells`);

  // 5. Each cell.
  const count = { clear: 0, blocked: 0, undecided: 0 }, vol = { clear: 0, blocked: 0 };
  for (const [ci, c] of w.cells.entries()) {
    if (c.verdict === "undecided") {
      if (c.key[0] !== Lmax) return no("refine", "an undecided cell above the finest level was never refined", ci);
      count.undecided++; continue;
    }
    const { F } = framesOf(f, c.key);
    if (c.verdict === "clear") {
      if (!Array.isArray(c.axes) || c.axes.length !== NP * NO) return no("separator", "a clear cell needs one axis per (piece, obstacle)", ci);
      for (let pi = 0; pi < NP; pi++) {
        const p = f.pieces[pi]!, Fp = F[p.joint]!, V = p.points.map((q) => onFrame(Fp, P(q[0]), P(q[1]))), W = add(Fp.w, p.w ? [p.w[0], p.w[1]] : [0, 0]);
        for (let oi = 0; oi < NO; oi++) {
          if (!holds(c.axes[pi * NO + oi], V, W, f.obstacles[oi]!)) return no("separator", `the axis does not keep ${p.id} off ${f.obstacles[oi]!.id} over the whole cell`, ci);
        }
      }
      count.clear++; vol.clear += unit(c.key[0]!);
    } else if (c.verdict === "blocked") {
      const t = c.contact;
      if (!Array.isArray(t) || t.length !== 6 || !t.every((v) => Number.isInteger(v) && v >= 0)) return no("contact", "contact is [piece, i, j, e, z, obstacle], integers", ci);
      const [pi, i, j, e, z, oi] = t as [number, number, number, number, number, number];
      const p = f.pieces[pi], o = f.obstacles[oi];
      if (!p || !o || i > j || j >= p.points.length || e > 8 || z > 8) return no("contact", "the contact names no point of a piece", ci);
      const Fp = F[p.joint]!, vi = p.points[i]!, vj = p.points[j]!, Lm = iv(e / 8, e / 8), Zm = iv(z / 8, z / 8);
      const lx = add(P(vi[0]), mul(Lm, sub(P(vj[0]), P(vi[0])))), ly = add(P(vi[1]), mul(Lm, sub(P(vj[1]), P(vi[1]))));
      const pw = p.w ?? [0, 0], wq = add(Fp.w, add(P(pw[0]), mul(Zm, sub(P(pw[1]), P(pw[0])))));
      if (!inside(o, onFrame(Fp, lx, ly), wq)) return no("contact", `the point is not inside ${o.id} at every setting in the cell`, ci);
      count.blocked++; vol.blocked += unit(c.key[0]!);
    } else return no("schema", "a verdict is clear, blocked or undecided", ci);
  }
  if (!w.count || count.clear !== w.count.clear || count.blocked !== w.count.blocked || count.undecided !== w.count.undecided) return no("count");

  // 6. The row.
  let row: "met" | "short" | "not_proven" | null = null;
  if ((w.request === null) !== (w.row === null)) return no("row", "a row needs its request");
  if (w.request && w.row) {
    const mine = rowOf(f, w.cells, w.request);
    const st = w.row.witness;
    if (w.row.status !== mine.status || !st || canon(st.cells) !== canon(mine.cells) || st.covering !== mine.covering) return no("row", `re-derived ${mine.status}, stated ${w.row.status}`);
    row = mine.status;
  }
  const verdict = count.blocked ? "blocked" : count.undecided ? "not_proven" : "clear";
  return { status: "ok", verdict, cells: w.cells.length, count, verified: { clear: vol.clear / total, blocked: vol.blocked / total }, row };
}

function rowOf(f: Fixture, cells: readonly Cell[], e: readonly P2[]): { status: "met" | "short" | "not_proven"; cells: number[]; covering: number } {
  const n = f.joints.length;
  if (!(Array.isArray(e) && e.length === n && e.every(isRange))) return { status: "not_proven", cells: [], covering: 0 };
  const touching: number[] = [];
  for (const [ci, c] of cells.entries()) {
    const L = c.key[0]!;
    const B = f.joints.map((J, d) => { const N = f.grid[d]! * 2 ** L, m = c.key[d + 1]!; return { lo: bound(J.range, N, m), hi: bound(J.range, N, m + 1) }; });
    if (c.verdict === "blocked" && B.every((b, d) => b.lo[1] <= e[d]![1] && e[d]![0] <= b.hi[0])) return { status: "short", cells: [ci], covering: 0 };
    if (B.every((b, d) => b.lo[0] < e[d]![1] && e[d]![0] < b.hi[1])) touching.push(ci);
  }
  if (!e.every((r, d) => r[0] >= f.joints[d]!.range[0] && r[1] <= f.joints[d]!.range[1])) return { status: "not_proven", cells: [], covering: 0 };
  const open = touching.filter((ci) => cells[ci]!.verdict !== "clear");
  return open.length ? { status: "not_proven", cells: open, covering: touching.length - open.length } : { status: "met", cells: [], covering: touching.length };
}
