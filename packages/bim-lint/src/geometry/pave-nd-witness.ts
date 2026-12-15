// SPDX-License-Identifier: Apache-2.0
/**
 * Zero-import reader for mutiny.spatial/2, kind pave-nd.
 *
 * The only stored paths are obstacles.tree, obstacles.count and
 * obstacles.rowNode. Digest the declared parts and the exact stored proof
 * independently. Rebuild root boxes in mixed radix and consume exactly one
 * prefix tree for each. Each internal node replaces its box with two closed
 * halves. A missing child, extra child or leftover root is a coverage failure.
 *
 * The arithmetic and SHA routines follow the independent pave-chain reader.
 * No solver functions, engine trig, derived bounds or declared answers are
 * trusted. Volumes are integer multiples of a common dyadic unit, even when
 * the denominator exceeds 2^53. No rounded fraction decides coverage.
 */
type Iv = readonly [number, number];
type P2 = readonly [number, number];
type Verdict = "clear" | "blocked" | "not_proven";
type Row = "met" | "short" | "not_proven" | null;
type Fault = "schema" | "digest" | "travel-digest" | "obstacle-digest" | "stored-digest" | "stale" | "inputs"
  | "split" | "coverage" | "budget" | "separator" | "contact" | "refine" | "count" | "row" | "answer";
export type PaveNdCheck =
  | { readonly status: "rejected"; readonly reason: Fault; readonly node?: number }
  | { readonly status: "ok"; readonly verdict: Verdict; readonly row: Row;
      readonly count: { readonly clear: number; readonly blocked: number; readonly undecided: number };
      /** Decimal integer volumes in finest cells. Share clear = clear / total. */
      readonly verified: { readonly clear: string; readonly blocked: string; readonly total: string } };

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
export const paveNdSha = (v: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(v)))}`;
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
  // On |r| ≤ .8 both alternating remainders are below 1e-21
  // (.8^21/21! for sine, .8^22/22! for cosine).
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

interface Joint { id: string; kind: string; parent: number; at: P2; dir?: P2; range: P2 }
interface Piece { id: string; joint: number; points: readonly P2[]; w?: P2; envelopeOnly?: boolean }
type Obstacle = { id: string; kind: "polygon"; points: readonly P2[]; w?: P2 } | { id: string; kind: "circle"; center: P2; radius: number; w?: P2 };
interface Scissor { joint: number; stages: number; armLength: number }
interface Travel { joints: readonly Joint[]; grid: readonly number[]; maxLevel: number; maxLeaves?: number; scissors?: readonly Scissor[] }
interface Fixture extends Travel { pieces: readonly Piece[]; obstacles: readonly Obstacle[] }
interface Leaf {
  verdict: string; axes?: readonly unknown[]; contact?: readonly number[]; piece?: number; reason?: string;
}
interface Witness {
  schema: string; kind: string; assumes: unknown; travel: Travel;
  obstacles: {
    pieces: readonly Piece[]; obstacles: readonly Obstacle[];
    tree: readonly (number | Leaf)[]; count: unknown; rowNode: number | null;
    request: readonly P2[] | null; row: unknown; verdict: string; stop: string; hit: unknown;
  };
  travelDigest: string; obstacleDigest: string; digest: string; storedDigest: string;
}
const assumptions = [
  "Independent drivers, rigid links, no play. Metres and degrees except scissor half-angle tangents.",
  "Equal scissor stages with centre pins and tied packs. Drive limits and forces are separate.",
  "Only declared pieces against obstacles. Touching is not clear. Envelopes cannot prove contact.",
];
const eq = (a: unknown, b: unknown) => canon(a) === canon(b);
const bounded = (n: number) => Number.isFinite(n) && Math.abs(n) <= 1e9;
const isP2 = (v: unknown): v is P2 => Array.isArray(v) && v.length === 2 && bounded(v[0]) && bounded(v[1]);
const range = (v: P2) => isP2(v) && v[1] > v[0];
const named = (xs: readonly { id: string }[]) => Array.isArray(xs)
  && xs.every(item => typeof item?.id === "string" && item.id.length > 0) && xs.length === new Set(xs.map(item => item.id)).size;
const index = (k: number, n: number) => Number.isInteger(k) && 0 <= k && k < n;
function convex(ps: readonly P2[]): boolean {
  if (!Array.isArray(ps) || ps.length > 64 || !ps.every(isP2) || ps.length === 0) return false;
  let direction = 0;
  for (let i = 0; i < ps.length; ++i) {
    const a = ps[i]!, b = ps[(i + 1) % ps.length]!;
    const dx = sub(P(b[0]), P(a[0])), dy = sub(P(b[1]), P(a[1]));
    for (let offset = 2; offset < ps.length; ++offset) {
      const c = ps[(i + offset) % ps.length]!;
      const t = sub(mul(dx, sub(P(c[1]), P(a[1]))), mul(dy, sub(P(c[0]), P(a[0]))));
      const side = t[0] > 0 ? 1 : t[1] < 0 ? -1 : 0;
      if (side === 0 || side === -direction) return false;
      direction = side;
    }
  }
  return true;
}
function validInputs(f: Fixture): boolean {
  if (!named(f.joints) || !named(f.pieces) || !named(f.obstacles)) return false;
  const n = f.joints.length;
  if (n < 1 || n > 12 || !Array.isArray(f.grid) || f.grid.length !== n || !index(f.maxLevel, 13)) return false;
  let roots = 1;
  for (let j = 0; j < n; ++j) {
    const a = f.joints[j]!, g = f.grid[j]!;
    if (!Number.isInteger(g) || g < 1 || (roots *= g) > 4096) return false;
    if (!(a.kind === "R" || a.kind === "P" || a.kind === "L") || !(a.parent === -1 || index(a.parent, j))
      || !isP2(a.at) || !range(a.range)) return false;
    if (a.dir !== undefined && !isP2(a.dir)) return false;
    if (a.kind === "P" && (!a.dir || (a.dir[0] === 0 && a.dir[1] === 0))) return false;
    if (a.kind === "R" && a.range[1] - a.range[0] > 360) return false;
  }
  if (f.maxLeaves !== undefined && (!index(f.maxLeaves, 16385) || f.maxLeaves < roots)) return false;
  if (f.scissors !== undefined) {
    if (!Array.isArray(f.scissors) || new Set(f.scissors.map(s => s.joint)).size !== f.scissors.length) return false;
    for (const s of f.scissors) {
      if (!index(s.joint, n) || !index(s.stages, 9) || !s.stages || !bounded(s.armLength) || s.armLength <= 0) return false;
      const a = f.joints[s.joint]!;
      if (a.kind !== "L" || a.range[0] <= 0 || a.range[1] >= 1) return false;
    }
  }
  if (!f.pieces.length || f.pieces.length > 128 || f.obstacles.length > 128) return false;
  for (const p of f.pieces) {
    if (!index(p.joint, n) || !convex(p.points) || (p.envelopeOnly !== undefined && typeof p.envelopeOnly !== "boolean")) return false;
    if (p.w !== undefined && (!isP2(p.w) || p.w[0] > p.w[1])) return false;
  }
  for (const o of f.obstacles) {
    if (o.w !== undefined && !range(o.w)) return false;
    if (o.kind === "polygon") { if (!convex(o.points) || o.points.length < 3) return false; }
    else if (o.kind !== "circle" || !isP2(o.center) || !bounded(o.radius) || o.radius <= 0) return false;
  }
  return true;
}

interface Box { level: number[]; cell: number[] }
interface Fr { x: Iv; y: Iv; w: Iv; s: Iv; c: Iv }
function derive(f: Fixture, box: Box) {
  const B = f.joints.map((joint, i) => {
    const N = f.grid[i]! * 2 ** box.level[i]!, k = box.cell[i]!;
    return { lo: bound(joint.range, N, k), hi: bound(joint.range, N, k + 1) };
  });
  const F: Fr[] = [];
  const ground = { x: P(0), y: P(0), w: P(0), s: P(0), c: P(1) };
  // Accumulate angle intervals once per frame, without relying on a solver's ancestry list.
  const angles: { lo: Iv; hi: Iv }[] = [];
  for (const [i, j] of f.joints.entries()) {
    const p = F[j.parent] ?? ground, l = B[i]!.lo, h = B[i]!.hi, q: Iv = [l[0], h[1]];
    const local = (d: 0 | 1) => j.kind === "P" ? add(P(j.at[d]), mul(q, P(j.dir![d]))) : P(j.at[d]);
    const [x, y] = onFrame(p, local(0), local(1));
    let w = p.w, s = p.s, c = p.c;
    let angle = angles[j.parent] ?? { lo: P(0), hi: P(0) };
    if (j.kind === "R") {
      angle = { lo: add(angle.lo, l), hi: add(angle.hi, h) };
      [s, c] = trigOver(mul(angle.lo, DEG), mul(angle.hi, DEG));
    }
    if (j.kind === "L") {
      const law = f.scissors?.find(k => k.joint === i);
      if (!law) w = add(w, q);
      else {
        // d(2t/(1+t²))/dt = 2(1-t²)/(1+t²)² > 0 on the admitted branch.
        const length = mul(P(2 * law.stages), P(law.armLength));
        const height = (t: Iv) => {
          const d = add(ONE, mul(t, t));
          return mul(length, mul(t, iv(1 / d[1], 1 / d[0])));
        };
        w = add(w, [height(l)[0], height(h)[1]]);
      }
    }
    angles.push(angle);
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
  if (Array.isArray(a) && a.length === 2 && a.every(x => Number.isFinite(x) && Math.abs(x) <= 1e30)) n = [a[0], a[1]];
  else if (a === 1) n = [1, 0];
  else if (a === 2) n = [0, 1];
  else if (Number.isInteger(a) && (a as number) >= 3 && o.kind === "polygon" && (a as number) - 3 < o.points.length) {
    const k = (a as number) - 3, p = o.points[k]!, q = o.points[(k + 1) % o.points.length]!;
    n = [p[1] - q[1], q[0] - p[0]];
  } else return false;
  if (n[0] === 0 && n[1] === 0) return false;
  return apart(project(n, V), span(o, n));
}

function clear(f: Fixture, frames: Fr[], an: Leaf) {
  const axes = an.axes;
  if (!Array.isArray(axes) || axes.length !== f.obstacles.length * f.pieces.length) return false;
  let k = 0;
  for (const p of f.pieces) {
    const frame = frames[p.joint]!;
    const vertices = p.points.map(q => onFrame(frame, P(q[0]), P(q[1])));
    const w = add(frame.w, p.w ?? P(0));
    for (const obstacle of f.obstacles) if (!holds(axes[k++], vertices, w, obstacle)) return false;
  }
  return eq(an, { verdict: "clear", axes });
}
function blocked(f: Fixture, frames: Fr[], an: Leaf): [string, string] | null {
  const t = an.contact;
  if (!Array.isArray(t) || t.length !== 6 || !eq(an, { verdict: "blocked", contact: t })) return null;
  const [pi, i, j, e, z, oi] = t;
  if (!index(pi, f.pieces.length) || !index(oi, f.obstacles.length) || !index(e, 9) || !index(z, 9)) return null;
  const p = f.pieces[pi]!, o = f.obstacles[oi]!, frame = frames[p.joint]!;
  if (p.envelopeOnly || !index(i, p.points.length) || !index(j, p.points.length) || i > j) return null;
  const interpolate = (x: number, y: number, step: number) =>
    add(P(x), mul(iv(step / 8, step / 8), sub(P(y), P(x))));
  const a = p.points[i]!, b = p.points[j]!;
  const point = onFrame(frame, interpolate(a[0], b[0], e), interpolate(a[1], b[1], e));
  const height = add(frame.w, interpolate(p.w?.[0] ?? 0, p.w?.[1] ?? 0, z));
  return inside(o, point, height) ? [p.id, o.id] : null;
}
const reject = (reason: Fault, node?: number): PaveNdCheck =>
  node === undefined ? { status: "rejected", reason } : { status: "rejected", reason, node };

export interface PaveNdCheckOptions {
  /** Current fixture and request. Pass both to detect edits to either. */
  readonly receiving?: unknown;
  readonly request?: unknown;
}
/** Accept JSON data, including untrusted copies. No malformed receipt throws. */
export function checkPaveNdWitness(witness: unknown, options: PaveNdCheckOptions = {}): PaveNdCheck {
  try {
    return check(witness as Witness, options);
  } catch {
    return reject("schema");
  }
}
function check(w: Witness, options: PaveNdCheckOptions): PaveNdCheck {
  if (!w || w.kind !== "pave-nd" || w.schema !== "mutiny.spatial/2" || !eq(w.assumes, assumptions)
    || !Array.isArray(w.obstacles.tree) || w.obstacles.tree.length > 32767 || !allFinite(w)) return reject("schema");
  const { digest, storedDigest, ...stored } = w;
  const { travel, obstacles: claims, ...declared } = stored;
  const { tree, rowNode, count, ...answer } = claims;
  if (!eq(declared, { schema: w.schema, kind: w.kind, assumes: assumptions, travelDigest: w.travelDigest, obstacleDigest: w.obstacleDigest })) return reject("schema");
  if (paveNdSha(travel) !== w.travelDigest) return reject("travel-digest");
  if (paveNdSha(answer) !== w.obstacleDigest) return reject("obstacle-digest");
  if (paveNdSha(declared) !== digest) return reject("digest");
  if (paveNdSha(stored) !== storedDigest) return reject("stored-digest");
  const { pieces, obstacles, request } = answer;
  const f = { ...travel, pieces, obstacles };
  if (!validInputs(f) || "pieces" in travel || "obstacles" in travel) return reject("inputs");
  if ((options.receiving !== undefined && !eq(f, options.receiving))
    || (options.request !== undefined && !eq(request, options.request))) return reject("stale");
  const roots = f.grid.reduce((n, g) => g * n, 1);
  const cap = f.maxLeaves ?? 4096;
  const own = { clear: 0, blocked: 0, undecided: 0 };
  const units = { clear: 0n, blocked: 0n, undecided: 0n };
  const power = f.joints.length * f.maxLevel;
  const total = BigInt(roots) << BigInt(power);
  const validRequest = Array.isArray(request) && request.length === f.joints.length && Array.from(request).every(range);
  const outside = validRequest && f.joints.some((j, d) => j.range[0] > request[d]![0] || j.range[1] < request[d]![1]);
  let hit: [string, string] | null = null, fail: number | null = null;
  let open = false, limited = false, k = 0, leaves = roots;
  const stack: Box[] = [];
  for (let r = 0; r < roots; ++r) {
    let stride = 1;
    const cell = f.grid.map(g => {
      const i = Math.floor(r / stride) % g;
      stride *= g;
      return i;
    });
    stack.push({ cell, level: cell.map(() => 0) });
    while (stack.length) {
      const parent = stack.pop()!, at = k++, entry = tree[at];
      if (entry === undefined) return reject("coverage", at);
      if (typeof entry === "number") {
        if (!index(entry, f.joints.length) || parent.level[entry]! >= f.maxLevel) return reject("split", at);
        if (++leaves > cap) return reject("budget", at);
        for (const bit of [1, 0]) {
          const cell = [...parent.cell], level = [...parent.level];
          cell[entry] = cell[entry]! * 2 + bit;
          level[entry] = level[entry]! + 1;
          stack.push({ cell, level });
        }
        continue;
      }
      const { F, B } = derive(f, parent);
      const v = entry.verdict;
      if (v === "clear") {
        if (!clear(f, F, entry)) return reject("separator", at);
      } else if (v === "blocked") {
        const pair = blocked(f, F, entry);
        if (!pair) return reject("contact", at);
        hit ??= pair;
        if (validRequest && B.every(({ lo, hi }, d) => lo[1] <= hi[0] && lo[1] <= request[d]![1] && request[d]![0] <= hi[0])) fail ??= at;
      } else if (v === "undecided") {
        const i = entry.piece;
        if (i === undefined || !index(i, pieces.length) || !obstacles.length) return reject("refine", at);
        let done = true;
        for (let d = pieces[i]!.joint; d >= 0; d = f.joints[d]!.parent) if (parent.level[d]! < f.maxLevel) done = false;
        if (!done && leaves !== cap) return reject("refine", at);
        if (!eq(entry, { verdict: "undecided", piece: i, reason: done ? "resolution" : "leaf-budget" })) return reject("refine", at);
        limited ||= !done;
      } else return reject("schema", at);
      if (validRequest && v !== "clear" && B.every((b, d) => request[d]![0] <= b.hi[1] && request[d]![1] >= b.lo[0])) open = true;
      own[v]++;
      units[v] += 1n << BigInt(power - parent.level.reduce((sum, l) => sum + l, 0));
    }
  }
  if (k !== tree.length || units.clear + units.blocked + units.undecided !== total) return reject("coverage");
  if (!eq(own, count)) return reject("count");
  const verdict: Verdict = hit ? "blocked" : own.undecided > 0 ? "not_proven" : "clear";
  const stop = hit ? "contact" : limited ? "leaf-budget" : own.undecided ? "resolution" : "certified";
  let row: Row = null;
  if (request !== null) {
    const reason = !validRequest ? "invalid-request" : fail !== null ? "contact" : outside ? "outside" : open ? "undecided" : "clear";
    row = reason === "contact" ? "short" : reason === "clear" ? "met" : "not_proven";
    if (!eq(answer.row, { id: "envelope-clear", status: row, reason })) return reject("row");
  } else if (answer.row !== null) return reject("row");
  if (rowNode !== fail) return reject("row");
  if (!eq(answer, { pieces, obstacles, request, hit, verdict, stop, row: answer.row })) return reject("answer");
  return { status: "ok", verdict, row, count: own, verified: { clear: String(units.clear), blocked: String(units.blocked), total: String(total) } };
}
