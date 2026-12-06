/**
 * DLY-1 as a `Spec`: a literal port of formal/parts/DLY1Opening.tla and the parts it instantiates (Supply,
 * FireAlarmRelay, DelayedEgress, MagLock). A delayed-egress opening: a fail-safe mag lock fed through a delayed-egress
 * controller and a latching fire relay. Pushing the bar starts a nuisance delay (letting go cancels it), then a
 * countdown that can't be withdrawn; the controller releases at the end of the total delay and stays released until a
 * manual reset. Loss of power or a fire alarm releases the lock. A synthetic generic opening: hardware classes only.
 *
 * Each definition below names the TLA+ definition it ports.
 *
 * What the port checks and what it leaves to TLC:
 * - every safety invariant of the module, including the elapsed-time observer (`owed`, `age`, `releaseRecorded`: the
 *   model's record of a committed exit and how long it has run), is checked here as on any other opening;
 * - `EventuallyReleased == owed ~> Lock!Released` is a liveness property under `WF_vars(Tick)`. The explorer has no
 *   fairness and checks no liveness, so it is TLC's alone (DLY1_LIVENESS_PROPERTIES). design.cfg and no-nuisance.cfg
 *   ask TLC for it; cases.json records TLC's verdict, and the tests hold that record to the graph TLC checked it on.
 * - `FreeEgress` and `ManualResetRequired` are qualifications, not settings (DLY1_QUALIFICATION_INVARIANTS): the
 *   first fails for the category itself (the delay holds the door at rest), the second because the controller's
 *   behaviour on power return is not established. They are reported apart from setting faults.
 *
 * No guard here is a disjunction TLC would branch on: `Fed` is a conjunction with an IF, and every other guard is a
 * conjunction, a negation or an IF, so each action gives at most one successor.
 */
import { enabled, type Action, type Spec } from "../explore";
import { pickChecks, type ModelOptions } from "./common";

/** The module's CONSTANTS. Timers count ticks of 0.5 s. */
export interface Dly1Constants {
  /** The controller's nuisance delay: 0, 2, 4 or 6 ticks (0 to 3 s). */
  readonly NuisanceTicks: number;
  /** The controller's total delay, nuisance delay included (30 ticks is 15 s). */
  readonly ReleaseTicks: number;
  /** The design's required release: a committed exit must be released by this many ticks. */
  readonly RequiredTicks: number;
  /** The longest nuisance delay the design permits, in ticks (NuisanceBound: strictly less than this). */
  readonly AllowedNuisanceTicks: number;
  /** Fault: letting go of the bar after commitment cancels the countdown (initiating contact also on reset). */
  readonly CancelAfterCommit: boolean;
  /** Fault: the fire relay doesn't cut the controller's and the lock's power. */
  readonly FireBypassed: boolean;
}

export type Dly1Phase = "armed" | "nuisance" | "countdown" | "released";
export const DLY1_PHASES: readonly Dly1Phase[] = ["armed", "nuisance", "countdown", "released"];

/** The module's VARIABLES. */
export interface Dly1State {
  readonly [k: string]: boolean | number | string;
  readonly supplyOn: boolean;
  readonly fire: boolean;
  readonly fireLatch: boolean;
  readonly pressure: boolean;
  readonly doorClosed: boolean;
  readonly phase: Dly1Phase;
  readonly elapsed: number;
  /** Observer: a release is owed (the countdown was reached since the last reset or power loss). */
  readonly owed: boolean;
  /** Observer: ticks since the exit was initiated, capped at RequiredTicks. */
  readonly age: number;
  /** Observer: the controller has released since the last manual reset. */
  readonly releaseRecorded: boolean;
}

export const DLY1_VARIABLES = ["supplyOn", "fire", "fireLatch", "pressure", "doorClosed", "phase", "elapsed", "owed", "age", "releaseRecorded"] as const;

/** design.cfg's constants: a 2 s nuisance delay inside a 15 s total, which is what the design requires and permits. */
export const DLY1_DESIGN: Dly1Constants = { NuisanceTicks: 4, ReleaseTicks: 30, RequiredTicks: 30, AllowedNuisanceTicks: 4, CancelAfterCommit: false, FireBypassed: false };

/** design.cfg's invariants, in its order (a test holds this list to the file). Its one PROPERTY is liveness, TLC's alone. */
export const DLY1_DESIGN_INVARIANTS = ["TypeOK", "FireRelease", "PowerLossRelease", "SecureAtRest", "Irrevocable", "ReleaseByDeadline", "NoEarlyTimedRelease", "AlarmUntilReset", "NuisanceAlarm", "NuisanceBound"] as const;
/** design.cfg's action properties: none. */
export const DLY1_DESIGN_PROPERTIES = [] as const;
/** design.cfg's temporal properties, checked by TLC only (under WF_vars(Tick)); the explorer checks no liveness. */
export const DLY1_LIVENESS_PROPERTIES = ["EventuallyReleased"] as const;
/** Checks the category or an unestablished product behaviour fails, whatever the settings: qualification findings. */
export const DLY1_QUALIFICATION_INVARIANTS = ["FreeEgress", "ManualResetRequired"] as const;

export const DLY1_SWITCHES = ["CancelAfterCommit", "FireBypassed"] as const;
export const DLY1_TIMERS = ["NuisanceTicks", "ReleaseTicks", "RequiredTicks", "AllowedNuisanceTicks"] as const;
/** DelayedEgress's ASSUME: the nuisance delays the controller offers. */
export const DLY1_NUISANCE_CHOICES: readonly number[] = [0, 2, 4, 6];

/**
 * DelayedEgress's ASSUME (NuisanceTicks in {0,2,4,6}, ReleaseTicks a whole number above 0 and above NuisanceTicks,
 * CancelAfterCommit Boolean), plus whole numbers above 0 for the design's two limits and a Boolean FireBypassed. TLC
 * would run those two limits at 0; the port refuses it, since no rule asks for one.
 */
export function checkDly1Constants(c: Dly1Constants): void {
  const r = c as unknown as Readonly<Record<string, unknown>>;
  if (typeof r.NuisanceTicks !== "number" || !DLY1_NUISANCE_CHOICES.includes(r.NuisanceTicks)) throw new Error("DLY-1 ASSUME fails: NuisanceTicks must be 0, 2, 4 or 6");
  for (const k of ["ReleaseTicks", "RequiredTicks", "AllowedNuisanceTicks"] as const) {
    const v = r[k];
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1) throw new Error(`DLY-1 ASSUME fails: ${k} must be a whole number of ticks above 0`);
  }
  if (c.NuisanceTicks >= c.ReleaseTicks) throw new Error("DLY-1 ASSUME fails: NuisanceTicks must be less than ReleaseTicks");
  for (const k of DLY1_SWITCHES) if (typeof r[k] !== "boolean") throw new Error(`DLY-1 ASSUME fails: ${k} must be Boolean`);
}

export function dly1Spec(c: Dly1Constants, options: ModelOptions = {}): Spec<Dly1State> {
  checkDly1Constants(c);
  const set = (s: Dly1State, ...changes: Partial<Dly1State>[]): Dly1State => Object.assign({}, s, ...changes) as Dly1State;
  const when = (guard: boolean, next: () => Dly1State): readonly Dly1State[] => (guard ? [next()] : []);

  // Fire == INSTANCE FireAlarmRelay WITH latched <- fireLatch: Release == fire \/ latched; PowerPass == ~Release
  const fireRelease = (s: Dly1State) => s.fire || s.fireLatch;
  // Fed == supplyOn /\ (IF FireBypassed THEN TRUE ELSE Fire!PowerPass)
  const fed = (s: Dly1State) => s.supplyOn && (c.FireBypassed ? true : !fireRelease(s));
  // Timer == INSTANCE DelayedEgress WITH powered <- Fed: Released == ~powered \/ phase = "released"
  const timerReleased = (s: Dly1State) => !fed(s) || s.phase === "released";
  // Timer!LocalAlarm
  const localAlarm = (s: Dly1State) => (!fed(s) ? "off" : s.phase === "nuisance" ? "pulsing" : s.phase === "countdown" ? "steady" : "off");
  // Timer!RemoteAlarm == ~powered \/ phase \in {"countdown", "released"}
  const remoteAlarm = (s: Dly1State) => !fed(s) || s.phase === "countdown" || s.phase === "released";
  // Lock == INSTANCE MagLock WITH coil <- (Fed /\ ~Timer!Released): Released == ~coil; Holds == coil /\ doorClosed
  const coil = (s: Dly1State) => fed(s) && !timerReleased(s);
  const lockReleased = (s: Dly1State) => !coil(s);
  const lockHolds = (s: Dly1State) => coil(s) && s.doorClosed;

  // Timer!PowerLost and Timer!PowerReturn: phase' = "armed" /\ elapsed' = 0
  const ARMED: Partial<Dly1State> = { phase: "armed", elapsed: 0 };
  // Timer!Initiate: IF powered /\ phase = "armed" THEN phase' = (IF NuisanceTicks = 0 THEN "countdown" ELSE "nuisance") /\ elapsed' = 0 ELSE UNCHANGED
  const initiate = (s: Dly1State): Pick<Dly1State, "phase" | "elapsed"> =>
    fed(s) && s.phase === "armed" ? { phase: c.NuisanceTicks === 0 ? "countdown" : "nuisance", elapsed: 0 } : { phase: s.phase, elapsed: s.elapsed };
  // Timer!LetGo: a nuisance delay is cancelled; a countdown only with CancelAfterCommit
  const timerLetGo = (s: Dly1State): Pick<Dly1State, "phase" | "elapsed"> =>
    s.phase === "nuisance" || (c.CancelAfterCommit && s.phase === "countdown") ? { phase: "armed", elapsed: 0 } : { phase: s.phase, elapsed: s.elapsed };
  // Timer!Tick
  const timerTick = (s: Dly1State): Pick<Dly1State, "phase" | "elapsed"> => {
    if (!(fed(s) && (s.phase === "nuisance" || s.phase === "countdown"))) return { phase: s.phase, elapsed: s.elapsed };
    const e = s.elapsed + 1;
    return { elapsed: e, phase: e >= c.ReleaseTicks ? "released" : e >= c.NuisanceTicks ? "countdown" : s.phase };
  };

  const press: Action<Dly1State> = {
    name: "Press", // ~pressure /\ pressure' = TRUE /\ Timer!Initiate /\ owed' = (owed \/ phase' = "countdown") /\ age' = IF phase = "armed" THEN 0 ELSE age
    next: (s) => {
      if (s.pressure) return [];
      const t = initiate(s);
      return [set(s, { pressure: true }, t, { owed: s.owed || t.phase === "countdown", age: s.phase === "armed" ? 0 : s.age })];
    },
  };
  const letGo: Action<Dly1State> = {
    name: "LetGo", // pressure /\ pressure' = FALSE /\ Timer!LetGo /\ age' = IF phase = "nuisance" THEN 0 ELSE age
    next: (s) => when(s.pressure, () => set(s, { pressure: false }, timerLetGo(s), { age: s.phase === "nuisance" ? 0 : s.age })),
  };
  const manualOpen: Action<Dly1State> = { name: "ManualOpen", next: (s) => when(s.doorClosed && lockReleased(s), () => set(s, { doorClosed: false })) };
  const close: Action<Dly1State> = { name: "Close", next: (s) => when(!s.doorClosed, () => set(s, { doorClosed: true })) };
  const manualReset: Action<Dly1State> = {
    name: "ManualReset", // ~fire /\ ~fireLatch /\ ~pressure /\ doorClosed /\ Timer!Reset /\ owed' = FALSE /\ age' = 0 /\ releaseRecorded' = FALSE
    next: (s) =>
      when(!s.fire && !s.fireLatch && !s.pressure && s.doorClosed && fed(s) && s.phase === "released", () => set(s, ARMED, { owed: false, age: 0, releaseRecorded: false })),
  };
  const powerLoss: Action<Dly1State> = {
    name: "PowerLoss", // Power!Lose /\ Timer!PowerLost /\ owed' = FALSE /\ age' = 0 /\ UNCHANGED releaseRecorded
    next: (s) => when(s.supplyOn, () => set(s, { supplyOn: false }, ARMED, { owed: false, age: 0 })),
  };
  const powerReturn: Action<Dly1State> = {
    name: "PowerReturn", // Power!Restore /\ Timer!PowerReturn /\ UNCHANGED watchVars
    next: (s) => when(!s.supplyOn, () => set(s, { supplyOn: true }, ARMED)),
  };
  const fireOn: Action<Dly1State> = {
    name: "FireOn", // ~fire /\ fire' = TRUE /\ Fire!Trip /\ IF FireBypassed THEN UNCHANGED <<timerVars,watchVars>> ELSE Timer!PowerLost /\ owed' = FALSE /\ age' = 0
    next: (s) => when(!s.fire, () => set(s, { fire: true, fireLatch: true }, c.FireBypassed ? {} : { ...ARMED, owed: false, age: 0 })),
  };
  const fireOff: Action<Dly1State> = { name: "FireOff", next: (s) => when(s.fire, () => set(s, { fire: false })) }; // the latch stays
  const fireReset: Action<Dly1State> = {
    name: "FireReset", // fireLatch /\ Fire!Reset /\ Timer!PowerReturn /\ UNCHANGED watchVars
    next: (s) => when(s.fireLatch && !s.fire, () => set(s, { fireLatch: false }, ARMED)),
  };
  const tick: Action<Dly1State> = {
    name: "Tick", // Timer!Tick /\ observer updates; always enabled (Timer!Tick's ELSE is UNCHANGED)
    next: (s) => {
      const t = timerTick(s);
      const running = s.phase === "nuisance" || s.phase === "countdown";
      return [
        set(s, t, {
          owed: s.owed || t.phase === "countdown" || t.phase === "released",
          age: running ? (s.age < c.RequiredTicks ? s.age + 1 : s.age) : s.age,
          releaseRecorded: s.releaseRecorded || t.phase === "released",
        }),
      ];
    },
  };

  const isInt = (v: number, hi: number) => Number.isInteger(v) && v >= 0 && v <= hi;
  const invariants: Record<string, (s: Dly1State) => boolean> = {
    TypeOK: (s) =>
      ["supplyOn", "fire", "fireLatch", "pressure", "doorClosed", "owed", "releaseRecorded"].every((k) => typeof s[k] === "boolean") &&
      DLY1_PHASES.includes(s.phase) && isInt(s.elapsed, c.ReleaseTicks) && isInt(s.age, c.RequiredTicks),
    FreeEgress: (s) => !s.doorClosed || enabled(manualOpen, s),
    FireRelease: (s) => !fireRelease(s) || lockReleased(s),
    PowerLossRelease: (s) => s.supplyOn || lockReleased(s),
    SecureAtRest: (s) => !(s.doorClosed && fed(s) && s.phase === "armed") || lockHolds(s),
    Irrevocable: (s) => !(s.owed && fed(s)) || s.phase === "countdown" || s.phase === "released",
    // owed /\ age >= RequiredTicks => Lock!Released (=> binds looser than /\)
    ReleaseByDeadline: (s) => !(s.owed && s.age >= c.RequiredTicks) || lockReleased(s),
    NoEarlyTimedRelease: (s) => !(s.owed && fed(s) && s.age < c.RequiredTicks) || s.phase !== "released",
    AlarmUntilReset: (s) => !(s.owed && fed(s)) || remoteAlarm(s),
    NuisanceBound: (s) => s.phase !== "nuisance" || s.elapsed < c.AllowedNuisanceTicks,
    NuisanceAlarm: (s) => !(fed(s) && s.phase === "nuisance") || localAlarm(s) === "pulsing",
    ManualResetRequired: (s) => !s.releaseRecorded || lockReleased(s),
  };

  return {
    variables: DLY1_VARIABLES,
    // Init == Power!Init /\ Fire!Init /\ Timer!Init /\ fire = FALSE /\ pressure = FALSE /\ doorClosed = TRUE /\ owed = FALSE /\ age = 0 /\ releaseRecorded = FALSE
    init: [{ supplyOn: true, fire: false, fireLatch: false, pressure: false, doorClosed: true, phase: "armed", elapsed: 0, owed: false, age: 0, releaseRecorded: false }],
    actions: [press, letGo, manualOpen, close, manualReset, powerLoss, powerReturn, fireOn, fireOff, fireReset, tick],
    ...pickChecks("DLY-1", invariants, {}, options.invariants ?? DLY1_DESIGN_INVARIANTS, options.properties ?? DLY1_DESIGN_PROPERTIES),
  };
}
