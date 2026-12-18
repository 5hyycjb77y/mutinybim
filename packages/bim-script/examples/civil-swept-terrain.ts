// Run with npm run example -- civil-swept-terrain --showcase.
// C-107 compares the same SU-30 on two lanes. The 10% limit is a synthetic
// project input. Only the sampled grades are being checked for terrain.
import { civil, defineScript } from "@permitzip/bim-script";

export default defineScript({
  kind: "layout",
  reads: {
    levels: true, kinds: ["civil.feature_line", "civil.grading_surface", "zone", "slab", "room", "space"],
    calc: ["civil.swept_path"],
  },
  parameters: {},
  run(ctx) {
    ctx.label("Compare SU-30 ramp grades on C-107");
    const terrain = { surfaceId: "gs-c107-ramp", maxGradePct: 10 };
    for (const featureLineId of ["fl-c107-a", "fl-c107-b"]) {
      if (!ctx.model.find(featureLineId)) {
        ctx.report(featureLineId, "Route missing. Open Showcase C-107 to run this check.");
        continue;
      }
      const result = civil.sweptPath(ctx, { vehicle: "su_30", featureLineId, terrain });
      if (!result.ok) throw new Error(result.reason);
      const value = (key: string) => result.run.values.find(row => row.key === key)?.value ?? null;
      ctx.report(featureLineId, {
        ...terrain, status: value("status"), peakGradePct: value("terrain_peak_grade_pct"),
        firstConflictMm: value("terrain_first_conflict_mm"),
        findings: result.run.issues.filter(issue => issue.severity === "error").map(issue => issue.message),
      });
    }
  },
});
