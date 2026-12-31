/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { liftDuty, type LiftLoad } from "../src";

/** 500 kg up 1.2 m in 20 s with a 90% motor. By hand: 500 × 9.80665 = 4,903.3 N, × 1.2 = 5,884.0 J, ÷ 20 = 294.2 W, ÷ 0.9 = 326.9 W. */
const load: LiftLoad = { massKg: [500, 500], riseMm: 1200, travelMm: 1200, seconds: 20, motorEfficiency: [0.9, 0.9] };
const near = (range: readonly [number, number] | null, low: number, high = low) => { expect(range?.[0]).toBeCloseTo(low, 1); expect(range?.[1]).toBeCloseTo(high, 1); };

it("matches the hand calculation", () => {
  const duty = liftDuty(load);
  near(duty.forceN, 4903.3); near(duty.storedJ, 5884); near(duty.shaftW, 294.2); near(duty.electricalW, 326.9); near(duty.motorHeatW, 32.7);
  expect(duty.driveHeatW).toBeNull();
});

it("gives no power without a time, and no electrical power without an efficiency", () => {
  const untimed = liftDuty({ ...load, seconds: null });
  expect(untimed).toMatchObject({ shaftW: null, electricalW: null, motorHeatW: null, driveHeatW: null });
  near(untimed.storedJ, 5884);
  expect(untimed.notes[0]).toBe("No time was given, so no power is known.");
  const { motorEfficiency: _, ...bare } = load;
  const duty = liftDuty(bare);
  near(duty.shaftW, 294.2);
  expect(duty).toMatchObject({ electricalW: null, motorHeatW: null });
});

it("needs the most power where the load is heaviest and the least gets through", () => {
  const duty = liftDuty({ ...load, massKg: [400, 500], motorEfficiency: [0.8, 0.9], driveEfficiency: [0.5, 1] });
  // 235.4 to 294.2 W at the load.
  near(duty.shaftW, 235.4, 588.4); near(duty.electricalW, 261.5, 735.5); near(duty.motorHeatW, 26.2, 147.1); near(duty.driveHeatW, 0, 294.2);
});

it("accounts for every watt drawn", () => {
  const duty = liftDuty({ ...load, driveEfficiency: [0.6, 0.6] });
  const [drawn = NaN] = duty.electricalW ?? [], [motor = NaN] = duty.motorHeatW ?? [], [drive = NaN] = duty.driveHeatW ?? [];
  expect(motor + drive + duty.storedJ[0] / 20).toBeCloseTo(drawn, 9);
});

it("pulls less, over further, up a slope", () => {
  const duty = liftDuty({ ...load, travelMm: 2400 });
  near(duty.forceN, 2451.7); near(duty.storedJ, 5884);
  expect(duty.forceN[0] * 2.4).toBeCloseTo(duty.storedJ[0], 6);
});

it.each<Partial<LiftLoad>>([
  { massKg: [0, 500] }, { massKg: [600, 500] }, { massKg: [500, Infinity] }, { riseMm: 0 }, { riseMm: -5 }, { riseMm: NaN }, { riseMm: 1300 },
  { seconds: 0 }, { seconds: NaN }, { motorEfficiency: [0.9, 1.1] }, { motorEfficiency: [0, 0.9] }, { driveEfficiency: [0.9, 0.5] },
])("refuses %j", (bad) => { expect(() => liftDuty({ ...load, ...bad })).toThrow(RangeError); });

it.each<Partial<LiftLoad>>([
  { massKg: [1e308, 1e308] }, { seconds: 1e-309 }, { motorEfficiency: [1e-309, 1e-309] }, { driveEfficiency: [1e-309, 1e-309] },
])("refuses values it can't work out to a number, %j", (bad) => {
  expect(() => liftDuty({ ...load, ...bad })).toThrow(/too large or too small/);
});
