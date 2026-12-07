/**
 * Detailing records: how one Openings hardware set is wired into a modelled opening. One record per set, keyed by the
 * set's id exactly as saved. The hardware set itself stays the Openings add-on's: this record only adds the wiring a
 * hardware set doesn't describe (which input or circuit each switch lands on, how lock power reaches the leaf, how
 * the controller behaves in lockdown) and the timers.
 *
 * What comes from where:
 * - from the Openings set: the lock's fail state (`electrifiedLock`) and whether the egress side is held when locked
 *   (`egressSide`: for a mortise, a function that controls both levers; the mag lock of MAG-1 always holds both sides);
 * - from this record: the modelled opening, where the inside exit switch lands, the outside plate (STR-1, LE-1, ELR-1,
 *   ELR-2), the power transfer (mortise and ELR openings), the fire relay's wiring (STA-1, MAG-1, DLY-1, ELR-1, ELR-2), the
 *   lockdown settings (CLS-1), the exit button's wiring and the exit sensor's relay mode (MAG-1), where the bar's
 *   initiating contact lands and the delayed-egress controller's two delays (DLY-1), the exit device's retraction stroke,
 *   latch monitor and dogging (ELR-1, ELR-2), the sequencer's wait, the ACTUATE gate and where fire is wired (ELR-1,
 *   LE-1), and the timers.
 *
 * A field the chosen opening doesn't read is refused by the rules (model_not_checked names it), never ignored.
 */
import type { CatalogEntryTypeRow } from "@permitzip/bim-kernel";
import { z } from "zod";
import { DETAILING_PREFIX, DETAILING_TYPE, OPENING_IDS } from "./ids";

/**
 * Where the inside exit switch (the one the inside lever or a sensor closes) lands.
 * - exit_request_input: the controller's exit-request (REX) input, which asks it to release the lock and shunts the
 *   forced-door alarm. Right for STR-1, MOR-1 and STA-1. On CLS-1 it is the fault: the switch unlocks during lockdown.
 *   MAG-1 doesn't model it.
 * - other_input: another input, such as a monitor-only or indication point. Right for CLS-1; on STR-1 and MOR-1 it is
 *   the fault (a normal exit raises the forced-door alarm), and on MAG-1 too (a detection never breaks lock power).
 *   STA-1 models the exit-request input only.
 * - lock_power: in the lock's own power circuit, so the switch releases the lock directly. Right for MAG-1's PIR exit
 *   sensor; the other openings don't model it.
 * DLY-1's inside switch is the bar's initiating contact, and it must land on the delayed-egress controller's
 * initiating input: other_input. An exit-request input or lock power would free the door at once, past the delay,
 * which DLY-1 doesn't model. ELR-2's is the exit device's own signal switch, on a monitoring input (other_input): the
 * push bar opens the door mechanically. The inside plate of LE-1 and ELR-1 closes the sequencer's inside input and,
 * isolated, the controller's exit-request input: exit_request_input.
 */
export const EXIT_SWITCH_INPUTS = ["exit_request_input", "other_input", "lock_power"] as const;
/**
 * What an outside push plate is wired to, if there is one (the mortise, mag-lock and delayed-egress openings have no
 * plate).
 * - exit_request_input: the controller's exit-request input, which releases the lock without a card. STR-1's fault, and
 *   ELR-2's (an outside contact on the request input); on LE-1 the miswired plate also reaches the sequencer.
 * - entry_permit: the sequencer's outside input, in series with the controller's entry-permit relay, so the plate
 *   starts the operator only inside a card's entry window. Right for LE-1 and ELR-1, the openings with a sequencer.
 */
export const OUTSIDE_PLATES = ["none", "exit_request_input", "entry_permit"] as const;
/** How lock power reaches a mortise or an exit device in the leaf: through a power transfer (EPT), or not at all. */
export const POWER_TRANSFERS = ["ept", "none"] as const;
/**
 * STA-1, MAG-1, DLY-1, ELR-1 and ELR-2: what the fire alarm relay interrupts. `lock_power` cuts the lock's final DC feed
 * (main and standby; for an ELR exit device, its retraction feed, and on ELR-1 the operator's inhibit too).
 * `controller_input` leaves that feed live (the fault on STA-1, DLY-1, ELR-1 and ELR-2; MAG-1 doesn't model it).
 * `main_supply_only` cuts the main supply before the standby join, so the battery keeps feeding the lock (MAG-1's fault;
 * the others model one supply for the lock and don't model it).
 */
export const FIRE_RELAY_CUTS = ["lock_power", "controller_input", "main_supply_only"] as const;
/**
 * MAG-1: what the timed exit button's own normally closed contact does. `lock_power` breaks the lock's final DC
 * directly; `controller_input` only signals the controller, so the lock stays powered (the fault).
 */
export const PUSH_BUTTON_CUTS = ["lock_power", "controller_input"] as const;
/** MAG-1: whether the PIR exit sensor's relay releases (`fail_safe`) or holds (`fail_secure`) when the sensor loses power. */
export const SENSOR_RELAY_MODES = ["fail_safe", "fail_secure"] as const;
/**
 * DLY-1: what the bar's initiating contact reaches on the delayed-egress controller. `initiate_only` starts the delay;
 * `initiate_and_reset` also reaches the reset or control input, so letting go of the bar after the nuisance delay
 * cancels a committed countdown (the fault).
 */
export const INITIATING_CONTACTS = ["initiate_only", "initiate_and_reset"] as const;
/**
 * ELR-1 and LE-1: what the door-operator sequencer waits for before it commands the operator. These are competing
 * designs, each a constant of the model:
 * - release_signal: the release level (ELR-1: the exit device's latch monitor; LE-1: the strike's released contact),
 *   giving up after its wait limit. The design.
 * - timer_or_release: its delay or an early release level, whichever comes first.
 * - own_gate: no release wait; the sequencer's own lock relay enables the outside input.
 * - edge (LE-1 only): the inside wait watches the released contact for a rising edge after the press.
 * - acknowledged (LE-1 only): a per-request acknowledgement from the controller.
 */
export const SEQUENCER_WAITS = ["release_signal", "timer_or_release", "own_gate", "edge", "acknowledged"] as const;
/** ELR-1 and LE-1: whether the release level is also in series on the operator's ACTUATE line (the design) or bypassed. */
export const ACTUATE_GATES = ["release_in_series", "bypassed"] as const;
/** ELR-1: when the exit device's latch monitor signals: at full retraction (the design) or at coil energization (the fault). */
export const RETRACTION_MONITORS = ["full_retraction", "early_signal"] as const;
/** ELR-2: whether the exit device can be dogged mechanically (by key), which keeps it unlatched in a fire. */
export const MECHANICAL_DOGGING = ["none", "key_dogging"] as const;
/**
 * LE-1: where the fire alarm signal lands: on the operator's own fire input, which inhibits it (the design), or on the
 * sequencer's fire input, which holds the operator command (the fault: the door opens in a fire).
 */
export const FIRE_INPUTS = ["operator", "sequencer"] as const;
/** CLS-1: whether an ordinary card is granted while a lockdown is active. */
export const CARD_DURING_LOCKDOWN = ["refused", "granted"] as const;
/** CLS-1: whether a lockdown survives the controller's power coming back. */
export const LOCKDOWN_AFTER_RESTART = ["kept", "cleared"] as const;

/** Timer bounds, in ticks of 0.5 s: 1 tick to 10 seconds. */
export const MIN_TICKS = 1;
export const MAX_TICKS = 20;
/**
 * LE-1's strike hold (its `strikeTimeTicks`) alone may go to 40 ticks (20 s): the strike must outlast the operator's
 * open, hold and close, so with the design's other settings 23 ticks or more passes and 22 or fewer fails. Every other
 * timer, and every other opening's strike time, keeps MAX_TICKS.
 */
export const MAX_LE1_STRIKE_TICKS = 40;
export const DEFAULT_TIMERS = { strikeTimeTicks: 4, entryWindowTicks: 2, exitUnlockTicks: 4 } as const;
/** MAG-1's timers when absent (its design.cfg): a 1 s card grant, a 1 s sensor hold and a 30 s button hold. */
export const MAG1_DEFAULT_TIMERS = { strikeTimeTicks: 2, sensorHoldTicks: 2, pushButtonHoldTicks: 60 } as const;
/** MAG-1's own timer bounds: up to 2 s of sensor hold and up to 30 s of button hold (the state count grows with each). */
export const MAX_SENSOR_HOLD_TICKS = 4;
export const MAX_PUSH_BUTTON_HOLD_TICKS = 60;
/**
 * DLY-1's controller settings when absent (its design.cfg): a 2 s nuisance delay inside a 15 s total. The schema takes
 * any whole number of ticks in the ranges below; the rules check only the settings the model covers (a nuisance delay
 * of 0, 2, 4 or 6 ticks, a total of 30 or 60) and refuse others as model_not_checked, with the reason.
 */
export const DLY1_DEFAULT_TIMERS = { nuisanceDelayTicks: 4, egressDelayTicks: 30 } as const;
export const MAX_NUISANCE_DELAY_TICKS = 20;
export const MAX_EGRESS_DELAY_TICKS = 120;
/** The controller's timers when absent, for the step 5 openings: each one's design.cfg. */
export const ELR2_DEFAULT_TIMERS = { strikeTimeTicks: 8, entryWindowTicks: 4, exitUnlockTicks: 8 } as const;
export const ELR1_DEFAULT_TIMERS = { strikeTimeTicks: 14, entryWindowTicks: 6, exitUnlockTicks: 14 } as const;
/** LE-1's card hold as designed is 30 ticks (15 s); absent means 30, and the record takes 1 to MAX_LE1_STRIKE_TICKS. */
export const LE1_DEFAULT_TIMERS = { strikeTimeTicks: 30, entryWindowTicks: 20, exitUnlockTicks: 8 } as const;
/**
 * ELR-1 and ELR-2: the exit device's retraction stroke, in ticks (a finite model bound, not a coil rating). Absent: 2
 * ticks (1 s), both openings' design.cfg; at most 4 (2 s).
 */
export const DEFAULT_RETRACTION_TICKS = 2;
export const MAX_RETRACTION_TICKS = 4;
/** What an absent optional field means: the opening's design.cfg. */
export const DETAILING_DEFAULTS = {
  powerTransfer: "ept",
  fireRelayCuts: "lock_power",
  cardDuringLockdown: "refused",
  lockdownAfterRestart: "kept",
  pushButtonCuts: "lock_power",
  sensorRelayMode: "fail_safe",
  initiatingContact: "initiate_only",
  sequencerWait: "release_signal",
  actuateGate: "release_in_series",
  retractionMonitor: "full_retraction",
  mechanicalDogging: "none",
  fireInputTo: "operator",
} as const;
/** The optional timer fields. Like the fields above, one an opening doesn't read is refused, never ignored. */
export const TIMER_FIELDS = ["strikeTimeTicks", "entryWindowTicks", "exitUnlockTicks", "sensorHoldTicks", "pushButtonHoldTicks", "nuisanceDelayTicks", "egressDelayTicks", "retractionTicks"] as const;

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
    /** Mortise and ELR openings (MOR-1, STA-1, CLS-1, ELR-1, ELR-2). Absent: an EPT. */
    powerTransfer: z.enum(POWER_TRANSFERS).optional(),
    /** STA-1, MAG-1, DLY-1, ELR-1 and ELR-2. Absent: the relay cuts the lock's final feed. */
    fireRelayCuts: z.enum(FIRE_RELAY_CUTS).optional(),
    /** CLS-1 only. Absent: cards are refused during lockdown. */
    cardDuringLockdown: z.enum(CARD_DURING_LOCKDOWN).optional(),
    /** CLS-1 only. Absent: a lockdown is kept over a restart. */
    lockdownAfterRestart: z.enum(LOCKDOWN_AFTER_RESTART).optional(),
    /** MAG-1 only. Absent: the exit button breaks the lock's final DC. */
    pushButtonCuts: z.enum(PUSH_BUTTON_CUTS).optional(),
    /** MAG-1 only. Absent: the exit sensor's relay releases on loss of its power. */
    sensorRelayMode: z.enum(SENSOR_RELAY_MODES).optional(),
    /** DLY-1 only. Absent: the bar's initiating contact only starts the delay. */
    initiatingContact: z.enum(INITIATING_CONTACTS).optional(),
    /** ELR-1 and LE-1. Absent: the sequencer waits for the release level. */
    sequencerWait: z.enum(SEQUENCER_WAITS).optional(),
    /** ELR-1 and LE-1. Absent: the release level is in series on ACTUATE. */
    actuateGate: z.enum(ACTUATE_GATES).optional(),
    /** ELR-1 only. Absent: the latch monitor signals at full retraction. */
    retractionMonitor: z.enum(RETRACTION_MONITORS).optional(),
    /** ELR-2 only. Absent: no mechanical dogging. */
    mechanicalDogging: z.enum(MECHANICAL_DOGGING).optional(),
    /** LE-1 only. Absent: fire on the operator's own input. */
    fireInputTo: z.enum(FIRE_INPUTS).optional(),
    /**
     * Lock relay time on a card grant: 1 to 20 ticks, or to 40 on LE-1 (checked below). Absent: 4 ticks (2 s); MAG-1: 2
     * ticks (1 s), and at most 4; ELR-2 8, ELR-1 14 and LE-1 30 (each one's design.cfg).
     */
    strikeTimeTicks: z.number().int().min(MIN_TICKS).max(MAX_LE1_STRIKE_TICKS).optional(),
    /** Entry permit window on a card grant (not MAG-1). Absent: 2 ticks (1 s); ELR-2 4, ELR-1 6, LE-1 20. */
    entryWindowTicks: ticks.optional(),
    /** Lock relay time when the controller honours an exit request (not MAG-1). Absent: 4 ticks (2 s); ELR-2 8, ELR-1 14, LE-1 8. */
    exitUnlockTicks: ticks.optional(),
    /** MAG-1 only: the exit sensor's relay hold after a detection. Absent: 2 ticks (1 s). */
    sensorHoldTicks: z.number().int().min(MIN_TICKS).max(MAX_SENSOR_HOLD_TICKS).optional(),
    /** MAG-1 only: how long the exit button keeps lock power off after a press. Absent: 60 ticks (30 s). */
    pushButtonHoldTicks: z.number().int().min(MIN_TICKS).max(MAX_PUSH_BUTTON_HOLD_TICKS).optional(),
    /** DLY-1 only: the controller's nuisance delay, during which letting go cancels. Absent: 4 ticks (2 s). */
    nuisanceDelayTicks: z.number().int().min(0).max(MAX_NUISANCE_DELAY_TICKS).optional(),
    /** DLY-1 only: the controller's total delay, nuisance delay included. Absent: 30 ticks (15 s). */
    egressDelayTicks: z.number().int().min(MIN_TICKS).max(MAX_EGRESS_DELAY_TICKS).optional(),
    /** ELR-1 and ELR-2: the exit device's retraction stroke. Absent: 2 ticks (1 s). */
    retractionTicks: z.number().int().min(MIN_TICKS).max(MAX_RETRACTION_TICKS).optional(),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (d.opening !== "LE-1" && d.strikeTimeTicks !== undefined && d.strikeTimeTicks > MAX_TICKS) {
      ctx.addIssue({ code: "custom", path: ["strikeTimeTicks"], message: `${d.opening} takes a strikeTimeTicks of 1 to ${MAX_TICKS}; only LE-1's goes to ${MAX_LE1_STRIKE_TICKS}` });
    }
  });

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
