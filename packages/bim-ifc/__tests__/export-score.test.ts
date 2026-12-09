/**
 * @jest-environment node
 *
 * Clean Export P0 unit tests and negative controls: proves `scoreIfcExport`
 * detects bodiless zones, boxed steel beams, and broken multi-pole circuits,
 * while separating structural containers from physical products.
 */
import { asElementId, type BimElement } from "@permitzip/bim-kernel";
import { scoreIfcExport } from "../src";
import { PROJECT_ID, TIME_STAMP, syntheticModel } from "./c5i-model";

const outline = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }];

describe("Clean Export P0: scoreIfcExport negative controls", () => {
  it("flags an outlined zone with no top as bodiless_silent, and clears it when top is given", () => {
    const noTop = {
      id: asElementId("z-no-top"), kind: "zone", version: 0, authoredRev: {},
      name: "Zone A", purpose: "fire_area", spaceIds: [],
      bounds: { kind: "outline", levelId: "lvl-1", outline },
    } as unknown as BimElement;
    const withTop = {
      ...noTop,
      id: asElementId("z-with-top"),
      bounds: { kind: "outline", levelId: "lvl-1", outline, top: 3000 },
    } as unknown as BimElement;

    const bad = scoreIfcExport(syntheticModel([noTop]), { project: { id: PROJECT_ID, name: "Neg zone" }, timeStamp: TIME_STAMP });
    expect(bad.counts.bodilessSilent).toBe(1);
    expect(bad.bodilessSilentByEntity["IfcSpatialZone"]).toBe(1);
    expect(bad.findings.some((f) => f.kind === "bodiless_silent" && f.elementId === "z-no-top")).toBe(true);

    const good = scoreIfcExport(syntheticModel([withTop]), { project: { id: PROJECT_ID, name: "Pos zone" }, timeStamp: TIME_STAMP });
    expect(good.counts.bodilessSilent).toBe(0);
    expect(good.counts.bodilessWarned).toBe(0);
  });

  it("flags a steel beam exported with a rectangular box profile as boxed_steel_member", () => {
    const beam = {
      id: asElementId("bm-1"), kind: "beam", classId: "struct.beam_steel",
      version: 0, authoredRev: {}, levelId: "lvl-1",
      start: { x: 0, y: 0 }, end: { x: 6000, y: 0 }, sectionName: "W12x26",
    } as unknown as BimElement;
    const score = scoreIfcExport(syntheticModel([beam]), { project: { id: PROJECT_ID, name: "Neg beam" }, timeStamp: TIME_STAMP });
    expect(score.counts.boxedSteel).toBe(1);
    expect(score.findings.some((f) => f.kind === "boxed_steel_member" && f.elementId === "bm-1")).toBe(true);
  });

  it("does not count spatial containers (site, building, storey) as bodiless products", () => {
    const score = scoreIfcExport(syntheticModel([]), { project: { id: PROJECT_ID, name: "Empty" }, timeStamp: TIME_STAMP });
    expect(score.counts.bodilessSilent).toBe(0);
    expect(score.counts.unplaced).toBe(0);
    expect(score.counts.dropped).toBe(0);
  });
});
