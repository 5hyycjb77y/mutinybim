/**
 * What the three model rules (egress_model, fire_reentry and operator_against_latch) share: which rule owns a broken
 * property, and the one message shape they print. Each rule reports only the properties it owns, so one door can carry
 * two findings when its wiring breaks, say, free egress and fire re-entry at once. Design intent only, never an
 * approval.
 */
import type { RuleContext } from "@permitzip/bim-pack/runtime";
import { clip, doorName, quoted, type Door } from "bim-pack-openings";
import type { ModelVerdict } from "../check-door";
import type { State, Violation } from "../explore";
import type { OpeningId } from "../ids";
import { meaningOf, stepWords } from "../words";

/** STA-1's re-entry properties: door_detailer.fire_reentry's claim. Every other broken property is egress_model's. */
export const FIRE_REENTRY_PROPERTIES: readonly string[] = ["FireReentry", "PowerLossReentry"];

export const isFireReentry = (v: Violation<State>): boolean => FIRE_REENTRY_PROPERTIES.includes(v.property);

/** A powered operator against a held latch (ELR-1, LE-1): door_detailer.operator_against_latch's claim. */
export const OPERATOR_AGAINST_LATCH_PROPERTIES: readonly string[] = ["NoMotorStartWhileLocked", "NoMotorAgainstHeldLatch", "NoMotorAgainstLockedStrike"];

export const isOperatorAgainstLatch = (v: Violation<State>): boolean => OPERATOR_AGAINST_LATCH_PROPERTIES.includes(v.property);

/** egress_model's share: every broken property no other model rule owns. */
export const isEgressModel = (v: Violation<State>): boolean => !isFireReentry(v) && !isOperatorAgainstLatch(v);

export const at = (ctx: RuleContext, el: Door) => ({ level: ctx.levelNameOf(el), x_ft: el.position.x / 304.8, y_ft: el.position.y / 304.8, z_ft: 0 });

/** "in its starting state" or "in 2 steps: outside plate, controller releases strike". */
export function whereText(v: Violation<State>, opening: OpeningId = "STR-1"): string {
  const steps = v.trace.slice(1).map((s) => stepWords(s.action ?? "", opening));
  if (steps.length === 0) return "in its starting state";
  return `in ${steps.length} step${steps.length === 1 ? "" : "s"}: ${steps.join(", ")}`;
}

/** The finding's message for a rule's share of the verdict, or null when that share is empty. */
export function modelMessage(ctx: RuleContext, door: Door, setId: string, verdict: ModelVerdict, own: readonly Violation<State>[]): string | null {
  const [first, ...rest] = own;
  if (!first) return null;
  const more = rest.length > 0 ? ` (+${rest.length} more)` : "";
  // The outcome comes first, so a long mark or set id can only cut the explanation.
  return clip(`${doorName(ctx, door)}: ${verdict.opening} model fails ${first.property} (${meaningOf(verdict.opening, first.property)}) ${whereText(first, verdict.opening)}; set ${quoted(setId, 24)}${more}.`);
}
