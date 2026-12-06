/**
 * ELR-1 as a `Spec`: a literal port of formal/parts/ELR1Opening.tla and the parts it instantiates (Supply twice, Panel,
 * PowerTransfer, ExitDeviceELR, Sequencer, LowEnergyOperator). An accessible powered opening: a low-energy operator on
 * an exit device with electric latch retraction (ELR). The controller's strike output feeds the device through a power
 * transfer; the device's latch monitor goes to the sequencer's release wait and, in series, to the operator's ACTUATE
 * line. Lock and accessibility power are separate supplies. The push bar always opens the door mechanically. A
 * synthetic generic opening: hardware classes only.
 *
 * Each definition below names the TLA+ definition it ports. The exit device's `age` depends on the next state's
 * inputs (`Coil'`), so an action first works out every other variable, then the device's InputChanged or Tick, as
 * src/models/elr2.ts does.
 *
 * No guard here is a disjunction TLC would branch on (Panel's Drop has DropRequests FALSE; Sequencer's and the
 * operator's disjunctions sit in IF conditions, which TLC evaluates to one value), so every action gives at most one
 * successor.
 *
 * Until the step 5 TLC run lands (formal/openings/ELR-1/graph/PENDING-TLC.md), the explorer is held to the counts in
 * cases.json only; the byte-for-byte graph gate against TLC waits on that run.
 */
import { enabled, type Action, type Spec } from "../explore";
import { pickChecks, type ModelOptions, type PanelState } from "./common";
import { ageOnInputChange, ageOnTick, atRest, exitDevice, MOTOR_STATES, operatorCancel, operatorTick, pressInside, pressOutside, SEQUENCER_CANCEL, SEQUENCER_POWER_LOST, sequencer, sequencerTick, type Motor, type OperatorState, type PressedBy, type SequencerState } from "./parts";
import type { Cause, Wire } from "./str1";

/** The module's CONSTANTS. Timers count ticks of 0.5 s. */
export interface Elr1Constants {
  readonly StrikeTime: number;
  readonly EntryWindow: number;
  readonly ExitUnlock: number;
  /** The sequencer's delay before the operator command. */
  readonly OpDelay: number;
  /** The sequencer's release-wait bound. */
  readonly WaitLimit: number;
  /** The sequencer's R1 hold after an inside press (read only under NativeGate). */
  readonly CXHold: number;
  /** The sequencer's own gate instead of the release wait. */
  readonly NativeGate: boolean;
  /** The sequencer starts the operator after a delay OR an early confirmation. */
  readonly TimerOrConfirm: boolean;
  /** The leaf's full-open position, in steps of travel. */
  readonly FullOpen: number;
  /** The operator's hold-open time at full open. */
  readonly HoldOpen: number;
  /** The leaf position at which the latch is clear of the strike. */
  readonly LatchClear: number;
  /** The exit device's finite retraction stroke. */
  readonly RetractionTicks: number;
  /** The requirement: a plate request reaches powered opening within this many ticks. */
  readonly ServiceBound: number;
  /** Fault: the latch monitor signals at coil energization, before full retraction. */
  readonly EarlyMonitor: boolean;
  /** Fault: the latch monitor is not in series on ACTUATE. */
  readonly BypassGate: boolean;
  /** Fault: the power transfer's conductor is open from the start. */
  readonly InitialEPTBroken: boolean;
  /** Fault: the power transfer's conductor can open during operation. */
  readonly AllowEPTFault: boolean;
  /** Fault: the lock supply can drop in the middle of a door cycle. */
  readonly AllowMidCyclePowerLoss: boolean;
  /** Fault: the fire input misses both the retraction feed and the operator inhibit. */
  readonly FireBypass: boolean;
  /** Fault: an added lock defeats the push bar's mechanical egress. */
  readonly ExtraDeadbolt: boolean;
}

/** The module's VARIABLES. */
export interface Elr1State {
  readonly [k: string]: boolean | number | string;
  readonly secPower: boolean;
  readonly accPower: boolean;
  readonly fire: boolean;
  readonly broken: boolean;
  readonly manual: boolean;
  readonly strikeLeft: number;
  readonly entryLeft: number;
  readonly exitReq: Wire;
  readonly cause: Cause;
  readonly cx: string;
  readonly cxCount: number;
  readonly pressedBy: PressedBy;
  readonly cxLockLeft: number;
  readonly motor: Motor;
  readonly pos: number;
  readonly held: number;
  readonly age: number;
  readonly dogged: boolean;
  readonly awaiting: boolean;
  readonly elapsed: number;
}

export const ELR1_VARIABLES = [
  "secPower", "accPower", "fire", "broken", "manual", "strikeLeft", "entryLeft", "exitReq", "cause",
  "cx", "cxCount", "pressedBy", "cxLockLeft", "motor", "pos", "held", "age", "dogged", "awaiting", "elapsed",
] as const;

/** design.cfg's constants (the earlier project's normal.cfg). */
export const ELR1_DESIGN: Elr1Constants = {
  StrikeTime: 14,
  EntryWindow: 6,
  ExitUnlock: 14,
  OpDelay: 1,
  WaitLimit: 6,
  CXHold: 8,
  NativeGate: false,
  TimerOrConfirm: false,
  FullOpen: 3,
  HoldOpen: 1,
  LatchClear: 1,
  RetractionTicks: 2,
  ServiceBound: 8,
  EarlyMonitor: false,
  BypassGate: false,
  InitialEPTBroken: false,
  AllowEPTFault: false,
  AllowMidCyclePowerLoss: false,
  FireBypass: false,
  ExtraDeadbolt: false,
};

/** design.cfg's checks, in its order (a test holds this list to the file). */
export const ELR1_DESIGN_INVARIANTS = ["TypeOK", "FreeEgress", "NoMotorAgainstHeldLatch", "FireStopsOperator", "FireCancelsRetraction", "SecureAtRest", "RequestServedByBound"] as const;
export const ELR1_DESIGN_PROPERTIES = ["NewStrokeStartsAtZero"] as const;

export const ELR1_SWITCHES = ["NativeGate", "TimerOrConfirm", "EarlyMonitor", "BypassGate", "InitialEPTBroken", "AllowEPTFault", "AllowMidCyclePowerLoss", "FireBypass", "ExtraDeadbolt"] as const;
export const ELR1_TIMERS = ["StrikeTime", "EntryWindow", "ExitUnlock", "OpDelay", "WaitLimit", "CXHold", "FullOpen", "HoldOpen", "LatchClear", "RetractionTicks", "ServiceBound"] as const;
/** Timers the module lets be 0 (Sequencer and LowEnergyOperator state no ASSUME for them). */
export const ELR1_ZERO_TIMERS = ["OpDelay", "HoldOpen"] as const;

/**
 * ASSUME: LatchClear, ServiceBound and (ExitDeviceELR's) RetractionTicks are whole numbers above 0, LatchClear is at
 * most FullOpen, and the switches are Boolean. The other timers are held to whole numbers above 0 too, as for every
 * opening here, except the sequencer delay and the hold-open time, which may be 0.
 */
export function checkElr1Constants(c: Elr1Constants): void {
  const r = c as unknown as Readonly<Record<string, unknown>>;
  for (const k of ELR1_TIMERS) {
    const v = r[k];
    const min = (ELR1_ZERO_TIMERS as readonly string[]).includes(k) ? 0 : 1;
    if (typeof v !== "number" || !Number.isInteger(v) || v < min) {
      throw new Error(min === 0 ? `ELR-1 ASSUME fails: ${k} must be a whole number of ticks` : `ELR-1 ASSUME fails: ${k} must be a whole number of ticks above 0`);
    }
  }
  if (c.LatchClear > c.FullOpen) throw new Error("ELR-1 ASSUME fails: LatchClear must be at most FullOpen");
  for (const k of ELR1_SWITCHES) if (typeof r[k] !== "boolean") throw new Error(`ELR-1 ASSUME fails: ${k} must be Boolean`);
}

export function elr1Spec(c: Elr1Constants, options: ModelOptions = {}): Spec<Elr1State> {
  checkElr1Constants(c);
  // A part's changes (the sequencer's, the operator's) or the opening's own; later changes win, as UNCHANGED leaves the rest.
  const set = (s: Elr1State, ...changes: (Partial<Elr1State> | Partial<SequencerState> | Partial<OperatorState>)[]): Elr1State => Object.assign({}, s, ...changes) as Elr1State;
  const when = (guard: boolean, next: () => Elr1State): readonly Elr1State[] => (guard ? [next()] : []);

  // Pnl == INSTANCE Panel WITH powered <- secPower, DropRequests <- FALSE
  const panel = (s: Elr1State): PanelState => ({ power: s.secPower, strikeLeft: s.strikeLeft, entryLeft: s.entryLeft, exitReq: s.exitReq, cause: s.cause });
  const strikeRelay = (s: Elr1State) => s.secPower && s.strikeLeft > 0; // Pnl!StrikeRelay
  const entryRelay = (s: Elr1State) => s.secPower && s.entryLeft > 0; // Pnl!EntryRelay
  // Elr == INSTANCE ExitDeviceELR WITH powered <- EPT!Available, retract <- (Pnl!StrikeRelay /\ (IF FireBypass THEN TRUE ELSE ~fire)),
  //        bar <- manual, earlyMonitor <- EarlyMonitor, MechanicalDogAllowed <- FALSE   (EPT!Available == secPower /\ ~broken)
  const device = (s: Elr1State) =>
    exitDevice(c.RetractionTicks, s.age, s.dogged, { powered: s.secPower && !s.broken, retract: strikeRelay(s) && (c.FireBypass ? true : !s.fire), bar: s.manual, earlyMonitor: c.EarlyMonitor });
  const coil = (s: Elr1State) => device(s).coil;
  const inputChanged = (s: Elr1State, t: Elr1State): Elr1State => set(t, { age: ageOnInputChange(coil(s), coil(t), s.age) });
  // Seq == INSTANCE Sequencer WITH powered <- accPower, enableIn <- Pnl!EntryRelay, fireIn <- FALSE, confirm <- Elr!Monitor
  const seqInputs = (s: Elr1State) => ({ powered: s.accPower, enableIn: entryRelay(s), fireIn: false, confirm: device(s).monitor });
  // Gate == IF BypassGate THEN TRUE ELSE Elr!Monitor
  const gate = (s: Elr1State) => (c.BypassGate ? true : device(s).monitor);
  // Op == INSTANCE LowEnergyOperator WITH powered <- accPower, fireInput <- (IF FireBypass THEN FALSE ELSE fire), manualUse <- manual,
  //       actuate <- (Seq!R2 /\ Gate), maintain <- FALSE
  const opInputs = (s: Elr1State) => ({
    powered: s.accPower,
    fireInput: c.FireBypass ? false : s.fire,
    manualUse: s.manual,
    actuate: sequencer(c, s, seqInputs(s)).r2 && gate(s),
    maintain: false,
  });
  // AtRest == Op!AtRest /\ cx = "idle"
  const doorAtRest = (s: Elr1State) => atRest(s, s.manual) && s.cx === "idle";
  const PANEL_POWER_LOST: Partial<Elr1State> = { strikeLeft: 0, entryLeft: 0, exitReq: "none" };

  const card: Action<Elr1State> = {
    name: "Card", // AtRest /\ ~fire /\ ~awaiting /\ Pnl!Grant /\ UNCHANGED <<...>> /\ Elr!InputChanged
    next: (s) => when(doorAtRest(s) && !s.fire && !s.awaiting && s.secPower, () => inputChanged(s, set(s, { strikeLeft: c.StrikeTime, entryLeft: c.EntryWindow, cause: "card" }))),
  };
  const outsidePlate: Action<Elr1State> = {
    name: "OutsidePlate", // AtRest /\ ~fire /\ Pnl!EntryRelay /\ Seq!PressOutside /\ awaiting' = TRUE /\ elapsed' = 0 /\ UNCHANGED <<...>>
    next: (s) => {
      if (!(doorAtRest(s) && !s.fire && entryRelay(s))) return [];
      const p = pressOutside(s, s.accPower);
      return p ? [set(s, p, { awaiting: true, elapsed: 0 })] : [];
    },
  };
  const insidePlate: Action<Elr1State> = {
    name: "InsidePlate", // AtRest /\ ~fire /\ Seq!PressInside /\ Pnl!Request("inside") /\ awaiting' = TRUE /\ elapsed' = 0 /\ UNCHANGED <<...>>
    next: (s) => {
      if (!(doorAtRest(s) && !s.fire)) return [];
      const p = pressInside(c, s, s.accPower);
      return p ? [set(s, p, { exitReq: "inside", awaiting: true, elapsed: 0 })] : [];
    },
  };
  const honourExit: Action<Elr1State> = {
    name: "HonourExit", // Pnl!Honour /\ UNCHANGED <<...>> /\ Elr!InputChanged
    next: (s) =>
      when(s.secPower && s.exitReq !== "none", () =>
        inputChanged(s, set(s, { strikeLeft: s.strikeLeft > c.ExitUnlock ? s.strikeLeft : c.ExitUnlock, exitReq: "none", cause: s.exitReq })),
      ),
  };
  const dropExit: Action<Elr1State> = { name: "DropExit", next: (s) => when(s.exitReq !== "none" && !s.secPower, () => set(s, { exitReq: "none" })) }; // Pnl!Drop
  const egress: Action<Elr1State> = { name: "Egress", next: (s) => when(!c.ExtraDeadbolt, () => set(s, { manual: true, awaiting: false, elapsed: 0 })) };
  const releaseBar: Action<Elr1State> = { name: "ReleaseBar", next: (s) => when(s.manual, () => set(s, { manual: false })) };
  const securityLoss: Action<Elr1State> = {
    name: "SecurityLoss", // (IF AllowMidCyclePowerLoss THEN TRUE ELSE AtRest) /\ Sec!Lose /\ Pnl!PowerLost /\ Elr!PowerLost /\ awaiting' = FALSE /\ elapsed' = 0
    next: (s) => when((c.AllowMidCyclePowerLoss ? true : doorAtRest(s)) && s.secPower, () => set(s, { secPower: false }, PANEL_POWER_LOST, { age: 0, awaiting: false, elapsed: 0 })),
  };
  const securityReturn: Action<Elr1State> = {
    name: "SecurityReturn", // Sec!Restore /\ awaiting' = FALSE /\ elapsed' = 0 /\ UNCHANGED <<...>> /\ Elr!InputChanged
    next: (s) => when(!s.secPower, () => inputChanged(s, set(s, { secPower: true, awaiting: false, elapsed: 0 }))),
  };
  const accessLoss: Action<Elr1State> = {
    name: "AccessLoss", // Acc!Lose /\ Seq!PowerLost /\ Op!Cancel /\ awaiting' = FALSE /\ elapsed' = 0
    next: (s) => when(s.accPower, () => set(s, { accPower: false }, SEQUENCER_POWER_LOST, operatorCancel(s), { awaiting: false, elapsed: 0 })),
  };
  const accessReturn: Action<Elr1State> = { name: "AccessReturn", next: (s) => when(!s.accPower, () => set(s, { accPower: true })) };
  const openEPT: Action<Elr1State> = {
    name: "OpenEPT", // AllowEPTFault /\ ~broken /\ broken' = TRUE /\ Elr!PowerLost
    next: (s) => when(c.AllowEPTFault && !s.broken, () => set(s, { broken: true, age: 0 })),
  };
  const repairEPT: Action<Elr1State> = {
    name: "RepairEPT", // broken /\ AtRest /\ broken' = FALSE /\ UNCHANGED <<...>> /\ Elr!InputChanged
    next: (s) => when(s.broken && doorAtRest(s), () => inputChanged(s, set(s, { broken: false }))),
  };
  const fireOn: Action<Elr1State> = {
    name: "FireOn", // ~fire /\ fire' = TRUE /\ IF FireBypass THEN UNCHANGED <<seqVars,opVars,elrVars>> ELSE Seq!Cancel /\ Op!Cancel /\ Elr!PowerLost
    next: (s) => when(!s.fire, () => set(s, { fire: true, awaiting: false, elapsed: 0 }, c.FireBypass ? {} : { ...SEQUENCER_CANCEL, ...operatorCancel(s), age: 0 })),
  };
  const fireOff: Action<Elr1State> = {
    name: "FireOff", // fire /\ fire' = FALSE /\ UNCHANGED <<...>> /\ Elr!InputChanged
    next: (s) => when(s.fire, () => inputChanged(s, set(s, { fire: false }))),
  };
  const tick: Action<Elr1State> = {
    name: "Tick", // Pnl!Tick /\ Seq!Tick /\ Elr!Tick /\ Op!Tick(...) /\ awaiting' = ... /\ elapsed' = ...
    next: (s) => {
      const p = panel(s);
      if (p.exitReq !== "none" && p.power) return []; // Pnl!Tick's guard: ~(Pending /\ powered)
      const seq = sequencerTick(c, s, seqInputs(s));
      const op = operatorTick(c, s, opInputs(s), s.pos < c.FullOpen ? s.pos + 1 : s.pos, s.pos > 0 ? s.pos - 1 : 0, false, false, false);
      const t = set(s, { strikeLeft: s.strikeLeft > 0 ? s.strikeLeft - 1 : 0, entryLeft: s.entryLeft > 0 ? s.entryLeft - 1 : 0 }, seq, op, {
        awaiting: op.motor === "opening" ? false : s.awaiting,
        elapsed: s.awaiting && op.motor !== "opening" ? (s.elapsed < c.ServiceBound ? s.elapsed + 1 : s.elapsed) : 0,
      });
      return [set(t, { age: ageOnTick(coil(s), coil(t), s.age, c.RetractionTicks) })];
    },
  };

  const isInt = (v: number, hi: number) => Number.isInteger(v) && v >= 0 && v <= hi;
  const invariants: Record<string, (s: Elr1State) => boolean> = {
    TypeOK: (s) =>
      ["secPower", "accPower", "fire", "broken", "manual", "dogged", "awaiting"].every((k) => typeof s[k] === "boolean") &&
      isInt(s.age, c.RetractionTicks) && isInt(s.pos, c.FullOpen) && (MOTOR_STATES as readonly string[]).includes(s.motor) && isInt(s.elapsed, c.ServiceBound),
    FreeEgress: (s) => enabled(egress, s),
    NoMotorAgainstHeldLatch: (s) => !(s.motor === "opening" && s.pos < c.LatchClear) || device(s).released,
    FireStopsOperator: (s) => !s.fire || s.motor !== "opening",
    FireCancelsRetraction: (s) => !s.fire || !coil(s),
    SecureAtRest: (s) => !(!strikeRelay(s) && !s.manual) || device(s).holds,
    RequestServedByBound: (s) => !(s.awaiting && s.elapsed === c.ServiceBound && s.secPower && s.accPower && !s.fire) || s.motor === "opening",
  };
  const properties: Record<string, (a: Elr1State, b: Elr1State) => boolean> = {
    // NewStrokeStartsAtZero == [][(~Elr!Coil /\ Elr!Coil') => age' = 0]_vars
    NewStrokeStartsAtZero: (a, b) => !(!coil(a) && coil(b)) || b.age === 0,
  };

  return {
    variables: ELR1_VARIABLES,
    // Init == Sec!Init /\ Acc!Init /\ Pnl!Init /\ Seq!Init /\ Op!Init /\ Elr!Init /\ fire = FALSE /\ broken = InitialEPTBroken /\ manual = FALSE /\ awaiting = FALSE /\ elapsed = 0
    init: [
      {
        secPower: true, accPower: true, fire: false, broken: c.InitialEPTBroken, manual: false, strikeLeft: 0, entryLeft: 0, exitReq: "none", cause: "none",
        cx: "idle", cxCount: 0, pressedBy: "none", cxLockLeft: 0, motor: "off", pos: 0, held: 0, age: 0, dogged: false, awaiting: false, elapsed: 0,
      },
    ],
    actions: [card, outsidePlate, insidePlate, honourExit, dropExit, egress, releaseBar, securityLoss, securityReturn, accessLoss, accessReturn, openEPT, repairEPT, fireOn, fireOff, tick],
    ...pickChecks("ELR-1", invariants, properties, options.invariants ?? ELR1_DESIGN_INVARIANTS, options.properties ?? ELR1_DESIGN_PROPERTIES),
  };
}
