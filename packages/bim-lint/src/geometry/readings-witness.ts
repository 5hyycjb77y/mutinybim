// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for planar readings (readings.ts: the ball check valve and the faucet disc cartridge).
 *
 * It imports nothing from the solver: chain-witness.ts first re-proves the stored planar travel, and its cos and sin
 * are used here; everything else is this file's own (each result rounded to nearest, then stepped one float outward;
 * acos is Math.acos widened by 8 ulps). Per reading:
 *   - the declaration is well formed, and the driver moves the reading's link straight off the ground (an R joint for
 *     port rows, a P joint for spring rows), so the quantity is a closed form in the driver value q;
 *   - the verified part is the stroke cut to the certified travel [driver.from, certifiedTo];
 *   - the pieces tile it exactly, low to high, and each stored enclosure holds this file's own over the piece
 *     ("reading-enclosure"); the least value holds this file's ("reading-enclosure");
 *   - the status is this file's (short: a piece wholly below required, met: the whole stroke verified and every piece
 *     at or above it, else not_proven), or not_proven where this file could say more (an under-claim). A short must
 *     name a piece this file sees wholly below ("reading-status").
 * Every declaration needs exactly one row ("reading-missing").
 */
import { checkChainWitness, checkerTrig, SLACK, type ChainFault, type CheckerChain, type CheckerSegment, type CIv } from "./chain-witness";

type P2 = readonly [number, number];
type Band = number | readonly [number, number];
type Hole = { readonly at: P2; readonly r: number };
export interface ReadingClaim {
  readonly id: string; readonly link: string; readonly stroke: { readonly from: number; readonly to: number }; readonly required: number;
  readonly quantity:
    | { readonly kind: "port-gap" | "port-area"; readonly slots: readonly Hole[]; readonly ports: readonly Hole[] }
    | { readonly kind: "spring-surplus"; readonly pressure: Band; readonly seatRadius: number; readonly rate: Band; readonly preload: Band }
    | { readonly kind: "spring-return"; readonly rate: Band; readonly preload: Band };
}
export interface ReadingRowClaim {
  readonly id: string; readonly required: number; readonly stroke: { readonly from: number; readonly to: number };
  readonly verified: readonly [number, number] | null; readonly least: CIv | null; readonly status: "met" | "short" | "not_proven";
  readonly at: readonly [number, number] | null; readonly pieces: readonly { readonly from: number; readonly to: number; readonly value: CIv }[];
}
export interface ReadingWitnessIn {
  readonly kind: string; readonly chain: CheckerChain; readonly driver: { readonly joint: string; readonly from: number; readonly to: number };
  readonly state: string; readonly certifiedTo: number; readonly halt?: unknown; readonly segments: readonly CheckerSegment[];
  readonly readings: readonly ReadingClaim[]; readonly rows: readonly ReadingRowClaim[];
}
export type ReadingFault = ChainFault | "kind" | "travel-state" | "reading-input" | "reading-missing" | "reading-range" | "reading-tiling" | "reading-enclosure" | "reading-status";
export interface ReadingOwn { readonly id: string; readonly status: "met" | "short" | "not_proven"; readonly verified: readonly [number, number] | null; readonly least: CIv | null; readonly at: readonly [number, number] | null }
export type ReadingVerdict =
  | { readonly ok: true; readonly verdict: "clear" | "not_proven"; readonly travelTo: number; readonly rows: readonly ReadingOwn[] }
  | { readonly ok: false; readonly reason: ReadingFault; readonly row?: string; readonly piece?: number; readonly segment?: number; readonly detail?: string };

// --- own arithmetic --------------------------------------------------------------------------------------------
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function up(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x; u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const down = (x: number) => -up(-x);
const iv = (lo: number, hi: number): CIv => [down(lo), up(hi)];
const P = (x: number): CIv => [x, x];
const add = (x: CIv, y: CIv) => iv(x[0] + y[0], x[1] + y[1]);
const sub = (x: CIv, y: CIv) => iv(x[0] - y[1], x[1] - y[0]);
function mul(x: CIv, y: CIv): CIv {
  const a = x[0] * y[0], b = x[0] * y[1], c = x[1] * y[0], d = x[1] * y[1];
  return iv(Math.min(a, b, c, d), Math.max(a, b, c, d));
}
function sq(x: CIv): CIv {
  if (x[0] >= 0) return iv(x[0] * x[0], x[1] * x[1]);
  if (x[1] <= 0) return iv(x[1] * x[1], x[0] * x[0]);
  return [0, up(Math.max(x[0] * x[0], x[1] * x[1]))];
}
const sqrtC = (x: CIv): CIv => iv(Math.sqrt(Math.max(0, x[0])), Math.sqrt(Math.max(0, x[1])));
const RAD: CIv = [down(Math.PI / 180), up(Math.PI / 180)];
/** π ∈ [Math.PI, Math.PI + 2⁻⁵¹]. */
const PI_C: CIv = [Math.PI, Math.PI + 2 ** -51];
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isIv = (x: unknown): x is CIv => Array.isArray(x) && x.length === 2 && fin(x[0]) && fin(x[1]) && x[0] <= x[1];
const bandOk = (b: unknown) => fin(b) || isIv(b);
const band = (b: Band): CIv => (typeof b === "number" ? [b, b] : [b[0], b[1]]);
const loose = (y: CIv): CIv => [y[0] - SLACK * Math.max(1, Math.abs(y[0])), y[1] + SLACK * Math.max(1, Math.abs(y[1]))];
const holds = (outer: CIv, inner: CIv) => { const o = loose(outer); return o[0] <= inner[0] && o[1] >= inner[1]; };
const acosC = (x: number): CIv => { const v = Math.acos(Math.max(-1, Math.min(1, x))), w = 8 * (Math.abs(v) * Number.EPSILON + 2 ** -1074); return [Math.max(0, v - w), v + w]; };
/** The lens of two equal circles of radius r at one distance d, enclosed. */
function lens(d: number, r: number): CIv {
  if (d >= 2 * r) return [0, 0];
  const D = P(Math.max(0, d)), R = P(r), c = mul(D, iv(1 / (2 * r), 1 / (2 * r)));
  const ac: CIv = [acosC(c[1])[0], acosC(c[0])[1]];
  const a = sub(mul(mul(P(2), sq(R)), ac), mul(mul(D, P(0.5)), sqrtC(sub(mul(P(4), sq(R)), sq(D)))));
  return [Math.max(0, a[0]), a[1]];
}

type Joint = CheckerChain["joints"][number];
function value(_ch: CheckerChain, j: Joint, rd: ReadingClaim, Q: CIv): CIv {
  const q = rd.quantity;
  if (q.kind === "spring-surplus") {
    const A = mul(PI_C, sq(P(q.seatRadius)));
    return sub(sub(mul(band(q.pressure), A), band(q.preload)), mul(band(q.rate), Q));
  }
  if (q.kind === "spring-return") return add(band(q.preload), mul(band(q.rate), Q));
  if (j.kind !== "R") return [-Infinity, Infinity];
  const phi = mul(Q, RAD), c = checkerTrig.cos(phi), s = checkerTrig.sin(phi);
  let acc: CIv | null = null;
  for (const sl of q.slots) {
    const vx = P(sl.at[0] - j.at.b[0]), vy = P(sl.at[1] - j.at.b[1]);
    const S: [CIv, CIv] = [add(P(j.at.a[0]), sub(mul(c, vx), mul(s, vy))), add(P(j.at.a[1]), add(mul(s, vx), mul(c, vy)))];
    for (const p of q.ports) {
      const d = sqrtC(add(sq(sub(S[0], P(p.at[0]))), sq(sub(S[1], P(p.at[1])))));
      const v: CIv = q.kind === "port-gap" ? sub(d, P(sl.r + p.r)) : [lens(d[1], sl.r)[0], lens(d[0], sl.r)[1]];
      acc = acc === null ? v : q.kind === "port-gap" ? [Math.min(acc[0], v[0]), Math.min(acc[1], v[1])] : add(acc, v);
    }
  }
  return acc ?? [0, 0];
}
function inputOk(ch: CheckerChain, rd: ReadingClaim): Joint | null {
  if (!rd || typeof rd.id !== "string" || !rd.stroke || !fin(rd.stroke.from) || !fin(rd.stroke.to) || !fin(rd.required) || !rd.quantity) return null;
  const j = ch.joints.find((x) => x.id === ch.driver);
  if (ch.drivers || !j || j.a !== ch.ground || j.b !== rd.link || !ch.links.some((l) => l.id === rd.link)) return null;
  const q = rd.quantity;
  if (q.kind === "port-gap" || q.kind === "port-area") {
    const holes = [...(Array.isArray(q.slots) ? q.slots : []), ...(Array.isArray(q.ports) ? q.ports : [])];
    if (j.kind !== "R" || !q.slots?.length || !q.ports?.length) return null;
    if (!holes.every((h) => h && Array.isArray(h.at) && fin(h.at[0]) && fin(h.at[1]) && fin(h.r) && h.r > 0)) return null;
    if (q.kind === "port-area" && !holes.every((h) => h.r === holes[0]!.r)) return null;
    return j;
  }
  if (q.kind === "spring-surplus" || q.kind === "spring-return") {
    if (j.kind !== "P" || !bandOk(q.rate) || !bandOk(q.preload) || band(q.rate)[0] < 0) return null;
    if (q.kind === "spring-surplus" && (!bandOk(q.pressure) || !fin(q.seatRadius) || !(q.seatRadius > 0))) return null;
    return j;
  }
  return null;
}

/** Re-check a reading witness: the planar travel, then every row in this file's own arithmetic. */
export function checkReadingWitness(w: ReadingWitnessIn): ReadingVerdict {
  if (!w || w.kind !== "reading") return { ok: false, reason: "kind", detail: `a ${String(w?.kind)} witness: this checker reads kind "reading"` };
  const ch = w.chain, drv = w.driver;
  if (!ch || !drv || !fin(drv.from) || !fin(drv.to) || drv.joint !== ch.driver || !Array.isArray(w.segments) || !Array.isArray(w.readings) || !Array.isArray(w.rows))
    return { ok: false, reason: "bad-input" };
  const v = checkChainWitness(ch, drv, w.segments);
  if (!v.ok) return { ok: false, reason: v.reason, segment: v.segment };
  const T = v.to;
  if (T !== w.certifiedTo || (w.state === "certified") !== (T === drv.to) || (w.state !== "certified" && w.state !== "halted") || (w.state === "halted") !== (w.halt !== undefined))
    return { ok: false, reason: "travel-state" };
  const ids = w.readings.map((r) => r?.id);
  if (new Set(ids).size !== ids.length || w.rows.length !== w.readings.length) return { ok: false, reason: "reading-missing" };
  const own: ReadingOwn[] = [];
  for (const rd of w.readings) {
    const j = inputOk(ch, rd);
    if (!j) return { ok: false, reason: "reading-input", row: rd?.id };
    const c = w.rows.find((r) => r?.id === rd.id);
    if (!c) return { ok: false, reason: "reading-missing", row: rd.id };
    if (c.required !== rd.required || !c.stroke || c.stroke.from !== rd.stroke.from || c.stroke.to !== rd.stroke.to) return { ok: false, reason: "reading-input", row: rd.id };
    // The verified part: the stroke cut to the certified travel.
    const a = Math.min(rd.stroke.from, rd.stroke.to), b = Math.max(rd.stroke.from, rd.stroke.to), lo = Math.max(a, Math.min(drv.from, T)), hi = Math.min(b, Math.max(drv.from, T));
    const verified: [number, number] | null = lo <= hi ? [lo, hi] : null;
    if (verified === null ? c.verified !== null : !Array.isArray(c.verified) || c.verified[0] !== verified[0] || c.verified[1] !== verified[1]) return { ok: false, reason: "reading-range", row: rd.id };
    // The pieces tile it.
    const ps = c.pieces;
    if (!Array.isArray(ps) || (verified === null) !== (ps.length === 0)) return { ok: false, reason: "reading-tiling", row: rd.id };
    let at = verified?.[0], leastLo = Infinity, leastHi = Infinity, bad: [number, number] | null = null, allAbove = true;
    for (const [k, p] of ps.entries()) {
      if (!p || !fin(p.from) || !fin(p.to) || p.from !== at || p.to < p.from || (p.to === p.from && verified![0] !== verified![1])) return { ok: false, reason: "reading-tiling", row: rd.id, piece: k };
      at = p.to;
      const mine = value(ch, j, rd, [p.from, p.to]);
      if (!isIv(p.value) || !holds(p.value, mine)) return { ok: false, reason: "reading-enclosure", row: rd.id, piece: k };
      leastLo = Math.min(leastLo, mine[0]); leastHi = Math.min(leastHi, mine[1]);
      if (mine[1] < rd.required) bad ??= [p.from, p.to];
      if (!(mine[0] >= rd.required)) allAbove = false;
    }
    if (verified && at !== verified[1]) return { ok: false, reason: "reading-tiling", row: rd.id };
    const least: CIv | null = ps.length ? [leastLo, leastHi] : null;
    if (least === null ? c.least !== null : !isIv(c.least) || !holds(c.least, least)) return { ok: false, reason: "reading-enclosure", row: rd.id };
    const whole = !!verified && verified[0] === a && verified[1] === b;
    const status = bad ? "short" : whole && allAbove ? "met" : "not_proven";
    if (c.status !== status && c.status !== "not_proven") return { ok: false, reason: "reading-status", row: rd.id, detail: `claimed ${c.status}, re-derived ${status}` };
    if (c.status === "short") {
      const p = ps.find((x) => c.at && x.from === c.at[0] && x.to === c.at[1]);
      if (!p || !(value(ch, j, rd, [p.from, p.to])[1] < rd.required)) return { ok: false, reason: "reading-status", row: rd.id, detail: "the short piece is not wholly below" };
    }
    own.push({ id: rd.id, status, verified, least, at: bad });
  }
  return { ok: true, verdict: w.state === "certified" ? "clear" : "not_proven", travelTo: T, rows: own };
}
