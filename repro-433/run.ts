// SPDX-License-Identifier: Apache-2.0

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_SETTINGS, asElementId, canonicalJson, elementsOfKind, executeCommand,
  extractSpaceAnalyticalBoundaries, withUpgradePolicy, type ModelState,
} from "@permitzip/bim-kernel";
import { exportTo } from "@permitzip/bim-kernel/formats";
import { bindModelPacks, PackSet } from "@permitzip/bim-kernel/packs";
import { THERMAL_PACK, validateEpJsonDocument } from "@permitzip/bim-pack-thermal";
import { building, defineScript, runScript, sliceModel, units } from "@permitzip/bim-script";
import { PROTOCOL_FEATURES } from "@permitzip/bim-sync";

const segmentMm = 2000;
const roomHeightMm = 3000;
const doorWidthMm = 900;
const doorHeightMm = 2100;
const doorAreaM2 = doorWidthMm * doorHeightMm / 1e6;
const thermalPacks = PackSet.create([THERMAL_PACK]);
const features = Object.values(PROTOCOL_FEATURES);
const featureSet: ReadonlySet<string> = new Set(features);

function point(x: number, y = 0) {
  return { x: units.mm(x), y: units.mm(y) };
}

function sha256(bytes: string | Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function makeModel(hostCount: number): Promise<ModelState> {
  const script = defineScript({
    kind: "layout",
    parameters: {},
    reads: { levels: true, kinds: ["wall", "opening", "space"] },
    run(ctx) {
      const level = building.level(ctx, { id: "level", name: "Level 1", elevation: units.mm(0) });
      const walls = building.walls(ctx, {
        id: "wall",
        level,
        height: units.mm(roomHeightMm),
        thickness: units.mm(200),
        points: Array.from({ length: hostCount + 1 }, (_, i) => point(i * segmentMm)),
      });
      for (let index = 1; index <= hostCount; index++) {
        building.door(ctx, {
          id: `door-${index}`,
          wall: walls.element(index),
          along: units.mm(segmentMm / 2),
          width: units.mm(doorWidthMm),
          height: units.mm(doorHeightMm),
        });
      }
      building.space(ctx, {
        id: "room",
        level,
        number: "1",
        name: "Test room",
        ceilingHeight: units.mm(roomHeightMm),
        outline: [point(0), point(hostCount * segmentMm), point(0, 4000)],
      });
    },
  });
  let model: ModelState = {
    modelId: `repro-433-n${hostCount}`,
    revision: 0 as ModelState["revision"],
    elements: {},
    connections: [],
    settings: DEFAULT_SETTINGS,
  };
  bindModelPacks(model.modelId, thermalPacks);
  const output = await runScript(script, {
    slice: sliceModel(model, script.manifest.reads, [], features),
    values: {},
    scriptHash: sha256(model.modelId),
    packs: thermalPacks,
  });
  assert.equal(output.kind, "edits");
  for (const batch of output.batches) {
    const result = withUpgradePolicy((feature) => featureSet.has(feature), () => executeCommand(model, batch));
    if (!result.ok) throw new Error(`${batch.type}: ${result.error.message}`);
    model = result.model;
  }
  return model;
}

async function runCase(hostCount: number, expectedCount: number, outputDir: string) {
  const model = await makeModel(hostCount);
  const doors = elementsOfKind(model.elements, "opening").map((door) => ({
    id: door.id,
    host: door.hostId,
    openingType: door.openingType,
    widthMm: door.width,
    heightMm: door.height,
  })).sort((a, b) => a.id.localeCompare(b.id));
  assert.equal(doors.length, hostCount);
  assert.equal(new Set(doors.map(({ host }) => host)).size, hostCount);
  assert.ok(doors.every((door) => door.openingType === "door" && door.widthMm === doorWidthMm && door.heightMm === doorHeightMm));
  assert.equal(elementsOfKind(model.elements, "wall").length, hostCount);
  assert.equal(elementsOfKind(model.elements, "space").length, 1);

  const boundary = extractSpaceAnalyticalBoundaries(model, asElementId("room"));
  assert.ok(boundary?.watertight);
  const faces = boundary.surfaces.filter((face) => face.verticesMm.every(([, y]) => y === 0));
  assert.equal(faces.length, expectedCount);
  const openings = faces.flatMap((face) => face.subSurfaces);
  assert.equal(openings.length, expectedCount);
  const visibleDoorIds = [...new Set(openings.map((opening) => opening.elementId))].sort();
  assert.equal(visibleDoorIds.length, expectedCount);
  assert.ok(openings.every((opening) => opening.withinHostBounds && Math.abs(opening.grossAreaM2 - doorAreaM2) < 1e-8));
  const grossAreaM2 = faces.reduce((sum, face) => sum + face.grossAreaM2, 0);
  const netAreaM2 = faces.reduce((sum, face) => sum + face.netAreaM2, 0);
  assert.equal(grossAreaM2, hostCount * segmentMm * roomHeightMm / 1e6);
  assert.ok(Math.abs(netAreaM2 - (grossAreaM2 - expectedCount * doorAreaM2)) < 1e-8);

  const exported = exportTo("thermal.epjson", {
    model,
    project: { id: model.modelId, name: "Issue 433 synthetic repro" },
    scope: { kind: "model" },
    timeStamp: "2000-01-01T00:00:00Z",
    fileName: `n${hostCount}.epjson`,
  });
  const document = JSON.parse(new TextDecoder().decode(exported.bytes));
  const validation = validateEpJsonDocument(document);
  const fenestrations = Object.entries(document["FenestrationSurface:Detailed"] as Record<
    string, { surface_type: string; building_surface_name: string }
  >).map(([name, row]) => ({ name, ...row }));
  assert.ok(validation.ok, JSON.stringify(validation.errors));
  assert.equal(exported.row.counts.zones, 1);
  assert.equal(exported.row.counts.fenestrations, expectedCount);
  assert.equal(fenestrations.length, expectedCount);
  assert.ok(fenestrations.every((row) => row.surface_type === "Door"));
  for (const id of visibleDoorIds) {
    assert.equal(fenestrations.filter((row) => row.name.endsWith(`_${id}`)).length, 1);
  }
  if (hostCount > 1) writeFileSync(join(outputDir, exported.row.fileName), exported.bytes);

  return {
    hostCount,
    modelSha256: sha256(canonicalJson(model)),
    authoredDoors: doors,
    analytical: {
      watertight: boundary.watertight,
      grossAreaM2,
      netAreaM2,
      missingDoorIds: doors.map(({ id }) => id).filter((id) => !visibleDoorIds.includes(id)),
      faces: faces.map((face) => ({
        host: face.sourceElementId,
        xRangeMm: [
          Math.min(...face.verticesMm.map(([x]) => x)),
          Math.max(...face.verticesMm.map(([x]) => x)),
        ],
        openings: face.subSurfaces.map((opening) => ({
          id: opening.elementId,
          areaM2: opening.grossAreaM2,
          withinHostBounds: opening.withinHostBounds,
        })),
      })),
    },
    thermalExport: {
      target: exported.row.target,
      counts: exported.row.counts,
      sha256: sha256(exported.bytes),
      warnings: exported.row.warnings,
      fenestrations: fenestrations.map((row) => ({
        name: row.name, type: row.surface_type, surface: row.building_surface_name,
      })),
      validation,
    },
  };
}

async function main() {
  const [, , mode, outputDir] = process.argv;
  assert.ok(mode === "baseline" || mode === "replay", "Expected baseline or replay");
  assert.ok(outputDir, "Expected an output directory");
  mkdirSync(outputDir, { recursive: true });
  const gitHead = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const cases = [];
  for (const hostCount of [1, 2, 5]) {
    cases.push(await runCase(hostCount, mode === "baseline" ? 1 : hostCount, outputDir));
  }
  console.log(JSON.stringify({ mode, gitHead, node: process.version, cases }, null, 2));
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
