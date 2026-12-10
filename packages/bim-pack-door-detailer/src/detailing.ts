/**
 * Detailing records: how one Openings hardware set is wired into a modelled opening. One record per set, keyed by the
 * set's id exactly as saved. The hardware set itself stays the Openings add-on's: this record only adds the wiring a
 * hardware set doesn't describe (which controller input each switch lands on) and the controller's timers.
 *
 * What comes from where, for STR-1:
 * - from the Openings set: the lock's fail state (`electrifiedLock`) and whether the egress side is held when locked
 *   (`egressSide`);
 * - from this record: where the inside exit switch lands, whether an outside plate is wired to the exit-request
 *   input, and the three timers.
 */
import type { CatalogEntryTypeRow } from "@permitzip/bim-kernel";
import { z } from "zod";
import { DETAILING_PREFIX, DETAILING_TYPE, OPENING_IDS } from "./ids";

/** Where the inside exit switch (the one the inside lever or a sensor closes) lands on the controller. */
export const EXIT_SWITCH_INPUTS = ["exit_request_input", "other_input"] as const;
/** What an outside push plate is wired to, if there is one. */
export const OUTSIDE_PLATES = ["none", "exit_request_input"] as const;

/** Timer bounds, in ticks of 0.5 s: 1 tick to 10 seconds. */
export const MIN_TICKS = 1;
export const MAX_TICKS = 20;
export const DEFAULT_TIMERS = { strikeTimeTicks: 4, entryWindowTicks: 2, exitUnlockTicks: 4 } as const;

const ticks = z.number().int().min(MIN_TICKS).max(MAX_TICKS);

export const DETAILING_SCHEMA = z
  .object({
    type: z.literal(DETAILING_TYPE),
    /** The Openings hardware set this details, by its id exactly as saved. */
    id: z.string().trim().min(1).max(40),
    /** The modelled opening the set is wired as. */
    opening: z.enum(OPENING_IDS),
    exitSwitchInput: z.enum(EXIT_SWITCH_INPUTS),
    outsidePlate: z.enum(OUTSIDE_PLATES),
    /** Strike relay time on a card grant. Absent: 4 ticks (2 s). */
    strikeTimeTicks: ticks.optional(),
    /** Entry permit window on a card grant. Absent: 2 ticks (1 s). */
    entryWindowTicks: ticks.optional(),
    /** Strike relay time when the controller honours an exit request. Absent: 4 ticks (2 s). */
    exitUnlockTicks: ticks.optional(),
  })
  .strict();

export type DetailingEntry = z.infer<typeof DETAILING_SCHEMA>;

declare module "@permitzip/bim-kernel" {
  interface CatalogEntryTypes {
    "door_detailer.detailing": DetailingEntry;
  }
}

const field = (entry: object, name: string): string => {
  const v = Reflect.get(entry, name);
  return typeof v === "string" ? v : "";
};

export const DETAILING_ROW: CatalogEntryTypeRow = {
  type: DETAILING_TYPE,
  idPrefix: DETAILING_PREFIX,
  label: "Opening detailing",
  schema: DETAILING_SCHEMA,
  nameOf: (entry) => field(entry, "id"),
  summary: (entry) => `${field(entry, "id")} ${field(entry, "opening")}`.trim(),
};
