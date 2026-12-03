import type { ModelState, PackReadDef, RuleContext, RuleDef } from "@permitzip/bim-pack/runtime";
import { buildSecuritySchedules, record } from "./inventory";
import { roundTripDrop } from "./arithmetic";
import { screenConductorCandidates, evaluateSupplyMargins } from "./engineering";
import { checkObservations } from "./safety-observations";
import { assessModelCoverage, type ModelCoverageResult } from "./model-coverage";
import { coverageSummary, type CoverageScene } from "./coverage";
const rules = {
  motor_release: ["Controller model", "Motion requires confirmed release and a healthy modeled state."],
  emergency_egress: ["Egress review", "Free egress must hold in each reachable modeled state."],
  interlock_integrity: ["Interlock review", "Active claims must be authorized and mutually exclusive."],
  model_incomplete: ["Model evidence", "Could not verify the complete set of modeled conditions."],
  voltage_drop: ["Electrical review", "Review the supplied run, load and terminal-voltage constraints."],
  supply_capacity: ["Power budget", "Review continuous, inrush and standby capacity margins."],
  schedule_reference: ["TR-1 reconciliation", "Reconcile the logical termination register and inventory references."],
  aggregate_coverage: ["Coverage review", "Review the aggregate nominal and single-loss criterion."]
} as const;
type Code = keyof typeof rules;
export type AssessmentStatus = "pass" | "fail" | "could_not_verify";
export interface Assessment {
  record: string;
  rule: string;
  status: AssessmentStatus;
  remediationCategory: string;
  reason: string;
  coverage?: Pick<ModelCoverageResult,"poseCount"|"minimumCoveredFraction"|"minimumNMinusOneFraction">;
}
interface Anchored {
  elementId: string;
  item: Assessment;
  report: boolean;
}
function evaluate(model: Pick<ModelState, "elements">) {
  const rows = Object.values(model.elements).filter(e => e.kind === "service_catalog" && e.entry.type.startsWith("security.")).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const results: Anchored[] = [];
  function add(elementId: string, recordId: string, code: Code, status: AssessmentStatus, reason: string, report = true, coverage?: Assessment["coverage"]) {
    results.push({
      elementId,
      report,
      item: {
        record: recordId,
        rule: "security." + code,
        status,
        remediationCategory: rules[code][0],
        ...(coverage && {coverage}), reason
      }
    });
  }
  const parsed = rows.flatMap(el => {
    if (el.kind !== "service_catalog") return [];
    const data = record.safeParse(el.entry);
    if (data.success) return [{
      elementId: el.id,
      entry: data.data
    }];
    add(el.id, el.id, "model_incomplete", "could_not_verify", "Stored inventory record has incomplete or invalid inputs.");
    return [];
  });
  const schedules = buildSecuritySchedules(rows.map(el => el.kind === "service_catalog" ? el.entry : null));
  if (!schedules.ok && rows[0]) add(rows[0].id, rows[0].id, "schedule_reference", "fail", "The inventory contains missing, conflicting or invalid records or references.");
  function coverage(id: string, key: string, scene: CoverageScene) {
    try {
      const result = coverageSummary(scene);
      const pass = result.nominal === "pass" && result.nMinusOne === "pass";
      add(id, key, "aggregate_coverage", pass ? "pass" : "fail", pass ? "All evaluated samples meet the nominal and single-loss criteria." : "The supplied sample set falls below a nominal or single-loss criterion.");
    } catch {
      add(id, key, "aggregate_coverage", "could_not_verify", "Could not verify coverage from the supplied geometry.");
    }
  }
  const zones = new Map(parsed.flatMap(row => row.entry.type === "security.zone" ? [[row.entry.id, row.entry] as const] : []));
  for (const {
    elementId,
    entry
  } of parsed) {
    const check = (code: Code, status: AssessmentStatus, reason: string) => add(elementId, entry.id, code, status, reason);
    if (entry.type === "security.opening") {
      if (entry.safetyModel) {
        const observed = checkObservations(entry.safetyModel);
        for (const property of observed.properties) {
          const code = property.id as "motor_release" | "emergency_egress" | "interlock_integrity";
          const status = property.status === "unknown" ? "could_not_verify" : property.status;
          add(elementId, entry.id, code, status, status === "fail" ? "A reachable abstract observation violates this invariant." : status === "pass" ? "The invariant holds throughout the supplied closed model." : "Could not verify the invariant over the complete model.", status !== "could_not_verify");
        }
        if (!observed.complete) check("model_incomplete", "could_not_verify", "Could not verify all conditions within the supplied model boundary or state limit.");
      } else {
        for (const code of ["motor_release", "emergency_egress", "interlock_integrity"] as const) {
          add(elementId, entry.id, code, "could_not_verify", "An abstract opening safety model was not supplied.", false);
        }
        check("model_incomplete", "could_not_verify", "Could not verify opening safety because its abstract evidence is missing.");
      }
      const declared = entry.coverage ?? zones.get(entry.zoneId)?.coverage;
      if (entry.modelScene && entry.coverage) {
        check("aggregate_coverage","could_not_verify","Two conflicting opening coverage descriptions were supplied.");
      } else if (entry.modelScene) {
        const result=assessModelCoverage(model,entry.modelScene);
        const {poseCount,minimumCoveredFraction,minimumNMinusOneFraction}=result;
        add(elementId,entry.id,"aggregate_coverage",result.status,result.reason,true,{poseCount,minimumCoveredFraction,minimumNMinusOneFraction});
      } else if (declared) {
        coverage(elementId, entry.id, declared);
      } else {
        add(elementId, entry.id, "aggregate_coverage", "could_not_verify", "Coverage criteria and samples were not supplied.", false);
      }
    }
    if (entry.type === "security.zone" && entry.coverage && !parsed.some(r => r.entry.type === "security.opening" && r.entry.zoneId === entry.id)) {
      coverage(elementId, entry.id, entry.coverage);
    }
    if (entry.type === "security.panel" && entry.terminationRegister) {
      const key = (device: string, point: string) => JSON.stringify([device, point]);
      const actual = schedules.terminations.filter(t => t.panel === entry.id).map(t => key(t.device, t.point)).sort();
      const expected = entry.terminationRegister.map(t => key(t.device, t.point)).sort();
      const matches = schedules.ok && JSON.stringify(actual) === JSON.stringify(expected);
      check("schedule_reference", matches ? "pass" : "fail", matches ? "The supplied logical register matches all termination rows." : "TR-1 declared endpoints disagree with the computed termination rows.");
    }
    if (entry.type !== "security.supply") continue;
    if (entry.dropCheck) {
      const {
        maximum_drop_pct,
        ...params
      } = entry.dropCheck;
      try {
        const {
          drop_pct
        } = roundTripDrop(params);
        check("voltage_drop", drop_pct <= maximum_drop_pct ? "pass" : "fail", "Calculated round-trip drop is " + drop_pct.toPrecision(5) + "% against a supplied limit of " + maximum_drop_pct + "%.");
      } catch {
        check("voltage_drop", "could_not_verify", "Could not verify voltage drop within the numerical range.");
      }
    }
    if (entry.conductorScreen) {
      const result = screenConductorCandidates(entry.conductorScreen);
      check("voltage_drop", result.status, result.status === "pass" ? "A supplied candidate meets both modeled terminal-voltage limits." : result.status === "fail" ? "No supplied candidate meets both modeled terminal-voltage limits." : "Could not verify candidate margins.");
    }
    if (entry.supplyCheck) {
      const result = evaluateSupplyMargins(entry.supplyCheck);
      check("supply_capacity", result.status, result.status === "pass" ? "Supplied current and battery capacities meet the modeled loads." : result.status === "fail" ? "At least one modeled supply or standby capacity margin is negative." : "Could not verify supplied power capacity.");
    }
  }
  return results;
}
export function assessSecurityModel(model: Pick<ModelState, "elements">): readonly Assessment[] {
  return evaluate(model).map(r => r.item);
}
export const diagnosticsRead: PackReadDef = {
  id: "security.diagnostics",
  label: "Security modeling assessments",
  run: model => ({
    assessments: assessSecurityModel(model),
    review: "licensed_review_required"
  })
};

// Cache only the pure assessment of this context’s immutable elements snapshot.
const byContext = new WeakMap<RuleContext, { elements: ModelState["elements"]; rows: Anchored[] }>();
export const diagnosticRules: readonly RuleDef[] = (Object.entries(rules) as [Code, readonly [string, string]][]).map(([code, [category, title]]) => {
  const id = "security." + code;
  return {
    id,
    version: 1,
    pack: "security",
    severity: "warning",
    title,
    scope: "element",
    kinds: ["service_catalog"],
    reads: ["service_catalog", "level", "opening", "wall", "component"],
    run(ctx, el) {
      if (el.kind !== "service_catalog" || !el.entry.type.startsWith("security.")) return;
      let cached = byContext.get(ctx);
      if (cached?.elements !== ctx.model.elements) {
        cached = { elements: ctx.model.elements, rows: evaluate(ctx.model) };
        byContext.set(ctx, cached);
      }
      const relevant = cached.rows.filter(r => r.elementId === el.id && r.item.rule === id && r.report && r.item.status !== "pass");
      const issue = relevant.find(r => r.item.status === "fail") ?? relevant[0];
      if (!issue) return;
      ctx.emit({
        rule: id,
        severity: "warning",
        elementIds: [el.id],
        at: {
          level: "",
          x_ft: 0,
          y_ft: 0,
          z_ft: 0
        },
        message: (category + ". " + issue.item.reason).slice(0, 160)
      });
    }
  };
});
