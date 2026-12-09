/**
 * @jest-environment node
 *
 * Print Proof baseline: every Showcase sheet checked against the model that
 * printed it (`sheetProof`), on the Showcase as shipped and on a copy switched
 * to metric. Title-block fields set but not printed come from the existing
 * `title-field-not-printing` lint rule and count as value mismatches.
 *
 * The headline numbers are collisions (labels that can't be read, not the
 * tight pairs that only touch) and generated unit leaks (lengths the kernel
 * formatted, not words a person typed or trade sizes like 4" PVC). Dense views,
 * where the view's scale can't hold its labels, are counted apart too.
 *
 * A ratchet: when a fix lowers a number, lower it here in the same change.
 * A number that goes up is a sheet that prints a new lie; fix the sheet, not
 * the number. Writes nothing to disk.
 */
import { ALL_RULES, type RuleContext } from "@permitzip/bim-lint";
import { commandSchema, executeCommand, sheetProof, type ModelState } from "@permitzip/bim-kernel";
import { createShowcaseDemoModel } from "../src/seed/showcase";

const PROJECT = "MutinyBIM Showcase";

interface Headline {
  readonly collisions: number;
  readonly collisionsOutsideDenseViews: number;
  readonly crowdedLabels: number;
  readonly crowdedLabelsOutsideDenseViews: number;
  readonly labelsOffHost: number;
  readonly valueMismatches: number;
  readonly generatedUnitLeaks: number;
}

function headline(model: ModelState): Headline {
  const h = { collisions: 0, collisionsOutsideDenseViews: 0, crowdedLabels: 0, crowdedLabelsOutsideDenseViews: 0, labelsOffHost: 0, valueMismatches: 0, generatedUnitLeaks: 0 };
  const titleRule = ALL_RULES.find((r) => r.id === "title-field-not-printing");
  if (!titleRule) throw new Error("title-field-not-printing rule is gone");
  for (const el of Object.values(model.elements)) {
    if (el.kind !== "sheet" || el.deleted) continue;
    const r = sheetProof(model, el.id, { projectName: PROJECT });
    for (const f of r.findings) {
      if (f.kind === "collision") {
        h.collisions += 1;
        if (!f.dense) h.collisionsOutsideDenseViews += 1;
      }
      if (f.kind === "unit_leak" && f.source === "generated") h.generatedUnitLeaks += 1;
    }
    h.crowdedLabels += r.crowdedLabels;
    h.crowdedLabelsOutsideDenseViews += r.views.filter((v) => !v.dense).reduce((n, v) => n + v.crowded, 0);
    h.labelsOffHost += r.counts.label_off_host;
    h.valueMismatches += r.counts.value_mismatch;
    // The lint rule already proves title-block fields print; reuse it rather than check twice.
    const ctx = { model, projectName: PROJECT, emit: () => (h.valueMismatches += 1) } as unknown as RuleContext;
    titleRule.run(ctx, el);
  }
  return h;
}

/** Recorded 2026-12-09 on upstream/main c506bb36. Only ever lower these. */
const IMPERIAL: Headline = { collisions: 1762, collisionsOutsideDenseViews: 127, crowdedLabels: 1290, crowdedLabelsOutsideDenseViews: 226, labelsOffHost: 0, valueMismatches: 0, generatedUnitLeaks: 0 };
const METRIC: Headline = { collisions: 1834, collisionsOutsideDenseViews: 129, crowdedLabels: 1305, crowdedLabelsOutsideDenseViews: 229, labelsOffHost: 0, valueMismatches: 0, generatedUnitLeaks: 942 };

describe("Print Proof on the Showcase", () => {
  const model = createShowcaseDemoModel("print-proof");

  it("imperial Showcase: printed sheets agree with the model at the recorded baseline", () => {
    expect(headline(model)).toEqual(IMPERIAL);
  });

  it("metric Showcase: the same sheets, with the lengths a metric model still prints in feet and inches", () => {
    const r = executeCommand(model, commandSchema.parse({ type: "set_model_unit_system", unitSystem: "metric", expected: "imperial" }));
    if (!r.ok) throw new Error(r.error.message);
    expect(headline(r.model)).toEqual(METRIC);
  });
});
