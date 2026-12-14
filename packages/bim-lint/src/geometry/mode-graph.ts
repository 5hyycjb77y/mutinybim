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
 *  - contact: the contact set changes at a pose (a roller leaves its flat track for a drop ramp,
 *    a follower lands on another lobe): the source mode runs its driver to `at`, an end of its
 *    range, and the target mode is entered at an end of its own (`enter`, default its start).
 *    Proven only with a hand-over certificate (geometry/mode-handover.ts): both chains closed at
 *    poses that agree to within the declared tolMm. Otherwise contact-mode-switch, Not proven:
 *    the switch is where one chain's proof ends, and nothing yet joins it to the next.
 * Reachability over-approximates: every guard except a pose guard may fire.
 *
 * A switch between two modes that free different joints must happen at a pose (a pose guard):
 * otherwise both joints may be free at once, the state no mode describes ("the sash hangs from
 * one corner"). That is mode-switch-without-pose-guard, and the answer is Not proven.
 *
 * Composition, fail closed: Blocked if a reachable mode is Blocked; else Not proven if a reachable
 * mode is Not proven or any transition rests on an unproven pose, an unguarded switch or a
 * modelled interlock; else Clear, with the assumed guards listed under it (D1).
 * Sweeping the hand-over gap (move-modes.ts): the source's switch pose with every body grown by
 * tolMm is proven clear (contact-handover-unswept otherwise). That covers any motion across the
 * switch that keeps each point within tolMm of where the source leaves it, the straight blend of
 * the two certified poses among them (each point moves ≤ s·gap ≤ tolMm along it, s ∈ [0, 1]).
 * Not built yet: lifted guard parameters (a breakout anywhere along a slide) and cross-body
 * sequence pavings (pair-door coordinators).
 */
import type { Assumption } from "./moves-answer";

export type ModeGuard =
  | { readonly kind: "pose"; readonly joint: string; readonly within: readonly [number, number] }
  | { readonly kind: "contact"; readonly joint: string; readonly at: number; readonly enter?: number; readonly tolMm?: number; readonly label?: string }
  | { readonly kind: "input" | "force" | "sensor" | "interlock"; readonly label?: string };
export interface ModeNode {
  readonly id: string;
  /** Joints this mode frees. A mode that frees none is a rest state. */
  readonly free: readonly string[];
  /** The pose the mode starts from: its driver joint and value. */
  readonly start?: { readonly joint: string; readonly value: number };
  /** Where the mode's run ends: its driver joint and value (needed for a contact guard). */
  readonly end?: { readonly joint: string; readonly value: number };
}
export interface ModeTransition { readonly from: string; readonly to: string; readonly guard: ModeGuard }
export interface ModeGraph { readonly initial: string; readonly modes: readonly ModeNode[]; readonly transitions: readonly ModeTransition[] }
export type ModeReason =
  | "guard-input-assumed-may-fire" | "guard-force-assumed-may-fire" | "guard-sensor-assumed-may-fire"
  | "interlock-modelled-not-certified" | "guard-pose-unproven" | "mode-switch-without-pose-guard" | "mode-unknown" | "contact-mode-switch"
  | "contact-handover-unswept";
/** The hand-over swept: at the source's switch pose every body is at least `clearMm` from every
 * obstacle (half the gap, for a checked pair of links), a rigorous lower bound; ok when that beats tolMm. */
export interface HandoverSweep { readonly ok: boolean; readonly clearMm: number; readonly detail: string }
/** A hand-over certificate for a contact transition, keyed "from->to" (geometry/mode-handover.ts).
 * `swept`, when given, is the sweep of the gap; without it the gap stays an assumption. */
export interface HandoverEvidence { readonly ok: boolean; readonly gapMm: number; readonly tolMm: number | null; readonly detail: string; readonly swept?: HandoverSweep }
export interface ModeReach {
  readonly reachable: readonly string[];
  readonly transitions: readonly {
    readonly from: string; readonly to: string; readonly guard: ModeGuard["kind"]; readonly evidence: "proven" | "assumed" | "unproven";
    /** A contact guard's hand-over: the bound on how far any body moves across it, and the tolerance. */
    readonly handover?: { readonly gapMm: number; readonly tolMm: number | null; readonly detail: string; readonly swept?: HandoverSweep };
  }[];
  readonly reasons: readonly { readonly transition: string; readonly reason: ModeReason }[];
}
/** Reasons that cap a composed answer at Not proven. */
const CAPPING: ReadonlySet<ModeReason> = new Set(["guard-pose-unproven", "mode-switch-without-pose-guard", "interlock-modelled-not-certified", "mode-unknown", "contact-mode-switch", "contact-handover-unswept"]);

/** Whether a contact guard names the ends it claims: the source's driver at an end of its run, the target entered at an end of its own. */
export function contactEnds(from: ModeNode, to: ModeNode, g: Extract<ModeGuard, { kind: "contact" }>): boolean {
  const ends = (m: ModeNode) => [m.start, m.end].filter((e): e is NonNullable<ModeNode["start"]> => !!e);
  const enter = g.enter ?? to.start?.value;
  return from.free.includes(g.joint) && ends(from).some((e) => e.joint === g.joint && e.value === g.at)
    && enter !== undefined && ends(to).some((e) => e.value === enter);
}

export function reachModes(g: ModeGraph, handovers: ReadonlyMap<string, HandoverEvidence> = new Map()): ModeReach {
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
      let evidence: "proven" | "assumed" | "unproven" = "assumed", handover: ModeReach["transitions"][number]["handover"];
      if (t.guard.kind === "contact") {
        const h = handovers.get(name);
        if (!contactEnds(from, to, t.guard)) { evidence = "unproven"; reasons.push({ transition: name, reason: "guard-pose-unproven" }); }
        else {
          evidence = h?.ok ? "proven" : "unproven";
          if (!h?.ok) reasons.push({ transition: name, reason: "contact-mode-switch" });
          else if (h.swept && !h.swept.ok) { evidence = "unproven"; reasons.push({ transition: name, reason: "contact-handover-unswept" }); }
        }
        if (h) handover = { gapMm: h.gapMm, tolMm: h.tolMm, detail: h.detail, ...(h.swept ? { swept: h.swept } : {}) };
      } else if (t.guard.kind === "pose") {
        const g0 = t.guard, s = from.start;
        evidence = s && s.joint === g0.joint && g0.within[0] <= s.value && s.value <= g0.within[1] && from.free.includes(g0.joint) ? "proven" : "unproven";
        if (evidence === "unproven") reasons.push({ transition: name, reason: "guard-pose-unproven" });
      } else reasons.push({ transition: name, reason: t.guard.kind === "interlock" ? "interlock-modelled-not-certified" : `guard-${t.guard.kind}-assumed-may-fire` });
      // Two different sets of free joints, switched anywhere but at a pose: both may be free at once.
      const a = [...from.free].sort().join(), b = [...to.free].sort().join();
      if (from.free.length && to.free.length && a !== b && t.guard.kind !== "pose" && t.guard.kind !== "contact") reasons.push({ transition: name, reason: "mode-switch-without-pose-guard" });
      transitions.push({ from: t.from, to: t.to, guard: t.guard.kind, evidence, ...(handover ? { handover } : {}) });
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
  return reach.transitions.flatMap((t): Assumption[] => {
    if (t.guard === "contact" && t.evidence === "proven" && t.handover?.swept?.ok) return [{
      id: `mode-contact:${t.from}->${t.to}`,
      statement: `At the ${t.from} to ${t.to} contact switch every body moves at most ${t.handover.gapMm} mm between the two contact models (proven, declared ${t.handover.tolMm} mm); while the contact changes over, no point strays more than the declared ${t.handover.tolMm} mm from its ${t.from} switch pose, and every body there is proven ${Number.isFinite(t.handover.swept.clearMm) ? `at least ${t.handover.swept.clearMm} mm clear, more than that` : "clear of everything"}.`,
    }];
    if (t.guard === "contact" && t.evidence === "proven" && t.handover) return [{
      id: `mode-contact:${t.from}->${t.to}`,
      statement: `At the ${t.from} to ${t.to} contact switch every body moves at most ${t.handover.gapMm} mm between the two contact models (proven, declared ${t.handover.tolMm} mm); the motion across that gap is not swept.`,
    }];
    if (t.evidence !== "assumed" || t.guard === "interlock") return [];
    return [{
      id: `mode-${t.guard}:${t.from}->${t.to}`,
      statement: `${t.guard === "input" ? "The user" : t.guard === "force" ? "A force" : "A sensor"} may switch ${t.from} to ${t.to} whenever ${t.from} is reached.`,
    }];
  });
}

