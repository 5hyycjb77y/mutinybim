/**
 * The opt-in add-ons this script machine carries beside the first-party ones
 * (#447). Empty in source. When the runner is bundled (`build.ts`), this
 * module is replaced by imports of the packages the build names
 * (`MUTINYBIM_OPT_IN_ADDONS`, see `opt-in.ts`), each through its `addOnPack`
 * export. Carrying an add-on doesn't switch it on: a run installs only the
 * add-ons its model pins (`installRunAddOns`).
 */
import type { Pack } from "@permitzip/bim-kernel/packs";

export const OPT_IN_PACKS: readonly Pack[] = [];
