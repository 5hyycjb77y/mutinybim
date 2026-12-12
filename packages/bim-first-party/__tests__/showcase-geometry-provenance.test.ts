import { buildSheetSceneFor, sceneToSvg } from "@permitzip/bim-kernel";
import { createShowcaseDemoModel } from "../src/seed";

it("shows a synthetic IFC body approximation with its stored reason on A-110", () => {
  const model = createShowcaseDemoModel("showcase-geometry-provenance");
  const wall = model.elements["showcase-approximate-import-wall"];

  expect(wall && "provenance" in wall && wall.provenance && "geometryApproximation" in wall.provenance
    ? (wall.provenance as { geometryApproximation?: { reasons?: readonly string[] } }).geometryApproximation?.reasons
    : undefined).toEqual([
    "Thin horizontal slots up to 20 mm high were filled to the surrounding wall prism.",
  ]);
  expect(model.elements["sheet-a110"]?.kind).toBe("sheet");
  const sheet = buildSheetSceneFor(model, "sheet-a110", { projectName: "MutinyBIM Showcase" });
  const svg = sceneToSvg(sheet);
  const text = svg.replace(/[\u00a0\u202f]/g, " ");
  expect(text).toContain("SYNTHETIC IFC IMPORT");
  expect(text).toContain("bounds for this wall");
});
