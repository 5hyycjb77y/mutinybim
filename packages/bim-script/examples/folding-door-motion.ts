import { defineScript, units, parts, building, equipment, checks } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  notes: { publicNote: "Checked the folding door's travel against a parked cabinet in the coordination check." },
  reads: { levels: true, kinds: ["part"] },
  parameters: {},
  run(ctx) {
    const showcase = ctx.model.find("showcase-folding-door");
    let doorId: string;
    if (showcase?.kind === "part") {
      doorId = showcase.id;
      equipment.setPosition(ctx, doorId, "flat");
    } else {
      const leaf = parts.part("Folding door leaf", { type: "900 x 2100", category: "generic" });
      leaf.instanceParam("fold", { label: "Fold angle", kind: "angle", min: 0, max: 90, default: 0 });
      leaf.extrude(parts.rect(units.mm(900), units.mm(40), { center: [units.mm(450), units.mm(20)] }), { to: units.mm(2100), id: "panel" });
      leaf.mechanism({ bodies: [{ id: "leaf", name: "Leaf", features: ["panel"] }], closures: [], joints: [
        { kind: "revolute", id: "pivot", name: "Pivot", parent: "ground", child: "leaf", axis: { at: { x: 0, y: 0, z: 0 }, along: "z" }, value: { param: "fold" } },
      ] });
      leaf.position({ id: "flat", name: "Flat", role: "closed", values: { fold: 0 } });
      leaf.position({ id: "travel", name: "Folding travel", role: "travel", sweep: { param: "fold", from: 0, to: 90 } });
      const cabinet = parts.part("Parked cabinet", { type: "250 x 200 x 1000", category: "generic" });
      cabinet.box({ length: units.mm(250), width: units.mm(200), height: units.mm(1000) });
      ctx.edit({ type: "save_part_types", types: [
        { typeId: "example.motion-leaf", definition: leaf.build() },
        { typeId: "example.motion-cabinet", definition: cabinet.build() },
      ] });
      const level = building.level(ctx, { name: "Level 1", elevation: units.mm(0) });
      doorId = equipment.place(ctx, { level, type: "example.motion-leaf", mark: "FD-1", at: { x: units.mm(0), y: units.mm(0) } }).id;
      equipment.place(ctx, { level, type: "example.motion-cabinet", mark: "FD-STOP", at: { x: units.mm(450), y: units.mm(450) } });
    }

    const report = checks.clashReport(ctx, { types: ["motion"], ids: [doorId], detail: "full", minSeverity: "error" });
    if (!report.by_rule["clash-motion"]) throw new Error("The folding travel should hit the parked cabinet.");
    ctx.report("Folding door motion", report);
    ctx.label("Check the folding door against its parked cabinet");
  },
});
