/**
 * @jest-environment node
 *
 * Print Proof baseline: every Showcase sheet checked against the model that
 * printed it (`sheetProof`), on the Showcase as shipped and on a copy switched
 * to metric. Title-block fields set but not printed come from the existing
 * `title-field-not-printing` lint rule and count as value mismatches.
 *
 * A ratchet: when a fix lowers a number, lower it here in the same change.
 * A number that goes up is a sheet that prints a new lie; fix the sheet, not
 * the number. Writes nothing to disk.
 */
import { ALL_RULES, type RuleContext } from "@permitzip/bim-lint";
import { commandSchema, executeCommand, sheetProof, type ModelState, type SheetProofKind } from "@permitzip/bim-kernel";
import { createShowcaseDemoModel } from "../src/seed/showcase";

const PROJECT = "MutinyBIM Showcase";

type Totals = Record<SheetProofKind, number>;

function proofTotals(model: ModelState): Totals {
  const totals: Totals = { overlap: 0, label_off_host: 0, value_mismatch: 0, unit_leak: 0 };
  const titleRule = ALL_RULES.find((r) => r.id === "title-field-not-printing");
  if (!titleRule) throw new Error("title-field-not-printing rule is gone");
  for (const el of Object.values(model.elements)) {
    if (el.kind !== "sheet" || el.deleted) continue;
    const r = sheetProof(model, el.id, { projectName: PROJECT });
    for (const k of Object.keys(totals) as SheetProofKind[]) totals[k] += r.counts[k];
    // The lint rule already proves title-block fields print; reuse it rather than check twice.
    const ctx = { model, projectName: PROJECT, emit: () => (totals.value_mismatch += 1) } as unknown as RuleContext;
    titleRule.run(ctx, el);
  }
  return totals;
}

/** Recorded 2026-12-09 on upstream/main c506bb36. Only ever lower these. */
const IMPERIAL: Totals = { overlap: 2449, label_off_host: 0, value_mismatch: 0, unit_leak: 0 };
const METRIC: Totals = { overlap: 2565, label_off_host: 0, value_mismatch: 0, unit_leak: 1132 };

describe("Print Proof on the Showcase", () => {
  const model = createShowcaseDemoModel("print-proof");

  it("imperial Showcase: printed sheets agree with the model at the recorded baseline", () => {
    expect(proofTotals(model)).toEqual(IMPERIAL);
  });

  it("metric Showcase: the same sheets, with the feet and inches a metric model still prints", () => {
    const r = executeCommand(model, commandSchema.parse({ type: "set_model_unit_system", unitSystem: "metric", expected: "imperial" }));
    if (!r.ok) throw new Error(r.error.message);
    expect(proofTotals(r.model)).toEqual(METRIC);
  });
});
