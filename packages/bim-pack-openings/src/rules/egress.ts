/**
 * OP-6: the egress rules for an electrified lock. One claim each: an exit door's electrified lock holds the side people
 * leave from, so in some modelled state of that lock they can't get out in one motion. The finding names the states.
 * A door with no readable hardware set is hardware_set_missing's claim, and a door that isn't an exit door isn't
 * checked.
 *
 * Batch 10 (the trade's ruling, carried out as a rule of its own): a fail-safe lock is a warning until release paths
 * are modelled, since a release may free it; a fail-secure lock stays an error. Two rule ids, not one rule with two
 * severities, because a finding's id is its rule and its doors: an acceptance of the warning must never hide the error
 * when the set changes to fail-secure. Exactly one of the two can fire on a door.
 */
import type { RuleContext, RuleDef } from "@permitzip/bim-pack/runtime";
import type { BimElement } from "@permitzip/bim-kernel";
import { doorName, doorOf, resolveSet } from "../door-facts";
import { blockedStates, mechanicalBlock, whenBlocked } from "../egress";
import { occupantLoad } from "../exit";
import { PACK_ID, RULE_IDS } from "../ids";
import { clip, quoted } from "../text";

/** The exit door's held electrified lock, when it has one of `lock`'s kind, with the states it blocks. */
function heldLock(ctx: RuleContext, el: BimElement, lock: "fail_safe" | "fail_secure") {
  const door = doorOf(el);
  // An exit door is one with a supplied occupant load (OP-7's marker), whether or not the load reads.
  if (!door || occupantLoad(door).s === "unset") return null;
  const set = resolveSet(ctx.model.elements, door);
  if (set.s !== "ok" || set.entry.electrifiedLock !== lock) return null;
  const blocked = blockedStates(set.entry);
  return blocked.length === 0 ? null : { door, id: set.id, when: whenBlocked(blocked) };
}

const egressBlocked: RuleDef = {
  id: RULE_IDS.egressBlocked,
  version: 2,
  pack: PACK_ID,
  severity: "error",
  title: "Exit door's fail-secure electrified lock holds the egress side",
  scope: "element",
  kinds: ["opening"],
  reads: ["service_catalog"],
  run(ctx, el) {
    const held = heldLock(ctx, el, "fail_secure");
    if (!held) return;
    const { door } = held;
    ctx.emit({
      rule: RULE_IDS.egressBlocked,
      severity: "error",
      elementIds: [door.id],
      at: { level: ctx.levelNameOf(door), x_ft: door.position.x / 304.8, y_ft: door.position.y / 304.8, z_ft: 0 },
      // The outcome comes first, so a long mark or set id can only cut the explanation.
      message: clip(`${doorName(ctx, door)}: can't be exited in one motion ${held.when}, in the modelled states; set ${quoted(held.id, 24)} has a fail-secure electrified lock holding the egress side.`),
    });
  },
};

const egressHeldFailSafe: RuleDef = {
  id: RULE_IDS.egressHeldFailSafe,
  version: 1,
  pack: PACK_ID,
  severity: "warning",
  title: "Exit door's fail-safe electrified lock holds the egress side (release paths aren't modelled)",
  scope: "element",
  kinds: ["opening"],
  reads: ["service_catalog"],
  run(ctx, el) {
    const held = heldLock(ctx, el, "fail_safe");
    if (!held) return;
    const { door } = held;
    ctx.emit({
      rule: RULE_IDS.egressHeldFailSafe,
      severity: "warning",
      elementIds: [door.id],
      at: { level: ctx.levelNameOf(door), x_ft: door.position.x / 304.8, y_ft: door.position.y / 304.8, z_ft: 0 },
      message: clip(`${doorName(ctx, door)}: can't be exited in one motion ${held.when}, in the modelled states (no release paths); set ${quoted(held.id, 24)} has a fail-safe lock holding the egress side.`),
    });
  },
};

/**
 * Batch 7: the sibling claim. Once locked, an exit door's lock that isn't electrified needs more than one operation,
 * or a key, a tool or special knowledge, on the egress side. Power doesn't change it.
 */
const egressLockOperation: RuleDef = {
  id: RULE_IDS.egressLockOperation,
  version: 1,
  pack: PACK_ID,
  severity: "error",
  title: "Exit door's lock needs more than one operation, or a key, to exit",
  scope: "element",
  kinds: ["opening"],
  reads: ["service_catalog"],
  run(ctx, el) {
    const door = doorOf(el);
    if (!door || occupantLoad(door).s === "unset") return;
    const set = resolveSet(ctx.model.elements, door);
    if (set.s !== "ok") return;
    const outcome = mechanicalBlock(set.entry);
    if (outcome === null) return;
    ctx.emit({
      rule: RULE_IDS.egressLockOperation,
      severity: "error",
      elementIds: [door.id],
      at: { level: ctx.levelNameOf(door), x_ft: door.position.x / 304.8, y_ft: door.position.y / 304.8, z_ft: 0 },
      message: clip(`${doorName(ctx, door)}: once locked, ${outcome}, with or without power (hardware set ${quoted(set.id, 24)}).`),
    });
  },
};

export const EGRESS_RULES: readonly RuleDef[] = [egressBlocked, egressHeldFailSafe, egressLockOperation];
