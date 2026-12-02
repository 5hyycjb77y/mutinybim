// SPDX-License-Identifier: Apache-2.0
/** @jest-environment node */
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  asElementId,
  asRevision,
  DEFAULT_SETTINGS,
  executeCommand,
  withUpgradePolicy,
  type ModelState,
} from "@permitzip/bim-kernel";
import { compileModelToEpJson, parseEnergyPlusSummaryOutput, validateEpJsonDocument } from "../src";

const levelId = asElementId("L1");

function startModel(id: string) {
  let model: ModelState = { modelId: id, revision: asRevision(0), elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  const apply = (command: Parameters<typeof executeCommand>[1]) => {
    const result = withUpgradePolicy(() => true, () => executeCommand(model, command));
    if (!result.ok) throw new Error(`${command.type}: ${result.error.message}`);
    model = result.model;
  };
  apply({ type: "create_level", levelId, name: "Level 1", elevationMm: 0 });
  apply({
    type: "set_site_location",
    location: { latitudeDeg: 37.5407, longitudeDeg: -77.436, elevationMm: 49987.2, timeZoneOffsetHours: -5, label: "Richmond, VA" },
    climate: { climateZone: "4A", stationId: "KRIC", stationName: "Richmond Intl AP" },
    designConditions: [
      { id: "summer-rtu", label: "Summer 0.4% RTU DB", season: "summer", basis: "cooling_dry_bulb", dryBulbC: 35, wetBulbC: 24.4, dailyRangeC: 11.1, month: 7, day: 21 },
      { id: "summer-doas", label: "Summer 0.4% DOAS Enthalpy", season: "summer", basis: "peak_enthalpy", dryBulbC: 32.2, enthalpyKJPerKg: 92, month: 7, day: 21 },
      { id: "winter-99.6", label: "Winter 99.6% Heating", season: "winter", basis: "heating_dry_bulb", dryBulbC: -10, month: 1, day: 21 },
    ],
  });
  const walls = (points: { x: number; y: number }[], heightMm: number, closed = false) =>
    apply({ type: "create_elements", idPrefix: "w", levelId, kind: "wall", points, closed, size: { thicknessMm: 200, heightMm } });
  const space = (name: string, x0: number, y0: number, x1: number, y1: number, ceilingHeightMm: number) =>
    apply({
      type: "create_space",
      spaces: [{
        spaceId: asElementId(`sp-${name}`), levelId, number: name, name, ceilingHeightMm,
        outline: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }],
      }],
    });
  const door = (index: number, s: number, widthMm = 1000, heightMm = 2100) =>
    apply({
      type: "create_hosted", elementId: asElementId(`door-${index}`), kind: "opening",
      openingType: "door", hostId: asElementId(`w-${index}`), s, side: 1, size: { widthMm, heightMm },
    });
  return { apply, walls, space, door, get model() { return model; } };
}

// The default office in epjson-compiler.test.ts, with the same model and element IDs.
function office(angleDeg?: number): ModelState {
  const fixture = startModel("m-thermal-epjson");
  fixture.walls([{ x: 0, y: 0 }, { x: 6000, y: 0 }, { x: 6000, y: 4000 }, { x: 0, y: 4000 }], 3000, true);
  fixture.apply({
    type: "place_space_in_walls", spaceId: asElementId("sp-101"), levelId,
    seed: { x: 3000, y: 2000 }, number: "101", name: "Office",
  });
  fixture.apply({
    type: "create_hosted", elementId: asElementId("win-1"), kind: "opening", openingType: "window",
    hostId: asElementId("w-1"), s: 3000, side: 1, size: { widthMm: 2000, heightMm: 1500 },
    values: { "thermal.u_value": 1.6, "thermal.shgc": 0.36 },
  });
  if (angleDeg !== undefined) fixture.apply({ type: "set_true_north", angleDeg });
  return fixture.model;
}

function unequalSharedWall(): ModelState {
  const fixture = startModel("f1-unequal-shared-wall");
  fixture.walls([{ x: 0, y: 0 }, { x: 0, y: 6000 }], 3000);
  fixture.space("A", -4000, 0, 0, 6000, 3000);
  fixture.space("B", 0, 0, 4000, 4000, 3000);
  fixture.door(1, 2000);
  return fixture.model;
}

function doorOutsideParent(): ModelState {
  const fixture = startModel("f2-door-outside-parent");
  fixture.walls([{ x: 0, y: 0 }, { x: 6000, y: 0 }], 3000);
  fixture.space("A", 500, 0, 6000, 4000, 3000);
  fixture.door(1, 700);
  return fixture.model;
}

function fiveBayDoors(): ModelState {
  const fixture = startModel("f4-five-bay-doors");
  fixture.walls(Array.from({ length: 6 }, (_, i) => ({ x: i * 4940, y: 0 })), 7700);
  fixture.space("Warehouse", 0, 0, 24700, 17935, 7700);
  for (let index = 1; index <= 5; index++) fixture.door(index, 2470, 4267, 4267);
  return fixture.model;
}

type Compiled = ReturnType<typeof compileModelToEpJson>;
type Document = Record<string, Record<string, Record<string, unknown>>>;

const energyPlus = process.env.ENERGYPLUS_BIN;
const output = process.env.ENERGYPLUS_EVIDENCE_DIR;
const run = energyPlus && output ? it : it.skip;

run("runs the PR #355 exports and diagnostic variants with EnergyPlus", () => {
  const weather = process.env.ENERGYPLUS_EPW;
  if (!energyPlus || !output || !weather) throw new Error("Set ENERGYPLUS_BIN, ENERGYPLUS_EVIDENCE_DIR and ENERGYPLUS_EPW.");
  const outputDir = resolve(output);
  mkdirSync(outputDir, { recursive: true });
  const nativeDir = mkdtempSync(join(outputDir, "native-"));
  const runFixture = (id: string, compiled: Compiled, inputText: string, annual = false) => {
    const input = join(outputDir, `${id}.epJSON`);
    const runDir = join(nativeDir, id);
    mkdirSync(runDir);
    writeFileSync(input, inputText);
    const validation = validateEpJsonDocument(JSON.parse(readFileSync(input, "utf8")));
    const result = spawnSync(energyPlus, [...(annual ? ["-w", resolve(weather)] : ["-D"]), "-d", runDir, input], { encoding: "utf8" });
    if (result.error) throw result.error;
    copyFileSync(join(runDir, "eplusout.err"), join(outputDir, `${id}.err`));
    const evidence = { validation, exitCode: result.status, counts: compiled.counts };
    writeFileSync(join(runDir, "result.json"), JSON.stringify(evidence, null, 2) + "\n");
    writeFileSync(join(runDir, "console.log"), result.stdout + result.stderr);
    return { runDir, exitCode: result.status };
  };

  const fixtures = {
    F0: compileModelToEpJson(office()),
    F1: compileModelToEpJson(unequalSharedWall()),
    F2: compileModelToEpJson(doorOutsideParent()),
    F3: compileModelToEpJson(office(90)),
    F4: compileModelToEpJson(fiveBayDoors()),
    F5: compileModelToEpJson(office(), { runWeatherFilePeriod: true }),
  };
  for (const [id, compiled] of Object.entries(fixtures)) {
    runFixture(id, compiled, compiled.jsonText, id === "F5");
  }

  const variant = (id: string, compiled: Compiled, edit: (doc: Document) => void, annual = false) => {
    const doc: Document = JSON.parse(compiled.jsonText);
    edit(doc);
    return runFixture(id, compiled, JSON.stringify(doc, null, 2) + "\n", annual);
  };
  const disableSystemSizing = (doc: Document) => {
    delete doc["Sizing:System"];
    Object.values(doc.SimulationControl!)[0]!.do_system_sizing_calculation = "No";
  };
  const setNorth = (doc: Document, degrees: number) => {
    Object.values(doc.Building!)[0]!.north_axis = degrees;
  };
  const addSolarOutput = (doc: Document) => {
    doc["Output:Variable"] = {
      WindowSolar: { key_value: "*", variable_name: "Surface Window Transmitted Solar Radiation Energy", reporting_frequency: "RunPeriod" },
    };
  };
  const officeDiagnostic = variant("F0-zone-only", fixtures.F0, (doc) => {
    disableSystemSizing(doc);
    doc["Output:JSON"] = { Native: { option_type: "TimeSeriesAndTabular", output_json: "Yes" } };
  });
  variant("F1-linked-doors", fixtures.F1, (doc) => {
    disableSystemSizing(doc);
    const doors = Object.entries(doc["FenestrationSurface:Detailed"] ?? {});
    expect(doors).toHaveLength(2);
    const [aName, a] = doors[0]!;
    const [bName, b] = doors[1]!;
    a.outside_boundary_condition_object = bName;
    b.outside_boundary_condition_object = aName;
  });
  variant("F2-zone-only", fixtures.F2, disableSystemSizing);
  variant("F3-axis270", fixtures.F3, (doc) => setNorth(doc, 270));
  const axis90 = variant("F3-axis90-solar", fixtures.F3, (doc) => {
    disableSystemSizing(doc);
    addSolarOutput(doc);
  });
  const axis270 = variant("F3-axis270-solar", fixtures.F3, (doc) => {
    disableSystemSizing(doc);
    addSolarOutput(doc);
    setNorth(doc, 270);
  });
  variant("F4-zone-only", fixtures.F4, disableSystemSizing);
  variant("F5-zone-only", fixtures.F5, disableSystemSizing, true);

  expect(officeDiagnostic.exitCode).toBe(0);
  expect(axis90.exitCode).toBe(0);
  expect(axis270.exitCode).toBe(0);
  for (const [id, { runDir }] of [["F3-axis90-solar", axis90], ["F3-axis270-solar", axis270]] as const) {
    copyFileSync(join(runDir, "eplusout.eso"), join(outputDir, `${id}.eso`));
  }

  const csv = readFileSync(join(officeDiagnostic.runDir, "eplustbl.csv"), "utf8");
  const json: unknown = JSON.parse(readFileSync(join(officeDiagnostic.runDir, "eplusout.json"), "utf8"));
  const parsed = {
    csv: parseEnergyPlusSummaryOutput(fixtures.F0, undefined, csv),
    json: parseEnergyPlusSummaryOutput(fixtures.F0, json),
    combined: parseEnergyPlusSummaryOutput(fixtures.F0, json, csv),
  };
  writeFileSync(join(outputDir, "F0-zone-only-parser.json"), JSON.stringify(parsed, null, 2) + "\n");
});
