/** @jest-environment node */
import { DEFAULT_SETTINGS, GEOMETRY_SOLID_PROGRAM_2_FEATURE, type ModelState } from "@permitzip/bim-kernel";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { runScript, sliceModel } from "../src";
import example from "../examples/four-fold-bay-door";

installFirstPartyAddOns();
const empty: ModelState = { modelId: "four-fold", revision: 1 as ModelState["revision"], connections: [], settings: DEFAULT_SETTINGS, elements: {} };

it("the four-fold example, with a complete link inventory: A Clear, B Blocked and bracketed, C Not proven where its leaf turns back", async () => {
  const out = await runScript(example, { slice: sliceModel(empty, { all: true }, [], [GEOMETRY_SOLID_PROGRAM_2_FEATURE], {}, { moveLinkInventoryComplete: true }), values: {}, scriptHash: "sha256:four-fold" });
  const bays = Object.fromEntries((out.report ?? []).map((r) => [r.label, r.value as Record<string, unknown>]));
  expect(bays["Bay A"]).toMatchObject({ state: "clear", verdict: "clear", foldedTo: 88, assumes: ["parts-drawn-at-from"], witness: { state: "certified" } });
  // The jamb leaf's face first meets the cabinet's corner (700, 500) when 500 cos θ − 700 sin θ = 25.
  const first = (Math.acos(25 / Math.hypot(500, 700)) - Math.atan2(700, 500)) * 180 / Math.PI;
  expect(bays["Bay B"]).toMatchObject({ state: "blocked", firstContact: { linkId: "jambLeaf", obstacleId: "study-b-cabinet" } });
  const at = (bays["Bay B"]!.firstContact as { at: [number, number] }).at;
  expect(at[0]).toBeLessThanOrEqual(first);
  expect(at[1]).toBeGreaterThanOrEqual(first);
  const bind = Math.asin((1066.8 - 20) / 1066.8) * 180 / Math.PI;
  expect(bays["Bay C"]).toMatchObject({ state: "not-proven", reasons: [{ reason: "driver-turns-back" }], witness: { state: "halted" } });
  expect(bays["Bay C"]!.foldedTo as number).toBeGreaterThan(bind - 0.01);
  expect(bays["Bay C"]!.foldedTo as number).toBeLessThan(bind);
});
