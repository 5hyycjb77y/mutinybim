// SPDX-License-Identifier: Apache-2.0
/**
 * Metamorphic mechanisms (workshop: metamorphic-interlocks.md): a finite mode graph, each mode an
 * ordinary chain move (move-modes.ts checks them). Pure: no model, no kernel. A tilt-and-turn window is CLOSED, TURN (side hinge free) and
 * TILT (bottom hinge free); the handle picks the mode.
 *
 * Guards are typed by what can honestly be proven:
 *  - pose: a joint inside an interval. Proven when it names the source mode's driver and holds
 *    the pose the mode starts from: the mode returns along its own certified travel. Otherwise
 *    guard-pose-unproven.
 *  - input (a handle), force (a breakout, a detent), sensor (presence, a timer): nothing can be
 *    proven, so each is assumed to fire whenever its mode is reached and listed. That only adds
 *    motion, so it is sound for clearance, and never evidence that a release works.
 *  - interlock: modelled, not certified (its own chain would be another proof).
 * Reachability over-approximates: every guard except a pose guard may fire.
 *
 * A switch between two modes that free different joints must happen at a pose (a pose guard):
 * otherwise both joints may be free at once, the state no mode describes ("the sash hangs from
 * one corner"). That is mode-switch-without-pose-guard, and the answer is Not proven.
 *
 * Composition, fail closed: Blocked if a reachable mode is Blocked; else Not proven if a reachable
 * mode is Not proven or any transition rests on an unproven pose, an unguarded switch or a
 * modelled interlock; else Clear, with the assumed guards listed under it (D1).
 * Not built yet: lifted guard parameters (a breakout anywhere along a slide) and cross-body
 * sequence pavings (pair-door coordinators).
 */
import type { Assumption } from "./moves-answer";

export type ModeGuard =
  | { readonly kind: "pose"; readonly joint: string; readonly within: readonly [number, number] }
  | { readonly kind: "input" | "force" | "sensor" | "interlock"; readonly label?: string };
export interface ModeNode {
  readonly id: string;
  /** Joints this mode frees. A mode that frees none is a rest state. */
  readonly free: readonly string[];
  /** The pose the mode starts from: its driver joint and value. */
  readonly start?: { readonly joint: string; readonly value: number };
}
export interface ModeTransition { readonly from: string; readonly to: string; readonly guard: ModeGuard }
export interface ModeGraph { readonly initial: string; readonly modes: readonly ModeNode[]; readonly transitions: readonly ModeTransition[] }
export type ModeReason =
  | "guard-input-assumed-may-fire" | "guard-force-assumed-may-fire" | "guard-sensor-assumed-may-fire"
  | "interlock-modelled-not-certified" | "guard-pose-unproven" | "mode-switch-without-pose-guard" | "mode-unknown";
export interface ModeReach {
  readonly reachable: readonly string[];
  readonly transitions: readonly { readonly from: string; readonly to: string; readonly guard: ModeGuard["kind"]; readonly evidence: "proven" | "assumed" | "unproven" }[];
  readonly reasons: readonly { readonly transition: string; readonly reason: ModeReason }[];
}
/** Reasons that cap a composed answer at Not proven. */
const CAPPING: ReadonlySet<ModeReason> = new Set(["guard-pose-unproven", "mode-switch-without-pose-guard", "interlock-modelled-not-certified", "mode-unknown"]);

export function reachModes(g: ModeGraph): ModeReach {
  const byId = new Map(g.modes.map((m) => [m.id, m]));
  const reasons: { transition: string; reason: ModeReason }[] = [];
  const transitions: ModeReach["transitions"][number][] = [];
  if (!byId.has(g.initial)) return { reachable: [], transitions, reasons: [{ transition: g.initial, reason: "mode-unknown" }] };
  const seen = new Set([g.initial]), queue = [g.initial];
  while (queue.length) {
    const at = queue.shift()!;
    for (const t of g.transitions.filter((x) => x.from === at)) {
      const name = `${t.from}->${t.to}`, from = byId.get(t.from)!, to = byId.get(t.to);
      if (!to) { reasons.push({ transition: name, reason: "mode-unknown" }); continue; }
      let evidence: "proven" | "assumed" | "unproven" = "assumed";
      if (t.guard.kind === "pose") {
        const g0 = t.guard, s = from.start;
        evidence = s && s.joint === g0.joint && g0.within[0] <= s.value && s.value <= g0.within[1] && from.free.includes(g0.joint) ? "proven" : "unproven";
        if (evidence === "unproven") reasons.push({ transition: name, reason: "guard-pose-unproven" });
      } else reasons.push({ transition: name, reason: t.guard.kind === "interlock" ? "interlock-modelled-not-certified" : `guard-${t.guard.kind}-assumed-may-fire` });
      // Two different sets of free joints, switched anywhere but at a pose: both may be free at once.
      const a = [...from.free].sort().join(), b = [...to.free].sort().join();
      if (from.free.length && to.free.length && a !== b && t.guard.kind !== "pose") reasons.push({ transition: name, reason: "mode-switch-without-pose-guard" });
      transitions.push({ from: t.from, to: t.to, guard: t.guard.kind, evidence });
      if (!seen.has(t.to)) { seen.add(t.to); queue.push(t.to); }
    }
  }
  return { reachable: [...seen], transitions, reasons };
}

export type ModalState = "clear" | "blocked" | "not-proven";
/** Fail-closed composition over the reachable modes' own states. A mode with no state is a rest mode. */
export function composeModes(reach: ModeReach, states: ReadonlyMap<string, ModalState>): ModalState {
  const reached = reach.reachable.map((id) => states.get(id)).filter((s): s is ModalState => s !== undefined);
  if (reached.includes("blocked")) return "blocked";
  if (!reach.reachable.length || reached.includes("not-proven") || reach.reasons.some((r) => CAPPING.has(r.reason))) return "not-proven";
  return "clear";
}
/** The assumed guards, as assumptions a Clear rests on (D1). */
export function modeAssumptions(reach: ModeReach): Assumption[] {
  return reach.transitions.filter((t) => t.evidence === "assumed" && t.guard !== "interlock").map((t) => ({
    id: `mode-${t.guard}:${t.from}->${t.to}`,
    statement: `${t.guard === "input" ? "The user" : t.guard === "force" ? "A force" : "A sensor"} may switch ${t.from} to ${t.to} whenever ${t.from} is reached.`,
  }));
}

