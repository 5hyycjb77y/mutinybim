/**
 * door_detailer.operator_against_latch, one claim: a door whose hardware set has a powered operator (ELR-1, LE-1)
 * starts the operator, or drives the leaf, while the latch is still held: by the exit device's latch (ELR-1's
 * NoMotorAgainstHeldLatch) or by a locked strike (LE-1's NoMotorStartWhileLocked and NoMotorAgainstLockedStrike). It
 * reports those properties, with the shortest behaviour that breaks one, from the same verdict egress_model reads, and
 * never a lost exit (that stays egress_model's). LE-1's stronger form across supply states is a qualification check
 * (door_detailer.qualification), not this rule's. Until the step 5 TLC run lands, the ports of ELR-1 and LE-1 are held
 * to the counts in cases.json, not yet to TLC's graphs byte for byte. Design intent only, never an approval.
 */
import type { RuleDef } from "@permitzip/bim-pack/runtime";
import { doorOf } from "bim-pack-openings";
import { checkDoor } from "../check-door";
import { PACK_ID, RULE_IDS } from "../ids";
import { at, isOperatorAgainstLatch, modelMessage } from "./finding";

const operatorAgainstLatch: RuleDef = {
  id: RULE_IDS.operatorAgainstLatch,
  version: 1,
  pack: PACK_ID,
  severity: "error",
  title: "Door's powered operator starts or drives the leaf against a held latch",
  scope: "element",
  kinds: ["opening"],
  reads: ["element_type", "service_catalog"],
  run(ctx, el) {
    const door = doorOf(el);
    if (!door) return;
    const check = checkDoor(ctx.model.elements, el);
    if (check.s !== "checked") return;
    const message = modelMessage(ctx, door, check.setId, check.verdict, check.verdict.violations.filter(isOperatorAgainstLatch));
    if (message === null) return;
    ctx.emit({ rule: RULE_IDS.operatorAgainstLatch, severity: "error", elementIds: [door.id], at: at(ctx, door), message });
  },
};

export const OPERATOR_AGAINST_LATCH_RULES: readonly RuleDef[] = [operatorAgainstLatch];
