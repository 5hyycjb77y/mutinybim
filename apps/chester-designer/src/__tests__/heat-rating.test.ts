// SPDX-License-Identifier: Apache-2.0
import { add, grid } from "./heat-loss-fixture";
import { comparePump } from "../heat-rating";

const model = () => grid();
const input = { indoor: 20, outdoor: -10, wall: 2, door: 1, window: 1, ceiling: 4, air: 1200, ach: 0.5 };
const rating = { heating_indoor_c: 20, heating_outdoor_c: -10, heating_mbh: 12 };
const pump = (values = {}, typeValues = {}, mark = "X-HP") => add(model(),
  { kind: "part_type", id: "type", definition: { typeValues } },
  { kind: "part", mark, id: "unit", typeId: "type", levelId: "L0", values, offsetMm: 0, position: { x: 0, y: 0 }, rotationDeg: 0 });

it("compares only a coherent authored heating performance point on the unit or type", () => {
  expect(comparePump(pump({}, rating), input, 3000)).toMatchObject({ differenceW: expect.closeTo(516.85, 1) });
  expect(comparePump(pump({ ...rating, heating_mbh: 6 }), input, 3000)).toMatchObject({ differenceW: expect.closeTo(-1241.57, 1) });
  expect(comparePump(pump({ heating_outdoor_c: -10, heating_indoor_c: 20, heating_capacity_w: 3000 }), input, 3000)).toMatchObject({ differenceW: 0 });
});

it("refuses absent, mismatched, partial, duplicate and electrical-only data", () => {
  for (const m of [model(), pump(rating, {}, "X-HP-PAD"), pump(rating, {}, "X-HP-DISC"),
    pump({ heating_mbh: 20 }, rating), pump({ ...rating, heating_capacity_w: 20 }),
    pump({ ...rating, heating_outdoor_c: 7 }), pump({ ...rating, heating_indoor_c: 21 }),
    pump({ cooling_tons: 5, mca: 30, watts: 6000 }), pump({ heating_mbh: 10 }),
    pump({ ...rating, heating_mbh: -1 }), pump({ ...rating, heating_mbh: Infinity }),
    add(pump(rating), { kind: "part", mark: "X-HP", id: "unit2" })]) {
    expect(comparePump(m, input, 3000)).toHaveProperty("reason");
  }
  expect(comparePump(pump(rating), input, null)).toHaveProperty("reason");
});
