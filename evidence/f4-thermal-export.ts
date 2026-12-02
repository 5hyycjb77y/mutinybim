// SPDX-License-Identifier: Apache-2.0
import { deepStrictEqual, equal } from "node:assert/strict";
import { exportTo } from "@permitzip/bim-kernel/formats";
import { PackSet, withPackSet } from "@permitzip/bim-kernel/packs";
import { resolve } from "node:path";
import { runExample } from "../../bim-mcp/src/examples";
import { THERMAL_PACK, validateEpJsonDocument } from "../src";

const source = `
import { building, defineScript, units } from "@permitzip/bim-script";

const mm = units.mm;
const at = (x: number, y: number) => ({ x: mm(x), y: mm(y) });

export default defineScript({
  kind: "layout",
  reads: { levels: true },
  parameters: {},
  run(ctx) {
    const width = 24700;
    const depth = 17935;
    const height = 7700;
    const bays = 5;
    const bayWidth = width / bays;
    const level = building.level(ctx, { id: "L1", name: "Level 1", elevation: mm(0) });
    const walls = building.walls(ctx, {
      level,
      points: [
        ...Array.from({ length: bays + 1 }, (_, i) => at(i * bayWidth, 0)),
        at(width, depth),
        at(0, depth),
      ],
      closed: true,
      thickness: mm(200),
      height: mm(height),
    });
    building.space(ctx, {
      id: "f4-space",
      level,
      number: "F4",
      name: "Five-door bay",
      outline: [at(0, 0), at(width, 0), at(width, depth), at(0, depth)],
      ceilingHeight: mm(height),
    });
    for (let i = 1; i <= bays; i++) {
      building.door(ctx, {
        id: "f4-door-" + i,
        wall: walls.element(i),
        along: mm(bayWidth / 2),
        width: mm(4267),
        height: mm(4267),
        operation: "overhead",
      });
    }
  },
});
`;

type Surface = Record<string, string | number>;

function span(surface: Surface, axis: "x" | "z"): number {
  const coordinates = [1, 2, 3, 4].map((i) => Number(surface[`vertex_${i}_${axis}_coordinate`]));
  return Math.max(...coordinates) - Math.min(...coordinates);
}

async function main(): Promise<void> {
  const { model, kinds } = await runExample(source, {
    repoRoot: resolve(process.cwd()),
    modelId: "f4-five-door-bay",
  });
  deepStrictEqual([kinds.level, kinds.space, kinds.wall, kinds.opening], [1, 1, 8, 5]);
  const space = model.elements["f4-space"];
  if (space?.kind !== "space") throw new Error("F4 space was not saved");
  equal(space.bounds.kind, "outline");
  equal(space.ceilingHeightMm, 7700);

  const { bytes, row } = withPackSet(PackSet.create([THERMAL_PACK]), () => exportTo("thermal.epjson", {
    model,
    project: { id: "f4", name: "F4" },
    timeStamp: "2026-12-02T00:00:00Z",
    scope: { kind: "model" },
  }));
  const exported = JSON.parse(new TextDecoder().decode(bytes));
  const parents = exported["BuildingSurface:Detailed"] as Record<string, Surface>;
  const fenestrations = (exported["FenestrationSurface:Detailed"] ?? {}) as Record<string, Surface>;
  const doors = Object.entries(fenestrations).filter(([, surface]) => surface.surface_type === "Door");
  const validation = validateEpJsonDocument(exported);
  console.info(JSON.stringify({
    counts: row.counts,
    doors: doors.map(([name, surface]) => ({ name, parent: surface.building_surface_name, width: span(surface, "x"), height: span(surface, "z") })),
    validationErrors: validation.errors,
    warnings: row.warnings,
  }));
  equal(doors.length, 5, "epJSON door count");
  equal(new Set(doors.map(([, door]) => door.building_surface_name)).size, 5, "distinct epJSON door parents");
  for (const [, door] of doors) {
    const parent = parents[String(door.building_surface_name)];
    equal(parent?.surface_type, "Wall");
    equal(parent?.outside_boundary_condition, "Outdoors");
    equal(Math.round(span(door, "x") * 1000), 4267);
    equal(Math.round(span(door, "z") * 1000), 4267);
  }
  deepStrictEqual(validation.errors, []);
}
void main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
