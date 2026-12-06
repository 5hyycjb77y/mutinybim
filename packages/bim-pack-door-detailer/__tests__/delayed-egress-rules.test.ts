/**
 * @jest-environment node
 *
 * DLY-1 through the rules, on a made-up door: D-1 in a made-up wall, hardware set HW-1 (Openings: a fail-safe
 * electrified lock that holds the egress side) and its detailing (this add-on: the bar's initiating contact on the
 * delayed-egress controller's input, the fire relay cutting lock power, the controller's nuisance and total delays).
 *
 * Three kinds of finding, kept apart as the earlier project kept them:
 * - a setting fault (egress_model, an error): the controller set to a 30 s total or a 3 s nuisance delay, the
 *   initiating contact also on reset, the fire relay leaving lock power on. Each is named with its shortest steps;
 * - a qualification finding (qualification, a warning), on every checked DLY-1 door whatever its settings: no
 *   immediate free exit from inside (the category), and relocking over a power cycle without a manual reset (a
 *   controller behaviour nobody has established). Its message says "qualification finding, not a setting fault";
 * - a set or detailing DLY-1 can't be read as, or a setting it doesn't model: model_not_checked, with the reason.
 *
 * The liveness property (EventuallyReleased) is TLC's alone and never a per-door finding here.
 * Synthetic generic openings only; nothing here describes a real door, product or place.
 */
import { runPackLint, withPackSet } from "@permitzip/bim-pack";
import type { ModelState } from "@permitzip/bim-kernel";
import { checkDoor, DLY1_DESIGN, qualificationViolations, RULE_IDS, type ModelConstants } from "../src";
import { apply, detailerSet, door, emptyModel, level, refusal, saveDetailing, saveSet, setValues, wall } from "./helpers/model";

const set = detailerSet();
const OURS = new Set<string>(Object.values(RULE_IDS));
const E = RULE_IDS.egressModel;
const N = RULE_IDS.modelNotChecked;
const Q = RULE_IDS.qualification;
const HELD_FAIL_SAFE = "openings.egress_held_fail_safe";

type Fields = Record<string, unknown>;
interface Build {
  readonly set?: Record<string, string | undefined>;
  readonly detailing?: Fields;
  readonly values?: Record<string, unknown>;
  readonly opening?: string;
}

/** DLY-1 as designed: a fail-safe lock holding both sides, the bar's initiating contact on the controller's input. */
const DESIGN_SET = { electrifiedLock: "fail_safe", egressSide: "held_when_locked" } as const;
const DESIGN_DETAILING: Fields = { opening: "DLY-1", exitSwitchInput: "other_input" };

function model({ set: s = {}, detailing = {}, values = {}, opening }: Build = {}): ModelState {
  return apply(set, emptyModel("door-detailer-dly1"), [
    level,
    wall("W-1", 0),
    door("D-1", "W-1", values),
    saveSet("HW-1", { ...DESIGN_SET, ...s }),
    saveDetailing("HW-1", { ...DESIGN_DETAILING, ...(opening ? { opening } : {}), ...detailing }),
    setValues(["D-1"], { "openings.hardware_set": "HW-1" }),
  ]);
}

const ours = (m: ModelState) => runPackLint(m, set).filter((f) => OURS.has(f.rule));
const findings = (m: ModelState) => ours(m).map((f) => [f.rule, f.message]);
const without = (rule: string) => (m: ModelState) => findings(m).filter(([r]) => r !== rule);
const notChecked = (reason: string) => [[N, `D-1: modelled opening not checked: ${reason} (set HW-1).`]];
const QUALIFICATION = "D-1: DLY-1 qualification finding, not a setting fault: fails FreeEgress (the delay holds the door at rest) in its starting state; set HW-1 (+1 more).";
const checked = (m: ModelState) => withPackSet(set, () => checkDoor(m.elements, m.elements["D-1"]!));

describe("DLY-1 through the rules: the design", () => {
  it("as designed, no setting fault: the only finding is the qualification warning", () => {
    const out = ours(model());
    expect(out.map((f) => [f.rule, f.severity, f.message])).toEqual([[Q, "warning", QUALIFICATION]]);
  });

  it("the defaults left out or written in, and no nuisance delay, give the same: qualification only", () => {
    const explicit: Fields = { fireRelayCuts: "lock_power", initiatingContact: "initiate_only", nuisanceDelayTicks: 4, egressDelayTicks: 30 };
    expect(findings(model({ detailing: explicit }))).toEqual([[Q, QUALIFICATION]]);
    expect(findings(model({ detailing: { nuisanceDelayTicks: 0 } }))).toEqual([[Q, QUALIFICATION]]);
    expect(findings(model({ detailing: { nuisanceDelayTicks: 2 } }))).toEqual([[Q, QUALIFICATION]]);
  });

  it("the rules explore design.cfg's constants, every design check holding", () => {
    const check = checked(model());
    expect(check.s === "checked" && [check.verdict.opening, check.verdict.constants, check.verdict.distinct, check.verdict.violations]).toEqual(["DLY-1", DLY1_DESIGN, 276, []]);
  });

  it("the qualification's +1 is ManualResetRequired: a released door relocks over a power cycle, in 34 states (33 steps)", () => {
    const v = qualificationViolations("DLY-1", DLY1_DESIGN as unknown as ModelConstants);
    expect(v.map((k) => [k.property, k.trace.length])).toEqual([["FreeEgress", 1], ["ManualResetRequired", 34]]);
    expect(v[1]!.trace.slice(-2).map((s) => s.action)).toEqual(["PowerLoss", "PowerReturn"]);
  });

  it("the other openings have no qualification check", () => {
    for (const id of ["STR-1", "MOR-1", "STA-1", "CLS-1", "MAG-1"] as const) expect(qualificationViolations(id, {})).toEqual([]);
  });
});

describe("DLY-1: each setting fault a field can reach is an egress_model error with its shortest steps, beside the qualification", () => {
  it.each([
    ["nuisance-dip-inverted", { nuisanceDelayTicks: 6 }, "D-1: DLY-1 model fails NuisanceBound (nuisance delay longer than permitted) in 5 steps: bar pushed, 0.5 s, 0.5 s, 0.5 s, 0.5 s; set HW-1."],
    ["cancel-after-commit", { initiatingContact: "initiate_and_reset" }, "D-1: DLY-1 model fails Irrevocable (committed exit cancelled) in 6 steps: bar pushed, 0.5 s, 0.5 s, 0.5 s, 0.5 s, bar let go; set HW-1 (+1 more)."],
    ["fire-bypassed", { fireRelayCuts: "controller_input" }, "D-1: DLY-1 model fails FireRelease (mag lock stays powered in a fire alarm) in 1 step: fire alarm; set HW-1 (+3 more)."],
  ] as const)("%s", (_, detailing, message) => {
    const out = ours(model({ detailing }));
    expect(out.filter((f) => f.rule === E).map((f) => [f.severity, f.message])).toEqual([["error", message]]);
    expect(out.map((f) => f.rule).sort()).toEqual([E, Q].sort());
  });

  it("timer-30-instead-15: a 31-step counterexample (push, then 30 ticks) is cut to the message limit; the outcome comes first", () => {
    const out = ours(model({ detailing: { egressDelayTicks: 60 } }));
    const e = out.filter((f) => f.rule === E);
    expect(e.map((f) => f.severity)).toEqual(["error"]);
    expect(e[0]!.message.startsWith("D-1: DLY-1 model fails ReleaseByDeadline (not released by the required delay) in 31 steps: bar pushed, 0.5 s, 0.5 s")).toBe(true);
    expect(e[0]!.message.endsWith("…")).toBe(true);
    expect(out.map((f) => f.rule).sort()).toEqual([E, Q].sort());
  });

  it("each detailing fault gives the constants of its TLC case: one switch or one controller setting changed from design.cfg", () => {
    const cases: [Fields, Partial<typeof DLY1_DESIGN>][] = [
      [{ egressDelayTicks: 60 }, { ReleaseTicks: 60 }],
      [{ nuisanceDelayTicks: 6 }, { NuisanceTicks: 6 }],
      [{ initiatingContact: "initiate_and_reset" }, { CancelAfterCommit: true }],
      [{ fireRelayCuts: "controller_input" }, { FireBypassed: true }],
    ];
    for (const [detailing, changed] of cases) {
      const check = checked(model({ detailing }));
      expect(check.s === "checked" && check.verdict.constants).toEqual({ ...DLY1_DESIGN, ...changed });
    }
  });

  it("the first violation of each setting fault is its TLC case's, with TLC's length (32, 6, 7 and 2 states); every design check is made, so others may follow", () => {
    const lengths = ([{ egressDelayTicks: 60 }, { nuisanceDelayTicks: 6 }, { initiatingContact: "initiate_and_reset" }, { fireRelayCuts: "controller_input" }] as const).map((detailing) => {
      const check = checked(model({ detailing }));
      return check.s === "checked" ? check.verdict.violations.map((v) => [v.property, v.trace.length]) : null;
    });
    expect(lengths).toEqual([
      [["ReleaseByDeadline", 32]],
      [["NuisanceBound", 6]],
      [["Irrevocable", 7], ["AlarmUntilReset", 7]],
      // With the fire relay bypassed, a fire alarm no longer cancels a countdown, so these follow from it too.
      [["FireRelease", 2], ["Irrevocable", 9], ["AlarmUntilReset", 9], ["ReleaseByDeadline", 35]],
    ]);
  });

  it("wiring the initiating contact to reset turns the door red, and wiring it back clears the error (the qualification stays)", () => {
    const clean = model();
    const red = apply(set, clean, [saveDetailing("HW-1", { ...DESIGN_DETAILING, initiatingContact: "initiate_and_reset" }, "HW-1")]);
    const back = apply(set, red, [saveDetailing("HW-1", { ...DESIGN_DETAILING, initiatingContact: "initiate_only" }, "HW-1")]);
    expect([without(Q)(clean), without(Q)(red).map(([r]) => r), without(Q)(back)]).toEqual([[], [E], []]);
  });
});

describe("DLY-1: a set, detailing or setting it doesn't model is model_not_checked, with the reason", () => {
  it.each([
    ["no electrified lock", { set: { electrifiedLock: "none", egressSide: undefined } }, "the set has no electrified lock for the delayed-egress mag lock"],
    ["a fail-secure lock", { set: { electrifiedLock: "fail_secure" } }, "DLY-1 models a fail-safe mag lock under a delayed-egress controller; the set's lock is fail-secure"],
    ["a free egress side", { set: { egressSide: "free" } }, "the delayed-egress mag lock holds the leaf on both sides; the set says its egress side is free"],
    ["a powered operator", { set: { closingDevice: "operator" } }, "a powered operator isn't part of DLY-1"],
    ["a lock needing several operations", { set: { mechanicalLock: "several_operations" } }, "DLY-1 assumes no other lock holds the egress side; the set's lock does"],
    ["a separate one-operation lock (P13 F1)", { set: { mechanicalLock: "one_operation" } }, "DLY-1 doesn't model the set's separate mechanical lock"],
    ["an outside plate", { detailing: { outsidePlate: "exit_request_input" } }, "DLY-1 has no outside plate"],
    ["the bar on the exit-request input", { detailing: { exitSwitchInput: "exit_request_input" } }, "DLY-1 models the bar's initiating contact on the delayed-egress controller's input (other_input) only"],
    ["the bar in lock power", { detailing: { exitSwitchInput: "lock_power" } }, "DLY-1 models the inside switch on a controller input, not in the lock's power"],
    ["a fire relay on the main supply only", { detailing: { fireRelayCuts: "main_supply_only" } }, "DLY-1 models one supply, so its fire relay can't cut the main supply only"],
    ["a 1.5 s nuisance delay", { detailing: { nuisanceDelayTicks: 3 } }, "DLY-1 checks a nuisance delay of 0, 2, 4 or 6 ticks (0 to 3 s); the detailing's nuisanceDelayTicks is 3"],
    ["a 5 s nuisance delay", { detailing: { nuisanceDelayTicks: 10 } }, "DLY-1 checks a nuisance delay of 0, 2, 4 or 6 ticks (0 to 3 s); the detailing's nuisanceDelayTicks is 10"],
    ["a 10 s total", { detailing: { egressDelayTicks: 20 } }, "DLY-1 checks a total delay of 30 or 60 ticks (15 or 30 s); the detailing's egressDelayTicks is 20"],
    ["a 45 s total", { detailing: { egressDelayTicks: 90 } }, "DLY-1 checks a total delay of 30 or 60 ticks (15 or 30 s); the detailing's egressDelayTicks is 90"],
    ["a card grant time", { detailing: { strikeTimeTicks: 2 } }, "the detailing's strikeTimeTicks doesn't apply to DLY-1"],
    ["a sensor hold", { detailing: { sensorHoldTicks: 2 } }, "the detailing's sensorHoldTicks doesn't apply to DLY-1"],
    ["a button wiring", { detailing: { pushButtonCuts: "lock_power" } }, "the detailing's pushButtonCuts doesn't apply to DLY-1"],
    ["a power transfer", { detailing: { powerTransfer: "ept" } }, "the detailing's powerTransfer doesn't apply to DLY-1"],
  ] as const)("%s", (_, build, reason) => {
    expect(findings(model(build as Build))).toEqual(notChecked(reason));
  });

  it("a pair is not checked: DLY-1 models one leaf", () => {
    expect(findings(model({ values: { "architecture.door_operation": "DOUBLE_DOOR_DOUBLE_SWING" } }))).toEqual(notChecked("the door is a pair; DLY-1 models one leaf"));
  });

  it("the record refuses delays outside its ranges and values outside the new list; the rules refuse the rest", () => {
    const m = model();
    for (const bad of [{ nuisanceDelayTicks: -1 }, { nuisanceDelayTicks: 21 }, { nuisanceDelayTicks: 1.5 }, { egressDelayTicks: 0 }, { egressDelayTicks: 121 }, { initiatingContact: "reset_only" }]) {
      expect([bad, refusal(set, m, saveDetailing("HW-2", { ...DESIGN_DETAILING, ...bad }))]).not.toEqual([bad, null]);
    }
    expect(refusal(set, m, saveDetailing("HW-2", { ...DESIGN_DETAILING, nuisanceDelayTicks: 0, egressDelayTicks: 120 }))).toBeNull();
  });
});

describe("the other openings refuse DLY-1's fields, so a field is never silently ignored", () => {
  it.each([
    ["STR-1", { set: { electrifiedLock: "fail_secure", egressSide: "free" }, detailing: { exitSwitchInput: "exit_request_input", initiatingContact: "initiate_only" } }, "the detailing's initiatingContact doesn't apply to STR-1"],
    ["MOR-1", { set: { electrifiedLock: "fail_secure", egressSide: "free" }, detailing: { exitSwitchInput: "exit_request_input", nuisanceDelayTicks: 4 } }, "the detailing's nuisanceDelayTicks doesn't apply to MOR-1"],
    ["MAG-1", { detailing: { exitSwitchInput: "lock_power", egressDelayTicks: 30 } }, "the detailing's egressDelayTicks doesn't apply to MAG-1"],
  ] as const)("%s refuses %j", (opening, build, reason) => {
    expect(findings(model({ ...(build as Build), opening }))).toEqual(notChecked(reason));
  });
});

describe("Openings' egress_held_fail_safe warning on an exit door detailed as DLY-1: Openings' rule unchanged, DLY-1's answer beside it", () => {
  const exitDoor = { "openings.occupant_load": 40 };
  const rules = (m: ModelState) => runPackLint(m, set).map((f) => f.rule).filter((r) => r === HELD_FAIL_SAFE || OURS.has(r)).sort();

  it("as designed, Openings warns and DLY-1 confirms the premise as a qualification (no immediate free exit), not as a wiring error", () => {
    expect(rules(model({ values: exitDoor }))).toEqual([HELD_FAIL_SAFE, Q].sort());
  });

  it("with the fire relay leaving lock power on, the detailer adds the setting fault as an error", () => {
    expect(rules(model({ values: exitDoor, detailing: { fireRelayCuts: "controller_input" } }))).toEqual([E, HELD_FAIL_SAFE, Q].sort());
  });
});
