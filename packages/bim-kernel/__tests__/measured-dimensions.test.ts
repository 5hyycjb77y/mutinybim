/** @jest-environment node */
import { createHash } from "node:crypto";
import { modelFileText, parseModelFile } from "@permitzip/bim-cli";
import { applyChangeset, asElementId, commandSchema, compareMeasuredObservation, measuredGeometryValue, measuredObservation, measuredObservationDrift, planCommit, withUpgradePolicy, type BimElement, type ModelState, type Wall } from "../src";
import { exportStl } from "../src/export/mesh-targets";
import { floor } from "./g7-fixtures";
import { box, modelWith } from "./a13b-fixtures";

const actor = { id: "synthetic-surveyor", name: "Synthetic surveyor", kind: "human" as const };
let sequence = 0;

function commit(model: ModelState, command: unknown): ModelState {
  const decision = withUpgradePolicy(() => true, () => planCommit(model, [], {
    idempotencyKey: `measured-dimensions-${++sequence}`,
    baseRevision: model.revision,
    actor,
    command: commandSchema.parse(command),
  }, () => "2026-12-12T12:00:00.000Z"));
  if (!decision.ok) throw new Error(decision.error.message);
  expect(applyChangeset(model, decision.changeset)).toEqual(decision.model);
  return decision.model;
}

function wallMeshHash(model: ModelState): string {
  const { bytes } = exportStl(model, { kind: "elements", ids: [asElementId("W-14")] }, { unit: "mm", centerAtOrigin: false });
  return createHash("sha256").update(bytes).digest("hex");
}

describe("dated measured geometry observations", () => {
  it("refuses a level height whose two anchors are the same level", () => {
    const base = modelWith([]);
    const geometry = { kind: "level_height", elementId: "L1", basis: "elevation", referenceDatumId: "L2" } as const;
    expect(measuredGeometryValue(base, geometry)).toBe(4000);
    expect(measuredGeometryValue(base, { ...geometry, referenceDatumId: "L1" })).toBeNull();
  });

  it("measures the detector's two actual inside faces and refuses a repeated face", () => {
    const base = modelWith(box("w", 0, 0, 6000, 4000));
    const model = commit(base, { type: "place_space_in_walls", spaceId: "s-101", levelId: "L1", seed: { x: 2500, y: 1500 } });
    const geometry = {
      kind: "room_dimension", elementId: "s-101", basis: "wall_face", axis: "x", transectAtMm: 1500,
      fromBoundary: { elementId: "w-w", face: "left" }, toBoundary: { elementId: "w-e", face: "left" },
    } as const;
    expect(measuredGeometryValue(model, geometry)).toBe(5800);
    expect(measuredGeometryValue(model, { ...geometry, toBoundary: geometry.fromBoundary })).toBeNull();
  });

  it("retains the source reading but refuses comparison if it is copied into a different model with matching IDs", () => {
    const model = commit(modelWith([], "original"), {
      type: "record_measured_observation", observationId: "height-1",
      geometry: { kind: "level_height", elementId: "L1", referenceDatumId: "L2", basis: "elevation" },
      valueMm: 4010, toleranceMm: 10, method: "tape", measuredAt: "2026-12-12",
      source: "Synthetic field note", measuredBy: "Surveyor", recordedBy: "Recorder",
    });
    expect(measuredObservationDrift(model, "height-1")?.withinTolerance).toBe(true);
    const elsewhere = { ...model, modelId: "copy" };
    expect(measuredObservation(elsewhere, "height-1")?.observation.valueMm).toBe(4010);
    expect(compareMeasuredObservation(elsewhere, "height-1")).toMatchObject({ status: "cannot_compare", reason: expect.stringMatching(/model/i) });
  });

  it("records a measurement, computes drift and tolerates observation metadata in geometry reads", () => {
    const start = floor("measured-dimensions-test");
    const geometryHashBefore = wallMeshHash(start);
    const geometry = { kind: "wall_run", elementId: "W-14", fromEndpoint: "start", toEndpoint: "end", basis: "centerline" } as const;
    const observation = {
      type: "record_measured_observation",
      observationId: "measure-W-14",
      geometry,
      valueMm: 4020,
      sourceValue: 158.26771653543307,
      sourceUnit: "in",
      toleranceMm: 10,
      method: "steel tape",
      measuredAt: "2026-12-12",
      source: "synthetic field note 1",
      measuredBy: "Synthetic surveyor",
      recordedBy: "Synthetic transcriber",
    };
    const recorded = commit(start, observation);

    expect(wallMeshHash(recorded)).toBe(geometryHashBefore);
    expect(recorded.elements["measure-W-14"]).toMatchObject({ kind: "observation", schemaVersion: 2 });
    expect(measuredObservation(recorded, "measure-W-14")?.observation).toMatchObject({ geometry: observation.geometry, valueMm: 4020, toleranceMm: 10 });
    expect(measuredObservation(recorded, "measure-W-14")?.observation).toMatchObject({ sourceValue: observation.sourceValue, sourceUnit: "in", capturedRevision: start.revision, modelId: start.modelId, recordedBy: "Synthetic transcriber" });
    expect(measuredGeometryValue(recorded, observation.geometry)).toBe(4000);
    expect(measuredObservationDrift(recorded, "measure-W-14")).toMatchObject({
      modelValueMm: 4000,
      measuredValueMm: 4020,
      differenceMm: -20,
      toleranceMm: 10,
      withinTolerance: false,
    });
    expect(measuredObservationDrift(start, "missing-observation")).toBeNull();

    const reopened = parseModelFile(modelFileText(recorded), "measured-dimensions-test.model.json");
    expect(measuredObservation(reopened, "measure-W-14")?.observation.valueMm).toBe(4020);
    expect(measuredObservationDrift(reopened, "measure-W-14")).toEqual(measuredObservationDrift(recorded, "measure-W-14"));

    const originalWall = recorded.elements["W-14"];
    if (originalWall?.kind !== "wall") throw new Error("fixture wall is missing");
    const editedGeometry = { ...recorded, elements: { ...recorded.elements, "W-14": { ...originalWall, end: { ...originalWall.end, x: 8010 } } } };
    expect(wallMeshHash(editedGeometry)).not.toBe(geometryHashBefore);
  });

  it("rejects invalid measurement dimensions and missing referenced geometry", () => {
    const model = floor("measured-dimensions-invalid");
    const badTolerance = {
      type: "record_measured_observation",
      observationId: "bad-tolerance",
      geometry: { kind: "opening_width", elementId: "opening-1" },
      valueMm: 900,
      toleranceMm: -1,
      method: "steel tape",
      measuredAt: "2026-12-12",
      source: "synthetic field note",
      measuredBy: "Synthetic surveyor",
      recordedBy: "Synthetic transcriber",
    };
    expect(commandSchema.safeParse(badTolerance).success).toBe(false);

    expect(() => commit(model, { ...badTolerance, toleranceMm: 10 })).toThrow("There is no geometry element opening-1");
    expect(() => commandSchema.parse({ ...badTolerance, toleranceMm: 10, geometry: { kind: "wall_run", elementId: "W-14" }, measuredAt: "2026-02-30" })).toThrow("valid calendar date");
  });

  it("records an unpaired level dimension but names why it cannot be compared", () => {
    const start = floor("measured-dimensions-unpaired-level");
    const recorded = commit(start, {
      type: "record_measured_observation",
      observationId: "measure-level-height",
      geometry: { kind: "level_height", elementId: "L1", basis: "elevation" },
      valueMm: 2800,
      toleranceMm: 10,
      method: "laser measure",
      measuredAt: "2026-12-12",
      source: "synthetic field note",
      measuredBy: "Synthetic surveyor",
      recordedBy: "Synthetic transcriber",
    });
    expect(compareMeasuredObservation(recorded, "measure-level-height")).toEqual({
      status: "cannot_compare",
      observationId: "measure-level-height",
      elementId: "L1",
      reason: "Choose the second level datum explicitly before comparing this height.",
    });
  });

  it("uses the selected station on actual staggered bounded edges and refuses when one edge does not reach it", () => {
    const base = floor("measured-dimensions-staggered-room");
    const west = { ...base.elements["W-14"], id: asElementId("west"), kind: "wall" as const, start: { x: 0, y: 2000 }, end: { x: 0, y: 3500 }, thickness: 150 } as unknown as Wall;
    const east = { ...base.elements["W-14"], id: asElementId("east"), kind: "wall" as const, start: { x: 4000, y: 2500 }, end: { x: 4000, y: 6000 }, thickness: 150 } as unknown as Wall;
    const originalSpace = base.elements.S101;
    if (originalSpace?.kind !== "space") throw new Error("fixture space is missing");
    const bounded = {
      ...originalSpace,
      bounds: {
        kind: "bounded" as const,
        levelId: asElementId("L1"),
        seed: { x: 1000, y: 3000 },
        outline: [{ x: 75, y: 2000 }, { x: 3925, y: 2000 }, { x: 3925, y: 3500 }, { x: 75, y: 3500 }],
        boundary: [
          { elementId: asElementId("west"), start: { x: 75, y: 2000 }, end: { x: 75, y: 3500 } },
          { elementId: asElementId("east"), start: { x: 3925, y: 2500 }, end: { x: 3925, y: 3500 } },
        ],
      },
    } as BimElement;
    const model: ModelState = { ...base, elements: { ...base.elements, west, east, S101: bounded } };
    const transect = {
      kind: "room_dimension",
      elementId: "S101",
      axis: "x",
      transectAtMm: 3000,
      basis: "wall_face",
      fromBoundary: { elementId: "west", face: "right" },
      toBoundary: { elementId: "east", face: "left" },
    } as const;
    expect(measuredGeometryValue(model, transect)).toBe(3850);
    expect(measuredGeometryValue(model, { ...transect, transectAtMm: 4000 })).toBeNull();
  });
});
