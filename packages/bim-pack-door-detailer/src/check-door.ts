/**
 * From a door to a verdict: the door's Openings hardware set, that set's detailing, the modelled opening's constants,
 * and the exploration of every reachable state. Read-only: nothing here writes the model.
 *
 * The verdict depends only on the opening and its constants, so it is computed once per distinct pair and reused
 * (every opening here stays under a few thousand states even at its largest timers).
 *
 * The rules always explore with the power transfer intact (AllowEPTBreak FALSE). What an open transfer conductor does
 * is fixed by the hardware, not by a setting: MOR-1 loses electrical entry and STA-1's stair side unlocks, while
 * egress survives. Those are cases TLC checked in formal/openings/ (ept-open on both, and MOR-1's
 * egress-with-ept-fault), with their graphs committed; they are not per-door findings.
 */
import { catalogEntryOf, elementTypeValue, type BimElement } from "@permitzip/bim-kernel";
import { doorOf, doorOperation, HARDWARE_SET_TYPE, OPERATION_KEY, quoted, resolveSet, type HardwareSetEntry } from "bim-pack-openings";
import { DEFAULT_TIMERS, DETAILING_DEFAULTS, DETAILING_SCHEMA, type DetailingEntry } from "./detailing";
import { explore, StateBudgetExceeded, type State, type Violation } from "./explore";
import { DETAILING_TYPE, type OpeningId } from "./ids";
import { OPENING_MODELS, type ModelConstants } from "./models";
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

/** The detailing fields each opening reads beyond the exit switch, the outside plate and the timers. */
const OPENING_FIELDS: Readonly<Record<OpeningId, readonly (keyof typeof DETAILING_DEFAULTS)[]>> = {
  "STR-1": [],
  "MOR-1": ["powerTransfer"],
  "STA-1": ["powerTransfer", "fireRelayCuts"],
  "CLS-1": ["powerTransfer", "cardDuringLockdown", "lockdownAfterRestart"],
};

const timersOf = (d: DetailingEntry) => ({
  StrikeTime: d.strikeTimeTicks ?? DEFAULT_TIMERS.strikeTimeTicks,
  EntryWindow: d.entryWindowTicks ?? DEFAULT_TIMERS.entryWindowTicks,
  ExitUnlock: d.exitUnlockTicks ?? DEFAULT_TIMERS.exitUnlockTicks,
});

/** STR-1's constants for a hardware set and its detailing, or why the set can't be read as STR-1. */
export function str1ConstantsFor(set: HardwareSetEntry, detailing: DetailingEntry): Str1Constants | string {
  if (set.electrifiedLock === undefined || set.electrifiedLock === "none") return "the set has no electrified lock for the strike";
  if (set.latching === "none") return "the set has no latch for the strike to hold";
  if (set.closingDevice === "operator") return "a powered operator isn't part of STR-1";
  if (set.mechanicalLock === "several_operations" || set.mechanicalLock === "key_tool_or_knowledge") return "STR-1 assumes a free inside lever; the set's lock isn't";
  return {
    ...timersOf(detailing),
    StrikeFailSecure: set.electrifiedLock === "fail_secure",
    WrongRexInput: detailing.exitSwitchInput === "other_input",
    OutsideToRex: detailing.outsidePlate === "exit_request_input",
    ElectrifiedInside: set.egressSide === "held_when_locked",
  };
}

/** A mortise opening's constants (MOR-1, STA-1, CLS-1), or why the set and detailing can't be read as it. */
function mortiseConstantsFor(id: Exclude<OpeningId, "STR-1">, set: HardwareSetEntry, d: DetailingEntry): ModelConstants | string {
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
    case "STA-1":
      if (d.exitSwitchInput !== "exit_request_input") return "STA-1 models the inside switch on the exit-request input only";
      return {
        ...timersOf(d),
        FireWrongSide: (d.fireRelayCuts ?? DETAILING_DEFAULTS.fireRelayCuts) === "controller_input",
        WrongFailSecure: set.electrifiedLock === "fail_secure",
        BothLevers,
        AllowEPTBreak: false,
      };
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

/** The detailing's opening and its constants for a hardware set, or why the pair can't be read as that opening. */
export function constantsFor(set: HardwareSetEntry, detailing: DetailingEntry): { readonly opening: OpeningId; readonly constants: ModelConstants } | string {
  const id = detailing.opening;
  for (const f of Object.keys(DETAILING_DEFAULTS) as (keyof typeof DETAILING_DEFAULTS)[]) {
    if (detailing[f] !== undefined && !OPENING_FIELDS[id].includes(f)) return `the detailing's ${f} doesn't apply to ${id}`;
  }
  const c = id === "STR-1" ? str1ConstantsFor(set, detailing) : mortiseConstantsFor(id, set, detailing);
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
  const x = explore(model.spec(c), { maxStates: 50_000 });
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
 * another way is a conflict to report, not silence and not a match.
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
 * A detailing whose id names no saved hardware set. The kernel renames a set by moving its record and the doors that
 * name it; the detailing is a record of this add-on that nothing renames, so after a rename (or a delete) it is
 * orphaned and its doors read as not detailed. Null when a set is saved under the detailing's key.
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
  // A stored operation that isn't text is unreadable, not the absent operation's single swing.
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
