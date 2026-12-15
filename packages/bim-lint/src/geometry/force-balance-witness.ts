// SPDX-License-Identifier: Apache-2.0
/** Independent reader for the ideal deck/lip virtual-work requirement. */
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


type Obj = Record<string, unknown>;
type Band = readonly [number, number];
type Box = readonly [Band, Band];
const object = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);
const finite = (v: unknown, lo: number, hi: number): v is number =>
  typeof v === "number" && Number.isFinite(v) && lo <= v && v <= hi;
const interval = (v: unknown, lo = -1e9, hi = 1e9): v is Band =>
  Array.isArray(v) && v.length === 2 && finite(v[0], lo, hi) && finite(v[1], v[0], hi);
const bytes = new DataView(new ArrayBuffer(8));
function up(x: number) {
  if (x === 0) return Number.MIN_VALUE;
  bytes.setFloat64(0, x);
  bytes.setBigUint64(0, bytes.getBigUint64(0) + (x > 0 ? 1n : -1n));
  return bytes.getFloat64(0);
}
const down = (x: number) => -up(-x);
const enclose = (a: number, b: number): Band => [down(a), up(b)];
const plus = (a: Band, b: Band): Band => enclose(a[0] + b[0], a[1] + b[1]);
const minus = (a: Band, b: Band): Band => enclose(a[0] - b[1], a[1] - b[0]);
const times = (a: Band, b: Band): Band => {
  const p = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]];
  return enclose(Math.min(...p), Math.max(...p));
};
const point = (n: number): Band => [n, n];
function cosEndpoint(x: number): Band {
  // Forward sum, enclosing with degrees 18 (lower) and 16 (upper).
  const x2 = times(point(x), point(x));
  let sum: Band = [1, 1], term = sum, upper = 1;
  for (let k = 1; k <= 9; k++) {
    const denominator = (2 * k - 1) * (2 * k);
    term = times(times(term, x2), enclose(1 / denominator, 1 / denominator));
    sum = k % 2 ? minus(sum, term) : plus(sum, term);
    if (k === 8) upper = sum[1];
  }
  return [sum[0], upper];
}
const cos = (b: Band): Band => [cosEndpoint(b[1])[0], cosEndpoint(Math.max(0, b[0]))[1]];
const box = (v: unknown): v is Box => Array.isArray(v) && v.length === 2
  && interval(v[0], 0, 1.25) && interval(v[1], 0, 1.25) && up(v[0][1] + v[1][1]) <= 1.25;
const encloses = (a: Band, b: Band) => a[0] <= b[0] && b[1] <= a[1];
const eq = (a: unknown, b: unknown) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
export function checkForceBalanceWitness(value: unknown): { accepted: boolean; reason: string | null } {
  const fail = (reason: string) => ({ accepted: false, reason });
  try {
    if (!object(value) || value.schema !== "mutiny.spatial/2" || value.kind !== "force-balance-deck-lip"
      || !object(value.travel) || !object(value.obstacles)) return fail("shape");
    const { schema, kind, travel, obstacles, travelDigest, obstacleDigest } = value;
    const { verdict, rows, stop, failure, leaves } = obstacles;
    const witnessCell = object(failure) ? failure.cell : null;
    if (sha(travel) !== travelDigest || sha({ verdict, stop, rows, witnessCell }) !== obstacleDigest
      || value.digest !== sha({ schema, kind, travelDigest, obstacleDigest })
      || value.storedDigest !== sha({ schema, kind, travel, obstacles, travelDigest, obstacleDigest })) return fail("digest");
    const i = travel.input;
    if (!object(i) || !eq(i.driver, travel.requested) || !Array.isArray(leaves) || leaves.length > 256) return fail("shape");
    const { driver, deckLengthM, deckComM, lipComM, payloadOffsetM, deckWeightN, lipWeightN, payloadN, preloadNm, stiffnessNmPerRad, resistanceNm, limitNm, maxDepth } = i;
    if (!eq(rows, [{ key: "deck-opening-torque-margin", status: verdict, relation: ">=", limit: limitNm, units: "N*m" }])) return fail("row");
    if (!(box(driver) && finite(deckLengthM, .01, 10) && finite(deckComM, 0, deckLengthM)
      && finite(payloadOffsetM, 0, deckLengthM) && finite(lipComM, 0, 10)
      && interval(deckWeightN, 0, 1e6) && interval(lipWeightN, 0, 1e6) && interval(payloadN, 0, 1e6)
      && interval(preloadNm, 0, 1e6) && interval(stiffnessNmPerRad, 0, 1e6) && interval(resistanceNm, 0, 1e6)
      && finite(limitNm, 0, 1e6) && finite(maxDepth, 0, 8) && Number.isInteger(maxDepth))) {
      return verdict === "not_proven" && stop === "unsupported_input" && leaves.length === 0 && failure === null && travel.verified === null
        ? { accepted: true, reason: null } : fail("unsupported-input");
    }
    const floor = limitNm;
    const stiffness = stiffnessNmPerRad, preload = preloadNm, resistance = resistanceNm;
    const wd = deckWeightN, wl = lipWeightN, wp = payloadN;
    const d = deckComM, a = deckLengthM, b = lipComM, p = payloadOffsetM;
    function net([q, l]: Box): Band {
      // Independently differentiate each height, then multiply by its own force.
      const c = cos(q), h = cos(plus(q, l));
      const deck = times(wd, times(point(d), c));
      const lip = times(wl, plus(times(point(a), c), times(point(b), h)));
      const payload = times(wp, times(point(p), c));
      return minus(preload, plus(plus(times(stiffness, q), resistance), plus(plus(deck, lip), payload)));
    }
    if (verdict === "short") {
      if (stop !== null || travel.verified !== null || leaves.length || !object(failure) || failure.status !== "short"
        || !box(failure.cell) || !interval(failure.netNm) || failure.netNm[1] >= floor
        || failure.cell.some((v, k) => v[0] !== v[1] || !encloses(driver[k]!, v))
        || !encloses(failure.netNm, net(failure.cell))) return fail("failure-witness");
      return { accepted: true, reason: null };
    }
    if (failure !== null || (verdict !== "met" && verdict !== "not_proven")) return fail("verdict");
    const depthLimit = maxDepth;
    const leafRows: unknown[] = leaves;
    let cursor = 0, unknown = false;
    function walk(c: Box, depth: number): boolean {
      const leaf = leafRows[cursor];
      if (object(leaf) && eq(leaf.cell, c)) {
        cursor++;
        if (!interval(leaf.netNm) || !encloses(leaf.netNm, net(c))) return false;
        if (leaf.status === "met") return leaf.netNm[0] >= floor;
        if (leaf.status !== "not_proven" || leaf.netNm[0] >= floor || leaf.netNm[1] < floor) return false;
        unknown = true;
        return true;
      }
      if (depth >= depthLimit) return false;
      const axis = c[0][1] - c[0][0] >= c[1][1] - c[1][0] ? 0 : 1;
      const [lo, hi] = c[axis], m = (lo + hi) / 2;
      if (!(lo < m && m < hi)) return false;
      const left: [Band, Band] = [...c], right: [Band, Band] = [...c];
      left[axis] = [lo, m]; right[axis] = [m, hi];
      return walk(left, depth + 1) && walk(right, depth + 1);
    }
    if (!walk(driver, 0) || cursor !== leaves.length) return fail("coverage");
    return unknown
      ? verdict === "not_proven" && stop === "unresolved_margin" && travel.verified === null ? { accepted: true, reason: null } : fail("coverage-summary")
      : verdict === "met" && stop === null && eq(travel.verified, driver) ? { accepted: true, reason: null } : fail("coverage-summary");
  } catch { return fail("malformed"); }
}
