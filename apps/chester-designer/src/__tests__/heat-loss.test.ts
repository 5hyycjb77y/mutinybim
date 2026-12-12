// SPDX-License-Identifier: Apache-2.0
import { convert } from "@permitzip/bim-units";
import { grid, add, opening } from "./heat-loss-fixture";
import { estimateHeatLoss, assumed, toDisplay, fromDisplay, type Inputs } from "../heat-loss";

const design: Inputs = { indoor: 20, outdoor: -10, ach: 0.5, air: 1200, wall: 2, window: 0.5, door: 1, ceiling: 4 };
const box = () => add(grid(), opening(), opening("DOOR", 3000, "door"));

it("hand check: net wall + hosted window + door + exposed ceiling + sensible air", () => {
  const m = box();
  expect(m.elements["H0-0-0"]).not.toHaveProperty("levelId");
  expect(m.elements["H0-0-0"]).toMatchObject({ placement: { levelId: "L0" } });
  expect(m.elements["space-0-0-0"]).toMatchObject({ bounds: { kind: "bounded" } });
  const result = estimateHeatLoss(m, design);
  expect(result.gaps).toEqual([]);
  // 30 K × [(42-1-2)/2 + 1/0.5 + 2/1 + 12/4 + 1200×36×0.5/3600] = 975 W.
  expect(result.rooms[0].groups).toEqual({ wall: 585, window: 60, door: 60, ceiling: 90, air: 180 });
  expect(result.totalW).toBeCloseTo(975);
  expect(convert(result.totalW!, "W", "Btu/h")).toBeCloseTo(3326.84, 1);
  expect(result.rooms[0].largest).toMatchObject({ id: "H0-0-1", watts: 180 });
  expect(estimateHeatLoss(m, { ...design, window: 0.1 }).rooms[0].largest?.id).toBe("WIN");
});

it("skips shared walls, conditioned ceilings and interior partitions", () => {
  const result = estimateHeatLoss(grid(3, 3, 2), design);
  expect(result.gaps).toEqual([]);
  expect(result.rooms.find(r => r.id === "space-0-1-1")?.groups).toEqual({ air: 180, wall: 0, door: 0, window: 0, ceiling: 0 });
  expect(result.rooms.find(r => r.id === "space-0-0-0")?.groups.ceiling).toBe(0);
  expect(result.rooms.find(r => r.id === "space-1-0-0")?.groups.ceiling).toBeCloseTo(90);
  expect(result.rooms.find(r => r.id === "space-1-1-1")?.watts).toBe(180);
  expect(result.totalW).toBeCloseTo(18 * 180 + 2 * (6 * 4 + 6 * 3) * 3 * 15 + 8 * 90);
});

it("metric and imperial round trips retain SI values", () => {
  for (const key of Object.keys(assumed) as (keyof Inputs)[]) {
    expect(fromDisplay(key, toDisplay(key, design[key], true), true)).toBeCloseTo(design[key], 9);
  }
  expect(toDisplay("outdoor", -10, true)).toBeCloseTo(14);
  expect(toDisplay("wall", 2, true)).toBeCloseTo(11.36, 2);
});

it("withholds totals for incomplete shells, openings, unmatched levels or invalid assumptions", () => {
  const m = box(), first = m.elements["space-0-0-0"];
  if (first.kind !== "space") throw Error("fixture");
  for (const incomplete of [
    add(m, { ...first, levelId: "missing" }),
    add(m, { ...first, bounds: { kind: "none" } }),
    add(m, { ...first, bounds: { ...first.bounds, open: { kind: "open" } } }),
    add(m, opening("OVERLAP", 1300)), add(m, opening("EDGE", 20)),
    add(m, { ...opening("BAD"), height: 0 }), add(m, { ...opening("LOST"), hostId: "missing" }),
    add(m, { id: "V0-0-0", kind: "note" }), add(m, { kind: "room", id: "legacy" }),
  ]) {
    const result = estimateHeatLoss(incomplete, design);
    expect(result.totalW).toBeNull();
    expect(result.gaps.length).toBeGreaterThan(0);
  }
  for (const bad of [{ wall: 0 }, { air: NaN }, { ach: -1 }, { outdoor: 21 }, { door: Infinity }]) {
    expect(estimateHeatLoss(m, { ...design, ...bad }).totalW).toBeNull();
  }
  expect(estimateHeatLoss(m, { ...design, ach: 0 }).totalW).toBeCloseTo(795);
});

it("recomputes after a hosted edit without changing the source or inflating wall area", () => {
  const m = box(), before = JSON.stringify(m);
  const after = add(m, { ...opening(), width: 1500 });
  expect(estimateHeatLoss(after, design).totalW).toBeCloseTo(997.5);
  expect(estimateHeatLoss(m, design).totalW).toBeCloseTo(975);
  expect(JSON.stringify(m)).toBe(before);
});

it("does not count a door twice where two conditioned spaces meet", () => {
  const m = grid(2);
  const door = { ...opening("SHARED", 1400, "door"), hostId: "V0-1-0", position: { x: 4200, y: 1400 } };
  const shared = estimateHeatLoss(add(m, door), design);
  expect(shared.gaps).toEqual([]);
  expect(shared.rooms.map(r => r.groups.door)).toEqual([0, 0]);
  expect(shared.totalW).toBeCloseTo(estimateHeatLoss(m, design).totalW!);
});

it("does not silently count the same bounded room twice", () => {
  const m = grid(), space = m.elements["space-0-0-0"];
  expect(estimateHeatLoss(add(m, { ...space, id: "duplicate" }), design).totalW).toBeNull();
});
