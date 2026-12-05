/**
 * The add-ons the sealed script child carries (bundled into
 * `script-child.cjs`) and how it installs the ones a run names. The child
 * starts with a bare kernel: no trade knows duct, pipe or wire until its
 * add-on is installed, so a run installs exactly the add-ons its slice names
 * (`ModelSlice.addOns`, the model's set as the host resolved it) and the
 * kernel decides each edit as the model server will.
 *
 * It carries the first-party trades (`@permitzip/bim-first-party`) plus the
 * opt-in add-ons the build lists (`opt-in.ts`, #447).
 */
import { FIRST_PARTY_ADDONS } from "@permitzip/bim-first-party";
import { PackSet, firstPartyPackName, installFirstPartyPacks, isFirstPartyPackId, type Pack } from "@permitzip/bim-kernel/packs";
import type { ScriptAddOn } from "@permitzip/bim-script";
import { OPT_IN_PACKS } from "./opt-in-packs";

/** The first-party add-ons plus the build's opt-in ones; throws when an opt-in entry isn't an add-on, is first-party, or repeats an id. */
export function carriedAddOns(firstParty: readonly Pack[], optIn: readonly Pack[]): readonly Pack[] {
  const problems: string[] = [];
  const ids = new Set(firstParty.map((p) => p.manifest.id));
  optIn.forEach((pack, i) => {
    const id = (pack as Pack | undefined)?.manifest?.id;
    if (typeof id !== "string") problems.push(`entry ${i + 1} isn't an add-on (its package needs an addOnPack export)`);
    else if (pack.manifest.firstParty === true) problems.push(`${id} is first-party, and the runner already carries it`);
    else if (ids.has(id)) problems.push(`${id} is listed twice`);
    else ids.add(id);
  });
  if (problems.length > 0) throw new Error(`The script machine's opt-in add-on list is wrong: ${problems.join("; ")}.`);
  return [...firstParty, ...optIn];
}

export const RUNNER_ADDONS: readonly Pack[] = carriedAddOns(FIRST_PARTY_ADDONS, OPT_IN_PACKS);

function words(addOn: ScriptAddOn): string {
  const name = isFirstPartyPackId(addOn.id) ? firstPartyPackName(addOn.id) : null;
  return name ? `${name} (${addOn.id}) ${addOn.version}` : `${addOn.id} ${addOn.version}`;
}

/**
 * Installs the run's first-party add-ons in this process and returns the
 * run's own set (its other add-ons). Throws, naming each one, when the slice
 * names an add-on or a version this child doesn't carry: a run never goes
 * ahead with an add-on silently left out.
 */
export function installRunAddOns(addOns: readonly ScriptAddOn[], carried: readonly Pack[] = RUNNER_ADDONS): PackSet {
  const problems: string[] = [];
  const firstParty: Pack[] = [];
  const own: Pack[] = [];
  for (const addOn of addOns) {
    const pack = carried.find((p) => p.manifest.id === addOn.id);
    if (!pack) problems.push(`${words(addOn)} (this script machine doesn't carry it)`);
    else if (pack.manifest.version !== addOn.version) problems.push(`${words(addOn)} (this script machine carries ${pack.manifest.version}; it needs the current development image)`);
    else if (pack.manifest.firstParty === true) firstParty.push(pack);
    else if (!own.includes(pack)) own.push(pack);
  }
  if (problems.length > 0) throw new Error(`This model uses add-ons the script machine can't load, so the script wasn't run: ${problems.join("; ")}.`);
  installFirstPartyPacks(firstParty);
  return PackSet.create(own);
}
