// SPDX-License-Identifier: Apache-2.0
/** Independent reader for a declared ordered sequence of load holders. */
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
const obj = (v: unknown): v is Obj => v !== null && typeof v === "object" && !Array.isArray(v);
const finite = (v: unknown, cap = 1e8): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= cap;
const pair = (v: unknown, cap = 1e8): v is Band => Array.isArray(v) && v.length === 2
  && finite(v[0], cap) && finite(v[1], cap) && v[0] <= v[1];
const eq = (a: unknown, b: unknown) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
const bits = new DataView(new ArrayBuffer(8));
function up(x: number) {
  if (x === 0) return Number.MIN_VALUE;
  bits.setFloat64(0, x);
  bits.setBigUint64(0, bits.getBigUint64(0) + (x > 0 ? 1n : -1n));
  return bits.getFloat64(0);
}
const down = (x: number) => -up(-x);
type Holder = { id: string; engages: Band; releases: Band; capacityN: Band };
function parse(v: unknown): Holder | null {
  if (!obj(v) || typeof v.id !== "string" || !/^[a-z][a-z0-9-]{0,30}$/.test(v.id)
    || !pair(v.engages) || !pair(v.releases) || !pair(v.capacityN)
    || v.engages[1] > v.releases[0] || v.capacityN[0] < 0) return null;
  return { id: v.id, engages: v.engages, releases: v.releases, capacityN: v.capacityN };
}

export function checkLoadedHandoverWitness(value: unknown): { accepted: boolean; reason: string | null } {
  const pass = { accepted: true, reason: null };
  const fail = (reason: string) => ({ accepted: false, reason });
  try {
    if (!obj(value) || value.schema !== "mutiny.spatial/2" || value.kind !== "loaded-handover" || !obj(value.request) || !obj(value.result)) return fail("shape");
    const { schema, kind, request, result, travelDigest, obstacleDigest } = value;
    const { verdict, stop, failure, verified, cells, transfers } = result;
    if (sha(request) !== travelDigest || sha({ verdict, stop, failure, verified }) !== obstacleDigest
      || sha({ schema, kind, travelDigest, obstacleDigest }) !== value.digest
      || sha({ schema, kind, request, result, travelDigest, obstacleDigest }) !== value.storedDigest) return fail("digest");
    if (!Array.isArray(cells) || !Array.isArray(transfers)) return fail("shape");
    const { domain, loadN } = request;
    const holders = Array.isArray(request.holders) && request.holders.length <= 16 ? request.holders.map(parse) : [];
    if (!holders.length || holders.some(h => !h) || new Set(holders.map(h => h?.id)).size !== holders.length ||
      !pair(domain) || !(domain[0] < domain[1]) || !pair(loadN) || loadN[0] <= 0) {
      return verdict === "not_proven" && stop === "unsupported_input" && verified === null
        && failure === null && !cells.length && !transfers.length ? pass : fail("unsupported-input");
    }
    const active = holders as Holder[];
    const [start, end] = domain;
    const boundary = new Set([start, end]);
    for (const h of active) for (const t of [...h.engages, ...h.releases]) if (start < t && t < end) boundary.add(t);
    const cuts = Array.from(boundary).sort((a, b) => a - b);
    if (cells.length !== cuts.length - 1 || transfers.length !== active.length - 1) return fail("tiling");
    let prefix = end, open = true;
    let found: unknown = null;
    for (let k = 1; k < cuts.length; k++) {
      const a = cuts[k - 1]!, b = cuts[k]!;
      let worst = 0, best = 0;
      const must: string[] = [], may: string[] = [];
      for (const h of active) {
        // Whole closed cell supported in every realization; use its worst capacity.
        if (a >= h.engages[1] && b <= h.releases[0]) {
          worst = Math.max(worst, h.capacityN[0]); must.push(h.id);
        }
        // Open interval intersection checks best realization; isolated meeting points are not support for an open cell.
        if (Math.max(a, h.engages[0]) < Math.min(b, h.releases[1])) {
          best = Math.max(best, h.capacityN[1]); may.push(h.id);
        }
      }
      const grade = worst >= loadN[1] ? "met" : best < loadN[0] ? "short" : "not_proven";
      if (!eq(cells[k - 1], { range: [a, b], guaranteed: must, possible: may, supportN: [worst, best], status: grade })) return fail("cell-physics");
      if (grade !== "met" && open) { prefix = a; open = false; }
      if (grade === "short" && !found) found = { kind: "drop", range: [a, b] };
    }
    let pending = false, bad: unknown = null;
    for (let k = 1; k < active.length; k++) {
      const a = active[k - 1]!, b = active[k]!, t = transfers[k - 1];
      const guaranteedClose = Math.min(end, a.releases[0], b.releases[0]);
      const guaranteedOpen = Math.max(start, a.engages[1], b.engages[1]);
      const possibleClose = Math.min(end, a.releases[1], b.releases[1]);
      const possibleOpen = Math.max(start, a.engages[0], b.engages[0]);
      const grade = guaranteedClose > guaranteedOpen ? "met" : possibleClose <= possibleOpen ? "short" : "not_proven";
      if (!obj(t) || t.from !== a.id || t.to !== b.id || t.status !== grade || !pair(t.overlap, 3e8)
        || t.overlap[0] > down(guaranteedClose - guaranteedOpen) || t.overlap[1] < up(possibleClose - possibleOpen)) return fail("overlap-physics");
      if (grade === "not_proven") pending = true;
      if (grade === "short" && !bad) bad = { kind: "no_overlap", from: a.id, to: b.id };
    }
    const expected = found || bad;
    const grade = expected ? "short" : !open || pending ? "not_proven" : "met";
    const why = found ? "drop" : bad ? "no_overlap" : !open ? "capacity_or_holder_state_uncertain" : pending ? "overlap_uncertain" : null;
    const span = bad || pending || prefix === start ? null : [start, prefix];
    return grade === verdict && why === stop && eq(failure, expected) && eq(verified, span) ? pass : fail("summary");
  } catch { return fail("malformed"); }
}
