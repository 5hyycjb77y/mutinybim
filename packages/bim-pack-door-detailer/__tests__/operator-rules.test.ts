/**
 * @jest-environment node
 *
 * The step 5 openings through the rules, on made-up doors: D-1 in a made-up wall, hardware set HW-1 (Openings) and its
 * detailing (this add-on).
 * - ELR-2: an exit device with electric latch retraction (fail-secure) through a power transfer. The push bar is the
 *   exit, the device's own switch only signals (other_input), a card retracts the latch for its grant time.
 * - ELR-1: a low-energy operator on an ELR exit device. The inside plate reaches the controller's exit-request input and
 *   the sequencer, the outside plate the sequencer through the entry permit, and the latch monitor gates ACTUATE.
 * - LE-1: a low-energy operator and a fail-secure strike, each on its own supply, plates wired as ELR-1's.
 *
 * Per opening, as for the earlier openings: the design wiring is clean (LE-1: its qualification warning only); each
 * fault a field can reach is named with its shortest steps by the rule that owns it (operator_against_latch for a motor
 * against a held latch, egress_model for the rest); each fault's constants are its TLC case's, with TLC's witness
 * length; and a set or detailing the opening can't be read as is model_not_checked with the reason, P13's three
 * refusals included. Synthetic generic openings only; nothing here describes a real door, product or place.
 */
import { runPackLint, withPackSet } from "@permitzip/bim-pack";
import type { ModelState } from "@permitzip/bim-kernel";
import { checkDoor, DETAILING_SCHEMA, ELR1_DESIGN, ELR2_DESIGN, LE1_DESIGN, MAX_LE1_STRIKE_TICKS, MAX_TICKS, OPENING_IDS, qualificationViolations, RULE_IDS, type ModelConstants } from "../src";
import { loadCases, openingDir } from "./helpers/formal";
import { apply, detailerSet, door, emptyModel, level, refusal, saveDetailing, saveSet, setValues, wall, withElement } from "./helpers/model";

const set = detailerSet();
const OURS = new Set<string>(Object.values(RULE_IDS));
const E = RULE_IDS.egressModel;
const N = RULE_IDS.modelNotChecked;
const O = RULE_IDS.operatorAgainstLatch;
const Q = RULE_IDS.qualification;

type Step5 = "ELR-2" | "ELR-1" | "LE-1";
type Fields = Record<string, unknown>;
interface Build {
  readonly set?: Record<string, string | undefined>;
  readonly detailing?: Fields;
  readonly values?: Record<string, unknown>;
  readonly detailId?: string;
}

/** Each opening's design wiring: the Openings set and the detailing that make design.cfg's constants. */
const DESIGN: Readonly<Record<Step5, { readonly set: Record<string, string>; readonly detailing: Fields }>> = {
  // Panic hardware with electric latch retraction (the set's fail-secure lock), its own switch on a monitoring input.
  "ELR-2": { set: { latching: "panic_hardware" }, detailing: { opening: "ELR-2", exitSwitchInput: "other_input", outsidePlate: "none" } },
  // The same exit device under a low-energy operator; plates through the controller and the sequencer.
  "ELR-1": { set: { latching: "panic_hardware", closingDevice: "operator" }, detailing: { opening: "ELR-1", exitSwitchInput: "exit_request_input", outsidePlate: "entry_permit" } },
  // A latch held by a fail-secure strike, under a low-energy operator; plates wired as ELR-1's.
  "LE-1": { set: { closingDevice: "operator" }, detailing: { opening: "LE-1", exitSwitchInput: "exit_request_input", outsidePlate: "entry_permit" } },
};

function model(id: Step5, { set: s = {}, detailing = {}, values = {}, detailId = "HW-1" }: Build = {}): ModelState {
  return apply(set, emptyModel(`door-detailer-${id}`), [
    level,
    wall("W-1", 0),
    door("D-1", "W-1", values),
    saveSet("HW-1", { ...DESIGN[id].set, ...s }),
    saveDetailing(detailId, { ...DESIGN[id].detailing, ...detailing }),
    setValues(["D-1"], { "openings.hardware_set": "HW-1" }),
  ]);
}

const ours = (m: ModelState) => runPackLint(m, set).filter((f) => OURS.has(f.rule));
const findings = (m: ModelState) => ours(m).map((f) => [f.rule, f.message]);
const checked = (m: ModelState) => withPackSet(set, () => checkDoor(m.elements, m.elements["D-1"]!));
const verdictOf = (m: ModelState) => {
  const c = checked(m);
  if (c.s !== "checked") throw new Error(`expected a checked door, got ${JSON.stringify(c)}`);
  return c.verdict;
};
const notChecked = (reason: string) => [[N, `D-1: modelled opening not checked: ${reason} (set HW-1).`]];
/** A TLC case's constants, read from its cfg in formal/openings/<id>/. */
const tlc = (id: Step5, short: string) => loadCases(openingDir(id)).find((c) => c.short === short)!.cfg.constants;
/** A TLC case's expected first violation and witness length, from cases.json. */
const witness = (id: Step5, short: string) => {
  const c = loadCases(openingDir(id)).find((k) => k.short === short)!;
  return [c.expected.name, c.expected.witnessStates];
};

describe("ELR-2 through the rules", () => {
  it("as designed, no finding, with its defaults left out or written in", () => {
    expect(ours(model("ELR-2"))).toEqual([]);
    const explicit: Fields = { powerTransfer: "ept", fireRelayCuts: "lock_power", mechanicalDogging: "none", retractionTicks: 2, strikeTimeTicks: 8, entryWindowTicks: 4, exitUnlockTicks: 8 };
    expect(ours(model("ELR-2", { detailing: explicit }))).toEqual([]);
  });

  it("the rules explore design.cfg's constants with the power transfer intact: 158 states, every design check holding", () => {
    const v = verdictOf(model("ELR-2"));
    expect([v.opening, v.constants, v.distinct, v.violations]).toEqual(["ELR-2", ELR2_DESIGN, 158, []]);
  });

  it.each([
    ["fire relay on the controller's input", { detailing: { fireRelayCuts: "controller_input" } }, "D-1: ELR-2 model fails FireRelatches (latch stays retracted in a fire alarm) in 4 steps: card, fire alarm, 0.5 s passes, 0.5 s passes; set HW-1."],
    ["key dogging", { detailing: { mechanicalDogging: "key_dogging" } }, "D-1: ELR-2 model fails SecureAtRest (latch retracted at rest) in 1 step: dogged by key; set HW-1 (+2 more)."],
    ["outside contact on the exit-request input", { detailing: { outsidePlate: "exit_request_input" } }, "D-1: ELR-2 model fails NoUnauthorizedRetraction (latch retracted without a card or the schedule) in 4 steps: outside contact closes, controller retracts latch,…"],
    ["a 0.5 s card grant", { detailing: { strikeTimeTicks: 1 } }, "D-1: ELR-2 model fails RequestServedByBound (a card doesn't retract the latch in time) in 5 steps: card, 0.5 s passes, 0.5 s passes, 0.5 s passes, 0.5 s passes…"],
    ["a 1 s card grant", { detailing: { strikeTimeTicks: 2 } }, "D-1: ELR-2 model fails RequestServedByBound (a card doesn't retract the latch in time) in 5 steps: card, 0.5 s passes, 0.5 s passes, 0.5 s passes, 0.5 s passes…"],
    ["an added lock needing several operations", { set: { mechanicalLock: "several_operations" } }, "D-1: ELR-2 model fails FreeEgress (the push bar doesn't open the door from inside) in its starting state; set HW-1."],
  ] as const)("%s: an egress_model error with its shortest steps", (_, build, message) => {
    const out = ours(model("ELR-2", build as Build));
    expect(out.map((f) => [f.rule, f.severity, f.message])).toEqual([[E, "error", message]]);
  });

  it("each fault's constants are its TLC case's (one switch or the grant changed from design.cfg), and its first violation is the case's, with TLC's witness length", () => {
    const cases: [Build, string][] = [
      [{ detailing: { fireRelayCuts: "controller_input" } }, "fire-bypass"],
      [{ detailing: { outsidePlate: "exit_request_input" } }, "outside-wired-to-rex"],
      [{ detailing: { strikeTimeTicks: 1 } }, "retraction-exceeds-grant"],
    ];
    for (const [build, short] of cases) {
      const v = verdictOf(model("ELR-2", build));
      expect([short, v.constants, [v.violations[0]!.property, v.violations[0]!.trace.length]]).toEqual([short, tlc("ELR-2", short), witness("ELR-2", short)]);
    }
  });

  it("key dogging is mechanically-dogged's constants; TLC's case checks FireRelatches alone, the rules every design check, so SecureAtRest comes first and FireRelatches follows at TLC's length", () => {
    const v = verdictOf(model("ELR-2", { detailing: { mechanicalDogging: "key_dogging" } }));
    expect(v.constants).toEqual(tlc("ELR-2", "mechanically-dogged"));
    expect(v.violations.map((k) => [k.property, k.trace.length])).toEqual([["SecureAtRest", 2], ["FireRelatches", 3], ["PowerLossRelatches", 3]]);
    expect(witness("ELR-2", "mechanically-dogged")).toEqual(["FireRelatches", 3]);
  });

  it("an added lock is ExtraDeadbolt (ELR-2 has no committed case for it): the push bar no longer frees the door, in the starting state", () => {
    const v = verdictOf(model("ELR-2", { set: { mechanicalLock: "several_operations" } }));
    expect([v.constants, v.violations.map((k) => [k.property, k.trace.length])]).toEqual([{ ...ELR2_DESIGN, ExtraDeadbolt: true }, [["FreeEgress", 1]]]);
  });

  it("a card grant of 1.5 s or more serves a card; the longest stroke the field allows (4 ticks) still passes every check, NewStrokeStartsAtZero included", () => {
    expect(ours(model("ELR-2", { detailing: { strikeTimeTicks: 3 } }))).toEqual([]);
    const v = verdictOf(model("ELR-2", { detailing: { retractionTicks: 4 } }));
    expect([v.constants, v.distinct, v.violations]).toEqual([{ ...ELR2_DESIGN, RetractionTicks: 4 }, 252, []]);
  });
});

describe("ELR-1 through the rules", () => {
  it("as designed, no finding, with its defaults left out or written in", () => {
    expect(ours(model("ELR-1"))).toEqual([]);
    const explicit: Fields = {
      powerTransfer: "ept", fireRelayCuts: "lock_power", sequencerWait: "release_signal", actuateGate: "release_in_series", retractionMonitor: "full_retraction",
      retractionTicks: 2, strikeTimeTicks: 14, entryWindowTicks: 6, exitUnlockTicks: 14,
    };
    expect(ours(model("ELR-1", { detailing: explicit }))).toEqual([]);
  });

  it("the rules explore design.cfg's constants with the transfer intact and the lock supply lost at rest only: 4,652 states, every design check holding", () => {
    const v = verdictOf(model("ELR-1"));
    expect([v.opening, v.constants, v.distinct, v.violations]).toEqual(["ELR-1", ELR1_DESIGN, 4652, []]);
  });

  it.each([
    ["an early latch monitor on a 2 s stroke", { detailing: { retractionMonitor: "early_signal", retractionTicks: 4 } }, [[O, "D-1: ELR-1 model fails NoMotorAgainstHeldLatch (operator opens against a held latch) in 4 steps: card, outside plate, 0.5 s, 0.5 s; set HW-1."]]],
    ["a timer-or-release wait with ACTUATE bypassing the monitor", { detailing: { sequencerWait: "timer_or_release", actuateGate: "bypassed" } }, [[O, "D-1: ELR-1 model fails NoMotorAgainstHeldLatch (operator opens against a held latch) in 3 steps: card, outside plate, 0.5 s; set HW-1."]]],
    ["ACTUATE bypassing the monitor", { detailing: { actuateGate: "bypassed" } }, [[O, "D-1: ELR-1 model fails NoMotorAgainstHeldLatch (operator opens against a held latch) in 6 steps: lock supply off, inside plate, push bar used, 0.5 s, bar let g…"]]],
    ["a timer-or-release wait", { detailing: { sequencerWait: "timer_or_release" } }, [[E, "D-1: ELR-1 model fails RequestServedByBound (a plate press doesn't open the door in time) in 10 steps: card, outside plate, 0.5 s, 0.5 s, 0.5 s, 0.5 s, 0.5 s, …"]]],
    ["the sequencer's own gate", { detailing: { sequencerWait: "own_gate" } }, [[E, "D-1: ELR-1 model fails RequestServedByBound (a plate press doesn't open the door in time) in 10 steps: card, outside plate, 0.5 s, 0.5 s, 0.5 s, 0.5 s, 0.5 s, …"]]],
    ["1.5 s holds", { detailing: { strikeTimeTicks: 3, entryWindowTicks: 3, exitUnlockTicks: 3 } }, [[E, "D-1: ELR-1 model fails RequestServedByBound (a plate press doesn't open the door in time) in 10 steps: card, outside plate, 0.5 s, 0.5 s, 0.5 s, 0.5 s, 0.5 s, …"], [O, "D-1: ELR-1 model fails NoMotorAgainstHeldLatch (operator opens against a held latch) in 7 steps: card, outside plate, 0.5 s, push bar used, 0.5 s, bar let go, …"]]],
    ["fire relay on the controller's input", { detailing: { fireRelayCuts: "controller_input" } }, [[E, "D-1: ELR-1 model fails FireCancelsRetraction (latch retraction stays on in a fire alarm) in 2 steps: card, fire alarm; set HW-1 (+1 more)."]]],
    ["an added lock needing several operations", { set: { mechanicalLock: "several_operations" } }, [[E, "D-1: ELR-1 model fails FreeEgress (the push bar doesn't open the door from inside) in its starting state; set HW-1."]]],
  ] as const)("%s: named by the rule that owns it, with its shortest steps", (_, build, expected) => {
    const out = ours(model("ELR-1", build as Build));
    expect(out.map((f) => f.severity)).toEqual(expected.map(() => "error"));
    expect(out.map((f) => [f.rule, f.message])).toEqual(expected);
  });

  it("each fault with a committed case has that case's constants, and its first violation is the case's, with TLC's witness length", () => {
    const cases: [Build, string][] = [
      [{ detailing: { retractionMonitor: "early_signal", retractionTicks: 4 } }, "early-monitor"],
      [{ detailing: { sequencerWait: "timer_or_release", actuateGate: "bypassed" } }, "timer-before-retraction"],
      [{ detailing: { strikeTimeTicks: 3, entryWindowTicks: 3, exitUnlockTicks: 3 } }, "hold-shorter-than-clearance"],
      [{ detailing: { fireRelayCuts: "controller_input" } }, "fire-bypassed"],
      [{ set: { mechanicalLock: "several_operations" } }, "extra-deadbolt"],
    ];
    for (const [build, short] of cases) {
      const v = verdictOf(model("ELR-1", build));
      expect([short, v.constants, [v.violations[0]!.property, v.violations[0]!.trace.length]]).toEqual([short, tlc("ELR-1", short), witness("ELR-1", short)]);
    }
  });

  it("the single-field changes without a case of their own map to one switch each", () => {
    const cases: [Fields, Partial<typeof ELR1_DESIGN>][] = [
      [{ actuateGate: "bypassed" }, { BypassGate: true }],
      [{ sequencerWait: "timer_or_release" }, { TimerOrConfirm: true }],
      [{ sequencerWait: "own_gate" }, { NativeGate: true }],
      [{ retractionMonitor: "early_signal" }, { EarlyMonitor: true }],
    ];
    for (const [detailing, changed] of cases) expect(verdictOf(model("ELR-1", { detailing })).constants).toEqual({ ...ELR1_DESIGN, ...changed });
  });

  it("an early latch monitor shows only on a stroke longer than the operator's delay: on the default 1 s stroke it passes (4,195 states)", () => {
    const m = model("ELR-1", { detailing: { retractionMonitor: "early_signal" } });
    expect(ours(m)).toEqual([]);
    const v = verdictOf(m);
    expect([v.distinct, v.violations]).toEqual([4195, []]);
  });
});

const LE1_QUALIFICATION = "D-1: LE-1 qualification finding, not a setting fault: fails NoMotorAgainstHeldLatchAcrossPowerStates (strike relocks under the operator) in 5 steps: card, outs…";

describe("LE-1 through the rules", () => {
  it("as designed, no setting fault: the only finding is the qualification warning, with its defaults left out or written in", () => {
    expect(ours(model("LE-1")).map((f) => [f.rule, f.severity, f.message])).toEqual([[Q, "warning", LE1_QUALIFICATION]]);
    const explicit: Fields = { sequencerWait: "release_signal", actuateGate: "release_in_series", fireInputTo: "operator", entryWindowTicks: 20, exitUnlockTicks: 8 };
    expect(findings(model("LE-1", { detailing: explicit }))).toEqual([[Q, LE1_QUALIFICATION]]);
  });

  it("the rules explore design.cfg's constants with every exit request kept: 4,299 states, every design check holding", () => {
    const v = verdictOf(model("LE-1"));
    expect([v.opening, v.constants, v.distinct, v.violations]).toEqual(["LE-1", LE1_DESIGN, 4299, []]);
  });

  it("the qualification is mid-cycle-power-loss's: a lock-supply loss mid-cycle relocks the strike under the operator, at TLC's witness length; all-power-exit holds", () => {
    const v = qualificationViolations("LE-1", LE1_DESIGN as unknown as ModelConstants);
    expect(v.map((k) => [k.property, k.trace.length])).toEqual([witness("LE-1", "mid-cycle-power-loss")]);
    expect(v[0]!.trace.map((s) => s.action).includes("SecPowerLoss")).toBe(true);
    expect(witness("LE-1", "all-power-exit")).toEqual([undefined, undefined]);
  });

  it.each([
    ["ACTUATE not gated by the release", { actuateGate: "bypassed" }, [[O, "D-1: LE-1 model fails NoMotorStartWhileLocked (operator starts while the strike is locked) in 5 steps: card, outside plate, 0.5 s, lock supply off, 0.5 s; set …"], [Q, "D-1: LE-1 qualification finding, not a setting fault: fails NoMotorAgainstHeldLatchAcrossPowerStates (strike relocks under the operator) in 5 steps: card, outs…"]]],
    ["a 5 s card hold", { strikeTimeTicks: 10 }, [[O, "D-1: LE-1 model fails NoMotorAgainstLockedStrike (operator opens against a locked strike) in 12 steps: card, 0.5 s, 0.5 s, 0.5 s, 0.5 s, 0.5 s, 0.5 s, 0.5 s, o…"], [Q, "D-1: LE-1 qualification finding, not a setting fault: fails NoMotorAgainstHeldLatchAcrossPowerStates (strike relocks under the operator) in 5 steps: card, outs…"]]],
    ["a 1 s exit unlock", { exitUnlockTicks: 2 }, [[O, "D-1: LE-1 model fails NoMotorAgainstLockedStrike (operator opens against a locked strike) in 4 steps: inside plate, controller releases strike, 0.5 s, 0.5 s; s…"], [Q, "D-1: LE-1 qualification finding, not a setting fault: fails NoMotorAgainstHeldLatchAcrossPowerStates (strike relocks under the operator) in 4 steps: inside pla…"]]],
    ["the outside plate on the exit-request input", { outsidePlate: "exit_request_input" }, [[E, "D-1: LE-1 model fails NoReleaseFromOutsideWithoutCard (strike released from outside without a card) in 2 steps: outside plate, controller releases strike; set …"], [Q, "D-1: LE-1 qualification finding, not a setting fault: fails NoMotorAgainstHeldLatchAcrossPowerStates (strike relocks under the operator) in 5 steps: inside pla…"]]],
    ["the fire input on the sequencer", { fireInputTo: "sequencer" }, [[E, "D-1: LE-1 model fails NoPoweredOpenDuringFire (operator opens during a fire alarm) in 2 steps: card, fire alarm; set HW-1."], [O, "D-1: LE-1 model fails NoMotorAgainstLockedStrike (operator opens against a locked strike) in 13 steps: inside plate, controller releases strike, operator suppl…"], [Q, "D-1: LE-1 qualification finding, not a setting fault: fails NoMotorAgainstHeldLatchAcrossPowerStates (strike relocks under the operator) in 3 steps: card, fire…"]]],
    ["the sequencer's own gate", { sequencerWait: "own_gate" }, [[O, "D-1: LE-1 model fails NoMotorAgainstLockedStrike (operator opens against a locked strike) in 13 steps: inside plate, controller releases strike, door opened by…"], [Q, "D-1: LE-1 qualification finding, not a setting fault: fails NoMotorAgainstHeldLatchAcrossPowerStates (strike relocks under the operator) in 5 steps: card, outs…"]]],
  ] as const)("%s: named by the rule that owns it, with its shortest steps, beside the qualification", (_, detailing, expected) => {
    const out = ours(model("LE-1", { detailing }));
    expect(out.map((f) => f.severity)).toEqual(expected.map(([r]) => (r === Q ? "warning" : "error")));
    expect(out.map((f) => [f.rule, f.message])).toEqual(expected);
  });

  it.each([
    ["an edge wait", { sequencerWait: "edge" }, "D-1: LE-1 qualification finding, not a setting fault: fails NoMotorAgainstHeldLatchAcrossPowerStates (strike relocks under the operator) in 4 steps: inside pla…"],
    ["a timer-or-release wait", { sequencerWait: "timer_or_release" }, "D-1: LE-1 qualification finding, not a setting fault: fails NoMotorAgainstHeldLatchAcrossPowerStates (strike relocks under the operator) in 4 steps: card, outs…"],
    ["an acknowledged wait", { sequencerWait: "acknowledged" }, "D-1: LE-1 qualification finding, not a setting fault: fails NoMotorAgainstHeldLatchAcrossPowerStates (strike relocks under the operator) in 5 steps: card, outs…"],
  ] as const)("the competing design %s passes every design check: the qualification only", (_, detailing, message) => {
    expect(findings(model("LE-1", { detailing }))).toEqual([[Q, message]]);
  });

  it("each detailing change has its TLC case's constants (one switch or one timer from design.cfg); each failing one's first violation is the case's, with TLC's witness length", () => {
    const cases: [Fields, string][] = [
      [{ actuateGate: "bypassed" }, "ungated-actuate"],
      [{ strikeTimeTicks: 10 }, "short-entry-hold"],
      [{ exitUnlockTicks: 2 }, "short-exit-hold"],
      [{ outsidePlate: "exit_request_input" }, "outside-to-rex"],
      [{ fireInputTo: "sequencer" }, "fire-to-sequencer"],
      [{ sequencerWait: "own_gate" }, "native-gate"],
      [{ sequencerWait: "edge" }, "edge-wait"],
      [{ sequencerWait: "timer_or_release" }, "timer-or-confirm"],
      [{ sequencerWait: "acknowledged" }, "ack-wait"],
    ];
    for (const [detailing, short] of cases) {
      const v = verdictOf(model("LE-1", { detailing }));
      const [name, length] = witness("LE-1", short);
      const first = v.violations[0];
      expect([short, v.constants, first ? [first.property, first.trace.length] : [undefined, undefined]]).toEqual([short, tlc("LE-1", short), [name, length]]);
    }
  });

  it("the strike must outlast the operator's cycle: an explicit 30-tick hold (the design's) passes, as do 23 and 40; 22 still fails, a true operator_against_latch error", () => {
    for (const hold of [23, 30, 40]) {
      const m = model("LE-1", { detailing: { strikeTimeTicks: hold } });
      expect([hold, verdictOf(m).violations]).toEqual([hold, []]);
      expect(findings(m)).toEqual([[Q, LE1_QUALIFICATION]]);
    }
    const short = model("LE-1", { detailing: { strikeTimeTicks: 22 } });
    expect(verdictOf(short).violations.map((k) => [k.property, k.trace.length])).toEqual([["NoMotorAgainstLockedStrike", 25]]);
    expect(ours(short).map((f) => [f.rule, f.severity])).toEqual([[O, "error"], [Q, "warning"]]);
  });

  it("the record takes LE-1's strike hold up to 40 ticks; 41 is refused by the schema, and so is 21 on every other timer and every other opening's strike time", () => {
    const le1 = { type: "door_detailer.detailing", id: "HW-2", ...DESIGN["LE-1"].detailing };
    expect(DETAILING_SCHEMA.safeParse({ ...le1, strikeTimeTicks: MAX_LE1_STRIKE_TICKS }).success).toBe(true);
    const over = DETAILING_SCHEMA.safeParse({ ...le1, strikeTimeTicks: MAX_LE1_STRIKE_TICKS + 1 });
    expect([MAX_LE1_STRIKE_TICKS, over.success, over.error?.issues.map((i) => i.path.join("."))]).toEqual([40, false, ["strikeTimeTicks"]]);
    expect(refusal(set, model("LE-1"), saveDetailing("HW-2", { ...DESIGN["LE-1"].detailing, strikeTimeTicks: 41 }))).not.toBeNull();
    expect(refusal(set, model("LE-1"), saveDetailing("HW-2", { ...DESIGN["LE-1"].detailing, strikeTimeTicks: 30 }))).toBeNull();
    for (const f of ["entryWindowTicks", "exitUnlockTicks"]) {
      expect([f, DETAILING_SCHEMA.safeParse({ ...le1, [f]: MAX_TICKS }).success, DETAILING_SCHEMA.safeParse({ ...le1, [f]: MAX_TICKS + 1 }).success]).toEqual([f, true, false]);
    }
    for (const opening of OPENING_IDS.filter((id) => id !== "LE-1")) {
      const entry = { type: "door_detailer.detailing", id: "HW-2", opening, exitSwitchInput: "exit_request_input", outsidePlate: "none" };
      expect([opening, DETAILING_SCHEMA.safeParse({ ...entry, strikeTimeTicks: MAX_TICKS }).success]).toEqual([opening, true]);
      const at21 = DETAILING_SCHEMA.safeParse({ ...entry, strikeTimeTicks: MAX_TICKS + 1 });
      expect([opening, at21.success, at21.error?.issues.map((i) => [i.path.join("."), i.message])]).toEqual([opening, false, [["strikeTimeTicks", `${opening} takes a strikeTimeTicks of 1 to 20; only LE-1's goes to 40`]]]);
    }
    expect(refusal(set, model("ELR-1"), saveDetailing("HW-2", { ...DESIGN["ELR-1"].detailing, strikeTimeTicks: 21 }))).not.toBeNull();
  });
});

describe("the step 5 openings: a set or detailing they don't model is model_not_checked, with the reason", () => {
  const noLock = { electrifiedLock: "none", egressSide: undefined };
  it.each([
    ["ELR-2", "no electrified lock", { set: noLock }, "the set has no electrified lock for the exit device's latch retraction"],
    ["ELR-2", "a fail-safe lock", { set: { electrifiedLock: "fail_safe" } }, "ELR-2 models electric latch retraction, which relatches with power off (fail-secure); the set's lock is fail-safe"],
    ["ELR-2", "a latch that isn't an exit device", { set: { latching: "positive_latch" } }, "ELR-2 models an exit device; the set's latching isn't panic or fire exit hardware"],
    ["ELR-2", "a held egress side", { set: { egressSide: "held_when_locked" } }, "the push bar always opens the door from inside; the set says its egress side is held"],
    ["ELR-2", "a powered operator", { set: { closingDevice: "operator" } }, "a powered operator isn't part of ELR-2"],
    ["ELR-2", "the switch on the exit-request input", { detailing: { exitSwitchInput: "exit_request_input" } }, "ELR-2 models the exit device's own switch on a monitoring input (other_input) only"],
    ["ELR-2", "the switch in lock power", { detailing: { exitSwitchInput: "lock_power" } }, "ELR-2 models the inside switch on a controller input, not in the lock's power"],
    ["ELR-2", "an entry-permit plate", { detailing: { outsidePlate: "entry_permit" } }, "ELR-2 has no sequencer for an entry-permit plate"],
    ["ELR-2", "no power transfer", { detailing: { powerTransfer: "none" } }, "an exit device in the leaf needs a power transfer, and the detailing has none"],
    ["ELR-2", "a fire relay on the main supply only", { detailing: { fireRelayCuts: "main_supply_only" } }, "ELR-2 models one supply for the exit device, so its fire relay can't cut the main supply only"],
    ["ELR-2", "a sequencer wait", { detailing: { sequencerWait: "edge" } }, "the detailing's sequencerWait doesn't apply to ELR-2"],
    ["ELR-2", "an ACTUATE gate", { detailing: { actuateGate: "bypassed" } }, "the detailing's actuateGate doesn't apply to ELR-2"],
    ["ELR-2", "a latch monitor", { detailing: { retractionMonitor: "early_signal" } }, "the detailing's retractionMonitor doesn't apply to ELR-2"],
    ["ELR-2", "an operator fire input", { detailing: { fireInputTo: "sequencer" } }, "the detailing's fireInputTo doesn't apply to ELR-2"],
    ["ELR-1", "no electrified lock", { set: noLock }, "the set has no electrified lock for the exit device's latch retraction"],
    ["ELR-1", "a fail-safe lock", { set: { electrifiedLock: "fail_safe" } }, "ELR-1 models electric latch retraction, which relatches with power off (fail-secure); the set's lock is fail-safe"],
    ["ELR-1", "a latch that isn't an exit device", { set: { latching: "positive_latch" } }, "ELR-1 models an exit device; the set's latching isn't panic or fire exit hardware"],
    ["ELR-1", "a held egress side", { set: { egressSide: "held_when_locked" } }, "the push bar always opens the door from inside; the set says its egress side is held"],
    ["ELR-1", "no operator", { set: { closingDevice: "closer" } }, "ELR-1 models a low-energy operator on the exit device; the set has no operator"],
    ["ELR-1", "the inside plate on a monitoring input", { detailing: { exitSwitchInput: "other_input" } }, "ELR-1 models the inside plate on the controller's exit-request input (and the sequencer) only"],
    ["ELR-1", "no outside plate", { detailing: { outsidePlate: "none" } }, "ELR-1 models the outside plate through the controller's entry permit to the sequencer only"],
    ["ELR-1", "the outside plate on the exit-request input", { detailing: { outsidePlate: "exit_request_input" } }, "ELR-1 models the outside plate through the controller's entry permit to the sequencer only"],
    ["ELR-1", "no power transfer", { detailing: { powerTransfer: "none" } }, "an exit device in the leaf needs a power transfer, and the detailing has none"],
    ["ELR-1", "a fire relay on the main supply only", { detailing: { fireRelayCuts: "main_supply_only" } }, "ELR-1 models one supply for the exit device, so its fire relay can't cut the main supply only"],
    ["ELR-1", "an edge wait", { detailing: { sequencerWait: "edge" } }, "ELR-1's sequencer waits for the latch monitor, a timer or its own gate, not an edge or acknowledgement"],
    ["ELR-1", "an acknowledged wait", { detailing: { sequencerWait: "acknowledged" } }, "ELR-1's sequencer waits for the latch monitor, a timer or its own gate, not an edge or acknowledgement"],
    ["ELR-1", "key dogging", { detailing: { mechanicalDogging: "key_dogging" } }, "the detailing's mechanicalDogging doesn't apply to ELR-1"],
    ["ELR-1", "an operator fire input", { detailing: { fireInputTo: "operator" } }, "the detailing's fireInputTo doesn't apply to ELR-1"],
    ["LE-1", "no electrified lock", { set: noLock }, "the set has no electrified lock for the strike"],
    ["LE-1", "a fail-safe lock", { set: { electrifiedLock: "fail_safe" } }, "LE-1 models a fail-secure strike; the set's lock is fail-safe"],
    ["LE-1", "no latch", { set: { latching: "none" } }, "the set has no latch for the strike to hold"],
    ["LE-1", "a held egress side", { set: { egressSide: "held_when_locked" } }, "LE-1 assumes a free exit by hand (the strike holds the outside only); the set says its egress side is held"],
    ["LE-1", "no operator", { set: { closingDevice: "closer" } }, "LE-1 models a low-energy operator; the set has no operator"],
    ["LE-1", "a lock needing several operations", { set: { mechanicalLock: "several_operations" } }, "LE-1 assumes a free exit by hand; the set's lock isn't"],
    ["LE-1", "a lock needing a key, tool or knowledge", { set: { mechanicalLock: "key_tool_or_knowledge" } }, "LE-1 assumes a free exit by hand; the set's lock isn't"],
    ["LE-1", "the inside plate on a monitoring input", { detailing: { exitSwitchInput: "other_input" } }, "LE-1 models the inside plate on the controller's exit-request input (and the sequencer) only"],
    ["LE-1", "no outside plate", { detailing: { outsidePlate: "none" } }, "LE-1 models an outside plate, through the entry permit (or miswired to the exit-request input)"],
    ["LE-1", "a power transfer", { detailing: { powerTransfer: "ept" } }, "the detailing's powerTransfer doesn't apply to LE-1"],
    ["LE-1", "a fire relay", { detailing: { fireRelayCuts: "lock_power" } }, "the detailing's fireRelayCuts doesn't apply to LE-1"],
    ["LE-1", "a retraction stroke", { detailing: { retractionTicks: 2 } }, "the detailing's retractionTicks doesn't apply to LE-1"],
    ["LE-1", "a latch monitor", { detailing: { retractionMonitor: "full_retraction" } }, "the detailing's retractionMonitor doesn't apply to LE-1"],
    ["LE-1", "key dogging", { detailing: { mechanicalDogging: "none" } }, "the detailing's mechanicalDogging doesn't apply to LE-1"],
  ] as const)("%s: %s", (id, _, build, reason) => {
    expect(findings(model(id, build as Build))).toEqual(notChecked(reason));
  });

  it.each(["ELR-2", "ELR-1", "LE-1"] as const)("%s: a pair is not checked, it models one leaf", (id) => {
    expect(findings(model(id, { values: { "architecture.door_operation": "DOUBLE_DOOR_DOUBLE_SWING" } }))).toEqual(notChecked(`the door is a pair; ${id} models one leaf`));
  });
});

describe("P13 on the step 5 openings: the same three mapping refusals as the earlier openings", () => {
  it.each(["ELR-2", "ELR-1", "LE-1"] as const)("%s F1: a separate one-operation mechanical lock isn't erased", (id) => {
    expect(findings(model(id, { set: { mechanicalLock: "one_operation" } }))).toEqual(notChecked(`${id} doesn't model the set's separate mechanical lock`));
  });

  it.each(["ELR-2", "ELR-1", "LE-1"] as const)("%s F3: a detailing spelled another way than the set's id is reported, not attached", (id) => {
    const m = model(id, { detailId: "hw-1", detailing: { strikeTimeTicks: 1 } });
    expect(checked(m)).toEqual({ s: "not_checked", setId: "HW-1", reason: "its detailing is saved as hw-1, not the set's id HW-1" });
    expect(findings(m)).toEqual(notChecked("its detailing is saved as hw-1, not the set's id HW-1"));
  });

  it.each((["ELR-2", "ELR-1", "LE-1"] as const).flatMap((id) => [[id, 42], [id, false]] as const))("%s F4: a malformed stored operation %j is unreadable, not a single swing", (id, operation) => {
    const before = model(id);
    const d = before.elements["D-1"]!;
    const values = (d as unknown as { values?: Record<string, unknown> }).values;
    const malformed = withElement(before, { ...d, values: { ...values, "architecture.door_operation": operation } } as typeof d);
    expect(findings(malformed)).toEqual(notChecked("the door's stored operation can't be read"));
  });
});

describe("the earlier openings refuse the step 5 fields, so a field is never silently ignored", () => {
  const plain = { set: { electrifiedLock: "fail_secure", egressSide: "free" } };
  it.each([
    ["STR-1", { ...plain, detailing: { opening: "STR-1", outsidePlate: "entry_permit" } }, "STR-1 has no sequencer for an entry-permit plate"],
    ["STR-1", { ...plain, detailing: { opening: "STR-1", sequencerWait: "release_signal" } }, "the detailing's sequencerWait doesn't apply to STR-1"],
    ["MOR-1", { ...plain, detailing: { opening: "MOR-1", outsidePlate: "entry_permit" } }, "MOR-1 has no outside plate"],
    ["MOR-1", { ...plain, detailing: { opening: "MOR-1", retractionTicks: 2 } }, "the detailing's retractionTicks doesn't apply to MOR-1"],
    ["CLS-1", { ...plain, detailing: { opening: "CLS-1", exitSwitchInput: "other_input", actuateGate: "release_in_series" } }, "the detailing's actuateGate doesn't apply to CLS-1"],
    ["MAG-1", { set: { electrifiedLock: "fail_safe", egressSide: "held_when_locked", latching: "none" }, detailing: { opening: "MAG-1", exitSwitchInput: "lock_power", fireInputTo: "operator" } }, "the detailing's fireInputTo doesn't apply to MAG-1"],
    ["DLY-1", { set: { electrifiedLock: "fail_safe", egressSide: "held_when_locked" }, detailing: { opening: "DLY-1", exitSwitchInput: "other_input", mechanicalDogging: "none" } }, "the detailing's mechanicalDogging doesn't apply to DLY-1"],
  ] as const)("%s: %j", (_, build, reason) => {
    const m = apply(set, emptyModel("door-detailer-step5-fields"), [
      level,
      wall("W-1", 0),
      door("D-1", "W-1"),
      saveSet("HW-1", build.set),
      saveDetailing("HW-1", build.detailing),
      setValues(["D-1"], { "openings.hardware_set": "HW-1" }),
    ]);
    expect(findings(m)).toEqual(notChecked(reason));
  });
});

describe("the record refuses values outside the step 5 lists and ranges; the rules refuse the rest", () => {
  it("bad values are refused at save", () => {
    const m = model("ELR-1");
    const base = DESIGN["ELR-1"].detailing;
    for (const bad of [
      { sequencerWait: "forever" }, { actuateGate: "parallel" }, { retractionMonitor: "late_signal" }, { mechanicalDogging: "hex_key" }, { fireInputTo: "lock" },
      { outsidePlate: "entry" }, { retractionTicks: 0 }, { retractionTicks: 5 }, { retractionTicks: 1.5 },
    ]) {
      expect([bad, refusal(set, m, saveDetailing("HW-2", { ...base, ...bad }))]).not.toEqual([bad, null]);
    }
    expect(refusal(set, m, saveDetailing("HW-2", { ...base, retractionTicks: 1 }))).toBeNull();
    expect(refusal(set, m, saveDetailing("HW-2", { ...base, retractionTicks: 4 }))).toBeNull();
  });
});
