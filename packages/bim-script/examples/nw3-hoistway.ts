// SPDX-License-Identifier: Apache-2.0
import { building, checks, defineScript, parts, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { all: true },
  parameters: {},
  notes: { publicNote: "Check a rigid construction-hoist cage against one fixed scaffold-tube bounding box." },
  run(ctx) {
    const levelId = building.level(ctx, { name: "Hoistway datum", elevation: units.mm(0) });
    const moving = { length: 1500, width: 3000, height: 2300,
      position: { x: -84250, y: -85000 }, offsetMm: 0, rotationDeg: 0 };
    const obstacle = { length: 950, width: 80, height: 50,
      position: { x: -85325, y: -85000 }, offsetMm: 14000, rotationDeg: 0 };
    const cage = parts.part("NW3 cross-check", { type: "Hoist cage", category: "generic" });
    cage.planSymbol([{ kind: "rect", center: [0, 0], size: [moving.length, moving.width] }]);
    const cageType = cage.box({ length: units.mm(moving.length), width: units.mm(moving.width),
      height: units.mm(moving.height) }).build();
    ctx.edit({ type: "place_part", partId: "nw3-hoist-cage", typeId: "nw3-hoist-cage-type", levelId,
      partType: cageType, position: moving.position, offsetMm: moving.offsetMm, rotationDeg: moving.rotationDeg, mark: "NW3-CAGE" });
    ctx.edit({ type: "place_part", partId: "nw3-scaffold-tube", typeId: "nw3-scaffold-tube-type", levelId,
      position: obstacle.position, offsetMm: obstacle.offsetMm, rotationDeg: obstacle.rotationDeg, mark: "NW3-TUBE",
      partType: { familyName: "NW3 cross-check", typeName: "Exact scaffold tube box", category: "generic",
        typeParams: [], typeValues: {}, instanceParams: [], connectors: [],
        geometry: [{ kind: "box", center: [0, 0, obstacle.height / 2], size: [obstacle.length, obstacle.width, obstacle.height] }],
        symbol: [{ kind: "rect", center: [0, 0], size: [obstacle.length, obstacle.width] }],
        tagFields: ["mark"], source: { kind: "builtin", libraryVersion: "nw3" } } });
    const localAxis: [number, number, number] = [0, 0, 1];
    ctx.label("Move one rigid cage along the fixed mast axis");
    const answer = checks.move(ctx, { partId: "nw3-hoist-cage", kind: "slide", localAxis, from: units.mm(0), to: units.mm(30000) });
    ctx.report("Cage versus tube", { state: answer.state, firstContactMm: answer.firstContactMm,
      witness: answer.contacts[0] ?? null, clearBeforeMm: answer.clearBeforeMm, prefix: answer.prefix, unresolved: answer.unresolvedEvidence.slice(0, 3) });
    ctx.report("xcheck", { units: { length: "mm", angle: "deg" }, moving,
      motion: { kind: "slide", localAxis, from: 0, to: 30000 }, obstacles: [obstacle] });
  },
});
