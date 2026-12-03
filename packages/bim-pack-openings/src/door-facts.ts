/** Shared readers for the rules: the door, its name, its hardware set, its operation and its handing. */
import { catalogEntryOf, elementTypeValue, fieldProviderRegistry, type BimElement, type Opening } from "@permitzip/bim-kernel";
import type { RuleContext } from "@permitzip/bim-pack/runtime";
import { HARDWARE_SET_SCHEMA, savedSetId, type HardwareSetEntry } from "./hardware-sets";
import { HARDWARE_SET_KEY, HARDWARE_SET_TYPE } from "./ids";
import { quoted } from "./text";

type Elements = Readonly<Record<string, BimElement>>;
export type Door = Opening & { readonly openingType: "door" };

export function doorOf(el: BimElement): Door | null {
  return el.kind === "opening" && el.openingType === "door" ? (el as Door) : null;
}

const MARK_MAX = 40;

/**
 * The door as a message names it: its mark, cut to the 40 characters a command allows (batch 10: a longer mark stored
 * by hand pushed the outcome past the message cap), or lint's name for it.
 */
export function doorName(ctx: Pick<RuleContext, "name">, el: Door): string {
  return quoted(el.mark.trim(), MARK_MAX) || ctx.name(el.id);
}

export type SetState =
  | { readonly s: "unset" }
  | { readonly s: "not_text"; readonly raw: string }
  | { readonly s: "dangling"; readonly id: string }
  | { readonly s: "padded"; readonly raw: string }
  /** Batch 10: a set is saved under the same key, spelled differently (letter case or inner spaces). */
  | { readonly s: "spelled"; readonly raw: string; readonly savedAs: string }
  | { readonly s: "unreadable"; readonly id: string }
  | { readonly s: "ok"; readonly id: string; readonly entry: HardwareSetEntry };

/**
 * The hardware set a door names, read from the instance only and exactly as stored, as the parameter's reader (and
 * so the door schedule) shows it. Review fix: a value with spaces at its ends no longer resolves after trimming,
 * which made lint pass a door whose schedule cell named no saved set. Batch 10: nor does another letter case or run
 * of inner spaces; the door's text must be the set's id exactly.
 */
export function resolveSet(elements: Elements, door: BimElement): SetState {
  const v = door.kind === "opening" ? door.values?.[HARDWARE_SET_KEY] : undefined;
  if (v === undefined || v === null) return { s: "unset" };
  if (typeof v !== "string") return { s: "not_text", raw: String(v) };
  if (v.trim() === "") return { s: "unset" };
  if (v !== v.trim()) return { s: "padded", raw: v };
  const id = v;
  const stored = catalogEntryOf(elements, HARDWARE_SET_TYPE, id);
  if (!stored) return { s: "dangling", id };
  // Batch 10: the kernel files "hw-1" and "HW-1" under one key; the door must spell the id as saved.
  const savedAs = savedSetId(elements, id);
  if (savedAs !== null && savedAs !== v) return { s: "spelled", raw: v, savedAs };
  const parsed = HARDWARE_SET_SCHEMA.safeParse(stored);
  return parsed.success ? { s: "ok", id: parsed.data.id, entry: parsed.data } : { s: "unreadable", id };
}

/**
 * Every IFC `DOUBLE_DOOR_*` operation is two leaves, and the Architecture add-on draws each one as a pair
 * (bim-pack-architecture graphics.ts, `op.startsWith("DOUBLE_DOOR")`), including the three its choice list leaves
 * out but a door may still carry: DOUBLE_DOOR_SINGLE_SWING_OPPOSITE_LEFT / _RIGHT and DOUBLE_DOOR_LIFTING_VERTICAL.
 */
const isPair = (op: string): boolean => op.startsWith("DOUBLE_DOOR_");
const SINGLES = new Set(["SINGLE_SWING_LEFT", "SINGLE_SWING_RIGHT", "DOUBLE_SWING_LEFT", "DOUBLE_SWING_RIGHT", "SLIDING_TO_LEFT", "SLIDING_TO_RIGHT", "FOLDING_TO_LEFT", "FOLDING_TO_RIGHT", "SWING_FIXED_LEFT", "SWING_FIXED_RIGHT"]);
export const OPERATION_KEY = "architecture.door_operation";

export interface DoorOperation {
  readonly op: string | null;
  readonly leaves: "pair" | "single" | "not_checked";
}

/** The door's stored operation; a door with none draws as a single swing, so it is a single leaf. */
export function doorOperation(elements: Elements, door: BimElement): DoorOperation {
  const v = elementTypeValue(elements, door, OPERATION_KEY);
  const op = typeof v === "string" && v.trim() !== "" ? v.trim().toUpperCase() : null;
  if (op === null) return { op: null, leaves: "single" };
  if (isPair(op)) return { op, leaves: "pair" };
  if (SINGLES.has(op)) return { op, leaves: "single" };
  return { op, leaves: "not_checked" };
}

export type HandingState = { readonly s: "ok"; readonly handing: string } | { readonly s: "none" } | { readonly s: "error" };

type HandingReader = (elements: Elements, door: BimElement) => unknown;

const architectureHanding: HandingReader = (elements, door) => fieldProviderRegistry().field("arch.door", "handing")?.read?.(door, { elements });

/**
 * The door's resolved handing, as the schedule's HANDING column shows it. Review fix: a reader that throws is an
 * error of its own, not "no handing", so the finding doesn't tell the drafter to fill in data that is there.
 */
export function readHanding(elements: Elements, door: BimElement, read: HandingReader = architectureHanding): HandingState {
  let v: unknown;
  try {
    v = read(elements, door);
  } catch {
    return { s: "error" };
  }
  return typeof v === "string" && v.trim() !== "" ? { s: "ok", handing: v.trim().toUpperCase() } : { s: "none" };
}

/** The door's resolved handing, or null when it has none or it can't be read. */
export function doorHanding(elements: Elements, door: BimElement): string | null {
  const h = readHanding(elements, door);
  return h.s === "ok" ? h.handing : null;
}
