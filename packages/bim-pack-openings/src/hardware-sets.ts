/**
 * Hardware-set records: one catalog record per set, keyed by its id. Doors name a set in their
 * "Hardware set (Openings)" field; renaming a set follows onto those doors and deleting one is refused
 * while a door names it.
 */
import { catalogKey, elementValues, type BimElement, type CatalogEntryTypeRow, type CatalogEntryUse, type ElementId } from "@permitzip/bim-kernel";
import { z } from "zod";
import { HARDWARE_SET_KEY, HARDWARE_SET_PREFIX, HARDWARE_SET_TYPE } from "./ids";

export const CLOSING_DEVICES = ["none", "closer", "spring_hinge", "operator"] as const;
export const LATCHING = ["none", "positive_latch", "panic_hardware", "fire_exit_hardware"] as const;
export const HOLD_OPEN = ["none", "mechanical", "electromagnetic_released"] as const;
export const PAIR_HARDWARE = ["none", "flush_bolts", "coordinator", "vertical_rod_pair"] as const;
export const HANDED = ["non_handed", "LH", "RH", "LHR", "RHR"] as const;

export const HARDWARE_SET_SCHEMA = z
  .object({
    type: z.literal(HARDWARE_SET_TYPE),
    /** The key: doors store it; `catalogKey` compares it. */
    id: z.string().trim().min(1).max(40),
    /** Display title. */
    name: z.string().trim().min(1).max(120),
    closingDevice: z.enum(CLOSING_DEVICES),
    latching: z.enum(LATCHING),
    holdOpen: z.enum(HOLD_OPEN),
    pairHardware: z.enum(PAIR_HARDWARE),
    handed: z.enum(HANDED),
  })
  .strict();

export type HardwareSetEntry = z.infer<typeof HARDWARE_SET_SCHEMA>;

declare module "@permitzip/bim-kernel" {
  interface CatalogEntryTypes {
    "openings.hardware_set": HardwareSetEntry;
  }
}

type Elements = Readonly<Record<string, BimElement>>;

/** The set id a door names, read from the instance only; null when it names none. */
function namedSet(el: BimElement): string | null {
  if (el.kind !== "opening" || el.openingType !== "door") return null;
  const v = el.values?.[HARDWARE_SET_KEY];
  return typeof v === "string" && v.trim() !== "" ? v : null;
}

function findUses(elements: Elements, key: string): readonly CatalogEntryUse[] {
  const out: CatalogEntryUse[] = [];
  for (const el of elementValues(elements)) {
    const v = namedSet(el);
    if (v !== null && catalogKey(v) === key && el.kind === "opening") out.push({ id: el.id as ElementId, name: el.mark || el.id });
  }
  return out;
}

const field = (entry: object, name: string): string => {
  const v = Reflect.get(entry, name);
  return typeof v === "string" ? v : "";
};

export const HARDWARE_SET_ROW: CatalogEntryTypeRow = {
  type: HARDWARE_SET_TYPE,
  idPrefix: HARDWARE_SET_PREFIX,
  label: "Hardware set",
  schema: HARDWARE_SET_SCHEMA,
  nameOf: (entry) => field(entry, "id"),
  summary: (entry) => `${field(entry, "id")} ${field(entry, "name")}`.trim(),
  references: {
    plural: "doors",
    find: findUses,
    rename: (el, name) => {
      if (namedSet(el) === null || el.kind !== "opening") return null;
      return { element: { ...el, values: { ...(el.values ?? {}), [HARDWARE_SET_KEY]: name } }, authored: { field: `values.${HARDWARE_SET_KEY}`, value: name } };
    },
  },
};
