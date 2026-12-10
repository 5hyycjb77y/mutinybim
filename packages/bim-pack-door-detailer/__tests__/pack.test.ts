/** @jest-environment node */
import { PackSet } from "@permitzip/bim-pack";
import { OPENINGS_PACK, PACK_VERSION as OPENINGS_VERSION } from "bim-pack-openings";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ALL_RULE_IDS, DOOR_DETAILER_PACK, DOOR_DETAILER_RULES, MODEL_IDS, modelVerdict, OPENING_MODELS, PACK_ID, PACK_VERSION, RULE_IDS } from "../src";

describe("the Door detailer pack", () => {
  it("declares that it needs Openings ^0.8.0, and the Openings in this repo satisfies it", () => {
    expect(DOOR_DETAILER_PACK.manifest.requires).toEqual([{ id: "openings", range: "^0.8.0" }]);
    expect(OPENINGS_VERSION).toMatch(/^0\.8\.\d+$/);
  });

  it("installs beside Openings", () => {
    expect(() => PackSet.create([OPENINGS_PACK, DOOR_DETAILER_PACK])).not.toThrow();
  });

  it("its manifest and package.json carry one version", () => {
    const pkg = JSON.parse(readFileSync(join(__dirname, "..", "package.json"), "utf8")) as { version: string };
    expect([DOOR_DETAILER_PACK.manifest.id, DOOR_DETAILER_PACK.manifest.version, pkg.version]).toEqual([PACK_ID, PACK_VERSION, PACK_VERSION]);
  });

  it("every rule is the pack's, element-scoped on openings, and reads the catalog", () => {
    // model_not_checked also lints the detailing records themselves, for a detailing that names no saved set.
    expect(DOOR_DETAILER_RULES.map((r) => [r.id, r.pack, r.scope, r.kinds, r.reads])).toEqual(
      ALL_RULE_IDS.map((id) => [id, PACK_ID, "element", id === RULE_IDS.modelNotChecked ? ["opening", "service_catalog"] : ["opening"], ["element_type", "service_catalog"]]),
    );
  });

  it.each([...MODEL_IDS])("a verdict costs little: %s at its largest timers stays far under the explorer's budget", (id) => {
    const design = OPENING_MODELS[id].design;
    const big = modelVerdict(id, { ...design, StrikeTime: 20, EntryWindow: 20, ExitUnlock: 20 });
    expect(big.distinct).toBeLessThan(10_000);
    const t0 = performance.now();
    modelVerdict(id, { ...design, StrikeTime: 19, EntryWindow: 17, ExitUnlock: 13 });
    expect(performance.now() - t0).toBeLessThan(500);
  });
});
