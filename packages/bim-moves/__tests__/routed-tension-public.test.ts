/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { inspectRoutedTension, readRoutedTension, solveRoutedTension } from "../src";
import { tensionTwoRailFixture } from "../src/geometry/routed-tension";

it("exports a receiving-bound declared routed member proof in the optional Moves package", () => {
  const fixture = tensionTwoRailFixture();
  const receipt = solveRoutedTension(fixture);
  expect(readRoutedTension(receipt)).toMatchObject({ status: "unbound" });
  expect(readRoutedTension(receipt, fixture)).toMatchObject({ status: "ok", summary: { verdict: "clear" } });
  expect(readRoutedTension(receipt, tensionTwoRailFixture(100))).toMatchObject({ status: "rejected" });
  expect(() => inspectRoutedTension(receipt, undefined as never)).toThrow(/no expected request/);
  expect(inspectRoutedTension(receipt, fixture).bands?.length).toBeGreaterThan(0);
});
