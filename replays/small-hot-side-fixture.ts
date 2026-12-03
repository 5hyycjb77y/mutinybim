// Tank case from packages/bim-pack-plumbing/__tests__/heater-cold-inlet-ceiling.test.ts.
import { DEFAULT_SETTINGS, planCommit, type Command, type ElementId, type ModelState, type PartTypeDefinition, type RunSize } from "@permitzip/bim-kernel";
import { writeFileSync } from "node:fs";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { plumbingStarterTypes } from "@permitzip/bim-pack-plumbing";

installFirstPartyAddOns();
const FT = 304.8;
const IN = 25.4;
const BUILTIN = { kind: "builtin", libraryVersion: "heater-inlet-test" } as const;
const BOX = {
  geometry: [{ kind: "box" as const, center: [0, 0, 150] as [number, number, number], size: [300, 300, 300] as [number, number, number] }],
  symbol: [{ kind: "rect" as const, center: [0, 0] as [number, number], size: [300, 300] as [number, number] }],
};
const COPPER_1: RunSize = { shape: "pipe", nominalMm: 1 * IN, material: "copper", spec: "type_l" };

const WATER_SOURCE: PartTypeDefinition = {
  familyName: "Water service entry",
  typeName: "Street main",
  category: "mechanical_equipment",
  typeParams: [],
  typeValues: {},
  instanceParams: [],
  connectors: [{ id: "cw_out", label: "CW", domain: "pipe", systemKind: "domestic_cold_water", position: [0, 0, 0], direction: [1, 0, 0], shape: "round", diameter: 1 * IN, flowDirection: "out" }],
  ...BOX,
  tagFields: ["mark"],
  source: BUILTIN,
};

/** A hot-only fixture of 1.5 WSFU, named so no Table 604.3 row matches: its ceiling is the Hunter-style fit (1.98 gpm). */
const HOT_FIXTURE: PartTypeDefinition = {
  familyName: "Test basin",
  typeName: "Hot only",
  category: "plumbing_fixture",
  typeParams: [],
  typeValues: {},
  instanceParams: [],
  connectors: [{ id: "hw", label: "HW", domain: "pipe", systemKind: "domestic_hot_water", position: [100, 0, 0], direction: [1, 0, 0], shape: "round", diameter: 0.5 * IN, flowDirection: "in", flow: 1.5 }],
  ...BOX,
  tagFields: ["mark"],
  source: BUILTIN,
};

function apply(m: ModelState, cmds: readonly Command[]): ModelState {
  let cur = m;
  for (const command of cmds) {
    const d = planCommit(
      cur,
      [],
      { idempotencyKey: `heater-${cur.modelId}-${cur.revision}-${command.type}`, baseRevision: cur.revision, actor: { id: "eng", name: "Engineer", kind: "human" }, command },
      () => "2026-12-01T12:00:00.000Z",
      [],
    );
    if (!d.ok) throw new Error(`${command.type}: ${d.error.message}`);
    cur = d.model;
  }
  return cur;
}

function tankHeater(): { readonly typeId: string; readonly def: PartTypeDefinition } {
  const t = plumbingStarterTypes("test").find((e) => e.id === "builtin:plumbing-water-heater-tank@1");
  if (!t) throw new Error("no starter tank heater");
  return { typeId: t.id, def: t.definition };
}

/**
 * Street main → the heater's cold inlet; the heater's hot outlet → three 1.5 WSFU hot fixtures (4.5 WSFU hot side).
 * The heater sits 550 mm up so its ports (450 mm above its base) meet the 1000 mm pipe. The cold main comes in
 * from the west at y = 4 ft; the hot main runs west at y = 2 ft to the fixtures, its branches south, so no pipes cross.
 */
function heaterModel(heater: { readonly typeId: string; readonly def: PartTypeDefinition }): ModelState {
  const hw = (prefix: string, to: string, from: unknown, points: Array<{ x: number; y: number }>): Command =>
    ({
      type: "route_run",
      idPrefix: prefix,
      levelId: "L1",
      domain: "pipe",
      size: COPPER_1,
      elevationMm: 1000,
      system: { id: "sys-hw", kind: "domestic_hot_water", name: "HW" },
      points,
      from,
      to: { kind: "part", partId: to, connectorId: "hw" },
    }) as Command;
  const fromHeater = { kind: "part", partId: "wh", connectorId: "hw" };
  const fromMain = { kind: "run_branch", segmentId: "hw1-s2" as ElementId };
  return apply({ modelId: "heater-inlet", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS }, [
    { type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 },
    { type: "place_part", partId: "src", typeId: "t:src", partType: WATER_SOURCE, levelId: "L1", position: { x: 0, y: 4 * FT }, offsetMm: 1000, mark: "WS-1" },
    { type: "place_part", partId: "wh", typeId: heater.typeId, partType: heater.def, levelId: "L1", position: { x: 10 * FT, y: 0 }, offsetMm: 550, mark: "WH-1" },
    { type: "place_part", partId: "f1", typeId: "t:basin", partType: HOT_FIXTURE, levelId: "L1", position: { x: -10 * FT, y: 2 * FT }, offsetMm: 1000, mark: "B-1" },
    { type: "place_part", partId: "f2", typeId: "t:basin", partType: HOT_FIXTURE, levelId: "L1", position: { x: -10 * FT, y: -1 * FT }, offsetMm: 1000, mark: "B-2" },
    { type: "place_part", partId: "f3", typeId: "t:basin", partType: HOT_FIXTURE, levelId: "L1", position: { x: -10 * FT, y: -4 * FT }, offsetMm: 1000, mark: "B-3" },
    {
      type: "route_run",
      idPrefix: "cw",
      levelId: "L1",
      domain: "pipe",
      size: COPPER_1,
      elevationMm: 1000,
      system: { id: "sys-cw", kind: "domestic_cold_water", name: "CW" },
      points: [{ x: 10 * FT + 100, y: 4 * FT }],
      from: { kind: "part", partId: "src", connectorId: "cw_out" },
      to: { kind: "part", partId: "wh", connectorId: "cw" },
    },
    hw("hw1", "f1", fromHeater, [{ x: 10 * FT - 100, y: 2 * FT }]),
    hw("hw2", "f2", fromMain, [{ x: 2 * FT, y: 2 * FT }, { x: 2 * FT, y: -1 * FT }]),
    hw("hw3", "f3", fromMain, [{ x: 6 * FT, y: 2 * FT }, { x: 6 * FT, y: -4 * FT }]),
    { type: "set_system_design", systemId: "sys-cw", design: { pipe: { demandCurve: "ashrae_d" } } },
    { type: "set_system_design", systemId: "sys-hw", design: { pipe: { demandCurve: "ashrae_d" } } },
  ]);
}

const output = process.argv[2];
if (!output) throw new Error("Supply an output model filename.");
writeFileSync(output, JSON.stringify(heaterModel(tankHeater()), null, 2) + "\n");
