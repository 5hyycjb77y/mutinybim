/** @jest-environment node */
import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { PROTOCOL_FEATURES } from "@permitzip/bim-sync";
import example from "../examples/forklift-turn";
import { runScript, searchReference, sliceModel } from "../src";
installFirstPartyAddOns();

const empty: ModelState = { modelId: "warehouse", revision: 1 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS };
async function reports(attested: boolean) {
  const slice = sliceModel(empty, { all: true }, [], Object.values(PROTOCOL_FEATURES), {}, attested ? { moveLinkInventoryComplete: true } : {});
  const out = await runScript(example, { slice, scriptHash: "sha256:turn", values: {} });
  return (out.report ?? []).map((r) => r.value) as unknown as { state: string; hits: string; provenApartBeforeMm: number | null; surelyTouchingByMm: number | null; notSettled: string[] }[];
}
// The truck drives 1,500 mm, then its tail corner (2,100 behind, 570 right) turns about a centre 1,800 mm to the left.
const swing = Math.hypot(2100, 2370);
const meets = 1500 + 1800 * (Math.atan(2100 / 2370) - Math.acos(2800 / swing));

it("the forklift example names the piece that swings into the rack, and where", async () => {
  const [near, far] = await reports(true);
  expect(near).toMatchObject({ state: "blocked", hits: "The counterweight meets Rack R-1.", notSettled: [] });
  expect(near?.provenApartBeforeMm).toBeLessThanOrEqual(meets);
  expect(near?.surelyTouchingByMm).toBeGreaterThanOrEqual(meets - 1e-6);
  expect(near?.surelyTouchingByMm).toBeCloseTo(meets, 1);
  expect(far).toMatchObject({ state: "clear", hits: "Nothing found in the way.", notSettled: [] });
});

it("still names the hit when the host can't list its linked models, but clears nothing", async () => {
  const [near, far] = await reports(false);
  expect(near).toMatchObject({ state: "blocked", hits: "The counterweight meets Rack R-1.", notSettled: ["$linked-inventory"] });
  expect(far).toMatchObject({ state: "not-proven", notSettled: ["$linked-inventory"] });
});

it.each(["forklift turning radius", "vehicle swept path", "rear steer tail swing"])("a search for %s finds it", (query) => {
  expect(JSON.stringify(searchReference(query))).toContain("checks.move");
});
