/**
 * From a door to a verdict: the door's Openings hardware set, that set's detailing, the modelled opening's constants,
 * and the exploration of every reachable state. Read-only: nothing here writes the model.
 *
 * The verdict depends only on the constants, so it is computed once per distinct set of constants and reused
 * (STR-1 has at most a few thousand states even at its largest timers).
 */
import { catalogEntryOf, elementTypeValue, type BimElement } from "@permitzip/bim-kernel";
import { doorOf, doorOperation, HARDWARE_SET_TYPE, OPERATION_KEY, quoted, resolveSet, type HardwareSetEntry } from "bim-pack-openings";
import { DEFAULT_TIMERS, DETAILING_SCHEMA, type DetailingEntry } from "./detailing";
import { explore, StateBudgetExceeded, type Violation } from "./explore";
import { DETAILING_TYPE, type OpeningId } from "./ids";
import { STR1_DESIGN_INVARIANTS, STR1_DESIGN_PROPERTIES, str1Spec, type Str1Constants, type Str1State } from "./models/str1";

type Elements = Readonly<Record<string, BimElement>>;

export interface ModelVerdict {
  readonly opening: OpeningId;
  readonly constants: Str1Constants;
  readonly generated: number;
  readonly distinct: number;
  /** Every broken property with a shortest counterexample, shortest first (ties in design.cfg's order). */
  readonly violations: readonly Violation<Str1State>[];
}

export type DoorCheck =
  /** Not this add-on's door: no door, no readable hardware set (Openings reports that), or no detailing for the set. */
  | { readonly s: "not_detailed" }
  | { readonly s: "not_checked"; readonly setId: string; readonly reason: string }
  | { readonly s: "checked"; readonly setId: string; readonly detailing: DetailingEntry; readonly verdict: ModelVerdict };

/** STR-1's constants for a hardware set and its detailing, or why the set can't be read as STR-1. */
export function str1ConstantsFor(set: HardwareSetEntry, detailing: DetailingEntry): Str1Constants | string {
  if (set.electrifiedLock === undefined || set.electrifiedLock === "none") return "the set has no electrified lock for the strike";
  if (set.latching === "none") return "the set has no latch for the strike to hold";
  if (set.closingDevice === "operator") return "a powered operator isn't part of STR-1";
  if (set.mechanicalLock === "several_operations" || set.mechanicalLock === "key_tool_or_knowledge") return "STR-1 assumes a free inside lever; the set's lock isn't";
  return {
    StrikeTime: detailing.strikeTimeTicks ?? DEFAULT_TIMERS.strikeTimeTicks,
    EntryWindow: detailing.entryWindowTicks ?? DEFAULT_TIMERS.entryWindowTicks,
    ExitUnlock: detailing.exitUnlockTicks ?? DEFAULT_TIMERS.exitUnlockTicks,
    StrikeFailSecure: set.electrifiedLock === "fail_secure",
    WrongRexInput: detailing.exitSwitchInput === "other_input",
    OutsideToRex: detailing.outsidePlate === "exit_request_input",
    ElectrifiedInside: set.egressSide === "held_when_locked",
  };
}

const ORDER: readonly string[] = [...STR1_DESIGN_INVARIANTS, ...STR1_DESIGN_PROPERTIES];
const CACHE_LIMIT = 64;
const cache = new Map<string, ModelVerdict>();

/** STR-1 explored under `c`, every design.cfg property checked. */
export function str1Verdict(c: Str1Constants): ModelVerdict {
  const key = JSON.stringify(c);
  const hit = cache.get(key);
  if (hit) return hit;
  const x = explore(str1Spec(c), { maxStates: 50_000 });
  const violations = [...x.violations].sort((a, b) => a.trace.length - b.trace.length || ORDER.indexOf(a.property) - ORDER.indexOf(b.property));
  const verdict: ModelVerdict = { opening: "STR-1", constants: c, generated: x.generated, distinct: x.distinct, violations };
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  cache.set(key, verdict);
  return verdict;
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
  // A stored operation that isn't text is unreadable, not the absent operation's single swing.
  const op = elementTypeValue(elements, door, OPERATION_KEY);
  if (op !== undefined && op !== null && typeof op !== "string") return { s: "not_checked", setId: set.id, reason: "the door's stored operation can't be read" };
  const leaves = doorOperation(elements, door).leaves;
  if (leaves === "pair") return { s: "not_checked", setId: set.id, reason: "the door is a pair; STR-1 models one leaf" };
  if (leaves === "not_checked") return { s: "not_checked", setId: set.id, reason: "the door's operation isn't one STR-1 models" };
  const constants = str1ConstantsFor(set.entry, detailing);
  if (typeof constants === "string") return { s: "not_checked", setId: set.id, reason: constants };
  try {
    return { s: "checked", setId: set.id, detailing, verdict: str1Verdict(constants) };
  } catch (e) {
    if (e instanceof StateBudgetExceeded) return { s: "not_checked", setId: set.id, reason: "the model is larger than the lint budget" };
    throw e;
  }
}
