// SPDX-License-Identifier: Apache-2.0
/**
 * Check a few tape readings against the model.
 *
 * Draws a made-up 6,000 mm wall with a door, then compares four readings: the
 * wall is 12 mm short, a second reading of it agrees, the door's rough opening
 * agrees, and a reading of the door leaf isn't compared because the model
 * holds the hole. Nothing about the readings is stored.
 * Run: npm run example -- check-site-readings
 */
import { building, defineScript, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { levels: true },
  parameters: {},
  run(ctx) {
    const mm = units.mm;
    const level = building.level(ctx, { name: "Site readings", elevation: mm(0) });
    const wall = building.walls(ctx, { level, points: [{ x: mm(0), y: mm(0) }, { x: mm(6000), y: mm(0) }], height: mm(3000), thickness: mm(150) }).element(1);
    const door = building.door(ctx, { wall, along: mm(2000), width: mm(930), height: mm(2100), hole: { start: mm(25), end: mm(25), above: mm(40) } });
    const tolerance = mm(5);
    const readings = {
      wall: building.compareReading(ctx, { target: { of: "wall_length", elementId: wall, basis: "centerline" }, reading: mm(5988), tolerance }),
      wallAgain: building.compareReading(ctx, { target: { of: "wall_length", elementId: wall, basis: "centerline" }, reading: mm(5997), tolerance }),
      roughOpening: building.compareReading(ctx, { target: { of: "opening_width", elementId: door, basis: "rough_opening" }, reading: mm(978), tolerance }),
      leaf: building.compareReading(ctx, { target: { of: "opening_width", elementId: door, basis: "leaf" }, reading: mm(930), tolerance }),
    };
    ctx.report("Site readings", Object.fromEntries(Object.entries(readings).map(([name, r]) => [name, { status: r.status, differenceMm: r.differenceMm, reason: r.reason }])));
    ctx.label(`Site readings: the wall is ${Math.abs(readings.wall.differenceMm ?? 0)} mm off the tape`);
  },
});
