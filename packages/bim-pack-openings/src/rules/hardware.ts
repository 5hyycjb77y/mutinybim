/**
 * OP-4: the hardware rules. Every door names a readable hardware set (once the model has any), a handed set
 * matches the door's resolved handing, and pair hardware goes on pairs only.
 */
import { catalogRecords } from "@permitzip/bim-kernel";
import type { RuleContext, RuleDef } from "@permitzip/bim-pack/runtime";
import { doorName, doorOf, doorOperation, readHanding, resolveSet, type Door } from "../door-facts";
import { HARDWARE_SET_TYPE, PACK_ID, RULE_IDS } from "../ids";
import { clip, quoted } from "../text";

function emit(ctx: RuleContext, rule: string, el: Door, message: string): void {
  ctx.emit({ rule, severity: "warning", elementIds: [el.id], at: { level: ctx.levelNameOf(el), x_ft: el.position.x / 304.8, y_ft: el.position.y / 304.8, z_ft: 0 }, message: clip(message) });
}

const hardwareSetMissing: RuleDef = {
  id: RULE_IDS.hardwareSetMissing,
  version: 1,
  pack: PACK_ID,
  severity: "warning",
  title: "Door without a readable hardware set",
  scope: "element",
  kinds: ["opening"],
  reads: ["service_catalog"],
  available: (ctx) => (catalogRecords(ctx.model, HARDWARE_SET_TYPE).length === 0 ? "No hardware sets in this model yet" : null),
  run(ctx, el) {
    const door = doorOf(el);
    if (!door) return;
    const s = resolveSet(ctx.model.elements, door);
    const name = doorName(ctx, door);
    const say = (m: string) => emit(ctx, RULE_IDS.hardwareSetMissing, door, `${name}: ${m}`);
    if (s.s === "unset") say("no hardware set assigned (Hardware set (Openings)).");
    else if (s.s === "not_text") say(`hardware set value ${quoted(s.raw)} isn't text; enter a hardware set id.`);
    else if (s.s === "dangling") say(`hardware set "${quoted(s.id)}" isn't saved in this model.`);
    else if (s.s === "padded") say(`hardware set "${quoted(s.raw)}" has spaces at its ends, so it matches no saved set as written.`);
    else if (s.s === "spelled") say(`hardware set "${quoted(s.raw, 24)}" matches no saved set as written (saved as "${quoted(s.savedAs, 24)}").`);
    else if (s.s === "unreadable") say(`hardware set "${quoted(s.id)}" has fields this add-on can't read; save it again.`);
  },
};

const REVERSE: Readonly<Record<string, string>> = { LH: "LHR", LHR: "LH", RH: "RHR", RHR: "RH" };

const handingMismatch: RuleDef = {
  id: RULE_IDS.handingMismatch,
  version: 1,
  pack: PACK_ID,
  severity: "warning",
  title: "Door handing doesn't match its handed hardware set",
  scope: "element",
  kinds: ["opening"],
  reads: ["element_type", "service_catalog"],
  run(ctx, el) {
    const door = doorOf(el);
    if (!door) return;
    const elements = ctx.model.elements;
    const s = resolveSet(elements, door);
    if (s.s !== "ok" || s.entry.handed === "non_handed") return;
    const want = s.entry.handed;
    const h = readHanding(elements, door);
    const name = doorName(ctx, door);
    if (h.s === "error") return emit(ctx, RULE_IDS.handingMismatch, door, `${name}: the door's handing can't be read (its handing field failed); hardware set ${s.id} is ${want}.`);
    if (h.s === "none") return emit(ctx, RULE_IDS.handingMismatch, door, `${name}: no handing on the door; hardware set ${s.id} is ${want}.`);
    const have = h.handing;
    if (have === want) return;
    if (REVERSE[have] === want) return emit(ctx, RULE_IDS.handingMismatch, door, `${name}: handing ${quoted(have)} is the reverse bevel of hardware set ${s.id} (${want}).`);
    emit(ctx, RULE_IDS.handingMismatch, door, `${name}: handing ${quoted(have)} doesn't match hardware set ${s.id} (${want}).`);
  },
};

const operationMismatch: RuleDef = {
  id: RULE_IDS.operationMismatch,
  version: 1,
  pack: PACK_ID,
  severity: "warning",
  title: "Pair hardware on a single leaf, or none on a pair",
  scope: "element",
  kinds: ["opening"],
  reads: ["element_type", "service_catalog"],
  run(ctx, el) {
    const door = doorOf(el);
    if (!door) return;
    const elements = ctx.model.elements;
    const s = resolveSet(elements, door);
    if (s.s !== "ok") return;
    const { op, leaves } = doorOperation(elements, door);
    const pair = s.entry.pairHardware;
    const name = doorName(ctx, door);
    if (leaves === "pair" && pair === "none") emit(ctx, RULE_IDS.operationMismatch, door, `${name}: pair door (${op}) but hardware set ${s.id} has no pair hardware.`);
    else if (leaves === "single" && pair !== "none") emit(ctx, RULE_IDS.operationMismatch, door, `${name}: single-leaf door (${op ?? "no operation"}) but hardware set ${s.id} has pair hardware (${pair}).`);
  },
};

export const HARDWARE_RULES: readonly RuleDef[] = [hardwareSetMissing, handingMismatch, operationMismatch];
