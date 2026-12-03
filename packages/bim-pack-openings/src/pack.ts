/**
 * The Openings add-on: door hardware sets, a door hardware schedule and checks on doors, built only through
 * the add-on contract. It needs the Architecture add-on (doors, door operation and handing, the
 * "fire_resistance" rating kind).
 */
import { CATALOG_ENTRY_POINT, LINT_RULE_POINT, contribute, definePack, type ErasedContribution, type Pack } from "@permitzip/bim-pack/runtime";
import { PACK_ID, PACK_VERSION } from "./ids";
import { RATING_TABLE_ROWS } from "./rating-table";
import { CLOSING_RULES } from "./rules/closing";
import { HARDWARE_RULES } from "./rules/hardware";
import { RATING_RULES } from "./rules/rating";

export const OPENINGS_CONTRIBUTIONS: readonly ErasedContribution[] = [
  contribute(LINT_RULE_POINT, [...RATING_RULES, ...CLOSING_RULES, ...HARDWARE_RULES]),
  contribute(CATALOG_ENTRY_POINT, [...RATING_TABLE_ROWS]),
];

export const OPENINGS_PACK: Pack = definePack(
  {
    id: PACK_ID,
    name: "Openings",
    version: PACK_VERSION,
    kernel: "^1.14.0",
    description: "Door hardware sets, a door hardware schedule and checks on doors (unofficial, opt-in).",
    requires: [{ id: "architecture", range: "^1.0.0" }],
  },
  OPENINGS_CONTRIBUTIONS,
);
