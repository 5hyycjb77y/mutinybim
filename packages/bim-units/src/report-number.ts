// SPDX-License-Identifier: Apache-2.0
// One formatter per precision and grouping choice, shared by all report rows.
const formats = new Map<string, Intl.NumberFormat>();

/** Fixed report convention, independent of the machine's locale. */
export function formatReportNumber(value: number, maximumFractionDigits = 3, useGrouping = true): string {
  const key = `${maximumFractionDigits}:${useGrouping}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.NumberFormat("en-US", { maximumFractionDigits, useGrouping });
    formats.set(key, format);
  }
  return format.format(value);
}

/** Numeric counterpart for published results. Keep calculation inputs at full precision. */
export function roundReportNumber(value: number, maximumFractionDigits = 3): number {
  return Number.isFinite(value) ? Number(formatReportNumber(value, maximumFractionDigits, false)) : value;
}
