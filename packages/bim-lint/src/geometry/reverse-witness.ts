// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for an interrupted and reversed chain run (chain-reverse.ts). Pure: it imports
 * nothing from the solver; from chain-witness.ts only checkChainWitness and its types.
 *
 * Given the original run's segments, the interrupted prefix [from, at] and the reverse [at, from]:
 *
 *  1. The prefix is a certified run from `from` to exactly `at` (checkChainWitness).
 *  2. The cut stayed on the run's branch: every prefix segment before the cut is the original's, and
 *     every segment of the cut lies inside the uniqueness box of the original segment it was cut from,
 *     which starts where the cut starts. One root per driver value in that box: the same poses.
 *  3. The reverse is a certified run from `at` back to exactly `from` (checkChainWitness).
 *  4. The reverse is the prefix's mirror: as many segments, segment k is prefix segment n − 1 − k with
 *     from and to swapped and the same enclosures (u, poses, joints) and uniqueness box. So the reverse
 *     visits the prefix's poses and no others, and ends on the root the run started from.
 *  5. Optionally, obstacle claims: the reverse's claims are the prefix's re-indexed by the mirror (a run
 *     [i0, i1] as [n − 1 − i1, n − 1 − i0], same axis; a split as the mirrored sub-run, axes reversed),
 *     re-derived here from the prefix's claims, never read from the producer. checkObstacleClaims then
 *     re-checks both sets on their own segments (obstacle-witness.ts).
 */
import { checkChainWitness, type CheckerChain, type CheckerSegment, type CIv } from "./chain-witness";
import { checkObstacleClaims, type ObstacleClaimRun, type ObstacleClaims } from "./obstacle-witness";

export type ReverseFault = "prefix" | "cut" | "reverse" | "mirror" | "claims";
export type ReverseVerdict =
  | { readonly ok: true; readonly at: number; readonly back: number; readonly segments: number;
      /** With claims: the prefix's and the reverse's obstacle claims both re-derived clear, and the reverse's the prefix's mirror. */
      readonly clear?: boolean }
  | { readonly ok: false; readonly reason: ReverseFault; readonly detail: string };

const within = (a: CIv, b: CIv) => a[0] >= b[0] && a[1] <= b[1];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const sameEnclosure = (a: CheckerSegment, b: CheckerSegment) => same(a.u, b.u) && same(a.box, b.box) && same(a.poses, b.poses) && same(a.joints, b.joints);

/** Re-check an interrupt at `at` and its reverse against the original run they came from. */
export function checkReverseWitness(ch: CheckerChain, run: { readonly from: number; readonly at: number }, original: readonly CheckerSegment[],
  prefix: readonly CheckerSegment[], reverse: readonly CheckerSegment[], claims?: { readonly prefix: ObstacleClaims; readonly reverse: ObstacleClaims }): ReverseVerdict {
  const no = (reason: ReverseFault, detail: string): ReverseVerdict => ({ ok: false, reason, detail });
  if (!Array.isArray(original) || !Array.isArray(prefix) || !Array.isArray(reverse) || !Number.isFinite(run.from) || !Number.isFinite(run.at)) return no("prefix", "malformed input");
  if (run.at === run.from) return prefix.length || reverse.length ? no("prefix", "an interrupt at the start has no segments") : { ok: true, at: run.at, back: run.from, segments: 0 };
  // 1. The prefix.
  const p = checkChainWitness(ch, { from: run.from, to: run.at }, prefix);
  if (!p.ok || p.to !== run.at) return no("prefix", p.ok ? `the prefix ends at ${p.to}, not ${run.at}` : `${p.reason} at segment ${p.segment}`);
  // 2. The cut: the original's segments, then pieces inside the box of the one it was cut from.
  const o = checkChainWitness(ch, { from: run.from, to: original.at(-1)?.to ?? run.from }, original);
  if (!o.ok) return no("cut", `the original run does not re-check (${o.reason} at segment ${o.segment})`);
  let k = 0;
  while (k < prefix.length && k < original.length && sameEnclosure(prefix[k]!, original[k]!) && prefix[k]!.from === original[k]!.from && prefix[k]!.to === original[k]!.to) k++;
  if (k < prefix.length) {
    const host = original[k];
    if (!host || prefix[k]!.from !== host.from) return no("cut", `prefix segment ${k} is neither the original's nor cut from it`);
    for (let m = k; m < prefix.length; m++) if (!prefix[m]!.u.every((x: CIv, i: number) => within(x, host.box[i]!))) return no("cut", `cut segment ${m} leaves original segment ${k}'s uniqueness box`);
  }
  // 3. The reverse.
  const r = checkChainWitness(ch, { from: run.at, to: run.from }, reverse);
  if (!r.ok || r.to !== run.from) return no("reverse", r.ok ? `the reverse ends at ${r.to}, not ${run.from}` : `${r.reason} at segment ${r.segment}`);
  // 4. The mirror.
  if (reverse.length !== prefix.length) return no("mirror", `${reverse.length} reverse segments for ${prefix.length} forward`);
  for (const [i, s] of reverse.entries()) {
    const f = prefix[prefix.length - 1 - i]!;
    if (s.from !== f.to || s.to !== f.from || !sameEnclosure(s, f)) return no("mirror", `reverse segment ${i} is not forward segment ${prefix.length - 1 - i} mirrored`);
  }
  if (!claims) return { ok: true, at: run.at, back: run.from, segments: prefix.length };
  // 5. The claims: the reverse's are the prefix's mirrored, and both re-check clear.
  const n = prefix.length, c = claims.prefix;
  if (c.contact || c.selfContact || c.contactCarried) return no("claims", "a prefix with a contact has nothing clear to reverse");
  const runs = (rs: readonly ObstacleClaimRun[]) => rs.map((x) => x.split
    ? { seg: n - 1 - x.split.seg, count: x.split.segments.length, axes: [...x.split.axes].reverse() }
    : { segs: [n - 1 - x.segs![1], n - 1 - x.segs![0]], axis: x.axis }).reverse();
  const shape = (rs: readonly ObstacleClaimRun[]) => rs.map((x) => x.split ? { seg: x.split.seg, count: x.split.segments.length, axes: x.split.axes } : { segs: x.segs, axis: x.axis });
  const want = { clear: c.clear.map((x) => ({ ...x, runs: runs(x.runs) })), self: c.self?.clear.map((x) => ({ ...x, runs: runs(x.runs) })) ?? null };
  const got = { clear: claims.reverse.clear.map((x) => ({ ...x, runs: shape(x.runs) })), self: claims.reverse.self?.clear.map((x) => ({ ...x, runs: shape(x.runs) })) ?? null };
  const { clear: _a, self: _b, ...restP } = c, { clear: _c, self: _d, ...restR } = claims.reverse;
  if (!same(want, got) || !same(restP, restR) || !same(c.self?.pairs ?? null, claims.reverse.self?.pairs ?? null)) return no("claims", "the reverse's claims are not the prefix's mirrored");
  // A split's sub-run, mirrored: the same sub-segments in reverse, from and to swapped.
  for (const [ci, x] of c.clear.entries()) for (const [ri, rr] of x.runs.entries()) if (rr.split) {
    const mine = claims.reverse.clear[ci]!.runs[x.runs.length - 1 - ri]!.split!.segments, sub = rr.split.segments;
    if (!mine.every((s, j) => { const f = sub[sub.length - 1 - j]!; return s.from === f.to && s.to === f.from && sameEnclosure(s, f); })) return no("claims", `split of segment ${rr.split.seg} is not mirrored`);
  }
  const a = checkObstacleClaims(ch, prefix, c), b = checkObstacleClaims(ch, reverse, claims.reverse);
  if (!a.ok || !b.ok) return no("claims", !a.ok ? `prefix: ${a.reason} ${a.detail}` : `reverse: ${(b as { reason: string }).reason}`);
  return { ok: true, at: run.at, back: run.from, segments: n, clear: a.clear && b.clear };
}
