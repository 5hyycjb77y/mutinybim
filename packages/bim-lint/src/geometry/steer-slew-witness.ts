// SPDX-License-Identifier: Apache-2.0
/**
 * Standalone M143 slew reader. No imports. Different rounding primitive (one IEEE
 * predecessor/successor), Taylor trig and corner projection recheck the submitted
 * coverage. Obstacle-centre/claimed-point interiors are actual contact, never an AABB hit.
 */
type Iv = readonly [number, number];
type V2 = readonly [Iv, Iv];

const { isFinite: finite } = Number;
const { min, max, abs, floor, ceil, round } = Math;
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const nextDown = (x: number) => -nextUp(-x);
const widen = (l: number, h: number): Iv => [nextDown(l), nextUp(h)];
const pt = (x: number): Iv => [x, x];
const ZERO: Iv = [0, 0], ONE: Iv = [1, 1], UNIT: Iv = [-1, 1];
const zero = (a: Iv) => a[0] === 0 && a[1] === 0;
const add = (a: Iv, b: Iv): Iv => zero(a) ? b : zero(b) ? a : widen(a[0] + b[0], a[1] + b[1]);
const neg = (a: Iv): Iv => [-a[1], -a[0]];
const sub = (a: Iv, b: Iv): Iv => add(a, neg(b));
function mul(a: Iv, b: Iv): Iv {
  if (zero(a) || zero(b)) return ZERO;
  if (a[0] === 1 && a[1] === 1) return b;
  if (b[0] === 1 && b[1] === 1) return a;
  const p = a[0] * b[0], q = a[0] * b[1], r = a[1] * b[0], s = a[1] * b[1];
  return widen(min(p, q, r, s), max(p, q, r, s));
}
function div(a: Iv, b: Iv): Iv {
  return b[0] > 0 || b[1] < 0 ? mul(a, widen(1 / b[1], 1 / b[0])) : [-Infinity, Infinity];
}
function sq(a: Iv): Iv {
  const l = a[0] * a[0], h = a[1] * a[1];
  return [a[0] <= 0 && a[1] >= 0 ? 0 : max(0, nextDown(min(l, h))), nextUp(max(l, h))];
}
const apart = (a: Iv, b: Iv) => a[1] < b[0] || b[1] < a[0];

// The binary64 lower endpoint is the double below pi; its successor is above.
const PI: Iv = [3.141592653589793, 3.1415926535897936];
const QUARTER_TURN: Iv = [PI[0] / 2, PI[1] / 2];
const TRIG_LIMIT = 2 ** 20;
const TAYLOR_TAIL: Iv = [-(2 ** -60), 2 ** -60];

function trigReduced(x: Iv): V2 {
  // Through degree 19 (sin) and 20 (cos), evaluated with interval
  // coefficients in Horner form. At |x| <= 1 the alternating remainder
  // is <= 1/21! or 1/22!, respectively, both < 2^-60.
  const x2 = sq(x);
  let s = ONE, c = ONE;
  for (let i = 9; i >= 1; i--) s = sub(ONE, div(mul(x2, s), pt(2 * i * (2 * i + 1))));
  for (let i = 10; i >= 1; i--) c = sub(ONE, div(mul(x2, c), pt((2 * i - 1) * (2 * i))));
  return [add(mul(x, s), TAYLOR_TAIL), add(c, TAYLOR_TAIL)];
}
function trigPoint(x: number): V2 {
  if (x === 0) return [ZERO, ONE];
  if (!(abs(x) <= TRIG_LIMIT)) return [UNIT, UNIT];
  const q = round(x / QUARTER_TURN[0]), r = sub(pt(x), mul(pt(q), QUARTER_TURN));
  if (!(r[0] >= -1 && r[1] <= 1)) return [UNIT, UNIT];
  const [s, c] = trigReduced(r);
  switch (((q % 4) + 4) % 4) {
    case 0: return [s, c];
    case 1: return [c, neg(s)];
    case 2: return [neg(s), neg(c)];
    default: return [neg(c), s];
  }
}
function trig(t: Iv): V2 {
  if (!(abs(t[0]) <= TRIG_LIMIT && abs(t[1]) <= TRIG_LIMIT && t[1] - t[0] <= 7)) return [UNIT, UNIT];
  const [sl, cl] = trigPoint(t[0]), [sh, ch] = trigPoint(t[1]);
  const s = [max(-1, min(sl[0], sh[0])), min(1, max(sl[1], sh[1]))] as [number, number];
  const c = [max(-1, min(cl[0], ch[0])), min(1, max(cl[1], ch[1]))] as [number, number];
  // Divide by an enclosure of pi/2. Any critical quarter-turn k lies
  // at an integer in this quotient, including peaks at a closed endpoint.
  const q = div(t, QUARTER_TURN);
  for (let k = ceil(q[0]); k <= floor(q[1]); k++) {
    switch (((k % 4) + 4) % 4) {
      case 0: c[1] = 1; break;
      case 1: s[1] = 1; break;
      case 2: c[0] = -1; break;
      case 3: s[0] = -1; break;
    }
  }
  return [s, c];
}
function rotate(p: V2, heading: Iv): V2 {
  const [s, c] = trig(heading);
  return [sub(mul(p[0], c), mul(p[1], s)), add(mul(p[0], s), mul(p[1], c))];
}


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
const sha = (x: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(x)))}`;

type Rect = readonly [number, number, number, number];
type Body = "front" | "rear";
type Obs = { readonly id: string; readonly rect: Rect };
type Leg = { readonly toRad: number; readonly durationS: number };
type Cell = { readonly leg: number; readonly fromRad: number; readonly toRad: number };
type Input = { readonly axleSpanMm: number; readonly frontBody: Rect; readonly rearBody: Rect;
  readonly hingeLimitRad: number; readonly legs: readonly Leg[] };
type Obj = Record<string, unknown>;

const assumesExpected = [
  "Planar ideal non-slip axle centers; fixed front axle at the origin, equal axle-to-hinge spans, initially straight.",
  "Gamma is front yaw minus rear yaw. Each positive-duration leg has constant hinge rate.",
  "Only declared rectangular bodies and static rectangular obstacles. No limiting actuator rates, loads, slip, turning circle, or chassis self-contact claims.",
];

const rec = (x: unknown): x is Obj => x !== null && typeof x === "object" && !Array.isArray(x);
const number = (x: unknown, cap: number): x is number => typeof x === "number" && finite(x) && abs(x) <= cap;
const rect = (x: unknown): x is Rect => Array.isArray(x) && x.length === 4 &&
  x.every(n => number(n, 1e7)) && x[0]! < x[1]! && x[2]! < x[3]!;
const legs = (v: unknown): v is Leg[] => Array.isArray(v) && v.length >= 1 && v.length <= 32 &&
  v.every(l => rec(l) && number(l.durationS, 3600) && l.durationS > 0);
const shape = (v: Obj): v is Input & Obj => number(v.axleSpanMm, 1e7) && v.axleSpanMm > 0 &&
  number(v.hingeLimitRad, 1.25) && v.hingeLimitRad >= 0 && rect(v.frontBody) && rect(v.rearBody) &&
  legs(v.legs) && v.legs.every(l => number(l.toRad, 1.25));
const obstaclesOK = (v: unknown): v is Obs[] => Array.isArray(v) && v.length <= 32 &&
  v.every(o => rec(o) && typeof o.id === "string" && /^[\w.-]{1,64}$/u.test(o.id) && rect(o.rect)) &&
  new Set(v.map(o => o.id)).size === v.length;
const same = (a: unknown, b: unknown) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
const between = (n: number, a: number, b: number) => min(a, b) <= n && n <= max(a, b);
const strictlyInside = (x: Iv, a: number, b: number) => a < x[0] && x[1] < b;
const bad = (reason: "shape" | "seal" | "physics" | "receiving") => ({ ok: false, reason } as const);

function poses(x: Input, g: Iv) {
  const [s, c] = trig(mul(pt(.5), g));
  const theta = div(s, c), back = sub(theta, g);
  const h = rotate([pt(-x.axleSpanMm), ZERO], theta);
  return { h, front: theta, rear: back };
}
function separated(x: Input, obs: readonly Obs[], a: number, b: number): boolean {
  const p = poses(x, [min(a, b), max(a, b)]);
  for (const body of ["front", "rear"] as const) {
    const [l, r, d, u] = body === "front" ? x.frontBody : x.rearBody;
    const corners = [[l, d], [l, u], [r, d], [r, u]] as const;
    const intervals: V2[] = corners.map(([xi, yi]) => {
      const [rx, ry] = rotate([pt(xi), pt(yi)], p[body]);
      return [add(p.h[0], rx), add(p.h[1], ry)];
    });
    const span = (i: 0 | 1): Iv => [min(...intervals.map(p => p[i][0])), max(...intervals.map(p => p[i][1]))];
    const iX = span(0), iY = span(1);
    if (obs.some(({ rect: [l, r, d, u] }) => !(apart(iX, [l, r]) || apart(iY, [d, u])))) return false;
  }
  return true;
}

function hit(x: Input, items: readonly Obs[], c: Obj, ranges: readonly Cell[]): boolean {
  if (!number(c.leg, 32) || !Number.isInteger(c.leg) || !number(c.atRad, 1.25) || !Array.isArray(c.pointMm) ||
      c.pointMm.length !== 2 || !c.pointMm.every(q => number(q, 1e7)) ||
      (c.body !== "front" && c.body !== "rear")) return false;
  const leg = ranges[c.leg], obstacle = items.find(i => i.id === c.obstacle);
  if (!leg || !obstacle || !between(c.atRad, leg.fromRad, leg.toRad)) return false;
  const [mx, my] = c.pointMm as [number, number], [ox0, ox1, oy0, oy1] = obstacle.rect;
  if (!(ox0 < mx && mx < ox1 && oy0 < my && my < oy1)) return false;
  const p = poses(x, pt(c.atRad));
  const transformed = rotate([sub(pt(mx), p.h[0]), sub(pt(my), p.h[1])], neg(p[c.body as Body]));
  const [l, r, d, u] = c.body === "front" ? x.frontBody : x.rearBody;
  return strictlyInside(transformed[0], l, r) && strictlyInside(transformed[1], d, u);
}

export function checkSteerSlewWitness(value: unknown, options?: { readonly receiving?: unknown }) {
  if (!rec(value) || value.schema !== "mutiny.spatial/2" || value.kind !== "steer-slew" ||
      !same(value.assumes, assumesExpected) || !rec(value.travel) || !rec(value.obstacles)) return bad("shape");
  const w = value, travel = value.travel, o = value.obstacles;
  if (!rec(travel.input) || !rec(travel.hinge) || !Array.isArray(o.cells) || o.cells.length > 2048 ||
      !(o.contact === null || rec(o.contact))) return bad("shape");
  const { schema, kind, assumes, travelDigest, obstacleDigest, digest, storedDigest } = w;
  const { cells: _cells, contact, ...obstacleClaim } = o;
  if (!(contact === null || rec(contact))) return bad("shape");
  if (travelDigest !== sha(travel) ||
      obstacleDigest !== sha({ ...obstacleClaim, contact: contact ? { leg: contact.leg, body: contact.body, obstacle: contact.obstacle } : null }) ||
      digest !== sha({ schema, kind, assumes, travelDigest, obstacleDigest }) ||
      storedDigest !== sha({ schema, kind, assumes, travel, obstacles: o, travelDigest, obstacleDigest })) return bad("seal");
  const x = travel.input, items = o.items;
  if (options?.receiving !== undefined && !same(options.receiving, { ...x, obstacles: items })) return bad("receiving");
  const requested = legs(x.legs) ? [0, x.legs.reduce((a, t) => a + t.durationS, 0)] : null;
  if (!same(requested, travel.requestedRange)) return bad("physics");
  if (!shape(x) || !obstaclesOK(items)) {
    if (o.verdict !== "not proven" || o.stop !== "unsupported-input" || o.cells.length || o.contact ||
        travel.verifiedRange !== null || !same(travel.hinge, {
          status: "not proven", limitRad: x.hingeLimitRad, maximumRad: null, firstRejectedLeg: null,
        })) return bad("physics");
    return { ok: true, verdict: "not proven", checkedRange: null } as const;
  }

  // The affine driver reaches every angle between waypoints exactly once (except
  // dwell, which is a point). Reachable travel ends on the first hard-stop crossing.
  const ranges: Cell[] = [];
  let rejected: number | null = null;
  for (let i = 0, from = 0; i < x.legs.length; i++) {
    const goal = x.legs[i]!.toRad, can = abs(goal) <= x.hingeLimitRad;
    const to = can ? goal : goal > 0 ? x.hingeLimitRad : -x.hingeLimitRad;
    ranges.push({ leg: i, fromRad: from, toRad: to });
    if (!can) { rejected = i; break; }
    from = to;
  }
  const hinge = { status: rejected === null ? "met" : "short", limitRad: x.hingeLimitRad,
    maximumRad: max(...x.legs.map(l => abs(l.toRad))), firstRejectedLeg: rejected };
  if (!same(travel.hinge, hinge)) return bad("physics");

  let nextLeg = 0, cursor = 0, checkedRange: { leg: number; toRad: number } | null = null;
  for (const cell of o.cells as unknown[]) {
    const segment = ranges[nextLeg];
    if (!segment || !rec(cell) || cell.leg !== nextLeg || cell.fromRad !== cursor ||
        !number(cell.toRad, 1.25) || !between(cell.toRad, cursor, segment.toRad) ||
        (cursor === cell.toRad && cursor !== segment.toRad)) return bad("physics");
    if (!separated(x, items, cursor, cell.toRad)) return bad("physics");
    checkedRange = { leg: nextLeg, toRad: cell.toRad };
    cursor = cell.toRad;
    if (cursor === segment.toRad) { nextLeg++; cursor = ranges[nextLeg]?.fromRad ?? cursor; }
  }
  if (!same(travel.verifiedRange, checkedRange)) return bad("physics");
  const full = nextLeg === ranges.length;
  if (contact !== null) {
    if (o.verdict !== "blocked" || o.stop !== "contact" || full || !hit(x, items, contact, ranges)) return bad("physics");
  } else if (full) {
    if (rejected === null ? o.verdict !== "clear" || o.stop !== null : o.verdict !== "not proven" || o.stop !== "hinge-stop") return bad("physics");
  } else if (o.verdict !== "not proven" || (o.stop !== "overlap-unresolved" && o.stop !== "sweep-budget")) return bad("physics");
  return { ok: true, verdict: o.verdict as "clear" | "blocked" | "not proven", checkedRange } as const;
}
