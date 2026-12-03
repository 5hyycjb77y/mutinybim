/** @jest-environment node */
// Batch 7: egress-side locks that aren't electrified. Made-up sets only; no product is named.
import { withPackSet } from "@permitzip/bim-pack";
import { catalogEntryOf, evaluateFormSchedule, type FormScheduleDefinition } from "@permitzip/bim-kernel";
import { HARDWARE_SET_FORM, MECHANICAL_LOCKS } from "../src";
import { apply, emptyModel, level, openingsSet, refusal, saveSet } from "./helpers/model";

const set = openingsSet();
const base = apply(set, emptyModel("openings-mechanical-lock"), [level]);
const stored = (m: ReturnType<typeof apply>, id: string) => withPackSet(set, () => catalogEntryOf(m.elements, "openings.hardware_set", id));

describe("the mechanical-lock field on a hardware set", () => {
  it("says how the egress side opens once the lock is locked", () => {
    expect(MECHANICAL_LOCKS).toEqual(["none", "one_operation", "several_operations", "key_tool_or_knowledge"]);
  });

  it.each(MECHANICAL_LOCKS.map((v) => [v]))("saves %s", (v) => {
    expect(stored(apply(set, base, [saveSet("HW-1", { mechanicalLock: v })]), "HW-1")?.mechanicalLock).toBe(v);
  });

  it("a set saved without it still reads, as having no such lock", () => {
    expect(stored(apply(set, base, [saveSet("HW-1")]), "HW-1")?.mechanicalLock).toBeUndefined();
  });

  it("sits beside an electrified lock without changing it", () => {
    const e = stored(apply(set, base, [saveSet("HW-1", { electrifiedLock: "fail_secure", egressSide: "free", mechanicalLock: "several_operations" })]), "HW-1");
    expect([e?.electrifiedLock, e?.egressSide, e?.mechanicalLock]).toEqual(["fail_secure", "free", "several_operations"]);
  });

  it("has no fail state: a fail state can be recorded only on an electrified lock (case c)", () => {
    for (const failState of ["fail_safe", "fail_secure"]) expect(refusal(set, base, saveSet("HW-1", { mechanicalLock: failState }))).not.toBeNull();
  });
});

describe("the hardware-set form", () => {
  it("shows the mechanical lock last, with 'none' for a set saved without it", () => {
    const m = apply(set, base, [saveSet("HW-1"), saveSet("HW-2", { mechanicalLock: "key_tool_or_knowledge" })]);
    const def: FormScheduleDefinition = { kind: HARDWARE_SET_FORM.kind, template: HARDWARE_SET_FORM.template! };
    const form = withPackSet(set, () => evaluateFormSchedule(m, def));
    expect(form.problem).toBeNull();
    expect(form.grid.rows.map((r) => r.slice(-1))).toEqual([["none"], ["key_tool_or_knowledge"]]);
  });
});
