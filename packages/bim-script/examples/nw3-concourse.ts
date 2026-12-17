// SPDX-License-Identifier: Apache-2.0
import { building, checks, defineScript, parts, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout", reads: { all: true }, parameters: {},
  notes: { publicNote: "Check the synthetic concourse rotor wing against one fixed rectangular bracket." },
  run(ctx) {
    const levelId = building.level(ctx, { name: "Level 1", elevation: units.mm(0) });
    const p = parts.part("NW3 Concourse", { type: "Rotor wing", category: "generic" });
    p.planSymbol([{ kind: "rect", center: [0, 0], size: [800, 50] }]);
    const moving = { length: 800, width: 50, height: 2100, position: { x: -84500, y: -85000 }, offsetMm: 0, rotationDeg: 0 };
    const obstacle = { length: 100, width: 100, height: 300, position: { x: -84650, y: -85000 + 350 * Math.sqrt(3) }, offsetMm: 2000, rotationDeg: 60 };
    const motion = { kind: "turn" as const, localAxis: [0, 0, 1] as const, localPivot: [-500, 0, 0] as const, from: 0, to: 120 };
    ctx.edit({ type: "place_part", partId: "nw3-rotor-wing", typeId: "nw3-rotor-wing-type", levelId,
      partType: p.box({ length: units.mm(800), width: units.mm(50), height: units.mm(2100) }).build(),
      position: moving.position, offsetMm: moving.offsetMm, rotationDeg: moving.rotationDeg, mark: "NW3-WING" });
    ctx.edit({ type: "place_part", partId: "nw3-light-bracket", typeId: "nw3-light-bracket-type", levelId,
      partType: { familyName: "NW3 cross-check", typeName: "Fixed Light Bracket", category: "generic",
        typeParams: [], typeValues: {}, instanceParams: [], connectors: [],
        geometry: [{ kind: "box", center: [0, 0, 150], size: [100, 100, 300] }],
        symbol: [{ kind: "rect", center: [0, 0], size: [100, 100] }],
        tagFields: ["mark"], source: { kind: "builtin", libraryVersion: "nw3" } },
      position: obstacle.position, offsetMm: obstacle.offsetMm, rotationDeg: obstacle.rotationDeg, mark: "NW3-BRKT" });
    ctx.label("Check the rotor wing against the fixed light bracket");
    const answer = checks.move(ctx, { partId: "nw3-rotor-wing", kind: motion.kind, localAxis: motion.localAxis,
      localPivot: [units.mm(-500), units.mm(0), units.mm(0)], from: units.deg(0), to: units.deg(120) });
    ctx.report("Rotor wing", { state: answer.state, firstContactDeg: answer.firstContactDeg,
      witness: answer.contacts[0] ?? null, minimumClearance: answer.minimumClearance,
      unresolved: answer.unresolvedEvidence.slice(0, 3) });
    ctx.report("xcheck", { units: { length: "mm", angle: "deg" }, moving, motion, obstacles: [obstacle] });
  },
});
