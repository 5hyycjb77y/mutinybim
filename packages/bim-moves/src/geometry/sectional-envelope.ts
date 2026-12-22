// SPDX-License-Identifier: Apache-2.0
import type { SectionalSpec } from "./sectional-motion";

/**
 * Certificate for the ideal track only, independent of the numerical phase charts.
 *
 * Parameterize the vertical, quarter circle and horizontal by distance s. Both
 * coordinates are nondecreasing, the joins agree exactly, and distinct points
 * differ in at least one coordinate. For fixed lead s, moving a trailing t < s
 * backwards strictly increases the chord length: neither coordinate difference
 * shrinks and at least one grows. The same argument holds forwards for the lead.
 *
 * Initially all n chords of length H/n fit on the vertical, starting at 0.
 * For any later lead, distance to 0 cannot decrease. The intermediate value
 * theorem therefore gives exactly one trailing point, which advances with the
 * lead. It varies continuously: on this compact track every subsequential limit
 * must solve the same chord equation, whose solution is unique. Induct down
 * the chain. At the open end the return holds all n chords. A nonzero chord
 * determines a continuous panel frame (fixed hinge axis). No chart switch,
 * tolerance, sampled join, or claim of global uniqueness for Graph is needed.
 *
 * Every point along the trimmed chord is below or at the track crown. The
 * furthest face is at most roller offset + thickness away along a unit normal.
 * Thus a strict vertical gap separates every panel throughout the closed
 * travel interval, even at the joins. This sufficient bound is one-sided.
 */
export function sectionalEnvelope(spec: SectionalSpec, ductCenterMm: number, ductHeightMm: number,
  wallBaseMm: number, sillMm: number) {
  const { openingHeightMm: h, sections: n, highLiftMm: lift, trackRadiusMm: radius, horizontalRunMm: run,
    rollerToPanelFaceMm: offset, panelThicknessMm: thickness, panelGapMm: gap } = spec;
  // Keep every sum and half-height exact in binary, including the datum conversion.
  if (![h, n, lift, radius, run, offset, thickness, gap, ductCenterMm, wallBaseMm, sillMm]
    .every(x => Number.isSafeInteger(x) && Math.abs(x) <= 100_000_000)
    || n < 1 || n > 6 || lift < 0 || radius <= 0 || run < h || offset < 0 || thickness <= 0
    || gap < 0 || h <= n * gap || !Number.isFinite(ductHeightMm) || ductHeightMm <= 0 || ductHeightMm > 100_000_000) return null;
  const panelTopBoundMm = h + lift + radius + offset + thickness;
  // Inch sizes such as 12 in (304.8 mm) need fractional millimetres. Round
  // half-height outwards so the bottom and the gap are lower bounds. With
  // each term bounded by 1e8 mm, even the nine-term gap fits in 53 bits
  // at 2^-20 mm resolution. Scaling by a power of two is exact.
  const scale = 2 ** 20;
  const halfHeight = Math.ceil(ductHeightMm * (scale / 2)) / scale;
  const ductBottomMm = ductCenterMm - halfHeight - wallBaseMm - sillMm;
  return { continuous: true as const, panelTopBoundMm, ductBottomMm,
    verticalGapLowerBoundMm: ductBottomMm - panelTopBoundMm };
}
