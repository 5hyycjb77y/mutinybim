import { MM_PER_INCH, tapeDifference, type TapeObservation } from "./tape";
import type { TapeMeasurement } from "./tape-measurements";

export interface TapeGroup {
  row: TapeMeasurement;
  readings: TapeObservation[];
  spreadMm: number;
  retape: boolean;
  doubtMm: number | null;
}

/** The worst discrepancy wins. Don't average away an outlier or use an old capture as today's model. */
export function tapeGuide(rows: readonly TapeMeasurement[], observations: readonly TapeObservation[]) {
  const byId = new Map<string, TapeObservation[]>();
  for (const reading of observations) {
    const group = byId.get(reading.measurementId);
    if (group) group.push(reading);
    else byId.set(reading.measurementId, [reading]);
  }
  let next: TapeGroup | undefined;
  let widest: TapeGroup | undefined;
  const groups = rows.map(row => {
    const readings = byId.get(row.id) ?? [];
    let low = Infinity, high = 0, doubtMm: number | null = null;
    for (const reading of readings) {
      low = Math.min(low, reading.measuredMm);
      high = Math.max(high, reading.measuredMm);
      const delta = tapeDifference(reading.measuredMm, row.modelMm);
      if (delta) doubtMm = Math.max(doubtMm ?? 0, Math.abs(delta.deltaMm));
    }
    const spreadMm = readings.length > 1 ? high - low : 0;
    // Exact fractional-inch readings can subtract a few ulps above the limit.
    const retape = spreadMm - MM_PER_INCH / 4 > 2 * Number.EPSILON * high;
    const group = { row, readings, spreadMm, retape, doubtMm };
    if (doubtMm !== null && doubtMm > Math.max(next?.doubtMm ?? 0, 2 * Number.EPSILON * high)) next = group;
    if (retape && spreadMm > (widest?.spreadMm ?? 0)) widest = group;
    return group;
  });
  // With no discrepancy, check conflicting repeats first, then fill the first empty entry.
  return { groups, next: next ?? widest ?? groups.find(group => group.readings.length === 0) };
}
