/**
 * @jest-environment node
 *
 * Clean Export P0 Showcase ratchet: runs `scoreIfcExport` on the full Showcase
 * model and holds export-side fault counts at or below the 737b7925 baseline,
 * while proving zero round-trip drops and preserving every kind that already
 * round-trips cleanly. Counts may only improve.
 */
import { createShowcaseDemoModel } from "@permitzip/bim-first-party/seed";
import { scoreIfcExport } from "../src";

const PROJECT = { id: "8e4b2d17-3c6a-4f95-b0d1-5a7e9c2f4b31", name: "Showcase Clean Export Baseline" };
const TIME_STAMP = "2026-12-10T00:00:00Z";

/** Baseline ceilings measured at upstream main 737b7925. Ratchet: may only go down. */
const MAX_BASELINE = {
  bodilessSilent: 38,
  bodilessSilentZones: 25,
  bodilessSilentFeatureLines: 8,
  bodilessWarned: 12,
  unplaced: 8,
  boxedSteel: 120,
  brokenCircuits: 3,
} as const;

/** Superset floor: kinds that must not regress on round-trip count. */
const MIN_ROUND_TRIP: Readonly<Record<string, number>> = {
  level: 4,
  wall: 68,
  opening: 31,
  beam: 72,
  column: 48,
  component: 39,
  ceiling: 3,
  room: 2,
  slab: 24,
  "architecture.roof": 2,
  mep_system: 18,
  part: 351,
  run_segment: 219,
  run_fitting: 194,
  service_link: 16,
};

describe("Clean Export P0: Showcase IFC export score ratchet", () => {
  const model = createShowcaseDemoModel("showcase");
  const score = scoreIfcExport(model, { project: PROJECT, timeStamp: TIME_STAMP });

  it("holds every export-side fault ceiling at or below the 737b7925 baseline", () => {
    expect(score.counts.bodilessSilent).toBeLessThanOrEqual(MAX_BASELINE.bodilessSilent);
    expect(score.bodilessSilentByEntity["IfcSpatialZone"] ?? 0).toBeLessThanOrEqual(MAX_BASELINE.bodilessSilentZones);
    expect(score.bodilessSilentByEntity["IfcGeographicElement"] ?? 0).toBeLessThanOrEqual(MAX_BASELINE.bodilessSilentFeatureLines);
    expect(score.counts.bodilessWarned).toBeLessThanOrEqual(MAX_BASELINE.bodilessWarned);
    expect(score.counts.unplaced).toBeLessThanOrEqual(MAX_BASELINE.unplaced);
    expect(score.counts.boxedSteel).toBeLessThanOrEqual(MAX_BASELINE.boxedSteel);
    expect(score.counts.brokenCircuits).toBeLessThanOrEqual(MAX_BASELINE.brokenCircuits);
  });

  it("lands with zero dropped records and never regresses any round-tripped kind", () => {
    expect(score.counts.dropped).toBe(0);
    expect(score.counts.converted).toBeGreaterThanOrEqual(1069);
    for (const [kind, floor] of Object.entries(MIN_ROUND_TRIP)) {
      expect(score.byKind[kind]?.roundTrip ?? 0).toBeGreaterThanOrEqual(floor);
    }
  });
});
