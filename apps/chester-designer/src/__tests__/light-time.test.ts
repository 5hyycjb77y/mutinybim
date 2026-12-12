// @mutinybim-bare-kernel: synthetic sun-time samples, no renderer.
import { daysIn, positionAt, SEASONS, sunDirection } from "../light-time";
import { sunAt } from "../sun-position";

const site = { latBandDeg: 0, trueNorthDeg: 90 };

it.each(SEASONS)("maps $label from the solar solver into plan and Three axes", time => {
  const expected = sunAt(site, time.month, time.day, time.hour);
  const actual = positionAt(site, time)!;
  expect(actual).toEqual(expected);
  const { plan, scene } = sunDirection(site, actual);
  expect(Math.hypot(...scene)).toBeCloseTo(1, 9);
  expect(scene).toEqual([plan.x, plan.z, -plan.y]);
  expect(Math.asin(scene[1]) * 180 / Math.PI).toBeCloseTo(expected.elevationDeg, 8);
  const heading = Math.atan2(scene[0], -scene[2]) * 180 / Math.PI;
  expect((heading + site.trueNorthDeg + 360) % 360).toBeCloseTo(expected.azimuthDeg, 8);
});

it("allows dusk and night but refuses impossible dates and non-banded inputs", () => {
  expect(positionAt(site, { ...SEASONS[0], hour: 0 })?.up).toBe(false);
  expect(daysIn(2)).toBe(28);
  for (const edit of [{ month: 13 }, { month: 2, day: 29 }, { day: NaN }, { hour: 24 }, { hour: -1 }]) {
    expect(positionAt(site, { ...SEASONS[0], ...edit })).toBeUndefined();
  }
  expect(positionAt({ ...site, latBandDeg: site.latBandDeg + 1 }, SEASONS[0])).toBeUndefined();
});
