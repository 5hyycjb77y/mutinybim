/**
 * @jest-environment node
 *
 * The step 2 ports (MOR-1, STA-1, CLS-1) on single steps the whole-graph tests can't name: what one action does to the
 * whole state, the ASSUMEs TLC enforces, and MOR-1's supporting positive (an open power transfer loses electrical entry
 * while mechanical egress survives). Synthetic generic openings only.
 */
import { CLS1_DESIGN, cls1Spec, explore, MOR1_DESIGN, mor1Spec, MODEL_IDS, OPENING_MODELS, STA1_DESIGN, sta1Spec, type Spec, type State } from "../src";

const run = <S extends State>(spec: Spec<S>, names: readonly string[]): S => {
  let s = spec.init[0]!;
  for (const name of names) {
    const next = spec.actions.find((a) => a.name === name)!.next(s);
    if (next.length !== 1) throw new Error(`${name} is not enabled`);
    s = next[0]!;
  }
  return s;
};
const isEnabled = <S extends State>(spec: Spec<S>, s: S, name: string) => spec.actions.find((a) => a.name === name)!.next(s).length > 0;
const holds = <S extends State>(spec: Spec<S>, s: S, name: string) => spec.invariants.find((i) => i.name === name)!.holds(s);

describe("ASSUME: positive whole-number timers and Boolean switches, for every opening", () => {
  it.each(MODEL_IDS.flatMap((id) => OPENING_MODELS[id].switches.map((k) => [id, k] as const)))("%s refuses a non-Boolean %s, as TLC refuses it at ASSUME", (id, k) => {
    const m = OPENING_MODELS[id];
    for (const bad of [1, "TRUE", null]) expect(() => m.spec({ ...m.design, [k]: bad } as never)).toThrow(`${id} ASSUME fails: ${k} must be Boolean`);
  });

  it.each([...MODEL_IDS])("%s refuses a timer of 0 or 1.5 ticks", (id) => {
    const m = OPENING_MODELS[id];
    for (const bad of [0, 1.5]) expect(() => m.spec({ ...m.design, ExitUnlock: bad })).toThrow(/ExitUnlock must be a whole number/);
  });
});

// Regression for the P9 review's F1 mutant: FireOn and FireOff named the other way round kept every count green, so
// only TLC's graph caught it. This catches it in one step, without the graph.
describe("the fire event names keep their transitions, for every opening", () => {
  it.each([...MODEL_IDS])("%s: FireOn sets only the alarm, and FireOff puts the state back", (id) => {
    const model = OPENING_MODELS[id];
    const spec = model.spec(model.design);
    const initial = spec.init[0]!;
    expect(run(spec, ["FireOn"])).toEqual({ ...initial, fire: true });
    expect(run(spec, ["FireOn", "FireOff"])).toEqual(initial);
  });
});

describe("MOR-1: EU mortise through an EPT", () => {
  it("an inside exit with the RX on the exit-request input asks the controller and raises no alarm; HonourExit then unlocks the outside lever", () => {
    const spec = mor1Spec(MOR1_DESIGN);
    const opened = run(spec, ["InsideOpen"]);
    expect(opened).toEqual({ ...spec.init[0]!, lever: "inside", doorOpen: true, exitReq: "inside" });
    const honoured = run(spec, ["InsideOpen", "HonourExit"]);
    expect([honoured.strikeLeft, honoured.cause, holds(spec, honoured, "EntryCommandDelivered")]).toEqual([4, "inside", true]);
  });

  it("with the RX on another input, the same exit sends no request and raises the forced-door alarm", () => {
    const spec = mor1Spec({ ...MOR1_DESIGN, WrongRexInput: true }, { invariants: ["NoFalseForcedDoorAlarm"], properties: [] });
    const opened = run(spec, ["InsideOpen"]);
    expect([opened.exitReq, opened.forcedAlarm, holds(spec, opened, "NoFalseForcedDoorAlarm")]).toEqual(["none", true, false]);
  });

  it("an open EPT conductor while a card holds the relay leaves the outside lever locked: the shortest break of EntryCommandDelivered is card, then the break", () => {
    const x = explore(mor1Spec({ ...MOR1_DESIGN, AllowEPTBreak: true }, { invariants: ["EntryCommandDelivered"], properties: [] }), { stopAtFirstViolation: true });
    expect(x.violations.map((v) => [v.property, v.trace.map((t) => t.action)])).toEqual([["EntryCommandDelivered", [null, "Card", "EPTBreak"]]]);
  });

  it("supporting positive: with the EPT free to open, every reachable state still has free egress, fire egress and a locked outside lever on power loss", () => {
    const spec = mor1Spec({ ...MOR1_DESIGN, AllowEPTBreak: true }, { invariants: ["FreeEgress", "FireEgress", "FailSecureOnPowerLoss"], properties: [] });
    const x = explore(spec);
    expect([x.complete, x.violations, x.distinct]).toEqual([true, [], 376]);
    // The break is really reachable, and the inside lever opens through it.
    const broken = x.states.filter((s) => s.broken && !s.doorOpen);
    expect(broken.length).toBeGreaterThan(0);
    expect(broken.every((s) => isEnabled(spec, s, "InsideOpen"))).toBe(true);
  });
});

describe("STA-1: EL stair door with fire re-entry", () => {
  it("at rest the stair side is locked; a fire alarm cuts the lock's final feed and unlocks it", () => {
    const spec = sta1Spec(STA1_DESIGN);
    const init = spec.init[0]!;
    expect(isEnabled(spec, init, "StairSideOpen")).toBe(false);
    const fire = run(spec, ["FireOn"]);
    expect([isEnabled(spec, fire, "StairSideOpen"), holds(spec, fire, "FireReentry"), holds(spec, fire, "NoFireLatchRetraction")]).toEqual([true, true, true]);
  });

  it("loss of power unlocks the stair side too (fail-safe)", () => {
    const spec = sta1Spec(STA1_DESIGN);
    expect(isEnabled(spec, run(spec, ["PowerLoss"]), "StairSideOpen")).toBe(true);
  });

  it("with the fire relay on the wrong side, the feed stays live in a fire alarm and the stair side stays locked", () => {
    const spec = sta1Spec({ ...STA1_DESIGN, FireWrongSide: true });
    const fire = run(spec, ["FireOn"]);
    expect([isEnabled(spec, fire, "StairSideOpen"), holds(spec, fire, "FireReentry")]).toEqual([false, false]);
  });

  it("the inside lever is free in every state, so an inside exit is always possible from a closed door", () => {
    const spec = sta1Spec(STA1_DESIGN, { invariants: ["FreeEgress"], properties: [] });
    const x = explore(spec);
    expect([x.complete, x.violations]).toEqual([true, []]);
  });
});

describe("CLS-1: classroom lockdown", () => {
  it("lockdown cancels a running card grant (relays drop, the cause stays) and holds the outside lever locked", () => {
    const spec = cls1Spec(CLS1_DESIGN);
    const granted = run(spec, ["Card"]);
    expect(isEnabled(spec, granted, "OutsideOpen")).toBe(true);
    const locked = run(spec, ["Card", "InsideLock"]);
    expect(locked).toEqual({ ...granted, strikeLeft: 0, entryLeft: 0, exitReq: "none", cause: "card", lockdown: true, commandOutstanding: true });
    expect([isEnabled(spec, locked, "OutsideOpen"), isEnabled(spec, locked, "Card"), isEnabled(spec, locked, "InsideOpen")]).toEqual([false, false, true]);
  });

  it("only an authorised reset ends the lockdown; a power cycle keeps it", () => {
    const spec = cls1Spec(CLS1_DESIGN);
    const cycled = run(spec, ["InsideLock", "PowerLoss", "PowerReturn"]);
    expect([cycled.lockdown, cycled.commandOutstanding]).toEqual([true, true]);
    const reset = run(spec, ["InsideLock", "AuthReset"]);
    expect([reset.lockdown, reset.commandOutstanding, isEnabled(spec, reset, "Card")]).toEqual([false, false, true]);
  });

  it("an RX that only monitors records the exit but sends no request", () => {
    const spec = cls1Spec(CLS1_DESIGN);
    const opened = run(spec, ["InsideOpen"]);
    expect([opened.exitObserved, opened.exitReq]).toEqual([true, "none"]);
  });
});
