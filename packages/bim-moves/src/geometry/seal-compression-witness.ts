// SPDX-License-Identifier: Apache-2.0
/** Independent reader for the ideal opposed seal preload requirement. No imports. */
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


type Interval = readonly [number, number];
type Input = {
  leadMmPerTurn: number; stopsMm: Interval; turns: Interval;
  seals: readonly { gapMm: Interval; stiffnessNPerMm: Interval; requiredCompressionMm: Interval;
    maxLinearCompressionMm: number; requiredPreloadN: Interval }[];
};
const iv = (x: unknown): x is Interval => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite) && x[0] <= x[1];
const positive = (x: Interval) => iv(x) && x[0] >= 0;
const channel = new Float64Array(1);
const word = new BigUint64Array(channel.buffer);
function successor(x: number) {
  if (!Number.isFinite(x)) return x;
  if (!x) return Number.MIN_VALUE;
  channel[0] = x;
  word[0] = word[0]! + (x < 0 ? -1n : 1n);
  return channel[0]!;
}
const predecessor = (x: number) => -successor(-x);
const underOver = (a: Interval, b: Interval) => a[1] < b[0] || a[0] > b[1];
const contained = (a: Interval, b: Interval) => a[0] >= b[0] && a[1] <= b[1];
function derive(x: Input) {
  const empty = { compressionMm: null, preloadN: null, witness: null };
  const unknown = (stop: string) => ({ ...empty, state: "not-proven", stop });
  if (!iv(x.turns) || !iv(x.stopsMm) || !(x.leadMmPerTurn > 0) || !Number.isFinite(x.leadMmPerTurn)
    || !Array.isArray(x.seals) || x.seals.length !== 2 || x.seals.some(s => !positive(s.gapMm)
      || !positive(s.stiffnessNPerMm) || !positive(s.requiredCompressionMm) || !positive(s.requiredPreloadN)
      || !Number.isFinite(s.maxLinearCompressionMm) || s.maxLinearCompressionMm < s.requiredCompressionMm[1])) {
    return [unknown("invalid-input"), unknown("invalid-input")];
  }
  const steps = x.turns.map(q => {
    const t = x.leadMmPerTurn * q;
    return [predecessor(t), successor(t)] as const;
  });
  const stroke: Interval = [steps[0]![0], steps[1]![1]];
  if (!iv(stroke)) return [unknown("numeric-range"), unknown("numeric-range")];
  const blocked = steps.findIndex(p => underOver(p, x.stopsMm));
  if (blocked !== -1) {
    const row = { ...empty, state: "short", stop: "screw-stop", witness: { turns: x.turns[blocked], reason: "screw-stop" } };
    return [row, row];
  }
  if (!contained(stroke, x.stopsMm)) return [unknown("screw-stop-uncertain"), unknown("screw-stop-uncertain")];
  return x.seals.map(s => {
    // Monotonicity: advance increases closure, gap decreases it, and both
    // nonnegative closure and stiffness increase ideal reaction.
    const closing = ([l, h]: Interval): Interval => [
      Math.max(0, predecessor(l - s.gapMm[1])),
      Math.max(0, successor(h - s.gapMm[0])),
    ];
    const reaction = ([l, h]: Interval): Interval | null => h > s.maxLinearCompressionMm ? null : [
      Math.max(0, predecessor(s.stiffnessNPerMm[0] * l)),
      successor(s.stiffnessNPerMm[1] * h),
    ];
    const compressionMm = closing(stroke), preloadN = reaction(compressionMm);
    if (!iv(compressionMm) || (preloadN !== null && !iv(preloadN))) return unknown("numeric-range");
    for (let i = 0; i < steps.length; i++) {
      const c = closing(steps[i]!);
      const p = reaction(c);
      const fail = c[0] > s.maxLinearCompressionMm ? "bottomed"
        : underOver(c, s.requiredCompressionMm) ? "compression-limit"
        : p && underOver(p, s.requiredPreloadN) ? "preload-limit" : null;
      if (fail) return { compressionMm, preloadN, state: "short", stop: fail, witness: { turns: x.turns[i], reason: fail } };
    }
    const met = preloadN && contained(preloadN, s.requiredPreloadN) && contained(compressionMm, s.requiredCompressionMm);
    return { compressionMm, preloadN, state: met ? "met" : "not-proven",
      stop: met ? null : preloadN ? "limit-straddled" : "law-out-of-domain", witness: null };
  });
}
export function verifySealCompression(receipt: unknown, expectedInput?: unknown): boolean {
  try {
    const rec = receipt as { schema: unknown; kind: unknown; input: Input; answer: unknown; digest: unknown; storedDigest: unknown };
    const { schema, kind, input, answer, digest, storedDigest } = rec;
    if (Object.keys(rec).length !== 6 || schema !== "mutiny.spatial/2" || kind !== "dual-seal-screw") return false;
    if (expectedInput !== undefined && sha(expectedInput) !== sha(input)) return false;
    if (sha({ schema, kind, input, answer, digest }) !== storedDigest) return false;
    const rows = derive(input);
    const state = rows.some(r => r.state === "short") ? "short" : rows.every(r => r.state === "met") ? "met" : "not-proven";
    const verifiedTurns = state === "met" ? input.turns : null;
    if (sha({ rows, state, verifiedTurns }) !== sha(answer)) return false;
    return sha({ schema, kind, input, answer: { state, verifiedTurns,
      rows: rows.map(row => ({ state: row.state, stop: row.stop, witness: row.witness })) } }) === digest;
  } catch {
    return false;
  }
}
