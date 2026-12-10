/**
 * The modelled-opening rules. One claim each:
 * - egress_model: a door's hardware set, wired as its detailing says, breaks a property of the modelled opening.
 *   The finding names the property and the shortest behaviour that breaks it, as the explorer found it from the
 *   TypeScript port. For the configurations committed in formal/openings/ a mandatory test holds the port's graph to
 *   TLC's, so there the steps are steps TLC reaches; for other timer settings the port is a literal transcription
 *   that TLC hasn't checked.
 * - model_not_checked: a door's set has a detailing, but the set can't be read as that opening, so nothing was checked
 *   (silence there would read as a pass). It also flags a detailing whose id names no saved hardware set: a set rename
 *   moves the set's record and its doors but not this add-on's detailing, so the doors fall silent; the finding sits on
 *   the detailing record, since which doors used it is no longer in the model.
 *
 * A door with no readable hardware set is the Openings add-on's claim (hardware_set_missing), and a set with no
 * detailing isn't this add-on's door. Design intent only, never an approval.
 */
import type { RuleContext, RuleDef } from "@permitzip/bim-pack/runtime";
import { clip, doorName, doorOf, quoted, type Door } from "bim-pack-openings";
import { checkDoor, orphanedDetailingId } from "../check-door";
import type { Violation } from "../explore";
import { PACK_ID, RULE_IDS } from "../ids";
import type { Str1Property, Str1State } from "../models/str1";
import { PROPERTY_MEANING, stepWords } from "../words";

const at = (ctx: RuleContext, el: Door) => ({ level: ctx.levelNameOf(el), x_ft: el.position.x / 304.8, y_ft: el.position.y / 304.8, z_ft: 0 });

/** "in its starting state" or "in 2 steps: outside plate, controller releases strike". */
export function whereText(v: Violation<Str1State>): string {
  const steps = v.trace.slice(1).map((s) => stepWords(s.action ?? ""));
  if (steps.length === 0) return "in its starting state";
  return `in ${steps.length} step${steps.length === 1 ? "" : "s"}: ${steps.join(", ")}`;
}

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
    const [first, ...rest] = check.verdict.violations;
    if (!first) return;
    const meaning = PROPERTY_MEANING[first.property as Str1Property] ?? first.property;
    const more = rest.length > 0 ? ` (+${rest.length} more)` : "";
    ctx.emit({
      rule: RULE_IDS.egressModel,
      severity: "error",
      elementIds: [door.id],
      at: at(ctx, door),
      // The outcome comes first, so a long mark or set id can only cut the explanation.
      message: clip(`${doorName(ctx, door)}: ${check.verdict.opening} model fails ${first.property} (${meaning}) ${whereText(first)}; set ${quoted(check.setId, 24)}${more}.`),
    });
  },
};

const modelNotChecked: RuleDef = {
  id: RULE_IDS.modelNotChecked,
  version: 1,
  pack: PACK_ID,
  severity: "warning",
  title: "Door's detailing names a modelled opening its hardware set can't be checked as, or names no saved set",
  scope: "element",
  kinds: ["opening", "service_catalog"],
  reads: ["element_type", "service_catalog"],
  run(ctx, el) {
    const orphan = orphanedDetailingId(ctx.model.elements, el);
    if (orphan !== null) {
      ctx.emit({
        rule: RULE_IDS.modelNotChecked,
        severity: "warning",
        elementIds: [el.id],
        at: { level: "", x_ft: 0, y_ft: 0, z_ft: 0 },
        message: clip(`Detailing ${quoted(orphan, 24)}: no hardware set ${quoted(orphan, 24)} is saved, so no door is checked against it (set renamed or deleted?); save it under the set's id.`),
      });
      return;
    }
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
