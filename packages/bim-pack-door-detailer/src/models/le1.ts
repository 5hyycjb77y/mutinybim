/**
 * LE-1 as a `Spec`: a literal port of formal/parts/LE1Opening.tla, with the two properties LE1LibraryOpening adds, and
 * the parts they instantiate (Supply twice, Panel, Strike, Sequencer, LowEnergyOperator). An accessible low-energy
 * opening: a controller and a fail-secure strike on the security supply, a sequencer and a low-energy operator on the
 * accessibility supply. The sides meet at three contacts: the inside plate's isolated exit request, the strike's
 * "released" contact (to the sequencer's wait and in series on the operator's ACTUATE line) and the controller's entry
 * permit (in series with the outside plate). The wait modes (the default, NativeGate, TimerOrConfirm, EdgeWait and
 * AckWait) are competing designs, chosen by constants. A synthetic generic opening: hardware classes only.
 *
 * Each definition below names the TLA+ definition it ports.
 *
 * One thing the port copies from TLC on purpose, as src/models/mag1.ts does: where an action's guard is a disjunction,
 * TLC follows each true disjunct as its own branch, so it produces the same successor once per true disjunct and counts
 * each one in "states generated" (and `-dump dot` writes each one as an edge). Three actions here have such a guard:
 * - DropExit: Panel's Drop is `Pending /\ (~powered \/ DropRequests)` with DropRequests <- DropExitRequests, so an
 *   unpowered controller with that fault on gives two copies;
 * - InsidePlate: `PlatesHeard == ~fire \/ FireOnCX`, two copies when fire is off and FireOnCX is on;
 * - OutsidePlate: `PlatesHeard` times `OutsideReachesSequencer == (IF NativeGate THEN Seq!OutsideEnabled ELSE
 *   EntryPermit) \/ MiswireOutsideToExit`, where under NativeGate `Seq!OutsideEnabled` is the sequencer's
 *   `R1 == powered /\ (enableIn \/ cxLockLeft > 0)`, itself a disjunction.
 * Every other guard is a conjunction, a negation or an IF (ManualOpen's two disjuncts can't both hold: one needs the
 * motor off, the other stopped), which TLC evaluates to one value.
 *
 * Until the step 5 TLC run lands (formal/openings/LE-1/graph/PENDING-TLC.md), the explorer is held to the counts in
 * cases.json only; the byte-for-byte graph gate against TLC waits on that run.
 */
import { enabled, type Action, type Spec } from "../explore";
import { pickChecks, type ModelOptions } from "./common";
import { atRest, canStart, operatorCancel, operatorTick, SEQUENCER_CANCEL, SEQUENCER_POWER_LOST, sequencer, sequencerTick, type Motor, type OperatorState, type PressedBy, type SequencerState } from "./parts";
import type { Cause, Wire } from "./str1";

/** The module's CONSTANTS. Timers count ticks of 0.5 s. */
export interface Le1Constants {
  readonly StrikeTime: number;
  readonly EntryWindow: number;
  readonly ExitUnlock: number;
  /** The sequencer's delay before the operator command. */
  readonly OpDelay: number;
  /** The sequencer's release-wait bound. */
  readonly WaitLimit: number;
  /** The sequencer's R1 hold after an inside press (read only under NativeGate). */
  readonly CXHold: number;
  /** Wait mode: the sequencer's own gate, no release wait. */
  readonly NativeGate: boolean;
  /** Wait mode: the operator starts after a delay OR an early confirmation. */
  readonly TimerOrConfirm: boolean;
  /** Wait mode: the inside wait watches the "released" contact for a rising edge after the press. */
  readonly EdgeWait: boolean;
  /** Wait mode: a per-request acknowledgement from the controller. */
  readonly AckWait: boolean;
  /** The leaf position at which the latch is clear of the strike. */
  readonly LatchClear: number;
  /** The leaf's full-open position, in steps of travel. */
  readonly FullOpen: number;
  /** The operator's hold-open time at full open. */
  readonly HoldOpen: number;
  /** Design: "released" in series with ACTUATE. */
  readonly ActuateGated: boolean;
  /** Alternative: fire on the sequencer's fire input, not the operator's own. */
  readonly FireOnCX: boolean;
  /** Fault: the outside plate wired to the exit-request input. */
  readonly MiswireOutsideToExit: boolean;
  /** Fault: a powered controller loses a new exit request (breaks the controller's assumption A1). */
  readonly DropExitRequests: boolean;
}

/** The sequencer phases LE-1 reaches: Sequencer's own, EdgeWait's and AckWait's. */
export const LE1_PHASES = ["idle", "waiting", "delaying", "edge-low", "edge-high", "ack-request", "ack-pending"] as const;
export type Le1Phase = (typeof LE1_PHASES)[number];

/** The module's VARIABLES. */
export interface Le1State {
  readonly [k: string]: boolean | number | string;
  readonly strikeLeft: number;
  readonly entryLeft: number;
  readonly exitReq: Wire;
  readonly cause: Cause;
  readonly secPower: boolean;
  readonly cx: Le1Phase;
  readonly cxCount: number;
  readonly pressedBy: PressedBy;
  readonly cxLockLeft: number;
  readonly motor: Motor;
  readonly pos: number;
  readonly held: number;
  readonly accPower: boolean;
  readonly manual: boolean;
  readonly fire: boolean;
  /** Ghost: a security-supply fault has happened during this door cycle. */
  readonly faulted: boolean;
}

export const LE1_VARIABLES = [
  "strikeLeft", "entryLeft", "exitReq", "cause", "secPower", "cx", "cxCount", "pressedBy", "cxLockLeft",
  "motor", "pos", "held", "accPower", "manual", "fire", "faulted",
] as const;

/** design.cfg's constants. */
export const LE1_DESIGN: Le1Constants = {
  StrikeTime: 30,
  EntryWindow: 20,
  ExitUnlock: 8,
  OpDelay: 1,
  WaitLimit: 4,
  CXHold: 8,
  NativeGate: false,
  TimerOrConfirm: false,
  EdgeWait: false,
  AckWait: false,
  LatchClear: 2,
  FullOpen: 6,
  HoldOpen: 10,
  ActuateGated: true,
  FireOnCX: false,
  MiswireOutsideToExit: false,
  DropExitRequests: false,
};

/** design.cfg's checks, in its order (a test holds this list to the file). */
export const LE1_DESIGN_INVARIANTS = [
  "NoMotorAgainstLockedStrike", "NoReleaseFromOutsideWithoutCard", "AllowedReleaseCauseWhileAccessibilityOff",
  "NoPoweredOpenDuringFire", "NoCommandedReleaseWithoutSecurityPower", "ManualUseActionEnabledAtRest",
] as const;
export const LE1_DESIGN_PROPERTIES = ["NoMotorStartWhileLocked", "AccessibilityLossDoesNotCreateOrExtendRelease"] as const;
/**
 * LE1LibraryOpening's two invariants, which the earlier project's qualification cases check: the unconditional form of
 * NoMotorAgainstLockedStrike (fails: a security-supply loss mid-cycle relocks the strike under a moving operator) and
 * AllPowerExit (holds: with both supplies off the leaf opens by hand).
 */
export const LE1_QUALIFICATION_INVARIANTS = ["NoMotorAgainstHeldLatchAcrossPowerStates", "AllPowerExit"] as const;

export const LE1_SWITCHES = ["NativeGate", "TimerOrConfirm", "EdgeWait", "AckWait", "ActuateGated", "FireOnCX", "MiswireOutsideToExit", "DropExitRequests"] as const;
export const LE1_TIMERS = ["StrikeTime", "EntryWindow", "ExitUnlock", "OpDelay", "WaitLimit", "CXHold", "LatchClear", "FullOpen", "HoldOpen"] as const;
/**
 * Timers the module's ASSUME lets be 0: OpDelay and HoldOpen are only `\in Nat`. FullOpen is too, but `LatchClear <=
 * FullOpen` with LatchClear above 0 rules 0 out, so it is held above 0 here.
 */
export const LE1_ZERO_TIMERS = ["OpDelay", "HoldOpen"] as const;

/**
 * ASSUME: StrikeTime, EntryWindow, ExitUnlock, WaitLimit, LatchClear and CXHold are whole numbers above 0; OpDelay,
 * FullOpen and HoldOpen whole numbers; LatchClear at most FullOpen; the switches Boolean; and at most one wait mode on.
 */
export function checkLe1Constants(c: Le1Constants): void {
  const r = c as unknown as Readonly<Record<string, unknown>>;
  for (const k of LE1_TIMERS) {
    const v = r[k];
    const min = (LE1_ZERO_TIMERS as readonly string[]).includes(k) ? 0 : 1;
    if (typeof v !== "number" || !Number.isInteger(v) || v < min) {
      throw new Error(min === 0 ? `LE-1 ASSUME fails: ${k} must be a whole number of ticks` : `LE-1 ASSUME fails: ${k} must be a whole number of ticks above 0`);
    }
  }
  if (c.LatchClear > c.FullOpen) throw new Error("LE-1 ASSUME fails: LatchClear must be at most FullOpen");
  for (const k of LE1_SWITCHES) if (typeof r[k] !== "boolean") throw new Error(`LE-1 ASSUME fails: ${k} must be Boolean`);
  const modes = [c.NativeGate, c.TimerOrConfirm, c.EdgeWait, c.AckWait].filter(Boolean).length;
  if (modes > 1) throw new Error("LE-1 ASSUME fails: NativeGate, TimerOrConfirm, EdgeWait and AckWait are competing wait modes; at most one may be on");
}

export function le1Spec(c: Le1Constants, options: ModelOptions = {}): Spec<Le1State> {
  checkLe1Constants(c);
  // A part's changes (the sequencer's, the operator's) or the opening's own; later changes win, as UNCHANGED leaves the rest.
  const set = (s: Le1State, ...changes: (Partial<Le1State> | Partial<SequencerState> | Partial<OperatorState>)[]): Le1State => Object.assign({}, s, ...changes) as Le1State;
  const when = (guard: boolean, next: () => Le1State): readonly Le1State[] => (guard ? [next()] : []);
  /** `copies` copies of one successor (TLC's branching on true disjuncts; see the header). */
  const times = (copies: number, guard: boolean, next: () => Le1State): readonly Le1State[] => {
    if (copies === 0 || !guard) return [];
    const t = next();
    return Array.from({ length: copies }, () => t);
  };

  // Pnl == INSTANCE Panel WITH powered <- secPower, DropRequests <- DropExitRequests
  const strikeRelay = (s: Le1State) => s.secPower && s.strikeLeft > 0; // Pnl!StrikeRelay
  const pendingReq = (s: Le1State) => s.exitReq !== "none"; // Pnl!Pending
  // Stk == INSTANCE Strike WITH FailSecure <- TRUE, coil <- Pnl!StrikeRelay;  Released == Stk!Released
  const released = strikeRelay;
  const entryPermit = (s: Le1State) => s.secPower && s.entryLeft > 0; // EntryPermit == Pnl!EntryRelay
  // Seq == INSTANCE Sequencer WITH powered <- accPower, enableIn <- EntryPermit, fireIn <- (FireOnCX /\ fire), confirm <- Released
  const seqInputs = (s: Le1State) => ({ powered: s.accPower, enableIn: entryPermit(s), fireIn: c.FireOnCX && s.fire, confirm: released(s) });
  const seq = (s: Le1State) => sequencer(c, s, seqInputs(s));
  const gatePasses = (s: Le1State) => released(s) || !c.ActuateGated; // GatePasses == Released \/ ~ActuateGated
  // Op == INSTANCE LowEnergyOperator WITH powered <- accPower, fireInput <- (fire /\ ~FireOnCX), manualUse <- manual,
  //       actuate <- (OperatorCommand /\ GatePasses), maintain <- FireRelaysHeld
  const opInputs = (s: Le1State) => {
    const q = seq(s);
    return { powered: s.accPower, fireInput: s.fire && !c.FireOnCX, manualUse: s.manual, actuate: q.r2 && gatePasses(s), maintain: q.fireHeld };
  };
  const doorAtRest = (s: Le1State) => atRest(s, s.manual); // DoorAtRest == Op!AtRest
  /** How many disjuncts of PlatesHeard == ~fire \/ FireOnCX hold. */
  const platesHeard = (s: Le1State) => (s.fire ? 0 : 1) + (c.FireOnCX ? 1 : 0);
  /** How many disjuncts of OutsideReachesSequencer hold, counting R1's own disjunction under NativeGate. */
  const outsideReaches = (s: Le1State) => {
    const viaGate = c.NativeGate ? (s.accPower ? (entryPermit(s) ? 1 : 0) + (s.cxLockLeft > 0 ? 1 : 0) : 0) : entryPermit(s) ? 1 : 0;
    return viaGate + (c.MiswireOutsideToExit ? 1 : 0);
  };
  // EdgeRelease: under EdgeWait, a press waiting at edge-low with the strike not released goes to delaying.
  const edgeRelease = (s: Le1State): Partial<Le1State> =>
    c.EdgeWait && s.cx === "edge-low" && !released(s) ? { cx: "delaying", cxCount: 0 } : {};
  const dec = (v: number) => (v > 0 ? v - 1 : 0);

  const card: Action<Le1State> = {
    name: "Card", // DoorAtRest /\ Pnl!Grant /\ UNCHANGED <<secPower, faulted>> /\ EdgeRelease /\ UNCHANGED <<...>>
    next: (s) => when(doorAtRest(s) && s.secPower, () => set(s, { strikeLeft: c.StrikeTime, entryLeft: c.EntryWindow, cause: "card" }, edgeRelease(s))),
  };
  const honourExit: Action<Le1State> = {
    name: "HonourExit", // Pnl!Honour /\ IF AckWait /\ exitReq = "inside" /\ cx = "ack-request" /\ accPower THEN ack-pending ELSE EdgeRelease
    next: (s) =>
      when(s.secPower && pendingReq(s), () =>
        set(
          s,
          { strikeLeft: s.strikeLeft > c.ExitUnlock ? s.strikeLeft : c.ExitUnlock, exitReq: "none", cause: s.exitReq },
          c.AckWait && s.exitReq === "inside" && s.cx === "ack-request" && s.accPower ? { cx: "ack-pending", cxCount: 0 } : edgeRelease(s),
        ),
      ),
  };
  const dropExit: Action<Le1State> = {
    name: "DropExit", // Pnl!Drop: Pending /\ (~powered \/ DropRequests), one copy per true disjunct
    next: (s) => times((s.secPower ? 0 : 1) + (c.DropExitRequests ? 1 : 0), pendingReq(s), () => set(s, { exitReq: "none" })),
  };
  const secPowerLoss: Action<Le1State> = {
    name: "SecPowerLoss", // SecSupply!Lose /\ Pnl!PowerLost /\ faulted' = ... /\ cx' = IF EdgeWait /\ cx = "edge-high" THEN "edge-low" ELSE cx
    next: (s) =>
      when(s.secPower, () =>
        set(s, { secPower: false, strikeLeft: 0, entryLeft: 0, exitReq: "none" }, {
          faulted: s.faulted || s.motor !== "off" || s.cx !== "idle",
          cx: c.EdgeWait && s.cx === "edge-high" ? "edge-low" : s.cx,
        }),
      ),
  };
  const secPowerReturn: Action<Le1State> = { name: "SecPowerReturn", next: (s) => when(!s.secPower, () => set(s, { secPower: true })) };
  const insidePlate: Action<Le1State> = {
    name: "InsidePlate", // PlatesHeard /\ DoorAtRest /\ (AckWait | EdgeWait | Seq!PressInside) /\ Pnl!Request("inside") /\ faulted' = FALSE
    next: (s) => {
      const press: Partial<Le1State> | null = !(s.accPower && s.cx === "idle")
        ? null
        : c.AckWait
          ? { cx: "ack-request", cxCount: 0, pressedBy: "inside" }
          : c.EdgeWait
            ? { cx: released(s) ? "edge-high" : "edge-low", cxCount: 0, pressedBy: "inside" }
            : { cx: "waiting", cxCount: 0, pressedBy: "inside", cxLockLeft: c.NativeGate ? c.CXHold : s.cxLockLeft }; // Seq!PressInside
      return times(platesHeard(s), doorAtRest(s) && press !== null, () => set(s, press!, { exitReq: "inside", faulted: false }));
    },
  };
  const outsidePlate: Action<Le1State> = {
    name: "OutsidePlate", // PlatesHeard /\ DoorAtRest /\ OutsideReachesSequencer /\ Seq!PressOutside /\ (miswire: Pnl!Request("outside")) /\ faulted' = FALSE
    next: (s) =>
      times(platesHeard(s) * outsideReaches(s), doorAtRest(s) && s.accPower && s.cx === "idle", () =>
        set(s, { cx: "waiting", cxCount: 0, pressedBy: "outside" }, c.MiswireOutsideToExit ? { exitReq: "outside" } : {}, { faulted: false }),
      ),
  };
  const accPowerLoss: Action<Le1State> = {
    name: "AccPowerLoss", // AccSupply!Lose /\ Seq!PowerLost /\ Op!Cancel /\ faulted' = (faulted /\ ~(motor' = "off" /\ pos = 0))
    next: (s) =>
      when(s.accPower, () => {
        const op = operatorCancel(s);
        return set(s, { accPower: false }, SEQUENCER_POWER_LOST, op, { faulted: s.faulted && !(op.motor === "off" && s.pos === 0) });
      }),
  };
  const accPowerReturn: Action<Le1State> = { name: "AccPowerReturn", next: (s) => when(!s.accPower, () => set(s, { accPower: true })) };
  const manualOpen: Action<Le1State> = {
    name: "ManualOpen", // (DoorAtRest \/ (motor = "stopped" /\ ~accPower /\ pos = 0 /\ ~manual)) /\ manual' = TRUE
    next: (s) => when(doorAtRest(s) || (s.motor === "stopped" && !s.accPower && s.pos === 0 && !s.manual), () => set(s, { manual: true })),
  };
  const manualClose: Action<Le1State> = { name: "ManualClose", next: (s) => when(s.manual, () => set(s, { manual: false })) };
  const fireOn: Action<Le1State> = {
    name: "FireOn", // ~fire /\ fire' = TRUE /\ Seq!Cancel /\ IF FireOnCX THEN Op!StartNow(GatePasses) ELSE Op!Cancel /\ faulted' = ...
    next: (s) =>
      when(!s.fire, () => {
        // Op!StartNow(closed): motor' = IF closed /\ CanStart THEN "opening" ELSE motor, held' = 0 (CanStart in this state)
        const op: Partial<Le1State> = c.FireOnCX ? { motor: gatePasses(s) && canStart(s, opInputs(s)) ? "opening" : s.motor, held: 0 } : operatorCancel(s);
        return set(s, { fire: true }, SEQUENCER_CANCEL, op, { faulted: s.faulted && !doorAtRest(s) && !(op.motor === "off" && s.pos === 0) });
      }),
  };
  const fireOff: Action<Le1State> = { name: "FireOff", next: (s) => when(s.fire, () => set(s, { fire: false })) };
  const tick: Action<Le1State> = {
    name: "Tick", // ControllerTick /\ PlantTick(...) /\ AttemptFaultTick
    next: (s) => {
      // ControllerTick: ~(AckWait /\ cx = "ack-pending" /\ Released /\ accPower) /\ Pnl!Tick /\ (the wait mode's tick, or Seq!Tick)
      if (c.AckWait && s.cx === "ack-pending" && released(s) && s.accPower) return [];
      if (pendingReq(s) && s.secPower) return []; // Pnl!Tick's guard
      const strikeLeft = dec(s.strikeLeft);
      let seqNext: Partial<Le1State>;
      if (c.AckWait && (s.cx === "ack-request" || s.cx === "ack-pending")) {
        seqNext = s.cxCount + 1 >= c.WaitLimit
          ? { cx: "idle", cxCount: 0, pressedBy: "none", cxLockLeft: dec(s.cxLockLeft) }
          : { cxCount: s.cxCount + 1, cxLockLeft: dec(s.cxLockLeft) };
      } else if (s.cx === "edge-low" || s.cx === "edge-high") {
        seqNext = s.cxCount + 1 >= c.WaitLimit
          ? { cx: "idle", cxCount: 0, pressedBy: "none", cxLockLeft: dec(s.cxLockLeft) }
          : { cx: s.secPower && strikeLeft > 0 ? "edge-high" : "edge-low", cxCount: s.cxCount + 1, cxLockLeft: dec(s.cxLockLeft) };
      } else {
        seqNext = sequencerTick(c, s, seqInputs(s)) as Partial<Le1State>;
      }
      // PlantTick(IF pos + 1 >= FullOpen THEN FullOpen ELSE pos + 1, IF pos <= 1 THEN 0 ELSE pos - 1, FALSE, FALSE, FALSE)
      const op = operatorTick(c, s, opInputs(s), s.pos + 1 >= c.FullOpen ? c.FullOpen : s.pos + 1, s.pos <= 1 ? 0 : s.pos - 1, false, false, false);
      const t = set(s, { strikeLeft, entryLeft: dec(s.entryLeft) }, seqNext, op);
      // AttemptFaultTick == faulted' = (faulted /\ ~(motor' = "off" /\ pos' = 0 /\ cx' = "idle"))
      return [set(t, { faulted: s.faulted && !(t.motor === "off" && t.pos === 0 && t.cx === "idle") })];
    },
  };
  const ackHonourBeforeRelease: Action<Le1State> = {
    name: "AckHonourBeforeRelease", // AckWait /\ secPower /\ exitReq = "inside" /\ cx = "ack-request" /\ accPower /\ ~Released
    next: (s) =>
      when(c.AckWait && s.secPower && s.exitReq === "inside" && s.cx === "ack-request" && s.accPower && !released(s), () =>
        set(s, { exitReq: "none", cause: "inside", cx: "ack-pending", cxCount: 0 }),
      ),
  };
  const ackPanelRelease: Action<Le1State> = {
    name: "AckPanelRelease", // AckWait /\ secPower /\ cx = "ack-pending" /\ ~Released
    next: (s) => when(c.AckWait && s.secPower && s.cx === "ack-pending" && !released(s), () => set(s, { strikeLeft: c.ExitUnlock, cause: "inside" })),
  };
  const ackDry3: Action<Le1State> = {
    name: "AckDry3", // AckWait /\ cx = "ack-pending" /\ cxCount < WaitLimit /\ Released /\ accPower
    next: (s) => when(c.AckWait && s.cx === "ack-pending" && s.cxCount < c.WaitLimit && released(s) && s.accPower, () => set(s, { cx: "delaying", cxCount: 0 })),
  };

  const isCause = (s: Le1State) => s.cause === "card" || s.cause === "inside";
  const invariants: Record<string, (s: Le1State) => boolean> = {
    NoMotorAgainstLockedStrike: (s) => !(s.motor === "opening" && s.pos < c.LatchClear && !s.faulted) || released(s),
    NoReleaseFromOutsideWithoutCard: (s) => !released(s) || isCause(s),
    AllowedReleaseCauseWhileAccessibilityOff: (s) => !(!s.accPower && released(s)) || isCause(s),
    NoPoweredOpenDuringFire: (s) => !s.fire || s.motor !== "opening",
    NoCommandedReleaseWithoutSecurityPower: (s) => s.secPower || !released(s),
    ManualUseActionEnabledAtRest: (s) => !doorAtRest(s) || enabled(manualOpen, s),
    // LE1LibraryOpening
    NoMotorAgainstHeldLatchAcrossPowerStates: (s) => !(s.motor === "opening" && s.pos < c.LatchClear) || released(s),
    AllPowerExit: (s) => !(!s.secPower && !s.accPower && s.pos === 0 && !s.manual) || enabled(manualOpen, s),
  };
  const properties: Record<string, (a: Le1State, b: Le1State) => boolean> = {
    // NoMotorStartWhileLocked == [][(motor # "opening" /\ motor' = "opening") => Released]_vars
    NoMotorStartWhileLocked: (a, b) => !(a.motor !== "opening" && b.motor === "opening") || released(a),
    // AccessibilityLossDoesNotCreateOrExtendRelease == [][(accPower /\ ~accPower') => (...)]_vars
    AccessibilityLossDoesNotCreateOrExtendRelease: (a, b) =>
      !(a.accPower && !b.accPower) ||
      (b.strikeLeft <= a.strikeLeft && (released(a) || !(b.secPower && b.strikeLeft > 0)) && b.secPower === a.secPower && b.cause === a.cause && b.entryLeft <= a.entryLeft),
    // AckPendingOnlyAfterHonour == [][(AckWait /\ cx # "ack-pending" /\ cx' = "ack-pending") => (secPower /\ exitReq = "inside" /\ exitReq' = "none")]_vars
    AckPendingOnlyAfterHonour: (a, b) => !(c.AckWait && a.cx !== "ack-pending" && b.cx === "ack-pending") || (a.secPower && a.exitReq === "inside" && b.exitReq === "none"),
  };

  return {
    variables: LE1_VARIABLES,
    // Init == SecSupply!Init /\ Pnl!Init /\ faulted = FALSE /\ AccSupply!Init /\ Seq!Init /\ Op!Init /\ manual = FALSE /\ fire = FALSE
    init: [
      {
        strikeLeft: 0, entryLeft: 0, exitReq: "none", cause: "none", secPower: true, cx: "idle", cxCount: 0, pressedBy: "none", cxLockLeft: 0,
        motor: "off", pos: 0, held: 0, accPower: true, manual: false, fire: false, faulted: false,
      },
    ],
    actions: [
      card, honourExit, dropExit, secPowerLoss, secPowerReturn, insidePlate, outsidePlate, accPowerLoss, accPowerReturn,
      manualOpen, manualClose, fireOn, fireOff, tick, ackHonourBeforeRelease, ackPanelRelease, ackDry3,
    ],
    ...pickChecks("LE-1", invariants, properties, options.invariants ?? LE1_DESIGN_INVARIANTS, options.properties ?? LE1_DESIGN_PROPERTIES),
  };
}
