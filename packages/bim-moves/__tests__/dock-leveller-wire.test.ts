// SPDX-License-Identifier: Apache-2.0
import { dockLevellerFixture } from "../src/geometry/dock-leveller";
import { readDockLeveller, solveDockLeveller } from "../src/index";

const fixture = dockLevellerFixture();
const receipt = solveDockLeveller(fixture);
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));

test("a valid receipt is not evidence for an unprovided authored question", () => {
  expect(readDockLeveller(copy(receipt))).toMatchObject({ status: "unbound" });
  expect(readDockLeveller(copy(receipt), fixture)).toMatchObject({ status: "ok" });
});

test("reject a fixture accessor without executing it", () => {
  const f = dockLevellerFixture();
  let gets = 0;
  Object.defineProperty(f, "liftDeg", { enumerable: true, get() { gets++; return 12; } });
  expect(() => solveDockLeveller(f)).toThrow();
  expect(gets).toBe(0);
});

test("reject hidden claims before replay or sealing", () => {
  const altered = copy(receipt);
  Object.defineProperty(altered.native.walk, "actuatorOverride", { value: 1 });
  expect(readDockLeveller(altered, fixture)).toMatchObject({ status: "rejected" });
});

// Both authored and receipt inputs use the native plain-data boundary.
test("a receipt accessor and alternate authored fixture cannot certify a transfer", () => {
  const w = copy(receipt);
  let reads = 0;
  Object.defineProperty(w.native, "transfer", { enumerable: true, get() { reads++; return receipt.native.transfer; } });
  expect(readDockLeveller(w, fixture).status).toBe("rejected");
  expect(reads).toBe(0);
  expect(readDockLeveller(copy(receipt), dockLevellerFixture({ anchorChartEnd: 1.5 })).status).toBe("rejected");
});
