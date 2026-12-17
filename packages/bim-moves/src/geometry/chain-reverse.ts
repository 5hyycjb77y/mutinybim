// SPDX-License-Identifier: Apache-2.0
/**
 * Interrupt and reverse a certified chain run (a bleacher bank stopped halfway out and sent back,
 * a door caught mid-swing and closed again). Checker: reverse-witness.ts.
 *
 * The model. A run's witness is a list of segments, each a Krawczyk proof that the chain closes at
 * exactly one pose for every driver value in [from, to], inside its uniqueness box. So:
 *
 *  - Interrupt at `at`: the segments before `at`, and the one straddling it re-certified from its
 *    own `from` to exactly `at`. The new pieces must lie inside the straddling segment's uniqueness
 *    box, so they follow the same root: the same branch, the same poses, just stopped at `at`.
 *  - Reverse: driving back from `at` to the run's start visits, at each driver value, the one pose
 *    the box holds there. So the reverse run is the interrupted prefix mirrored, with no new solve:
 *    segment k of the reverse is segment n − 1 − k of the prefix with from and to swapped, the same
 *    enclosures (u, poses, joints, legs) and the same uniqueness box; its end is the root at the
 *    old `from` (the previous segment's end, or for the first segment a short certified run that
 *    ends on the start root). It is the same branch by construction: no hand-off gap, no new guess.
 *  - Clearance carries over: a clear obstacle claim over prefix segment k (an axis that separates
 *    the pieces over its whole pose enclosure) is a clear claim over reverse segment n − 1 − k, the
 *    same enclosure. mirrorClaims re-indexes them (a split sub-run is mirrored the same way). A
 *    Blocked prefix is not mirrored: interrupt before the contact, or there is nothing clear to reverse.
 *
 * The reverse is an ordinary chain witness over [at, from] (driver.from > driver.to), so the existing
 * second reader (checkChainWitness, checkObstacleClaims, checkWitness) re-checks it unchanged;
 * reverse-witness.ts adds what is new: the cut stayed on the run's branch, and the reverse is the
 * mirror of the prefix.
 *
 * What it does not do: dynamics (a bank coasting past `at` after the stop is pressed is a stopping
 * distance, not this), and any direction-dependent claim (a ratchet, a one-way clutch, a rope's
 * traction sign): those chains are refused, since a mirrored segment would carry the wrong sense.
 */
import { certifyChain, type ChainSegment, type PlanarChain, type Pose } from "./chain";
import type { ObstacleClaimRun, ObstacleClaims } from "./obstacle-witness";

type Iv = readonly [number, number];
const within = (a: Iv, b: Iv) => a[0] >= b[0] && a[1] <= b[1];
const midPoses = (seg: ChainSegment): Record<string, Pose> =>
  Object.fromEntries(Object.entries(seg.poses).map(([id, p]) => [id, { x: (p.x[0] + p.x[1]) / 2, y: (p.y[0] + p.y[1]) / 2, deg: (p.deg[0] + p.deg[1]) / 2 }]));

export type InterruptHalt = "direction-dependent" | "past-certified" | "cut-not-certified" | "cut-left-branch" | "start-root";
export type Interrupted =
  | { readonly state: "certified"; readonly at: number; readonly segments: readonly ChainSegment[]; readonly cutFrom: number }
  | { readonly state: "not-proven"; readonly reason: InterruptHalt; readonly detail: string };

/** A chain whose segments mean something different driven backwards: refused by interrupt and reverse. */
export function directionDependent(chain: PlanarChain): string | null {
  // A rope's tension sign, its grip on a sheave and a hoist's line pull depend on which way it runs.
  for (const c of chain.couplings ?? []) for (const k of ["traction", "force", "taut"] as const) if (c[k] !== undefined) return `coupling ${c.id} has ${k}`;
  // A force-closed cam holds by a contact force proven for the run's own speed and sense.
  for (const j of chain.joints) if (j.kind === "C" && (j.closure === "force" || j.hold !== undefined)) return `joint ${j.id} is force-closed`;
  return null;
}

/**
 * Interrupt a certified run at `at` (between its start and its certified end, inclusive): the prefix
 * [from, at] on the run's own branch. `segments` are the run's, in order from its `from`.
 */
export function interruptRun(chain: PlanarChain, run: { readonly from: number }, segments: readonly ChainSegment[], at: number): Interrupted {
  const no = (reason: InterruptHalt, detail: string): Interrupted => ({ state: "not-proven", reason, detail });
  const dd = directionDependent(chain);
  if (dd) return no("direction-dependent", dd);
  const end = segments.at(-1)?.to ?? run.from, dir = Math.sign(end - run.from);
  if (!Number.isFinite(at) || !segments.length || dir === 0 || (at - run.from) * dir < 0 || (at - end) * dir > 0)
    return no("past-certified", `the run is certified from ${run.from} to ${end}; ${at} is not in it`);
  if (at === run.from) return { state: "certified", at, segments: [], cutFrom: run.from };
  const k = segments.findIndex((s) => (at - s.to) * dir <= 0);
  const host = segments[k]!;
  if (at === host.to) return { state: "certified", at, segments: segments.slice(0, k + 1), cutFrom: host.to };
  // Re-certify the straddling segment from its own from to exactly `at`, started at its middle pose.
  const cut = certifyChain(chain, { from: host.from, to: at, start: k > 0 ? midPoses(segments[k - 1]!) : midPoses(host), maxStep: Math.abs(at - host.from) });
  if (cut.state !== "certified" || cut.segments.at(-1)?.to !== at) return no("cut-not-certified", `[${host.from}, ${at}] would not certify on its own`);
  if (!cut.segments.every((s) => s.u.every((x, i) => within(x, host.box[i]!)))) return no("cut-left-branch", `the cut left segment ${k}'s uniqueness box`);
  return { state: "certified", at, segments: [...segments.slice(0, k), ...cut.segments], cutFrom: host.from };
}

/** The root at a run's start, as a short certified run that ends on it (inside the first segment's box), or null. */
function startRoot(chain: PlanarChain, first: ChainSegment): readonly (readonly [number, number])[] | null {
  const span = first.to - first.from, d = span * 2 ** -20;
  if (!(Math.abs(d) > 0)) return null;
  const p = certifyChain(chain, { from: first.from + d, to: first.from, start: midPoses(first), maxStep: Math.abs(d) });
  const e = p.state === "certified" ? p.segments.at(-1)?.end : undefined;
  return e && e.every((x, i) => within(x, first.box[i]!)) ? e : null;
}

/** A certified run's segments mirrored: from `to` back to `from`, the same enclosures, each end the root at the old from. */
export function mirrorSegments(segments: readonly ChainSegment[], rootAtStart: readonly (readonly [number, number])[]): ChainSegment[] {
  return segments.map((_, k) => {
    const s = segments[segments.length - 1 - k]!, i = segments.length - 1 - k;
    return { ...s, from: s.to, to: s.from, end: i > 0 ? segments[i - 1]!.end : rootAtStart } as ChainSegment;
  });
}

export type Reversed =
  | { readonly state: "certified"; readonly at: number; readonly back: number; readonly forward: readonly ChainSegment[]; readonly reverse: readonly ChainSegment[] }
  | { readonly state: "not-proven"; readonly reason: InterruptHalt; readonly detail: string };

/** Interrupt a certified run at `at`, then drive it back to its start: the prefix and its mirror. */
export function interruptAndReverse(chain: PlanarChain, run: { readonly from: number }, segments: readonly ChainSegment[], at: number): Reversed {
  const cut = interruptRun(chain, run, segments, at);
  if (cut.state !== "certified") return cut;
  if (!cut.segments.length) return { state: "certified", at, back: run.from, forward: [], reverse: [] };
  const root = startRoot(chain, cut.segments[0]!);
  if (!root) return { state: "not-proven", reason: "start-root", detail: "the start root would not certify inside the first segment's box" };
  return { state: "certified", at, back: run.from, forward: cut.segments, reverse: mirrorSegments(cut.segments, root) };
}

/**
 * A clear prefix's obstacle claims, re-indexed for its mirror (n segments): a run over [i0, i1] covers
 * [n − 1 − i1, n − 1 − i0] with the same axis; a split sub-run of segment i is mirrored onto segment
 * n − 1 − i (its sub-segments mirrored, its axes reversed). `rootBefore(i)` is the root at segment i's
 * from. Null for claims that carry a contact: a Blocked prefix has nothing clear to reverse.
 */
export function mirrorClaims(claims: ObstacleClaims, segments: readonly ChainSegment[], rootAtStart: readonly (readonly [number, number])[]): ObstacleClaims | null {
  if (claims.contact || claims.selfContact || claims.contactCarried) return null;
  const n = segments.length;
  const runs = (rs: readonly ObstacleClaimRun[]): ObstacleClaimRun[] => rs.map((r) => {
    if (r.split) {
      const i = r.split.seg, root = i > 0 ? segments[i - 1]!.end : rootAtStart;
      return { split: { seg: n - 1 - i, segments: mirrorSegments(r.split.segments as unknown as ChainSegment[], root) as unknown as typeof r.split.segments, axes: [...r.split.axes].reverse() } };
    }
    const [i0, i1] = r.segs!;
    return { segs: [n - 1 - i1, n - 1 - i0] as const, axis: r.axis! };
  }).reverse();
  return {
    ...claims,
    clear: claims.clear.map((c) => ({ ...c, runs: runs(c.runs) })),
    ...(claims.self ? { self: { pairs: claims.self.pairs, clear: claims.self.clear.map((c) => ({ ...c, runs: runs(c.runs) })) } } : {}),
  };
}
