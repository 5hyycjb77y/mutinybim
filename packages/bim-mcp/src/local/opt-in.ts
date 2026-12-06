import { ensureFirstPartyAddOns, installHostPacks } from "@permitzip/bim-editor/contracts/building-model/installed-packs";
import { FIRST_PARTY_ADDONS } from "@permitzip/bim-first-party";
import { installModelSetupHost } from "@permitzip/bim-kernel";
import { OPT_IN_ADDONS_ENV, checkOptInList, optInAddOnNames, optInProbeEntry, type OptInProbeEntry, type Pack } from "@permitzip/bim-kernel/packs";

/** Only the local CLI loads packages. The editor contract takes the resulting pack objects. */
export async function installLocalOptInAddOns(): Promise<(() => void) | undefined> {
  const names = optInAddOnNames(process.env);
  if (!names.length) return;
  const entries: OptInProbeEntry[] = [];
  const packs: Pack[] = [];
  for (const name of names) {
    try {
      const loaded = await import(name);
      entries.push(optInProbeEntry(name, loaded));
      packs.push(loaded.addOnPack);
    } catch (err) {
      entries.push({ package: name, loadError: err instanceof Error ? err.message : String(err) });
    }
  }
  const { problems } = checkOptInList({ firstPartyIds: FIRST_PARTY_ADDONS.map((p) => p.manifest.id), entries });
  if (problems.length) throw new Error(`Cannot start with ${OPT_IN_ADDONS_ENV}: ${problems.join("; ")}. Correct the listed packages and restart.`);
  ensureFirstPartyAddOns();
  const undoPacks = installHostPacks(packs);
  const undoSetup = installModelSetupHost(() => packs, { resolveSettingsPins: true });
  return () => { undoSetup(); undoPacks(); };
}
