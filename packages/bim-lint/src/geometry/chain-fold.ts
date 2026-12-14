/**
 * Where does a chain's output turn round? An over-centre latch or toggle clamp has a dead
 * centre: driven from the handle, the chain passes it smoothly, but the output (the hook,
 * the clamp bar) reaches a peak there and comes back. Driven from the output, the same point
 * is a fold the solver can't pass, which is exactly why the latch holds.
 *
 * So scan with the handle as driver, and enclose d(output)/d(handle) on every certified
 * segment (chainSlope). A strict sign proves the output monotone over the segment. Where
 * the sign can't be told, re-certify that stretch in finer steps, down to `minWidth`. A run
 * of signed pieces, then unsigned ones, then the other sign, proves a peak (or a trough)
 * inside the unsigned stretch: the dead centre, pinned from both sides.
 */
import { certifyChain, chainSlope, type ChainRun, type ChainSegment, type PlanarChain } from "./chain";
import type { I } from "./interval";

const { abs, min, max, sign } = Math;
const INF = Number.POSITIVE_INFINITY;

export interface SlopePiece {
  readonly from: number; readonly to: number; readonly sign: 1 | -1 | 0; readonly slope: I | null; readonly out: I;
  /** The middle of each moving link's pose over the piece: a start guess on the same branch. */
  readonly pose: Readonly<Record<string, { x: number; y: number; deg: number }>>;
}
export interface Fold {
  /** Driver values bracketing the dead centre, in run order. */
  readonly at: readonly [number, number];
  /** "peak": the output rises, then falls (in increasing output value); "trough" the reverse. */
  readonly kind: "peak" | "trough";
  /** The output over the bracket: holds the extreme value. */
  readonly out: I;
}
export interface FoldScan {
  readonly state: "certified" | "not-proven";
  readonly reason?: string;
  readonly pieces: readonly SlopePiece[];
  readonly folds: readonly Fold[];
  /** A sign change that could not be pinned to one bracket (unsigned at an end of the run). */
  readonly open: readonly (readonly [number, number])[];
}

const mid = (x: I) => (x[0] + x[1]) / 2;
const within = (a: readonly I[], b: readonly I[]) => a.every((x, i) => x[0] >= b[i]![0] && x[1] <= b[i]![1]);

export function scanFolds(chain: PlanarChain, run: ChainRun, output: string, opts: { minWidth?: number; maxDepth?: number } = {}): FoldScan {
  const proof = certifyChain(chain, run);
  const span = abs(run.to - run.from), minWidth = opts.minWidth ?? span * 1e-6, maxDepth = opts.maxDepth ?? 40;
  const pieces: SlopePiece[] = [];
  const poseOf = (seg: ChainSegment) => Object.fromEntries(Object.entries(seg.poses).map(([id, q]) => [id, { x: mid(q.x), y: mid(q.y), deg: mid(q.deg) }]));
  const piece = (seg: ChainSegment, slope: I | null): SlopePiece => ({
    from: seg.from, to: seg.to, slope, out: seg.joints[output] ?? [-INF, INF], pose: poseOf(seg),
    sign: slope && slope[0] > 0 ? 1 : slope && slope[1] < 0 ? -1 : 0,
  });
  const visit = (seg: ChainSegment, depth: number) => {
    const p = piece(seg, chainSlope(chain, seg, output));
    // A rate that can't be enclosed at all gets a few halvings (a narrower K may tighten it); one
    // enclosed but unsigned is a candidate turning point and is refined down to minWidth.
    if (p.sign !== 0 || abs(seg.to - seg.from) <= minWidth || depth >= (p.slope ? maxDepth : min(maxDepth, 6))) { pieces.push(p); return; }
    // Re-certify this stretch in two halves on the same branch (inside the segment's unique box).
    const start = poseOf(seg);
    const half = abs(seg.to - seg.from) / 2;
    const sub = certifyChain(chain, { from: seg.from, to: seg.to, start, maxStep: half, minStep: min(half, minWidth) / 4 });
    if (sub.state !== "certified" || sub.segments.length < 2 || !sub.segments.every((s) => within(s.u, seg.box))) { pieces.push(p); return; }
    for (const s of sub.segments) visit(s, depth + 1);
  };
  for (const seg of proof.segments) visit(seg, 0);
  // Read the signs in run order: d is +1 when the driver increases along the run.
  const d = sign(run.to - run.from) || 1, folds: Fold[] = [], open: [number, number][] = [];
  let i = 0;
  while (i < pieces.length) {
    if (pieces[i]!.sign !== 0) { i++; continue; }
    let j = i;
    while (j + 1 < pieces.length && pieces[j + 1]!.sign === 0) j++;
    const before = pieces[i - 1]?.sign ?? 0, after = pieces[j + 1]?.sign ?? 0;
    const at: [number, number] = [pieces[i]!.from, pieces[j]!.to];
    if (before !== 0 && after !== 0 && before !== after) {
      let out: I = pieces[i]!.out;
      for (let k = i; k <= j; k++) out = [min(out[0], pieces[k]!.out[0]), max(out[1], pieces[k]!.out[1])];
      // Output rising along the run (sign·d > 0) then falling is a peak of the output.
      folds.push({ at, kind: before * d > 0 ? "peak" : "trough", out });
    } else if (before === 0 || after === 0 || before !== after) open.push(at);
    // Same sign on both sides: the slope may touch zero but the output doesn't turn. Nothing to report.
    i = j + 1;
  }
  // Adjacent signed pieces of opposite sign: a fold exactly at their shared driver value.
  for (let k = 0; k + 1 < pieces.length; k++) {
    const a = pieces[k]!, b = pieces[k + 1]!;
    if (a.sign !== 0 && b.sign !== 0 && a.sign !== b.sign) folds.push({ at: [a.to, a.to], kind: a.sign * d > 0 ? "peak" : "trough", out: [min(a.out[0], b.out[0]), max(a.out[1], b.out[1])] });
  }
  folds.sort((x, y) => (x.at[0] - y.at[0]) * d);
  return proof.state === "certified"
    ? { state: "certified", pieces, folds, open }
    : { state: "not-proven", reason: proof.reason, pieces, folds, open };
}

/** A fold passed by swapping the driver: where the original driver turns back, proven from both sides. */
export interface FoldPass {
  /** The joint the solver drove through the fold instead of the original driver. */
  readonly via: string;
  /** "peak": the original driver can go no higher; "trough": no lower. */
  readonly kind: "peak" | "trough";
  /** Encloses the original driver's extreme: the furthest it can go on this branch. */
  readonly limit: I;
  /** Values of `via` bracketing the turning point. */
  readonly viaAt: readonly [number, number];
  /** The chain with `via` as its driver, and its run through the fold and out the other side. */
  readonly chain: PlanarChain;
  readonly through: FoldScan;
}

const val = (seg: ChainSegment, id: string) => { const v = seg.joints[id]; return v ? mid(v) : NaN; };

/**
 * When a run halts at a bind, try to drive through it by another joint. Near a fold of the
 * driver, some other joint still moves steadily; with that joint as the driver the chain passes
 * the fold, and the fold scan (output = the original driver) proves the original driver rises to
 * a peak there and falls after (or the reverse). That turns "bind or unresolved" into a proven
 * reach limit with an enclosure. Candidates are tried in order of how fast they move per unit of
 * the original driver at the halt. Null when the run did not halt at a bind, or no swap proves a fold.
 */
export function passFold(chain: PlanarChain, run: ChainRun, proof = certifyChain(chain, run), opts: { candidates?: number } = {}): FoldPass | null {
  // Several drivers on a path: no one joint can take over from the path (not built).
  if (chain.drivers || proof.state === "certified" || proof.reason !== "bind-or-unresolved" || proof.segments.length < 2) return null;
  const segs = proof.segments, last = segs.at(-1)!, back = segs[Math.max(0, segs.length - 3)]!;
  const d = Math.sign(run.to - run.from) || 1, wanted = d > 0 ? "peak" : "trough";
  const ranked = chain.joints
    .filter((j) => j.id !== chain.driver && (j.kind === "R" || j.kind === "P") && Number.isFinite(val(last, j.id)))
    .map((j) => ({ id: j.id, dv: val(last, j.id) - val(back, j.id) }))
    .filter((c) => c.dv !== 0)
    .sort((a, b) => Math.abs(b.dv) / Math.max(1, Math.abs(val(last, b.id))) - Math.abs(a.dv) / Math.max(1, Math.abs(val(last, a.id))))
    .slice(0, opts.candidates ?? 4);
  const start = Object.fromEntries(Object.entries(back.poses).map(([id, q]) => [id, { x: mid(q.x), y: mid(q.y), deg: mid(q.deg) }]));
  for (const c of ranked) {
    const swapped: PlanarChain = { ...chain, driver: c.id };
    const v0 = val(back, c.id), dir = Math.sign(c.dv);
    // Reach past the halt by a few times the via travel seen over the last segments, doubling.
    for (let ext = 4 * Math.abs(c.dv); ext <= 64 * Math.abs(c.dv); ext *= 2) {
      const through = scanFolds(swapped, { from: v0, to: v0 + dir * ext, start }, chain.driver);
      const fold = through.folds.find((f) => f.kind === wanted);
      if (fold) return { via: c.id, kind: fold.kind, limit: fold.out, viaAt: fold.at, chain: swapped, through };
      if (through.state !== "certified") break;
    }
  }
  return null;
}
