import { serializeStudioBuilding as emit } from "@permitzip/bim-pack-security";
import { level, model, opening, outlineWalls, rectangle, room, source, specimen, wall } from "../__tests__/fixtures/studio.ts";

const rectangleDoc = emit(specimen(), source);
if (process.argv.length === 2) {
  process.stdout.write(JSON.stringify(rectangleDoc) + "\n");
} else if (process.argv.length === 3 && process.argv[2] === "--cases") {
  const shell = outlineWalls(rectangle);
  const cases = { rectangle: rectangleDoc };
  for (const kind of ["window", "slider", "opening", "pair"]) {
    const item = { ...opening(), openingType: kind, height: 1000, values: {} };
    cases[kind] = emit(model(level, ...shell, item), source);
  }
  cases.outward = emit(specimen(), { ...source, openingDetails: { D1: { swingInto: null } } });
  cases.unequal = emit(specimen(), { ...source, openingDetails: { D1: { hinge: "both", leafWidthsMm: [400,600], swingInto: "R1" } } });
  const divider = wall("X", [3000,0], [3000,4000]);
  cases.divided = emit(model(level, ...shell, divider, opening()), source);
  cases.cross = emit(model(level, ...shell, divider, wall("Y", [0,2000], [6000,2000])), source);
  cases.stub = emit(model(level, ...shell, wall("stub", [3000,0], [3000,1000]), room("R", rectangle)), source);
  cases.north = emit(specimen(), { sourceY: "north" });
  process.stdout.write(JSON.stringify(cases) + "\n");
} else {
  throw new Error("Usage: node --import tsx packages/bim-pack-security/scripts/emit-studio.mjs [--cases]");
}
