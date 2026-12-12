/**
 * Repair a synthetic room outline that contains the zero-width slit seen in
 * real room-derived geometry. The script reports the result and never edits
 * the model.
 */
import { building, defineScript, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: {},
  parameters: {},
  run(ctx) {
    const walk = [
      [6549, 10999],
      [9789, 10999],
      [10763, 11974],
      [10763, 10999],
      [6549, 10999],
    ].map(([x, y]) => ({ x: units.mm(x), y: units.mm(y) }));
    const result = building.normalizeOutline(walk, units.mm(1));
    ctx.report("Normalized room boundary in millimetres", result);
    if (!result.ok) ctx.report("Raw outline retained for review", walk);
  },
});
