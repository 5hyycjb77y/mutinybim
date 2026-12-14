// SPDX-License-Identifier: Apache-2.0
/**
 * The pure half of a sequence's composition (geometry/sequence-witness.ts): which parts each step
 * holds still and hands off, and how far a part moves across a hand-off. No kernel, no solver,
 * so a Play! page can bundle it.
 */
import type { CheckerChain, CIv } from "./chain-witness";
import { add, mul, pt, sqr, sqrtI, sub, type I } from "./interval";

const mag = (x: I) => Math.max(Math.abs(x[0]), Math.abs(x[1]));
/** A moving link's slot in a chain's u (x, y, φ per moving link, in link order). */
export const linkSlot = (chain: CheckerChain, link: string) => chain.links.filter((l) => l.id !== chain.ground).findIndex((l) => l.id === link);

/** Upper bound on how far any point within `reach` of the link origin moves between two pose enclosures (u vectors, φ in radians). */
export function handoffGap(a: { chain: CheckerChain; u: readonly CIv[] }, b: { chain: CheckerChain; u: readonly CIv[] }, link: string, reach: number): number {
  const i = linkSlot(a.chain, link), j = linkSlot(b.chain, link);
  if (i < 0 || j < 0 || !(Number.isFinite(reach) && reach >= 0)) return Infinity;
  const pa = a.u.slice(3 * i, 3 * i + 3) as I[], pb = b.u.slice(3 * j, 3 * j + 3) as I[];
  if (pa.length < 3 || pb.length < 3) return Infinity;
  const dO = sqrtI(add(sqr(sub(pa[0]!, pb[0]!)), sqr(sub(pa[1]!, pb[1]!))));
  return add(dO, mul(pt(mag(sub(pa[2]!, pb[2]!))), pt(reach)))[1];
}

/** The bookkeeping a step order implies: held parts and hand-offs (re-derived, never read). */
export function sequenceBook(steps: readonly { readonly id: string; readonly parts: Readonly<Record<string, string>> }[]) {
  const last = new Map<string, { step: string; link: string }>();
  const held: { step: string; part: string; from: string }[] = [], handoffs: { part: string; link: string; from: string; to: string; fromLink: string }[] = [];
  for (const s of steps) {
    const moving = new Map(Object.entries(s.parts).map(([link, part]) => [part, link] as const));
    for (const [part, at] of [...last].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      const link = moving.get(part);
      if (link === undefined) held.push({ step: s.id, part, from: at.step });
      else handoffs.push({ part, link, from: at.step, to: s.id, fromLink: at.link });
    }
    for (const [part, link] of moving) last.set(part, { step: s.id, link });
  }
  return { held, handoffs };
}

