/**
 * OP-6: the egress rule. One claim: an exit door's electrified lock holds the side people leave from, so in some
 * state of that lock they can't get out in one motion. The finding names the states. A door with no readable
 * hardware set is hardware_set_missing's claim, and a door that isn't an exit door isn't checked.
 */
import type { RuleDef } from "@permitzip/bim-pack/runtime";
import { doorName, doorOf, resolveSet } from "../door-facts";
import { blockedStates, whenBlocked } from "../egress";
import { occupantLoad } from "../exit";
import { PACK_ID, RULE_IDS } from "../ids";
import { clip } from "../text";

const egressBlocked: RuleDef = {
  id: RULE_IDS.egressBlocked,
  version: 1,
  pack: PACK_ID,
  severity: "error",
  title: "Exit door's electrified lock holds the egress side",
  scope: "element",
  kinds: ["opening"],
  reads: ["service_catalog"],
  run(ctx, el) {
    const door = doorOf(el);
    // An exit door is one with a supplied occupant load (OP-7's marker), whether or not the load reads.
    if (!door || occupantLoad(door).s === "unset") return;
    const set = resolveSet(ctx.model.elements, door);
    if (set.s !== "ok") return;
    const blocked = blockedStates(set.entry);
    if (blocked.length === 0) return;
    const lock = set.entry.electrifiedLock === "fail_secure" ? "fail-secure" : "fail-safe";
    ctx.emit({
      rule: RULE_IDS.egressBlocked,
      severity: "error",
      elementIds: [door.id],
      at: { level: ctx.levelNameOf(door), x_ft: door.position.x / 304.8, y_ft: door.position.y / 304.8, z_ft: 0 },
      message: clip(`${doorName(ctx, door)}: hardware set ${set.id}'s ${lock} electrified lock holds the egress side, so people can't get out in one motion ${whenBlocked(blocked)}.`),
    });
  },
};

export const EGRESS_RULES: readonly RuleDef[] = [egressBlocked];
