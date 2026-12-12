import { building, checks, defineScript, parts, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { all: true },
  parameters: {},
  notes: { publicNote: "Check whether a 1 m hinged leaf can open past a bed before choosing the furniture layout." },
  run(ctx) {
    const levelId = building.level(ctx, { name: "Level 1", elevation: units.mm(0) });
    const box = (type: string, length: number, width: number, height: number) => {
      const part = parts.part("Hinge study", { type, category: "generic" });
      part.planSymbol([{ kind: "rect", center: [0, 0], size: [length, width] }]);
      return part.box({ length: units.mm(length), width: units.mm(width), height: units.mm(height) }).build();
    };
    // Keep this synthetic study separate from the Showcase building.
    const hinge = { x: -12000, y: -12000 };
    ctx.edit({ type: "place_part", partId: "study-leaf", typeId: "study-leaf-type", levelId,
      partType: box("Door leaf", 1000, 40, 2100), position: { x: hinge.x + 500, y: hinge.y }, mark: "D-1" });
    ctx.edit({ type: "place_part", partId: "study-bed", typeId: "study-bed-type", levelId,
      partType: box("Bed", 800, 2000, 550), position: { x: hinge.x - 40, y: hinge.y + 1720 }, mark: "BED-1" });
    ctx.label("Check a hinged door against a bed");
    // The insertion point is the leaf centre. Put the hinge at its left edge.
    const a = checks.move(ctx, { partId: "study-leaf", kind: "turn", localAxis: [0, 0, 1],
      localPivot: [units.mm(-500), units.mm(0), units.mm(0)], from: units.deg(0), to: units.deg(90) });
    ctx.report("Door swing", { state: a.state, firstContactDeg: a.firstContactDeg,
      witness: a.contacts[0] ?? null, minimumClearance: a.minimumClearance,
      unresolvedCount: a.unresolved.length, unresolved: a.unresolvedEvidence.slice(0, 3) });
  },
});
