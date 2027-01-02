// SPDX-License-Identifier: Apache-2.0
import { formatReportNumber, roundReportNumber } from "../src";

it("rounds published results and printed values the same way on both sides of zero", () => {
  for (const value of [1.005, -1.005, 1000.005, -0.0001, 0, 0.0000045, 123456789.999995]) {
    for (const places of [0, 2, 3, 6, 20]) {
      const printed = value.toLocaleString("en-US", { maximumFractionDigits: places });
      expect(formatReportNumber(value, places)).toBe(printed);
      expect(roundReportNumber(value, places)).toBe(Number(printed.replaceAll(",", "")));
    }
  }
  expect(roundReportNumber(1.005, 2)).toBe(1.01);
  expect(roundReportNumber(-1.005, 2)).toBe(-1.01);
  expect(formatReportNumber(1000.005, 2, false)).toBe("1000.01");
  expect(formatReportNumber(1000.005, 2)).toBe("1,000.01");
});
