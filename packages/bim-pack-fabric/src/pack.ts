import { CALC_SHEET_POINT } from "@permitzip/bim-kernel/calc-sheets";
import { CALC_POINT, PACK_READ_POINT, contribute, definePack, type Pack } from "@permitzip/bim-pack/runtime";
import { FABRIC_CALCS } from "./calcs";
import { FABRIC_MANIFEST } from "./ids";
import { FABRIC_CABLE_NET_SHEET } from "./sheet";
import { FABRIC_PACK_READS } from "./showcase";

/**
 * `@permitzip/bim-pack-fabric`: opt-in Tensile Fabric (cable-net form-finding)
 * add-on pack built strictly on MutinyBIM's versioned add-on contract.
 *
 * Implements the linear Force Density Method (Schek 1974) for pin-jointed
 * cable nets in tension. Not a fabric membrane solver; does not model wind,
 * material stretch, or cutting patterns.
 */
export const FABRIC_PACK: Pack = definePack(FABRIC_MANIFEST, [
  contribute(CALC_POINT, FABRIC_CALCS),
  contribute(CALC_SHEET_POINT, [FABRIC_CABLE_NET_SHEET]),
  contribute(PACK_READ_POINT, FABRIC_PACK_READS),
]);
