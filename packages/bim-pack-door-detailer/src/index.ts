/** `bim-pack-door-detailer`: an unofficial, opt-in MutinyBIM add-on that checks wired door hardware against TLC-checked models. */
export * from "./ids";
export { DOOR_DETAILER_PACK, DOOR_DETAILER_CONTRIBUTIONS } from "./pack";
import { DOOR_DETAILER_PACK } from "./pack";
/** The add-on, under the name a host's opt-in list loads it by (`MUTINYBIM_OPT_IN_ADDONS`, #447). */
export const addOnPack = DOOR_DETAILER_PACK;
export { DETAILING_ROW, DETAILING_SCHEMA, EXIT_SWITCH_INPUTS, OUTSIDE_PLATES, DEFAULT_TIMERS, MIN_TICKS, MAX_TICKS, type DetailingEntry } from "./detailing";
export { checkDoor, detailingOf, str1ConstantsFor, str1Verdict, type DoorCheck, type ModelVerdict } from "./check-door";
export { EGRESS_MODEL_RULES, whereText } from "./rules/egress-model";
export { explore, enabled, stateKey, StateBudgetExceeded, type Spec, type State, type Value, type Action, type Invariant, type ActionProperty, type Step, type Violation, type Exploration, type ExploreOptions } from "./explore";
export { canonicalize, canonicalFromDot, canonicalFromExploration, serializeGraph, decodeState, parseTlcState, parseTlcValue, GRAPH_FORMAT, type CanonicalGraph, type Canonicalized } from "./canonical-graph";
export { str1Spec, checkStr1Constants, STR1_DESIGN, STR1_VARIABLES, STR1_DESIGN_INVARIANTS, STR1_DESIGN_PROPERTIES, type Str1Constants, type Str1State, type Str1Property, type Str1Options } from "./models/str1";
export { PROPERTY_MEANING, STEP_WORDS, stepWords } from "./words";
export { DOOR_DETAILER_READS } from "./reads";
export { doorDetailerShowcaseCommands, DETAILER_SHOWCASE_DOORS, type DetailerShowcaseOptions } from "./showcase";
