/** A synthetic wall opening with a dated tape measurement, drift report, and applied width. */
import { building, defineScript, measured, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { levels: true, kinds: ["opening", "wall"] },
  parameters: {},
  run(ctx) {
    const level = ctx.model.levels()[0]?.id ?? building.level(ctx, { id: "L1", name: "Level 1", elevation: units.ft(0) });
    const wall = building.wall(ctx, {
      id: "measured-wall",
      level,
      from: { x: units.ft(0), y: units.ft(0) },
      to: { x: units.ft(20), y: units.ft(0) },
      thickness: units.in(6),
      height: units.ft(9),
    });
    const opening = building.door(ctx, {
      id: "measured-door",
      wall,
      along: units.ft(10),
      width: units.in(36),
      height: units.ft(7),
      mark: "D-1",
    });
    const observation = measured.record(ctx, {
      id: "measurement-door-width",
      geometry: { kind: "opening_width", elementId: opening, basis: "rough_opening" },
      value: units.in(42),
      sourceValue: 42,
      sourceUnit: "in",
      tolerance: units.in(0.25),
      method: "Tape across rough jamb-to-jamb opening",
      measuredAt: "2026-12-12",
      source: "Synthetic field sheet M-1",
      measuredBy: "Field measurer",
      recordedBy: "Drafting agent",
    });

    ctx.report("Measured opening before apply", measured.drift(ctx, observation));
    ctx.report("Applied measurement", measured.apply(ctx, observation, ctx.model.revision));
    ctx.report("Measured opening after apply", measured.drift(ctx, observation));
    ctx.label("Record and apply a field measured opening width");
    ctx.note({ publicNote: "Synthetic demonstration of recording and applying a dated tape observation on one opening." });
  },
});
