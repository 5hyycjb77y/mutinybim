/**
 * @jest-environment node
 * @mutinybim-bare-kernel
 */
// SPDX-License-Identifier: Apache-2.0
import { sectionalEnvelope } from "../src/geometry/sectional-envelope";
import { sectionalPhases } from "../src/geometry/sectional-motion";

const spec = { openingWidthMm: 3000, openingHeightMm: 2400, highLiftMm: 457,
  trackRadiusMm: 381, horizontalRunMm: 2400, sections: 6, panelGapMm: 8,
  trackLineYMm: 137.5, rollerToPanelFaceMm: 25, panelThicknessMm: 51 };

it("covers every top-roller interval from closed to open including both ends of all 13 joins", () => {
  const phases = sectionalPhases(spec);
  expect(phases).toHaveLength(14);
  let end = 0;
  for (const phase of phases) {
    expect(phase.travel[0]).toBe(end);
    expect(phase.travel[1]).toBeGreaterThan(end);
    end = phase.travel[1];
  }
  expect(end).toBe(1);
});

it("uses the outer face, same-level datum, and strict height margin", () => {
  expect(sectionalEnvelope(spec, 3600, 400, 60, 26)).toEqual({
    continuous: true, panelTopBoundMm: 3314, ductBottomMm: 3314, verticalGapLowerBoundMm: 0 });
  expect(sectionalEnvelope(spec, 3600, 401, 60, 26)?.verticalGapLowerBoundMm).toBe(-0.5);
  expect(sectionalEnvelope(spec, 3600, 399, 60, 26)?.verticalGapLowerBoundMm).toBe(0.5);
});

it("withholds proof if the return cannot fit the chain or the inputs escape the exact domain", () => {
  for (const edit of [{ horizontalRunMm: 2399 }, { sections: 0 }, { trackRadiusMm: 0 },
    { panelThicknessMm: Infinity }, { panelGapMm: 400 }, { highLiftMm: 457.1 }])
    expect(sectionalEnvelope({ ...spec, ...edit }, 3600, 400, 0, 0)).toBeNull();
  expect(sectionalEnvelope(spec, 3600.01, 400, 0, 0)).toBeNull();
});
