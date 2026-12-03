import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { importIfc } from "@permitzip/bim-ifc";
import { landImport, withUpgradePolicy } from "@permitzip/bim-kernel";
import { withPackSet } from "@permitzip/bim-pack";
import { buildGateModel } from "../__tests__/fixtures/made-up-openings";
import { emptyModel, openingsSet } from "../__tests__/helpers/model";
import { doorOperation } from "../src/door-facts";

installFirstPartyAddOns();
const set = openingsSet();
const [mode, input] = process.argv.slice(2);
if (!input || (mode !== "build" && mode !== "import")) {
  throw new Error("Use build <output.model.json> or import <input.ifc>");
}

if (mode === "build") {
  const model = buildGateModel(set);
  writeFileSync(input, JSON.stringify(model, null, 2) + "\n");
} else {
  const landed = withPackSet(set, () => withUpgradePolicy(() => true, () => {
    const model = emptyModel("openings-ifc-roundtrip");
    const plan = importIfc(readFileSync(input, "utf8"), {
      model,
      referenceId: "openings-ifc",
      sourceKey: "gate",
      sourceId: "gate",
      label: "Synthetic openings IFC",
      disciplines: ["architecture"],
    });
    return landImport(model, plan.records);
  }));
  assert.deepEqual(landed.dropped, []);
  const doors = Object.values(landed.model.elements).flatMap((element) =>
    element.kind === "opening" && element.openingType === "door"
      ? [{ mark: element.mark, width: element.width, height: element.height, values: element.values ?? {}, leaves: doorOperation(landed.model.elements, element).leaves }]
      : [],
  ).sort((a, b) => a.mark.localeCompare(b.mark));
  const catalogEntries = Object.values(landed.model.elements).filter((el) => el.kind === "service_catalog").length;
  console.log(JSON.stringify({ doors, catalogEntries }, null, 2));
}
