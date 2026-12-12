/** @jest-environment node */
import { asRevision, type BimElement, type Level, type ModelState } from "@permitzip/bim-kernel";
import { floor } from "../../bim-kernel/__tests__/g7-fixtures";
import { DEFAULT_LINT_CONFIG, LintEngine } from "../src";
import { measuredDimensionRules } from "../src/rules/packs/measured-dimensions";
import { rulesFired } from "./fixtures";

function withMeasurement(valueMm: number, toleranceMm: number): ModelState {
  const model = floor("measured-lint-test");
  const observation = {
    id: "measure-W-14",
    kind: "observation",
    version: 1,
    authoredRev: {},
    partition: { level: "Level 1", zone: "Z1", discipline: "architecture" },
    schemaVersion: 2,
    observation: {
      subject: { kind: "element", id: "W-14" },
      observedBy: "Synthetic surveyor",
      at: "2026-12-12",
      result: "not_observed",
      note: "",
      attachments: [],
      geometry: { kind: "wall_run", elementId: "W-14", fromEndpoint: "start", toEndpoint: "end", basis: "centerline" },
      valueMm,
      toleranceMm,
      method: "steel tape",
      measuredAt: "2026-12-12",
      source: "synthetic field note",
      measuredBy: "Synthetic surveyor",
    },
  } as unknown as BimElement;
  return { ...model, elements: { ...model.elements, [observation.id]: observation } };
}

describe("measured dimension lint", () => {
  it("keeps ordinary historical observations silent", () => {
    const model = floor("measured-lint-legacy");
    const legacy = {
      id: "legacy-observation",
      kind: "observation",
      version: 1,
      authoredRev: {},
      observation: { subject: { kind: "space", id: "S101" }, observedBy: "Surveyor", at: "2026-12-12", result: "not_observed", note: "legacy", attachments: [] },
    } as unknown as BimElement;
    expect(rulesFired({ ...model, elements: { ...model.elements, [legacy.id]: legacy } }).get("measured-drift-exceeds-tolerance") ?? []).toEqual([]);
  });

  it("emits a finding when a wall measurement exceeds its tolerance", () => {
    expect(rulesFired(withMeasurement(4020, 10)).get("measured-drift-exceeds-tolerance")).toEqual([
      "wall run measures 4020 mm, while the model says 4000 mm. The 20 mm difference exceeds the 10 mm tolerance.",
    ]);
  });

  it("does not emit a finding when the measurement is within tolerance", () => {
    expect(rulesFired(withMeasurement(4005, 10)).get("measured-drift-exceeds-tolerance") ?? []).toEqual([]);
  });

  it("rechecks observations when the target changes and ignores a deleted target", () => {
    const before = withMeasurement(4020, 10);
    const engine = new LintEngine(measuredDimensionRules);
    engine.build(before);
    const original = before.elements["W-14"];
    if (original?.kind !== "wall") throw new Error("fixture wall is missing");
    const after: ModelState = {
      ...before,
      revision: asRevision(before.revision + 1),
      elements: { ...before.elements, "W-14": { ...original, end: { ...original.end, x: 8010 } } },
    };
    engine.advance(after, ["W-14"]);
    const findings = engine.run({ box: null, documents: [], changed: ["W-14"] }, { config: DEFAULT_LINT_CONFIG, previous: before });
    expect(findings).toEqual([]);

    const { "W-14": _deleted, ...remaining } = before.elements;
    const missing: ModelState = { ...before, elements: remaining };
    expect(rulesFired(missing).get("measured-drift-exceeds-tolerance") ?? []).toEqual([]);
  });

  it("rechecks a level-height observation when its named reference datum changes", () => {
    const base = floor("measured-lint-level-datum");
    const secondLevel = { id: "L2", kind: "level", version: 1, authoredRev: {}, name: "Level 2", elevationMm: 4000 } as unknown as Level;
    const observation = {
      id: "measure-level-height", kind: "observation", version: 1, authoredRev: {}, schemaVersion: 2,
      observation: {
        subject: { kind: "element", id: "L1" }, observedBy: "Surveyor", at: "2026-12-12", result: "not_observed", note: "", attachments: [],
        geometry: { kind: "level_height", elementId: "L1", referenceDatumId: "L2", basis: "elevation" },
        valueMm: 4000, toleranceMm: 10, method: "laser measure", measuredAt: "2026-12-12", source: "synthetic", measuredBy: "Surveyor",
      },
    } as unknown as BimElement;
    const before: ModelState = { ...base, elements: { ...base.elements, L2: secondLevel, [observation.id]: observation } };
    const engine = new LintEngine(measuredDimensionRules);
    engine.build(before);
    const after: ModelState = {
      ...before,
      revision: asRevision(before.revision + 1),
      elements: { ...before.elements, L2: { ...secondLevel, elevationMm: 4020 } },
    };
    engine.advance(after, ["L2"]);
    expect(engine.run({ box: null, documents: [], changed: ["L2"] }, { config: DEFAULT_LINT_CONFIG, previous: before })).toMatchObject([
      { rule: "measured-drift-exceeds-tolerance", elementIds: ["L1", "measure-level-height"] },
    ]);
  });
});
