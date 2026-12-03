/** @jest-environment node */
import { PackSet, runPackCalc } from "@permitzip/bim-pack";
import { loadBattery, roundTripDrop, SECURITY_PACK } from "@permitzip/bim-pack-security";

const set = PackSet.create([SECURITY_PACK]);
// Deliberately fictional quantities for dimensional tests. They describe no equipment.
const drop = { one_way_m: 125, resistance_ohm_per_km: 8, current_a: 2.5, source_v: 20 };
const load = {
  loads: [{ quantity: 2, standby_a: 0.5, active_a: 1.5 }, { quantity: 1, standby_a: 1, active_a: 4 }],
  standby_h: 3, active_h: 0.5, reserve_factor: 2, available_ah: 18,
};

test("computes two equal conductor lengths and the fraction of the fictional source voltage", () => {
  const result = roundTripDrop(drop);
  expect(result).toEqual({ loop_ohm: 2, drop_v: 5, drop_pct: 25 });
  expect(roundTripDrop({ ...drop, one_way_m: 0 })).toEqual({ loop_ohm: 0, drop_v: 0, drop_pct: 0 });
  expect(roundTripDrop({ ...drop, current_a: 0 }).drop_v).toBe(0);
  const run = runPackCalc(set, { calc: "security.round_trip_drop", inputs: drop });
  if (!run.ok) throw new Error(run.reason);
  expect(run.run.detail).toEqual(result);
  expect(run.run.values.map(v => v.unit)).toEqual(["ohm", "V", "%"]);
  expect(run.run.issues[0]?.message).toMatch(/licensed/i);
});

test("sums simultaneous loads, integrates disjoint periods and compares the stated capacity", () => {
  const result = loadBattery(load);
  expect(result).toEqual({ standby_a: 2, active_a: 7, demand_ah: 9.5, required_ah: 19, margin_ah: -1 });
  const run = runPackCalc(set, { calc: "security.load_battery", inputs: load });
  if (!run.ok) throw new Error(run.reason);
  expect(run.run.detail).toEqual(result);
  expect(run.run.values.map(v => v.unit)).toEqual(["A", "A"]);
  expect(runPackCalc(PackSet.create([]), { calc: "security.load_battery", inputs: load }).ok).toBe(false);
  expect(loadBattery({ ...load, standby_h: 0, active_h: 0 }).required_ah).toBe(0);
});

test("rejects invalid units, signs, counts and non-finite arithmetic", () => {
  for (const fields of [{ source_v: 0 }, { one_way_m: -1 }, { current_a: NaN }, { resistance_ohm_per_km: Infinity }]) {
    expect(() => roundTripDrop({ ...drop, ...fields })).toThrow();
  }
  expect(() => roundTripDrop({ ...drop, current_a: Number.MAX_VALUE })).toThrow();
  expect(() => loadBattery({ ...load, reserve_factor: 0.1 })).toThrow();
  expect(() => loadBattery({ ...load, loads: [{ quantity: 1.5, standby_a: 1, active_a: 2 }] })).toThrow();
  expect(() => loadBattery({ ...load, standby_h: Number.MAX_VALUE })).toThrow();
  expect(runPackCalc(set, { calc: "security.round_trip_drop", inputs: { one_way_ft: 5 } }).ok).toBe(false);
});
