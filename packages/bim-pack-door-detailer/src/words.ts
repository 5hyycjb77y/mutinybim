/** Plain words for each opening's properties and actions, as findings print them. Design intent only, not an approval. */
import type { OpeningId } from "./ids";
import type { Str1Property } from "./models/str1";

/** What breaking each STR-1 property means at the door, in a few words. */
export const PROPERTY_MEANING: Readonly<Record<Str1Property, string>> = {
  TypeOK: "a value left its range",
  FreeEgress: "no free exit from inside",
  SecureAtRest: "strike released at rest",
  AuthorizedRelease: "strike released without a card or inside exit",
  NoFalseForcedDoorAlarm: "forced-door alarm on a normal exit",
  FailSecureOnPowerLoss: "strike released with power off",
  FireEgress: "no free exit during a fire alarm",
  FireDoesNotUnlock: "a fire alarm changes the strike",
};

const COMMON = {
  TypeOK: "a value left its range",
  FreeEgress: "no free exit from inside",
  FireEgress: "no free exit during a fire alarm",
} as const;

/** What breaking each property means, opening by opening (one name can mean different hardware in two openings). */
export const PROPERTY_MEANINGS: Readonly<Record<OpeningId, Readonly<Record<string, string>>>> = {
  "STR-1": PROPERTY_MEANING,
  "MOR-1": {
    ...COMMON,
    SecureAtRest: "outside lever unlocked at rest",
    EntryCommandDelivered: "a card or exit leaves the outside lever locked",
    NoFalseForcedDoorAlarm: "forced-door alarm on a normal exit",
    FailSecureOnPowerLoss: "outside lever unlocked with power off",
    FireDoesNotUnlock: "a fire alarm changes the outside lever",
  },
  "STA-1": {
    TypeOK: COMMON.TypeOK,
    FreeEgress: COMMON.FreeEgress,
    FireReentry: "stair side stays locked in a fire alarm",
    PowerLossReentry: "stair side stays locked with power off",
    SecureAtRest: "stair side unlocked at rest",
    NoFireLatchRetraction: "latch retracted in a fire alarm with no lever held",
  },
  "CLS-1": {
    ...COMMON,
    LockdownBlocksElectricalEntry: "outside lever unlocked in lockdown",
    LockCommandRetained: "lockdown lost before an authorised reset",
    SecureAtRest: "outside lever unlocked at rest",
    PowerLossSecure: "outside lever unlocked with power off",
    FireDoesNotUnlock: "a fire alarm changes the outside lever",
  },
  "MAG-1": {
    TypeOK: COMMON.TypeOK,
    FreeEgress: "the exit button doesn't free the door from inside",
    FireRelease: "mag lock stays powered in a fire alarm",
    AllPowerLossRelease: "mag lock holds with all power off",
    SensorLossRelease: "mag lock holds when the exit sensor loses power",
    PIRRelease: "exit sensor detects but the mag lock stays powered",
    ButtonRelease: "exit button pressed but the mag lock stays powered",
    SecureAtRest: "mag lock released at rest",
  },
  "DLY-1": {
    TypeOK: COMMON.TypeOK,
    // Short: a DLY-1 finding carries long step lists and must fit one message.
    FreeEgress: "the delay holds the door at rest",
    FireRelease: "mag lock stays powered in a fire alarm",
    PowerLossRelease: "mag lock holds with power off",
    SecureAtRest: "mag lock released at rest",
    Irrevocable: "committed exit cancelled",
    ReleaseByDeadline: "not released by the required delay",
    NoEarlyTimedRelease: "released before the required delay has run",
    AlarmUntilReset: "remote alarm off before the reset",
    NuisanceAlarm: "local alarm not pulsing during the nuisance delay",
    NuisanceBound: "nuisance delay longer than permitted",
    ManualResetRequired: "relocks after a release without a manual reset",
  },
  "ELR-2": {
    TypeOK: COMMON.TypeOK,
    FreeEgress: "the push bar doesn't open the door from inside",
    FireRelatches: "latch stays retracted in a fire alarm",
    NoUnauthorizedRetraction: "latch retracted without a card or the schedule",
    SecureAtRest: "latch retracted at rest",
    PowerLossRelatches: "latch stays retracted with power off",
    RequestServedByBound: "a card doesn't retract the latch in time",
    NewStrokeStartsAtZero: "a new retraction stroke doesn't start from zero",
  },
  "LE-1": {
    NoMotorAgainstLockedStrike: "operator opens against a locked strike",
    NoReleaseFromOutsideWithoutCard: "strike released from outside without a card",
    AllowedReleaseCauseWhileAccessibilityOff: "strike released without a card or exit while the operator is off",
    NoPoweredOpenDuringFire: "operator opens during a fire alarm",
    NoCommandedReleaseWithoutSecurityPower: "strike released with its supply off",
    ManualUseActionEnabledAtRest: "the door can't be opened by hand at rest",
    NoMotorStartWhileLocked: "operator starts while the strike is locked",
    AccessibilityLossDoesNotCreateOrExtendRelease: "operator power loss starts or extends a release",
    // Short: the property's name is long and the qualification message must still reach the steps.
    NoMotorAgainstHeldLatchAcrossPowerStates: "strike relocks under the operator",
    AllPowerExit: "with all power off, the door can't be opened by hand",
  },
  "ELR-1": {
    TypeOK: COMMON.TypeOK,
    FreeEgress: "the push bar doesn't open the door from inside",
    NoMotorAgainstHeldLatch: "operator opens against a held latch",
    FireStopsOperator: "operator opens during a fire alarm",
    FireCancelsRetraction: "latch retraction stays on in a fire alarm",
    SecureAtRest: "latch retracted at rest",
    RequestServedByBound: "a plate press doesn't open the door in time",
    NewStrokeStartsAtZero: "a new retraction stroke doesn't start from zero",
  },
};

export function meaningOf(opening: OpeningId, property: string): string {
  return PROPERTY_MEANINGS[opening][property] ?? property;
}

/** Each action as one step of a counterexample (STR-1's words; other openings override a few below). */
export const STEP_WORDS: Readonly<Record<string, string>> = {
  Card: "card",
  InsideOpen: "inside exit",
  OutsideOpen: "opened from outside",
  OutsidePress: "outside plate",
  Close: "door closes",
  HonourExit: "controller releases strike",
  DropExit: "exit request lost",
  PowerLoss: "power off",
  PowerReturn: "power back",
  FireOn: "fire alarm",
  FireOff: "alarm reset",
  Tick: "0.5 s passes",
  StairSideOpen: "opened from stair side",
  EPTBreak: "transfer conductor opens",
  EPTRepair: "transfer repaired",
  InsideLock: "lockdown",
  AuthReset: "authorised reset",
  Motion: "exit sensor detects",
  PressExit: "exit button pressed",
  ReleaseExit: "exit button let go",
  ExitByButton: "exit by the button",
  ManualOpen: "door opened",
  MainLoss: "main supply off",
  MainReturn: "main supply back",
  BatteryLoss: "standby battery off",
  BatteryReturn: "standby battery back",
  SensorLoss: "exit sensor power off",
  SensorReturn: "exit sensor power back",
  FireReset: "fire relay reset",
  Press: "bar pushed",
  LetGo: "bar let go",
  ManualReset: "manual reset",
  StartSchedule: "dogging schedule starts",
  EndSchedule: "dogging schedule ends",
  Egress: "push bar used",
  ReleaseBar: "bar let go",
  OutsideRequest: "outside contact closes",
  Honour: "controller retracts latch",
  Drop: "exit request lost",
  Dog: "dogged by key",
  Undog: "undogged",
  OutsidePlate: "outside plate",
  InsidePlate: "inside plate",
  SecurityLoss: "lock supply off",
  SecurityReturn: "lock supply back",
  AccessLoss: "operator supply off",
  AccessReturn: "operator supply back",
  OpenEPT: "transfer conductor opens",
  RepairEPT: "transfer repaired",
  SecPowerLoss: "lock supply off",
  SecPowerReturn: "lock supply back",
  AccPowerLoss: "operator supply off",
  AccPowerReturn: "operator supply back",
  ManualClose: "door let close",
  AckHonourBeforeRelease: "controller acknowledges the request",
  AckPanelRelease: "controller releases strike after acknowledging",
  AckDry3: "acknowledged release reaches the sequencer",
};

const STEP_OVERRIDES: Readonly<Partial<Record<OpeningId, Readonly<Record<string, string>>>>> = {
  "MOR-1": { HonourExit: "controller unlocks" },
  "STA-1": { HonourExit: "controller unlocks stair side" },
  "CLS-1": { HonourExit: "controller unlocks" },
  // MAG-1's fire relay latches: the alarm clearing doesn't reset it (FireReset does).
  "MAG-1": { FireOff: "alarm clears" },
  // DLY-1's counterexamples run tick by tick (a 15 s delay is 30 ticks), so a tick is written short.
  "DLY-1": { FireOff: "alarm clears", Tick: "0.5 s" },
  // ELR-1's honoured exit request retracts the exit device's latch; LE-1's leaf is opened by hand when not powered.
  // Both run an operator cycle tick by tick, so a tick is written short, as DLY-1's is.
  "ELR-1": { HonourExit: "controller retracts latch", Tick: "0.5 s" },
  "LE-1": { ManualOpen: "door opened by hand", Tick: "0.5 s" },
};

export function stepWords(action: string, opening: OpeningId = "STR-1"): string {
  return STEP_OVERRIDES[opening]?.[action] ?? STEP_WORDS[action] ?? action;
}
