// SPDX-License-Identifier: Apache-2.0
import type { ModelState } from "@permitzip/bim-kernel";
import { DEFAULT_LINT_CONFIG, LintEngine } from "@permitzip/bim-lint";
import { doorOf, EGRESS_RULES, EXIT_RULES, isExitDoor, resolveSet, RULE_IDS } from "bim-pack-openings";
import { changeChecks, type Results } from "./change-checks";
import { assumed, estimateHeatLoss } from "./heat-loss";
import type { CircuitMap } from "./circuits";

export const checkLabels = ["House load", "Ceiling", "Clearances", "Egress", "Bookcase Moves", "Heat loss"] as const;
type CheckLabel = typeof checkLabels[number];
export type Status = "pass" | "fail" | "not proven";
export type RecordOfCheck = { status: Status; reason: string };
export type Evidence = Partial<Record<CheckLabel, RecordOfCheck>>;
const unknown = (reason: string): RecordOfCheck => ({ status: "not proven", reason });

/** Never derive a pass from absence, revision numbers, preset intent or a different design. */
export function badges(stored?: Evidence) {
  return checkLabels.map(label => ({ label, ...(stored?.[label] ?? unknown("No stored result for this design.")) }));
}

export function fromResults(result: Results): Evidence {
  const records: Evidence = {};
  for (const label of ["House load", "Ceiling", "Clearances"] as const) {
    const { status, detail } = result[label];
    records[label] = {
      status: status === "No flags" || status === "Within estimate" ? "pass"
        : status === "Flagged" || status === "Over" ? "fail" : "not proven",
      reason: (label === "House load" ? "Estimated · " : "Modelled · ") + detail,
    };
  }
  return records;
}

function exits(model: ModelState): RecordOfCheck {
  const declared = Object.values(model.elements).filter(el => doorOf(el) && isExitDoor(el));
  if (!declared.length) return unknown("No designated exits or exit loads in the model.");
  const rules = [...EXIT_RULES, ...EGRESS_RULES];
  const lint = new LintEngine(rules);
  lint.build(model);
  const config = DEFAULT_LINT_CONFIG;
  const findings = lint.check({ config, includeAccepted: true });
  if (findings.some(f => f.rule !== RULE_IDS.exitNotChecked)) {
    return { status: "fail", reason: "Modelled exit width, swing or door hardware flagged." };
  }
  if (lint.availability(config).filter(r => r.available).length !== rules.length || findings.length ||
      declared.some(door => resolveSet(model.elements, door).s !== "ok")) {
    return unknown("Missing exit table, assignment, operation or hardware data.");
  }
  return { status: "pass", reason: "Modelled designated door checks only. Escape routes still need review." };
}

function heat(model: ModelState, baseline: number | null): RecordOfCheck {
  const { totalW, gaps } = estimateHeatLoss(model, assumed);
  if (gaps.length || totalW == null || !Number.isFinite(totalW) || totalW <= 0) return unknown("Incomplete thermal envelope.");
  const metric = (n: number) => (n / 1000).toFixed(2) + " kW";
  if (baseline == null || !Number.isFinite(baseline) || baseline <= 0) return unknown(`Estimated ${metric(totalW)}. Baseline unavailable.`);
  return {
    status: totalW <= baseline ? "pass" : "fail",
    reason: `Estimated ${metric(totalW)}. Assumed target at or below the baseline estimate of ${metric(baseline)}. Heating capacity untested.`,
  };
}

export function referenceHeat(base: ModelState) {
  try { return estimateHeatLoss(base, assumed).totalW; } catch { return null; }
}

export function checkScheme(model: ModelState, circuits: CircuitMap, baseline: number | null, halos?: Status): Evidence {
  const results = fromResults(changeChecks(model, circuits));
  if (halos && halos !== "pass") {
    results.Clearances = {
      status: results.Clearances?.status === "fail" ? "fail" : halos,
      reason: results.Clearances?.reason + " · Furniture plan guidance " + halos + ". See Pieces for details.",
    };
  }
  // P5 stores sizing and wheel lift estimates. A2 stroke files cannot prove a V3 leaf's actual travel.
  results["Bookcase Moves"] = unknown("No matching stored travel result for these leaves and obstacles.");
  try { results.Egress = exits(model); } catch { results.Egress = unknown("Exit checks could not run."); }
  try { results["Heat loss"] = heat(model, baseline); } catch { results["Heat loss"] = unknown("Thermal estimate unavailable."); }
  return results;
}
