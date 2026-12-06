/**
 * ELR-2 as a `Spec`: a literal port of formal/parts/ELR2Opening.tla and the parts it instantiates (Supply, Panel,
 * PowerTransfer, ExitDeviceELR). A manual access opening: an exit device with electric latch retraction (ELR) powered
 * through a power transfer, momentary retraction from the controller's strike relay on a card, a maintained electrical
 * dogging schedule, and mechanical egress by the push bar in every state. No operator. A synthetic generic opening:
 * hardware classes only.
 *
 * Each definition below names the TLA+ definition it ports. The exit device's `age` is a stroke counter whose next
 * value depends on the next state's inputs (`Coil'`), so each action first works out every other variable, then the
 * device's InputChanged or Tick from the coil now and next, as the TLA+ conjunction does once the wiring has assigned
 * the next inputs.
 *
 * No guard here is a disjunction TLC would branch on: Panel's Drop is `Pending /\ (~powered \/ DropRequests)` with
 * DropRequests FALSE, so only one disjunct can hold. Every action gives at most one successor.
 *
 * Until the step 5 TLC run lands (formal/openings/ELR-2/graph/PENDING-TLC.md), the explorer is held to the counts in
 * cases.json only; the byte-for-byte graph gate against TLC waits on that run.
 */
import { enabled, type Action, type Spec } from "../explore";
import { checkConstants, grant, honour, pickChecks, POWER_LOST, request, strikeRelay, tick as panelTick, type ModelOptions } from "./common";
import { ageOnInputChange, ageOnTick, exitDevice } from "./parts";
import type { Cause, Wire } from "./str1";

/** The module's CONSTANTS. Timers count ticks of 0.5 s. */
export interface Elr2Constants {
  readonly StrikeTime: number;
  readonly EntryWindow: number;
  readonly ExitUnlock: number;
  /** The exit device's finite retraction stroke, in ticks. */
  readonly RetractionTicks: number;
  /** The requirement: a card request is served (latch released) within this many ticks. */
  readonly ServiceBound: number;
  /** Fault: the power transfer's conductor is open from the start. */
  readonly InitialEPTBroken: boolean;
  /** Fault: the fire contact misses the retraction and dogging feed. */
  readonly FireBypass: boolean;
  /** Fault: the device can be dogged mechanically (with a key), which no fire alarm undoes. */
  readonly MechanicalDogAllowed: boolean;
  /** Fault: an outside contact reaches the controller's exit-request (REX) input. */
  readonly WrongRexInput: boolean;
  /** Fault: an added lock defeats the push bar's mechanical egress. */
  readonly ExtraDeadbolt: boolean;
}

/** The module's VARIABLES. */
export interface Elr2State {
  readonly [k: string]: boolean | number | string;
  readonly power: boolean;
  readonly fire: boolean;
  readonly broken: boolean;
  readonly manual: boolean;
  readonly scheduled: boolean;
  readonly strikeLeft: number;
  readonly entryLeft: number;
  readonly exitReq: Wire;
  readonly cause: Cause;
  readonly age: number;
  readonly dogged: boolean;
  readonly awaiting: boolean;
  readonly elapsed: number;
}

export const ELR2_VARIABLES = ["power", "fire", "broken", "manual", "scheduled", "strikeLeft", "entryLeft", "exitReq", "cause", "age", "dogged", "awaiting", "elapsed"] as const;

/** design.cfg's constants (the earlier project's normal.cfg). */
export const ELR2_DESIGN: Elr2Constants = {
  StrikeTime: 8,
  EntryWindow: 4,
  ExitUnlock: 8,
  RetractionTicks: 2,
  ServiceBound: 4,
  InitialEPTBroken: false,
  FireBypass: false,
  MechanicalDogAllowed: false,
  WrongRexInput: false,
  ExtraDeadbolt: false,
};

/** design.cfg's checks, in its order (a test holds this list to the file). */
export const ELR2_DESIGN_INVARIANTS = ["TypeOK", "FreeEgress", "FireRelatches", "NoUnauthorizedRetraction", "SecureAtRest", "PowerLossRelatches", "RequestServedByBound"] as const;
export const ELR2_DESIGN_PROPERTIES = ["NewStrokeStartsAtZero"] as const;

export const ELR2_SWITCHES = ["InitialEPTBroken", "FireBypass", "MechanicalDogAllowed", "WrongRexInput", "ExtraDeadbolt"] as const;
export const ELR2_TIMERS = ["StrikeTime", "EntryWindow", "ExitUnlock", "RetractionTicks", "ServiceBound"] as const;

/**
 * ASSUME: ServiceBound and (ExitDeviceELR's) RetractionTicks are whole numbers above 0 and the five switches Boolean.
 * The controller's three timers are held to the same, as for every opening here; TLC would run a 0 there, but no rule
 * asks for one.
 */
export function checkElr2Constants(c: Elr2Constants): void {
  const r = c as unknown as Readonly<Record<string, unknown>>;
  for (const k of ELR2_TIMERS) {
    const v = r[k];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1) throw new Error(`ELR-2 ASSUME fails: ${k} must be a whole number of ticks above 0`);
  }
  checkConstants("ELR-2", c as unknown as Elr2Constants & Readonly<Record<string, unknown>>, ELR2_SWITCHES);
}

export function elr2Spec(c: Elr2Constants, options: ModelOptions = {}): Spec<Elr2State> {
  checkElr2Constants(c);
  const set = (s: Elr2State, ...changes: Partial<Elr2State>[]): Elr2State => Object.assign({}, s, ...changes) as Elr2State;
  const when = (guard: boolean, next: () => Elr2State): readonly Elr2State[] => (guard ? [next()] : []);

  // Command == (Pnl!StrikeRelay \/ scheduled) /\ (IF FireBypass THEN TRUE ELSE ~fire)
  const command = (s: Elr2State) => (strikeRelay(s) || s.scheduled) && (c.FireBypass ? true : !s.fire);
  // Elr == INSTANCE ExitDeviceELR WITH powered <- EPT!Available, retract <- Command, bar <- manual, earlyMonitor <- FALSE
  // (EPT == INSTANCE PowerTransfer WITH feed <- power, broken <- broken: Available == feed /\ ~broken)
  const device = (s: Elr2State) => exitDevice(c.RetractionTicks, s.age, s.dogged, { powered: s.power && !s.broken, retract: command(s), bar: s.manual, earlyMonitor: false });
  const coil = (s: Elr2State) => device(s).coil;
  /** Elr!InputChanged: t is the next state with every other variable assigned. */
  const inputChanged = (s: Elr2State, t: Elr2State): Elr2State => set(t, { age: ageOnInputChange(coil(s), coil(t), s.age) });

  const card: Action<Elr2State> = {
    name: "Card", // ~fire /\ Pnl!Grant /\ awaiting' = TRUE /\ elapsed' = 0 /\ UNCHANGED <<...>> /\ Elr!InputChanged
    next: (s) => {
      const g = s.fire ? null : grant(s, c);
      return g ? [inputChanged(s, set(s, g, { awaiting: true, elapsed: 0 }))] : [];
    },
  };
  const startSchedule: Action<Elr2State> = {
    name: "StartSchedule", // power /\ ~fire /\ scheduled' = TRUE /\ UNCHANGED <<...>> /\ Elr!InputChanged
    next: (s) => when(s.power && !s.fire, () => inputChanged(s, set(s, { scheduled: true }))),
  };
  const endSchedule: Action<Elr2State> = {
    name: "EndSchedule", // scheduled /\ scheduled' = FALSE /\ UNCHANGED <<...>> /\ Elr!InputChanged
    next: (s) => when(s.scheduled, () => inputChanged(s, set(s, { scheduled: false }))),
  };
  const egress: Action<Elr2State> = {
    name: "Egress", // ~ExtraDeadbolt /\ manual' = TRUE /\ awaiting' = FALSE /\ elapsed' = 0 /\ UNCHANGED <<..., elrVars>>
    next: (s) => when(!c.ExtraDeadbolt, () => set(s, { manual: true, awaiting: false, elapsed: 0 })),
  };
  const releaseBar: Action<Elr2State> = { name: "ReleaseBar", next: (s) => when(s.manual, () => set(s, { manual: false })) };
  const outsideRequest: Action<Elr2State> = {
    name: "OutsideRequest", // WrongRexInput /\ Pnl!Request("outside") /\ UNCHANGED <<...>>
    next: (s) => when(c.WrongRexInput, () => set(s, request("outside"))),
  };
  const honourAction: Action<Elr2State> = {
    name: "Honour", // Pnl!Honour /\ UNCHANGED <<...>> /\ Elr!InputChanged
    next: (s) => {
      const h = honour(s, c);
      return h ? [inputChanged(s, set(s, h))] : [];
    },
  };
  const dropAction: Action<Elr2State> = {
    name: "Drop", // Pnl!Drop (DropRequests <- FALSE): Pending /\ ~powered
    next: (s) => when(s.exitReq !== "none" && !s.power, () => set(s, { exitReq: "none" })),
  };
  const dog: Action<Elr2State> = { name: "Dog", next: (s) => when(c.MechanicalDogAllowed, () => set(s, { dogged: true })) }; // Elr!Dog
  const undog: Action<Elr2State> = { name: "Undog", next: (s) => [set(s, { dogged: false })] }; // Elr!Undog (no guard)
  const powerLoss: Action<Elr2State> = {
    name: "PowerLoss", // Src!Lose /\ Pnl!PowerLost /\ Elr!PowerLost /\ awaiting' = FALSE /\ elapsed' = 0 /\ scheduled' = FALSE
    next: (s) => when(s.power, () => set(s, { power: false }, POWER_LOST, { age: 0, awaiting: false, elapsed: 0, scheduled: false })),
  };
  const powerReturn: Action<Elr2State> = {
    name: "PowerReturn", // Src!Restore /\ UNCHANGED <<...>> /\ Elr!InputChanged
    next: (s) => when(!s.power, () => inputChanged(s, set(s, { power: true }))),
  };
  const fireOn: Action<Elr2State> = {
    name: "FireOn", // ~fire /\ fire' = TRUE /\ awaiting' = FALSE /\ elapsed' = 0 /\ IF FireBypass THEN UNCHANGED <<scheduled,elrVars>> ELSE scheduled' = FALSE /\ Elr!PowerLost
    next: (s) => when(!s.fire, () => set(s, { fire: true, awaiting: false, elapsed: 0 }, c.FireBypass ? {} : { scheduled: false, age: 0 })),
  };
  const fireOff: Action<Elr2State> = {
    name: "FireOff", // fire /\ fire' = FALSE /\ UNCHANGED <<...>> /\ Elr!InputChanged
    next: (s) => when(s.fire, () => inputChanged(s, set(s, { fire: false }))),
  };
  const tick: Action<Elr2State> = {
    name: "Tick", // Pnl!Tick /\ Elr!Tick /\ awaiting' = ... /\ elapsed' = ...
    next: (s) => {
      const p = panelTick(s);
      if (!p) return [];
      const released = device(s).released;
      const t = set(s, p, {
        awaiting: released ? false : s.awaiting,
        elapsed: s.awaiting && !released ? (s.elapsed < c.ServiceBound ? s.elapsed + 1 : s.elapsed) : 0,
      });
      return [set(t, { age: ageOnTick(coil(s), coil(t), s.age, c.RetractionTicks) })];
    },
  };

  const isInt = (v: number, hi: number) => Number.isInteger(v) && v >= 0 && v <= hi;
  const invariants: Record<string, (s: Elr2State) => boolean> = {
    TypeOK: (s) =>
      ["power", "fire", "broken", "manual", "scheduled", "dogged", "awaiting"].every((k) => typeof s[k] === "boolean") && isInt(s.age, c.RetractionTicks) && isInt(s.elapsed, c.ServiceBound),
    FreeEgress: (s) => enabled(egress, s),
    FireRelatches: (s) => !(s.fire && !s.manual) || device(s).holds,
    NoUnauthorizedRetraction: (s) => !(device(s).electricallyRetracted && !s.scheduled) || s.cause === "card",
    SecureAtRest: (s) => !(!s.scheduled && !strikeRelay(s) && !s.manual) || device(s).holds,
    PowerLossRelatches: (s) => !(!s.power && !s.manual) || device(s).holds,
    RequestServedByBound: (s) => !(s.awaiting && s.elapsed === c.ServiceBound && s.power && !s.fire) || device(s).released,
  };
  const properties: Record<string, (a: Elr2State, b: Elr2State) => boolean> = {
    // NewStrokeStartsAtZero == [][(~Elr!Coil /\ Elr!Coil') => age' = 0]_vars
    NewStrokeStartsAtZero: (a, b) => !(!coil(a) && coil(b)) || b.age === 0,
  };

  return {
    variables: ELR2_VARIABLES,
    // Init == Src!Init /\ Pnl!Init /\ Elr!Init /\ fire = FALSE /\ broken = InitialEPTBroken /\ manual = FALSE /\ scheduled = FALSE /\ awaiting = FALSE /\ elapsed = 0
    init: [{ power: true, fire: false, broken: c.InitialEPTBroken, manual: false, scheduled: false, strikeLeft: 0, entryLeft: 0, exitReq: "none", cause: "none", age: 0, dogged: false, awaiting: false, elapsed: 0 }],
    actions: [card, startSchedule, endSchedule, egress, releaseBar, outsideRequest, honourAction, dropAction, dog, undog, powerLoss, powerReturn, fireOn, fireOff, tick],
    ...pickChecks("ELR-2", invariants, properties, options.invariants ?? ELR2_DESIGN_INVARIANTS, options.properties ?? ELR2_DESIGN_PROPERTIES),
  };
}
