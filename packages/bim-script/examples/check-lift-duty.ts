// SPDX-License-Identifier: Apache-2.0
/**
 * A made-up block raised straight up, and the motor that takes. Compare the
 * watts with the hoist maker's figures before choosing one.
 * Run it: npm run example -- check-lift-duty
 */
import { building, checks, defineScript, equipment, parts, thermal, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  notes: { publicNote: "Work out the power to raise a block, and whether the way up is clear." },
  reads: { all: true },
  parameters: {},
  async run(ctx) {
    const { mm } = units;
    const level = building.level(ctx, { name: "Lift study", elevation: mm(0) });
    const block = parts.part("Block to raise", { type: "1 m cube", category: "generic" });
    block.box({ length: mm(1000), width: mm(1000), height: mm(1000) });
    const beam = parts.part("Low beam", { type: "200 mm square", category: "generic" });
    beam.box({ length: mm(2000), width: mm(200), height: mm(200) });
    ctx.edit({ type: "save_part_types", types: [{ typeId: "example.lift-block", definition: block.build() }, { typeId: "example.lift-beam", definition: beam.build() }] });
    const free = equipment.place(ctx, { level, type: "example.lift-block", mark: "BLOCK-1", at: { x: mm(0), y: mm(0) }, height: mm(0) });
    const under = equipment.place(ctx, { level, type: "example.lift-block", mark: "BLOCK-2", at: { x: mm(5000), y: mm(0) }, height: mm(0) });
    equipment.place(ctx, { level, type: "example.lift-beam", mark: "BEAM-1", at: { x: mm(5000), y: mm(0) }, height: mm(1800) });

    const load = { mass: units.of("mass", 500, "kg"), time: units.of("time", 20, "s"), motorEfficiency: 0.9 };
    const up = (partId: string) => ({ partId, kind: "slide", localAxis: [0, 0, 1], from: mm(0), to: mm(1200) }) as const;
    const raised = await checks.liftDuty(ctx, { lift: up(free.id), ...load });
    const { duty } = raised;
    ctx.report("Raise BLOCK-1", { way: raised.state, ...duty });
    if (duty?.shaftW) {
      // The work goes into the raised block, so only the motor's own loss warms the room.
      ctx.report("Heat in the hoist room", thermal.motorHeatBalance({
        equipmentId: "HOIST-1", source: "checks.liftDuty, BLOCK-1", interval: "While it lifts",
        shaftW: duty.shaftW[1], efficiency: load.motorEfficiency, roomId: "hoist room", casingTo: "hoist room", shaftTo: "raised block",
      }));
    }
    const blocked = await checks.liftDuty(ctx, { lift: up(under.id), ...load });
    ctx.report("Raise BLOCK-2 under the beam", { way: blocked.state, reason: blocked.reason });
  },
});
