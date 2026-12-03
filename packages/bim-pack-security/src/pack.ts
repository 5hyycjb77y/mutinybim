import { CALC_POINT, CATALOG_ENTRY_POINT, FORM_SCHEDULE_POINT, PACK_READ_POINT, contribute, definePack } from "@permitzip/bim-pack/runtime";
import { arithmeticCalcs } from "./arithmetic";
import { coverageRead } from "./coverage";
import { studioRead } from "./studio";
import { inventoryTypes } from "./inventory";
import { inventoryForms, schedulesRead } from "./schedules";
import { z } from "zod";
import { exploreStateCoverage, MAX_STATES } from "./explorer";
import { abstractRestoration } from "./safety-fixtures";

const checkOptions = z.strictObject({ stateLimit: z.number().int().min(1).max(MAX_STATES).optional() });

export const SECURITY_PACK = definePack(
  { id: "security", name: "Security", version: "0.1.0", kernel: "^1.14.0" },
  [
    contribute(CATALOG_ENTRY_POINT, inventoryTypes),
    contribute(CALC_POINT, arithmeticCalcs),
    contribute(FORM_SCHEDULE_POINT, inventoryForms),
    contribute(PACK_READ_POINT, [schedulesRead, coverageRead, studioRead, {
      id: "security.abstract_egress",
      label: "Abstract egress fixture checks",
      run(_model, input) {
        const options = checkOptions.safeParse(input ?? {});
        if (!options.success) return { refused: "The state limit must be an integer from 1 through 50,000." };
        return { ...exploreStateCoverage(abstractRestoration, options.data.stateLimit), review: "licensed_review_required" };
      },
    }]),
  ],
);
