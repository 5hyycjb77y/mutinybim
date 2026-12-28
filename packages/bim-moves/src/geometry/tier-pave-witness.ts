// SPDX-License-Identifier: Apache-2.0
/**
 * Standalone reader for driven spatial trees. No imports, including types. The solver
 * borrows only the wire format, input grammar and seals. Reconstruct every closed
 * box from its path, propagate the moving basis, and check every stored bound.
 * A binary node MUST have both halves. No volume sums, epsilon gaps or grids of poses.
 * Lengths in metres, angles in degrees. Body and obstacle boxes have solid interiors.
 */


// Checked internal array access. Missing proof data never becomes a number.
function present<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("Missing tier proof value");
  return value;
}
function isArray(value: unknown): value is readonly unknown[] { return Array.isArray(value); }

type I = readonly [number, number];
type V = readonly [number, number, number];
type Axis = 0 | 1 | 2;
type Box = readonly I[];
export interface TierDriver { id: string; unit: "m" | "deg"; range: I }
export type TierDrive =
  | { kind: "direct"; driver: number; factor: number }
  | { kind: "gear"; driver: number; teethIn: number; teethOut: number; sign: 1 | -1 }
  | { kind: "screw"; driver: number; lead: number }
  | { kind: "roll"; driver: number; radius: number }
  | { kind: "rope"; driver: number; parts: number }
  | { kind: "linear-cam"; driver: number; degPerMetre: number };
/** An offset in the parent, then a right-hand rotation or slide in its local axes.
 * A plumb load starts at that attachment, translates down and stays world-aligned.
 * Each contribution is in the joint's output unit. An empty sum is a fixed frame. */
export interface TierJoint {
  id: string; parent: number; at: V; kind: "R" | "P" | "plumb"; axis: Axis;
  offset: number; terms: readonly TierDrive[];
}
export interface TierBody { id: string; frame: number; center: V; half: V }
export interface TierObstacle { id: string; min: V; max: V }
export type TierMeasure =
  | { kind: "position"; frame: number; point: V; axis: Axis }
  | { kind: "distance2"; frame: number; point: V; target: V }
  | { kind: "span2"; frame: number; point: V; other: number; end: V }
  | { kind: "joint"; frame: number };
export interface TierRequirement {
  id: string; measure: TierMeasure; relation: ">=" | "<=" | ">"; limit: number;
}
export interface TierTravel {
  drivers: readonly TierDriver[]; joints: readonly TierJoint[];
  maxDepth: number; maxLeaves: number;
}
export interface TierFixture extends TierTravel {
  bodies: readonly TierBody[]; obstacles: readonly TierObstacle[]; requirements: readonly TierRequirement[];
}
export type TierResult = "met" | "short" | "not_proven";
export type TierVerdict = "clear" | "blocked" | "not_proven";
export interface TierRow { id: string; status: TierResult; at: Box | null }
export type TierStop = "contact" | "limit" | "depth-limit" | "leaf-budget" | "precision" | null;
export interface TierSummary {
  verdict: TierVerdict; stop: TierStop; rows: readonly TierRow[];
  contact: { body: string; obstacle: string; at: Box } | null;
  /** Prefix of the left-to-right leaves that cleared every test. Never a scalar travel fraction. */
  prefix: number; leaves: number; unresolved: number;
}
type Bounds = readonly [I, I, I];
export interface TierLeaf {
  swept: readonly Bounds[]; centres: readonly Bounds[]; values: readonly I[];
  /** Signed, one-based separating world axis for each body × obstacle pair.
   * 0 means unresolved or penetrating, with penetration rechecked from the centres. */
  axes: readonly number[];
}
export type TierProof = TierLeaf | { split: number; left: TierProof; right: TierProof };
interface Claims {
  bodies: readonly TierBody[]; obstacles: readonly TierObstacle[]; requirements: readonly TierRequirement[];
  summary: TierSummary; proof: TierProof;
}
export interface TierWitness {
  schema: "mutiny.spatial/2"; kind: "tier-pave"; travel: TierTravel; obstacles: Claims;
  assumes: string; arithmetic: string; travelDigest: string; obstacleDigest: string; digest: string; storedDigest: string;
}
export type TierCheck = { status: "ok"; summary: TierSummary } | { status: "rejected"; reason: string };
export const TIER_ASSUMES = "Rigid driven frames, ideal transmissions, taut compensated reeving and no sway. Only listed solids against listed world obstacles. No force, flex, play or self-contact proof.";
export const TIER_ARITHMETIC = "Outward binary64 intervals, reduced Taylor series in degrees, closed midpoint partitions.";
// --- own canonical JSON + SHA-256 --------------------------------------------------------------------------------
function sortKeys(v: unknown): unknown {
  if (isArray(v)) return v.map(sortKeys);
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
      const x = present(w[i - 15]), y = present(w[i - 2]);
      w[i] = (present(w[i - 16]) + (rot(x, 7) ^ rot(x, 18) ^ (x >>> 3)) + present(w[i - 7]) + (rot(y, 17) ^ rot(y, 19) ^ (y >>> 10))) >>> 0;
    }
    let [a, bb, c, d, e, f, g, hh] = h as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + present(K256[i]) + present(w[i])) >>> 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
    }
    h[0] = (present(h[0]) + a) >>> 0; h[1] = (present(h[1]) + bb) >>> 0; h[2] = (present(h[2]) + c) >>> 0; h[3] = (present(h[3]) + d) >>> 0;
    h[4] = (present(h[4]) + e) >>> 0; h[5] = (present(h[5]) + f) >>> 0; h[6] = (present(h[6]) + g) >>> 0; h[7] = (present(h[7]) + hh) >>> 0;
  }
  return h.map((x) => x.toString(16).padStart(8, "0")).join("");
}
/** "sha256:" + hex of the canonical JSON (keys sorted, undefined dropped), as bim-kernel's canonicalJson. */
export const tierSha = (v: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(v)))}`;
const canon = (v: unknown) => JSON.stringify(sortKeys(v));

/** Proof layout, counts, contact and failure boxes are stored evidence only.
 * Re-sealing is public so a second implementation can write its own evidence. */
export function sealTier(travel: TierTravel, obstacles: Claims): TierWitness {
  const { bodies, obstacles: walls, requirements, summary } = obstacles;
  const { verdict, stop, rows, contact } = summary;
  const travelDigest = tierSha(travel);
  const obstacleDigest = tierSha({
    bodies, obstacles: walls, requirements, verdict, stop,
    rows: rows.map(({ id, status }) => ({ id, status })),
    contact: contact && { body: contact.body, obstacle: contact.obstacle },
  });
  const head = { schema: "mutiny.spatial/2", kind: "tier-pave", assumes: TIER_ASSUMES, arithmetic: TIER_ARITHMETIC, travelDigest, obstacleDigest } as const;
  const body = { ...head, travel, obstacles };
  return { ...body, digest: tierSha(head), storedDigest: tierSha(body) };
}

const index = (i: number, n: number) => Number.isInteger(i) && i >= 0 && i < n;
const scalar = (x: number) => Number.isFinite(x) && Math.abs(x) <= 1e9;
const xyz = [0, 1, 2] as const;
const vector = (p: V) => isArray(p) && p.length === 3 && xyz.every(k => scalar(p[k]));
const range = (q: I) => isArray(q) && q.length === 2 && scalar(q[0]) && scalar(q[1]) && q[0] <= q[1];
const natural = (n: number) => scalar(n) && Number.isInteger(n) && n > 0;
function named(items: readonly { id: string }[], cap: number) {
  return isArray(items) && items.length <= cap && Array.from(items).every(x => x !== null && x !== undefined
    && typeof x.id === "string" && x.id.length > 0) && new Set(items.map(x => x.id)).size === items.length;
}
function validTerm(t: TierDrive, unit: string, drivers: readonly TierDriver[]) {
  if (!index(t.driver, drivers.length)) return false;
  const input = present(drivers[t.driver]).unit;
  switch (t.kind) {
    case "gear": return unit === "deg" && input === "deg" && natural(t.teethIn) && natural(t.teethOut) && (t.sign === 1 || t.sign === -1);
    case "screw": return unit === "m" && input === "deg" && scalar(t.lead) && t.lead !== 0;
    case "roll": return unit === "m" && input === "deg" && scalar(t.radius) && t.radius > 0;
    case "rope": return unit === "m" && input === "m" && natural(t.parts);
    case "linear-cam": return unit === "deg" && input === "m" && scalar(t.degPerMetre) && t.degPerMetre !== 0;
    case "direct": return unit === input && scalar(t.factor) && t.factor !== 0;
    default: return false;
  }
}
/** Reject unknown joint laws, incompatible units and unconnected drivers before solving. */
export function tierProblem(f: TierFixture): string | null {
  try {
    const { drivers, joints, bodies, obstacles, requirements, maxDepth, maxLeaves } = f;
    if (!named(drivers, 12) || !drivers.length || drivers.some(d => !range(d.range) || !["deg", "m"].includes(d.unit))) return "drivers";
    if (!index(maxDepth, 41) || !natural(maxLeaves) || maxLeaves > 8192) return "budget";
    if (!named(joints, 64) || !joints.length) return "joints";
    const used = new Set<number>();
    for (const [i, j] of joints.entries()) {
      if (!index(j.parent + 1, i + 1) || !Number.isInteger(j.parent) || !vector(j.at) || !index(j.axis, 3)
          || !["R", "P", "plumb"].includes(j.kind) || !scalar(j.offset) || !isArray(j.terms) || j.terms.length > 12) return "frame";
      if (j.kind === "plumb" && (j.axis !== 2 || j.offset < 0 || j.terms.some(t => t.kind !== "rope" || present(drivers[t.driver]).range[0] < 0))) return "plumb";
      for (const t of j.terms) {
        if (!validTerm(t, j.kind === "R" ? "deg" : "m", drivers)) return "drive";
        used.add(t.driver);
      }
    }
    if (used.size !== drivers.length) return "unused-driver";
    if (!named(bodies, 64) || bodies.some(b => !index(b.frame, joints.length) || !vector(b.center) || !vector(b.half) || b.half.some(x => x <= 0))) return "body";
    if (!named(obstacles, 64) || obstacles.some(o => !vector(o.min) || !vector(o.max) || xyz.some(k => o.min[k] >= o.max[k]))) return "obstacle";
    if (!named(requirements, 64) || (!requirements.length && !(bodies.length && obstacles.length))) return "no-claim";
    for (const r of requirements) {
      const m = r.measure;
      if (!index(m.frame, joints.length) || ![">=", "<=", ">"].includes(r.relation) || !scalar(r.limit)) return "requirement";
      if (m.kind !== "joint" && !(m.kind === "position" && vector(m.point) && index(m.axis, 3))
          && !(m.kind === "span2" && index(m.other, joints.length) && vector(m.point) && vector(m.end))
          && !(m.kind === "distance2" && vector(m.point) && vector(m.target))) return "measure";
    }
    return null;
  } catch { return "shape"; }
}

// Exact successor rounding. Re-derive extrema at multiples of 90° (exact integers
// in this domain). Beyond it, return the full codomain without attempting reduction.
const floats = new Float64Array(1), bits = new BigUint64Array(floats.buffer);
function next(x: number) {
  if (x === 0) return Number.MIN_VALUE;
  if (!Number.isFinite(x)) throw new Error("nonfinite");
  floats[0] = x;
  bits[0] = present(bits[0]) + (x < 0 ? -1n : 1n);
  return present(floats[0]);
}
const widen = (a: number, b: number): I => [-next(-a), next(b)];
const fixed = (x: number): I => [x, x];
const plus = (a: I, b: I) => widen(a[0] + b[0], a[1] + b[1]);
const minus = (a: I, b: I) => widen(a[0] - b[1], a[1] - b[0]);
const times = (a: I, b: I) => {
  const ends = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]];
  return widen(Math.min(...ends), Math.max(...ends));
};
const divide = (a: I, n: number) => widen(a[0] / n, a[1] / n);
const square = (a: I): I => {
  const [l, h] = times(a, a);
  return [Math.max(l, 0), h];
};
const radians = divide([3.141592653589793, 3.1415926535897936], 180);
function endpoint(x: number, cosine: boolean): I {
  const k = Math.round(x / 90);
  const r = times(minus(fixed(x), fixed(90 * k)), radians);
  const q = ((k + Number(cosine)) % 4 + 4) % 4;
  const odd = q % 2 === 0, r2 = square(r);
  // Taylor through degree 19 or 20. The alternating remainder is
  // bounded by 0.8^21/21! < 1e-21 for either series here.
  let t = fixed(1);
  for (let i = odd ? 19 : 20; i > 1; i -= 2) t = minus(fixed(1), divide(times(r2, t), i * (i - 1)));
  t = plus(odd ? times(t, r) : t, [-1e-21, 1e-21]);
  return q >= 2 ? [-t[1], -t[0]] : t;
}
function wave([a, b]: I, cosine: boolean): I {
  if (a < -1e9 || b > 1e9 || b - a >= 360) return [-1, 1];
  const u = endpoint(a, cosine), v = endpoint(b, cosine);
  let lo = Math.min(u[0], v[0]), hi = Math.max(u[1], v[1]);
  for (let i = Math.floor(a / 90) - 1; i <= Math.floor(b / 90) + 1; i++) {
    if (90 * i < a || 90 * i > b) continue;
    const q = ((i + Number(cosine)) % 4 + 4) % 4;
    if (q === 1) hi = 1;
    if (q === 3) lo = -1;
  }
  return [Math.max(-1, lo), Math.min(1, hi)];
}
function motion(t: TierDrive, x: I) {
  switch (t.kind) {
    case "gear": return divide(times(x, fixed(t.sign * t.teethIn)), t.teethOut);
    case "roll": return times(times(x, radians), fixed(t.radius));
    case "rope": return divide(x, t.parts);
    case "linear-cam": return times(x, fixed(t.degPerMetre));
    case "screw": return divide(times(x, fixed(t.lead)), 360);
    case "direct": return times(x, fixed(t.factor));
  }
}
type Frame = { origin: I[]; basis: I[][]; joint: I };
function transform(f: Frame, p: V): I[] {
  return xyz.map(k => f.basis.reduce((sum, col, j) => plus(sum, times(present(col[k]), fixed(present(p[j])))), present(f.origin[k])));
}
function basisOver(model: TierTravel, input: Box) {
  const root: Frame = { origin: xyz.map(() => fixed(0)), basis: xyz.map(j => xyz.map(i => fixed(+(i === j)))), joint: fixed(0) };
  const frames: Frame[] = [];
  for (const j of model.joints) {
    const parent = frames[j.parent] ?? root, basis = parent.basis.slice();
    const joint = j.terms.reduce((value, t) => plus(value, motion(t, present(input[t.driver]))), fixed(j.offset));
    const origin = transform(parent, j.at);
    if (j.kind === "R") {
      const a = (j.axis + 1) % 3, b = (a + 1) % 3, u = present(basis[a]), v = present(basis[b]);
      const sin = wave(joint, false), cos = wave(joint, true);
      basis[a] = xyz.map(k => plus(times(cos, present(u[k])), times(sin, present(v[k]))));
      basis[b] = xyz.map(k => minus(times(cos, present(v[k])), times(sin, present(u[k]))));
    } else if (j.kind === "plumb") {
      origin[2] = minus(present(origin[2]), joint);
    } else {
      for (const k of xyz) origin[k] = plus(present(origin[k]), times(joint, present(present(basis[j.axis])[k])));
    }
    frames.push({ origin, basis: j.kind === "plumb" ? root.basis : basis, joint });
  }
  return frames;
}
function holds(outer: I, inner: I) {
  return isArray(outer) && outer.length === 2 && Number.isFinite(outer[0]) && Number.isFinite(outer[1])
    && outer[0] <= inner[0] && inner[1] <= outer[1];
}
function assertProof(ok: boolean, why: string): asserts ok {
  if (!ok) throw new Error(why);
}
function readLeaf(f: TierFixture, box: Box, leaf: TierLeaf) {
  const frames = basisOver(f, box);
  const count = f.bodies.length, pairs = count * f.obstacles.length;
  assertProof(isArray(leaf.centres) && isArray(leaf.swept) && isArray(leaf.axes) && isArray(leaf.values)
    && leaf.centres.length === count && leaf.swept.length === count && leaf.axes.length === pairs && leaf.values.length === f.requirements.length, "layout");
  let contact: TierSummary["contact"] = null, possible = false;
  for (const [b, body] of f.bodies.entries()) {
    const frame = present(frames[body.frame]), p = transform(frame, body.center);
    const c = present(leaf.centres[b]), bounds = present(leaf.swept[b]);
    assertProof(isArray(c) && c.length === 3 && isArray(bounds) && bounds.length === 3, "body");
    for (const k of xyz) {
      // Support of the local box along world axis k, using its three moving basis vectors.
      const radius = frame.basis.reduce((sum, axis, i) => plus(sum, times(present(axis[k]), [-present(body.half[i]), present(body.half[i])])), fixed(0));
      assertProof(holds(c[k], present(p[k])) && holds(bounds[k], plus(present(p[k]), radius)), "enclosure");
    }
    for (const [o, wall] of f.obstacles.entries()) {
      const code = present(leaf.axes[b * f.obstacles.length + o]);
      assertProof(Number.isInteger(code), "axis-code");
      if (code) {
        const k = Math.abs(code) - 1;
        assertProof(index(k, 3) && (code > 0 ? present(bounds[k])[1] < present(wall.min[k]) : present(bounds[k])[0] > present(wall.max[k])), "separator");
      } else {
        assertProof(code === 0 && !xyz.some(k => bounds[k][1] < wall.min[k] || bounds[k][0] > wall.max[k]), "missing-axis");
        if (xyz.every(k => c[k][0] > wall.min[k] && c[k][1] < wall.max[k])) contact ??= { body: body.id, obstacle: wall.id, at: box };
        else possible = true;
      }
    }
  }
  const results = f.requirements.map(({ measure: m, relation, limit }, i): TierResult => {
    const frame = present(frames[m.frame]), bound = present(leaf.values[i]);
    let value: I;
    if (m.kind === "joint") value = frame.joint;
    else {
      const p = transform(frame, m.point);
      if (m.kind === "position") value = present(p[m.axis]);
      else {
        const end = m.kind === "span2" ? transform(present(frames[m.other]), m.end) : m.target.map(fixed);
        value = xyz.reduce<I>((s, k) => plus(s, square(minus(present(p[k]), present(end[k])))), fixed(0));
      }
    }
    assertProof(holds(bound, value), "reading");
    const [lo, hi] = bound;
    if (relation === "<=") return hi <= limit ? "met" : lo > limit ? "short" : "not_proven";
    if (relation === ">") return lo > limit ? "met" : hi <= limit ? "short" : "not_proven";
    return lo >= limit ? "met" : hi < limit ? "short" : "not_proven";
  });
  return { results, contact, possible: possible && !contact };
}

function readProof(f: TierFixture, proof: TierProof): TierSummary {
  const rows = f.requirements.map<TierRow>(r => ({ id: r.id, status: "met", at: null }));
  let contact: TierSummary["contact"] = null;
  let leaves = 0, prefix = 0, unresolved = 0, splits = 0;
  let halt: TierStop = null, needsBudget = false;
  const visit = (node: TierProof, box: Box, depth: number) => {
    if ("split" in node) {
      const i = node.split;
      assertProof(index(i, box.length) && depth < f.maxDepth && ++splits < f.maxLeaves, "partition");
      const [a, b] = present(box[i]), mid = (a + b) / 2;
      assertProof(a < mid && mid < b && Object.keys(node).length === 3, "partition");
      const left = box.slice(), right = box.slice();
      left[i] = [a, mid]; right[i] = [mid, b];
      visit(node.left, left, depth + 1);
      visit(node.right, right, depth + 1);
      return;
    }
    assertProof(Object.keys(node).length === 4, "leaf");
    const read = readLeaf(f, box, node);
    contact ??= read.contact;
    const open = read.possible || read.results.includes("not_proven");
    if (open) {
      unresolved++;
      if (depth === f.maxDepth) halt ??= "depth-limit";
      else if (box.every(([a, b]) => (a + b) / 2 <= a || (a + b) / 2 >= b)) halt ??= "precision";
      else { halt ??= "leaf-budget"; needsBudget = true; }
    }
    if (prefix === leaves++ && !open && !read.contact && !read.results.includes("short")) prefix++;
    read.results.forEach((s, i) => {
      const row = present(rows[i]);
      if (row.status === "short") return;
      if (s === "short") { row.status = "short"; row.at = box; }
      else if (s === "not_proven") row.status = "not_proven";
    });
  };
  visit(proof, f.drivers.map(d => d.range), 0);
  assertProof(!needsBudget || leaves === f.maxLeaves, "unrefined");
  return { rows, leaves, prefix, unresolved, contact,
    verdict: contact || rows.some(r => r.status === "short") ? "blocked" : unresolved ? "not_proven" : "clear",
    stop: contact ? "contact" : rows.some(r => r.status === "short") ? "limit" : halt };
}

function isData(x: unknown): boolean {
  if (x === null || typeof x === "string" || typeof x === "boolean") return true;
  if (typeof x !== "object") return Number.isFinite(x);
  if (isArray(x)) return Object.keys(x).length === x.length && x.every(isData);
  return Object.values(x).every(isData);
}

/** Pass the receiving fixture to distinguish a valid proof of an old question. */
export function checkTierWitness(input: unknown, receiving?: TierFixture): TierCheck {
  try {
    const w = input as TierWitness;
    assertProof(isData(w), "non-json");
    assertProof(w.schema === "mutiny.spatial/2" && w.kind === "tier-pave", "schema");
    const { travel: t, obstacles: o } = w;
    const f: TierFixture = { drivers: t.drivers, joints: t.joints, maxDepth: t.maxDepth, maxLeaves: t.maxLeaves,
      bodies: o.bodies, obstacles: o.obstacles, requirements: o.requirements };
    const problem = tierProblem(f);
    assertProof(!problem, problem ?? "inputs");
    if (receiving) assertProof(canon(receiving) === canon(f), "stale");
    assertProof(canon(w) === canon(sealTier(t, o)), "seal");
    const summary = readProof(f, o.proof);
    assertProof(canon(o.summary) === canon(summary), "answer");
    return { status: "ok", summary };
  } catch (e) { return { status: "rejected", reason: e instanceof Error ? e.message : "malformed" }; }
}
