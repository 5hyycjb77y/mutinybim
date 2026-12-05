/**
 * The opt-in add-on list a host reads at start-up (#447): package names in
 * `MUTINYBIM_OPT_IN_ADDONS`, separated by commas. Each package exports its
 * add-on as `addOnPack`. The script runner reads the list when it is bundled,
 * so the sealed child carries those add-ons; a model still has to pin one
 * before a run installs it.
 */
export const OPT_IN_ADDONS_ENV = "MUTINYBIM_OPT_IN_ADDONS";

const PACKAGE_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;

/** The package names the list holds, in order, without repeats; throws naming any entry that isn't a package name. */
export function optInAddOnNames(env: Readonly<Record<string, string | undefined>> = process.env): readonly string[] {
  const names = [
    ...new Set(
      (env[OPT_IN_ADDONS_ENV] ?? "")
        .split(",")
        .map((n) => n.trim())
        .filter((n) => n.length > 0),
    ),
  ];
  const bad = names.filter((n) => !PACKAGE_NAME.test(n));
  if (bad.length > 0) throw new Error(`${OPT_IN_ADDONS_ENV} lists add-on packages by name, separated by commas. Not a package name: ${bad.join(", ")}.`);
  return names;
}

/** The source that stands in for `opt-in-packs.ts` in the bundle: one `addOnPack` import per listed module. */
export function optInPacksModule(specifiers: readonly string[]): string {
  const imports = specifiers.map((s, i) => `import { addOnPack as p${i} } from ${JSON.stringify(s)};`);
  return `${imports.join("\n")}\nexport const OPT_IN_PACKS = [${specifiers.map((_, i) => `p${i}`).join(", ")}];\n`;
}
