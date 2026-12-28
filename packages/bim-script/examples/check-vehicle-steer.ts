// SPDX-License-Identifier: Apache-2.0
/** Declared rectangles, not objects or routes read from a model. */
import { checks, defineScript, type VehicleSteerInput } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  notes: { publicNote: "Replay a declared vehicle turn beside two posts." },
  reads: {},
  parameters: {},
  async run(ctx) {
    const spin = {
      kind: "differential", start: { x: 0, y: 0, yaw: 0 }, body: [-400, 400, -100, 100],
      wheelRadius: 300, track: 600, maxTurningDiameter: 900,
      program: [{ duration: Math.PI / 2, left: -1, right: 1 }], obstacles: [],
    } satisfies VehicleSteerInput;
    for (const obstacle of [
      { id: "remote-post", rect: [900, 950, 900, 950] },
      { id: "diagonal-post", rect: [245, 255, 245, 255] },
    ] as const) {
      const input = { ...spin, obstacles: [obstacle] };
      const { witness } = await checks.vehicleSteer(input);
      const { check } = await checks.vehicleSteer(input, { witness });
      ctx.report(obstacle.id, check.ok ? { verdict: check.verdict, turning: check.turning, clearRange: check.clearRange } : { rejected: check.reason });
    }
  },
});
