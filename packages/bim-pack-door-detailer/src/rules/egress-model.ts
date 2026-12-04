/**
 * The modelled-opening rules. One claim each:
 * - egress_model: a door's hardware set, wired as its detailing says, breaks a property of the modelled opening other
 *   than STA-1's fire re-entry (that is fire_reentry's claim). The finding names the property and the shortest
 *   behaviour that breaks it, as the explorer found it from the TypeScript port. Where TLC's graphs for the opening
 *   are committed in formal/openings/, a mandatory test holds the port's graph to TLC's, so there the steps are steps
 *   TLC reaches; for other timer settings, and for an opening whose TLC graphs are still pending, the port is a literal
 *   transcription that TLC's graphs haven't been compared with.
 * - model_not_checked: a door's set has a detailing, but the set can't be read as that opening, so nothing was checked
 *   (silence there would read as a pass).
 *
 * A door with no readable hardware set is the Openings add-on's claim (hardware_set_missing), and a set with no
 * detailing isn't this add-on's door. Design intent only, never an approval.
 */
import type { RuleDef } from "@permitzip/bim-pack/runtime";
import { clip, doorName, doorOf, quoted } from "bim-pack-openings";
import { checkDoor } from "../check-door";
import { PACK_ID, RULE_IDS } from "../ids";
import { at, isFireReentry, modelMessage } from "./finding";


const egressModel: RuleDef = {
  id: RULE_IDS.egressModel,
  version: 1,
  pack: PACK_ID,
  severity: "error",
  title: "Door's wired hardware breaks a property of its modelled opening",
  scope: "element",
  kinds: ["opening"],
  reads: ["element_type", "service_catalog"],
  run(ctx, el) {
    const door = doorOf(el);
    if (!door) return;
    const check = checkDoor(ctx.model.elements, el);
    if (check.s !== "checked") return;
    const message = modelMessage(ctx, door, check.setId, check.verdict, check.verdict.violations.filter((v) => !isFireReentry(v)));
    if (message === null) return;
    ctx.emit({ rule: RULE_IDS.egressModel, severity: "error", elementIds: [door.id], at: at(ctx, door), message });
  },
};

const modelNotChecked: RuleDef = {
  id: RULE_IDS.modelNotChecked,
  version: 1,
  pack: PACK_ID,
  severity: "warning",
  title: "Door's detailing names a modelled opening its hardware set can't be checked as",
  scope: "element",
  kinds: ["opening"],
  reads: ["element_type", "service_catalog"],
  run(ctx, el) {
    const door = doorOf(el);
    if (!door) return;
    const check = checkDoor(ctx.model.elements, el);
    if (check.s !== "not_checked") return;
    ctx.emit({
      rule: RULE_IDS.modelNotChecked,
      severity: "warning",
      elementIds: [door.id],
      at: at(ctx, door),
      message: clip(`${doorName(ctx, door)}: modelled opening not checked: ${check.reason} (set ${quoted(check.setId, 24)}).`),
    });
  },
};

export const EGRESS_MODEL_RULES: readonly RuleDef[] = [egressModel, modelNotChecked];
