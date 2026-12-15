// SPDX-License-Identifier: Apache-2.0
/** Standalone reader: evaluate each guard at both extreme specimens.
 * No solver, input parsers, or arithmetic helpers are shared.
 */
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
type State = "free" | "latched" | "released";
type Status = "met" | "short" | "not_proven";
const arr = (x: unknown): x is readonly unknown[] => Array.isArray(x);
const obj = (x: unknown): x is Obj => x !== null && typeof x === "object" && !arr(x);
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const limits = (x: unknown): x is readonly [number, number] =>
  arr(x) && x.length === 2 && fin(x[0]) && fin(x[1]);
const mode = (x: unknown): x is State => x === "free" || x === "latched" || x === "released";
const same = (x: unknown, y: unknown) => JSON.stringify(sortKeys(x)) === JSON.stringify(sortKeys(y));
const bad = (reason: "shape" | "digest" | "mode-claim") => ({ ok: false, reason } as const);

function read(w: unknown) {
  if (!obj(w) || w.schema !== "mutiny.spatial/2" || w.kind !== "held-mode" ||
      !obj(w.travel) || !obj(w.travel.input) || !obj(w.obstacles)) return bad("shape");
  const { schema, kind, travel, obstacles } = w;
  const { observations: _proof, ...asserted } = obstacles;
  const travelDigest = sha(travel), obstacleDigest = sha(asserted);
  if (w.travelDigest !== travelDigest || w.obstacleDigest !== obstacleDigest ||
      w.digest !== sha({ schema, kind, travelDigest, obstacleDigest }) ||
      w.storedDigest !== sha({ schema, kind, travel, obstacles, travelDigest, obstacleDigest })) return bad("digest");
  const { start, trip, reset, stops, steps } = w.travel.input;
  if (!limits(trip) || !limits(reset) || !limits(stops) || !fin(start) || !arr(steps) ||
      steps.length > 256 || Array.from(steps).some(s => !obj(s) || !fin(s.to) || !mode(s.expect)))
    return bad("shape");
  const count = steps.length;
  let status: Status = "met", reason: string | null = null, failure: Obj | null = null, accepted = 0;
  const observations: Obj[] = [];
  if (trip[0] > trip[1] || reset[0] > reset[1] || stops[0] > stops[1] || reset[1] >= trip[0] || !(stops[0] <= reset[0] && trip[1] <= stops[1]) ||
      !(stops[0] <= start && start < trip[0]) || count < 1) {
    status = "not_proven"; reason = "invalid-declaration";
  } else {
    let prior: State = "free", from = start;
    for (let i = 0; i < count; i++) {
      const data = steps[i];
      if (!obj(data) || !fin(data.to) || !mode(data.expect)) return bad("shape");
      const { to, expect } = data, step = i + 1;
      if (Math.min(from, to) < stops[0] || Math.max(from, to) > stops[1]) {
        status = "short"; reason = "travel-stop"; failure = { step, at: to, reason, observed: null }; break;
      }
      if (prior === "released") { status = "not_proven"; reason = "beyond-single-cycle"; break; }
      const entering: boolean = prior === "free";
      const guard: readonly [number, number] = entering ? trip : reset;
      const hits: boolean[] = guard.map(q => entering ? from < q && q <= to : to <= q && q < from);
      if (hits[0] !== hits[1]) {
        status = "not_proven"; reason = entering ? "trip-guard-ambiguous" : "release-guard-ambiguous"; break;
      }
      const crossing: readonly [number, number] | null = hits[0] ? guard : null;
      const end: State = crossing ? entering ? "latched" : "released" : prior;
      observations.push({ step, from, to, prior, end, expect, crossing });
      if (end !== expect) {
        status = "short"; reason = "unexpected-end-mode"; failure = { step, at: to, reason, observed: end }; break;
      }
      accepted++; prior = end; from = to;
    }
  }
  if (!same(travel.requested, [0, count]) || !same(travel.verified, accepted ? [0, accepted] : null) ||
      !same(obstacles, { status, reason, observations, failure })) return bad("mode-claim");
  return { ok: true, status } as const;
}

export function checkHeldMode(witness: unknown) {
  try { return read(witness); } catch { return bad("shape"); }
}
