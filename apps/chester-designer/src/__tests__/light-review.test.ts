// SPDX-License-Identifier: Apache-2.0
// @mutinybim-bare-kernel: boot() installs the app packs and the native mesh provider.
import { parts, units } from "@permitzip/bim-script";
import { House, boot } from "../house";
import { emitters, modelLamps } from "../light-fixtures";
import { blankKitchen } from "./kitchen-compare-fixture";

beforeAll(async () => { await boot(); });

// The native viewer keeps mesh vertices relative to the part insertion.
// Use the actual scripted solid and the kernel placement path, including yaw.
function placedLamp(wall: boolean) {
  const house = new House(blankKitchen());
  const level = { type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 300 };
  expect(house.apply([level], "setup").ok).toBe(true);
  const mm = units.mm;
  const builder = parts.part("Synthetic lens", { type: "Light", category: "lighting_fixture" });
  if (wall) {
    builder.box({ length: mm(120), width: mm(100), height: mm(300) },
      { x: mm(200), y: mm(-100), base: mm(1800) });
  } else {
    builder.box({ length: mm(600), width: mm(600), height: mm(60) }, { base: mm(2300) });
  }
  expect(house.place(builder.build(), { x: 1, y: 2 }, wall ? 90 : 0).ok).toBe(true);
  const sources = emitters(modelLamps(house.raw), "warm");
  expect(sources).toHaveLength(1);
  return sources[0];
}

it("places the ceiling source just below the diffuser even with a floor insertion", () => {
  const light = placedLamp(false);
  expect(light.mountKind).toBe("ceiling");
  expect(light.positionMm[2]).toBeCloseTo(300 + 2300 - 2, 1);
});

it("rotates the offset lantern body about its insertion before placing the wall glow", () => {
  const light = placedLamp(true);
  expect(light.mountKind).toBe("wall");
  // A quarter-turn carries the local lens centre from (200, -100) to (100, 200) mm.
  expect(light.positionMm[0]).toBeCloseTo(1100, 1);
  expect(light.positionMm[1]).toBeCloseTo(2200, 1);
  expect(light.positionMm[2]).toBeCloseTo(300 + 1800 + 150, 1);
});

it("keeps an empty model dark without inventing fixtures", () => {
  expect(emitters(modelLamps(blankKitchen()), "cool")).toEqual([]);
});
