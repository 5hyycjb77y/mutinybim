/** @jest-environment node */
import { modelSetupOf, unitSystemOf } from "@permitzip/bim-kernel";
import { PACK_READ_POINT, contribute, definePack } from "@permitzip/bim-kernel/packs";
import { addOnPack } from "../../bim-script-runner/__tests__/fixtures/opt-in-showcase";
import { addOnPack as readOnly } from "../../bim-script-runner/__tests__/fixtures/opt-in-addon";
import { createAddOnPreviewModel } from "../src/seed/add-on-preview";

it("puts an add-on's Showcase sheet on a one-level model", () => {
  const model = createAddOnPreviewModel("preview", { optIn: [addOnPack] });
  expect(modelSetupOf(model).pins).toEqual([{ id: "optintest", version: "0.1.0" }]);
  expect(model.elements["optintest-sheet"]).toMatchObject({ kind: "sheet", number: "OPT-101" });
  expect(Object.values(model.elements).filter((element) => element.kind === "level").map((level) => level.id)).toEqual(["L1"]);
});

it.each(["metric", "imperial"] as const)("builds in %s units", (unitSystem) => {
  expect(unitSystemOf(createAddOnPreviewModel("preview", { optIn: [addOnPack], unitSystem }))).toBe(unitSystem);
});

it("says so when an add-on offers no Showcase commands", () => {
  const quiet = definePack({ ...readOnly.manifest, id: "quiet" }, []);
  expect(() => createAddOnPreviewModel("preview", { optIn: [quiet] })).toThrow(/quiet has no quiet.showcase_commands/);
});

it("passes on an add-on's own refusal", () => {
  const pack = definePack(readOnly.manifest, [contribute(PACK_READ_POINT, [{
    id: "optintest.showcase_commands", label: "Refusing fixture", run: () => ({ refused: "Pick a level with a plan." }),
  }])]);
  expect(() => createAddOnPreviewModel("preview", { optIn: [pack] })).toThrow(/optintest.showcase_commands.*Pick a level with a plan/);
});
