// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for path-deviation rows (path-deviation.ts). It imports nothing from the solver:
 * the chain checker (chain-witness.ts) first re-verifies the stored segments, and this file restates the
 * deviation in its own arithmetic (each result rounded to nearest, then stepped one float outward; cos and
 * sin are the chain checker's, widened by 8 ulps).
 *
 * Per stored segment that overlaps the declared stroke, with its enclosure u loosened by the chain
 * checker's SLACK (the chain checker held its own root enclosure inside u up to that slack):
 *   d = n̂_x·(x − at_x) + n̂_y·(y − at_y) + A·cos φ + B·sin φ,  n̂ = (−dir_y, dir_x)/|dir|,
 *   A = n̂_x·p_x + n̂_y·p_y,  B = n̂_y·p_x − n̂_x·p_y   (p the tracer in its link's frame),
 * the trig part as the tighter of its plain form and its mean-value form about φ's midpoint.
 * Over the stroke the largest |d| is enclosed by [max least |d|, max most |d|]; the verified part is the
 * stroke cut to the segments' span. Status: short if some least |d| exceeds the tolerance; met if the
 * whole stroke is verified and every most |d| is within it; else not_proven.
 *
 * A row stands only when: its declaration is the one checked (tolerance, stroke and id, a forged tolerance
 * is "deviation-spec"); it has one piece per overlapping segment, same driver intervals, each holding this
 * checker's own enclosure ("deviation-enclosure"); its maxAbs holds this checker's ("deviation-enclosure");
 * its verified range is this checker's ("deviation-range"); and its status is this checker's, or
 * not_proven where this checker could say more (an under-claim, never a forgery). A met this checker does
 * not reach, or a short it does not witness (its `at` must be a segment whose own least |d| exceeds the
 * tolerance), is "deviation-status". Every declaration needs exactly one row
 * ("deviation-missing").
 */
import { checkChainWitness, checkerTrig, SLACK, type ChainFault, type CheckerChain, type CheckerSegment, type CIv } from "./chain-witness";

type P2 = readonly [number, number];
export interface DeviationClaim {
  readonly id: string;
  readonly tracer: { readonly link: string; readonly point: P2 };
  readonly ruler: { readonly at: P2; readonly dir: P2 };
  readonly stroke: { readonly from: number; readonly to: number };
  readonly tolerance: number;
}
export interface DeviationRowClaim {
  readonly id: string; readonly tolerance: number; readonly stroke: { readonly from: number; readonly to: number };
  readonly verified: readonly [number, number] | null; readonly maxAbs: CIv; readonly status: "met" | "short" | "not_proven";
  readonly at: readonly [number, number] | null; readonly pieces: readonly { readonly from: number; readonly to: number; readonly dev: CIv }[];
}
export type DeviationFault = ChainFault | "deviation-input" | "deviation-spec" | "deviation-missing" | "deviation-enclosure" | "deviation-range" | "deviation-status";
export interface DeviationOwn { readonly id: string; readonly status: "met" | "short" | "not_proven"; readonly verified: readonly [number, number] | null; readonly maxAbs: CIv; readonly at: readonly [number, number] | null; readonly pieces: readonly { from: number; to: number; dev: CIv }[] }
export type DeviationVerdict = { readonly ok: true; readonly to: number; readonly rows: readonly DeviationOwn[] } | { readonly ok: false; readonly reason: DeviationFault; readonly row?: string; readonly segment?: number };

const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function up(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const down = (x: number) => -up(-x);
const iv = (lo: number, hi: number): CIv => [down(lo), up(hi)];
const pt = (x: number): CIv => [x, x];
const add = (x: CIv, y: CIv) => iv(x[0] + y[0], x[1] + y[1]);
const sub = (x: CIv, y: CIv) => iv(x[0] - y[1], x[1] - y[0]);
function mul(x: CIv, y: CIv): CIv {
  const p = [x[0] * y[0], x[0] * y[1], x[1] * y[0], x[1] * y[1]];
  return iv(Math.min(...p), Math.max(...p));
}
const sqrtC = (x: CIv): CIv => iv(Math.sqrt(Math.max(0, x[0])), Math.sqrt(Math.max(0, x[1])));
const recipC = (y: CIv): CIv => (y[0] > 0 || y[1] < 0 ? iv(1 / y[1], 1 / y[0]) : [-Infinity, Infinity]);
const loose = (y: CIv): CIv => [y[0] - SLACK * Math.max(1, Math.abs(y[0])), y[1] + SLACK * Math.max(1, Math.abs(y[1]))];
const absC = (x: CIv): CIv => (x[0] >= 0 ? x : x[1] <= 0 ? [-x[1], -x[0]] : [0, Math.max(-x[0], x[1])]);
const holds = (outer: CIv, inner: CIv) => outer[0] <= inner[0] && outer[1] >= inner[1];
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isP2 = (p: unknown): p is P2 => Array.isArray(p) && p.length === 2 && p.every(fin);
const isIv = (x: unknown): x is CIv => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === "number" && !Number.isNaN(v)) && x[0] <= x[1];

function own(ch: CheckerChain, d: DeviationClaim, segments: readonly CheckerSegment[]): DeviationOwn {
  const k = ch.links.map((l) => l.id).filter((id) => id !== ch.ground).indexOf(d.tracer.link);
  const [dx, dy] = d.ruler.dir, inv = recipC(sqrtC(add(mul(pt(dx), pt(dx)), mul(pt(dy), pt(dy)))));
  const nx = mul(pt(-dy), inv), ny = mul(pt(dx), inv), [px, py] = d.tracer.point;
  const A = add(mul(nx, pt(px)), mul(ny, pt(py))), B = sub(mul(ny, pt(px)), mul(nx, pt(py)));
  const lo = Math.min(d.stroke.from, d.stroke.to), hi = Math.max(d.stroke.from, d.stroke.to);
  const pieces: { from: number; to: number; dev: CIv }[] = [];
  for (const seg of segments) {
    const a = Math.min(seg.from, seg.to), b = Math.max(seg.from, seg.to);
    if (!(lo === hi ? a <= lo && lo <= b : a < hi && b > lo)) continue;
    const x = loose(seg.u[3 * k]!), y = loose(seg.u[3 * k + 1]!), phi = loose(seg.u[3 * k + 2]!);
    let dev = add(mul(nx, sub(x, pt(d.ruler.at[0]))), mul(ny, sub(y, pt(d.ruler.at[1]))));
    if (px !== 0 || py !== 0) {
      const { cos, sin } = checkerTrig, m = pt(phi[0] / 2 + phi[1] / 2);
      const plain = add(mul(A, cos(phi)), mul(B, sin(phi)));
      const slope = sub(mul(B, cos(phi)), mul(A, sin(phi)));
      const centred = add(add(mul(A, cos(m)), mul(B, sin(m))), mul(slope, sub(phi, m)));
      const f: CIv = [Math.max(plain[0], centred[0]), Math.min(plain[1], centred[1])];
      dev = add(dev, f[0] <= f[1] ? f : plain);
    }
    pieces.push({ from: seg.from, to: seg.to, dev });
  }
  let verified: [number, number] | null = null;
  if (segments.length) {
    const s0 = Math.min(segments[0]!.from, segments.at(-1)!.to), s1 = Math.max(segments[0]!.from, segments.at(-1)!.to);
    const v0 = Math.max(s0, lo), v1 = Math.min(s1, hi);
    verified = v0 <= v1 ? [v0, v1] : null;
  }
  let mlo = 0, mhi = 0, atLo: (typeof pieces)[number] | null = null, atHi: (typeof pieces)[number] | null = null;
  for (const p of pieces) {
    const m = absC(p.dev);
    if (!atLo || m[0] > mlo) { mlo = m[0]; atLo = p; }
    if (!atHi || m[1] > mhi) { mhi = m[1]; atHi = p; }
  }
  const whole = verified !== null && verified[0] <= lo && verified[1] >= hi;
  const status = pieces.length && mlo > d.tolerance ? "short" : whole && pieces.length && mhi <= d.tolerance ? "met" : "not_proven";
  const pick = status === "short" ? atLo : atHi;
  return { id: d.id, status, verified, maxAbs: pieces.length ? [mlo, mhi] : [0, Infinity], at: pick ? [Math.min(pick.from, pick.to), Math.max(pick.from, pick.to)] : null, pieces };
}

/**
 * Re-check deviation rows against a chain run's stored segments. `run` is the run the segments were made for
 * (from its start toward its declared end; a halted run's prefix is checked as far as it goes).
 */
export function checkDeviationRows(ch: CheckerChain, run: { readonly from: number; readonly to: number }, segments: readonly CheckerSegment[],
  declared: readonly DeviationClaim[], rows: readonly DeviationRowClaim[]): DeviationVerdict {
  const v = checkChainWitness(ch, run, segments);
  if (!v.ok) return { ok: false, reason: v.reason, segment: v.segment };
  if (!Array.isArray(declared) || !Array.isArray(rows)) return { ok: false, reason: "deviation-input" };
  const moving = ch.links.map((l) => l.id).filter((id) => id !== ch.ground);
  const out: DeviationOwn[] = [];
  for (const d of declared) {
    if (!d || typeof d.id !== "string" || !d.tracer || !moving.includes(d.tracer.link) || !isP2(d.tracer.point) || !d.ruler || !isP2(d.ruler.at) || !isP2(d.ruler.dir)
      || (d.ruler.dir[0] === 0 && d.ruler.dir[1] === 0) || !fin(d.tolerance) || !(d.tolerance > 0) || !d.stroke || !fin(d.stroke.from) || !fin(d.stroke.to)) return { ok: false, reason: "deviation-input", row: d?.id };
    out.push(own(ch, d, segments));
  }
  if (new Set(declared.map((d) => d.id)).size !== declared.length || rows.length !== declared.length) return { ok: false, reason: "deviation-missing" };
  for (const [i, d] of declared.entries()) {
    const o = out[i]!, r = rows.find((x) => x?.id === d.id);
    if (!r) return { ok: false, reason: "deviation-missing", row: d.id };
    if (r.tolerance !== d.tolerance || r.stroke?.from !== d.stroke.from || r.stroke?.to !== d.stroke.to) return { ok: false, reason: "deviation-spec", row: d.id };
    if (!Array.isArray(r.pieces) || r.pieces.length !== o.pieces.length || !isIv(r.maxAbs)) return { ok: false, reason: "deviation-enclosure", row: d.id };
    for (const [j, p] of o.pieces.entries()) {
      const q = r.pieces[j]!;
      if (!q || q.from !== p.from || q.to !== p.to || !isIv(q.dev) || !holds(q.dev, p.dev)) return { ok: false, reason: "deviation-enclosure", row: d.id, segment: j };
    }
    if (!holds(r.maxAbs, o.maxAbs)) return { ok: false, reason: "deviation-enclosure", row: d.id };
    const sameRange = r.verified === null ? o.verified === null : o.verified !== null && Array.isArray(r.verified) && r.verified[0] === o.verified[0] && r.verified[1] === o.verified[1];
    if (!sameRange) return { ok: false, reason: "deviation-range", row: d.id };
    if (r.status !== o.status && r.status !== "not_proven") return { ok: false, reason: "deviation-status", row: d.id };
    // A short names its witness: a driver interval over which this checker's own least |d| exceeds the tolerance.
    if (r.status === "short" && !(Array.isArray(r.at) && o.pieces.some((p) => Math.min(p.from, p.to) === r.at![0] && Math.max(p.from, p.to) === r.at![1] && absC(p.dev)[0] > d.tolerance)))
      return { ok: false, reason: "deviation-status", row: d.id };
  }
  return { ok: true, to: v.to, rows: out };
}
