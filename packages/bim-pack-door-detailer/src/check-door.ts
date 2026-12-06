/**
 * From a door to a verdict: the door's Openings hardware set, that set's detailing, the modelled opening's constants,
 * and the exploration of every reachable state. Read-only: nothing here writes the model.
 *
 * The verdict depends only on the opening and its constants, so it is computed once per distinct pair and reused.
 * STR-1, MOR-1, STA-1 and CLS-1 stay under a few thousand states even at their largest timers. MAG-1 is bigger:
 * 35,184 states as designed (about 0.3 s on a laptop) and at most 79,104 at the largest timers the mapping passes, so
 * its first verdict for a set of constants can take longer than one edit's lint budget; the kernel then skips that
 * lint block (never the save), and the cached verdict answers the next call. DLY-1 is small (276 states as designed,
 * 508 at its largest settings). The step 5 openings sit between: ELR-2 158 states as designed (at most 22,696), LE-1
 * 4,299 (at most 41,306) and ELR-1 4,652 (at most 49,655, about 1 s).
 *
 * The rules always explore with the power transfer intact (AllowEPTBreak FALSE; on ELR-1 and ELR-2 InitialEPTBroken and
 * AllowEPTFault FALSE). What an open transfer conductor does is fixed by the hardware, not by a setting: MOR-1 loses
 * electrical entry and STA-1's stair side unlocks, while egress survives. Those are cases TLC checked in
 * formal/openings/ (ept-open on both, and MOR-1's egress-with-ept-fault; ELR-1's and ELR-2's EPT cases), not per-door
 * findings. In the same way ELR-1 is explored with its lock supply lost at rest only (AllowMidCyclePowerLoss FALSE) and
 * LE-1 with a controller that keeps every exit request (DropExitRequests FALSE): a supply that drops mid-cycle and a
 * controller that loses requests are hardware failures with their own committed cases, not settings. LE-1's mid-cycle
 * supply loss is reported anyway, as its qualification check (src/qualification.ts).
 */
import { catalogEntryOf, elementTypeValue, type BimElement } from "@permitzip/bim-kernel";
import { doorOf, doorOperation, HARDWARE_SET_TYPE, OPERATION_KEY, quoted, resolveSet, type HardwareSetEntry } from "bim-pack-openings";
import {
  DEFAULT_RETRACTION_TICKS,
  DEFAULT_TIMERS,
  DETAILING_DEFAULTS,
  DETAILING_SCHEMA,
  DLY1_DEFAULT_TIMERS,
  ELR1_DEFAULT_TIMERS,
  ELR2_DEFAULT_TIMERS,
  LE1_DEFAULT_TIMERS,
  MAG1_DEFAULT_TIMERS,
  TIMER_FIELDS,
  type DetailingEntry,
} from "./detailing";
import { explore, StateBudgetExceeded, type State, type Violation } from "./explore";
import { DETAILING_TYPE, type OpeningId } from "./ids";
import { OPENING_MODELS, type ModelConstants } from "./models";
import { DLY1_NUISANCE_CHOICES } from "./models/dly1";
import type { Str1Constants } from "./models/str1";

type Elements = Readonly<Record<string, BimElement>>;

export interface ModelVerdict {
  readonly opening: OpeningId;
  readonly constants: ModelConstants;
  readonly generated: number;
  readonly distinct: number;
  /** Every broken property with a shortest counterexample, shortest first (ties in design.cfg's order). */
  readonly violations: readonly Violation<State>[];
}

export type DoorCheck =
  /** Not this add-on's door: no door, no readable hardware set (Openings reports that), or no detailing for the set. */
  | { readonly s: "not_detailed" }
  | { readonly s: "not_checked"; readonly setId: string; readonly reason: string }
  | { readonly s: "checked"; readonly setId: string; readonly detailing: DetailingEntry; readonly verdict: ModelVerdict };

type OptionalField = keyof typeof DETAILING_DEFAULTS | (typeof TIMER_FIELDS)[number];
const OPTIONAL_FIELDS: readonly OptionalField[] = [...(Object.keys(DETAILING_DEFAULTS) as (keyof typeof DETAILING_DEFAULTS)[]), ...TIMER_FIELDS];
const PANEL_TIMER_FIELDS = ["strikeTimeTicks", "entryWindowTicks", "exitUnlockTicks"] as const;

/** The optional detailing fields each opening reads (beyond the exit switch and the outside plate, which all have). */
const OPENING_FIELDS: Readonly<Record<OpeningId, readonly OptionalField[]>> = {
  "STR-1": [...PANEL_TIMER_FIELDS],
  "MOR-1": ["powerTransfer", ...PANEL_TIMER_FIELDS],
  "STA-1": ["powerTransfer", "fireRelayCuts", ...PANEL_TIMER_FIELDS],
  "CLS-1": ["powerTransfer", "cardDuringLockdown", "lockdownAfterRestart", ...PANEL_TIMER_FIELDS],
  "MAG-1": ["fireRelayCuts", "pushButtonCuts", "sensorRelayMode", "strikeTimeTicks", "sensorHoldTicks", "pushButtonHoldTicks"],
  "DLY-1": ["fireRelayCuts", "initiatingContact", "nuisanceDelayTicks", "egressDelayTicks"],
  "ELR-2": ["powerTransfer", "fireRelayCuts", "mechanicalDogging", "retractionTicks", ...PANEL_TIMER_FIELDS],
  "LE-1": ["sequencerWait", "actuateGate", "fireInputTo", ...PANEL_TIMER_FIELDS],
  "ELR-1": ["powerTransfer", "fireRelayCuts", "sequencerWait", "actuateGate", "retractionMonitor", "retractionTicks", ...PANEL_TIMER_FIELDS],
};

const timersOf = (d: DetailingEntry, defaults: { readonly strikeTimeTicks: number; readonly entryWindowTicks: number; readonly exitUnlockTicks: number } = DEFAULT_TIMERS) => ({
  StrikeTime: d.strikeTimeTicks ?? defaults.strikeTimeTicks,
  EntryWindow: d.entryWindowTicks ?? defaults.entryWindowTicks,
  ExitUnlock: d.exitUnlockTicks ?? defaults.exitUnlockTicks,
});

/** STR-1's constants for a hardware set and its detailing, or why the set can't be read as STR-1. */
export function str1ConstantsFor(set: HardwareSetEntry, detailing: DetailingEntry): Str1Constants | string {
  if (set.electrifiedLock === undefined || set.electrifiedLock === "none") return "the set has no electrified lock for the strike";
  if (set.latching === "none") return "the set has no latch for the strike to hold";
  if (set.closingDevice === "operator") return "a powered operator isn't part of STR-1";
  if (set.mechanicalLock === "several_operations" || set.mechanicalLock === "key_tool_or_knowledge") return "STR-1 assumes a free inside lever; the set's lock isn't";
  if (detailing.outsidePlate === "entry_permit") return "STR-1 has no sequencer for an entry-permit plate";
  return {
    ...timersOf(detailing),
    StrikeFailSecure: set.electrifiedLock === "fail_secure",
    WrongRexInput: detailing.exitSwitchInput === "other_input",
    OutsideToRex: detailing.outsidePlate === "exit_request_input",
    ElectrifiedInside: set.egressSide === "held_when_locked",
  };
}

/** A mortise opening's constants (MOR-1, STA-1, CLS-1), or why the set and detailing can't be read as it. */
function mortiseConstantsFor(id: Exclude<OpeningId, "STR-1" | "MAG-1" | "DLY-1" | "ELR-2" | "LE-1" | "ELR-1">, set: HardwareSetEntry, d: DetailingEntry): ModelConstants | string {
  if (set.electrifiedLock === undefined || set.electrifiedLock === "none") return "the set has no electrified lock for the mortise";
  if (set.latching === "none") return "the set has no latch for the mortise to hold";
  if (set.closingDevice === "operator") return `a powered operator isn't part of ${id}`;
  if (set.mechanicalLock === "several_operations" || set.mechanicalLock === "key_tool_or_knowledge") return `${id} assumes a free inside lever; the set's lock isn't`;
  if (d.outsidePlate !== "none") return `${id} has no outside plate`;
  if ((d.powerTransfer ?? DETAILING_DEFAULTS.powerTransfer) === "none") return "a mortise in the leaf needs a power transfer, and the detailing has none";
  // An electrified function that controls the inside lever too: the egress side is held when locked.
  const BothLevers = set.egressSide === "held_when_locked";
  switch (id) {
    case "MOR-1":
      if (set.electrifiedLock !== "fail_secure") return "MOR-1 models an EU (fail-secure) mortise; the set's lock is fail-safe";
      return { ...timersOf(d), WrongRexInput: d.exitSwitchInput === "other_input", BothLevers, AllowEPTBreak: false };
    case "STA-1": {
      if (d.exitSwitchInput !== "exit_request_input") return "STA-1 models the inside switch on the exit-request input only";
      const fire = d.fireRelayCuts ?? DETAILING_DEFAULTS.fireRelayCuts;
      if (fire === "main_supply_only") return "STA-1 models one final DC bus, so its fire relay can't cut the main supply only";
      return {
        ...timersOf(d),
        FireWrongSide: fire === "controller_input",
        WrongFailSecure: set.electrifiedLock === "fail_secure",
        BothLevers,
        AllowEPTBreak: false,
      };
    }
    case "CLS-1":
      if (set.electrifiedLock !== "fail_secure") return "CLS-1 models an EU (fail-secure) mortise; the set's lock is fail-safe";
      return {
        ...timersOf(d),
        BothLevers,
        RexUnlocks: d.exitSwitchInput === "exit_request_input",
        IgnoreLockdown: (d.cardDuringLockdown ?? DETAILING_DEFAULTS.cardDuringLockdown) === "granted",
        RestartClearsLockdown: (d.lockdownAfterRestart ?? DETAILING_DEFAULTS.lockdownAfterRestart) === "cleared",
      };
  }
}

/**
 * MAG-1's constants, or why the set and detailing can't be read as it. A fail-safe mag lock on the frame holds the
 * leaf on both sides, so the set must say its fail-safe lock holds the egress side; the release paths (the exit
 * sensor, the exit button, the fire relay, loss of power) come from the detailing.
 */
function mag1ConstantsFor(set: HardwareSetEntry, d: DetailingEntry): ModelConstants | string {
  if (set.electrifiedLock === undefined || set.electrifiedLock === "none") return "the set has no electrified lock for the mag lock";
  if (set.electrifiedLock !== "fail_safe") return "MAG-1 models a fail-safe mag lock; the set's lock is fail-secure";
  if (set.egressSide !== "held_when_locked") return "the mag lock holds the leaf on both sides; the set says its egress side is free";
  if (set.closingDevice === "operator") return "a powered operator isn't part of MAG-1";
  if (set.mechanicalLock === "several_operations" || set.mechanicalLock === "key_tool_or_knowledge") return "MAG-1 assumes no other lock holds the egress side; the set's lock does";
  // P13 F1: MAG-1 has no variable for a second, mechanical lock, so a one-operation lock in the set would be erased.
  if (set.mechanicalLock === "one_operation") return "MAG-1 doesn't model the set's separate mechanical lock";
  if (d.outsidePlate !== "none") return "MAG-1 has no outside plate";
  if (d.exitSwitchInput === "exit_request_input") return "MAG-1 models the exit sensor in lock power or on an indication input only";
  const fire = d.fireRelayCuts ?? DETAILING_DEFAULTS.fireRelayCuts;
  if (fire === "controller_input") return "MAG-1 models the fire relay cutting lock power or the main supply only";
  const grant = d.strikeTimeTicks ?? MAG1_DEFAULT_TIMERS.strikeTimeTicks;
  const maxGrant = OPENING_MODELS["MAG-1"].timerLimits.GrantTicks!;
  if (grant > maxGrant) return `MAG-1 checks a card grant of at most ${maxGrant} ticks; the detailing's strikeTimeTicks is ${grant}`;
  return {
    GrantTicks: grant,
    RexTicks: d.sensorHoldTicks ?? MAG1_DEFAULT_TIMERS.sensorHoldTicks,
    PushTicks: d.pushButtonHoldTicks ?? MAG1_DEFAULT_TIMERS.pushButtonHoldTicks,
    RexWrongInput: d.exitSwitchInput === "other_input",
    ButtonBypassed: (d.pushButtonCuts ?? DETAILING_DEFAULTS.pushButtonCuts) === "controller_input",
    FireWrongSide: fire === "main_supply_only",
    RexFailSafe: (d.sensorRelayMode ?? DETAILING_DEFAULTS.sensorRelayMode) === "fail_safe",
  };
}

/**
 * DLY-1's constants, or why the set and detailing can't be read as it. A fail-safe mag lock under a delayed-egress
 * controller holds the leaf on both sides; the bar's initiating contact, the fire relay and the controller's two delays
 * come from the detailing. The design's required release (15 s) and permitted nuisance delay (2 s) are DLY-1's
 * design.cfg values, not settings: a controller set longer than either is a setting fault the model reports.
 */
function dly1ConstantsFor(set: HardwareSetEntry, d: DetailingEntry): ModelConstants | string {
  if (set.electrifiedLock === undefined || set.electrifiedLock === "none") return "the set has no electrified lock for the delayed-egress mag lock";
  if (set.electrifiedLock !== "fail_safe") return "DLY-1 models a fail-safe mag lock under a delayed-egress controller; the set's lock is fail-secure";
  if (set.egressSide !== "held_when_locked") return "the delayed-egress mag lock holds the leaf on both sides; the set says its egress side is free";
  if (set.closingDevice === "operator") return "a powered operator isn't part of DLY-1";
  if (set.mechanicalLock === "several_operations" || set.mechanicalLock === "key_tool_or_knowledge") return "DLY-1 assumes no other lock holds the egress side; the set's lock does";
  // P13 F1, as for MAG-1: DLY-1 has no variable for a second, mechanical lock.
  if (set.mechanicalLock === "one_operation") return "DLY-1 doesn't model the set's separate mechanical lock";
  if (d.outsidePlate !== "none") return "DLY-1 has no outside plate";
  if (d.exitSwitchInput !== "other_input") return "DLY-1 models the bar's initiating contact on the delayed-egress controller's input (other_input) only";
  const fire = d.fireRelayCuts ?? DETAILING_DEFAULTS.fireRelayCuts;
  if (fire === "main_supply_only") return "DLY-1 models one supply, so its fire relay can't cut the main supply only";
  const design = OPENING_MODELS["DLY-1"].design;
  const nuisance = d.nuisanceDelayTicks ?? DLY1_DEFAULT_TIMERS.nuisanceDelayTicks;
  if (!DLY1_NUISANCE_CHOICES.includes(nuisance)) return `DLY-1 checks a nuisance delay of 0, 2, 4 or 6 ticks (0 to 3 s); the detailing's nuisanceDelayTicks is ${nuisance}`;
  const total = d.egressDelayTicks ?? DLY1_DEFAULT_TIMERS.egressDelayTicks;
  if (total !== 30 && total !== 60) return `DLY-1 checks a total delay of 30 or 60 ticks (15 or 30 s); the detailing's egressDelayTicks is ${total}`;
  return {
    NuisanceTicks: nuisance,
    ReleaseTicks: total,
    RequiredTicks: design.RequiredTicks!,
    AllowedNuisanceTicks: design.AllowedNuisanceTicks!,
    CancelAfterCommit: (d.initiatingContact ?? DETAILING_DEFAULTS.initiatingContact) === "initiate_and_reset",
    FireBypassed: fire === "controller_input",
  };
}

/** An ELR exit device (ELR-1, ELR-2): the set's lock is the device's latch retraction, so the set must describe one. */
function exitDeviceRefusal(id: "ELR-1" | "ELR-2", set: HardwareSetEntry): string | null {
  if (set.electrifiedLock === undefined || set.electrifiedLock === "none") return "the set has no electrified lock for the exit device's latch retraction";
  if (set.electrifiedLock !== "fail_secure") return `${id} models electric latch retraction, which relatches with power off (fail-secure); the set's lock is fail-safe`;
  if (set.latching !== "panic_hardware" && set.latching !== "fire_exit_hardware") return `${id} models an exit device; the set's latching isn't panic or fire exit hardware`;
  if (set.egressSide === "held_when_locked") return "the push bar always opens the door from inside; the set says its egress side is held";
  // P13 F1, as for MAG-1: neither ELR opening has a variable for a separate one-operation lock.
  if (set.mechanicalLock === "one_operation") return `${id} doesn't model the set's separate mechanical lock`;
  return null;
}

/** ELR-1's and ELR-2's shared wiring: the power transfer and the fire relay. */
function exitDeviceWiring(id: "ELR-1" | "ELR-2", d: DetailingEntry): { readonly FireBypass: boolean } | string {
  if ((d.powerTransfer ?? DETAILING_DEFAULTS.powerTransfer) === "none") return "an exit device in the leaf needs a power transfer, and the detailing has none";
  const fire = d.fireRelayCuts ?? DETAILING_DEFAULTS.fireRelayCuts;
  if (fire === "main_supply_only") return `${id} models one supply for the exit device, so its fire relay can't cut the main supply only`;
  return { FireBypass: fire === "controller_input" };
}

/** A set lock that keeps the push bar from opening the door: an added independent lock (ExtraDeadbolt). */
const extraLock = (set: HardwareSetEntry) => set.mechanicalLock === "several_operations" || set.mechanicalLock === "key_tool_or_knowledge";

/**
 * ELR-2's constants, or why the set and detailing can't be read as it: an exit device with electric latch retraction
 * through a power transfer, momentary retraction on a card, electrical dogging on a schedule, no operator. The push bar
 * is the exit; the device's own switch only signals (other_input).
 */
function elr2ConstantsFor(set: HardwareSetEntry, d: DetailingEntry): ModelConstants | string {
  const refused = exitDeviceRefusal("ELR-2", set);
  if (refused !== null) return refused;
  if (set.closingDevice === "operator") return "a powered operator isn't part of ELR-2";
  if (d.exitSwitchInput !== "other_input") return "ELR-2 models the exit device's own switch on a monitoring input (other_input) only";
  if (d.outsidePlate === "entry_permit") return "ELR-2 has no sequencer for an entry-permit plate";
  const wiring = exitDeviceWiring("ELR-2", d);
  if (typeof wiring === "string") return wiring;
  return {
    ...timersOf(d, ELR2_DEFAULT_TIMERS),
    RetractionTicks: d.retractionTicks ?? DEFAULT_RETRACTION_TICKS,
    ServiceBound: OPENING_MODELS["ELR-2"].design.ServiceBound!,
    InitialEPTBroken: false,
    FireBypass: wiring.FireBypass,
    MechanicalDogAllowed: (d.mechanicalDogging ?? DETAILING_DEFAULTS.mechanicalDogging) === "key_dogging",
    WrongRexInput: d.outsidePlate === "exit_request_input",
    ExtraDeadbolt: extraLock(set),
  };
}

/** The sequencer's wait as the model's mode constants, or why the opening doesn't model it. */
function waitModes(id: "ELR-1" | "LE-1", d: DetailingEntry): { NativeGate: boolean; TimerOrConfirm: boolean; EdgeWait: boolean; AckWait: boolean } | string {
  const wait = d.sequencerWait ?? DETAILING_DEFAULTS.sequencerWait;
  if (id === "ELR-1" && (wait === "edge" || wait === "acknowledged")) return "ELR-1's sequencer waits for the latch monitor, a timer or its own gate, not an edge or acknowledgement";
  return { NativeGate: wait === "own_gate", TimerOrConfirm: wait === "timer_or_release", EdgeWait: wait === "edge", AckWait: wait === "acknowledged" };
}

/**
 * ELR-1's constants, or why the set and detailing can't be read as it: a low-energy operator on an ELR exit device. The
 * inside plate reaches the controller's exit-request input and the sequencer; the outside plate reaches the sequencer
 * through the entry permit; the latch monitor feeds the sequencer's wait and, in series, ACTUATE. The sequencer's and
 * operator's own settings, and the service bound, are the design's.
 */
function elr1ConstantsFor(set: HardwareSetEntry, d: DetailingEntry): ModelConstants | string {
  const refused = exitDeviceRefusal("ELR-1", set);
  if (refused !== null) return refused;
  if (set.closingDevice !== "operator") return "ELR-1 models a low-energy operator on the exit device; the set has no operator";
  if (d.exitSwitchInput !== "exit_request_input") return "ELR-1 models the inside plate on the controller's exit-request input (and the sequencer) only";
  if (d.outsidePlate !== "entry_permit") return "ELR-1 models the outside plate through the controller's entry permit to the sequencer only";
  const wiring = exitDeviceWiring("ELR-1", d);
  if (typeof wiring === "string") return wiring;
  const modes = waitModes("ELR-1", d);
  if (typeof modes === "string") return modes;
  const design = OPENING_MODELS["ELR-1"].design;
  return {
    ...timersOf(d, ELR1_DEFAULT_TIMERS),
    OpDelay: design.OpDelay!,
    WaitLimit: design.WaitLimit!,
    CXHold: design.CXHold!,
    NativeGate: modes.NativeGate,
    TimerOrConfirm: modes.TimerOrConfirm,
    FullOpen: design.FullOpen!,
    HoldOpen: design.HoldOpen!,
    LatchClear: design.LatchClear!,
    RetractionTicks: d.retractionTicks ?? DEFAULT_RETRACTION_TICKS,
    ServiceBound: design.ServiceBound!,
    EarlyMonitor: (d.retractionMonitor ?? DETAILING_DEFAULTS.retractionMonitor) === "early_signal",
    BypassGate: (d.actuateGate ?? DETAILING_DEFAULTS.actuateGate) === "bypassed",
    InitialEPTBroken: false,
    AllowEPTFault: false,
    AllowMidCyclePowerLoss: false,
    FireBypass: wiring.FireBypass,
    ExtraDeadbolt: extraLock(set),
  };
}

/**
 * LE-1's constants, or why the set and detailing can't be read as it: a low-energy operator and a fail-secure strike,
 * each side on its own supply. The inside plate reaches the controller's exit-request input and the sequencer; the
 * outside plate reaches the sequencer through the entry permit (or, miswired, the exit-request input too). The
 * sequencer's and operator's own settings are the design's.
 */
function le1ConstantsFor(set: HardwareSetEntry, d: DetailingEntry): ModelConstants | string {
  if (set.electrifiedLock === undefined || set.electrifiedLock === "none") return "the set has no electrified lock for the strike";
  if (set.electrifiedLock !== "fail_secure") return "LE-1 models a fail-secure strike; the set's lock is fail-safe";
  if (set.latching === "none") return "the set has no latch for the strike to hold";
  if (set.egressSide === "held_when_locked") return "LE-1 assumes a free exit by hand (the strike holds the outside only); the set says its egress side is held";
  if (set.closingDevice !== "operator") return "LE-1 models a low-energy operator; the set has no operator";
  if (extraLock(set)) return "LE-1 assumes a free exit by hand; the set's lock isn't";
  // P13 F1, as for MAG-1: LE-1 has no variable for a separate one-operation lock.
  if (set.mechanicalLock === "one_operation") return "LE-1 doesn't model the set's separate mechanical lock";
  if (d.exitSwitchInput !== "exit_request_input") return "LE-1 models the inside plate on the controller's exit-request input (and the sequencer) only";
  if (d.outsidePlate === "none") return "LE-1 models an outside plate, through the entry permit (or miswired to the exit-request input)";
  const modes = waitModes("LE-1", d);
  if (typeof modes === "string") return modes;
  const design = OPENING_MODELS["LE-1"].design;
  return {
    ...timersOf(d, LE1_DEFAULT_TIMERS),
    OpDelay: design.OpDelay!,
    WaitLimit: design.WaitLimit!,
    CXHold: design.CXHold!,
    ...modes,
    LatchClear: design.LatchClear!,
    FullOpen: design.FullOpen!,
    HoldOpen: design.HoldOpen!,
    ActuateGated: (d.actuateGate ?? DETAILING_DEFAULTS.actuateGate) === "release_in_series",
    FireOnCX: (d.fireInputTo ?? DETAILING_DEFAULTS.fireInputTo) === "sequencer",
    MiswireOutsideToExit: d.outsidePlate === "exit_request_input",
    DropExitRequests: false,
  };
}

/** The detailing's opening and its constants for a hardware set, or why the pair can't be read as that opening. */
export function constantsFor(set: HardwareSetEntry, detailing: DetailingEntry): { readonly opening: OpeningId; readonly constants: ModelConstants } | string {
  const id = detailing.opening;
  for (const f of OPTIONAL_FIELDS) {
    if (detailing[f] !== undefined && !OPENING_FIELDS[id].includes(f)) return `the detailing's ${f} doesn't apply to ${id}`;
  }
  if (id !== "MAG-1" && detailing.exitSwitchInput === "lock_power") return `${id} models the inside switch on a controller input, not in the lock's power`;
  const c =
    id === "STR-1"
      ? str1ConstantsFor(set, detailing)
      : id === "MAG-1"
        ? mag1ConstantsFor(set, detailing)
        : id === "DLY-1"
          ? dly1ConstantsFor(set, detailing)
          : id === "ELR-2"
            ? elr2ConstantsFor(set, detailing)
            : id === "ELR-1"
              ? elr1ConstantsFor(set, detailing)
              : id === "LE-1"
                ? le1ConstantsFor(set, detailing)
                : mortiseConstantsFor(id, set, detailing);
  return typeof c === "string" ? c : { opening: id, constants: c as unknown as ModelConstants };
}

const CACHE_LIMIT = 64;
const cache = new Map<string, ModelVerdict>();

/** The opening explored under `c`, every design.cfg check made. */
export function modelVerdict(opening: OpeningId, c: ModelConstants): ModelVerdict {
  const key = `${opening} ${JSON.stringify(c)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const model = OPENING_MODELS[opening];
  const order: readonly string[] = [...model.designInvariants, ...model.designProperties];
  const x = explore(model.spec(c), { maxStates: model.maxStates });
  const violations = [...x.violations].sort((a, b) => a.trace.length - b.trace.length || order.indexOf(a.property) - order.indexOf(b.property));
  const verdict: ModelVerdict = { opening, constants: c, generated: x.generated, distinct: x.distinct, violations };
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, verdict);
  return verdict;
}

/** STR-1 explored under `c`, every design.cfg property checked. */
export function str1Verdict(c: Str1Constants): ModelVerdict {
  return modelVerdict("STR-1", c as unknown as ModelConstants);
}

/** A detailing filed under the set's key but spelled another way ("hw-1" for set "HW-1"): present, never attached. */
export interface SpellingConflict {
  readonly s: "spelling_conflict";
  readonly storedId: string;
}

/**
 * The detailing saved for a set id, as stored; "unreadable" when a record is there but doesn't parse. The kernel files
 * "hw-1" and "HW-1" under one key; a detailing applies only to the set whose id it spells exactly, and one spelled
 * another way is a conflict to report (P13 F3), not silence and not a match.
 */
export function detailingOf(elements: Elements, setId: string): DetailingEntry | SpellingConflict | "none" | "unreadable" {
  const stored = catalogEntryOf(elements, DETAILING_TYPE, setId);
  if (!stored) return "none";
  const storedId = Reflect.get(stored, "id");
  if (typeof storedId === "string" && storedId !== setId) return { s: "spelling_conflict", storedId };
  const parsed = DETAILING_SCHEMA.safeParse(stored);
  return parsed.success ? parsed.data : "unreadable";
}

/**
 * P13 F2: a detailing whose id names no saved hardware set. The kernel renames a set by moving its record and the
 * doors that name it; the detailing is a record of this add-on that nothing renames, so after a rename (or a delete)
 * it is orphaned and its doors read as not detailed. Null when a set is saved under the detailing's key.
 */
export function orphanedDetailingId(elements: Elements, el: BimElement): string | null {
  if (el.kind !== "service_catalog") return null;
  const entry = Reflect.get(el, "entry");
  if (typeof entry !== "object" || entry === null || Reflect.get(entry, "type") !== DETAILING_TYPE) return null;
  const id = Reflect.get(entry, "id");
  if (typeof id !== "string") return null;
  return catalogEntryOf(elements, HARDWARE_SET_TYPE, id) ? null : id;
}

export function checkDoor(elements: Elements, el: BimElement): DoorCheck {
  const door = doorOf(el);
  if (!door) return { s: "not_detailed" };
  const set = resolveSet(elements, door);
  if (set.s !== "ok") return { s: "not_detailed" };
  const detailing = detailingOf(elements, set.id);
  if (detailing === "none") return { s: "not_detailed" };
  if (detailing === "unreadable") return { s: "not_checked", setId: set.id, reason: "its detailing record can't be read" };
  if ("s" in detailing) return { s: "not_checked", setId: set.id, reason: `its detailing is saved as ${quoted(detailing.storedId, 24)}, not the set's id ${quoted(set.id, 24)}` };
  const id = detailing.opening;
  // P13 F4: a stored operation that isn't text is unreadable, not the absent operation's single swing.
  const op = elementTypeValue(elements, door, OPERATION_KEY);
  if (op !== undefined && op !== null && typeof op !== "string") return { s: "not_checked", setId: set.id, reason: "the door's stored operation can't be read" };
  const leaves = doorOperation(elements, door).leaves;
  if (leaves === "pair") return { s: "not_checked", setId: set.id, reason: `the door is a pair; ${id} models one leaf` };
  if (leaves === "not_checked") return { s: "not_checked", setId: set.id, reason: `the door's operation isn't one ${id} models` };
  const read = constantsFor(set.entry, detailing);
  if (typeof read === "string") return { s: "not_checked", setId: set.id, reason: read };
  try {
    return { s: "checked", setId: set.id, detailing, verdict: modelVerdict(read.opening, read.constants) };
  } catch (e) {
    if (e instanceof StateBudgetExceeded) return { s: "not_checked", setId: set.id, reason: "the model is larger than the lint budget" };
    throw e;
  }
}
