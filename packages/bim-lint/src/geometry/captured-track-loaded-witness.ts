// SPDX-License-Identifier: Apache-2.0
/** Independent reader for the loaded Scotch-yoke capture, no imports. */
function sortKeys(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(sortKeys);
  if (x !== null && typeof x === "object") {
    return Object.fromEntries(Object.entries(x).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([k, v]) => [k, sortKeys(v)]));
  }
  return x;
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
const sha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;

type Span = readonly [number, number];
type Guide = {
  halfWidthMm: number; endsMm: Span; pinRadiusMm: number; headRadiusMm: number;
  unloadedOffsetMm: Span; normalLoadN: Span; lateralStiffnessNPerMm: Span;
};
type Input = {
  range: Span; radiusMm: number; guide: Guide; preloadN: Span; rateNPerMm: Span;
  strokeMm: Span; axialResistanceN: Span; friction: Span; maxReturnTorqueNm: number; maxDepth: number;
};
const names = ["left-gap", "right-gap", "lower-end-gap", "upper-end-gap", "retainer-overlap",
  "stroke-lower", "stroke-upper", "positive-return", "torque-headroom"] as const;
const f = (n: number) => Number.isFinite(n) && Math.abs(n) <= 1e8;
const span = (a: Span) => Array.isArray(a) && a.length === 2 && a.every(f) && a[0] <= a[1];
const nonnegative = (a: Span) => span(a) && a[0] >= 0;
const valid = (v: Input) => {
  const g = v.guide;
  return [v.radiusMm, v.maxReturnTorqueNm, g.halfWidthMm, g.pinRadiusMm, g.headRadiusMm].every(n => f(n) && n > 0)
    && [v.preloadN, v.rateNPerMm, v.axialResistanceN, v.friction, g.lateralStiffnessNPerMm].every(nonnegative)
    && g.lateralStiffnessNPerMm[0] >= 1e-5 && [g.endsMm, v.strokeMm, g.unloadedOffsetMm, g.normalLoadN, v.range].every(span)
    && g.endsMm[0] < g.endsMm[1] && 0 <= v.range[0] && v.range[0] < v.range[1] && v.range[1] <= 1
    && Number.isInteger(v.maxDepth) && 0 <= v.maxDepth && v.maxDepth <= 12;
};
const phi = 2 ** -53 * (1 + 2 ** -52);
const enclosure = (l: number, h: number): Span =>
  [l - (phi * Math.abs(l) + Number.MIN_VALUE), h + (phi * Math.abs(h) + Number.MIN_VALUE)];
const c = (n: number): Span => [n, n];
const sum = (a: Span, b: Span) => enclosure(a[0] + b[0], a[1] + b[1]);
const diff = (a: Span, b: Span) => enclosure(a[0] - b[1], a[1] - b[0]);
const inv = (a: Span) => enclosure(1 / a[1], 1 / a[0]); // denominators validated positive
const prod = (a: Span, b: Span) => {
  const corners = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]];
  return enclosure(Math.min(...corners), Math.max(...corners));
};
const magnitude = ([a, b]: Span): Span => [a > 0 || b < 0 ? Math.min(Math.abs(a), Math.abs(b)) : 0, Math.max(Math.abs(a), Math.abs(b))];
function recalc(v: Input, q: Span): readonly Span[] | null {
  const geometry = (t: number) => {
    if (t === 0) return [c(v.radiusMm), c(0)] as const;
    if (t === 1) return [c(0), c(v.radiusMm)] as const;
    const t2 = enclosure(t * t, t * t), d = inv(sum(c(1), t2));
    return [prod(c(v.radiusMm), prod(diff(c(1), t2), d)), prod(c(v.radiusMm), prod(c(t + t), d))] as const;
  };
  const [[, x0], [y0]] = geometry(q[0]), [[x1], [, y1]] = geometry(q[1]);
  const x: Span = [Math.max(x1, 0), Math.min(x0, v.radiusMm)];
  const y: Span = [Math.max(y0, 0), Math.min(y1, v.radiusMm)];
  const g = v.guide;
  if (!span(y)) return null;
  const offset = sum(g.unloadedOffsetMm, prod(g.normalLoadN, inv(g.lateralStiffnessNPerMm)));
  const flank = diff(c(g.halfWidthMm), c(g.pinRadiusMm));
  const spring = sum(v.preloadN, prod(v.rateNPerMm, x));
  const torque = prod(diff(prod(diff(spring, v.axialResistanceN), y), prod(prod(v.friction, magnitude(g.normalLoadN)), x)), inv(c(1000)));
  const rows = [
    sum(flank, offset), diff(flank, offset), diff(diff(y, c(g.endsMm[0])), c(g.pinRadiusMm)),
    diff(diff(c(g.endsMm[1]), y), c(g.pinRadiusMm)),
    diff(diff(c(g.headRadiusMm), c(g.halfWidthMm)), magnitude(offset)),
    diff(x, c(v.strokeMm[0])), diff(c(v.strokeMm[1]), x), torque, diff(c(v.maxReturnTorqueNm), torque),
  ];
  return rows.every(p => p.every(Number.isFinite) && p[0] <= p[1]) ? rows : null;
}
const strict = [true, true, true, true, true, false, false, true, false];
export function verifyLoadedYoke(receipt: unknown, expectedInput?: unknown) {
  try {
    const r = receipt as { schema: string; kind: string; input: Input; digest: string; storedDigest: string;
      verdict: string; stop: string | null; verifiedRange: Span | null; failure: unknown; cells: unknown; rows: unknown };
    if (r.schema !== "mutiny.spatial/2" || r.kind !== "loaded-captured-yoke") return false;
    const { digest, cells, storedDigest, ...head } = r;
    if (sha(head) !== digest || sha({ ...head, digest, cells }) !== storedDigest) return false;
    const v = r.input;
    if (expectedInput !== undefined && sha(v) !== sha(expectedInput)) return false;
    const proof: { range: Span; bounds: readonly Span[] }[] = [];
    let failure: { q: number; row: string } | null = null;
    function replay(q: Span, d: number): string | null {
      const b = recalc(v, q);
      if (!b) return "unsupported-input";
      if (b.every(([lo], i) => strict[i] ? lo > 0 : lo >= 0)) {
        proof.push({ range: q, bounds: b }); return null;
      }
      const half = q[0] + (q[1] - q[0]) / 2;
      for (const at of [q[0], half, q[1]]) {
        const p = recalc(v, [at, at]);
        if (!p) return "unsupported-input";
        for (let i = 0; i < p.length; i++) if (strict[i] ? p[i]![1] <= 0 : p[i]![1] < 0) {
          failure = { q: at, row: names[i]! }; return "witnessed-limit";
        }
      }
      if (d === v.maxDepth || half === q[0] || half === q[1]) return "budget";
      return replay([q[0], half], d + 1) ?? replay([half, q[1]], d + 1);
    }
    const stop = valid(v) ? replay(v.range, 0) : "unsupported-input";
    const hit = failure as { q: number; row: string } | null;
    const verdict = stop === null ? "met" : stop === "witnessed-limit" ? "short" : "not proven";
    const verifiedRange = proof.length ? [v.range[0], proof[proof.length - 1]!.range[1]] : null;
    const rows = names.map((key, i) => ({ key, relation: strict[i] ? ">" : "≥", limit: 0,
      units: i >= 7 ? "N·m" : "mm", status: verdict === "met" ? verdict : hit?.row === key ? "short" : "not proven" }));
    return sha(head) === sha({ schema: r.schema, kind: r.kind, input: v, verdict, stop, verifiedRange, failure, rows })
      && sha(proof) === sha(cells);
  } catch {
    return false;
  }
}
