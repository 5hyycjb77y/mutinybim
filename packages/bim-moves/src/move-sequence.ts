// SPDX-License-Identifier: Apache-2.0
/**
 * checks.move kind "sequence": moves of different parts, one after another (a bay door folds open,
 * then the engine pulls out, then the door closes behind it; the two leaves of a pair door in order).
 *
 * Why its own kind and not a list inside "modal": a mode graph is one mechanism switching between
 * ways of moving, and its reachability over-approximates (every guard but a pose may fire). A
 * sequence is a stated order over several bodies, and what changes between steps is the scene:
 * while one step runs, every part an earlier step moved is an obstacle where that step left it.
 * The order is the claim, so it is listed as an assumption (sequence-one-step-at-a-time): what
 * keeps users to it (an interlock, a controller) is not certified here.
 *
 * Each step is an ordinary chain check, with two changes to its scene (move-chain.ts `moved`,
 * `held`): parts moved by an earlier step are dropped from the model's obstacles and put back at
 * that step's re-certified end pose (each piece posed at the enclosure's middle, with a pad for the
 * most any point can stray from it). A held body counts as exact when its part is, so a wrong
 * order is Blocked with a witness, not just Not proven.
 *
 *  - A part moved again starts where it was left (the hand-off): its earlier step's last end and
 *    its new step's start must agree within the declared tolMm (geometry/sequence-witness.ts
 *    handoffGap; no silent zero), mapped on the same link id and drawn at the same pose (its
 *    drawn pose is the one from the first step that moved it). Otherwise Not proven,
 *    sequence-handoff-unproven. The jump across that gap (≤ tolMm) is not swept: it is listed.
 *  - Steps run only while every earlier step is Clear: the first step that is Blocked or Not
 *    proven decides, and the steps after it are not reached (they would start from a state
 *    nobody proved is reached).
 *
 * Spec question 1 (metamorphic-interlocks.md §9: an interlock whose entry is unguarded) is answered
 * by keeping the two claims apart. "This order clears" is this kind, and its Clear lists the order.
 * "Users can't leave the safe order" is the interlock's, and stays Not proven
 * (interlock-modelled-not-certified) until its own chain certifies it. The misuse is a sequence of
 * its own: run the wrong order and a witnessed jam is Blocked, the use-dependent answer, with the
 * order it rests on listed. A Blocked for the whole mechanism from an unguarded entry would claim
 * the misuse happens; Not proven plus a Blocked misuse sequence says what is known.
 *
 * The answer carries a mutiny.sequence/1 witness that checkSequenceWitness re-verifies without
 * the model or the solver: each step's witness, the order, the held/hand-off bookkeeping, and
 * each hand-off's gap.
 */
import type { ModelState } from "@permitzip/bim-kernel";
import type { Assumption } from "./geometry/moves-answer";
import { certifyChain, type Pose } from "./geometry/chain";
import type { CheckerChain, CheckerSegment } from "./geometry/chain-witness";
import type { I } from "./geometry/interval";
import { SEQUENCE_SCHEMA, handoffGap, linkSlot, sequenceBook, type SequenceHandoff, type SequenceState, type SequenceWitness } from "./geometry/sequence-witness";
import { checkChainMove, posedBodies, type ChainMove, type ChainMoveAnswer, type HeldBody } from "./move-chain";
import { bodyReaches } from "./move-modes";
import type { MoveLink } from "./moves";

export * from "./geometry/sequence-witness";

/** checks.move kind "sequence": steps in order, each a chain move of some parts. */
export interface SequenceMove {
  readonly kind: "sequence";
  readonly steps: readonly { readonly id: string; readonly move: ChainMove }[];
  /** Hand-off tolerance (mm) for a part that moves in more than one step. */
  readonly tolMm?: number;
}
export type SequenceReason = "sequence-handoff-unproven" | "held-body-unresolved" | "step-not-reached" | "sequence-step-id-repeated";
export interface SequenceMoveAnswer {
  readonly kind: "sequence";
  readonly state: SequenceState;
  readonly steps: readonly { readonly id: string; readonly answer: ChainMoveAnswer | null; readonly held: readonly { readonly part: string; readonly from: string }[] }[];
  readonly handoffs: readonly { readonly part: string; readonly from: string; readonly to: string; readonly ok: boolean; readonly gapMm: number; readonly tolMm: number | null; readonly detail: string }[];
  readonly reasons: readonly { readonly step: string; readonly reason: SequenceReason; readonly detail?: string }[];
  readonly assumes: readonly Assumption[];
  readonly witness: SequenceWitness;
}

export const ONE_STEP_AT_A_TIME: Assumption = {
  id: "sequence-one-step-at-a-time",
  statement: "The steps run in the stated order, each only after the one before it has finished, and nothing else moves meanwhile.",
};

const posesOf = (chain: ChainMove["chain"], u: readonly I[]) =>
  new Map(chain.links.filter((l) => l.id !== chain.ground).map((l, k) => [l.id, { x: u[3 * k]!, y: u[3 * k + 1]!, phi: u[3 * k + 2]! }] as const));

export function checkSequenceMove(model: ModelState, spec: SequenceMove, links: readonly MoveLink[]): SequenceMoveAnswer {
  const reasons: { step: string; reason: SequenceReason; detail?: string }[] = [];
  const ids = spec.steps.map((s) => s.id), repeated = ids.find((id, i) => ids.indexOf(id) !== i);
  const book = sequenceBook(spec.steps.map((s) => ({ id: s.id, parts: s.move.links })));
  // The pose each part is drawn at: from the first step that moves it, kept in every later one.
  const drawnOf = new Map<string, Pose>();
  const moves = spec.steps.map((s) => {
    const drawn: Record<string, Pose> = {};
    for (const [link, part] of Object.entries(s.move.links)) {
      const own = s.move.drawn?.[link] ?? s.move.start[link];
      if (!drawnOf.has(part) && own) drawnOf.set(part, own);
      const d = drawnOf.get(part);
      if (d) drawn[link] = d;
    }
    return { ...s.move, drawn };
  });
  const stepIndex = new Map(spec.steps.map((s, i) => [s.id, i]));
  const answers: (ChainMoveAnswer | null)[] = [];
  const handoffs: SequenceHandoff[] = [], handoffDetail: string[] = [];
  const capped: { step: string; reason: string }[] = [];
  let first: SequenceState | null = repeated !== undefined ? "not-proven" : null;
  if (repeated !== undefined) reasons.push({ step: repeated, reason: "sequence-step-id-repeated" });
  for (const [k, s] of spec.steps.entries()) {
    if (first !== null) { answers.push(null); reasons.push({ step: s.id, reason: "step-not-reached" }); continue; }
    const move = moves[k]!;
    // Held bodies: posed at the re-certified end of the last step that moved them.
    const held: HeldBody[] = [], moved: string[] = [];
    for (const h of book.held.filter((x) => x.step === s.id)) {
      const j = stepIndex.get(h.from)!, a = answers[j]!, from = moves[j]!;
      const end = (a.proof.witness.segments as readonly CheckerSegment[]).at(-1)?.end;
      const link = Object.keys(from.links).find((l) => from.links[l] === h.part)!;
      const body = end ? posedBodies(model, from, links, posesOf(from.chain, end as readonly I[])).get(link) : null;
      moved.push(h.part);
      if (body) held.push(body);
      else { reasons.push({ step: s.id, reason: "held-body-unresolved", detail: h.part }); capped.push({ step: s.id, reason: `held-body-unresolved:${h.part}` }); }
    }
    const answer = checkChainMove(model, move, links, { moved, held });
    answers.push(answer);
    // Hand-offs into this step: the earlier end against this step's start, as a short certified run
    // inside the first uniqueness box of the run this step's witness follows.
    const first0 = (answer.proof.witness.segments as readonly CheckerSegment[])[0];
    for (const h of book.handoffs.filter((x) => x.to === s.id)) {
      const j = stepIndex.get(h.from)!, from = moves[j]!, a = answers[j]!;
      const segs = a.proof.witness.segments as readonly CheckerSegment[];
      const reach = bodyReaches(model, from, from.drawn, links)[h.fromLink] ?? Infinity;
      const span = Math.abs(move.to - move.from), d = Math.sign(move.to - move.from) * Math.min(span, Math.max(span * 1e-9, Math.abs(move.from) * 1e-12));
      const tight = d ? certifyChain(move.chain, { from: move.from, to: move.from + d, start: move.start, maxStep: Math.abs(d) }) : null;
      const startSeg = tight?.state === "certified" ? tight.segments[0] ?? null : null;
      const inX = !!startSeg && !!first0 && startSeg.u.every((v, i) => v[0] >= first0.box[i]![0] && v[1] <= first0.box[i]![1]);
      const sameLink = h.fromLink === h.link;
      const gap = sameLink && inX && segs.length && linkSlot(from.chain as CheckerChain, h.link) >= 0
        ? handoffGap({ chain: from.chain as CheckerChain, u: segs.at(-1)!.end }, { chain: move.chain as CheckerChain, u: startSeg!.u }, h.link, reach) : Infinity;
      const tol = spec.tolMm ?? null, ok = tol !== null && Number.isFinite(tol) && tol >= 0 && gap <= tol;
      handoffs.push({ part: h.part, link: h.link, from: h.from, to: h.to, reachMm: reach, tolMm: tol, start: startSeg && inX ? startSeg as unknown as CheckerSegment : null, gapMm: gap, ok });
      const detail = !sameLink ? `${h.part} is link ${h.fromLink} in ${h.from} and ${h.link} in ${h.to}: one body needs one link id`
        : tol === null ? "no hand-off tolerance declared (tolMm)"
        : !startSeg || !inX ? `${s.id}'s start could not be certified on its own run's branch`
        : ok ? `${h.part} moves at most ${gap} mm across the hand-off (declared ${tol} mm)` : `${h.part} may move up to ${gap} mm across the hand-off, more than the declared ${tol} mm`;
      handoffDetail.push(detail);
      if (!ok) reasons.push({ step: s.id, reason: "sequence-handoff-unproven", detail });
    }
    if (answer.state !== "clear") first = answer.state;
  }
  const state: SequenceState = first ?? (handoffs.every((h) => h.ok) && !capped.length ? "clear" : "not-proven");
  const seen = new Set<string>(), assumes: Assumption[] = [];
  const extra: Assumption[] = [ONE_STEP_AT_A_TIME, ...handoffs.filter((h) => h.ok).map((h) => ({ id: `sequence-handoff:${h.from}->${h.to}:${h.part}`,
    statement: `${h.part} ends ${h.from} and starts ${h.to} at poses that agree within ${h.gapMm} mm (proven, declared ${h.tolMm} mm); the jump across that gap is not swept.` }))];
  for (const a of [...answers.flatMap((x) => x?.proof.assumes ?? []), ...extra]) if (!seen.has(a.id)) { seen.add(a.id); assumes.push(a); }
  const witness: SequenceWitness = {
    schema: SEQUENCE_SCHEMA, state,
    steps: spec.steps.map((s, k) => ({ id: s.id, parts: { ...s.move.links }, state: answers[k]?.state ?? null, witness: answers[k]?.proof.witness ?? null })),
    held: book.held.filter((h) => answers[stepIndex.get(h.step)!]).map((h) => ({ step: h.step, part: h.part, from: h.from })),
    handoffs, capped,
  };
  return {
    kind: "sequence", state,
    steps: spec.steps.map((s, k) => ({ id: s.id, answer: answers[k] ?? null, held: book.held.filter((h) => h.step === s.id).map((h) => ({ part: h.part, from: h.from })) })),
    handoffs: handoffs.map((h, i) => ({ part: h.part, from: h.from, to: h.to, ok: h.ok, gapMm: h.gapMm, tolMm: h.tolMm, detail: handoffDetail[i]! })),
    reasons, assumes, witness,
  };
}
