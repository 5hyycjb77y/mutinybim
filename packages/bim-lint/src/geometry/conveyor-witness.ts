// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for the baggage handoff (conveyor.ts, witness schema `mutiny.handoff/1`): a vehicle proof's end
 * pose hands a suitcase to a roller bed (M238) and a pivot-arm diverter (M274) sweeps it into a chute; one row says
 * whether it lands there.
 *
 * ZERO IMPORTS. Its own interval arithmetic (each result rounded to nearest, then stepped one float outward), its own
 * cos, sin and atan (Math's, widened by 8 ulps; the peaks of cos and sin located with a slack), its own canonical JSON
 * and SHA-256. It re-derives the whole chain from the inputs, stage by stage, and accepts a stage only when every
 * enclosure the witness states CONTAINS its own, and every classification the witness states is the one its own
 * arithmetic finds on the stated numbers. Each stage is then fed the stated (checked) numbers, so the two readers
 * classify the same boxes. What it re-derives:
 *
 *  0. The digest over everything but `digest`; the vehicle part's travel digest (the vehicle travel as moves-answer.ts
 *     travelDigestOf hashes it, tagged "mutiny.travel/1") against the digest the handoff was sealed with: a handoff
 *     sealed against another vehicle run is STALE. The vehicle proof's own clearance claims are path-witness.ts's to
 *     re-check; here the travel must be certified to its end and its stated verdict clear, or nothing is claimed.
 *  1. cart: the second trailer's end pose, by its own method, not the solver's: the tug's pose in closed form over each
 *     straight and arc (the rear-axle midpoint on a circle about the turn centre), and both drawbar angles by scalar
 *     comparison fences (a piecewise-linear lower fence whose slope is the infimum of the angle's rate over the box
 *     the fence sweeps, likewise an upper; the second angle's rate taken over the first's band in the step):
 *       ψ₁' = κ − (sin ψ₁ − e₁κ cos ψ₁)/L₁,   ψ₂' = ω₁ − (v₁ sin ψ₂ − e₂ω₁ cos ψ₂)/L₂,
 *       ω₁ = (sin ψ₁ − e₁κ cos ψ₁)/L₁,  v₁ = cos ψ₁ + e₁κ sin ψ₁   (per unit of the tug's rear-axle path).
 *     Each band must stay strictly within its drawbar's limit. The step is halved from 16 mm until the stated band
 *     holds its own, down to 0.5 mm; past that it refuses (fail closed).
 *  2. bag-start, 3. rollers, 4. diverter, 5. row: as conveyor.ts states them, in its own arithmetic.
 *
 * A refusal names the stage and the stages accepted before it (the accepted prefix, possibly empty).
 */

type Iv = readonly [number, number];
type B2 = { readonly u: Iv; readonly v: Iv };
export type HandoffFault = "schema" | "digest" | "stale" | "vehicle" | "cart" | "bag-start" | "rollers" | "diverter" | "row";
export const HANDOFF_CHECK_STAGES = ["cart", "bag-start", "rollers", "diverter", "row"] as const;
export type HandoffCheckStage = (typeof HANDOFF_CHECK_STAGES)[number];
export type HandoffCheck =
  | { readonly ok: true; readonly accepted: readonly HandoffCheckStage[]; readonly status: string; readonly stop: string; readonly stepMm: number | null }
  | { readonly ok: false; readonly accepted: readonly HandoffCheckStage[]; readonly fault: HandoffFault; readonly detail: string };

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
const neg = (a: Iv): Iv => [-a[1], -a[0]];
function mul(a: Iv, b: Iv): Iv {
  const p = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]];
  return iv(Math.min(...p), Math.max(...p));
}
function div(a: Iv, b: Iv): Iv | null {
  if (!(b[0] > 0 || b[1] < 0)) return null;
  const p = [a[0] / b[0], a[0] / b[1], a[1] / b[0], a[1] / b[1]];
  return iv(Math.min(...p), Math.max(...p));
}
const sqrtI = (a: Iv): Iv => [Math.max(0, nextDown(Math.sqrt(Math.max(0, a[0])))), nextUp(Math.sqrt(Math.max(0, a[1])))];
const absI = (x: Iv): Iv => (x[0] >= 0 ? x : x[1] <= 0 ? [-x[1], -x[0]] : [0, Math.max(-x[0], x[1])]);
function widen(v: number, n = 8): Iv {
  let lo = v, hi = v;
  for (let i = 0; i < n; i++) { lo = nextDown(lo); hi = nextUp(hi); }
  return [lo, hi];
}
function trig(f: (x: number) => number, peak: number, t: Iv): Iv {
  if (!(t[1] - t[0] < 6)) return [-1, 1];
  const a = widen(f(t[0])), b = widen(f(t[1]));
  let lo = Math.min(a[0], b[0]), hi = Math.max(a[1], b[1]);
  const slack = 1e-9 * Math.max(1, Math.abs(t[0]), Math.abs(t[1]));
  const hits = (off: number) => { const k = Math.ceil((t[0] - slack - off) / (2 * Math.PI)); return off + 2 * k * Math.PI <= t[1] + slack; };
  if (hits(peak)) hi = 1;
  if (hits(peak + Math.PI)) lo = -1;
  return [Math.max(-1, lo), Math.min(1, hi)];
}
const cosI = (t: Iv) => trig(Math.cos, 0, t);
const sinI = (t: Iv) => trig(Math.sin, Math.PI / 2, t);
/** atan is increasing: its ends, widened. */
const atanI = (t: Iv): Iv => [widen(Math.atan(t[0]))[0], widen(Math.atan(t[1]))[1]];
/** π: Math.PI is the double just below it. */
const PI: Iv = [Math.PI, nextUp(Math.PI)];
const DEG: Iv = div(PI, pt(180))!;
const rad = (deg: number) => mul(pt(deg), DEG);
const holds = (outer: Iv, inner: Iv) => outer[0] <= inner[0] && inner[1] <= outer[1];
const holdsB = (o: B2, i: B2) => holds(o.u, i.u) && holds(o.v, i.v);

// ---------------------------------------------------------------- own canonical JSON + SHA-256
function sortKeys(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeys);
  if (v !== null && typeof v === "object") {
    const e = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return Object.fromEntries(e.map(([k, x]) => [k, sortKeys(x)]));
  }
  return v;
}
function finiteAll(v: unknown): boolean {
  if (typeof v === "number") return Number.isFinite(v);
  if (Array.isArray(v)) return v.every(finiteAll);
  if (v && typeof v === "object") return Object.values(v).every(finiteAll);
  return true;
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
export const handoffSha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;

// ---------------------------------------------------------------- 1. the cart's end band
type Seg = { kind: string; length?: number; radius?: number; side?: string; deg?: number };
type Unit = { hitch: number; wheelbase: number; maxHitchDeg: number; startHitchDeg?: number; tiller?: unknown; dolly?: unknown; reverse?: unknown; trailer?: Unit; layers?: { x: Iv; y: Iv }[] };

/** One comparison-fence step of a scalar angle: from y, over a step of length in hs, with rate enclosure g over a box.
 * lower: a lower fence (slope the infimum of g over the box the fence sweeps), else an upper. Null: no box found. */
function fenceStep(y: number, hs: Iv, g: (Y: Iv) => Iv | null, lower: boolean): number | null {
  const g0 = g(pt(y));
  if (!g0) return null;
  let sig = lower ? g0[0] : g0[1];
  for (let it = 0; it < 8; it++) {
    const r = mul(hs, pt(sig)), span: Iv = [Math.min(0, r[0]), Math.max(0, r[1])], grow = (span[1] - span[0]) * (0.5 + it) + 1e-12 * Math.max(1, Math.abs(y));
    const Y = iv(y + span[0] - grow, y + span[1] + grow), G = g(Y);
    if (!G || !Number.isFinite(G[0]) || !Number.isFinite(G[1])) return null;
    const s2 = lower ? G[0] : G[1], r2 = mul(hs, pt(s2));
    // The fence y + t·s2, t in [0, h], must stay inside Y: then its slope bounds the rate all along it.
    if (add(pt(y), pt(Math.min(0, r2[0])))[0] >= Y[0] && add(pt(y), pt(Math.max(0, r2[1])))[1] <= Y[1]) return lower ? add(pt(y), r2)[0] : add(pt(y), r2)[1];
    sig = s2;
  }
  return null;
}

/** The second trailer's end band (axle midpoint and heading), or a reason it is not derived. */
export function cartBandOwn(params: { vehicle: { trailer?: Unit }; start: { x: number; y: number; headingDeg: number }; segments: readonly Seg[] }, stepMm: number): { x: Iv; y: Iv; h: Iv } | string {
  const t1 = params.vehicle?.trailer, t2 = t1?.trailer;
  if (!t1 || !t2 || t1.tiller !== undefined || t2.dolly !== undefined || t2.trailer !== undefined) return "not a two-cart train this handoff takes";
  for (const u of [t1, t2]) if (!(u.wheelbase > 0) || !Number.isFinite(u.hitch) || !(u.maxHitchDeg > 0 && u.maxHitchDeg < 180)) return "bad unit";
  let x = pt(params.start.x), y = pt(params.start.y), h = rad(params.start.headingDeg);
  let lo1 = 0, hi1 = 0, lo2 = 0, hi2 = 0;
  { const a = rad(t1.startHitchDeg ?? 0), b = rad(t2.startHitchDeg ?? 0); [lo1, hi1] = a; [lo2, hi2] = b; }
  const e1 = pt(t1.hitch), L1 = pt(t1.wheelbase), e2 = pt(t2.hitch), L2 = pt(t2.wheelbase), lim1 = rad(t1.maxHitchDeg)[0], lim2 = rad(t2.maxHitchDeg)[0];
  for (const seg of params.segments) {
    let len: Iv, K: Iv, lenF: number;
    if (seg.kind === "straight" && (seg.length ?? 0) > 0 && Number.isFinite(seg.length)) {
      len = pt(seg.length!); K = pt(0); lenF = seg.length!;
      x = add(x, mul(len, cosI(h))); y = add(y, mul(len, sinI(h)));
    } else if (seg.kind === "arc" && (seg.radius ?? 0) > 0 && (seg.deg ?? 0) > 0 && (seg.side === "left" || seg.side === "right") && Number.isFinite(seg.radius! * seg.deg!)) {
      const R = pt(seg.radius!), sd = seg.side === "left" ? 1 : -1, A = rad(seg.deg!);
      len = mul(R, A); lenF = seg.radius! * seg.deg! * Math.PI / 180; K = div(pt(sd), R)!;
      // About the turn centre: C = p + sd·R·(−sin h, cos h); after, p = C − sd·R·(−sin h', cos h').
      const sR = mul(pt(sd), R), cx = sub(x, mul(sR, sinI(h))), cy = add(y, mul(sR, cosI(h)));
      h = add(h, mul(pt(sd), A));
      x = add(cx, mul(sR, sinI(h))); y = sub(cy, mul(sR, cosI(h)));
    } else return "a segment this handoff does not take (a clothoid, a reverse, or bad numbers)";
    const N = Math.max(1, Math.ceil(lenF / stepMm)), hs = div(len, pt(N))!;
    const om1 = (Y1: Iv) => mul(sub(sinI(Y1), mul(mul(e1, K), cosI(Y1))), div(pt(1), L1)!);
    const g1 = (Y1: Iv) => sub(K, om1(Y1));
    for (let j = 0; j < N; j++) {
      const n1 = fenceStep(lo1, hs, g1, true), m1 = fenceStep(hi1, hs, g1, false);
      if (n1 === null || m1 === null) return "no fence for the first drawbar";
      const P1: Iv = [Math.min(lo1, n1), Math.max(hi1, m1)];
      const w1 = om1(P1), v1 = add(cosI(P1), mul(mul(e1, K), sinI(P1)));
      const g2 = (Y2: Iv) => sub(w1, mul(sub(mul(v1, sinI(Y2)), mul(mul(e2, w1), cosI(Y2))), div(pt(1), L2)!));
      const n2 = fenceStep(lo2, hs, g2, true), m2 = fenceStep(hi2, hs, g2, false);
      if (n2 === null || m2 === null) return "no fence for the second drawbar";
      const P2: Iv = [Math.min(lo2, n2), Math.max(hi2, m2)];
      if (!(P1[0] > -lim1 && P1[1] < lim1 && P2[0] > -lim2 && P2[1] < lim2)) return "a drawbar angle not surely within its limit";
      lo1 = n1; hi1 = m1; lo2 = n2; hi2 = m2;
    }
  }
  const c = cosI(h), s = sinI(h), h1 = sub(h, [lo1, hi1]), c1 = cosI(h1), s1 = sinI(h1), h2 = sub(h1, [lo2, hi2]), c2 = cosI(h2), s2 = sinI(h2);
  const ax = sub(sub(sub(sub(x, mul(e1, c)), mul(L1, c1)), mul(e2, c1)), mul(L2, c2));
  const ay = sub(sub(sub(sub(y, mul(e1, s)), mul(L1, s1)), mul(e2, s1)), mul(L2, s2));
  return { x: ax, y: ay, h: h2 };
}

// ---------------------------------------------------------------- the check
type Fixture = {
  bag: { length: number; width: number }; onDeck: { x: number; y: number; turnDeg: number };
  bed: { at: Iv; headingDeg: number; guideGap: number; travel: number; skewDeg?: number };
  arm: { pivot: Iv; length: number; sweepDeg: number }; chute: { u: Iv; v: Iv }; resolutionMm?: number;
};
type Claims = {
  vehicleDigest: string; cart: { x: Iv; y: Iv; h: Iv } | null;
  bagStart: { u: Iv; v: Iv; phi: Iv; half: { u: Iv; v: Iv }; entry: string } | null;
  rollers: { u: Iv; phiMax: Iv; reach: Iv; box: B2 } | null;
  diverter: { contact: string; s?: Iv; corners?: B2[] } | null;
  row: { id: string; status: string; witness: { kind: string; footprint: B2[]; outside?: { index: number; edge: string } } | null };
  stop: string; verified: string[];
};
const fixtureOk = (f: Fixture) => {
  const nums = [f.bag.length, f.bag.width, f.onDeck.x, f.onDeck.y, f.onDeck.turnDeg, ...f.bed.at, f.bed.headingDeg, f.bed.guideGap, f.bed.travel, ...f.arm.pivot, f.arm.length, f.arm.sweepDeg, ...f.chute.u, ...f.chute.v, f.bed.skewDeg ?? 0, f.resolutionMm ?? 5];
  return nums.every((n) => typeof n === "number" && Number.isFinite(n)) && f.bag.length > 0 && f.bag.width > 0 && f.bed.guideGap > 0 && f.bed.travel >= 0 && f.arm.length > 0
    && f.arm.sweepDeg > 0 && f.arm.sweepDeg < 180 && f.arm.pivot[1] > f.bed.guideGap / 2 && f.chute.u[0] < f.chute.u[1] && f.chute.v[0] < f.chute.v[1]
    && (f.bed.skewDeg === undefined || (f.bed.skewDeg >= 0 && f.bed.skewDeg < 90)) && (f.resolutionMm ?? 5) > 0;
};
const beyond = (c: B2, ch: { u: Iv; v: Iv }, edge: string) =>
  edge === "u0" ? c.u[1] < ch.u[0] : edge === "u1" ? c.u[0] > ch.u[1] : edge === "v0" ? c.v[1] < ch.v[0] : edge === "v1" ? c.v[0] > ch.v[1] : false;
const anyBeyond = (parts: B2[], ch: { u: Iv; v: Iv }) => parts.some((c) => ["u0", "u1", "v0", "v1"].some((e) => beyond(c, ch, e)));
const isIv = (x: unknown): x is Iv => Array.isArray(x) && x.length === 2 && typeof x[0] === "number" && typeof x[1] === "number" && x[0] <= x[1];
const isB2 = (x: unknown): x is B2 => !!x && typeof x === "object" && isIv((x as B2).u) && isIv((x as B2).v);

/** Re-check a handoff witness (the replayable reader input: the whole `mutiny.handoff/1` object). */
export function checkHandoffWitness(input: unknown): HandoffCheck {
  const accepted: HandoffCheckStage[] = [];
  const no = (fault: HandoffFault, detail: string): HandoffCheck => ({ ok: false, accepted: [...accepted], fault, detail });
  const w = input as { schema?: unknown; vehicle?: { travel?: Record<string, unknown>; verdict?: unknown }; fixture?: Fixture; claims?: Claims; assumes?: unknown; digest?: unknown };
  if (!w || typeof w !== "object" || w.schema !== "mutiny.handoff/1" || !w.vehicle || !w.vehicle.travel || !w.fixture || !w.claims || typeof w.digest !== "string") return no("schema", "not a mutiny.handoff/1 witness");
  if (!finiteAll(w)) return no("schema", "a number is not finite");
  const { digest, ...body } = w as Record<string, unknown>;
  if (handoffSha(body) !== digest) return no("digest", "the digest does not cover these bytes");
  const t = w.vehicle.travel as { travel?: unknown; kind?: unknown; params?: { vehicle: { trailer?: Unit }; start: { x: number; y: number; headingDeg: number }; segments: Seg[] }; driver?: { to?: number }; state?: unknown; certifiedTo?: unknown };
  const C = w.claims, f = w.fixture;
  if (t.travel !== "mutiny.travel/1" || t.kind !== "path" || !t.params) return no("vehicle", "the vehicle part is not a path travel");
  if (handoffSha(t) !== C.vehicleDigest) return no("stale", "the handoff was sealed against another vehicle run");
  const certified = t.state === "certified" && t.certifiedTo === t.driver?.to && w.vehicle.verdict === "clear";
  const done = (status: string, stop: string, stepMm: number | null): HandoffCheck => ({ ok: true, accepted: [...accepted], status, stop, stepMm });
  const nothing = () => C.cart === null && C.bagStart === null && C.rollers === null && C.diverter === null && C.row?.status === "not_proven" && C.row.witness === null && Array.isArray(C.verified) && C.verified.length === 0;
  if (!certified || !fixtureOk(f)) {
    if (C.stop === "vehicle-not-proven" && nothing()) return done("not_proven", C.stop, null);
    return no("vehicle", certified ? "the fixture breaks its own preconditions, yet claims were made" : "the vehicle travel is not certified clear to its end, yet claims were made");
  }
  // 1. cart.
  const deck = t.params.vehicle?.trailer?.trailer?.layers?.[0];
  // No band stated claims nothing (the solver's own integrator found none): an empty prefix.
  if (C.cart === null) return C.stop === "vehicle-not-proven" && nothing() ? done("not_proven", C.stop, null) : no("cart", "no cart band stated, yet the chain went on");
  if (!isIv(C.cart.x) || !isIv(C.cart.y) || !isIv(C.cart.h) || !deck) return no("cart", "malformed cart band");
  let stepMm: number | null = null, why = "";
  for (let step = 16; step >= 0.5; step /= 2) {
    const own = cartBandOwn(t.params, step);
    if (typeof own === "string") { why = own; if (own.startsWith("a segment") || own.startsWith("not a") || own === "bad unit") break; continue; }
    if (holds(C.cart.x, own.x) && holds(C.cart.y, own.y) && holds(C.cart.h, own.h)) { stepMm = step; break; }
    why = `the stated band does not hold this reader's own at ${step} mm`;
  }
  if (stepMm === null) return no("cart", why || "not derived");
  accepted.push("cart");
  // 2. bag start, from the stated cart band.
  const B = C.bagStart, A_ = pt(f.bag.length / 2), B_ = pt(f.bag.width / 2), g2 = f.bed.guideGap / 2;
  if (!B || !isIv(B.u) || !isIv(B.v) || !isIv(B.phi) || !B.half || !isIv(B.half.u) || !isIv(B.half.v)) return no("bag-start", "no bag start stated");
  const ch = cosI(C.cart.h), sh = sinI(C.cart.h);
  const cx = add(C.cart.x, sub(mul(ch, pt(f.onDeck.x)), mul(sh, pt(f.onDeck.y)))), cy = add(C.cart.y, add(mul(sh, pt(f.onDeck.x)), mul(ch, pt(f.onDeck.y))));
  const th = rad(f.bed.headingDeg), ct = cosI(th), st = sinI(th), dx = sub(cx, pt(f.bed.at[0])), dy = sub(cy, pt(f.bed.at[1]));
  const u0 = add(mul(dx, ct), mul(dy, st)), v0 = sub(mul(dy, ct), mul(dx, st));
  let phi = sub(add(C.cart.h, rad(f.onDeck.turnDeg)), th);
  phi = sub(phi, mul(pt(Math.round((phi[0] + phi[1]) / 2 / Math.PI)), PI));
  if (!holds(B.u, u0) || !holds(B.v, v0) || !holds(B.phi, phi)) return no("bag-start", "the stated bag start does not hold this reader's own");
  const cp = absI(cosI(B.phi)), sp = absI(sinI(B.phi)), half = { u: add(mul(A_, cp), mul(B_, sp)), v: add(mul(A_, sp), mul(B_, cp)) };
  if (!holds(B.half.u, half.u) || !holds(B.half.v, half.v)) return no("bag-start", "the stated half extents do not hold this reader's own");
  const Lo = sub(B.v, B.half.v), Hi = add(B.v, B.half.v);
  const entry = Lo[0] > -g2 && Hi[1] < g2 ? "fits" : Lo[1] < -g2 || Hi[0] > g2 ? "jams" : "unresolved";
  if (B.entry !== entry) return no("bag-start", `entry stated ${B.entry}, found ${entry}`);
  const tt = rad(f.onDeck.turnDeg), ct2 = absI(cosI(tt)), st2 = absI(sinI(tt)), hx = add(mul(A_, ct2), mul(B_, st2)), hy = add(mul(A_, st2), mul(B_, ct2));
  const onDeck = sub(pt(f.onDeck.x), hx)[0] >= deck.x[0] && add(pt(f.onDeck.x), hx)[1] <= deck.x[1] && sub(pt(f.onDeck.y), hy)[0] >= deck.y[0] && add(pt(f.onDeck.y), hy)[1] <= deck.y[1];
  const row = C.row, W = row?.witness;
  if (!onDeck || !(add(B.u, B.half.u)[1] <= 0)) {
    if (C.stop === "transfer-unresolved" && row.status === "not_proven" && W === null && C.rollers === null && C.diverter === null && C.verified.join() === "cart") return done("not_proven", C.stop, stepMm);
    return no("bag-start", "the bag is not surely on the deck and before the mouth, yet the chain went on");
  }
  if (C.stop === "transfer-unresolved") return no("bag-start", "transfer-unresolved stated, but the transfer is resolved");
  accepted.push("bag-start");
  if (entry === "jams") {
    if (C.stop !== "jammed-at-mouth" || C.rollers !== null || C.diverter !== null) return no("bag-start", "a jam not stated as the stop");
    const box: B2 = { u: [sub(B.u, B.half.u)[0], mul(pt(2), B.half.u)[1]], v: [Lo[0], Hi[1]] };
    if (!W || W.kind !== "box" || W.footprint.length !== 1 || !isB2(W.footprint[0]) || !holdsB(W.footprint[0], box)) return no("row", "the jammed footprint does not hold this reader's own");
    const out = anyBeyond(W.footprint, f.chute);
    if (row.status === "short" ? !(W.outside && W.outside.index === 0 && beyond(W.footprint[0], f.chute, W.outside.edge)) : row.status !== "not_proven" || out) return no("row", `${row.status} stated for the jammed bag; not what its footprint shows`);
    if (C.verified.join() !== (row.status === "short" ? "cart,bag-start,row" : "cart,bag-start")) return no("row", "verified stages misstated");
    if (row.status === "short") accepted.push("row");
    return done(row.status, C.stop, stepMm);
  }
  if (entry === "unresolved") {
    if (C.stop === "guide-entry-unresolved" && row.status === "not_proven" && W === null && C.rollers === null && C.diverter === null && C.verified.join() === "cart,bag-start") return done("not_proven", C.stop, stepMm);
    return no("bag-start", "an unresolved entry not stated as the stop");
  }
  // 3. rollers.
  const Rl = C.rollers;
  if (!Rl || !isIv(Rl.u) || !isIv(Rl.phiMax) || !isIv(Rl.reach) || !isB2(Rl.box)) return no("rollers", "no rollers stage stated");
  const u = add(B.u, pt(f.bed.travel));
  let phiMax: Iv;
  if (f.bed.skewDeg !== undefined) phiMax = rad(f.bed.skewDeg);
  else {
    const a = pt(f.bag.length), b = pt(f.bag.width), x = div(pt(f.bed.guideGap), sqrtI(add(mul(a, a), mul(b, b))))!;
    const half = mul(PI, pt(0.5));
    if (x[1] >= 1) phiMax = half;
    else { const q = div(x, sqrtI(sub(pt(1), mul(x, x)))); phiMax = q ? sub(atanI(q), atanI(div(b, a)!)) : half; }
  }
  if (!holds(Rl.u, u) || !holds(Rl.phiMax, phiMax)) return no("rollers", "the stated roller band does not hold this reader's own");
  const reach = add(A_, mul(B_, sinI([0, Math.min(Rl.phiMax[1], Math.PI / 2)])));
  if (!holds(Rl.reach, reach)) return no("rollers", "the stated reach does not hold this reader's own");
  const box: B2 = { u: [sub(Rl.u, Rl.reach)[0], add(Rl.u, Rl.reach)[1]], v: [-g2, g2] };
  if (!holdsB(Rl.box, box)) return no("rollers", "the stated pre-push box does not hold this reader's own");
  accepted.push("rollers");
  // 4. diverter, on the stated box.
  const D = C.diverter, bx = Rl.box;
  if (!D) return no("diverter", "no diverter stage stated");
  const Pu = pt(f.arm.pivot[0]), Pv = pt(f.arm.pivot[1]), al = rad(f.arm.sweepDeg), ca = cosI(al), sa = sinI(al), l2 = mul(pt(f.arm.length), pt(f.arm.length));
  const rel = [[bx.u[0], bx.v[0]], [bx.u[1], bx.v[0]], [bx.u[1], bx.v[1]], [bx.u[0], bx.v[1]]].map(([a, b]) => ({ u: sub(pt(a!), Pu), v: sub(pt(b!), Pv) }));
  const past = rel.map((r) => add(mul(ca, r.v), mul(sa, r.u))), r2 = rel.map((r) => add(mul(r.u, r.u), mul(r.v, r.v)));
  const inSector = rel.every((r, i) => r.v[1] < 0 && past[i]![0] > 0 && r2[i]![1] < l2[0]);
  const nu = Math.max(0, sub(pt(bx.u[0]), Pu)[0], sub(Pu, pt(bx.u[1]))[0]), nv = Math.max(0, sub(pt(bx.v[0]), Pv)[0], sub(Pv, pt(bx.v[1]))[0]);
  const outSector = add(mul(pt(nu), pt(nu)), mul(pt(nv), pt(nv)))[0] > l2[1] || past.every((p) => p[1] < 0) || rel.every((r) => r.v[0] > 0);
  const contact = inSector ? "pushed" : outSector ? "untouched" : "partial";
  if (D.contact !== contact) return no("diverter", `contact stated ${D.contact}, found ${contact}`);
  if (contact === "partial") {
    if (C.stop === "arm-contact-unmodelled" && row.status === "not_proven" && W === null && C.verified.join() === "cart,bag-start,rollers") return done("not_proven", C.stop, stepMm);
    return no("diverter", "a partial contact not stated as the stop");
  }
  if (contact === "untouched") {
    if (C.stop !== "rides-past-arm" || C.verified.slice(0, 4).join() !== "cart,bag-start,rollers,diverter") return no("diverter", "an untouched bag not stated as riding past");
    accepted.push("diverter");
    const sep = f.chute.v[1] < -g2;
    if (!W || W.kind !== "channel" || W.footprint.length !== 1 || !isB2(W.footprint[0]) || !holdsB(W.footprint[0], { u: bx.u, v: [-g2, g2] })) return no("row", "the channel footprint does not hold the guided bag");
    if (row.status === "short" ? !(sep && W.outside?.index === 0 && W.outside.edge === "v1") : row.status !== "not_proven" || sep) return no("row", `${row.status} stated for a bag riding on down the channel; not what the channel shows`);
    if (C.verified.length !== (row.status === "short" ? 5 : 4)) return no("row", "verified stages misstated");
    if (row.status === "short") accepted.push("row");
    return done(row.status, C.stop, stepMm);
  }
  if (C.stop !== "pushed-to-arm" || !isIv(D.s) || !Array.isArray(D.corners) || D.corners.length !== 4 || !D.corners.every(isB2)) return no("diverter", "a push not stated with its footprint");
  const s = sub(Rl.u, Pu);
  if (!holds(D.s, s)) return no("diverter", "the stated position along the arm does not hold this reader's own");
  const du = ca, dv = neg(sa), mu = neg(sa), mv = neg(ca), BB = mul(pt(2), B_);
  const own = ([[sub(D.s, A_), pt(0)], [add(D.s, A_), pt(0)], [add(D.s, A_), BB], [sub(D.s, A_), BB]] as const).map(([al2, ac]) => ({ u: add(add(Pu, mul(al2, du)), mul(ac, mu)), v: add(add(Pv, mul(al2, dv)), mul(ac, mv)) }));
  if (!own.every((o, i) => holdsB(D.corners![i]!, o))) return no("diverter", "the stated final footprint does not hold this reader's own");
  accepted.push("diverter");
  // 5. row, on the stated footprint.
  const cs = D.corners, ch2 = f.chute;
  if (!W || W.kind !== "corners" || W.footprint.length !== 4 || !W.footprint.every((c, i) => isB2(c) && holdsB(c, cs[i]!))) return no("row", "the row's footprint is not the diverter's");
  const inside = cs.every((c) => c.u[0] >= ch2.u[0] && c.u[1] <= ch2.u[1] && c.v[0] >= ch2.v[0] && c.v[1] <= ch2.v[1]);
  const status = inside ? "met" : anyBeyond(cs, ch2) ? "short" : "not_proven";
  if (row.status !== status) return no("row", `${row.status} stated, the footprint shows ${status}`);
  if (status === "short" && !(W.outside && cs[W.outside.index] && beyond(cs[W.outside.index]!, ch2, W.outside.edge))) return no("row", "the stated corner is not surely beyond the stated edge");
  if (C.verified.length !== (status === "not_proven" ? 4 : 5)) return no("row", "verified stages misstated");
  if (status !== "not_proven") accepted.push("row");
  return done(status, C.stop, stepMm);
}
