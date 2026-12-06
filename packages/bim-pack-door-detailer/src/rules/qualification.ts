/**
 * door_detailer.qualification: a checked door's modelled opening fails a qualification check (src/qualification.ts),
 * which no setting can fix. DLY-1: a delayed-egress door gives no immediate free exit from inside, and its
 * controller's power-return behaviour isn't established. LE-1: a security-supply loss in the middle of a door cycle
 * relocks the strike under a moving operator (the design exempts that fault from NoMotorAgainstLockedStrike). The finding says so in those words, "qualification finding,
 * not a setting fault", so it is never read as a wiring error, and it names the property and the shortest behaviour
 * that breaks it. A warning: the category may still be the right one, subject to whoever approves delayed egress.
 * Design intent only, never an approval.
 */
import type { RuleDef } from "@permitzip/bim-pack/runtime";
import { clip, doorName, doorOf, quoted } from "bim-pack-openings";
import { checkDoor } from "../check-door";
import { PACK_ID, RULE_IDS } from "../ids";
import { qualificationViolations } from "../qualification";
import { meaningOf } from "../words";
import { at, whereText } from "./finding";

const qualification: RuleDef = {
  id: RULE_IDS.qualification,
  version: 1,
  pack: PACK_ID,
  severity: "warning",
  title: "Door's modelled opening fails a qualification check (not a setting fault)",
  scope: "element",
  kinds: ["opening"],
  reads: ["element_type", "service_catalog"],
  run(ctx, el) {
    const door = doorOf(el);
    if (!door) return;
    const check = checkDoor(ctx.model.elements, el);
    if (check.s !== "checked") return;
    const { opening, constants } = check.verdict;
    const [first, ...rest] = qualificationViolations(opening, constants);
    if (!first) return;
    const more = rest.length > 0 ? ` (+${rest.length} more)` : "";
    ctx.emit({
      rule: RULE_IDS.qualification,
      severity: "warning",
      elementIds: [door.id],
      at: at(ctx, door),
      message: clip(
        `${doorName(ctx, door)}: ${opening} qualification finding, not a setting fault: fails ${first.property} (${meaningOf(opening, first.property)}) ${whereText(first, opening)}; set ${quoted(check.setId, 24)}${more}.`,
      ),
    });
  },
};

export const QUALIFICATION_RULES: readonly RuleDef[] = [qualification];
