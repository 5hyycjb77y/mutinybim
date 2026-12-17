// SPDX-License-Identifier: Apache-2.0
/**
 * Play splitting: tighter claims for rollers with play (path joints with `play`).
 *
 * A proof holds each link's pose as a box, x, y and φ apart. Against a band of roller offsets
 * the box loses how they move together, so a contact test read from it comes out looser than
 * the truth (about twice, for a panel on two rollers). The band can be cut instead: split each
 * play joint's band [lo, hi] into pieces, certify the chain once per combination of pieces, and
 * judge each run on its own. The pieces cover the band exactly (adjacent pieces share an end),
 * so every admissible offset lies in some run, and every run's enclosures hold all of its poses:
 *
 *   Clear    needs every run clear       (no offset in the band touches)
 *   Blocked  needs every run blocked     (every offset touches)
 *   otherwise Not proven: a run undecided, or some runs clear and some blocked (it depends on
 *            where the rollers sit, which is the honest answer, not a failure).
 *
 * Cost: a full grid of k pieces over j play joints is k^j runs. `proveSplit` splits adaptively
 * instead: it bisects the widest band only of runs the judge leaves undecided, and stops early
 * once the answer can't be Clear or Blocked any more (a mixed pair, or an undecided run it may
 * not split further).
 */
import { certifyChain, playBand, type ChainProof, type ChainRun, type PlanarChain } from "./chain";

export type Band = readonly [number, number];
export type Claim = "clear" | "blocked" | "not-proven";
export interface SplitRun {
  /** The band each play joint was proved over in this run. */
  readonly bands: Readonly<Record<string, Band>>;
  /** The chain with those bands as its play: hand it to checkChainWitness with the proof. */
  readonly chain: PlanarChain;
  readonly proof: ChainProof;
}

/** The chain's path joints with a band of nonzero width, and their bands. Malformed play is left in place (certifyChain refuses it). */
export function playJoints(chain: PlanarChain): { readonly id: string; readonly band: Band }[] {
  const out: { id: string; band: Band }[] = [];
  for (const j of chain.joints) {
    if (j.kind !== "C") continue;
    const b = playBand(j.play);
    if (b && b[0] < b[1]) out.push({ id: j.id, band: b });
  }
  return out;
}

/** The same chain with some path joints' play replaced by the given bands. */
export function withBands(chain: PlanarChain, bands: Readonly<Record<string, Band>>): PlanarChain {
  return { ...chain, joints: chain.joints.map((j) => (j.kind === "C" && bands[j.id] ? { ...j, play: [bands[j.id]![0], bands[j.id]![1]] as const } : j)) };
}

/** k pieces covering [lo, hi] exactly: the first starts at lo, the last ends at hi, neighbours share a cut. */
export function splitBand(b: Band, k: number): Band[] {
  const n = Math.max(1, Math.floor(k));
  const cuts = Array.from({ length: n + 1 }, (_, i) => (i === 0 ? b[0] : i === n ? b[1] : b[0] + ((b[1] - b[0]) * i) / n));
  return cuts.slice(1).map((hi, i) => [cuts[i]!, hi] as const);
}

/** Certify every combination of k pieces per play joint (k may differ per joint): Π kⱼ runs. */
export function certifySplit(chain: PlanarChain, run: ChainRun, k: number | Readonly<Record<string, number>>): SplitRun[] {
  const joints = playJoints(chain);
  let combos: Record<string, Band>[] = [{}];
  for (const j of joints) {
    const pieces = splitBand(j.band, typeof k === "number" ? k : k[j.id] ?? 1);
    combos = combos.flatMap((c) => pieces.map((p) => ({ ...c, [j.id]: p })));
  }
  return combos.map((bands) => { const ch = withBands(chain, bands); return { bands, chain: ch, proof: certifyChain(ch, run) }; });
}

/** Clear if all clear, Blocked if all blocked, else Not proven. An empty list proves nothing. */
export function combine(claims: readonly Claim[]): Claim {
  if (!claims.length) return "not-proven";
  if (claims.every((c) => c === "clear")) return "clear";
  if (claims.every((c) => c === "blocked")) return "blocked";
  return "not-proven";
}

export interface SplitResult {
  readonly claim: Claim;
  /** Why Not proven: an undecided run that may not be split further, a mixed answer, or the budget. */
  readonly why?: "undecided" | "mixed" | "budget";
  /** The runs judged as leaves (decided, or the undecided one that stopped the search), with their claims. */
  readonly runs: readonly (SplitRun & { readonly claim: Claim; readonly depth: number })[];
  /** How many chain runs were certified in all, splits included. */
  readonly tried: number;
}

/**
 * Adaptive splitting: certify over the whole bands, judge; where the judge can't decide, bisect the
 * widest play band (absolute width) and try both halves, up to `maxDepth` bisections deep and `budget`
 * runs in all. `judge` sees one run (its proof may be not-proven: judge that as it should be, usually
 * Not proven) and must claim only what holds for every pose that run's enclosures hold.
 */
export function proveSplit(chain: PlanarChain, run: ChainRun, judge: (r: SplitRun) => Claim, opts: { readonly maxDepth?: number; readonly budget?: number } = {}): SplitResult {
  const maxDepth = opts.maxDepth ?? 6, budget = opts.budget ?? 64;
  const start: Record<string, Band> = Object.fromEntries(playJoints(chain).map((j) => [j.id, j.band]));
  const todo: { bands: Record<string, Band>; depth: number }[] = [{ bands: start, depth: 0 }];
  const leaves: (SplitRun & { claim: Claim; depth: number })[] = [];
  let tried = 0;
  while (todo.length) {
    if (tried >= budget) return { claim: "not-proven", why: "budget", runs: leaves, tried };
    const { bands, depth } = todo.shift()!;
    const ch = withBands(chain, bands), r: SplitRun = { bands, chain: ch, proof: certifyChain(ch, run) };
    tried++;
    const claim = judge(r);
    if (claim !== "not-proven") {
      leaves.push({ ...r, claim, depth });
      if (leaves.some((l) => l.claim !== claim)) return { claim: "not-proven", why: "mixed", runs: leaves, tried };
      continue;
    }
    const ids = Object.keys(bands);
    if (depth >= maxDepth || !ids.length) { leaves.push({ ...r, claim, depth }); return { claim: "not-proven", why: "undecided", runs: leaves, tried }; }
    const id = ids.reduce((a, b) => (bands[b]![1] - bands[b]![0] > bands[a]![1] - bands[a]![0] ? b : a));
    for (const half of splitBand(bands[id]!, 2)) todo.push({ bands: { ...bands, [id]: half }, depth: depth + 1 });
  }
  return { claim: combine(leaves.map((l) => l.claim)), runs: leaves, tried };
}
