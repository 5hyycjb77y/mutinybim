// SPDX-License-Identifier: Apache-2.0
import { building, checks, defineScript, parts, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { all: true },
  parameters: {},
  notes: { publicNote: "Model a radial velodrome segment and a fixed floodlight mast; check one vertical-axis turn." },
  run(ctx) {
    const levelId = building.level(ctx, { name: "Level 1", elevation: units.mm(0) });
    const solid = (type: string, l: number, w: number, h: number) => {
      const v = parts.part("The Open Roof cross-check", { type, category: "generic" });
      v.planSymbol([{ kind: "rect", center: [0, 0], size: [l, w] }]);
      return v.box({ length: units.mm(l), width: units.mm(w), height: units.mm(h) }).build();
    };
    const x = -85000, y = -85000;
    ctx.edit({ type: "place_part", partId: "nw2-radial-segment", typeId: "nw2-radial-segment-type", levelId,
      partType: solid("Single radial roof segment", 40000, 3000, 700),
      position: { x: x + 20000, y }, offsetMm: 1150, mark: "NW2-SEG" });
    ctx.edit({ type: "place_part", partId: "nw2-floodlight", typeId: "nw2-floodlight-type", levelId,
      partType: solid("Floodlight mast coupon", 1200, 1200, 4000),
      position: { x, y: y + 29000 }, offsetMm: -500, mark: "NW2-MAST" });
    ctx.label("Check the single roof segment against the fixed mast");
    const answer = checks.move(ctx, { partId: "nw2-radial-segment", kind: "turn", localAxis: [0, 0, 1],
      localPivot: [units.mm(-20000), units.mm(0), units.mm(0)], from: units.deg(0), to: units.deg(150) });
    ctx.report("Radial roof segment", { state: answer.state, firstContactDeg: answer.firstContactDeg,
      witness: answer.contacts[0] ?? null, minimumClearance: answer.minimumClearance,
      unresolved: answer.unresolvedEvidence.slice(0, 3) });
  },
});
