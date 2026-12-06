/**
 * @jest-environment node
 *
 * The step 2 to step 5 ports (MOR-1, STA-1, CLS-1, MAG-1, DLY-1, ELR-2, ELR-1, LE-1) on single steps the whole-graph
 * tests can't name: what one action does to the whole state, the ASSUMEs TLC enforces, MOR-1's supporting positive (an
 * open power transfer loses electrical entry while mechanical egress survives), MAG-1's release paths and its repeated
 * successors, DLY-1's delayed-egress controller and its elapsed-time observer, the ELR exit device's stroke
 * (NewStrokeStartsAtZero) and LE-1's repeated successors. Synthetic generic openings only.
 */
import {
  canonicalFromExploration, CLS1_DESIGN, cls1Spec, DLY1_DESIGN, dly1Spec, ELR1_DESIGN, elr1Spec, ELR2_DESIGN, elr2Spec, explore, type Dly1State, type Elr2State, LE1_DESIGN, le1Spec,
  MAG1_DESIGN, mag1Spec, MOR1_DESIGN, mor1Spec, MODEL_IDS, OPENING_MODELS, STA1_DESIGN, sta1Spec, type Mag1State, type Spec, type State,
} from "../src";

const run = <S extends State>(spec: Spec<S>, names: readonly string[]): S => {
  let s = spec.init[0]!;
  for (const name of names) {
    const next = spec.actions.find((a) => a.name === name)!.next(s);
    // MAG-1's Card and Motion give one identical copy per live supply (TLC's disjunct branches): still one state.
    if (next.length === 0) throw new Error(`${name} is not enabled`);
    if (next.some((n) => JSON.stringify(n) !== JSON.stringify(next[0]))) throw new Error(`${name} has more than one successor`);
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

  // Timers a module lets be 0: DLY-1's NuisanceTicks (no nuisance delay; its own ASSUME is tested below), and the
  // sequencer's delay and the operator's hold-open time on ELR-1 and LE-1 (tested in the step 5 block).
  const ZERO_ALLOWED: Readonly<Partial<Record<string, readonly string[]>>> = { "DLY-1": ["NuisanceTicks"], "ELR-1": ["OpDelay", "HoldOpen"], "LE-1": ["OpDelay", "HoldOpen"] };
  const timers = MODEL_IDS.flatMap((id) => Object.keys(OPENING_MODELS[id].timerLimits).filter((k) => !(ZERO_ALLOWED[id] ?? []).includes(k)).map((k) => [id, k] as const));
  it.each(timers)("%s refuses a %s of 0 or 1.5 ticks", (id, k) => {
    const m = OPENING_MODELS[id];
    for (const bad of [0, 1.5]) expect(() => m.spec({ ...m.design, [k]: bad })).toThrow(`${id} ASSUME fails: ${k} must be a whole number of ticks above 0`);
  });

  it("DLY-1: NuisanceTicks is one of 0, 2, 4 or 6 (the controller's choices) and below ReleaseTicks, as DelayedEgress's ASSUME says", () => {
    for (const ok of [0, 2, 4, 6]) expect(() => dly1Spec({ ...DLY1_DESIGN, NuisanceTicks: ok })).not.toThrow();
    for (const bad of [1, 3, 8, 1.5, -2]) expect(() => dly1Spec({ ...DLY1_DESIGN, NuisanceTicks: bad })).toThrow("DLY-1 ASSUME fails: NuisanceTicks must be 0, 2, 4 or 6");
    expect(() => dly1Spec({ ...DLY1_DESIGN, ReleaseTicks: 4 })).toThrow("DLY-1 ASSUME fails: NuisanceTicks must be less than ReleaseTicks");
  });

  it("each opening's timer limits name exactly its timer constants (every design constant that isn't a switch)", () => {
    for (const id of MODEL_IDS) {
      const m = OPENING_MODELS[id];
      expect([id, Object.keys(m.timerLimits).sort()]).toEqual([id, Object.keys(m.design).filter((k) => !m.switches.includes(k)).sort()]);
    }
  });
});

// Regression for the P9 review's F1 mutant: FireOn and FireOff named the other way round kept every count green, so
// only TLC's graph caught it. This catches it in one step, without the graph.
describe("the fire event names keep their transitions, for every opening", () => {
  // MAG-1's fire relay latches: FireOn also trips the latch, FireOff leaves it, and only FireReset clears it.
  const LATCHED: Readonly<Partial<Record<string, Readonly<Record<string, boolean>>>>> = { "MAG-1": { fireLatch: true }, "DLY-1": { fireLatch: true } };
  it.each([...MODEL_IDS])("%s: FireOn sets only the alarm (and a latch), and FireOff puts the state back (but a latch)", (id) => {
    const model = OPENING_MODELS[id];
    const spec = model.spec(model.design);
    const initial = spec.init[0]!;
    const latch = LATCHED[id] ?? {};
    expect(run(spec, ["FireOn"])).toEqual({ ...initial, fire: true, ...latch });
    expect(run(spec, ["FireOn", "FireOff"])).toEqual({ ...initial, ...latch });
  });

  it("MAG-1: FireReset clears the latch only once the alarm has cleared", () => {
    const spec = mag1Spec(MAG1_DESIGN);
    expect(isEnabled(spec, run(spec, ["FireOn"]), "FireReset")).toBe(false);
    expect(run(spec, ["FireOn", "FireOff", "FireReset"])).toEqual(spec.init[0]);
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

describe("MAG-1: fail-safe mag lock with a PIR exit sensor, a timed exit button and a latching fire relay", () => {
  const design = mag1Spec(MAG1_DESIGN);
  const released = (s: Mag1State, spec: Spec<Mag1State> = design) => isEnabled(spec, s, "ManualOpen") || !s.doorClosed;

  it("at rest the lock holds; a detection, a press, a card, a fire alarm or loss of both supplies releases it", () => {
    const init = design.init[0]!;
    expect([released(init), holds(design, init, "SecureAtRest")]).toEqual([false, true]);
    for (const path of [["Motion"], ["PressExit"], ["Card"], ["FireOn"], ["MainLoss", "BatteryLoss"], ["SensorLoss"]]) {
      expect([path.join(","), released(run(design, path))]).toEqual([path.join(","), true]);
    }
    // Either supply alone keeps it locked.
    expect([released(run(design, ["MainLoss"])), released(run(design, ["BatteryLoss"]))]).toEqual([false, false]);
  });

  it("the button breaks lock power itself: from rest, ExitByButton opens the door with the button held and its timer running", () => {
    const opened = run(design, ["ExitByButton"]);
    expect(opened).toEqual({ ...design.init[0]!, buttonDown: true, buttonLeft: 60, doorClosed: false });
  });

  it("Card and Motion give one identical successor per live supply, as TLC does; every other action gives at most one", () => {
    const init = design.init[0]!;
    const next = (s: Mag1State, name: string) => design.actions.find((a) => a.name === name)!.next(s);
    expect([next(init, "Card").length, next(init, "Motion").length]).toEqual([2, 2]);
    expect(next(init, "Card")[0]).toEqual(next(init, "Card")[1]);
    const onBattery = run(design, ["MainLoss"]);
    expect([next(onBattery, "Card").length, next(onBattery, "Motion").length]).toEqual([1, 1]);
    const dark = run(design, ["MainLoss", "BatteryLoss"]);
    expect([next(dark, "Card").length, next(dark, "Motion").length]).toEqual([0, 0]);
    expect(next(run(design, ["SensorLoss"]), "Motion")).toEqual([]);
  });

  it("in a complete graph, only Card and Motion edges repeat, and each repeats exactly twice (both supplies on)", () => {
    const x = explore(mag1Spec({ ...MAG1_DESIGN, GrantTicks: 4, RexTicks: 3, PushTicks: 6 }, { invariants: [], properties: [] }));
    const { graph, repeated, occurrences } = canonicalFromExploration(x);
    const actions = new Set(repeated.map(([i]) => graph.actions[graph.edges[i]![1]]));
    expect([[...actions].sort(), [...new Set(repeated.map(([, n]) => n))], occurrences - graph.edges.length]).toEqual([["Card", "Motion"], [2], repeated.length]);
  });

  it("one motion: in every reachable closed state of the design, the lock is released or one detection releases it", () => {
    const spec = mag1Spec(MAG1_DESIGN, { invariants: [], properties: [] });
    const x = explore(spec);
    const motion = spec.actions.find((a) => a.name === "Motion")!;
    const stuck = x.states.filter((s) => s.doorClosed && !released(s, spec) && !motion.next(s).some((t) => released(t, spec)));
    expect([x.distinct, stuck.length]).toEqual([35_184, 0]);
  });

  it("with the sensor on an indication input a detection no longer releases, but the button still does (FreeEgress holds)", () => {
    const spec = mag1Spec({ ...MAG1_DESIGN, RexWrongInput: true }, { invariants: ["FreeEgress"], properties: [] });
    expect(released(run(spec, ["Motion"]), spec)).toBe(false);
    const x = explore(spec);
    expect([x.complete, x.violations]).toEqual([true, []]);
  });

  it("with the button bypassed, pressing it leaves the lock powered: FreeEgress fails in the starting state", () => {
    const spec = mag1Spec({ ...MAG1_DESIGN, ButtonBypassed: true });
    const init = spec.init[0]!;
    expect([isEnabled(spec, init, "ExitByButton"), released(run(spec, ["PressExit"]), spec), holds(spec, init, "FreeEgress")]).toEqual([false, false, false]);
  });

  it("with the fire relay before the standby join, a fire alarm leaves the battery feeding the lock", () => {
    const spec = mag1Spec({ ...MAG1_DESIGN, FireWrongSide: true });
    const fire = run(spec, ["FireOn"]);
    expect([released(fire, spec), holds(spec, fire, "FireRelease"), released(run(spec, ["BatteryLoss", "FireOn"]), spec)]).toEqual([false, false, true]);
  });

  it("the fire release holds until the relay is reset, not just until the alarm clears", () => {
    expect([released(run(design, ["FireOn", "FireOff"])), released(run(design, ["FireOn", "FireOff", "FireReset"]))]).toEqual([true, false]);
  });

  it("a sensor relay set fail-secure holds the lock when the sensor loses its own power", () => {
    const spec = mag1Spec({ ...MAG1_DESIGN, RexFailSafe: false });
    const lost = run(spec, ["SensorLoss"]);
    expect([released(lost, spec), holds(spec, lost, "SensorLossRelease"), released(run(design, ["SensorLoss"]))]).toEqual([false, false, true]);
  });
});

describe("DLY-1: a fail-safe mag lock under a delayed-egress controller, with its elapsed-time observer", () => {
  const design = dly1Spec(DLY1_DESIGN, { invariants: [], properties: [] });
  const released = (s: Dly1State, spec: Spec<Dly1State> = design) => isEnabled(spec, s, "ManualOpen") || !s.doorClosed;
  const ticks = (n: number) => Array.from({ length: n }, () => "Tick");

  it("at rest the lock holds, the bar is free and nothing is owed", () => {
    const init = design.init[0]!;
    expect([released(init), init.phase, init.owed, init.age, init.releaseRecorded]).toEqual([false, "armed", false, 0, false]);
  });

  it("pushing the bar starts the nuisance delay; letting go within it cancels, with the age back at 0", () => {
    const pressed = run(design, ["Press"]);
    expect([pressed.phase, pressed.elapsed, pressed.owed, released(pressed)]).toEqual(["nuisance", 0, false, false]);
    const cancelled = run(design, ["Press", "Tick", "LetGo"]);
    expect([cancelled.phase, cancelled.elapsed, cancelled.age, cancelled.owed]).toEqual(["armed", 0, 0, false]);
  });

  it("after the nuisance delay the countdown is committed: letting go no longer cancels it, and a release is owed", () => {
    const committed = run(design, ["Press", ...ticks(4)]);
    expect([committed.phase, committed.elapsed, committed.owed, committed.age, released(committed)]).toEqual(["countdown", 4, true, 4, false]);
    const letGo = run(design, ["Press", ...ticks(4), "LetGo"]);
    expect([letGo.phase, letGo.owed, letGo.pressure]).toEqual(["countdown", true, false]);
  });

  it("at the 15 s total the controller releases and stays released; only a manual reset (door closed, bar free) relocks it", () => {
    const at = run(design, ["Press", ...ticks(29)]);
    expect([at.phase, released(at)]).toEqual(["countdown", false]);
    const free = run(design, ["Press", ...ticks(30)]);
    expect([free.phase, free.elapsed, free.age, free.releaseRecorded, released(free)]).toEqual(["released", 30, 30, true, true]);
    // Still pushed: no reset. Let go, then reset.
    expect(isEnabled(design, free, "ManualReset")).toBe(false);
    const reset = run(design, ["Press", ...ticks(30), "LetGo", "ManualReset"]);
    expect(reset).toEqual(design.init[0]);
  });

  it("the observer's age stops at RequiredTicks; time stands still for it once released", () => {
    const later = run(design, ["Press", ...ticks(35)]);
    expect([later.phase, later.elapsed, later.age]).toEqual(["released", 30, 30]);
  });

  it("no nuisance delay: one push commits at once", () => {
    const spec = dly1Spec({ ...DLY1_DESIGN, NuisanceTicks: 0 }, { invariants: [], properties: [] });
    const pressed = run(spec, ["Press"]);
    expect([pressed.phase, pressed.owed]).toEqual(["countdown", true]);
  });

  it("with the initiating contact also on reset, letting go after commitment cancels the countdown: Irrevocable fails", () => {
    const spec = dly1Spec({ ...DLY1_DESIGN, CancelAfterCommit: true }, { invariants: ["Irrevocable"], properties: [] });
    const cancelled = run(spec, ["Press", ...ticks(4), "LetGo"]);
    expect([cancelled.phase, cancelled.owed, holds(spec, cancelled, "Irrevocable")]).toEqual(["armed", true, false]);
  });

  it("loss of power releases; power back arms the controller again, so a released door relocks with no manual reset (the restart qualification)", () => {
    expect(released(run(design, ["PowerLoss"]))).toBe(true);
    const relocked = run(design, ["Press", ...ticks(30), "PowerLoss", "PowerReturn"]);
    expect([relocked.phase, relocked.releaseRecorded, relocked.owed, released(relocked)]).toEqual(["armed", true, false, false]);
    const spec = dly1Spec(DLY1_DESIGN, { invariants: ["ManualResetRequired"], properties: [] });
    expect(holds(spec, relocked, "ManualResetRequired")).toBe(false);
  });

  it("a fire alarm releases until the latching relay is reset; with the relay bypassed the lock stays powered", () => {
    expect([released(run(design, ["FireOn"])), released(run(design, ["FireOn", "FireOff"])), released(run(design, ["FireOn", "FireOff", "FireReset"]))]).toEqual([true, true, false]);
    const spec = dly1Spec({ ...DLY1_DESIGN, FireBypassed: true }, { invariants: ["FireRelease"], properties: [] });
    const fire = run(spec, ["FireOn"]);
    expect([released(fire, spec), holds(spec, fire, "FireRelease")]).toEqual([false, false]);
  });

  it("a fire alarm during the countdown cancels it and clears what is owed (the lock is released by the fire relay instead)", () => {
    const fire = run(design, ["Press", ...ticks(6), "FireOn"]);
    expect([fire.phase, fire.elapsed, fire.owed, fire.age, released(fire)]).toEqual(["armed", 0, false, 0, true]);
  });

  it("FreeEgress fails in the starting state for the category itself: the closed door can't be opened at once", () => {
    const spec = dly1Spec(DLY1_DESIGN, { invariants: ["FreeEgress"], properties: [] });
    expect([isEnabled(spec, spec.init[0]!, "ManualOpen"), holds(spec, spec.init[0]!, "FreeEgress")]).toEqual([false, false]);
  });

  it("every action gives at most one successor (no guard TLC would branch on), and Tick is always enabled (no deadlock)", () => {
    const x = explore(design);
    for (const s of x.states) {
      for (const a of design.actions) expect([a.name, a.next(s).length <= 1]).toEqual([a.name, true]);
      expect(isEnabled(design, s, "Tick")).toBe(true);
    }
    expect([x.distinct, canonicalFromExploration(x).repeated]).toEqual([276, []]);
  });
});

describe("ELR-1 and LE-1: the sequencer's delay and the operator's hold may be 0, as their ASSUMEs say; the wait modes compete", () => {
  it.each([["ELR-1", ELR1_DESIGN, elr1Spec], ["LE-1", LE1_DESIGN, le1Spec]] as const)("%s: OpDelay and HoldOpen of 0 are taken, 1.5 or -1 refused; LatchClear may not pass FullOpen", (id, design, spec) => {
    const make = spec as unknown as (c: Record<string, unknown>) => unknown;
    for (const k of ["OpDelay", "HoldOpen"]) {
      expect(() => make({ ...design, [k]: 0 })).not.toThrow();
      for (const bad of [1.5, -1]) expect(() => make({ ...design, [k]: bad })).toThrow(`${id} ASSUME fails: ${k} must be a whole number of ticks`);
    }
    expect(() => make({ ...design, LatchClear: design.FullOpen + 1 })).toThrow(`${id} ASSUME fails: LatchClear must be at most FullOpen`);
  });

  it("LE-1: at most one of the four wait modes may be on", () => {
    expect(() => le1Spec({ ...LE1_DESIGN, NativeGate: true, EdgeWait: true })).toThrow("LE-1 ASSUME fails: NativeGate, TimerOrConfirm, EdgeWait and AckWait are competing wait modes; at most one may be on");
    for (const k of ["NativeGate", "TimerOrConfirm", "EdgeWait", "AckWait"]) expect(() => le1Spec({ ...LE1_DESIGN, [k]: true })).not.toThrow();
  });
});

describe("ELR-2 and ELR-1: the ELR exit device's stroke", () => {
  const e2 = elr2Spec(ELR2_DESIGN, { invariants: [], properties: [] });
  const stroke = elr2Spec(ELR2_DESIGN, { invariants: [], properties: ["NewStrokeStartsAtZero"] });

  it("ELR-2: a card starts the stroke at 0; it advances one step a tick while the coil stays energized, up to RetractionTicks", () => {
    const card = run(e2, ["Card"]);
    expect([card.cause, card.strikeLeft, card.age, card.awaiting]).toEqual(["card", 8, 0, true]);
    expect([1, 2, 3].map((n) => run(e2, ["Card", ...Array.from({ length: n }, () => "Tick")]).age)).toEqual([1, 2, 2]);
  });

  it("ELR-2: power lost mid-stroke resets the stroke and drops the grant; after power back, a new card starts a new stroke from 0", () => {
    const lost = run(e2, ["Card", "Tick", "PowerLoss"]);
    expect([lost.age, lost.strikeLeft, lost.awaiting]).toEqual([0, 0, false]);
    expect(run(e2, ["Card", "Tick", "PowerLoss", "PowerReturn"]).age).toBe(0);
    expect(run(e2, ["Card", "Tick", "PowerLoss", "PowerReturn", "Card"]).age).toBe(0);
    expect(run(e2, ["Card", "Tick", "PowerLoss", "PowerReturn", "Card", "Tick"]).age).toBe(1);
  });

  it("NewStrokeStartsAtZero (regression): it rejects a rising coil with a stroke already under way, and holds on every step of ELR-2 and ELR-1, at the design's stroke and the longest", () => {
    const property = stroke.actionProperties.find((p) => p.name === "NewStrokeStartsAtZero")!;
    const init = stroke.init[0]!;
    const card = run(stroke, ["Card"]);
    expect([property.holds(init, card), property.holds(init, { ...card, age: 1 } as Elr2State)]).toEqual([true, false]);
    for (const spec of [
      stroke,
      elr2Spec({ ...ELR2_DESIGN, RetractionTicks: 4 }, { invariants: [], properties: ["NewStrokeStartsAtZero"] }),
      elr1Spec(ELR1_DESIGN, { invariants: [], properties: ["NewStrokeStartsAtZero"] }),
      elr1Spec({ ...ELR1_DESIGN, RetractionTicks: 4 }, { invariants: [], properties: ["NewStrokeStartsAtZero"] }),
    ] as Spec<State>[]) {
      const x = explore(spec);
      expect([x.complete, x.violations]).toEqual([true, []]);
    }
  });

  it("ELR-1: with a card and the outside plate, the sequencer waits for full retraction, then the operator opens", () => {
    const e1 = elr1Spec(ELR1_DESIGN, { invariants: [], properties: [] });
    const ticks = (n: number) => ["Card", "OutsidePlate", ...Array.from({ length: n }, () => "Tick")];
    const at = (n: number) => {
      const s = run(e1, ticks(n));
      return [s.cx, s.age, s.motor];
    };
    expect([at(0), at(2), at(3), at(4)]).toEqual([["waiting", 0, "off"], ["waiting", 2, "off"], ["delaying", 2, "off"], ["idle", 2, "opening"]]);
  });

  it.each([["ELR-2", ELR2_DESIGN, elr2Spec, 158], ["ELR-1", ELR1_DESIGN, elr1Spec, 4652]] as const)("%s: every action gives at most one successor, so its graph has no repeated edge", (_, design, spec, distinct) => {
    const s = (spec as (c: unknown, o: unknown) => Spec<State>)(design, { invariants: [], properties: [] });
    const x = explore(s);
    for (const st of x.states) for (const a of s.actions) expect([a.name, a.next(st).length <= 1]).toEqual([a.name, true]);
    expect([x.distinct, canonicalFromExploration(x).repeated]).toEqual([distinct, []]);
  });
});

describe("LE-1: the plates and the dropped request give TLC's repeated successors", () => {
  const spec = (c: Partial<typeof LE1_DESIGN> = {}) => le1Spec({ ...LE1_DESIGN, ...c }, { invariants: [], properties: [] });
  const count = (sp: ReturnType<typeof spec>, names: readonly string[], action: string) => sp.actions.find((a) => a.name === action)!.next(run(sp, names)).length;

  it("as designed, the inside plate is heard once at rest and not at all in a fire alarm; the outside plate needs a card", () => {
    const d = spec();
    expect([count(d, [], "InsidePlate"), count(d, ["FireOn"], "InsidePlate"), count(d, [], "OutsidePlate"), count(d, ["Card"], "OutsidePlate")]).toEqual([1, 0, 0, 1]);
  });

  it("with the fire input on the sequencer, the inside plate is heard twice at rest (two true disjuncts) and once in a fire alarm", () => {
    const f = spec({ FireOnCX: true });
    expect([count(f, [], "InsidePlate"), count(f, ["FireOn"], "InsidePlate")]).toEqual([2, 1]);
  });

  it("with the outside plate miswired to the exit-request input, it reaches the controller without a card, and twice with one", () => {
    const m = spec({ MiswireOutsideToExit: true });
    expect([count(m, [], "OutsidePlate"), count(m, ["Card"], "OutsidePlate")]).toEqual([1, 2]);
  });

  it("under the sequencer's own gate, the outside plate needs the operator's supply and a card (or the gate's hold)", () => {
    const n = spec({ NativeGate: true });
    expect([count(n, [], "OutsidePlate"), count(n, ["Card"], "OutsidePlate"), count(n, ["AccPowerLoss", "Card"], "OutsidePlate")]).toEqual([0, 1, 0]);
  });

  it.each([
    ["the design", {}, 4299, [], []],
    ["FireOnCX", { FireOnCX: true }, 6602, ["InsidePlate", "OutsidePlate"], [2]],
    ["MiswireOutsideToExit", { MiswireOutsideToExit: true }, 6454, ["OutsidePlate"], [2]],
    ["NativeGate", { NativeGate: true }, 9405, ["OutsidePlate"], [2]],
    ["DropExitRequests", { DropExitRequests: true }, 4509, ["DropExit"], [2]],
  ] as const)("%s: in the complete graph only the named actions repeat, each exactly twice", (_, c, distinct, actions, times) => {
    const x = explore(spec(c));
    const { graph, repeated, occurrences } = canonicalFromExploration(x);
    const named = new Set(repeated.map(([i]) => graph.actions[graph.edges[i]![1]]));
    expect([x.distinct, [...named].sort(), [...new Set(repeated.map(([, k]) => k))], occurrences - graph.edges.length]).toEqual([distinct, [...actions], [...times], repeated.length]);
  });

  it("an exit request holds the clock until the controller honours it (Tick waits), and a lock-supply loss clears it", () => {
    const d = spec();
    expect([count(d, ["InsidePlate"], "Tick"), count(d, ["InsidePlate"], "HonourExit"), count(d, ["InsidePlate", "SecPowerLoss"], "Tick")]).toEqual([0, 1, 1]);
  });
});
