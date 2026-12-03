/** @jest-environment node */
import { PackSet, runPackConformance, withPackSet } from "@permitzip/bim-pack";
import { LINT_RULE_POINT, CATALOG_ENTRY_POINT } from "@permitzip/bim-pack/runtime";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ALL_RULE_IDS, OPENINGS_PACK, PACK_ID, PACK_VERSION, RULE_IDS } from "../src";

describe("openings pack manifest", () => {
  it("names itself openings, needs architecture and a literal kernel range", () => {
    const m = OPENINGS_PACK.manifest;
    expect(m.id).toBe(PACK_ID);
    expect(m.id).toBe("openings");
    expect(m.version).toBe("0.3.0");
    expect(m.kernel).toBe("^1.14.0");
    expect(m.requires).toEqual([{ id: "architecture", range: "^1.0.0" }]);
    expect(m.description?.length ?? 0).toBeGreaterThan(0);
  });

  it("one version everywhere: the manifest, package.json and the lockfile's own entry (BUILD versioning rule)", () => {
    // Batch 11: a model pins the manifest version, so it must name one build; the npm version moves with it.
    const read = (rel: string): unknown => JSON.parse(readFileSync(join(__dirname, rel), "utf8"));
    const pkg = read("../package.json") as { version: string };
    const lock = read("../../../package-lock.json") as { packages: Record<string, { version?: string }> };
    expect([pkg.version, lock.packages["packages/bim-pack-openings"]?.version]).toStrictEqual([PACK_VERSION, PACK_VERSION]);
  });

  it("passes the pack conformance suite with first-party add-ons installed", () => {
    expect(runPackConformance(OPENINGS_PACK)).toEqual({ ok: true, problems: [] });
  });

  it("builds a pack set beside the installed architecture add-on", () => {
    const set = PackSet.create([OPENINGS_PACK]);
    expect(set.has("openings")).toBe(true);
  });

  it("owns exactly fifteen rule ids (eight from slice 1, three exit rules from OP-7, egress rules from OP-6 and batches 7, 10 and 12), all in its own namespace", () => {
    expect(ALL_RULE_IDS).toHaveLength(15);
    expect(new Set(ALL_RULE_IDS).size).toBe(15);
    for (const id of ALL_RULE_IDS) expect(id.startsWith("openings.")).toBe(true);
    expect(RULE_IDS.doorRatingMismatch).toBe("openings.door_rating_mismatch");
  });

  it("every rule it contributes uses an id from ids.ts and the openings pack", () => {
    const set = PackSet.create([OPENINGS_PACK]);
    const rules = withPackSet(set, () => set.items(LINT_RULE_POINT)).filter((r) => r.pack === "openings");
    for (const r of rules) expect(ALL_RULE_IDS).toContain(r.id);
  });

  it("every catalog record type it contributes is namespaced openings.", () => {
    const set = PackSet.create([OPENINGS_PACK]);
    const own = withPackSet(set, () => set.items(CATALOG_ENTRY_POINT)).filter((r) => r.type.startsWith("openings."));
    for (const r of own) expect(r.idPrefix.startsWith("openings_")).toBe(true);
  });
});
