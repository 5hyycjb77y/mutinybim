// SPDX-License-Identifier: Apache-2.0
/**
 * Zero-import reader, independent of the solver: exact dyadic inputs, exact
 * rational endpoints for the alternating sine/cosine brackets, and its own
 * force-balance algebra. It neither trusts the stored bounds nor grades on a
 * floating-point comparison slack. Resealing an edited claim is not a proof.
 */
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
export const wedgeSha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;
const same = (a: unknown, b: unknown) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));

type Q = Readonly<{ n: bigint; d: bigint }>;
type Box = readonly [Q, Q];
type Band = readonly [number, number];
type Specimen = readonly [number, number, number, number, number];
type Dict = Record<string, unknown>;
type Fault = "schema" | "fixture" | "range" | "rows" | "enclosure" | "witness" | "verdict" | "digest";
export type HeldWedgeCheck =
  | { readonly ok: true; readonly status: readonly string[]; readonly verified: Band | null; readonly verdict: string; readonly stop: string }
  | { readonly ok: false; readonly fault: Fault; readonly detail: string };
const bad = (fault: Fault, detail: string): HeldWedgeCheck => ({ ok: false, fault, detail });

const abs = (n: bigint) => n < 0n ? -n : n;
function q(n: bigint, d = 1n): Q {
  if (d === 0n) throw new RangeError("zero denominator");
  if (n === 0n) return { n: 0n, d: 1n };
  if (d < 0n) { n = -n; d = -d; }
  let a = abs(n), b = d;
  while (b !== 0n) { const t = a % b; a = b; b = t; }
  return { n: n / a, d: d / a };
}
function numberQ(x: number): Q {
  const buffer = new DataView(new ArrayBuffer(8));
  buffer.setFloat64(0, x);
  const bits = buffer.getBigUint64(0), rawE = Number((bits >> 52n) & 2047n);
  const sig = (bits & ((1n << 52n) - 1n)) | (rawE === 0 ? 0n : 1n << 52n);
  const e = (rawE || 1) - 1075, n = bits >> 63n ? -sig : sig;
  return e >= 0 ? q(n << BigInt(e)) : q(n, 1n << BigInt(-e));
}
const plus = (a: Q, b: Q) => q(a.n * b.d + b.n * a.d, a.d * b.d);
const minus = (a: Q, b: Q) => plus(a, { n: -b.n, d: b.d });
const times = (a: Q, b: Q) => q(a.n * b.n, a.d * b.d);
const over = (a: Q, b: Q) => q(a.n * b.d, a.d * b.n);
const order = (a: Q, b: Q) => a.n * b.d - b.n * a.d;

/** Calculate exact consecutive partial sums (odd truncation below, even above).
 * Each term has magnitude no larger than its predecessor over [0,1/2].
 */
function angleBoxes(a: number): { sin: Box; cos: Box } {
  const x = numberQ(a), xx = times(x, x);
  const get = (parity: 0 | 1): Box => {
    let t = parity ? x : q(1n), y = t, upper = t;
    for (let k = 1; k <= 7; k++) {
      const n = 2 * k + parity;
      t = over(times(t, xx), q(BigInt(n * (n - 1))));
      y = k % 2 ? minus(y, t) : plus(y, t);
      if (k === 6) upper = y;
    }
    return [y, upper];
  };
  return { sin: get(1), cos: get(0) };
}
function calc(angle: ReturnType<typeof angleBoxes>, [, m, weight, demand, pull]: Specimen): readonly [Box, Box, Box] {
  const { sin, cos } = angle, mu = numberQ(m), W = numberQ(weight), D = numberQ(demand), P = numberQ(pull);
  // Separate normal and tangential forces, never using solver's computed friction ratios.
  const normal: Box = [times(W, cos[0]), times(W, cos[1])];
  const required: Box = [plus(times(W, sin[0]), D), plus(times(W, sin[1]), D)];
  const capacity: Box = [times(mu, normal[0]), times(mu, normal[1])];
  const hold: Box = [minus(capacity[0], required[1]), minus(capacity[1], required[0])];
  return [
    [minus(mu, over(sin[1], cos[0])), minus(mu, over(sin[0], cos[1]))],
    hold,
    [minus(P, hold[1]), minus(P, hold[0])],
  ];
}
function dict(x: unknown): x is Dict { return x !== null && typeof x === "object" && !Array.isArray(x); }
function keys(x: Dict, k: readonly string[]): boolean {
  return Object.keys(x).length === k.length && k.every((s) => Object.hasOwn(x, s));
}
const isBand = (x: unknown): x is Band => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite) && x[0] <= x[1];
const fields = ["angleRad", "mu", "weightN", "downhillLoadN", "releasePullN"] as const;
const rules = [["self-lock", ">=", "ratio"], ["holds-load", ">=", "N"], ["releases", ">", "N"]] as const;
const assumptions = [
  "Rigid non-tipping slider with one planar Coulomb static contact.",
  "Independent specimen bands; the complete Cartesian box is checked.",
  "Demand and commanded pull act downhill tangent to the plane; pull is absent during hold.",
  "Release means onset of sliding only, not travel or dynamic braking.",
];
const encloses = (b: Band, a: Box) => order(numberQ(b[0]), a[0]) <= 0n && order(numberQ(b[1]), a[1]) >= 0n;

function readWitness(w: unknown): HeldWedgeCheck {
  const envelopeFields = ["schema", "kind", "travel", "obstacles", "assumes", "travelDigest", "obstacleDigest", "requested", "verified", "verdict", "stop", "rows", "digest", "storedDigest"];
  if (!dict(w) || !keys(w, envelopeFields) || w.schema !== "mutiny.spatial/2" || w.kind !== "held-wedge"
    || !Array.isArray(w.obstacles) || w.obstacles.length !== 0 || !same(w.assumes, assumptions)) return bad("schema", "wedge envelope or assumptions");
  const f = w.travel;
  if (!dict(f) || !keys(f, fields) || !fields.every((k) => isBand(f[k]))) return bad("fixture", "expected five authored bands");
  const bands = fields.map((k) => f[k] as Band);
  const [a, m, W, D, P] = bands as [Band, Band, Band, Band, Band];
  const supported = a[0] >= 0 && a[1] <= 0.5 && m[0] >= 0 && m[1] <= 4 && m[0] < m[1]
    && W[0] > 0 && W[1] <= 1e8 && D[0] >= 0 && D[1] <= 1e8 && P[0] >= 0 && P[1] <= 1e8;
  if (!same(w.requested, a)) return bad("range", "requested range not reproduced");
  if (!Array.isArray(w.rows) || w.rows.length !== rules.length) return bad("rows", "wrong row count");
  // d(math)/d(angle) has fixed sign: d(mu cos(a)-sin(a))/da = -mu sin(a)-cos(a)<0.
  // All other axes enter each margin multiaffinely. The two values per axis thus
  // suffice for the continuous whole box; none of these checks assumes an interpolation.
  const endpoints = supported ? a.map(angleBoxes) : [];
  const corners = endpoints.length ? Array.from({ length: 32 }, (_, j) => {
    const point = bands.map((b, k) => b[j >> k & 1]!) as unknown as Specimen;
    return { point, margins: calc(endpoints[j & 1]!, point) };
  }) : [];
  const grades: string[] = [], declaredRows: Dict[] = [];
  for (let j = 0; j < rules.length; j++) {
    const row: unknown = w.rows[j], [id, relation, unit] = rules[j]!;
    if (!dict(row) || !keys(row, ["id", "relation", "unit", "limit", "status", "stored", "witness"]) || row.id !== id
      || row.relation !== relation || row.unit !== unit || row.limit !== 0
      || (row.status !== "met" && row.status !== "short" && row.status !== "not_proven")) return bad("rows", id);
    let specimen: unknown = null;
    if (!supported) {
      if (row.status !== "not_proven" || row.stored !== null || row.witness !== null) return bad("fixture", "unsupported claim");
    } else {
      const b = row.stored;
      if (!isBand(b) || !corners.every((x) => encloses(b, x.margins[j]!))) return bad("enclosure", id);
      const allPass = howMet(relation, b);
      if (row.status === "met") {
        if (!allPass || row.witness !== null) return bad("rows", id);
      } else if (row.status === "short") {
        const v = row.witness;
        if (allPass || !dict(v) || !keys(v, ["specimen", "stored"]) || !isBand(v.stored)
          || !howShort(relation, v.stored)) return bad("witness", id);
        const point = corners.find((c) => same(c.point, v.specimen));
        if (!point || !encloses(v.stored, point.margins[j]!)) return bad("witness", id);
        specimen = point.point;
      } else if (allPass || row.witness !== null) return bad("rows", id);
    }
    grades.push(row.status);
    declaredRows.push({ id, relation, unit, limit: 0, status: row.status, witness: specimen });
  }
  const verdict = grades.includes("short") ? "short" : grades.includes("not_proven") ? "not_proven" : "met";
  const stop = !supported ? "unsupported-domain" : grades.includes("not_proven") ? "margin-unresolved" : "done";
  const verified = stop === "done" ? a : null;
  if (!same(w.verified, verified)) return bad("range", "verified range not reproduced");
  if (w.verdict !== verdict || w.stop !== stop) return bad("verdict", "summary disagrees with rows");
  const { digest, storedDigest, ...body } = w;
  const { travel, obstacles, ...declared } = body;
  if (w.travelDigest !== wedgeSha(travel) || w.obstacleDigest !== wedgeSha(obstacles)
    || digest !== wedgeSha({ ...declared, rows: declaredRows }) || storedDigest !== wedgeSha(body)) return bad("digest", "seal mismatch");
  return { ok: true, status: grades, verified, verdict, stop };
}
const howMet = (relation: string, b: Band) => relation === ">=" ? b[0] >= 0 : b[0] > 0;
const howShort = (relation: string, b: Band) => relation === ">=" ? b[1] < 0 : b[1] <= 0;

export function checkHeldWedgeWitness(value: unknown): HeldWedgeCheck {
  try { return readWitness(value); } catch { return bad("schema", "not a plain JSON receipt"); }
}
