// SPDX-License-Identifier: Apache-2.0
/**
 * Place a scanned plan from its grid intersections. Two points always fit exactly, so a misread one goes unseen; with
 * four, documents.fitUnderlay says how far each lands from where it belongs and names the one that was read wrong.
 * The picks and the building are synthetic: grids 24 m x 18 m, a scan at 25 mm a pixel turned 3.2 degrees.
 */
import { building, defineScript, documents, units } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: { levels: true },
  parameters: {},
  run(ctx) {
    const levelId = ctx.model.levels()[0]?.id ?? building.level(ctx, { name: "Level 1", elevation: units.mm(0) });
    const underlayId = ctx.id("scan");
    ctx.edit({ type: "place_underlay", underlayId, levelId, opacityPct: 0, source: { format: "image", provider: "example.synthetic", ref: "scan", name: "Scanned plan" } });

    // Pixels picked on the scan (Y up) and where each grid intersection is in the model, mm.
    const point = (label: string, x: number, y: number, mx: number, my: number) => ({ label, sheet: { x, y }, modelMm: { x: mx, y: my } });
    const picks = [
      point("A/1", 412, 977, 0, 0), point("A/4", 1370.5, 1030.6, 24_000, 0),
      point("D/1", 371.8, 1695.9, 0, 18_000), point("D/4", 1343.7, 1509.8, 24_000, 18_000),
    ];
    const first = documents.fitUnderlay({ points: picks, tolerance: units.mm(50) });

    // D/4 was read one grid line short. Pick it again and use the fit.
    const again = picks.map((p) => (p.label === first.suspect ? point("D/4", 1330.3, 1749.5, 24_000, 18_000) : p));
    const fit = documents.fitUnderlay({ points: again, tolerance: units.mm(50) });
    if (!fit.within) throw new Error(`${fit.worst.label} still misses by ${Math.round(fit.worst.missMm)} mm.`);
    documents.calibrateUnderlay(ctx, { underlayId, calibration: fit.calibration, modelAt: fit.modelAt, rotationDeg: fit.rotationDeg });

    ctx.label("Place a scanned plan from four grid intersections");
    ctx.report("Scan fit", {
      first: { worst: first.worst.label, missMm: Math.round(first.worst.missMm), misread: first.suspect },
      again: { worstMissMm: Math.round(fit.worst.missMm), mmPerPixel: Math.round(fit.mmPerUnit * 100) / 100, turnedDeg: Math.round(fit.rotationDeg * 10) / 10 },
    });
  },
});
