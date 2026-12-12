import { measuredObservationDrift, type BimElement } from "@permitzip/bim-kernel";
import { feet } from "../format";
import type { RuleContext, RuleDef } from "../registry";

const measuredDimensionRule: RuleDef = {
  id: "measured-drift-exceeds-tolerance",
  version: 1,
  pack: "coordination",
  severity: "warning",
  title: "A measured dimension differs from the model by more than its stated tolerance",
  scope: "element",
  kinds: ["observation"],
  reads: ["wall", "opening", "room", "space", "level"],
  run: (ctx: RuleContext, element: BimElement) => {
    if (element.kind !== "observation") return;
    const drift = measuredObservationDrift(ctx.model, element.id);
    if (!drift || drift.withinTolerance) return;
    const target = ctx.model.elements[drift.elementId];
    const point = target?.kind === "wall"
      ? { x: (target.start.x + target.end.x) / 2, y: (target.start.y + target.end.y) / 2 }
      : target?.kind === "opening" ? target.position
        : target?.kind === "room" ? target.outline[0]
          : target?.kind === "space" ? target.bounds.kind === "bounded" || target.bounds.kind === "outline" ? target.bounds.outline[0] : undefined
            : undefined;
    const difference = Math.abs(drift.differenceMm);
    ctx.emit({
      rule: "measured-drift-exceeds-tolerance",
      severity: "warning",
      elementIds: [element.id, drift.elementId],
      at: { level: target ? ctx.levelNameOf(target) : "", x_ft: feet(point?.x ?? 0), y_ft: feet(point?.y ?? 0), z_ft: 0 },
      message: `${drift.geometryKind.replace(/_/g, " ")} measures ${drift.measuredValueMm} mm, while the model says ${drift.modelValueMm} mm. The ${difference} mm difference exceeds the ${drift.toleranceMm} mm tolerance.`,
      fix: { tool: "bim_run_script", hint: "Review the field measurement and model geometry, then apply the observation if it is authoritative." },
    });
  },
};

export const measuredDimensionRules: readonly RuleDef[] = [measuredDimensionRule];
