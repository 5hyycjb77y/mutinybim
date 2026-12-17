// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for latch witnesses (checks.move kind "latch", move-latch.ts). It imports
 * only the chain checker (chain-witness.ts), never the solver (chain.ts, chain-fold.ts, latch.ts):
 * the stop lifting is restated here, and every enclosure is the chain checker's own arithmetic.
 *
 * The witness carries the latch's chain as declared (the handle's stop included), the output
 * joint and the load's sign, the motion's stored segments (on the chain with the stop at `to`
 * lifted, as the solver ran it), and the claims:
 *
 *   state        "over-centre" | "short-of-centre" | "not-proven"
 *   deadCentre   [a, b] in run order, the driver values bracketing the output's turning point
 *   overCentre   [lo, hi], how far `to` lies past it (null for an unbounded end)
 *   snap         [lo, hi], output travel against the load to open, or null
 *   pieces       { from, to, sign } in run order: the slope pieces that matter, no boxes and no
 *                enclosures. The checker encloses each piece's rate itself, inside the stored
 *                segment that covers it (chainRateOver: its own contraction and preconditioner).
 *
 * What it re-derives:
 *  1. The motion: checkChainWitness on the lifted chain. Every piece lies inside one accepted
 *     segment, so its enclosure is on the same branch.
 *  2. Each piece claimed signed (±1) has a rate the checker finds strictly of that sign.
 *  3. Over centre: the stop sits at `to` in the declared chain; the piece ending at a has sign s,
 *     every piece from b to `to` has sign −s (so the output turns inside [a, b] and nowhere in
 *     (b, to]), and load·(−s) is the closing direction: a push from the load drives the handle
 *     into its stop. Then overCentre must lie within [min, max] of |to − a|, |to − b| (rounded to
 *     nearest, as the solver does: half an ulp of the driver), and the snap lower bound must not
 *     exceed the checker's own: y(a) and y(b) are below the peak (y = −load·output), y(to) is the
 *     checker's point enclosure at `to`; its upper bound must cover the checker's own, from the
 *     pieces across [a, b].
 *  4. Short of centre: the last piece's sign makes the load open the latch, and overCentre ≤ 0.
 *     How far past the stop the dead centre lies is not re-derived (it can only make the answer
 *     more cautious: the over-centre row is short either way). No snap.
 *  5. Not proven claims nothing past the motion.
 */
import { chainRateOver, checkChainWitness, type CheckerChain, type CheckerSegment, type ChainFault, type CIv } from "./chain-witness";

export interface LatchPieceClaim { readonly from: number; readonly to: number; readonly sign: 1 | -1 | 0 }
export interface LatchClaims {
  readonly state: "over-centre" | "short-of-centre" | "not-proven";
  readonly deadCentre: readonly [number, number] | null;
  readonly overCentre: readonly [number | null, number | null];
  readonly snap: readonly [number, number] | null;
  readonly pieces: readonly LatchPieceClaim[];
}
export interface LatchParams { readonly chain: CheckerChain; readonly output: string; readonly load: 1 | -1 }
export type LatchFault = ChainFault | "latch-input" | "latch-cover" | "latch-rate" | "latch-sign" | "latch-stop" | "latch-bracket" | "latch-into-stop" | "latch-over-centre" | "latch-snap" | "latch-opens";
export type LatchVerdict = { ok: true; to: number } | { ok: false; reason: LatchFault; segment?: number };

type Seg = CheckerSegment;
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const nextDown = (x: number) => -nextUp(-x);

/** The declared chain with the driver's stop at `to` lifted (arriving there is the destination). */
export function liftStop(chain: CheckerChain, from: number, to: number): { chain: CheckerChain; stopAtTo: boolean } {
  const d = Math.sign(to - from) || 1, driver = chain.joints.find((j) => j.id === chain.driver);
  const stopAtTo = !!driver && (d > 0 ? driver.stops?.max === to : driver.stops?.min === to);
  if (!stopAtTo || !driver) return { chain, stopAtTo };
  const keep = d > 0 ? (driver.stops?.min !== undefined ? { min: driver.stops.min } : {}) : (driver.stops?.max !== undefined ? { max: driver.stops.max } : {});
  return { chain: { ...chain, joints: chain.joints.map((j) => (j === driver ? { ...j, stops: keep } : j)) as CheckerChain["joints"] }, stopAtTo };
}

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const pair = (x: unknown): x is readonly [number, number] => Array.isArray(x) && x.length === 2 && num(x[0]) && num(x[1]) && x[0] <= x[1];

export function checkLatchWitness(params: LatchParams, run: { readonly from: number; readonly to: number }, segments: readonly Seg[], claims: LatchClaims): LatchVerdict {
  if (!params || !params.chain || typeof params.output !== "string" || (params.load !== 1 && params.load !== -1) || !claims || !Array.isArray(claims.pieces))
    return { ok: false, reason: "latch-input" };
  const { chain, stopAtTo } = liftStop(params.chain, run.from, run.to);
  const motion = checkChainWitness(chain, run, segments);
  if (!motion.ok) return { ok: false, reason: motion.reason, segment: motion.segment };
  if (claims.state === "not-proven") return { ok: true, to: motion.to };
  // Anything past the motion's start needs the whole motion: the latch is judged at `to`.
  if (motion.to !== run.to) return { ok: false, reason: "latch-input" };
  const d = Math.sign(run.to - run.from) || 1, load = params.load, P = claims.pieces;
  if (!P.length || !P.every((p) => p && num(p.from) && num(p.to) && Math.sign(p.to - p.from) === d && (p.sign === 1 || p.sign === -1 || p.sign === 0)))
    return { ok: false, reason: "latch-input" };
  for (let k = 1; k < P.length; k++) if (P[k]!.from !== P[k - 1]!.to) return { ok: false, reason: "latch-input" };
  if (P.at(-1)!.to !== run.to) return { ok: false, reason: "latch-input" };
  const covering = (a: number, b: number) => segments.find((s) => Math.min(a, b) >= Math.min(s.from, s.to) && Math.max(a, b) <= Math.max(s.from, s.to));
  const over = (a: number, b: number) => { const s = covering(a, b); return s ? chainRateOver(chain, s, a, b, params.output) : null; };
  // Every piece on the accepted branch; every claimed sign confirmed by the checker's own rate.
  const outs: CIv[] = [];
  for (const p of P) {
    if (!covering(p.from, p.to)) return { ok: false, reason: "latch-cover" };
    const r = over(p.from, p.to);
    if (!r) return { ok: false, reason: "latch-rate" };
    if (p.sign !== 0 && !(r.rate && (p.sign > 0 ? r.rate[0] > 0 : r.rate[1] < 0))) return { ok: false, reason: "latch-sign" };
    outs.push(r.out);
  }
  const oc = claims.overCentre;
  if (!Array.isArray(oc) || oc.length !== 2) return { ok: false, reason: "latch-input" };
  if (claims.state === "short-of-centre") {
    const last = P.at(-1)!;
    if (last.sign === 0 || load * last.sign !== -d) return { ok: false, reason: "latch-opens" };
    if (!(oc[1] !== null && num(oc[1]) && oc[1] <= 0) || claims.snap !== null) return { ok: false, reason: "latch-over-centre" };
    return { ok: true, to: motion.to };
  }
  if (claims.state !== "over-centre") return { ok: false, reason: "latch-input" };
  if (!stopAtTo) return { ok: false, reason: "latch-stop" };
  const dc = claims.deadCentre;
  if (!Array.isArray(dc) || dc.length !== 2 || !num(dc[0]) || !num(dc[1]) || (dc[1] - dc[0]) * d < 0) return { ok: false, reason: "latch-bracket" };
  const [a, b] = dc;
  const i = P.findIndex((p) => p.to === a), j = P.findIndex((p) => p.from === b);
  if (i < 0 || j <= i) return { ok: false, reason: "latch-bracket" };
  const s1 = P[i]!.sign;
  if (s1 === 0 || !P.slice(j).every((p) => p.sign === -s1)) return { ok: false, reason: "latch-bracket" };
  if (load * -s1 !== d) return { ok: false, reason: "latch-into-stop" };
  // Over centre: how far `to` lies past the bracket.
  const near = Math.abs(run.to - b), far = Math.abs(run.to - a);
  if (!(num(oc[0]) && num(oc[1]) && oc[0] <= Math.min(near, far) && oc[1] >= Math.max(near, far))) return { ok: false, reason: "latch-over-centre" };
  // Snap: y = −load·output peaks inside [a, b]; y(a), y(b) ≤ peak ≤ the hull of y over the pieces across [a, b].
  const y = (x: CIv): CIv => (load < 0 ? x : [-x[1], -x[0]]);
  const ya = over(a, a), yb = over(b, b), yt = over(run.to, run.to);
  if (!ya || !yb || !yt) return { ok: false, reason: "latch-rate" };
  let peakHi = Math.max(y(ya.out)[1], y(yb.out)[1]);
  for (let k = i + 1; k < j; k++) peakHi = Math.max(peakHi, y(outs[k]!)[1]);
  const peakLo = Math.max(y(ya.out)[0], y(yb.out)[0]), end = y(yt.out);
  const own: CIv = [Math.max(0, nextDown(peakLo - end[1])), Math.max(0, nextUp(peakHi - end[0]))];
  const sn = claims.snap;
  if (!pair(sn) || sn[0] > own[0] || sn[1] < own[1]) return { ok: false, reason: "latch-snap" };
  return { ok: true, to: motion.to };
}
