/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { showcaseSweptTerrain } from "../../bim-first-party/src/seed/showcase-swept-terrain";
import { CIVIL_MATERIAL } from "@permitzip/bim-pack-civil";
import { buildSheetSceneFor, gatedRecordFeatures, sceneToSvg, sheetProof } from "@permitzip/bim-kernel";
import { PROTOCOL_FEATURES } from "@permitzip/bim-sync";
import { twoLevels } from "../../bim-kernel/__tests__/a13a-fixtures";
import { civil, defineScript, runScript, sliceModel, type CivilDesignVehicleSpec } from "../src";
import example from "../examples/civil-swept-terrain";

installFirstPartyAddOns();
const FEATURES = [...new Set([...Object.values(PROTOCOL_FEATURES), ...gatedRecordFeatures()])];

test("actual C-107/C-108 seed and runnable script expose measured spacing, not just its label", async () => {
  const log = twoLevels("track-width");
  log.ok({ type: "create_element_type", typeId: "type-slab-civil-concrete", name: "Site concrete", forKinds: ["slab"], values: { "material.id": CIVIL_MATERIAL.concreteSidewalk } });
  for (const command of showcaseSweptTerrain()) log.ok(command);
  const slice = sliceModel(log.head, example.manifest.reads, [], FEATURES);
  const result = await runScript(example, { slice, values: {}, scriptHash: "sha256:c108" });
  if (result.kind !== "edits") throw new Error("Expected read-only terrain report");
  expect(result.steps).toBe(0);
  expect(result.report).toEqual(expect.arrayContaining([
    expect.objectContaining({ label: "C-107 route B · custom yard truck", value: expect.objectContaining({ trackWidthFt: 6.5, status: "CONFLICT", peakGradePct: expect.closeTo(12, 6) }) }),
    expect.objectContaining({ label: "C-108 shoulder · measured wheel spacing", value: { assumed: { status: "CONFLICT", firstConflictMm: 0 }, measured: { status: "PASS", firstConflictMm: null } } }),
    expect.objectContaining({ label: "fl-c108-mild-gap", value: expect.objectContaining({ status: "NOT_EVALUATED" }) }),
  ]));
  const svg = sceneToSvg(buildSheetSceneFor(log.head, "sheet-c108", { projectName: "Showcase" })).replace(/\u00a0/g, " ");
  expect(svg).toContain("measured 1800 mm wheels stay flat");
  expect(svg).toContain("CROSS SLOPE EXCEEDED");
  expect(sheetProof(log.head, "sheet-c108").findings).toEqual([]);

  // Same script-kit boundary used by the real example, not only direct calc calls.
  const bad: readonly unknown[] = ["7", null, true, -1, 0, 0.01, Infinity, NaN, 9];
  const def = defineScript({ kind: "layout", reads: { calc: ["civil.swept_path"] }, run(ctx) {
    const base = { id: "x", name: "Synthetic", widthFt: 8, wheelbaseFt: 20, frontOverhangFt: 4, rearOverhangFt: 6, maxSteerAngleDeg: 31.5 };
    const trailer = { widthFt: 8, wheelbaseFt: 20, frontOverhangFt: 0, rearOverhangFt: 6, kingpinOffsetFt: 0 };
    for (const trackWidthFt of bad) {
      for (const vehicle of [{ ...base, trackWidthFt }, { ...base, trailer: { ...trailer, trackWidthFt } }]) {
        const r = civil.sweptPath(ctx, { vehicle: vehicle as CivilDesignVehicleSpec, featureLineId: "fl-c108-cross" });
        ctx.report("invalid", r.ok);
      }
    }
  } });
  const refused = await runScript(def, { slice: sliceModel(log.head, def.manifest.reads, [], FEATURES), values: {}, scriptHash: "sha256:reject-track" });
  if (refused.kind !== "edits") throw new Error("Expected read-only invalid-input report");
  expect(refused.steps).toBe(0);
  expect(refused.report?.map(row => row.value)).toEqual(Array(18).fill(false));
});
