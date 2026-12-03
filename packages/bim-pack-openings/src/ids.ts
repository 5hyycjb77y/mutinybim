/**
 * Every id the Openings add-on owns, in one place: the pack, its door field, its catalog record types,
 * its schedules and its lint rules. Stored ids are frozen once a model holds them.
 */

export const PACK_ID = "openings";
export const PACK_VERSION = "0.2.1";

/** The door field holding the id of a hardware-set record (instance value only). */
export const HARDWARE_SET_KEY = "openings.hardware_set";
export const PARAMETER_SET_ID = "openings.door_hardware";

/** Catalog record types and their id prefixes. */
export const HARDWARE_SET_TYPE = "openings.hardware_set";
export const HARDWARE_SET_PREFIX = "openings_hw";
export const RATING_TABLE_TYPE = "openings.rating_table";
export const RATING_TABLE_PREFIX = "openings_rt";
export const RATING_TABLE_SLOT = "openings.fire_rating_matrix";
export const RATING_TABLE_WALL_COLUMN = "wall_rating_hr";
export const RATING_TABLE_DOOR_COLUMN = "min_door_rating_hr";

/** OP-7: exit door fields and the exit table record. */
export const OCCUPANT_LOAD_KEY = "openings.occupant_load";
export const EGRESS_DIRECTION_KEY = "openings.egress_direction";
/**
 * Batch 12: the door's exit designation (Yes or No). Left blank, a door with an occupant load is an exit door, as
 * OP-7 marked it.
 */
export const EGRESS_DOOR_KEY = "openings.egress_door";
export const EXIT_PARAMETER_SET_ID = "openings.exit_door";
export const EXIT_TABLE_TYPE = "openings.egress_table";
export const EXIT_TABLE_PREFIX = "openings_et";
export const EXIT_TABLE_SLOT = "openings.exit_door_matrix";
export const EXIT_TABLE_LOAD_COLUMN = "min_occupants";
export const EXIT_TABLE_WIDTH_COLUMN = "min_clear_width_mm";
export const EXIT_TABLE_SWING_COLUMN = "swing_with_egress";
/** Batch 8: an optional column, the deduction from a door's nominal width to its clear width, per row. */
export const EXIT_TABLE_DEDUCTION_COLUMN = "clear_width_deduction_mm";

/** Schedules. */
export const DOOR_SCHEDULE_TEMPLATE_ID = "openings:schedule_template:door_hardware_schedule";
export const DOOR_SCHEDULE_KEY = "door_hardware_schedule";
export const HARDWARE_SET_FORM_KIND = "openings.hardware_sets";

/** The rating kind this add-on reads (the Architecture add-on registers it). */
export const FIRE_RESISTANCE_KIND = "fire_resistance";

/** Lint rules: one claim per finding. */
export const RULE_IDS = {
  ratingNotChecked: "openings.rating_not_checked",
  doorRatingMismatch: "openings.door_rating_mismatch",
  doorRatingUnreadable: "openings.door_rating_unreadable",
  closingLatching: "openings.rated_door_closing_latching",
  holdOpen: "openings.rated_door_hold_open",
  hardwareSetMissing: "openings.hardware_set_missing",
  handingMismatch: "openings.hardware_handing_mismatch",
  operationMismatch: "openings.hardware_operation_mismatch",
  exitSwingDirection: "openings.exit_swing_direction",
  exitClearWidth: "openings.exit_clear_width",
  exitNotChecked: "openings.exit_not_checked",
  egressBlocked: "openings.egress_blocked",
  egressLockOperation: "openings.egress_lock_operation",
  /** Batch 10: the fail-safe case of egress_blocked, a warning until release paths are modelled. */
  egressHeldFailSafe: "openings.egress_held_fail_safe",
  /** Batch 12: an exit door's passive hardware (the latch and restraints released separately) takes more than one operation. */
  egressSingleMotion: "openings.egress_single_motion",
} as const;

export type OpeningsRuleId = (typeof RULE_IDS)[keyof typeof RULE_IDS];

export const ALL_RULE_IDS: readonly OpeningsRuleId[] = Object.values(RULE_IDS);
