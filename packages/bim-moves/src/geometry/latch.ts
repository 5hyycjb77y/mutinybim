/**
 * Over-centre latches, the pure part (no kernel): judge a latch from certified slope scans.
 * See move-latch.ts for the rules; the toys bundle this file.
 */
import { certifyChain, type ChainRun, type PlanarChain, type Pose } from "./chain";
import { scanFolds, type FoldScan } from "./chain-fold";
import type { I } from "./interval";

export interface LatchSpec {
  readonly chain: PlanarChain;
  readonly from: number;
  readonly to: number;
  readonly start: Readonly<Record<string, Pose>>;
  readonly steps?: { maxStep?: number; minStep?: number; budget?: number };
  readonly output: string;
  readonly load: 1 | -1;
}
export interface LatchFinding {
  state: "over-centre" | "short-of-centre" | "not-proven";
  reason?: string;
  /** Driver values bracketing the dead centre (the output's turning point). */
  deadCentre: readonly [number, number] | null;
  /** How far `to` lies past the dead centre, driver units; negative when short of it. */
  overCentre: I;
  /** How far the output must move against the load to open, output units. */
  snap: I | null;
  /** True when the driver's own stop sits at `to`, so the lock has something to push on. */
  stopAtTo: boolean;
}
/** The chain with the driver's stop at `to` lifted (arriving there is the destination), and whether it was there. */
export function latchChain(spec: LatchSpec): { chain: PlanarChain; stopAtTo: boolean } {
  const d = Math.sign(spec.to - spec.from) || 1;
  const driver = spec.chain.joints.find((j) => j.id === spec.chain.driver);
  const stopAtTo = !!driver && (d > 0 ? driver.stops?.max === spec.to : driver.stops?.min === spec.to);
  if (!stopAtTo) return { chain: spec.chain, stopAtTo };
  const chain: PlanarChain = { ...spec.chain, joints: spec.chain.joints.map((j) => j === driver
    ? { ...j, stops: d > 0 ? { ...(j.stops?.min !== undefined ? { min: j.stops.min } : {}) } : { ...(j.stops?.max !== undefined ? { max: j.stops.max } : {}) } } : j) };
  return { chain, stopAtTo };
}

/** What a latch witness claims (geometry/latch-witness.ts re-checks it): the finding, with an
 * unbounded end as null, and the slope pieces that matter, as driver intervals and signs only. Over
 * centre: from the signed piece just before the dead-centre bracket to `to`. Short: the last piece. */
export interface LatchClaims {
  readonly state: LatchFinding["state"];
  readonly deadCentre: readonly [number, number] | null;
  readonly overCentre: readonly [number | null, number | null];
  readonly snap: readonly [number, number] | null;
  readonly pieces: readonly { readonly from: number; readonly to: number; readonly sign: 1 | -1 | 0 }[];
}
export function latchClaims(latch: LatchFinding, scan: FoldScan | null): LatchClaims {
  const fin = (x: number) => (Number.isFinite(x) ? x : null);
  const all = scan?.pieces ?? [];
  const k = latch.state === "over-centre" && latch.deadCentre ? all.findIndex((p) => p.to === latch.deadCentre![0]) : -1;
  const pieces = latch.state === "over-centre" ? (k >= 0 ? all.slice(k) : []) : latch.state === "short-of-centre" ? all.slice(-1) : [];
  return {
    state: latch.state, deadCentre: latch.deadCentre ? [latch.deadCentre[0], latch.deadCentre[1]] : null,
    overCentre: [fin(latch.overCentre[0]), fin(latch.overCentre[1])], snap: latch.snap ? [latch.snap[0], latch.snap[1]] : null,
    pieces: pieces.map((p) => ({ from: p.from, to: p.to, sign: p.sign })),
  };
}

/** Scan and judge: the latch finding and the scan it rests on. */
export function proveLatch(spec: LatchSpec): { latch: LatchFinding; scan: FoldScan | null; chain: PlanarChain } {
  const d = Math.sign(spec.to - spec.from) || 1, span = Math.abs(spec.to - spec.from);
  const { chain, stopAtTo } = latchChain(spec);
  const known = spec.chain.joints.some((j) => j.id === spec.output);
  const run: ChainRun = { from: spec.from, to: spec.to, start: spec.start, ...spec.steps };
  const scan = known ? scanFolds(chain, run, spec.output) : null;
  return { latch: judge(spec, chain, scan, d, span, stopAtTo, known), scan, chain };
}

function judge(spec: LatchSpec, chain: PlanarChain, scan: FoldScan | null, d: number, span: number, stopAtTo: boolean, known: boolean): LatchFinding {
  const unknown: I = [-Infinity, Infinity];
  const none = (reason: string): LatchFinding => ({ state: "not-proven", reason, deadCentre: null, overCentre: unknown, snap: null, stopAtTo });
  if (!known || !scan) return none("latch-output-unknown");
  if (scan.state !== "certified") return none(`latch-run-${scan.reason}`);
  const last = scan.pieces.at(-1);
  if (!last || last.sign === 0) return none("latch-slope-unresolved-at-stop");
  // The load drives the handle by sign(load·slope); into the stop when that is the closing direction.
  const intoStop = spec.load * last.sign === d;
  // y = −load·output grows against the load. The dead centre is y's peak: an output peak when load < 0.
  const wanted = spec.load < 0 ? "peak" : "trough";
  if (intoStop) {
    const fold = scan.folds.at(-1);
    if (!fold || fold.kind !== wanted || scan.open.length) return none("latch-dead-centre-unresolved");
    if (!stopAtTo) return none("latch-stop-undeclared");
    const near = Math.abs(spec.to - fold.at[1]), far = Math.abs(spec.to - fold.at[0]);
    const overCentre: I = [Math.min(near, far), Math.max(near, far)];
    // Snap: y at the peak (at least y on the signed pieces either side of the bracket) less y at `to`.
    const y = (x: I): I => (spec.load < 0 ? x : [-x[1], -x[0]]);
    const k = scan.pieces.findIndex((p) => p.from === fold.at[0]);
    const sides = [scan.pieces[k - 1], scan.pieces.find((p) => p.from === fold.at[1])].filter((p) => p !== undefined && p.sign !== 0);
    const peakLo = Math.max(-Infinity, ...sides.map((p) => y(p!.out)[0])), peakHi = y(fold.out)[1];
    const end = y(endValue(chain, spec, last) ?? last.out);
    const snap: I = [Math.max(0, peakLo - end[1]), Math.max(0, peakHi - end[0])];
    return { state: "over-centre", deadCentre: fold.at, overCentre, snap, stopAtTo };
  }
  // Short of centre: look past the stop for the dead centre, as far again as the move.
  const past = scanFolds(chain, { from: spec.to, to: spec.to + d * span, start: last.pose }, spec.output);
  const fold = past.folds.find((f) => f.kind === wanted);
  if (fold) return { state: "short-of-centre", deadCentre: fold.at, overCentre: [-Math.max(...fold.at.map((t) => Math.abs(t - spec.to))), -Math.min(...fold.at.map((t) => Math.abs(t - spec.to)))], snap: null, stopAtTo };
  const reached = past.pieces.length ? Math.abs((past.pieces.at(-1)!.to) - spec.to) : 0;
  const clean = past.pieces.every((p) => p.sign === last.sign);
  return { state: "short-of-centre", deadCentre: null, overCentre: [-Infinity, clean ? -reached : 0], snap: null, stopAtTo };
}

/** The output at `to` itself, from a tiny certified run ending there. */
function endValue(chain: PlanarChain, spec: LatchSpec, last: FoldScan["pieces"][number]): I | null {
  const d = Math.sign(spec.to - spec.from) || 1, w = Math.max(Math.abs(spec.to - spec.from) * 1e-7, 1e-9);
  const p = certifyChain(chain, { from: spec.to - d * w, to: spec.to, start: last.pose });
  return p.state === "certified" ? p.segments.at(-1)?.joints[spec.output] ?? null : null;
}
