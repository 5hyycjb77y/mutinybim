// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for the scissor lift (scissor.ts, witness schema `mutiny.scissor/1`).
 *
 * ZERO IMPORTS. Its own interval arithmetic (each result rounded to nearest, then stepped one float outward), its own
 * atan, sin and cos (Math's, widened by 8 ulps), its own canonical JSON and SHA-256. From the declared fixture alone:
 *
 *  1. The tiling: cells contiguous in t = tan(θ/2), descending, the first starting at or above its own enclosure of
 *     tan(raised/2), every verified t inside (0, 1) (θ in (0°, 90°): the stage-equality lemma's root is unique).
 *  2. Each cell's poses in its own arithmetic, at both edges (sin θ = 2t/(1 + t²), cos θ = (1 − t²)/(1 + t²), the deck
 *     top, the slide, a stage's rise, the drive, the angle) and over the cell (the drive's slope, the gain): the stored
 *     bands must CONTAIN its own. Every decision then reads the stored (checked) bands.
 *  3. The drive's slope strictly of one sign in every cell; the drive inside its range; every deck piece and the arms'
 *     box clear of every obstacle (gap above 0 in its own arithmetic).
 *  4. The stop re-derived from the stop cell: drive-limit (the drive outside its range at the cell's lower edge, a
 *     requested pose, the cell clear), contact (the named piece strictly inside the named obstacle there, the pose
 *     drivable), singular-stop (the drive at the next halving point not separable from the drive at 0), and the
 *     not-proven stops (a weaker claim, accepted when its own numbers allow it).
 *  5. The verified range, the stop pose, the closest approach, the reduction's counts, the rows and the verdict,
 *     each recomputed and compared.
 * A refusal names the fault and the travel accepted before it: degrees of arm angle and mm of deck height (possibly
 * none: "accepts 0 mm").
 */

type Iv = readonly [number, number];
export type ScissorFault = "schema" | "digest" | "fixture" | "tiling" | "enclosure" | "slope" | "drive" | "clash" | "stop" | "range" | "reduction" | "rows" | "verdict";
export type ScissorCheck =
  | { readonly ok: true; readonly cells: number; readonly stop: string; readonly verdict: string; readonly status: readonly string[]; readonly accepted: { readonly deg: number; readonly mm: number } }
  | { readonly ok: false; readonly fault: ScissorFault; readonly detail: string; readonly accepted: { readonly deg: number; readonly mm: number } };

// ---------------------------------------------------------------- own interval arithmetic
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const nextDown = (x: number) => -nextUp(-x);
const iv = (lo: number, hi: number): Iv => [nextDown(lo), nextUp(hi)];
const pt = (x: number): Iv => [x, x];
const add = (a: Iv, b: Iv) => iv(a[0] + b[0], a[1] + b[1]);
const sub = (a: Iv, b: Iv) => iv(a[0] - b[1], a[1] - b[0]);
function mul(a: Iv, b: Iv): Iv {
  const p = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]];
  return iv(Math.min(...p), Math.max(...p));
}
function div(a: Iv, b: Iv): Iv {
  if (!(b[0] > 0 || b[1] < 0)) return [-Infinity, Infinity];
  const p = [a[0] / b[0], a[0] / b[1], a[1] / b[0], a[1] / b[1]];
  return iv(Math.min(...p), Math.max(...p));
}
const sqrt = (a: Iv): Iv => iv(Math.sqrt(Math.max(0, a[0])), Math.sqrt(Math.max(0, a[1])));
function widen(v: number, n = 8): Iv {
  let lo = v, hi = v;
  for (let i = 0; i < n; i++) { lo = nextDown(lo); hi = nextUp(hi); }
  return [lo, hi];
}
const PI: Iv = [Math.PI, nextUp(Math.PI)];
const holds = (outer: Iv, inner: Iv) => outer[0] <= inner[0] && inner[1] <= outer[1];
const hull = (a: Iv, b: Iv): Iv => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
const within = (x: Iv, lo: number, hi: number) => x[0] >= lo && x[1] <= hi;
const outside = (x: Iv, lo: number, hi: number) => x[1] < lo || x[0] > hi;
/** tan(θ/2) of a declared angle (θ ≤ 89°, so θ/2 in [0, 44.5°], where sin rises and cos falls). */
function tanHalf(deg: number): Iv {
  if (deg === 0) return [0, 0];
  const x = mul(pt(deg / 2), div(PI, pt(180))), s0 = widen(Math.sin(x[0])), s1 = widen(Math.sin(x[1])), c0 = widen(Math.cos(x[0])), c1 = widen(Math.cos(x[1]));
  return div([s0[0], s1[1]], [c1[0], c0[1]]);
}
/** Plain-float bounds, as the solver writes them (the same expressions, so the same bits). */
const up = (x: number) => x + Math.abs(x) * 2 ** -40 + 2 ** -1000;
const down = (x: number) => x - Math.abs(x) * 2 ** -40 - 2 ** -1000;

// ---------------------------------------------------------------- own canonical JSON + SHA-256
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
export const scissorSha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;
const same = (a: unknown, b: unknown) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));

// ---------------------------------------------------------------- the fixture
interface Box { id: string; x: [number, number]; z: [number, number] }
type Drive = { kind: "ram"; base: [number, number]; arm: { along: number; off: number }; closed: number; stroke: number } | { kind: "screw"; min: number; max: number };
interface Fx {
  stages: number; armLength: number; armDepth: number; baseHeight: number; deckOffset: number; at: number; drive: Drive;
  raised: number; stop: number; stowMax?: number; deck: Box[]; obstacles: Box[]; resolution: number;
}
function fixtureProblem(f: Fx): boolean {
  const num = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  const box = (b: Box) => !!b && typeof b.id === "string" && Array.isArray(b.x) && Array.isArray(b.z) && num(b.x[0]) && num(b.x[1]) && num(b.z[0]) && num(b.z[1]) && b.x[0] < b.x[1] && b.z[0] < b.z[1];
  if (!f || typeof f !== "object") return true;
  if (!(Number.isInteger(f.stages) && f.stages >= 1 && f.stages <= 8)) return true;
  if (![f.armLength, f.armDepth, f.baseHeight, f.deckOffset, f.at, f.raised, f.stop, f.resolution].every(num)) return true;
  if (!(f.armLength > 0 && f.armDepth >= 0 && f.armDepth < f.armLength)) return true;
  if (!(f.raised > 0 && f.raised <= 89 && f.stop >= 0 && f.stop < f.raised)) return true;
  if (!(f.resolution > 0 && (f.raised - f.stop) / f.resolution <= 4000)) return true;
  if (f.stowMax !== undefined && !num(f.stowMax)) return true;
  const d = f.drive;
  if (!d || (d.kind !== "ram" && d.kind !== "screw")) return true;
  if (d.kind === "ram") {
    if (!(Array.isArray(d.base) && num(d.base[0]) && num(d.base[1]) && d.arm && num(d.arm.along) && num(d.arm.off) && num(d.closed) && num(d.stroke))) return true;
    if (!(d.arm.along >= 0 && d.arm.along <= f.armLength && Math.abs(d.arm.off) <= f.armLength && d.closed > 0 && d.stroke > 0)) return true;
  } else if (!(num(d.min) && num(d.max) && d.min < d.max)) return true;
  if (!Array.isArray(f.deck) || !Array.isArray(f.obstacles) || f.deck.length > 40 || f.obstacles.length > 40) return true;
  return ![...f.deck, ...f.obstacles].every(box);
}

interface Point { t: number; deg: Iv; sin: Iv; cos: Iv; height: Iv; slide: Iv; rise: Iv; drive: Iv }
interface Cell { t: Iv; deg: Iv; sin: Iv; cos: Iv; height: Iv; slide: Iv; rise: Iv; drive: Iv; slope: Iv | null; gain: Iv | null }
interface StopCell extends Cell { at: Point; top?: Point; clash?: { piece: string; obstacle: string } }
interface Geo { ram: boolean; A0: Iv; u: Iv; v: Iv; lo: number; hi: number }
function geo(f: Fx): Geo {
  const d = f.drive;
  if (d.kind === "screw") return { ram: false, A0: pt(0), u: pt(0), v: pt(0), lo: d.min, hi: d.max };
  const a = pt(d.arm.along), c = pt(d.arm.off), qx = pt(d.base[0]), qz = pt(d.base[1]);
  return { ram: true, A0: add(add(mul(a, a), mul(c, c)), add(mul(qx, qx), mul(qz, qz))), u: add(mul(a, qx), mul(c, qz)), v: sub(mul(a, qz), mul(c, qx)), lo: d.closed, hi: d.closed + d.stroke };
}
const ramOf = (g: Geo, sin: Iv, cos: Iv) => sqrt(sub(g.A0, mul(pt(2), add(mul(cos, g.u), mul(sin, g.v)))));
function ownPoint(f: Fx, g: Geo, t: number): Omit<Point, "t"> {
  const tt = pt(t), t2 = mul(tt, tt), den = add(pt(1), t2);
  const sin = div(mul(pt(2), tt), den), cos = div(sub(pt(1), t2), den);
  const height = add(add(pt(f.baseHeight), pt(f.deckOffset)), mul(mul(pt(f.stages), pt(f.armLength)), sin));
  const slide = mul(pt(f.armLength), cos), rise = mul(pt(f.armLength), sin), a = widen(Math.atan(t));
  return { deg: mul(a, div(pt(360), PI)), sin, cos, height, slide, rise, drive: g.ram ? ramOf(g, sin, cos) : slide };
}
const KEYS = ["deg", "sin", "cos", "height", "slide", "rise", "drive"] as const;
/** The first stored band (of a point) that does not contain the checker's own, or null. */
function pointHolds(f: Fx, g: Geo, p: Point): string | null {
  const own = ownPoint(f, g, p.t);
  for (const k of KEYS) if (!holds(p[k], own[k])) return k;
  return null;
}
/** The cell's slope and gain over its stored sin and cos bands, in its own arithmetic. */
function ownSlope(f: Fx, g: Geo, sin: Iv, cos: Iv): { slope: Iv; gain: Iv } {
  const slope = g.ram ? div(sub(mul(sin, g.u), mul(cos, g.v)), ramOf(g, sin, cos)) : mul(pt(-f.armLength), sin);
  return { slope, gain: div(mul(mul(pt(f.stages), pt(f.armLength)), cos), slope) };
}
/** The first band of a cell that does not hold the checker's own (edges' hulls, then slope and gain), or null. */
function cellHolds(f: Fx, g: Geo, c: Cell): string | null {
  const a = ownPoint(f, g, c.t[0]), b = ownPoint(f, g, c.t[1]);
  for (const k of KEYS) if (!holds(c[k], hull(a[k], b[k]))) return k;
  const own = ownSlope(f, g, hull(a.sin, b.sin), hull(a.cos, b.cos));
  const finite = (x: Iv) => Number.isFinite(x[0]) && Number.isFinite(x[1]);
  if (c.slope === null) { if (finite(own.slope)) return "slope (stated unbounded, the checker's is bounded)"; }
  else if (!holds(c.slope, own.slope)) return "slope";
  if (c.gain !== null && !holds(c.gain, own.gain)) return "gain";
  return null;
}
const signOf = (s: Iv | null) => (s && s[0] > 0 ? 1 : s && s[1] < 0 ? -1 : 0);

// ---------------------------------------------------------------- clearance and contact (decided on the stored bands)
function pieces(f: Fx, b: { height: Iv; slide: Iv; rise: Iv }): { id: string; x: Iv; z: Iv }[] {
  const at = pt(f.at), half = pt(f.armDepth / 2);
  const ps = f.deck.map((p) => ({ id: p.id, x: add(at, [p.x[0], p.x[1]]), z: add(b.height, [p.z[0], p.z[1]]) }));
  const top = add(pt(f.baseHeight), mul(pt(f.stages), b.rise));
  ps.push({ id: "arms", x: [sub(at, half)[0], add(add(at, b.slide), half)[1]], z: [sub(pt(f.baseHeight), half)[0], add(top, half)[1]] });
  return ps;
}
/** The smallest gap between a piece and an obstacle over the bands, with the pair (gap > 0: clear). */
function gapOf(f: Fx, b: { height: Iv; slide: Iv; rise: Iv }): { gap: number; piece: string; obstacle: string } | null {
  let worst: { gap: number; piece: string; obstacle: string } | null = null;
  for (const p of pieces(f, b)) for (const o of f.obstacles) {
    const gap = Math.max(sub(pt(o.x[0]), p.x)[0], sub(p.x, pt(o.x[1]))[0], sub(pt(o.z[0]), p.z)[0], sub(p.z, pt(o.z[1]))[0]);
    if (!worst || gap < worst.gap) worst = { gap, piece: p.id, obstacle: o.id };
  }
  return worst;
}
function contactAt(f: Fx, p: Point, piece: string, obstacle: string): boolean {
  const o = f.obstacles.find((x) => x.id === obstacle);
  if (!o) return false;
  const inside = (x: Iv, z: Iv) => Math.min(sub(x, pt(o.x[0]))[0], sub(pt(o.x[1]), x)[0], sub(z, pt(o.z[0]))[0], sub(pt(o.z[1]), z)[0]) > 0;
  if (piece !== "arms") {
    const d = f.deck.find((x) => x.id === piece);
    if (!d) return false;
    const x0 = add(pt(f.at), pt(d.x[0])), x1 = add(pt(f.at), pt(d.x[1])), z0 = add(p.height, pt(d.z[0])), z1 = add(p.height, pt(d.z[1]));
    return Math.min(sub(x1, pt(o.x[0]))[0], sub(pt(o.x[1]), x0)[0], sub(z1, pt(o.z[0]))[0], sub(pt(o.z[1]), z0)[0]) > 0;
  }
  for (let k = 0; k <= f.stages; k++) {
    const z = add(pt(f.baseHeight), mul(pt(k), p.rise));
    if (inside(pt(f.at), z) || inside(add(pt(f.at), p.slide), z)) return true;
    if (k > 0 && inside(add(pt(f.at), mul(pt(0.5), p.slide)), add(pt(f.baseHeight), mul(pt(k - 0.5), p.rise)))) return true;
  }
  return false;
}

// ---------------------------------------------------------------- shape
const isIv = (x: unknown): x is Iv => Array.isArray(x) && x.length === 2 && typeof x[0] === "number" && typeof x[1] === "number" && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[0] <= x[1];
const pointShape = (p: unknown): p is Point => !!p && typeof p === "object" && typeof (p as Point).t === "number" && Number.isFinite((p as Point).t) && KEYS.every((k) => isIv((p as Point)[k]));
function cellShape(c: unknown): c is Cell {
  const x = c as Cell;
  return !!x && typeof x === "object" && isIv(x.t) && x.t[0] < x.t[1] && x.t[0] >= 0 && x.t[1] < 1 && KEYS.every((k) => isIv(x[k])) && (x.slope === null || isIv(x.slope)) && (x.gain === null || isIv(x.gain));
}

/** Re-check a scissor witness, imports none. */
export function checkScissorWitness(input: unknown): ScissorCheck {
  let accepted = { deg: 0, mm: 0 };
  const no = (fault: ScissorFault, detail: string): ScissorCheck => ({ ok: false, fault, detail, accepted });
  const w = input as { schema: string; arithmetic: string; fixture: Fx; cells: unknown[]; claims: any; assumes: unknown[]; digest: string };
  if (!w || typeof w !== "object" || w.schema !== "mutiny.scissor/1" || typeof w.arithmetic !== "string" || !Array.isArray(w.cells) || !w.claims || typeof w.claims !== "object" || !Array.isArray(w.assumes) || typeof w.digest !== "string")
    return no("schema", "not a mutiny.scissor/1 witness");
  const { digest, ...body } = w;
  if (scissorSha(body) !== digest) return no("digest", "the digest does not match the witness");
  const f = w.fixture, cl = w.claims;
  if (!w.cells.every(cellShape)) return no("schema", "a cell is malformed");
  const cells = w.cells as Cell[];
  if (fixtureProblem(f)) {
    if (cl.stop === "fixture-invalid" && !cells.length && cl.stopCell === null && cl.verified === null && cl.stopPose === null && cl.verdict === "not_proven")
      return { ok: true, cells: 0, stop: "fixture-invalid", verdict: "not_proven", status: [], accepted };
    return no("fixture", "the fixture is not one the solver accepts, and the witness does not say so");
  }
  if (cl.stop === "fixture-invalid") return no("fixture", "the fixture is valid, yet the witness says it is not");
  const g = geo(f), raisedT = tanHalf(f.raised), stopT = tanHalf(f.stop);
  const startH = ownPoint(f, g, raisedT[0]).height;
  // 1–3. The verified cells.
  let sign = 0;
  for (let k = 0; k < cells.length; k++) {
    const c = cells[k]!;
    if (k === 0 ? !(c.t[1] >= raisedT[1]) : c.t[1] !== cells[k - 1]!.t[0]) return no("tiling", k === 0 ? "the first cell starts below the raised pose" : `cell ${k} does not start where cell ${k - 1} ends`);
    if (!(c.t[0] > 0)) return no("tiling", `cell ${k} reaches θ = 0, the singular pose`);
    const bad = cellHolds(f, g, c);
    if (bad) return no("enclosure", `cell ${k}: the stated ${bad} does not contain the checker's own`);
    const s = signOf(c.slope);
    if (s === 0 || (sign !== 0 && s !== sign)) return no("slope", `cell ${k}: the drive is not proven monotone the walk's way`);
    sign = s;
    if (!within(c.drive, g.lo, g.hi)) return no("drive", `cell ${k}: the drive may leave its range [${g.lo}, ${g.hi}]`);
    const gp = gapOf(f, c);
    if (gp && !(gp.gap > 0)) return no("clash", `cell ${k}: ${gp.piece} may touch ${gp.obstacle} (gap ${gp.gap} mm)`);
    const end = ownPoint(f, g, c.t[0]);
    accepted = { deg: Math.max(0, f.raised - end.deg[1]), mm: Math.max(0, startH[0] - end.height[1]) };
  }
  // The stop pose and the verified range.
  const sp = cl.stopPose as Point | null;
  if (!pointShape(sp) || pointHolds(f, g, sp) !== null) return no("range", "the stop pose is missing or does not contain the checker's own");
  if (f.stop === 0 ? sp.t !== 0 : !(sp.t <= stopT[0] && sp.t >= stopT[0] * (1 - 2 ** -30))) return no("range", "the stop pose is not at the stop");
  const last = cells.at(-1);
  const low = cl.verified?.low as Point | undefined;
  if (last) {
    if (!cl.verified || cl.verified.start !== cells[0]!.t[1] || !pointShape(low) || low.t !== last.t[0] || pointHolds(f, g, low) !== null) return no("range", "the verified range is not the cells'");
  } else if (cl.verified !== null) return no("range", "a verified range is stated with no verified cell");
  // 4. The stop.
  const sc = cl.stopCell as StopCell | null;
  let stop: string;
  if (cl.stop === "certified") {
    if (sc !== null || !last || !(last.t[0] <= stopT[0]) || f.stop === 0) return no("stop", "the witness says certified, yet the cells do not reach the stop");
    stop = "certified";
  } else {
    if (!cellShape(sc) || !pointShape(sc.at)) return no("stop", "the stop cell is missing or malformed");
    if (last ? sc.t[1] !== last.t[0] : !(sc.t[1] >= raisedT[1])) return no("stop", "the stop cell is not the next cell");
    const bad = cellHolds(f, g, sc) ?? pointHolds(f, g, sc.at);
    if (bad) return no("enclosure", `the stop cell: the stated ${bad} does not contain the checker's own`);
    // A witness pose must be one the lift is asked to reach: at or above the stop.
    const requested = f.stop === 0 ? sc.at.t > 0 : sc.at.t >= stopT[1];
    const s = signOf(sc.slope), monotone = s !== 0 && (sign === 0 || s === sign);
    const gp = gapOf(f, sc);
    switch (cl.stop) {
      case "singular-stop":
        if (!(f.stop === 0 && sc.t[0] === 0 && sc.at.t === sc.t[1] / 2 && !(sc.at.drive[0] > sp.drive[1] || sc.at.drive[1] < sp.drive[0])))
          return no("stop", "singular-stop: not the cell [0, t] with the drive at t/2 inseparable from the drive at 0");
        break;
      case "drive-toggle":
        if (monotone) return no("stop", "drive-toggle: the checker finds the drive monotone the walk's way");
        break;
      case "start-out-of-range":
        if (last || !pointShape(sc.top) || sc.top.t !== sc.t[1] || pointHolds(f, g, sc.top) !== null || within(sc.top.drive, g.lo, g.hi)) return no("stop", "start-out-of-range: the checker finds the start pose's drive in range");
        break;
      case "drive-limit":
        if (!(sc.at.t === sc.t[0] && requested && monotone && outside(sc.at.drive, g.lo, g.hi))) return no("stop", "drive-limit: the drive is not proven out of range at a requested pose");
        if (gp && !(gp.gap > 0)) return no("clash", `drive-limit: ${gp.piece} may touch ${gp.obstacle} before the limit`);
        break;
      case "drive-limit-unresolved":
        if (!(sc.at.t === sc.t[0] && !within(sc.at.drive, g.lo, g.hi))) return no("stop", "drive-limit-unresolved: the checker finds the drive in range");
        break;
      case "contact":
        if (!(sc.at.t === sc.t[0] && requested && monotone && within(sc.drive, g.lo, g.hi) && sc.clash && contactAt(f, sc.at, sc.clash.piece, sc.clash.obstacle)))
          return no("clash", "contact: the stated contact is not proven by the checker at a drivable, requested pose");
        break;
      case "contact-possible": {
        if (!sc.clash) return no("stop", "contact-possible: no pair named");
        const pc = pieces(f, sc).find((p) => p.id === sc.clash!.piece), o = f.obstacles.find((x) => x.id === sc.clash!.obstacle);
        const gap = pc && o ? Math.max(sub(pt(o.x[0]), pc.x)[0], sub(pc.x, pt(o.x[1]))[0], sub(pt(o.z[0]), pc.z)[0], sub(pc.z, pt(o.z[1]))[0]) : Infinity;
        if (!(gap <= 2e-6)) return no("stop", "contact-possible: the checker finds the named pair clear");
        break;
      }
      default:
        return no("stop", `an unknown stop ${String(cl.stop)}`);
    }
    stop = cl.stop;
    if (stop !== "contact" && stop !== "contact-possible" && sc.clash !== undefined) return no("stop", "a clash is named on a stop that is not a contact");
  }
  // 5. The claims.
  const closest = low ? { deg: up(low.deg[1] - f.stop), mm: up(low.height[1] - sp.height[0]) } : null;
  if (!same(cl.closest, closest)) return no("range", "the closest approach is not the verified range's");
  if (!same(cl.requested, { deg: [f.stop, f.raised] })) return no("range", "the requested range is not the fixture's");
  const n = f.stages;
  if (!same(cl.reduction, { unknowns: 6 * n + 9, rows: 2 * (6 * n + 8) + 1, redundant: 6 * n + 8, reduced: "t = tan(θ/2), every pose explicit" })) return no("reduction", "the reduction's counts are not the checker's");
  const rows = rowsOf(f, stop, low ?? null, sp, stop === "certified" ? null : sc);
  if (!same(cl.rows, rows)) return no("rows", "the stated rows are not the checker's");
  const verdict = stop === "certified" || stop === "drive-limit" ? "clear" : stop === "contact" ? "blocked" : "not_proven";
  if (cl.verdict !== verdict) return no("verdict", `stated ${cl.verdict}, the checker finds ${verdict}`);
  return { ok: true, cells: cells.length, stop, verdict, status: rows.map((r) => r.status), accepted };
}

function rowsOf(f: Fx, stop: string, low: Point | null, sp: Point, sc: StopCell | null): { status: string }[] {
  const ended = stop === "drive-limit" || stop === "contact", req = `The lift folds from ${f.raised}° to its fold stop at ${f.stop}°`;
  const rows: { id: string; requirement: string; unit: string; required: number; achieved: [number | null, number | null]; status: string; shortfall: { deg: number; mm: number } | null }[] = [];
  if (stop === "certified" && low) rows.push({ id: "reaches-folded-stop", requirement: req, unit: "deg", required: f.stop, achieved: [low.deg[0], low.deg[1]], status: "met", shortfall: null });
  else if (ended && sc) rows.push({ id: "reaches-folded-stop", requirement: req, unit: "deg", required: f.stop, achieved: [sc.at.deg[0], sc.deg[1]], status: "short", shortfall: { deg: down(sc.at.deg[0] - f.stop), mm: down(sc.at.height[0] - sp.height[1]) } });
  else rows.push({ id: "reaches-folded-stop", requirement: req, unit: "deg", required: f.stop, achieved: [null, low ? low.deg[1] : null], status: "not_proven", shortfall: null });
  if (f.stowMax !== undefined) {
    const X = f.stowMax, r = `The deck top comes down to ${X} mm or lower`;
    if (low && low.height[1] <= X) rows.push({ id: "stow-height", requirement: r, unit: "mm", required: X, achieved: [low.height[0], low.height[1]], status: "met", shortfall: null });
    else if (stop === "certified" && low && low.height[0] > X) rows.push({ id: "stow-height", requirement: r, unit: "mm", required: X, achieved: [low.height[0], low.height[1]], status: "short", shortfall: { deg: 0, mm: down(low.height[0] - X) } });
    else if (ended && sc && sc.at.height[0] > X) rows.push({ id: "stow-height", requirement: r, unit: "mm", required: X, achieved: [sc.at.height[0], sc.height[1]], status: "short", shortfall: { deg: 0, mm: down(sc.at.height[0] - X) } });
    else rows.push({ id: "stow-height", requirement: r, unit: "mm", required: X, achieved: [null, low ? low.height[1] : null], status: "not_proven", shortfall: null });
  }
  return rows;
}
