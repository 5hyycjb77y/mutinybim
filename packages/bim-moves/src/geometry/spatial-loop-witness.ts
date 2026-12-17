// SPDX-License-Identifier: Apache-2.0
/**
 * Independent, zero-import reader of the five rigid loop reductions in spatial-loop.ts.
 * The only numerical hints it takes are a matrix Y (arbitrary until the inclusion test)
 * and the proposed interval bounds, which must enclose its own with no slack. No float
 * Newton guess, residual tolerance, sampling or trust in a stored assembly choice.
 *
 * All coordinates and limits are metres. Angles are degrees. Stewart's last three
 * pose coordinates are the vector part of a quaternion with scalar 1 before normalization.
 */
type V = readonly [number, number];
type Point = readonly [number, number, number];
type Box = readonly V[];
type Matrix = readonly (readonly number[])[];
export type SpatialLoopModel =
  | { readonly kind: "sarrus"; readonly arm: number }
  | { readonly kind: "origami"; readonly panel: number; readonly edge: number; readonly sector: number }
  | { readonly kind: "rzeppa"; readonly radius: number; readonly bend: number }
  | { readonly kind: "delta"; readonly offset: number; readonly crank: number; readonly rod: number; readonly assembly: Box }
  | { readonly kind: "stewart"; readonly base: readonly Point[]; readonly top: readonly Point[]; readonly assembly: Box };
export interface SpatialLoopMove {
  readonly model: SpatialLoopModel;
  /** One angle for analytic loops, three crank angles for Delta, six leg lengths for Stewart. */
  readonly drivers: Box;
  /** Every reading must stay in this inclusive band, on the entire driver box. */
  readonly limits: V;
  /** At most 2^depth leaves. Each split bisects one driver. */
  readonly depth: number;
}
export interface SpatialLoopCell {
  readonly box: Box;
  /** Sarrus elbow reach and height, Miura W,V,L,H, Rzeppa six (x,y,plunge)
   * triples, or the parallel platform's assembled pose (same coordinates as assembly). */
  readonly pose: Box;
}
export interface SpatialLoopRow {
  readonly quantity: "height" | "fold-depth" | "ball-plunge" | "platform-z";
  readonly unit: "m";
  readonly limits: V;
  readonly status: "met" | "short" | "not_proven";
  readonly at: Box | null;
}
export interface SpatialLoopRecord {
  readonly schema: "mutiny.spatial/2";
  readonly kind: "spatial-loop";
  readonly assumes: readonly string[];
  readonly travel: {
    readonly model: SpatialLoopModel;
    readonly drivers: Box;
    readonly depth: number;
    /** Assembly closure is all or nothing. A halted travel verifies the empty set. */
    readonly verified: Box | null;
    readonly halt: "singular-branch" | "assembly-not-certified" | "outside-domain" | null;
    readonly Y: Matrix | null;
    readonly cells: readonly SpatialLoopCell[];
  };
  readonly obstacles: {
    readonly row: SpatialLoopRow;
    readonly verdict: "clear" | "blocked" | "not_proven";
    readonly stop: SpatialLoopRecord["travel"]["halt"] | "limit-violated" | "limit-unresolved";
  };
}
export type SpatialLoopWitness = SpatialLoopRecord & {
  readonly travelDigest: string; readonly obstacleDigest: string;
  readonly digest: string; readonly storedDigest: string;
};
export type SpatialLoopCheck =
  | { readonly ok: true; readonly verified: Box | null; readonly cells: number; readonly status: string; readonly verdict: string }
  | { readonly ok: false; readonly fault: string };

// Canonical JSON and SHA-256, as in flexspline-witness.ts.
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
const canonical = (v: unknown) => JSON.stringify(sortKeys(v));
const sha = (v: unknown) => `sha256:${sha256Hex(canonical(v))}`;
const same = (x: unknown, y: unknown) => canonical(x) === canonical(y);

/** Only declared inputs and answers enter the three portable digests. A failure's
 * location, the tiling, Y and pose enclosures are evidence, sealed as written. */
export function sealSpatialLoop(w: SpatialLoopRecord): SpatialLoopWitness {
  const { schema, kind, assumes, travel, obstacles } = w;
  const { cells: _cells, Y: _y, ...question } = travel;
  const { at: _at, ...row } = obstacles.row;
  const head = {
    schema, kind, assumes, travelDigest: sha(question),
    obstacleDigest: sha({ ...obstacles, row }),
  };
  const body = { ...head, travel, obstacles };
  return { ...body, digest: sha(head), storedDigest: sha(body) };
}

const finite = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const band = (x: unknown): x is V => Array.isArray(x) && x.length === 2 && finite(x[0]) && finite(x[1]) && x[0] <= x[1];
function tuple<T>(x: readonly T[], n: number, test: (a: T) => boolean): boolean {
  return Array.isArray(x) && x.length === n && Array.from(x).every(test);
}
function keys(x: object, list: string): boolean {
  return Object.keys(x).sort().join(" ") === list.split(" ").sort().join(" ");
}
/** Wire format only. Ill-typed declarations are not executable questions. */
export function spatialLoopShape({ model: m, drivers: d, limits, depth }: SpatialLoopMove): boolean {
  const n = m.kind === "delta" ? 3 : m.kind === "stewart" ? 6 : 1;
  if (!(tuple(d, n, band) && band(limits) && Number.isInteger(depth) && depth >= 0 && depth <= 8)) return false;
  const point = (p: Point) => tuple(p, 3, finite);
  switch (m.kind) {
    case "sarrus": return keys(m, "kind arm") && finite(m.arm);
    case "origami": return keys(m, "kind panel edge sector") && [m.panel, m.edge, m.sector].every(finite);
    case "rzeppa": return keys(m, "kind radius bend") && [m.radius, m.bend].every(finite);
    case "delta": return keys(m, "kind offset crank rod assembly") && [m.offset, m.crank, m.rod].every(finite) && tuple(m.assembly, 3, band);
    case "stewart": return keys(m, "kind base top assembly") && tuple(m.base, 6, point) && tuple(m.top, 6, point) && tuple(m.assembly, 6, band);
    default: return false;
  }
}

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
const root = (v: V) => iv(Math.sqrt(v[0]), Math.sqrt(v[1]));
const neg = (v: V): V => [-v[1], -v[0]];
const scale = (a: number, x: V) => mul(P(a), x);

/** sin in degrees, including both extrema. Taylor terms through degree 31.
 * Reduced to [-π/2,π/2] and widened by 1e-26 (> 1.58^33 / 33!). */
function sine(t: V): V {
  function endpoint(d: number) {
    const k = Math.round(d / 180);
    const x = div(mul(sub(P(d), P(180 * k)), [3.141592653589793, 3.1415926535897936]), P(180));
    let term = x, value = x;
    for (let j = 2; j <= 30; j += 2) {
      term = div(mul(term, sq(x)), P(-j * (j + 1)));
      value = add(value, term);
    }
    return add(k % 2 ? neg(value) : value, [-1e-26, 1e-26]);
  }
  const a = endpoint(t[0]), b = endpoint(t[1]);
  let lo = Math.min(a[0], b[0]), hi = Math.max(a[1], b[1]);
  for (let k = -4; k <= 4; k++) {
    if (t[0] <= 360 * k - 90 && t[1] >= 360 * k - 90) lo = -1;
    if (t[0] <= 360 * k + 90 && t[1] >= 360 * k + 90) hi = 1;
  }
  return [Math.max(-1, lo), Math.min(1, hi)];
}
const cosine = (t: V) => sine(add(t, P(90)));

type Parallel = Extract<SpatialLoopModel, { assembly: Box }>;
function explicit(m: Exclude<SpatialLoopModel, Parallel>, d: V): V[] {
  if (m.kind === "sarrus") return [scale(m.arm, cosine(d)), scale(2 * m.arm, sine(d))];
  if (m.kind === "origami") {
    const s = sine(P(m.sector)), h = mul(s, sine(d)), l = root(sub(ONE, sq(h)));
    return [scale(m.edge, div(mul(s, cosine(d)), l)), scale(m.edge, div(cosine(P(m.sector)), l)), scale(m.panel, l), scale(m.panel, h)];
  }
  const half = scale(0.5, P(m.bend)), s = sine(half), c = cosine(half);
  const pose: V[] = [];
  for (let i = 0; i < 6; i++) {
    const phase = add(d, P(i * 60)), f = sine(phase);
    const radius = div(P(m.radius), root(sub(ONE, sq(mul(s, f)))));
    const x = mul(radius, cosine(phase));
    pose.push(x, mul(radius, mul(c, f)), mul(x, s));
  }
  return pose;
}

// Independent forward-mode differentiation of the squared-distance equations.
// A dual [value, slope] carries one column at a time, no solver Jacobian.
type Dual = readonly [V, V];
const constant = (a: V): Dual => [a, P(0)];
const plus = (a: Dual, b: Dual): Dual => [add(a[0], b[0]), add(a[1], b[1])];
const minus = (a: Dual, b: Dual): Dual => [sub(a[0], b[0]), sub(a[1], b[1])];
const times = (a: Dual, b: Dual): Dual => [mul(a[0], b[0]), add(mul(a[0], b[1]), mul(a[1], b[0]))];
const square = (a: Dual): Dual => [sq(a[0]), mul(scale(2, a[0]), a[1])];
const norm2 = (a: Dual[]) => a.map(square).reduce(plus);
function cross(a: Dual[], b: Dual[]): Dual[] {
  return [0, 1, 2].map((i) => {
    const j = (i + 1) % 3, k = (i + 2) % 3;
    return minus(times(a[j]!, b[k]!), times(a[k]!, b[j]!));
  });
}
function residual(m: Parallel, d: Box, x: Box, column: number): V[] {
  const u = x.map((v, i): Dual => [v, P(i === column ? 1 : 0)]);
  const component = column < 0 ? 0 : 1;
  if (m.kind === "delta") {
    return d.map((angle, leg) => {
      const radius = add(P(m.offset), scale(m.crank, cosine(angle)));
      const cx = leg === 0 ? radius : scale(-0.5, radius);
      const cy = leg === 0 ? P(0) : mul(scale(leg === 1 ? 0.5 : -0.5, root(P(3))), radius);
      const v = [minus(u[0]!, constant(cx)), minus(u[1]!, constant(cy)), plus(u[2]!, constant(scale(m.crank, sine(angle))))];
      return minus(norm2(v), constant(sq(P(m.rod))))[component];
    });
  }
  const r = u.slice(3), den = plus(constant(ONE), norm2(r));
  return d.map((length, i) => {
    const a = m.top[i]!.map((x) => constant(P(x)));
    const v = m.base[i]!.map((x, j) => minus(u[j]!, constant(P(x))));
    const w = cross(r, a), z = cross(r, a.map((e, j) => plus(e, w[j]!)));
    const straight = minus(norm2(v.map((e, j) => plus(e, a[j]!))), constant(sq(length)));
    const correction = v.map((e, j) => times(e, z[j]!)).reduce(plus);
    return plus(times(straight, den), times(constant(P(4)), correction))[component];
  });
}

/** Strict inclusion and infinity-norm contraction on one common assembly box.
 * This also forces Y to be nonsingular. Every subcell therefore names the same branch. */
function image(m: Parallel, d: Box, y: Matrix, certify: boolean): Box {
  const x = m.assembly, c = x.map(([a, b]) => P((a + b) / 2));
  const f = residual(m, d, c, -1);
  const j = x.map((_, k) => residual(m, d, x, k));
  return y.map((row, i) => {
    const product = (v: V[]) => row.map((a, k) => scale(a, v[k]!)).reduce(add);
    let k = sub(c[i]!, product(f)), norm = P(0);
    for (const [l, col] of j.entries()) {
      const r = sub(P(i === l ? 1 : 0), product(col));
      k = add(k, mul(r, sub(x[l]!, c[l]!)));
      norm = add(norm, P(Math.max(Math.abs(r[0]), Math.abs(r[1]))));
    }
    if (!band(k) || (certify && !(norm[1] < 1 && x[i]![0] < k[0] && k[1] < x[i]![1]))) throw Error("assembly");
    return k;
  });
}
function domain(m: SpatialLoopModel, d: Box): SpatialLoopRecord["travel"]["halt"] {
  const size = (v: number) => v > 0 && v <= 10000;
  const out = "outside-domain";
  if (m.kind !== "stewart" && d.some(([a, b]) => a < -720 || b > 720)) return out;
  if ("assembly" in m && m.assembly.some(([a, b]) => a === b || a < -10000 || b > 10000)) return out;
  if (m.kind === "delta") return size(m.crank) && size(m.rod) && Math.abs(m.offset) <= 10000 ? null : out;
  if (m.kind === "stewart") {
    if (d.some(([a, b]) => a <= 0 || b > 10000)) return out;
    return [...m.base, ...m.top].every((p) => p.every((x) => Math.abs(x) <= 10000)) ? null : out;
  }
  if (m.kind === "rzeppa") return size(m.radius) && m.bend >= 0 && m.bend <= 120 ? null : out;
  if (m.kind === "sarrus" ? !size(m.arm) : !(size(m.edge) && size(m.panel) && m.sector >= 5 && m.sector <= 85)) return out;
  return d[0]![0] > 0 && d[0]![1] < 90 ? null : "singular-branch";
}

const fail = (fault: string): SpatialLoopCheck => ({ ok: false, fault });
function read(w: SpatialLoopWitness): SpatialLoopCheck {
  if (w.schema !== "mutiny.spatial/2" || w.kind !== "spatial-loop") return fail("schema");
  const t = w.travel, o = w.obstacles, { model: m, drivers: d, depth, Y, cells } = t;
  if (!keys(t, "model drivers depth verified halt Y cells") || !keys(o, "row verdict stop") ||
      !keys(o.row, "quantity unit limits status at") || !Array.isArray(cells) || cells.length > 256 ||
      !spatialLoopShape({ model: m, drivers: d, depth, limits: o.row.limits })) return fail("shape");
  if (!same(w.assumes, ["rigid-ideal-joints", "specified-assembly-only", "reading-limits-only"])) return fail("assumptions");
  if (!same(w, sealSpatialLoop(w))) return fail("digests");
  const quantity = m.kind === "sarrus" ? "height" : m.kind === "origami" ? "fold-depth" : m.kind === "rzeppa" ? "ball-plunge" : "platform-z";
  if (o.row.quantity !== quantity || o.row.unit !== "m") return fail("quantity");
  const gate = domain(m, d);
  if (t.halt !== null) {
    // A failed attempt to find a contraction says nothing about nonexistence.
    if (t.halt !== gate && !(gate === null && "assembly" in m && t.halt === "assembly-not-certified")) return fail("halt");
    if (cells.length || Y !== null || t.verified !== null || o.stop !== t.halt || o.row.at !== null ||
        o.verdict !== "not_proven" || o.row.status !== "not_proven") return fail("empty");
    return { ok: true, verified: null, cells: 0, verdict: o.verdict, status: o.row.status };
  }
  if (gate || !same(t.verified, d)) return fail("range");
  if ("assembly" in m) {
    if (!Y || !tuple(Y, d.length, (r) => tuple(r, d.length, finite))) return fail("matrix");
    image(m, d, Y, true);
  } else if (Y !== null) return fail("matrix");

  let cursor = 0, unresolved = false;
  const failures: Box[] = [];
  // Splitting either operand of a closed box at the same binary64 number
  // gives an exact cover. Traverse low child first, consume each leaf once.
  function visit(box: Box, level: number): void {
    const cell: SpatialLoopCell | undefined = cells[cursor];
    if (!cell || !keys(cell, "box pose")) throw Error("cells");
    if (!same(cell.box, box)) {
      if (level >= depth) throw Error("cover");
      const axis = level % box.length, [a, b] = box[axis]!, mid = (a + b) / 2;
      if (a === mid || b === mid) throw Error("split");
      const left = box.slice(), right = box.slice();
      left[axis] = [a, mid]; right[axis] = [mid, b];
      visit(left, level + 1); visit(right, level + 1);
      return;
    }
    cursor++;
    const own = "assembly" in m ? image(m, box, Y!, false) : explicit(m, box[0]!);
    if (!tuple(cell.pose, own.length, band) || !own.every((v, i) => band(v) && cell.pose[i]![0] <= v[0] && cell.pose[i]![1] >= v[1])) throw Error("pose");
    const indices = m.kind === "rzeppa" ? [2, 5, 8, 11, 14, 17] : [m.kind === "origami" ? 3 : m.kind === "sarrus" ? 1 : 2];
    const [min, max] = o.row.limits;
    for (const i of indices) {
      const [lo, hi] = cell.pose[i]!;
      if (hi < min || lo > max) failures.push(box);
      else if (lo < min || hi > max) unresolved = true;
    }
  }
  visit(d, 0);
  if (cursor !== cells.length) return fail("extra-cells");
  const status = failures.length ? "short" : unresolved ? "not_proven" : "met";
  const verdict = failures.length ? "blocked" : unresolved ? "not_proven" : "clear";
  const stop = failures.length ? "limit-violated" : unresolved ? "limit-unresolved" : null;
  if (!same(o.row.at, failures[0] ?? null)) return fail("location");
  if (o.row.status !== status || o.verdict !== verdict || o.stop !== stop) return fail("answer");
  return { ok: true, cells: cursor, verified: d, verdict, status };
}

/** Fail closed on malformed JSON as well as on a bad proof. */
export function checkSpatialLoopWitness(w: unknown): SpatialLoopCheck {
  try {
    const parsed: unknown = JSON.parse(JSON.stringify(w, (_key, value: unknown) => {
      if (value === null || typeof value === "object" || typeof value === "string" || finite(value)) return value;
      throw Error("wire-value");
    }));
    return read(parsed as SpatialLoopWitness);
  } catch (e) { return fail(e instanceof Error ? e.message : "shape"); }
}
