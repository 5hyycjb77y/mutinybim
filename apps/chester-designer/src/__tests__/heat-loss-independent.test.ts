// SPDX-License-Identifier: Apache-2.0
import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { Log } from "../../../../packages/bim-kernel/__tests__/a13a-fixtures";
import { estimateHeatLoss } from "../heat-loss";
import { comparePump } from "../heat-rating";
import { add } from "./heat-loss-fixture";

const design = { indoor: 19, outdoor: -5, wall: 3, window: 0.6, door: 1.2, ceiling: 3, air: 1200, ach: 0.5 };
function builder() {
  return new Log({ modelId: "heat-independent", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS });
}
function wall(b: Log, levelId: string, id: string, x: number, y: number, dx: number, dy: number) {
  b.ok({ type: "create_element", elementId: id, kind: "wall", levelId,
    placement: { kind: "line", start: { x, y }, end: { x: x + dx, y: y + dy } },
    size: { heightMm: 3000, thicknessMm: 200 } });
}
function box(b: Log, level: string, x0: number, x1: number, split = false) {
  wall(b, level, level + "-bottom", x0, 0, x1 - x0, 0);
  wall(b, level, level + "-top", x0, 3200, x1 - x0, 0);
  wall(b, level, level + "-left", x0, 0, 0, 3200);
  wall(b, level, level + "-right", x1, 0, 0, 3200);
  if (split) wall(b, level, level + "-division", 4200, 0, 0, 3200);
  b.ok({ type: "place_space_in_walls", spaceId: level + "-first", levelId: level, name: level + " first", seed: { x: x0 + 1000, y: 1200 } });
  if (split) b.ok({ type: "place_space_in_walls", spaceId: level + "-second", levelId: level, name: level + " second", seed: { x: 5000, y: 1200 } });
}
function fill(id: string, hostId: string, openingType: "window" | "door", offset: number, width: number, height: number) {
  return { id, kind: "opening", hostId, offset, openingType, width, height,
    position: id === "PASSAGE" ? { x: 4200, y: offset } : { x: offset, y: 0 } };
}

it("checks pair-level shell arithmetic independently, excluding shared walls and counting an exterior window once", () => {
  const b = builder();
  b.ok({ type: "create_level", levelId: "L0", name: "L0", elevationMm: 0 });
  box(b, "L0", 0, 8400, true);
  const m = add(b.head, fill("GLAZED", "L0-bottom", "window", 1100, 1200, 1000),
    fill("PASSAGE", "L0-division", "door", 1400, 900, 2100));
  const report = estimateHeatLoss(m, design);
  expect(report.gaps).toEqual([]);
  expect(report.rooms.map(r => r.groups.door)).toEqual([0, 0]);
  // 66 m² gross outer walls (each room: 4 + 4 + 3 m × 3 high),
  // less 1.2 m² glazing. Roof 24 m²; infiltration 72 m³.
  expect(report.totalW).toBeCloseTo(24 * ((66 - 1.2) / 3 + 1.2 / 0.6 + 24 / 3 + 72 * 0.5 * 1200 / 3600));
  expect(report.rooms.flatMap(r => r.pieces).filter(p => p.id === "GLAZED")).toHaveLength(1);
  expect(comparePump(m, design, report.totalW)).toHaveProperty("reason");
});

it("withholds the total and the matched equipment comparison if one room's stored host geometry is missing", () => {
  const b = builder();
  b.ok({ type: "create_level", levelId: "L0", name: "L0", elevationMm: 0 });
  box(b, "L0", 0, 8400, true);
  const rated = add(b.head,
    { id: "T", kind: "part_type", definition: { typeValues: { heating_capacity_w: 2200, heating_indoor_c: 19, heating_outdoor_c: -5 } } },
    { id: "P", kind: "part", mark: "X-HP", typeId: "T", position: { x: 0, y: 0 }, levelId: "L0", values: {} });
  expect(comparePump(rated, design, estimateHeatLoss(rated, design).totalW)).toHaveProperty("watts", 2200);
  const elements = { ...rated.elements };
  delete elements["L0-left"];
  const broken = { ...rated, elements };
  const report = estimateHeatLoss(broken, design);
  expect(report.totalW).toBeNull();
  expect(report.gaps).not.toHaveLength(0);
  expect(comparePump(broken, design, report.totalW)).toEqual({ reason: "Whole-house estimate incomplete." });
});

it("uses a coherent type rating, excludes planned duplicates, and refuses a split source after one condition is overridden", () => {
  const conditionAndOutput = { heating_capacity_btuh: 12_000, heating_indoor_c: 19, heating_outdoor_c: -5 };
  const m = add(builder().head,
    { id: "T", kind: "part_type", definition: { typeValues: conditionAndOutput } },
    { id: "P", kind: "part", mark: "X-HP", typeId: "T", position: { x: 0, y: 0 }, values: { electrical_input_w: 950 } },
    { id: "future", kind: "part", mark: "X-HP", typeId: "T", planned: true });
  expect(comparePump(m, design, 3000)).toMatchObject({
    watts: expect.closeTo(3516.85, 1), differenceW: expect.closeTo(516.85, 1), source: "type · heating_capacity_btuh",
  });
  expect(comparePump(add(m, { ...m.elements.P, values: { heating_outdoor_c: -5 } }), design, 3000))
    .toHaveProperty("reason");
  expect(comparePump(add(m, { ...m.elements.future, planned: false }), design, 3000)).toHaveProperty("reason");
});

it("does not mark a spread-out lower ceiling fully conditioned just because the upper room contains its probe", () => {
  const b = builder();
  b.ok({ type: "create_level", levelId: "L0", name: "L0", elevationMm: 0 });
  b.ok({ type: "create_level", levelId: "L1", name: "L1", elevationMm: 3000 });
  box(b, "L0", 0, 4200);
  box(b, "L1", 1500, 4200);
  const report = estimateHeatLoss(b.head, design);
  // Bottom ceiling x=[100,4100], upper room starts x=1600. Even using
  // upper wall exterior face x=1400, ≥3.9 m² is exposed (31.2 W).
  // A reviewer may choose to suppress total instead of proving exact overlap.
  if (report.totalW !== null) {
    expect(report.rooms.find(r => r.id === "L0-first")?.groups.ceiling).toBeGreaterThanOrEqual(31.2 - 1e-8);
  } else {
    expect(report.gaps).not.toHaveLength(0);
  }
});

it.each([1500, 2600])("withholds the room, total and comparison for an upper edge at %i mm", left => {
  const b = builder();
  b.ok({ type: "create_level", levelId: "L0", name: "L0", elevationMm: 0 });
  b.ok({ type: "create_level", levelId: "L1", name: "L1", elevationMm: 3000 });
  box(b, "L0", 0, 4200);
  // Cover the probe in one case, miss it in the other.
  box(b, "L1", left, 4200);
  const report = estimateHeatLoss(b.head, design);
  expect(report.totalW).toBeNull();
  expect(report.gaps).toEqual([expect.stringContaining("L0 first: Ceiling coverage unclear")]);
  expect(report.rooms.map(r => r.id)).toEqual(["L1-first"]);
  expect(comparePump(b.head, design, report.totalW)).toEqual({ reason: "Whole-house estimate incomplete." });
});

it("accepts complete stacked, disjoint and exposed faces", () => {
  for (const shift of [0, 5000]) {
    const b = builder();
    b.ok({ type: "create_level", levelId: "L0", name: "L0", elevationMm: 0 });
    b.ok({ type: "create_level", levelId: "L1", name: "L1", elevationMm: 3000 });
    box(b, "L0", 0, 4200);
    box(b, "L1", shift, shift + 4200);
    const r = estimateHeatLoss(b.head, design);
    expect(r.gaps).toEqual([]);
    expect(r.totalW).not.toBeNull();
    expect(r.rooms.find(x => x.id === "L0-first")?.groups.ceiling).toBeCloseTo(shift ? 96 : 0);
    expect(r.rooms.find(x => x.id === "L1-first")?.groups.ceiling).toBeCloseTo(96);
  }
});

it("counts the complete modeled ceiling if an upper footprint only touches its outline", () => {
  const b = builder();
  b.ok({ type: "create_level", levelId: "L0", name: "L0", elevationMm: 0 });
  b.ok({ type: "create_level", levelId: "L1", name: "L1", elevationMm: 3000 });
  box(b, "L0", 0, 4200);
  // The lower clear face ends at x=4100, the upper clear face begins there.
  // Their 3 m shared outline edge is not an area of conditioned adjacency.
  box(b, "L1", 4000, 8200);
  const r = estimateHeatLoss(b.head, design);
  expect(r.gaps).toEqual([]);
  expect(r.rooms.find(x => x.id === "L0-first")?.groups.ceiling).toBeCloseTo(96);
  expect(r.rooms.find(x => x.id === "L1-first")?.groups.ceiling).toBeCloseTo(96);
  expect(r.totalW).toBeCloseTo(1152);
});

it("withholds complete totals where two upper spaces share one lower ceiling instead of choosing either footprint", () => {
  const b = builder();
  b.ok({ type: "create_level", levelId: "L0", name: "L0", elevationMm: 0 });
  b.ok({ type: "create_level", levelId: "L1", name: "L1", elevationMm: 3000 });
  box(b, "L0", 0, 8400);
  box(b, "L1", 0, 8400, true);
  const rated = add(b.head,
    { id: "T", kind: "part_type", definition: { typeValues: { heating_capacity_w: 2200, heating_indoor_c: 19, heating_outdoor_c: -5 } } },
    { id: "P", kind: "part", mark: "X-HP", typeId: "T", position: { x: 0, y: 0 }, levelId: "L0", values: {} });
  const r = estimateHeatLoss(rated, design);
  expect(r.totalW).toBeNull();
  expect(r.gaps).toEqual([expect.stringContaining("L0 first: Ceiling coverage unclear")]);
  expect(r.rooms.map(x => x.id)).toEqual(["L1-first", "L1-second"]);
  expect(r.rooms.map(x => x.groups.ceiling)).toEqual([96, 96]);
  expect(comparePump(rated, design, r.totalW)).toEqual({ reason: "Whole-house estimate incomplete." });
});
