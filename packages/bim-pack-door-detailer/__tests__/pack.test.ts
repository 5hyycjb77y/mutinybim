/** @jest-environment node */
import { PackSet } from "@permitzip/bim-pack";
import { OPENINGS_PACK, PACK_VERSION as OPENINGS_VERSION } from "bim-pack-openings";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ALL_RULE_IDS, DLY1_DESIGN, DOOR_DETAILER_PACK, DOOR_DETAILER_RULES, ELR1_DESIGN, ELR2_DESIGN, explore, LE1_DESIGN, MAG1_DESIGN, modelVerdict, OPENING_MODELS, PACK_ID, PACK_VERSION, RULE_IDS, type ModelId } from "../src";

describe("the Door detailer pack", () => {
  it("declares that it needs Openings ^0.2.0, and the Openings in this repo satisfies it", () => {
    expect(DOOR_DETAILER_PACK.manifest.requires).toEqual([{ id: "openings", range: "^0.2.0" }]);
    expect(OPENINGS_VERSION).toMatch(/^0\.2\.\d+$/);
  });

  it("installs beside Openings", () => {
    expect(() => PackSet.create([OPENINGS_PACK, DOOR_DETAILER_PACK])).not.toThrow();
  });

  it("its manifest and package.json carry one version", () => {
    const pkg = JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf8")) as { version: string };
    expect([DOOR_DETAILER_PACK.manifest.id, DOOR_DETAILER_PACK.manifest.version, pkg.version]).toEqual([PACK_ID, PACK_VERSION, PACK_VERSION]);
  });

  it("every rule is the pack's, element-scoped on openings, and reads the catalog", () => {
    // model_not_checked also lints the detailing records themselves, for a detailing that names no saved set (P13 F2).
    expect(DOOR_DETAILER_RULES.map((r) => [r.id, r.pack, r.scope, r.kinds, r.reads])).toEqual(
      ALL_RULE_IDS.map((id) => [id, PACK_ID, "element", id === RULE_IDS.modelNotChecked ? ["opening", "service_catalog"] : ["opening"], ["element_type", "service_catalog"]]),
    );
  });

  it.each(["STR-1", "MOR-1", "STA-1", "CLS-1"] as const)("a verdict costs little: %s at its largest timers stays far under the explorer's budget", (id) => {
    const { design, timerLimits } = OPENING_MODELS[id];
    expect(timerLimits).toEqual({ StrikeTime: 20, EntryWindow: 20, ExitUnlock: 20 });
    const big = modelVerdict(id, { ...design, ...timerLimits });
    expect(big.distinct).toBeLessThan(10_000);
    const t0 = performance.now();
    modelVerdict(id, { ...design, StrikeTime: 19, EntryWindow: 17, ExitUnlock: 13 });
    expect(performance.now() - t0).toBeLessThan(500);
  });

  /** The fastest of three runs, in ms: one slow run on a busy machine is load, not the model's cost. */
  const fastest = (f: () => void) => Math.min(...[0, 1, 2].map(() => {
    const t0 = performance.now();
    f();
    return performance.now() - t0;
  }));

  it("MAG-1 as designed: all 35,184 states explored and every design check made in under 1 s (the inventory's target)", () => {
    const m = OPENING_MODELS["MAG-1"];
    const x = explore(m.spec(m.design), { maxStates: m.maxStates });
    expect([m.design, x.complete, x.distinct, x.violations]).toEqual([MAG1_DESIGN, true, 35_184, []]);
    expect(fastest(() => explore(m.spec(m.design), { maxStates: m.maxStates }))).toBeLessThan(1_000);
  });

  it("MAG-1 at the largest timers the mapping passes (grant 4, sensor 4, button 60): 79,104 states, under its 100,000 budget and 2 s", () => {
    const m = OPENING_MODELS["MAG-1"];
    expect([m.timerLimits, m.maxStates]).toEqual([{ GrantTicks: 4, RexTicks: 4, PushTicks: 60 }, 100_000]);
    const big = modelVerdict("MAG-1", { ...m.design, ...m.timerLimits });
    expect([big.distinct, big.violations]).toEqual([79_104, []]);
    expect(fastest(() => explore(m.spec({ ...m.design, ...m.timerLimits }), { maxStates: m.maxStates }))).toBeLessThan(2_000);
  });

  it("DLY-1 as designed: 276 states, every design check made, well inside one edit's lint budget; its largest settings (nuisance 6, total 60) give 508 states", () => {
    const m = OPENING_MODELS["DLY-1"];
    expect([m.design, m.timerLimits, m.maxStates]).toEqual([DLY1_DESIGN, { NuisanceTicks: 6, ReleaseTicks: 60, RequiredTicks: 30, AllowedNuisanceTicks: 4 }, 10_000]);
    const x = explore(m.spec(m.design), { maxStates: m.maxStates });
    expect([x.complete, x.distinct, x.violations]).toEqual([true, 276, []]);
    expect(fastest(() => explore(m.spec(m.design), { maxStates: m.maxStates }))).toBeLessThan(50);
    expect(modelVerdict("DLY-1", { ...m.design, ...m.timerLimits }).distinct).toBe(508);
  });

  // The step 5 openings at the largest settings the mapping passes, in the switch and wait-mode combination with the
  // most states (worked out by sweeping every combination the mapping can produce): each under its budget.
  const BIG: readonly (readonly [ModelId, object, Readonly<Record<string, boolean>>, number, number])[] = [
    ["ELR-2", ELR2_DESIGN, { MechanicalDogAllowed: true, WrongRexInput: true }, 22_696, 50_000],
    ["LE-1", LE1_DESIGN, { NativeGate: true, ActuateGated: false, FireOnCX: true, MiswireOutsideToExit: true }, 32_616, 100_000],
    ["ELR-1", ELR1_DESIGN, { NativeGate: true, BypassGate: true }, 49_655, 100_000],
  ];
  it.each(BIG)("%s at its largest timers and its biggest switch setting: the state count is under its budget", (id, design, switches, distinct, budget) => {
    const m = OPENING_MODELS[id];
    expect([m.design, m.maxStates]).toEqual([design, budget]);
    const x = explore(m.spec({ ...m.design, ...m.timerLimits, ...switches }, { invariants: [], properties: [] }), { maxStates: m.maxStates });
    expect([x.complete, x.distinct]).toEqual([true, distinct]);
  });

  // LE-1's card hold goes to 40 ticks, but its state count falls as the hold grows past the exit hold (a sweep of every
  // hold from 1 to 40 at those switches: 70,886 at each hold up to 20, 66,952 at 21, 32,616 at 40). The worst case is
  // a hold of 20 or less, which the record took before; it stays under the budget.
  it("LE-1's worst case is a card hold of 20 ticks or less, not its largest (40): 70,886 states at 20, 66,952 at 21, under its budget", () => {
    const m = OPENING_MODELS["LE-1"];
    expect(m.timerLimits.StrikeTime).toBe(40);
    const big = { NativeGate: true, ActuateGated: false, FireOnCX: true, MiswireOutsideToExit: true };
    const at = (hold: number) => explore(m.spec({ ...m.design, ...m.timerLimits, ...big, StrikeTime: hold }, { invariants: [], properties: [] }), { maxStates: m.maxStates });
    expect([20, 21].map((hold) => at(hold)).map((x) => [x.complete, x.distinct])).toEqual([[true, 70_886], [true, 66_952]]);
  });

  it.each([["ELR-2", 158], ["LE-1", 4_299], ["ELR-1", 4_652]] as const)("%s as designed: %i states, every design check holding, inside one edit's lint budget", (id, distinct) => {
    const m = OPENING_MODELS[id];
    const x = explore(m.spec(m.design), { maxStates: m.maxStates });
    expect([x.complete, x.distinct, x.violations]).toEqual([true, distinct, []]);
    expect(fastest(() => explore(m.spec(m.design), { maxStates: m.maxStates }))).toBeLessThan(1_000);
  });
});
