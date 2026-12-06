/**
 * The step 5 parts, each as plain functions over its own variables and its input contacts: the ELR exit device
 * (formal/parts/ExitDeviceELR.tla), the door-operator sequencer (formal/parts/Sequencer.tla) and the low-energy
 * operator (formal/parts/LowEnergyOperator.tla). An opening port (ELR-2, ELR-1, LE-1) works out each input from its
 * own wiring, as the TLA+ `INSTANCE ... WITH input <- expression` does, and passes it in.
 *
 * Each function names the TLA+ definition it ports. An action helper returns the part's changes, or null when its
 * guard is false; the opening adds its own changes and leaves every other variable as it was (TLA+'s UNCHANGED).
 */

// ---------------------------------------------------------------------------------------------------------------
// ExitDeviceELR

/** The exit device's input contacts, as the opening wires them. */
export interface ElrInputs {
  /** The device's delivered power (in these openings, through the power transfer). */
  readonly powered: boolean;
  /** The retraction command. */
  readonly retract: boolean;
  /** Someone holds the push bar. */
  readonly bar: boolean;
  /** Fault: the latch monitor signals at coil energization instead of at full retraction. */
  readonly earlyMonitor: boolean;
}

/** The device's state functions for one state: Coil, ElectricallyRetracted, Released, Holds and Monitor. */
export function exitDevice(retractionTicks: number, age: number, dogged: boolean, i: ElrInputs) {
  const coil = i.powered && i.retract; // Coil == powered /\ retract
  const electricallyRetracted = coil && age === retractionTicks; // ElectricallyRetracted == Coil /\ age = RetractionTicks
  const released = i.bar || dogged || electricallyRetracted; // Released == bar \/ dogged \/ ElectricallyRetracted
  return { coil, electricallyRetracted, released, holds: !released, monitor: i.earlyMonitor ? coil : released };
}

/** InputChanged's age': a falling delivered-power edge resets the stroke, a rising one starts it at zero. */
export const ageOnInputChange = (coilNow: boolean, coilNext: boolean, age: number): number => (coilNow && coilNext ? age : 0);

/** Tick's age': the stroke advances while the coil stays energized, up to RetractionTicks. */
export const ageOnTick = (coilNow: boolean, coilNext: boolean, age: number, retractionTicks: number): number =>
  coilNow && coilNext ? (age < retractionTicks ? age + 1 : age) : 0;

// ---------------------------------------------------------------------------------------------------------------
// Sequencer

export const SEQUENCER_PHASES = ["idle", "waiting", "delaying"] as const;
export type PressedBy = "none" | "inside" | "outside";

/** The sequencer's variables. LE-1's competing wait modes add phases of their own (src/models/le1.ts). */
export interface SequencerState {
  readonly cx: string;
  readonly cxCount: number;
  readonly pressedBy: PressedBy;
  readonly cxLockLeft: number;
}

export interface SequencerConstants {
  readonly OpDelay: number;
  readonly WaitLimit: number;
  readonly CXHold: number;
  readonly NativeGate: boolean;
  readonly TimerOrConfirm: boolean;
}

/** The sequencer's input contacts, as the opening wires them. */
export interface SequencerInputs {
  readonly powered: boolean;
  /** Maintained access enable. */
  readonly enableIn: boolean;
  /** Maintained fire. */
  readonly fireIn: boolean;
  /** The release level the sequencer waits for. */
  readonly confirm: boolean;
}

/** The sequencer's state functions: R1, FireHeld, OutsideEnabled, Ready and R2. */
export function sequencer(c: SequencerConstants, s: SequencerState, i: SequencerInputs) {
  const r1 = i.powered && (i.enableIn || s.cxLockLeft > 0); // R1 == powered /\ (enableIn \/ cxLockLeft > 0)
  const fireHeld = i.powered && i.fireIn; // FireHeld == powered /\ fireIn
  // Ready == IF TimerOrConfirm THEN cx = "waiting" /\ (confirm \/ cxCount + 1 >= OpDelay)
  //          ELSE (cx = "waiting" /\ (confirm \/ NativeGate) /\ OpDelay = 0) \/ (cx = "delaying" /\ cxCount + 1 >= OpDelay)
  const ready = c.TimerOrConfirm
    ? s.cx === "waiting" && (i.confirm || s.cxCount + 1 >= c.OpDelay)
    : (s.cx === "waiting" && (i.confirm || c.NativeGate) && c.OpDelay === 0) || (s.cx === "delaying" && s.cxCount + 1 >= c.OpDelay);
  return { r1, fireHeld, outsideEnabled: c.NativeGate ? r1 : true, ready, r2: fireHeld || ready };
}

/** Seq!PressInside: powered /\ cx = "idle", then waiting; under NativeGate the R1 hold starts. */
export const pressInside = (c: SequencerConstants, s: SequencerState, powered: boolean): Partial<SequencerState> | null =>
  powered && s.cx === "idle" ? { cx: "waiting", cxCount: 0, pressedBy: "inside", cxLockLeft: c.NativeGate ? c.CXHold : s.cxLockLeft } : null;

/** Seq!PressOutside: powered /\ cx = "idle", then waiting. Whether the press arrives is the opening's wiring. */
export const pressOutside = (s: SequencerState, powered: boolean): Partial<SequencerState> | null =>
  powered && s.cx === "idle" ? { cx: "waiting", cxCount: 0, pressedBy: "outside" } : null;

/** Seq!Cancel (cxLockLeft unchanged). */
export const SEQUENCER_CANCEL: Partial<SequencerState> = { cx: "idle", cxCount: 0, pressedBy: "none" };
/** Seq!PowerLost. */
export const SEQUENCER_POWER_LOST: Partial<SequencerState> = { cx: "idle", cxCount: 0, pressedBy: "none", cxLockLeft: 0 };

/** Seq!Tick (no guard: it always gives exactly one successor). */
export function sequencerTick(c: SequencerConstants, s: SequencerState, i: SequencerInputs): SequencerState {
  const cxLockLeft = s.cxLockLeft > 0 ? s.cxLockLeft - 1 : 0;
  const finish: SequencerState = { cx: "idle", cxCount: 0, pressedBy: "none", cxLockLeft }; // Finish
  const wait: SequencerState = { cx: s.cx, cxCount: s.cxCount + 1, pressedBy: s.pressedBy, cxLockLeft }; // Wait
  if (s.cx === "waiting") {
    if (c.TimerOrConfirm) return sequencer(c, s, i).ready ? finish : wait;
    if (i.confirm || c.NativeGate) {
      return { cx: c.OpDelay === 0 ? "idle" : "delaying", cxCount: 0, pressedBy: c.OpDelay === 0 ? "none" : s.pressedBy, cxLockLeft };
    }
    return s.cxCount + 1 >= c.WaitLimit ? finish : wait;
  }
  if (s.cx === "delaying") return s.cxCount + 1 >= c.OpDelay ? finish : wait;
  return { cx: s.cx, cxCount: s.cxCount, pressedBy: s.pressedBy, cxLockLeft };
}

// ---------------------------------------------------------------------------------------------------------------
// LowEnergyOperator

export const MOTOR_STATES = ["off", "opening", "holding", "closing", "stopped"] as const;
export type Motor = (typeof MOTOR_STATES)[number];

export interface OperatorState {
  readonly motor: Motor;
  readonly pos: number;
  readonly held: number;
}

export interface OperatorConstants {
  readonly FullOpen: number;
  readonly HoldOpen: number;
}

/** The operator's input contacts, as the opening wires them. */
export interface OperatorInputs {
  readonly powered: boolean;
  /** The operator's own fire input is active. */
  readonly fireInput: boolean;
  /** Someone is using the leaf by hand. */
  readonly manualUse: boolean;
  /** The ACTUATE line is closed by a command this tick. */
  readonly actuate: boolean;
  /** ACTUATE is held closed, which keeps the leaf open. */
  readonly maintain: boolean;
}

/** Op!AtRest == motor = "off" /\ pos = 0 /\ ~manualUse */
export const atRest = (s: OperatorState, manualUse: boolean): boolean => s.motor === "off" && s.pos === 0 && !manualUse;
/** Op!CanStart == powered /\ ~fireInput /\ AtRest */
export const canStart = (s: OperatorState, i: Pick<OperatorInputs, "powered" | "fireInput" | "manualUse">): boolean => i.powered && !i.fireInput && atRest(s, i.manualUse);

/** Op!Cancel: powered motion stops and the closer takes the leaf closed (pos unchanged). */
export const operatorCancel = (s: OperatorState): Partial<OperatorState> => ({
  motor: (s.motor === "opening" || s.motor === "holding" || s.motor === "closing") && s.pos === 0 ? "off" : s.motor === "opening" || s.motor === "holding" ? "closing" : s.motor,
  held: 0,
});

/** Op!StartNow(closed): ACTUATE closes with an event: start at once if able (pos unchanged). */
export const operatorStartNow = (s: OperatorState, closed: boolean, i: Pick<OperatorInputs, "powered" | "fireInput" | "manualUse">): Partial<OperatorState> => ({
  motor: closed && canStart(s, i) ? "opening" : s.motor,
  held: 0,
});

/** Op!Tick(openTarget, closeTarget, blocked, stopContact, clearStop): one tick of travel. */
export function operatorTick(
  c: OperatorConstants,
  s: OperatorState,
  i: OperatorInputs,
  openTarget: number,
  closeTarget: number,
  blocked: boolean,
  stopContact: boolean,
  clearStop: boolean,
): OperatorState {
  if (blocked) return { pos: s.pos, held: s.held, motor: stopContact ? "stopped" : s.motor };
  if (s.motor === "stopped") return { pos: s.pos, held: clearStop ? 0 : s.held, motor: clearStop ? (s.pos === 0 ? "off" : "closing") : s.motor };
  if (i.actuate && canStart(s, i)) return { motor: "opening", pos: s.pos, held: s.held };
  if (s.motor === "opening") {
    const full = openTarget === c.FullOpen;
    return { pos: openTarget, motor: full ? "holding" : "opening", held: full ? c.HoldOpen : s.held };
  }
  if (s.motor === "holding") return { pos: s.pos, motor: s.held === 0 && !i.maintain ? "closing" : "holding", held: s.held > 0 ? s.held - 1 : 0 };
  if (s.motor === "closing") {
    const shut = closeTarget === 0;
    return { pos: closeTarget, motor: shut ? "off" : "closing", held: shut ? 0 : s.held };
  }
  return { motor: s.motor, pos: s.pos, held: s.held };
}
