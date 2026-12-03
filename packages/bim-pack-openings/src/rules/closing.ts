/**
 * OP-3 and OP-3b: a door that is rated, or sits in a rated wall, needs a closer and positive latching, and
 * must not be held open without a fire or smoke release. Both read the door's hardware set; a door with no
 * readable set is left to hardware_set_missing.
 */
import type { RuleContext, RuleDef } from "@permitzip/bim-pack/runtime";
import { doorName, doorOf, doorOperation, resolveSet, type Door } from "../door-facts";
import type { HardwareSetEntry } from "../hardware-sets";
import { PACK_ID, RULE_IDS } from "../ids";
import { fireResistanceRow, ratingState } from "../ratings";
import { clip, hoursText } from "../text";

interface Applies {
  readonly door: Door;
  readonly name: string;
  readonly why: string;
  readonly setId: string;
  readonly entry: HardwareSetEntry;
}

/** Why the door is held to rated-door hardware ("rated door", "door in a 1-hour wall"), with its set; null when it isn't. */
function applies(ctx: RuleContext, el: Parameters<RuleDef["run"]>[1]): Applies | null {
  const door = doorOf(el);
  if (!door) return null;
  const row = fireResistanceRow();
  if (!row) return null;
  const elements = ctx.model.elements;
  const set = resolveSet(elements, door);
  if (set.s !== "ok") return null;
  let why: string | null = null;
  if (ratingState(elements, door).s === "rated") why = "rated door";
  else {
    const host = elements[door.hostId];
    const hs = host ? ratingState(elements, host) : null;
    if (hs?.s === "rated") why = `door in a ${hoursText(row, hs.hours)} wall`;
  }
  return why === null ? null : { door, name: doorName(ctx, door), why, setId: set.id, entry: set.entry };
}

// Batch 11: every message here says what the set does first and why it matters after, as egress does, so a
// 40-character mark and set id can only clip the general requirement, never what the record says.
function emit(ctx: RuleContext, rule: string, a: Applies, message: string): void {
  const el = a.door;
  ctx.emit({ rule, severity: "error", elementIds: [el.id], at: { level: ctx.levelNameOf(el), x_ft: el.position.x / 304.8, y_ft: el.position.y / 304.8, z_ft: 0 }, message: clip(message) });
}

const READS = ["wall", "element_type", "service_catalog"] as const;

const closingLatching: RuleDef = {
  id: RULE_IDS.closingLatching,
  version: 1,
  pack: PACK_ID,
  severity: "error",
  title: "Rated door, or door in a rated wall, without a closer or positive latching",
  scope: "element",
  kinds: ["opening"],
  reads: READS,
  run(ctx, el) {
    const a = applies(ctx, el);
    if (!a) return;
    const noCloser = a.entry.closingDevice === "none";
    const noLatch = a.entry.latching === "none";
    if (noCloser || noLatch) {
      const has = noCloser && noLatch ? "no closer and no latching" : noCloser ? "no closer" : "no latching";
      return emit(ctx, RULE_IDS.closingLatching, a, `${a.name}: ${has} (hardware set ${a.setId}); a ${a.why} needs a closer and positive latching.`);
    }
    // Batch 9: the same claim per leaf. A pair whose set closes only its active leaf leaves the other leaf open.
    if (a.entry.closingLeaves === "active_leaf_only" && doorOperation(ctx.model.elements, a.door).leaves === "pair") {
      emit(ctx, RULE_IDS.closingLatching, a, `${a.name}: only the pair's active leaf closes (hardware set ${a.setId}); a ${a.why} needs a closer on each leaf.`);
    }
  },
};

const holdOpen: RuleDef = {
  id: RULE_IDS.holdOpen,
  version: 1,
  pack: PACK_ID,
  severity: "error",
  title: "Rated door, or door in a rated wall, held open without a release",
  scope: "element",
  kinds: ["opening"],
  reads: READS,
  run(ctx, el) {
    const a = applies(ctx, el);
    if (!a || a.entry.holdOpen !== "mechanical") return;
    emit(ctx, RULE_IDS.holdOpen, a, `${a.name}: mechanical hold-open (hardware set ${a.setId}); a ${a.why} must not be held open without a fire or smoke release.`);
  },
};

export const CLOSING_RULES: readonly RuleDef[] = [closingLatching, holdOpen];
