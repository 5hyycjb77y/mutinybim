/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
/**
 * One model and one set of factors give one embodied carbon figure, whichever
 * read a person looks at: the live metrics strip, the `carbon.embodied` metric
 * with and without a kinds filter, the option comparison, the design value
 * report and the site summary.
 */
import {
  DEFAULT_SETTINGS, designMetricsCarbon, evaluateEmbodiedCarbonDelta, executeCommand, withUpgradePolicy,
  type CarbonDeclaredUnit, type CarbonFactorSourceDef, type Command, type ModelState, type Revision,
} from "@permitzip/bim-kernel";
import { evaluateSiteSummaryCarbon } from "@permitzip/bim-pack-development";
import { compareDesignOptions, EMBODIED_CARBON_METRIC_READ } from "@permitzip/bim-pack-thermal";
import { installFirstPartyAddOns } from "../src";

beforeAll(() => installFirstPartyAddOns());

type Factors = Readonly<Record<string, readonly [number, CarbonDeclaredUnit]>>;
const factorSource = (factors: Factors): CarbonFactorSourceDef => ({
  id: "made-up", name: "Made up", version: "1",
  factors: () => Object.entries(factors).map(([materialId, [kgCo2ePerUnit, declaredUnit]]) => ({ id: `f-${materialId}`, materialId, kgCo2ePerUnit, declaredUnit, source: "Made up", sourceVersion: "1" })),
});

function build() {
  let model: ModelState = { modelId: "one-carbon", revision: 0 as Revision, elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  const run = (c: Record<string, unknown>): ModelState => {
    const r = withUpgradePolicy(() => true, () => executeCommand(model, c as unknown as Command));
    if (!r.ok) throw new Error(r.error.message);
    return (model = r.model);
  };
  run({ type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 });
  for (const [id, densityKgPerM3] of [["board", 700], ["stud", 500], ["conc", 2400], ["air", 1]] as const) {
    run({ type: "save_catalog_entry", entry: { type: "material", id: `project.${id}`, name: id, color: "#999999", densityKgPerM3 } });
  }
  const set = (id: string, layers: readonly Record<string, unknown>[]) => run({ type: "save_catalog_entry", entry: { type: "material_layer_set", id: `project.${id}`, name: id, layers } });
  const board = { materialId: "project.board", thicknessMm: 16, function: "finish" };
  set("partition", [board, { materialId: "project.stud", thicknessMm: 92, function: "structure", studSpace: true }, board]);
  set("solid", [{ materialId: "project.conc", thicknessMm: 200, function: "structure" }]);
  set("sided", [board, { materialId: "project.conc", thicknessMm: 92, function: "structure" }, { materialId: "project.stud", thicknessMm: 16, function: "finish" }]);
  set("cavity", [board, { materialId: "project.air", thicknessMm: 92, function: "air_gap" }, board]);
  return {
    run,
    now: () => model,
    /** 10 x 3 m of wall: 30 m². */
    wall: (layers: string, thicknessMm = 124, id = "W") => run({ type: "create_element", elementId: id, kind: "wall", levelId: "L1", placement: { kind: "line", start: { x: 0, y: 0 }, end: { x: 10_000, y: 0 } }, size: { heightMm: 3000, thicknessMm }, values: { "material.layer_set": `project.${layers}` } }),
    /** 100 m² in plan. */
    slab: (values: Record<string, unknown>, rise?: number) => run({
      type: "create_element", elementId: "S", kind: "slab", levelId: "L1",
      placement: { kind: "area", outline: [{ x: 0, y: 0 }, { x: 10_000, y: 0 }, { x: 10_000, y: 10_000 }, { x: 0, y: 10_000 }], ...(rise ? { slope: { directionDeg: 0, rise } } : {}) },
      size: { thicknessMm: 200 }, values,
    }),
  };
}

/** What each read says of the same model, and whether it says something was left out. */
function reads(model: ModelState, factors: Factors) {
  const source = factorSource(factors);
  const live = designMetricsCarbon(model, source);
  if (live.state !== "estimated") throw new Error("expected an estimate");
  const options = compareDesignOptions(model, {
    options: [{ scenario: { id: "same", label: "Same", kind: "alternative" }, overrides: [] }], metrics: ["carbon"],
    carbon: { source: { id: "made-up", factors: Object.entries(factors).map(([materialId, [kgCo2ePerUnit, per]]) => ({ materialId, kgCo2ePerUnit, per, source: "Made up" })) } },
  }).baseline.carbon;
  const ids = Object.values(model.elements).filter((el) => el.kind === "wall" || el.kind === "slab").map((el) => el.id);
  const ledger = evaluateEmbodiedCarbonDelta({}, model.elements, [], { id: "x", label: "x", factors: [] }).compared
    ? evaluateEmbodiedCarbonDelta(model.elements, model.elements, ids, { id: "made-up", label: "Made up", factors: Object.entries(factors).map(([materialId, [a1a3KgCo2e, declaredUnit]]) => ({ id: materialId, materialId, a1a3KgCo2e, declaredUnit, source: "Made up" })) })
    : null;
  const site = evaluateSiteSummaryCarbon(model, {
    source: "Made up",
    factors: Object.fromEntries(Object.entries(factors).flatMap(([id, [kgCO2ePerUnit, declaredUnit]]) => (declaredUnit === "kg" || declaredUnit === "m2" || declaredUnit === "m3" ? [[id, { kgCO2ePerUnit, declaredUnit }]] : []))),
  });
  const metric = (kinds?: readonly string[]) => EMBODIED_CARBON_METRIC_READ.evaluate(model, { id: "c", read: "carbon.embodied", options: { source: { ...source, factors: source.factors() }, ...(kinds ? { kinds } : {}) } } as never, { id: "c", read: "carbon.embodied", label: "Carbon" });
  return {
    totals: { live: live.totalKgCo2e, options: options?.totalKgCo2e ?? 0, ledger: ledger?.compared ? ledger.toKgCo2e : 0, site: Math.round(site.totalKgCO2e * 1000) / 1000 },
    complete: { live: live.coverage === "complete", options: options?.coverage.status === "complete", ledger: ledger?.compared === true && ledger.coverage === "complete", site: (site.unfactoredMaterials ?? []).length === 0 && site.factoredLineCount === site.totalLineCount },
    live, metric,
  };
}
const all = <T>(v: T) => ({ live: v, options: v, ledger: v, site: v });

describe("one embodied carbon figure from every read", () => {
  it("a flat solid slab, the control", () => {
    const m = build();
    const r = reads(m.slab({ "material.layer_set": "project.solid" }), { "project.conc": [50, "m2"] });
    expect(r.totals).toEqual(all(5_000));
    expect(r.complete).toEqual(all(true));
  });

  it.each([
    // Board: 30 m² x 32 mm x 700 kg/m³ = 672 kg at 0.3.
    ["kg", { "project.board": [0.3, "kg"], "project.stud": [0.5, "kg"] }, 201.6, false],
    // Board: 0.96 m³ at 200.
    ["m3", { "project.board": [200, "m3"], "project.stud": [100, "m3"] }, 192, false],
    // By area the whole face of a framed layer counts: 60 m² at 2 and 30 m² at 3.
    ["m2", { "project.board": [2, "m2"], "project.stud": [3, "m2"] }, 210, true],
  ] as const)("a partition with stud space, factors per %s: the studs are not a solid 92 mm of wood", (_unit, factors, kg, complete) => {
    const r = reads(build().wall("partition"), factors);
    expect(r.totals).toEqual(all(kg));
    expect(r.complete).toEqual(all(complete));
    const [whole, walls] = [r.metric(), r.metric(["wall"])];
    expect([whole.state, walls.state]).toEqual(complete ? ["computed", "computed"] : ["not_available", "not_available"]);
    if (!complete) {
      expect(r.live.state === "estimated" && r.live.notEstimated).toEqual([expect.objectContaining({ what: "stud", elementCount: 1, reason: expect.stringContaining("stud space") })]);
    }
  });

  it("a sloped slab, factor per m2: the surface it covers, not its plan", () => {
    const surface = Math.round(100 * Math.sqrt(1.25) * 50 * 1000) / 1000;
    const layered = reads(build().slab({ "material.layer_set": "project.solid" }, 0.5), { "project.conc": [50, "m2"] });
    for (const kg of Object.values(layered.totals)) expect(kg).toBeCloseTo(surface, 1);
    // The same slab with a plain material: only the live total and the design value report read those.
    const plain = reads(build().slab({ "material.id": "project.conc" }, 0.5), { "project.conc": [50, "m2"] });
    expect(plain.totals.live).toBeCloseTo(surface, 1);
    expect(plain.totals.ledger).toBeCloseTo(surface, 1);
    expect(plain.metric(["slab"])).toMatchObject({ state: "computed" });
  });

  it("layers that don't add up to the wall, and a recess with no stated outside face: no volume is guessed", () => {
    const thick = reads(build().wall("sided", 300), { "project.board": [200, "m3"], "project.conc": [100, "m3"], "project.stud": [100, "m3"] });
    expect(thick.totals).toEqual(all(0));
    expect(thick.complete).toEqual(all(false));
    const m = build();
    m.wall("sided");
    m.run({ type: "set_wall_cut", wallId: "W", cutId: "r", cut: { kind: "recess", face: "left", fromMm: 1000, toMm: 2000, bottomMm: 500, topMm: 1500, depthMm: 20 } });
    const recessed = reads(m.now(), { "project.board": [200, "m3"], "project.conc": [100, "m3"], "project.stud": [100, "m3"] });
    expect(recessed.totals).toEqual(all(0));
    expect(recessed.complete).toEqual(all(false));
  });

  it("a membrane given no thickness counts by its area, and a layer never counts by the piece", () => {
    const m = build();
    m.run({ type: "save_catalog_entry", entry: { type: "material_layer_set", id: "project.wrapped", name: "wrapped", layers: [{ materialId: "project.board", thicknessMm: 0 }, { materialId: "project.conc", thicknessMm: 124 }] } });
    const model = m.wall("wrapped");
    const r = reads(model, { "project.board": [2, "m2"], "project.conc": [100, "m3"] });
    expect(r.totals).toEqual(all(432));
    expect(r.complete).toEqual(all(true));
    const piece = reads(model, { "project.board": [2, "m2"], "project.conc": [100, "ea"] });
    expect(piece.totals).toEqual(all(60));
    expect(piece.complete).toEqual(all(false));
  });

  it("an air gap is not a material, whatever factor its name has", () => {
    const r = reads(build().wall("cavity"), { "project.board": [2, "m2"], "project.air": [9, "m2"] });
    expect(r.totals).toEqual(all(120));
    expect(r.complete).toEqual(all(true));
  });

  it("a framed wall beside a solid one keeps the solid wall's figure, and follows an edit to the framing", () => {
    const m = build();
    m.wall("partition");
    m.slab({ "material.layer_set": "project.solid" });
    const factors: Factors = { "project.board": [0.3, "kg"], "project.stud": [0.5, "kg"], "project.conc": [0.1, "kg"] };
    expect(reads(m.now(), factors).totals).toEqual(all(5_001.6));
    // The live total is carried from edit to edit, so a changed layer set has to reach it: the 92 mm is now solid wood.
    m.run({ type: "save_catalog_entry", entry: { type: "material_layer_set", id: "project.partition", name: "partition", layers: [{ materialId: "project.board", thicknessMm: 16 }, { materialId: "project.stud", thicknessMm: 92, studSpace: false }, { materialId: "project.board", thicknessMm: 16 }] } });
    const r = reads(m.now(), factors);
    expect(r.totals).toEqual(all(5_691.6));
    expect(r.complete).toEqual(all(true));
  });
});
