/**
 * checks.move kind "latch": an over-centre latch or toggle clamp (design, 13 Dec 2026).
 *
 * The chain is driven by the handle from `from` (open) to `to` (latched, against the handle's
 * stop). `output` is the joint the work or the door pushes on (the hook, the clamp bar), and
 * `load` the sign in which that push moves it. The latch holds when, at `to`, a push from the
 * load drives the handle further into its stop: the output's rate d(output)/d(handle) there
 * has sign load·d (d the closing direction). That can only happen past a dead centre, where
 * the output turns round: opening then needs the output pushed against the load first, by the
 * snap. Both are proven with certified slope enclosures (geometry/chain-fold.ts):
 *
 * - requirement row latch:over-centre (driver units): how far `to` lies past the dead centre.
 *   Short of centre, the row is negative: the dead centre lies past the stop, at least by the
 *   scanned extent, and the load can open the latch.
 * - requirement row latch:snap (output units): how far the output must move against the load
 *   to open it.
 *
 * The motion itself is a chain move (contacts, flex, stops), with the driver's stop at `to`
 * read as the destination. Rests on rigid links with no joint play: play or stretch eats the
 * over-centre margin. The slope enclosures come from the solver's module; the witness (kind
 * "latch") carries the slope pieces and the claims, and geometry/latch-witness.ts re-derives the
 * rates, the dead-centre bracket, the over-centre margin and the snap in the chain checker's own
 * arithmetic, after re-checking the motion's segments.
 */
import type { ModelState } from "@permitzip/bim-kernel";
import type { Assumption } from "./geometry/moves-answer";
import { latchClaims, proveLatch, type LatchFinding } from "./geometry/latch";
import { checkChainMove, type ChainMove, type ChainMoveAnswer } from "./move-chain";
import type { MoveLink } from "./moves";

export type { LatchFinding } from "./geometry/latch";
export interface LatchMove extends Omit<ChainMove, "kind"> {
  kind: "latch";
  /** The joint the load pushes on: the hook's slide, the clamp bar, the keeper's hinge. */
  output: string;
  /** The sign (in that joint's value) in which the load pushes it. */
  load: 1 | -1;
  /** Least over-centre wanted, in driver units. Default 0 (any). */
  minOverCentre?: number;
  /** Least snap wanted, in output units. Default 0 (any). */
  minSnap?: number;
}
export interface LatchMoveAnswer extends Omit<ChainMoveAnswer, "kind"> {
  kind: "latch";
  latch: LatchFinding;
}
export const LATCH_RIGID: Assumption = {
  id: "latch-rigid-no-play",
  statement: "Links are rigid and joints have no play: the over-centre margin and snap are kinematic, and play or stretch can eat them.",
};

export function checkLatchMove(model: ModelState, spec: LatchMove, links: readonly MoveLink[]): LatchMoveAnswer {
  const { latch, chain, scan } = proveLatch(spec);
  const unit = spec.chain.joints.find((j) => j.id === spec.chain.driver)?.kind === "R" ? "deg" : "mm";
  const outUnit = spec.chain.joints.find((j) => j.id === spec.output)?.kind === "R" ? "deg" : "mm";
  const requirements = [
    { id: "latch:over-centre", requirement: "handle stop past the dead centre", unit, required: spec.minOverCentre ?? 0, achieved: latch.overCentre },
    ...(latch.snap ? [{ id: "latch:snap", requirement: "output travel against the load to open", unit: outUnit, required: spec.minSnap ?? 0, achieved: latch.snap }] : []),
  ];
  const { kind: _kind, output: _o, load: _l, minOverCentre: _m, minSnap: _s, ...rest } = spec;
  const motion = checkChainMove(model, { ...rest, kind: "chain", chain }, links, { requirements, assumes: [LATCH_RIGID],
    // The witness names the chain as declared (stop and all), the output and the load, and the claims:
    // geometry/latch-witness.ts lifts the stop itself and re-derives the rates, bracket and margins.
    witness: { kind: "latch", params: { chain: spec.chain, output: spec.output, load: spec.load }, claims: latchClaims(latch, scan) } });
  return { ...motion, kind: "latch", latch };
}
