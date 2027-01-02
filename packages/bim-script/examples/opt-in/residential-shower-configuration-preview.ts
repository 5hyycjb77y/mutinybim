// SPDX-License-Identifier: Apache-2.0
// A synthetic configuration (no real product or engineering claim). Run on a model that pins residential.
import { defineScript } from "@permitzip/bim-script";
export default defineScript({
  kind: "report",
  reads: { all: true },
  parameters: {
    mode: { type: "choice", label: "Requested whole-outlet mode", choices: [{value:"rain",label:"Rain only"},{value:"combined",label:"Rain and pair"}], default: "rain" },
    drain: { type: "choice", label: "Drain kind", choices: [{value:"point",label:"Point"},{value:"linear",label:"Linear"}], default: "point" },
  },
  run(ctx, p) {
    ctx.report("Shower configuration (design intent only)", ctx.read("residential.shower_configuration_preview", {
      requestedModeId: p.mode, sourceCoverage: "not_checked",
      base: { kind: "cast", lengthMm: 1500, widthMm: 900, wetAssembly: true },
      drain: { id: "drain", kind: p.drain, point: { xMm: 750, yMm: 450 },
        linear: { axis: "x", offsetMm: 450, startMm: 400, endMm: 1100 } },
      valve: { id: "selector-valve" },
      groups: [{id: "rain", outletIds: ["rain"]}, {id: "body-pair", outletIds: ["body-low", "body-high"]}],
      outlets: [{id: "rain", groupId: "rain"}, {id: "body-low", groupId: "body-pair"}, {id: "body-high", groupId: "body-pair"}],
      modes: [{id: "rain", groupIds: ["rain"]}, {id: "combined", groupIds: ["rain", "body-pair"]}],
      finishes: [{id: "floor-finish", surfaceId: "floor", form: "solid"}], products: [],
    }));
  },
});
