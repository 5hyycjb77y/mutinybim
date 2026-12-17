// SPDX-License-Identifier: Apache-2.0
/**
 * A sequence of moves across several bodies (move-sequence.ts), and its independent checker.
 *
 * A sequence is an order: step 1 runs to its end, then step 2 from there, and so on. Parts a step
 * doesn't move stay where the last step that moved them left them (held), or where the model
 * draws them (never moved). A part that moves again starts its new step where it was left: the
 * hand-off. The composition is re-verified here without the model and without the solver:
 *
 *  1. Every step's own mutiny.witness/1 re-checks (checkWitness: digest, then the chain checker).
 *  2. The order: a step is only checked when every step before it is Clear and certified to its
 *     end, and the composed state is the first step that isn't Clear (else Clear, or Not proven
 *     when a hand-off failed).
 *  3. The bookkeeping, re-derived from the steps' part maps: which parts each step holds and
 *     from which step, and which parts hand off from which step to which. Nothing missing, nothing extra.
 *  4. Each hand-off: the earlier step's last re-certified end, and the later step's start as a
 *     short certified segment (re-checked by the chain checker) lying inside the later step's
 *     first uniqueness box X (so it is the root that step follows). Every point of the part then
 *     moves at most gap = |ΔO| + |Δφ|·R across the hand-off, outward-rounded, and gap ≤ tolMm.
 *     R, the part's reach from its link origin, comes from the model: it is stated, not re-derived.
 *
 * What it doesn't re-check: clearance against the model (no model here), and the posing of held
 * bodies (that is the steps' scan, which their witnesses don't carry). Pure: no kernel, no solver.
 */
import { checkChainWitness, type CheckerChain, type CheckerSegment, type CIv } from "./chain-witness";
import { checkWitness, type MoveWitness } from "./moves-answer";
import { handoffGap, sequenceBook } from "./sequence-book";

export { handoffGap, linkSlot, sequenceBook } from "./sequence-book";

export const SEQUENCE_SCHEMA = "mutiny.sequence/1";
export type SequenceState = "clear" | "blocked" | "not-proven";
export interface SequenceWitness {
  readonly schema: typeof SEQUENCE_SCHEMA;
  readonly state: SequenceState;
  /** Every step in order: its link → part map, its state (null: not reached), and its witness. */
  readonly steps: readonly { readonly id: string; readonly parts: Readonly<Record<string, string>>; readonly state: SequenceState | null; readonly witness: MoveWitness | null }[];
  /** Parts held still during a step, and the step that left them there. */
  readonly held: readonly { readonly step: string; readonly part: string; readonly from: string }[];
  readonly handoffs: readonly SequenceHandoff[];
  /** Other reasons the sequence stays Not proven (a held body that can't be posed), with the step. */
  readonly capped: readonly { readonly step: string; readonly reason: string }[];
}
export interface SequenceHandoff {
  readonly part: string; readonly link: string; readonly from: string; readonly to: string;
  readonly reachMm: number; readonly tolMm: number | null;
  /** The later step's start, a short certified segment; null when none could be certified. */
  readonly start: CheckerSegment | null;
  readonly gapMm: number; readonly ok: boolean;
}
export type SequenceFault = "schema" | "step-witness" | "order" | "state" | "held" | "handoffs" | "handoff-start" | "handoff-gap";
export type SequenceVerdict = { readonly ok: true; readonly steps: number; readonly handoffs: number } | { readonly ok: false; readonly reason: SequenceFault; readonly at?: string };

/** Re-check a sequence witness: every step's witness, the order, the bookkeeping and every hand-off. */
export function checkSequenceWitness(w: SequenceWitness): SequenceVerdict {
  if (w?.schema !== SEQUENCE_SCHEMA || !Array.isArray(w.steps) || !w.steps.length) return { ok: false, reason: "schema" };
  // 2. Order: steps are reached while every earlier one is Clear; the first that isn't decides.
  let reached = true, first: SequenceState | null = null;
  for (const s of w.steps) {
    if (!reached) { if (s.state !== null || s.witness !== null) return { ok: false, reason: "order", at: s.id }; continue; }
    if (s.state === null || !s.witness) return { ok: false, reason: "order", at: s.id };
    // 1. The step's own witness, and a Clear step certified to its end.
    const c = checkWitness(s.witness);
    if (c.status !== "ok" || s.witness.kind !== "chain") return { ok: false, reason: "step-witness", at: s.id };
    if (s.state === "clear" && (s.witness.state !== "certified" || c.certifiedTo !== s.witness.driver.to)) return { ok: false, reason: "step-witness", at: s.id };
    if (s.state !== "clear") { reached = false; first = s.state; }
  }
  // 3. Bookkeeping over the reached steps.
  const reachedSteps = w.steps.filter((s) => s.state !== null);
  const book = sequenceBook(reachedSteps);
  const within = (a: CIv, b: CIv) => a[0] >= b[0] && a[1] <= b[1];
  const key = (x: object) => JSON.stringify(x);
  if (key(book.held) !== key(w.held.map((h) => ({ step: h.step, part: h.part, from: h.from })))) return { ok: false, reason: "held" };
  if (key(book.handoffs.map((h) => ({ part: h.part, link: h.link, from: h.from, to: h.to }))) !== key(w.handoffs.map((h) => ({ part: h.part, link: h.link, from: h.from, to: h.to })))) return { ok: false, reason: "handoffs" };
  // 4. Each hand-off, from the two steps' witnesses.
  const byId = new Map(w.steps.map((s) => [s.id, s]));
  let allOk = true;
  for (const [k, h] of w.handoffs.entries()) {
    const a = byId.get(h.from)!.witness!, b = byId.get(h.to)!.witness!, fromLink = book.handoffs[k]!.fromLink;
    const aSegs = a.segments as readonly CheckerSegment[], bSegs = b.segments as readonly CheckerSegment[];
    const aChain = a.params as CheckerChain, bChain = b.params as CheckerChain;
    let gap = Infinity;
    if (fromLink === h.link && h.start && aSegs.length && bSegs.length) {
      const st = h.start, v = checkChainWitness(bChain, { from: st.from, to: st.to }, [st]);
      if (!v.ok || st.from !== b.driver.from || !st.u.every((x, i) => within(x, bSegs[0]!.box[i]!))) return { ok: false, reason: "handoff-start", at: `${h.from}->${h.to}:${h.part}` };
      gap = handoffGap({ chain: aChain, u: aSegs.at(-1)!.end }, { chain: bChain, u: st.u }, h.link, h.reachMm);
    }
    const ok = h.tolMm !== null && gap <= h.tolMm;
    if (gap !== h.gapMm || ok !== h.ok) return { ok: false, reason: "handoff-gap", at: `${h.from}->${h.to}:${h.part}` };
    allOk &&= ok;
  }
  const state: SequenceState = first ?? (allOk && !w.capped.length ? "clear" : "not-proven");
  if (state !== w.state) return { ok: false, reason: "state" };
  return { ok: true, steps: reachedSteps.length, handoffs: w.handoffs.length };
}
