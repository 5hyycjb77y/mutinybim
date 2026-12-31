export { FABRIC_PACK_ID, FABRIC_MANIFEST, FABRIC_CALC, FABRIC_SHEET, FABRIC_READ } from "./ids";
export {
  solveCableNet,
  checkEquilibrium,
  checkPlanarity,
  type Vec3,
  type CableBranchInput,
  type CableNetInput,
  type SolveCableNetOptions,
  type EquilibriumCheckResult,
  type PlanarityCheckResult,
  type CableNetBranchResult,
  type CableNetLocalFrame,
  type CableNetSolution,
  type CableNetErrorCode,
  type CableNetResult,
} from "./solver";
export { FABRIC_FORCE_DENSITY_CALC, FABRIC_CALCS, forceDensityInputSchema } from "./calcs";
export {
  FABRIC_SHEET_ID,
  FABRIC_CABLE_NET_SHEET,
  cableNetSheetOptions,
  cableNetInputFromSheet,
  cableNetCalcSheetSpec,
  type CableNetDisplayMode,
  type CableNetSheetOptions,
} from "./sheet";
export {
  FABRIC_SHOWCASE_SHEET_NUMBER,
  FABRIC_SHOWCASE_IDS,
  FABRIC_SHOWCASE_SADDLE_INPUT,
  FABRIC_SHOWCASE_FLAT_INPUT,
  fabricShowcaseCommands,
  FABRIC_PACK_READS,
  type FabricShowcaseOptions,
} from "./showcase";
import { FABRIC_PACK } from "./pack";
export { FABRIC_PACK };

/** The add-on, under the name a host's opt-in list loads it by (`MUTINYBIM_OPT_IN_ADDONS`). */
export const addOnPack = FABRIC_PACK;
