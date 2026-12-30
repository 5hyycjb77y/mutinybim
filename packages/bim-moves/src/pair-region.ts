import type { Convex } from "@permitzip/bim-lint";
import { apartAt, placed, reachAlong, type Leg } from "./pair-contact";

/** A patch of the square of both travels in which the solids do meet somewhere or everywhere, or couldn't be shown apart. */
export interface MeetingCell { readonly a: readonly [number, number]; readonly b: readonly [number, number]; readonly state: "meets" | "not-proven" }

const MAX_LOOKS = 40_000;

/**
 * Where two solids can meet, whatever the timing: every pairing of a place on one leg with a place on the other.
 * The square of both legs is quartered. A patch is dropped only when one plane keeps the solids apart all over it, and
 * kept whole once they overlap by more than both can move in it. The rest is quartered until neither moves over `fineMm`.
 * All that is outside the cells is proven free. Null when that takes too many looks.
 */
export function meetingCells(a: Convex, la: Leg, b: Convex, lb: Leg, fineMm: number): readonly MeetingCell[] | null {
  const { A, B, guard } = placed(a, la, b, lb), cells: MeetingCell[] = [];
  if (!Number.isFinite(guard + A.pathMm + B.pathMm) || !(fineMm > 0)) return null;
  // The far end is the leg's own, unrounded, or a mover that waits there for ever would fall just outside its last patch.
  const at = (leg: Leg, share: number) => (share >= 1 ? leg.to : leg.from + (leg.to - leg.from) * share);
  let looks = 0;
  const visit = (a0: number, a1: number, b0: number, b1: number): boolean => {
    if (++looks > MAX_LOOKS) return false;
    const midA = (a0 + a1) / 2, midB = (b0 + b1) / 2, ha = Math.max(midA - a0, a1 - midA) * (1 + 1e-12), hb = Math.max(midB - b0, b1 - midB) * (1 + 1e-12);
    A.pose(midA); B.pose(midB);
    const { n, overlapMm } = apartAt(A, B, guard);
    // The two travels are independent here, so each is taken at its worst.
    if (n && Math.min(...reachAlong(A, n, 1, ha)) + Math.min(...reachAlong(B, n, -1, hb)) > guard) return true;
    const moveA = A.pathMm * ha, moveB = B.pathMm * hb, whole = overlapMm > moveA + moveB + guard;
    if (whole || Math.max(moveA, moveB) * 2 <= fineMm) {
      cells.push({ a: [at(la, a0), at(la, a1)], b: [at(lb, b0), at(lb, b1)], state: overlapMm > guard ? "meets" : "not-proven" });
      return true;
    }
    // The one that moves further in the patch is halved, and both when they are alike.
    const as = moveA * 2 >= moveB ? [[a0, midA], [midA, a1]] as const : [[a0, a1]] as const, bs = moveB * 2 >= moveA ? [[b0, midB], [midB, b1]] as const : [[b0, b1]] as const;
    return as.every(([p, q]) => bs.every(([r, s]) => visit(p, q, r, s)));
  };
  return visit(0, 1, 0, 1) ? cells : null;
}
