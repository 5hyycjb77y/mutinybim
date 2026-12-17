// SPDX-License-Identifier: Apache-2.0
import { building, checks, defineScript, parts, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { all: true },
  parameters: {},
  notes: { publicNote: "Check the lift yard's rigid upper boom against a fixed sprinkler main." },
  run(ctx) {
    const levelId = building.level(ctx, { name: "Lift Yard", elevation: units.mm(0) });
    const moving = { length: 6000, width: 400, height: 400, position: { x: -82000, y: -85000 }, offsetMm: 3800, rotationDeg: 0 };
    const obstacle = { length: 150, width: 10000, height: 150, position: { x: -80900, y: -85000 }, offsetMm: 6795, rotationDeg: 0 };
    const localPivot = [-3000, 0, 200] as const, localAxis = [0, -1, 0] as const;
    const from = 0, to = 70;
    const boom = parts.part("Lift Yard cross-check", { type: "Upper boom", category: "generic" });
    boom.planSymbol([{ kind: "rect", center: [0, 0], size: [moving.length, moving.width] }]);
    ctx.edit({ type: "place_part", partId: "nw3-upper-boom", typeId: "nw3-upper-boom-type", levelId,
      partType: boom.box({ length: units.mm(moving.length), width: units.mm(moving.width), height: units.mm(moving.height) }).build(),
      position: moving.position, offsetMm: moving.offsetMm, rotationDeg: moving.rotationDeg, mark: "NW3-BOOM" });
    const { length: l, width: w, height: h } = obstacle;
    ctx.edit({ type: "place_part", partId: "nw3-sprinkler-main", typeId: "nw3-sprinkler-main-type", levelId,
      partType: {
        familyName: "NW3 cross-check", typeName: "Sprinkler main", category: "generic",
        typeParams: [], typeValues: {}, instanceParams: [], connectors: [],
        geometry: [{ kind: "box", center: [0, 0, h / 2], size: [l, w, h] }],
        symbol: [{ kind: "rect", center: [0, 0], size: [l, w] }],
        tagFields: ["mark"], source: { kind: "builtin", libraryVersion: "nw3" },
      },
      position: obstacle.position, offsetMm: obstacle.offsetMm, rotationDeg: obstacle.rotationDeg, mark: "NW3-MAIN" });
    ctx.label("Check upper-boom elevation against the fixed sprinkler main");
    const a = checks.move(ctx, { partId: "nw3-upper-boom", kind: "turn", localAxis,
      localPivot: [units.mm(localPivot[0]), units.mm(localPivot[1]), units.mm(localPivot[2])], from: units.deg(from), to: units.deg(to) });
    ctx.report("Upper boom", { state: a.state, firstContactDeg: a.firstContactDeg,
      witness: a.contacts[0] ?? null, minimumClearance: a.minimumClearance, unresolved: a.unresolvedEvidence.slice(0, 3) });
    ctx.report("xcheck", { units: { length: "mm", angle: "deg" }, moving, motion: { kind: "turn", localPivot, localAxis, from, to }, obstacles: [obstacle] });
  },
});
