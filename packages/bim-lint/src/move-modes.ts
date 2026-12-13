// SPDX-License-Identifier: Apache-2.0
/**
 * checks.move kind "modal": a mode graph (geometry/mode-graph.ts) whose moving modes are chain
 * moves. Each reachable mode is checked as an ordinary chain move; the graph composes them.
 */
import type { ModelState } from "@permitzip/bim-kernel";
import type { Assumption } from "./geometry/moves-answer";
import { composeModes, modeAssumptions, reachModes, type ModalState, type ModeGraph, type ModeReach, type ModeTransition } from "./geometry/mode-graph";
import { checkChainMove, type ChainMove, type ChainMoveAnswer } from "./move-chain";
import type { MoveLink } from "./moves";

export * from "./geometry/mode-graph";
/** checks.move kind "modal": a mode graph whose moving modes are chain moves. */
export interface ModalMove {
  readonly kind: "modal";
  readonly initial: string;
  readonly modes: readonly { readonly id: string; readonly free: readonly string[]; readonly move?: ChainMove }[];
  readonly transitions: readonly ModeTransition[];
}
export interface ModalMoveAnswer {
  readonly kind: "modal";
  readonly state: ModalState;
  readonly modes: readonly { readonly id: string; readonly reachable: boolean; readonly answer: ChainMoveAnswer | null }[];
  readonly transitions: ModeReach["transitions"];
  readonly reasons: ModeReach["reasons"];
  /** Every assumption the answer rests on: each mode's, then the assumed guards. */
  readonly assumes: readonly Assumption[];
}
export function checkModalMove(model: ModelState, spec: ModalMove, links: readonly MoveLink[]): ModalMoveAnswer {
  const graph: ModeGraph = {
    initial: spec.initial, transitions: spec.transitions,
    modes: spec.modes.map((m) => ({ id: m.id, free: m.free, ...(m.move ? { start: { joint: m.move.chain.driver, value: m.move.from } } : {}) })),
  };
  const reach = reachModes(graph), reachable = new Set(reach.reachable);
  const modes = spec.modes.map((m) => ({ id: m.id, reachable: reachable.has(m.id), answer: m.move && reachable.has(m.id) ? checkChainMove(model, m.move, links) : null }));
  const states = new Map(modes.filter((m) => m.answer).map((m) => [m.id, m.answer!.state] as const));
  const seen = new Set<string>(), assumes: Assumption[] = [];
  for (const a of [...modes.flatMap((m) => m.answer?.proof.assumes ?? []), ...modeAssumptions(reach)]) if (!seen.has(a.id)) { seen.add(a.id); assumes.push(a); }
  return { kind: "modal", state: composeModes(reach, states), modes, transitions: reach.transitions, reasons: reach.reasons, assumes };
}
