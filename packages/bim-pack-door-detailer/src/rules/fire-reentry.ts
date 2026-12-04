/**
 * door_detailer.fire_reentry, one claim: a stair door wired as STA-1 keeps its stair side locked in a fire alarm or
 * with power off, so someone in the stair can't get back onto the floor. It reports STA-1's FireReentry and
 * PowerLossReentry, with the shortest behaviour that breaks one, from the same verdict egress_model reads; it never
 * reports free egress (that stays egress_model's). STA-1's TLC graphs are pending (formal/openings/STA-1/graph/), so
 * until they land these steps come from the port alone, checked against the earlier project's TLC verdicts and witness
 * lengths. Design intent only, never an approval.
 */
import type { RuleDef } from "@permitzip/bim-pack/runtime";
import { doorOf } from "bim-pack-openings";
import { checkDoor } from "../check-door";
import { PACK_ID, RULE_IDS } from "../ids";
import { at, isFireReentry, modelMessage } from "./finding";

const fireReentry: RuleDef = {
  id: RULE_IDS.fireReentry,
  version: 1,
  pack: PACK_ID,
  severity: "error",
  title: "Stair door's wired hardware keeps the stair side locked in a fire alarm or power loss",
  scope: "element",
  kinds: ["opening"],
  reads: ["element_type", "service_catalog"],
  run(ctx, el) {
    const door = doorOf(el);
    if (!door) return;
    const check = checkDoor(ctx.model.elements, el);
    if (check.s !== "checked") return;
    const message = modelMessage(ctx, door, check.setId, check.verdict, check.verdict.violations.filter(isFireReentry));
    if (message === null) return;
    ctx.emit({ rule: RULE_IDS.fireReentry, severity: "error", elementIds: [door.id], at: at(ctx, door), message });
  },
};

export const FIRE_REENTRY_RULES: readonly RuleDef[] = [fireReentry];
