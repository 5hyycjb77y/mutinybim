// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for rack-and-snail striking (strike.ts, witness schema `mutiny.strike/1`).
 *
 * ZERO IMPORTS. Its own interval arithmetic (each result rounded to nearest, then stepped one float outward), its own
 * canonical JSON and SHA-256; the model needs no trig. From the declared fixture alone, for each hour h = 1..12 in
 * order:
 *
 *  1. The tail's snail window (h − 1)·30 + φ0 ± τ and every step's span, radius, fall F = (R0 − r)·ρ and
 *     z = (F + c)/p in its own arithmetic: each stored band must CONTAIN its own and sit within three 2^-30 grid steps
 *     of it (no narrowed, no widened band). The steps listed must be exactly the ones the window touches (a listed
 *     step touched by the stored numbers, an unlisted one clear by its own), the landing decided only when one step
 *     holds the window strictly inside, and each step's teeth ⌊z⌋ read from the stored z.
 *  2. The hour's stop: a rise in the window (step-edge-unresolved), a tooth tip (tooth-edge-unresolved), more than 24
 *     teeth (rack-overrun), a force not above 0 (cam-lift-off), else the train's walk.
 *  3. The walk, cell by cell over n turns: the tiling (turn, degrees) rebuilt, the rack's fall, the head's lift and its
 *     distance to the bell (from the checked lift) re-derived and checked as in 1, the phase recomputed; a head proven on the bell, or a tail
 *     proven on the releasing pin in a blow, is a contact (Blocked) and must be the stop cell; one possibly there is
 *     contact-possible. Blows are counted from the blow cells.
 *
 * Then every row (each hour's count enclosure and status, the hammer's three), the verified range (hours certified in
 * a row from 1 o'clock), the stop hour, the stop cell and the verdict, each recomputed and compared. A refusal names
 * the fault and the hours accepted before it (possibly none).
 */

type Iv = readonly [number, number];
export type StrikeFault = "schema" | "digest" | "fixture" | "hours" | "landing" | "enclosure" | "tiling" | "phase" | "contact" | "count" | "stop" | "rows" | "range" | "verdict";
export type StrikeCheck =
  | { readonly ok: true; readonly cells: number; readonly verified: readonly [number, number]; readonly stop: string; readonly verdict: string; readonly counts: readonly (readonly [number | null, number | null])[]; readonly status: readonly string[] }
  | { readonly ok: false; readonly fault: StrikeFault; readonly detail: string; readonly acceptedTo: number };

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
const G = 2 ** 30, SLACK = 3 / G, M = 1e-9, MAX_TEETH = 24;
const isIv = (x: unknown): x is Iv => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === "number" && Number.isFinite(v)) && x[0] <= x[1];
/** A stored band: contains our own and lies within three grid steps of it. */
const fits = (stored: unknown, own: Iv) => isIv(stored) && stored[0] <= own[0] && own[1] <= stored[1] && stored[0] >= own[0] - SLACK && stored[1] <= own[1] + SLACK;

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
export const strikeSha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;
const same = (a: unknown, b: unknown) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));

// ---------------------------------------------------------------- the fixture
interface Fx {
  snailOuter: number; stepDepth: number; tailRest: number; rackRatio: number; rackPitch: number; hookLead: number; snailPhase: number; warnPlay: number;
  stepWear?: Record<string, number>; edgeShift?: Record<string, number>; rackForce: number | [number, number];
  gatherOn: number; gatherOff: number; pinOn: number; pinOff: number; liftRate: number; hammerGap: number; restMargin: number; minLift: number;
  tailRatio: number; pinClear: number; resolution: number;
}
interface Step { step: number; from: Iv; to: Iv; radius: Iv; fall: Iv; z: Iv; teeth: [number, number] }
interface Cell { turn: number; t: Iv; x: Iv; lift: Iv; head: Iv; phase: string; contact?: string }
interface Hour { hour: number; landing: { lo: Iv; hi: Iv; steps: Step[]; decided: boolean }; cells: Cell[]; stop: string; stopCell: Cell | null; blows: number | null }
const HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const forceOf = (f: Fx): Iv => (typeof f.rackForce === "number" ? [f.rackForce, f.rackForce] : [f.rackForce[0], f.rackForce[1]]);
const wearOf = (f: Fx, k: number) => f.stepWear?.[String(k)] ?? 0;
const shiftOf = (f: Fx, k: number) => f.edgeShift?.[String(k)] ?? 0;
function fixtureProblem(f: Fx): boolean {
  const fin = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  if (!f || typeof f !== "object") return true;
  if (!(typeof f.rackForce === "number" || (Array.isArray(f.rackForce) && f.rackForce.length === 2))) return true;
  const t = forceOf(f);
  const nums = [f.snailOuter, f.stepDepth, f.tailRest, f.rackRatio, f.rackPitch, f.hookLead, f.snailPhase, f.warnPlay, t[0], t[1], f.gatherOn, f.gatherOff, f.pinOn, f.pinOff, f.liftRate, f.hammerGap, f.restMargin, f.minLift, f.tailRatio, f.pinClear, f.resolution];
  if (!nums.every(fin)) return true;
  for (const rec of [f.stepWear, f.edgeShift]) if (rec !== undefined) {
    if (typeof rec !== "object" || rec === null) return true;
    for (const [k, v] of Object.entries(rec)) if (!HOURS.map(String).includes(k) || !fin(v)) return true;
  }
  if (!(f.stepDepth > 0 && f.rackRatio > 0 && f.rackPitch > 0 && f.hookLead > 0 && f.hookLead < f.rackPitch)) return true;
  if (!(f.warnPlay >= 0 && f.warnPlay < 15) || !(Math.abs(f.snailPhase) < 30)) return true;
  for (const k of HOURS) {
    const r = f.snailOuter - (k - 1) * f.stepDepth - wearOf(f, k);
    if (!(r > 0 && r < f.tailRest && Math.abs(shiftOf(f, k)) < 15)) return true;
  }
  if (!(t[0] <= t[1])) return true;
  if (!(f.gatherOn > 0 && f.gatherOn < f.gatherOff && f.gatherOff < 360)) return true;
  if (!(f.resolution >= 0.5 && f.resolution <= 30 && Number.isInteger(360 / f.resolution))) return true;
  if (!(f.pinOn > 0 && f.pinOn < f.pinOff && f.pinOff < 360 - f.resolution)) return true;
  return !(f.liftRate > 0 && f.tailRatio > 0 && f.restMargin >= 0 && f.minLift >= 0);
}

// ---------------------------------------------------------------- own geometry
const rise = (f: Fx, k: number): Iv => add(pt(k === 0 ? -15 : (k - 1) * 30 + 15), pt(shiftOf(f, k === 0 ? 12 : k)));
const radiusOf = (f: Fx, k: number) => sub(sub(pt(f.snailOuter), mul(pt(k - 1), pt(f.stepDepth))), pt(wearOf(f, k)));
/** Window [lo, hi] touches span [from, to] (shifted by m); strictly inside. */
const touches = (lo: Iv, hi: Iv, from: Iv, to: Iv, m: number) => hi[1] > from[0] + m - M && lo[0] < to[1] + m + M;
const within = (lo: Iv, hi: Iv, from: Iv, to: Iv, m: number) => lo[0] > from[1] + m + M && hi[1] < to[0] + m - M;
const teethOf = (z: Iv): [number, number] => [Math.floor(z[0] - M), Math.floor(z[1] + M)];

function ownCell(f: Fx, n: number, F: Iv, turn: number, t0: number, t1: number): { x: Iv; lift: Iv; phase: string } {
  const stroke = sub(pt(f.gatherOff), pt(f.gatherOn));
  const fr = (t: number, end: 0 | 1) => Math.max(0, Math.min(1, div(sub(pt(t), pt(f.gatherOn)), stroke)[end]));
  const frac: Iv = [fr(t0, 0), fr(t1, 1)];
  const top: Iv = turn === 1 ? F : mul(pt(n - turn + 1), pt(f.rackPitch)), bottom = mul(pt(n - turn), pt(f.rackPitch));
  const x = sub(top, mul(sub(top, bottom), frac));
  const gather = t1 > f.gatherOn && t0 < f.gatherOff, lifting = t1 > f.pinOn && t0 < f.pinOff, blow = t0 < f.pinOff && f.pinOff <= t1;
  const rate = pt(f.liftRate);
  let lift: Iv = pt(0);
  if (blow) lift = [0, mul(rate, sub(pt(f.pinOff), pt(f.pinOn)))[1]];
  else if (lifting) lift = [t0 <= f.pinOn ? 0 : mul(rate, sub(pt(t0), pt(f.pinOn)))[0], mul(rate, sub(pt(t1), pt(f.pinOn)))[1]];
  const phase = blow ? "blow" : turn === n && t1 === 360 ? "lock" : gather && lifting ? "gather-lift" : gather ? "gather" : lifting ? "lift" : "run";
  return { x, lift, phase };
}

class Refuse extends Error { constructor(readonly fault: StrikeFault, detail: string) { super(detail); } }
const need = (ok: boolean, fault: StrikeFault, detail: string) => { if (!ok) throw new Refuse(fault, detail); };

/** One stored cell against our own: tiling, bands, phase. */
function checkCell(f: Fx, n: number, F: Iv, c: Cell | undefined, turn: number, t0: number, t1: number, where: string): Cell {
  need(!!c && typeof c === "object" && c.turn === turn && isIv(c.t) && c.t[0] === t0 && c.t[1] === t1, "tiling", `${where}: expected turn ${turn} over [${t0}, ${t1}]°`);
  const own = ownCell(f, n, F, turn, t0, t1);
  need(fits(c!.x, own.x), "enclosure", `${where}: the rack's fall [${c!.x}] does not hold our own [${own.x}] tightly`);
  need(fits(c!.lift, own.lift), "enclosure", `${where}: the head's lift [${c!.lift}] does not hold our own [${own.lift}] tightly`);
  need(fits(c!.head, add(pt(f.hammerGap), c!.lift)), "enclosure", `${where}: the head's distance to the bell [${c!.head}] does not hold our own [${add(pt(f.hammerGap), c!.lift)}] tightly`);
  need(c!.phase === own.phase, "phase", `${where}: phase ${c!.phase}, ours ${own.phase}`);
  return c!;
}

export function checkStrikeWitness(input: unknown): StrikeCheck {
  let accepted = 0;
  try {
    const w = input as { schema: unknown; fixture: Fx; hours: Hour[]; claims: any; assumes: unknown; digest: unknown };
    need(!!w && typeof w === "object" && w.schema === "mutiny.strike/1" && typeof w.digest === "string" && Array.isArray(w.hours) && !!w.claims && typeof w.claims === "object" && Array.isArray(w.assumes), "schema", "not a mutiny.strike/1 witness");
    const { digest, ...body } = w;
    need(strikeSha(body) === digest, "digest", "the digest does not hash the witness");
    const f = w.fixture, cl = w.claims;
    if (fixtureProblem(f)) {
      need(w.hours.length === 0 && cl.stop === "fixture-invalid" && cl.verdict === "not_proven" && same(cl.rows, []) && same(cl.verified, [0, 0]), "fixture", "the fixture is invalid: no hour may be claimed");
      return { ok: true, cells: 0, verified: [0, 0], stop: "fixture-invalid", verdict: "not_proven", counts: [], status: [] };
    }
    need(Array.isArray(cl.rows) && cl.rows.length === 15, "rows", "fifteen rows: one per hour and the hammer's three");
    // The hammer's stored bands (the tail's clearance decides the blows).
    const gapOwn = pt(f.hammerGap), liftOwn = mul(pt(f.liftRate), sub(pt(f.pinOff), pt(f.pinOn))), clearOwn = sub(pt(f.pinClear), mul(pt(f.hammerGap), pt(f.tailRatio)));
    const [rGap, rLift, rClear] = [cl.rows[12], cl.rows[13], cl.rows[14]];
    need(fits(rGap?.achieved, gapOwn) && fits(rLift?.achieved, liftOwn) && fits(rClear?.achieved, clearOwn), "rows", "a hammer row's band does not hold our own tightly");
    const clear: Iv = rClear.achieved;
    const driven = forceOf(f)[0] > 0, per = Math.round(360 / f.resolution);
    need(w.hours.length === 12, "hours", `twelve hours, not ${w.hours.length}`);
    let cells = 0;
    const own: { hour: number; stop: string; blows: number | null; steps: Step[]; stopCell: Cell | null }[] = [];
    for (const h of HOURS) {
      const hr = w.hours[h - 1]!, where = `${h} o'clock`;
      need(!!hr && typeof hr === "object" && hr.hour === h, "hours", `the ${h}th hour is labelled ${hr?.hour}`);
      const L = hr.landing;
      need(!!L && typeof L === "object" && Array.isArray(L.steps), "landing", `${where}: no landing`);
      const c = add(pt((h - 1) * 30), pt(f.snailPhase));
      need(fits(L.lo, sub(c, pt(f.warnPlay))) && fits(L.hi, add(c, pt(f.warnPlay))), "landing", `${where}: the tail's snail window does not hold our own`);
      // The steps: listed ⇔ touched; each listed one's bands and teeth.
      let k = 0, inside = 0;
      for (const s of HOURS) {
        const from = rise(f, s - 1), to = rise(f, s), listed = L.steps[k]?.step === s ? L.steps[k]! : null;
        if (!listed) { need(![-360, 0, 360].some((m) => touches(L.lo, L.hi, from, to, m)), "landing", `${where}: the window touches step ${s}, which the landing leaves out`); continue; }
        k++;
        need(fits(listed.from, from) && fits(listed.to, to), "landing", `${where}: step ${s}'s span does not hold our own`);
        const radius = radiusOf(f, s);
        need(fits(listed.radius, radius), "landing", `${where}: step ${s}'s radius [${listed.radius}] does not hold our own [${radius}]`);
        const fall = mul(sub(pt(f.tailRest), listed.radius), pt(f.rackRatio));
        need(fits(listed.fall, fall), "landing", `${where}: step ${s}'s rack fall [${listed.fall}] does not hold our own [${fall}]`);
        const z = div(add(listed.fall, pt(f.hookLead)), pt(f.rackPitch));
        need(fits(listed.z, z), "landing", `${where}: step ${s}'s z does not hold our own`);
        need(same(listed.teeth, teethOf(listed.z)), "landing", `${where}: step ${s} releases ${teethOf(listed.z).join("..")} teeth, not ${listed.teeth}`);
        const m = [-360, 0, 360].find((mm) => touches(L.lo, L.hi, listed.from, listed.to, mm));
        need(m !== undefined, "landing", `${where}: step ${s} is listed but the window does not touch it`);
        if (within(L.lo, L.hi, listed.from, listed.to, m!)) inside++;
      }
      need(k === L.steps.length, "landing", `${where}: the landing lists steps out of order or twice`);
      const decided = L.steps.length === 1 && inside === 1;
      need(L.decided === decided, "landing", `${where}: the landing is ${decided ? "" : "not "}decided`);
      // The stop before the walk.
      const s0 = L.steps[0]!;
      const pre = !decided ? "step-edge-unresolved" : s0.teeth[0] !== s0.teeth[1] ? "tooth-edge-unresolved" : s0.teeth[0] > MAX_TEETH ? "rack-overrun" : !(driven && s0.fall[1] > 0) ? "cam-lift-off" : null;
      if (pre) {
        need(hr.stop === pre && Array.isArray(hr.cells) && hr.cells.length === 0 && hr.stopCell === null && hr.blows === null, "stop", `${where}: the hour stops ${pre} before the walk, not ${hr.stop}`);
        own.push({ hour: h, stop: pre, blows: null, steps: L.steps, stopCell: null });
        continue;
      }
      // The walk.
      const n = s0.teeth[0];
      need(Array.isArray(hr.cells), "tiling", `${where}: no cells`);
      let blows = 0, stop = "certified", stopCell: Cell | null = null, i = 0;
      walk: for (let turn = 1; turn <= n; turn++) for (let j = 0; j < per; j++) {
        const t0 = j * f.resolution, t1 = j + 1 === per ? 360 : (j + 1) * f.resolution;
        const at = `${where}, turn ${turn} [${t0}, ${t1}]°`;
        const cell = checkCell(f, n, s0.fall, i < hr.cells.length ? hr.cells[i] : hr.stopCell ?? undefined, turn, t0, t1, at);
        const touch = cell.head[1] < -M ? ["contact", "bell"] : !(cell.head[0] > M) ? ["contact-possible", "bell"]
          : cell.phase === "blow" && clear[1] < -M ? ["contact", "pin"] : cell.phase === "blow" && !(clear[0] > M) ? ["contact-possible", "pin"] : null;
        if (touch) {
          need(i === hr.cells.length && cell === hr.stopCell && cell.contact === touch[1], "contact", `${at}: the hammer ${touch[0] === "contact" ? "is" : "may be"} on the ${touch[1]} here: this must be the stop cell`);
          stop = touch[0]!; stopCell = cell;
          break walk;
        }
        need(i < hr.cells.length && cell.contact === undefined, "stop", `${at}: a clear cell claimed as a stop`);
        if (cell.phase === "blow") blows++;
        i++; cells++;
      }
      need(i === hr.cells.length, "tiling", `${where}: ${hr.cells.length - i} cells past the hour's lock`);
      need(hr.stop === stop && (stop !== "certified" || hr.stopCell === null), "stop", `${where}: the walk stops ${stop}, not ${hr.stop}`);
      const ownBlows = stop === "certified" ? blows : null;
      need(hr.blows === ownBlows, "count", `${where}: ${ownBlows ?? "no count of"} blows, not ${hr.blows}`);
      own.push({ hour: h, stop, blows: ownBlows, steps: L.steps, stopCell });
      if (stop === "certified" && accepted === h - 1) accepted = h;
    }
    // The rows.
    const counts: [number | null, number | null][] = own.map((o) =>
      o.stop === "certified" ? [o.blows, o.blows]
      : o.stop === "step-edge-unresolved" || o.stop === "tooth-edge-unresolved" || o.stop === "rack-overrun" ? [Math.min(...o.steps.map((s) => s.teeth[0])), Math.max(...o.steps.map((s) => s.teeth[1]))]
      : o.stop === "cam-lift-off" ? [0, Math.max(...o.steps.map((s) => s.teeth[1]))] : [0, null]);
    for (const [i, o] of own.entries()) {
      const r = cl.rows[i], [lo, hi] = counts[i]!, h = o.hour;
      const status = lo === h && hi === h ? "met" : (hi !== null && hi < h) || lo! > h ? "short" : "not_proven";
      need(!!r && r.id === "strikes-exactly-h" && r.hour === h && r.required === h && r.unit === "blows" && same(r.achieved, counts[i]) && r.status === status,
        "rows", `${h} o'clock: ${lo === hi ? lo : `[${lo}, ${hi ?? "∞"}]`} blows, ${status.replace("_", " ")}; the witness claims ${JSON.stringify(r?.achieved)} ${r?.status}`);
    }
    const band = (r: Iv, req: number, strict: boolean) => ((strict ? r[0] > req : r[0] >= req) ? "met" : (strict ? r[1] <= req : r[1] < req) ? "short" : "not_proven");
    need(rGap.id === "hammer-rest-margin" && rGap.required === f.restMargin && rGap.status === band(rGap.achieved, f.restMargin, false), "rows", "the hammer's rest margin row");
    need(rLift.id === "hammer-lift" && rLift.required === f.minLift && rLift.status === band(rLift.achieved, f.minLift, false), "rows", "the hammer's lift row");
    need(rClear.id === "tail-clears-pin" && rClear.required === 0 && rClear.status === band(clear, 0, true), "rows", "the tail's clearance row");
    // The claims.
    const at = own.find((o) => o.stop === "contact") ?? own.find((o) => o.stop !== "certified") ?? null;
    const verdict = own.some((o) => o.stop === "contact") ? "blocked" : own.every((o) => o.stop === "certified") ? "clear" : "not_proven";
    need(cl.stop === (at?.stop ?? "certified") && cl.stopHour === (at?.hour ?? null) && same(cl.stopCell, at?.stopCell ?? null), "stop", `the stop is ${at ? `${at.stop} at ${at.hour} o'clock` : "none"}, not ${cl.stop} at ${cl.stopHour}`);
    need(same(cl.requested, [0, 12]) && same(cl.verified, [0, accepted]), "range", `the verified range is [0, ${accepted}] hours, not ${JSON.stringify(cl.verified)}`);
    need(cl.verdict === verdict, "verdict", `the verdict is ${verdict}, not ${cl.verdict}`);
    return { ok: true, cells, verified: [0, accepted], stop: cl.stop, verdict, counts, status: cl.rows.map((r: { status: string }) => r.status) };
  } catch (e) {
    if (e instanceof Refuse) return { ok: false, fault: e.fault, detail: e.message, acceptedTo: accepted };
    return { ok: false, fault: "schema", detail: `malformed witness: ${(e as Error).message}`, acceptedTo: accepted };
  }
}
