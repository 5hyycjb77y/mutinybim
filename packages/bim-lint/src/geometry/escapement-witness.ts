// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for the escapement (escapement.ts, witness schema `mutiny.escapement/1`).
 *
 * ZERO IMPORTS. Its own interval arithmetic (each result rounded to nearest, then stepped one float outward), its own
 * sin, cos (Math's, widened by 8 ulps, the peaks located with a slack), its own canonical JSON and SHA-256. From the
 * declared fixture alone it rebuilds the cell edges (−A → A, then back) and, cell by cell:
 *
 *  1. λE = L − WE − ρ·sin α and λX = L − WX + ρ·sin α over the cell in its own arithmetic: the stored enclosures must
 *     CONTAIN its own. Every later step then reads the stored (checked) numbers, so the two readers classify the
 *     same boxes.
 *  2. The engaged pallet and tooth, carried from the cells before (never read from the cell), and the phase: lock
 *     (λ > 0), across the corner (unlock as λ falls, relock as it rises), on the impulse face (impulse as λ falls,
 *     push-back as it rises), or the drop (λ crossing −H as it falls).
 *  3. Tooth 0's angle ψ: the contact θP − κλ on the locking face (κ = tan ε·180/(πR)) or θP + w(−λ)/H on the impulse
 *     face, less the tooth's index times the pitch: the stored ψ must contain its own.
 *  4. A drop: the landing (lock, impulse face, escape or unresolved) from the stored λ of the receiving pallet, the
 *     landing tooth as the floor of (θland − θrelease)/p (a single integer, else unresolved), the free turn (stored
 *     must contain its own), driven by a torque whose lower bound is above 0.
 *  5. Every other tooth outside both pallets' regions at the tip circle (the engaged tooth excepted).
 *
 * A contact found by the solver's look-ahead (claims.lookahead): each look-ahead cell re-derived as a verified cell is
 * (tiling, λ, carried pallet and tooth, phase, ψ, drop), the first stating a clash this checker finds, any stated clash
 * one it finds; the stop cell after them must prove the stated contact in this checker's own arithmetic.
 *
 * Then the stop cell (the reason re-derived from its own numbers), the verified range, the count, the rows, the
 * phase sequence, the anchor's cycle and the verdict, each recomputed and compared. A refusal names the fault and
 * the pendulum travel accepted before it (possibly none).
 */

type Iv = readonly [number, number];
export type EscapementFault = "schema" | "digest" | "fixture" | "tiling" | "enclosure" | "phase" | "wheel" | "drop" | "clash" | "stop" | "range" | "count" | "rows" | "sequence" | "verdict";
export type EscapementCheck =
  | { readonly ok: true; readonly cells: number; readonly verified: readonly [number, number]; readonly stop: string; readonly verdict: string; readonly teeth: number | null; readonly status: readonly string[] }
  | { readonly ok: false; readonly fault: EscapementFault; readonly detail: string; readonly acceptedTo: number };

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
const PI: Iv = [Math.PI, nextUp(Math.PI)];
const DEG = div(PI, pt(180)), RAD = div(pt(180), PI);
const holds = (outer: Iv, inner: Iv) => outer[0] <= inner[0] && inner[1] <= outer[1];
const hull = (a: Iv, b: Iv): Iv => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];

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
export const escapementSha = (part: unknown) => `sha256:${sha256Hex(JSON.stringify(sortKeys(part)))}`;
const same = (a: unknown, b: unknown) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));

// ---------------------------------------------------------------- the fixture and its geometry
type Pallet = "entry" | "exit";
type Leg = "forward" | "return";
interface Fx {
  teeth: number; tipRadius: number; span: number; palletWidth: number; lift: number; lockDepth: number; armLength: number;
  recoil: number; arc: number; torque: number | [number, number]; wear?: { entry?: number; exit?: number }; resolution: number; maxSpeed: number;
}
interface Drop { from: Pallet; to: Pallet; released: number; landing: string; landLam: Iv; lander: number | null; advance: Iv | null }
interface Cell { leg: Leg; a: Iv; lamE: Iv; lamX: Iv; pallet: Pallet; tooth: number; phase: string; psi: Iv; drop?: Drop; clash?: { pallet: Pallet; tooth: number } }
const torqueOf = (f: Fx): Iv => (typeof f.torque === "number" ? [f.torque, f.torque] : [f.torque[0], f.torque[1]]);
function fixtureProblem(f: Fx): boolean {
  const fin = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  if (!f || typeof f !== "object") return true;
  if (!(typeof f.torque === "number" || (Array.isArray(f.torque) && f.torque.length === 2))) return true;
  const t = torqueOf(f);
  if (!(Number.isInteger(f.teeth) && f.teeth >= 6 && f.teeth <= 240)) return true;
  if (![f.tipRadius, f.span, f.palletWidth, f.lift, f.lockDepth, f.armLength, f.recoil, f.arc, f.resolution, f.maxSpeed, t[0], t[1]].every(fin)) return true;
  if (!(f.tipRadius > 0 && f.lift > 0 && f.armLength > 0 && f.arc > 0 && f.arc < 30 && f.maxSpeed > 0)) return true;
  if (!(f.resolution > 0 && f.resolution <= f.arc && (2 * f.arc) / f.resolution <= 20000)) return true;
  if (!(f.palletWidth > 0 && f.palletWidth < 360 / f.teeth / 2)) return true;
  if (!(f.span > 0 && f.span * (360 / f.teeth) + f.palletWidth < 180)) return true;
  if (!(f.recoil >= 0 && f.recoil < 45)) return true;
  if (!(t[0] <= t[1])) return true;
  for (const w of [f.wear?.entry, f.wear?.exit]) if (w !== undefined && !(fin(w) && w >= 0)) return true;
  return f.lockDepth - Math.min(f.wear?.entry ?? 0, f.wear?.exit ?? 0) + f.armLength >= f.tipRadius;
}
function edgesOf(f: Fx): number[] {
  const n = Math.ceil((2 * f.arc) / f.resolution), e: number[] = [];
  for (let k = 0; k < n; k++) e.push(-f.arc + k * f.resolution);
  e.push(f.arc);
  return e.filter((x, k) => k === 0 || x > e[k - 1]!);
}
const travel = (f: Fx, leg: Leg, a: number) => (leg === "forward" ? a + f.arc : 3 * f.arc - a);

interface Geo { p: Iv; th: Record<Pallet, Iv>; kappa: Iv; wH: Iv; w: Iv; H: number; W: Record<Pallet, number> }
function geo(f: Fx): Geo {
  const p = div(pt(360), pt(f.teeth)), e = mul(pt(f.recoil), DEG), tan = f.recoil === 0 ? pt(0) : div(sinI(e), cosI(e));
  return { p, th: { entry: pt(0), exit: mul(pt(f.span), p) }, kappa: div(mul(tan, RAD), pt(f.tipRadius)), wH: div(pt(f.palletWidth), pt(f.lift)), w: pt(f.palletWidth), H: f.lift, W: { entry: f.wear?.entry ?? 0, exit: f.wear?.exit ?? 0 } };
}
const other = (p: Pallet): Pallet => (p === "entry" ? "exit" : "entry");
const lamOf = (c: { lamE: Iv; lamX: Iv }, p: Pallet) => (p === "entry" ? c.lamE : c.lamX);
function ownLams(f: Fx, g: Geo, a: Iv): { lamE: Iv; lamX: Iv } {
  const s = mul(pt(f.armLength), sinI(mul(a, DEG)));
  return { lamE: sub(pt(f.lockDepth - g.W.entry), s), lamX: add(pt(f.lockDepth - g.W.exit), s) };
}
function contact(g: Geo, p: Pallet, lam: Iv): Iv {
  const th = g.th[p];
  const lockPart = lam[1] > 0 ? mul(g.kappa, [Math.max(lam[0], 0), lam[1]]) : pt(0);
  const impPart = lam[0] < 0 ? mul(g.wH, [Math.max(-lam[1], 0), -lam[0]]) : pt(0);
  if (lam[0] > 0) return sub(th, lockPart);
  if (lam[1] < 0) return add(th, impPart);
  return [sub(th, lockPart)[0], add(th, impPart)[1]];
}
/** Every other tooth against both pallets: null (clear), or the kind and the first tooth found. */
function clashOf(f: Fx, g: Geo, psi: Iv, pl: Pallet, tooth: number, lam: { lamE: Iv; lamX: Iv }, only?: { pallet: Pallet; tooth: number }): { kind: string; pallet: Pallet; tooth: number } | null {
  let possible: { kind: string; pallet: Pallet; tooth: number } | null = null;
  for (const R of ["entry", "exit"] as const) {
    if (only && only.pallet !== R) continue;
    const l = lamOf(lam, R);
    if (!(l[1] > -g.H)) continue;
    const lo = l[1] > 0 ? -mul(g.kappa, pt(l[1]))[1] : mul(g.wH, pt(-l[1]))[0];
    const sure = l[0] > -g.H, hi = !sure ? g.w[1] : l[0] > 0 ? -mul(g.kappa, pt(l[0]))[0] : mul(g.wH, pt(-l[0]))[1];
    for (let i = 0; i < f.teeth; i++) {
      if ((R === pl && (((i - tooth) % f.teeth) + f.teeth) % f.teeth === 0) || (only && only.tooth !== i)) continue;
      let d = sub(add(psi, mul(pt(i), g.p)), g.th[R]);
      const k = Math.round((d[0] + d[1]) / 720);
      if (k !== 0) d = sub(d, pt(360 * k));
      if (d[1] < lo || d[0] > g.w[1]) continue;
      if (sure && d[0] > hi && d[1] < g.w[0]) return { kind: "contact", pallet: R, tooth: i };
      possible ??= { kind: "contact-possible", pallet: R, tooth: i };
    }
  }
  return possible;
}

// ---------------------------------------------------------------- shape
const isIv = (x: unknown): x is Iv => Array.isArray(x) && x.length === 2 && typeof x[0] === "number" && typeof x[1] === "number" && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[0] <= x[1];
const isPallet = (x: unknown): x is Pallet => x === "entry" || x === "exit";
function cellShape(c: unknown): c is Cell {
  const x = c as Cell;
  if (!x || typeof x !== "object" || (x.leg !== "forward" && x.leg !== "return") || !isIv(x.a) || !isIv(x.lamE) || !isIv(x.lamX) || !isIv(x.psi)) return false;
  if (!isPallet(x.pallet) || !Number.isInteger(x.tooth) || typeof x.phase !== "string") return false;
  if (x.drop !== undefined) {
    const d = x.drop;
    if (!d || !isPallet(d.from) || !isPallet(d.to) || !Number.isInteger(d.released) || typeof d.landing !== "string" || !isIv(d.landLam)) return false;
    if (!(d.lander === null || Number.isInteger(d.lander)) || !(d.advance === null || isIv(d.advance))) return false;
  }
  return x.clash === undefined || (!!x.clash && isPallet(x.clash.pallet) && Number.isInteger(x.clash.tooth));
}

/** Re-derive one cell from the carried state: the phase, ψ and drop it must state, or the stop it must be. */
type Step = { kind: "cell"; phase: string; psi: Iv; drop?: Drop; next: { pallet: Pallet; tooth: number }; states: [Iv, Pallet, number][] } | { kind: "stop"; stop: string; drop?: Drop };
function step(g: Geo, c: Cell, st: { pallet: Pallet; tooth: number }, first: boolean): Step {
  const lam = lamOf(c, st.pallet), th = g.th[st.pallet], down = (c.leg === "forward") === (st.pallet === "entry");
  const toPsi = (theta: Iv, j: number) => sub(theta, mul(pt(j), g.p));
  if (first && !(lam[0] > 0)) return { kind: "stop", stop: "start-not-locked" };
  if (lam[0] > -g.H) {
    const phase = lam[0] > 0 ? "lock" : lam[1] < 0 ? (down ? "impulse" : "push-back") : down ? "unlock" : "relock";
    const psi = toPsi(contact(g, st.pallet, lam), st.tooth);
    return { kind: "cell", phase, psi, next: st, states: [[c.psi, st.pallet, st.tooth]] };
  }
  if (lam[1] >= 0 || !down) return { kind: "stop", stop: "resolution-coarse" };
  const pre = toPsi(add(th, mul(g.wH, [Math.min(Math.max(-lam[1], 0), g.H), g.H])), st.tooth), rel = toPsi(add(th, g.w), st.tooth);
  const to = other(st.pallet), lq = lamOf(c, to);
  const landing = lq[0] > 0 ? "lock" : lq[1] < 0 && lq[0] > -g.H ? "impulse-face" : lq[1] < -g.H ? "escape" : "unresolved";
  const base = { from: st.pallet, to, released: st.tooth, landing, landLam: lq };
  if (landing === "escape") return { kind: "stop", stop: "escape-run", drop: { ...base, lander: null, advance: null } };
  if (landing === "unresolved") return { kind: "stop", stop: lq[1] > 0 ? "lock-margin-unresolved" : "escape-unresolved", drop: { ...base, lander: null, advance: null } };
  const land = contact(g, to, lq), x = div(sub(land, rel), g.p), i = Math.floor(x[0]);
  // A single landing tooth; within 1e-6 of a tie the engine may have called it unresolved (it decides with a margin).
  const tie = !(x[0] > i && x[1] < i + 1), near = x[0] < i + 1e-6 || x[1] > i + 1 - 1e-6;
  if (tie || (near && c.drop?.lander === null)) return { kind: "stop", stop: "drop-unresolved", drop: { ...base, lander: null, advance: null } };
  const after = toPsi(land, i), advance = sub(after, rel);
  return { kind: "cell", phase: "drop", psi: hull(hull(pre, rel), after), drop: { ...base, lander: i, advance }, next: { pallet: to, tooth: i }, states: [[hull(pre, rel), st.pallet, st.tooth], [after, to, i]] };
}

/** Re-check an escapement witness, imports none. */
export function checkEscapementWitness(input: unknown): EscapementCheck {
  let acceptedTo = 0;
  const no = (fault: EscapementFault, detail: string): EscapementCheck => ({ ok: false, fault, detail, acceptedTo });
  const w = input as { schema: string; fixture: Fx; cells: unknown[]; claims: any; assumes: unknown[]; digest: string };
  if (!w || typeof w !== "object" || w.schema !== "mutiny.escapement/1" || !Array.isArray(w.cells) || !w.claims || typeof w.claims !== "object" || !Array.isArray(w.assumes) || typeof w.digest !== "string")
    return no("schema", "not a mutiny.escapement/1 witness");
  const { digest, ...body } = w;
  if (escapementSha(body) !== digest) return no("digest", "the digest does not match the witness");
  const f = w.fixture, cl = w.claims;
  if (!w.cells.every(cellShape)) return no("schema", "a cell is malformed");
  const cells = w.cells as Cell[];
  if (fixtureProblem(f)) {
    if (cl.stop === "fixture-invalid" && !cells.length && cl.stopCell === null) return finish(f, cells, "fixture-invalid", null, { pallet: "entry", tooth: 0 }, []);
    return no("fixture", "the fixture is not one the solver accepts, and the witness does not say so");
  }
  if (cl.stop === "fixture-invalid") return no("fixture", "the fixture is valid, yet the witness says it is not");
  const g = geo(f), edges = edgesOf(f), order: [Leg, Iv][] = [];
  for (let k = 0; k + 1 < edges.length; k++) order.push(["forward", [edges[k]!, edges[k + 1]!]]);
  for (let k = edges.length - 1; k > 0; k--) order.push(["return", [edges[k - 1]!, edges[k]!]]);
  if (cells.length > order.length) return no("tiling", "more cells than the swing has");
  let st: { pallet: Pallet; tooth: number } = { pallet: "entry", tooth: 0 };
  const landings: Iv[] = [];
  const torque = torqueOf(f);
  for (let k = 0; k < cells.length; k++) {
    const c = cells[k]!, [leg, a] = order[k]!;
    if (c.leg !== leg || c.a[0] !== a[0] || c.a[1] !== a[1]) return no("tiling", `cell ${k} is not the swing's cell ${leg} [${a[0]}, ${a[1]}]`);
    const own = ownLams(f, g, a);
    if (!holds(c.lamE, own.lamE) || !holds(c.lamX, own.lamX)) return no("enclosure", `cell ${k}: a stated λ does not contain the checker's own`);
    if (c.pallet !== st.pallet || c.tooth !== st.tooth) return no("phase", `cell ${k}: the engaged pallet or tooth is not the one carried from before`);
    if (k === 0 && !(torque[0] > 0)) return no("stop", "the torque may not hold the wheel on the pallets, yet cells are stated");
    const s = step(g, c, st, k === 0);
    if (s.kind === "stop") return no("phase", `cell ${k}: the checker stops here (${s.stop}), the witness goes on`);
    if (c.phase !== s.phase) return no("phase", `cell ${k}: stated ${c.phase}, the checker finds ${s.phase}`);
    if (!holds(c.psi, s.psi)) return no("wheel", `cell ${k}: the stated wheel band does not contain the checker's own`);
    if (s.drop) {
      const d = c.drop;
      if (!d || d.from !== s.drop.from || d.to !== s.drop.to || d.released !== s.drop.released || d.landing !== s.drop.landing || d.lander !== s.drop.lander || !same(d.landLam, s.drop.landLam) || !d.advance || !holds(d.advance, s.drop.advance!))
        return no("drop", `cell ${k}: the stated drop is not the checker's (lander ${s.drop.lander}, landing ${s.drop.landing})`);
      landings.push(d.landLam);
    } else if (c.drop !== undefined) return no("drop", `cell ${k}: a drop is stated where the checker finds ${s.phase}`);
    if (c.clash !== undefined) return no("clash", `cell ${k}: a clash is stated on a verified cell`);
    for (const [psi, pl, t] of s.states) {
      const x = clashOf(f, g, psi, pl, t, c);
      if (x) return no("clash", `cell ${k}: tooth ${x.tooth} may be inside the ${x.pallet} pallet (${x.kind})`);
    }
    st = s.next;
    acceptedTo = travel(f, leg, leg === "forward" ? a[1] : a[0]);
  }
  // The stop.
  const sc = cl.stopCell as Cell | null;
  if (cells.length === order.length) {
    if (cl.stop !== "certified" || sc !== null) return no("stop", "every cell is verified, yet the witness stops");
    return finish(f, cells, "certified", null, st, landings);
  }
  if (cl.stop === "certified") return no("stop", "the witness says certified, yet the swing has cells it does not state");
  if (!cellShape(sc)) return no("stop", "the stop cell is missing or malformed");
  // The look-ahead (a contact found past a first contact-possible cell): its cells re-derived as verified ones are,
  // the wheel taken as free, the first one's clash found by this checker; then the stop cell must prove the contact.
  const look = cl.lookahead as unknown;
  if (look !== undefined && (cl.stop !== "contact" || !Array.isArray(look) || !look.length)) return no("stop", "a look-ahead is stated on a stop that is not a contact found past a possible one");
  const ahead = (look ?? []) as Cell[], lookStart = cells.length;
  let st0 = st;
  for (const [j, c] of ahead.entries()) {
    const k = lookStart + j, o = order[k];
    if (!cellShape(c)) return no("schema", `look-ahead cell ${j} is malformed`);
    if (!o || c.leg !== o[0] || c.a[0] !== o[1][0] || c.a[1] !== o[1][1]) return no("tiling", `look-ahead cell ${j} is not the swing's next cell`);
    const own = ownLams(f, g, o[1]);
    if (!holds(c.lamE, own.lamE) || !holds(c.lamX, own.lamX)) return no("enclosure", `look-ahead cell ${j}: a stated λ does not contain the checker's own`);
    if (c.pallet !== st0.pallet || c.tooth !== st0.tooth) return no("phase", `look-ahead cell ${j}: the engaged pallet or tooth is not the one carried`);
    const s = step(g, c, st0, k === 0);
    if (s.kind === "stop") return no("phase", `look-ahead cell ${j}: the checker stops here (${s.stop}), the look-ahead goes on`);
    if (c.phase !== s.phase) return no("phase", `look-ahead cell ${j}: stated ${c.phase}, the checker finds ${s.phase}`);
    if (!holds(c.psi, s.psi)) return no("wheel", `look-ahead cell ${j}: the stated wheel band does not contain the checker's own`);
    if (s.drop) {
      const d = c.drop;
      if (!d || d.from !== s.drop.from || d.to !== s.drop.to || d.released !== s.drop.released || d.landing !== s.drop.landing || d.lander !== s.drop.lander || !same(d.landLam, s.drop.landLam) || !d.advance || !holds(d.advance, s.drop.advance!))
        return no("drop", `look-ahead cell ${j}: the stated drop is not the checker's`);
    } else if (c.drop !== undefined) return no("drop", `look-ahead cell ${j}: a drop is stated where the checker finds ${s.phase}`);
    // A stated clash must be one this checker finds; the first cell must state one (it ends the verified range).
    if (j === 0 && !c.clash) return no("clash", "the first look-ahead cell states no clash");
    if (c.clash && !s.states.some(([psi, pl, t]) => clashOf(f, g, psi, pl, t, c, c.clash) !== null)) return no("clash", `look-ahead cell ${j}: the checker finds no clash of tooth ${c.clash.tooth} with the ${c.clash.pallet} pallet`);
    st0 = s.next;
  }
  const [leg, a] = order[cells.length + ahead.length] ?? [];
  if (!leg || !a) return no("stop", "the stop cell lies past the swing");
  if (sc.leg !== leg || sc.a[0] !== a[0] || sc.a[1] !== a[1]) return no("stop", "the stop cell is not the next cell of the swing");
  const own = ownLams(f, g, a);
  if (!holds(sc.lamE, own.lamE) || !holds(sc.lamX, own.lamX)) return no("enclosure", "the stop cell: a stated λ does not contain the checker's own");
  if (sc.pallet !== st0.pallet || sc.tooth !== st0.tooth) return no("stop", "the stop cell's engaged pallet or tooth is not the one carried");
  let stop: string;
  if (!cells.length && !ahead.length && !(torque[0] > 0)) stop = "cam-lift-off";
  else {
    const s = step(g, sc, st0, !cells.length && !ahead.length);
    if (s.kind === "stop") {
      if (ahead.length) return no("stop", `the checker stops at the cell after the look-ahead (${s.stop}): no contact is proven there`);
      stop = s.stop;
      if (s.drop) {
        const d = sc.drop;
        if (!d || d.landing !== s.drop.landing || d.from !== s.drop.from || d.released !== s.drop.released || !same(d.landLam, s.drop.landLam) || d.lander !== null) return no("drop", "the stop cell's drop is not the checker's");
        if (stop !== "drop-unresolved") landings.push(d.landLam);
      }
    } else {
      // Only a clash can stop a cell the checker finds whole.
      let found: { kind: string; pallet: Pallet; tooth: number } | null = null;
      for (const [psi, pl, t] of s.states) { found ??= clashOf(f, g, psi, pl, t, sc); }
      if (!found || !sc.clash) return no("stop", "the checker finds the stop cell clear");
      if (s.drop) {
        const d = sc.drop;
        if (!d || d.landing !== s.drop.landing || d.lander !== s.drop.lander || !d.advance || !holds(d.advance, s.drop.advance!)) return no("drop", "the stop cell's drop is not the checker's");
      }
      if (cl.stop === "contact") {
        const proven = s.states.some(([psi, pl, t]) => clashOf(f, g, psi, pl, t, sc, sc.clash)?.kind === "contact");
        if (!proven) return no("clash", "the stated contact is not proven by the checker");
        stop = "contact";
      } else if (ahead.length) return no("clash", "the look-ahead ends on a cell whose contact is not stated proven");
      else stop = "contact-possible";
    }
  }
  if (cl.stop !== stop) return no("stop", `stated ${cl.stop}, the checker finds ${stop}`);
  return finish(f, cells, stop, sc, st, landings);

  function finish(fx: Fx, cs: Cell[], stopR: string, stopCell: Cell | null, end: { pallet: Pallet; tooth: number }, lands: Iv[]): EscapementCheck {
    const requested = [0, Number.isFinite(fx?.arc) ? 4 * fx.arc : 0], last = cs.at(-1);
    const verified = [0, last ? travel(fx, last.leg, last.leg === "forward" ? last.a[1] : last.a[0]) : 0];
    if (!same(cl.requested, requested) || !same(cl.verified, verified)) return no("range", `the requested or verified range is not [0, ${requested[1]}] / [0, ${verified[1]}]`);
    if (stopR !== "certified" && !same(cl.stopCell, stopCell)) return no("stop", "the stop cell is not the one checked");
    // The sequence and the anchor's cycle.
    const seq: { leg: Leg; pallet: Pallet; phase: string; at: number }[] = [];
    for (const c of cs) {
      const at = c.leg === "forward" ? c.a[0] : c.a[1], lst = seq.at(-1);
      if (!lst || lst.leg !== c.leg || lst.pallet !== c.pallet || lst.phase !== c.phase || c.phase === "drop") seq.push({ leg: c.leg, pallet: c.pallet, phase: c.phase, at });
    }
    if (!same(cl.sequence, seq)) return no("sequence", "the stated phase sequence is not the cells'");
    const legs: Leg[] = stopR === "certified" ? ["forward", "return"] : cs.some((c) => c.leg === "return") ? ["forward"] : [];
    const cycle = legs.length > 0 && legs.every((l) => seq.filter((s) => s.leg === l).map((s) => s.phase).join() === "lock,unlock,impulse,drop,lock");
    if (cl.cycle !== cycle) return no("sequence", `the stated cycle (${cl.cycle}) is not the checker's (${cycle})`);
    // The count and the rows.
    const count = stopR === "escape-run" ? { teeth: 2, atLeast: true } : stopR === "certified" && end.pallet === "entry" ? { teeth: 0 - end.tooth, atLeast: false } : { teeth: null, atLeast: false };
    if (!same(cl.count, count)) return no("count", `the stated count is not the checker's (${count.teeth}${count.atLeast ? " or more" : ""})`);
    const achieved = count.teeth === null ? [0, null] : count.atLeast ? [count.teeth, null] : [count.teeth, count.teeth];
    const status = count.teeth === null ? "not_proven" : count.teeth === 1 && !count.atLeast ? "met" : "short";
    const rows: unknown[] = [{ id: "one-tooth-per-double-swing", requirement: "The escape wheel advances exactly one tooth (360°/N) per double swing of the pendulum", unit: "teeth", required: 1, achieved, status }];
    if (lands.length) {
      const lo = Math.min(...lands.map((x) => x[0])), hi = Math.min(...lands.map((x) => x[1]));
      rows.push({ id: "drop-lands-on-lock", requirement: "Each drop lands on a locking face (drop lock above 0)", unit: "mm", required: 0, achieved: [lo, hi], status: lo > 0 ? "met" : hi < 0 ? "short" : "not_proven" });
    }
    if (!same(cl.rows, rows)) return no("rows", "the stated rows are not the checker's");
    const verdict = stopR === "certified" ? "clear" : stopR === "contact" ? "blocked" : "not_proven";
    if (cl.verdict !== verdict) return no("verdict", `stated ${cl.verdict}, the checker finds ${verdict}`);
    return { ok: true, cells: cs.length, verified: [0, verified[1]!], stop: stopR, verdict, teeth: count.teeth, status: (rows as { status: string }[]).map((r) => r.status) };
  }
}
