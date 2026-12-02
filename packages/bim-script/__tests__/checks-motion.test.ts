/**
 * @jest-environment node
 *
 * A script reads motion findings: `types: ["motion"]` asks for a moving
 * part's travel clashes, and each finding carries `motion` (where in the
 * travel, the body, the depth, the sampling bound) in the full and the
 * compact report. Fails before: the clash types had no motion, so a script
 * could not ask for the rules and a compact report dropped the numbers.
 */
import { MeshCache } from "@permitzip/bim-geometry";
import { asElementId, DEFAULT_SETTINGS, elementsOfKind, exampleFoldingLeaves, ImportedBodyStore, isPartModel3, partMesh, planCommit, setImportedBodySource, setPartMeshProvider, withUpgradePolicy, type Command, type ModelState, type PartMeshProvider, type PartTypeDefinition } from "@permitzip/bim-kernel";
import { nodeManifoldEngine } from "../../bim-geometry/testing/node-manifold";
import { CLASH_TYPES, evaluateClashes, evaluateClashReport } from "../src/kit-checks";

/** How many times a body's convex pieces were asked for: stepping a travel asks for every moving body's. */
let piecesAsked = 0;
let counting: PartMeshProvider;
beforeAll(async () => {
  const cache = new MeshCache(await nodeManifoldEngine());
  counting = {
    get: (key, program) => cache.get(key, program),
    pieces: (key, program) => {
      piecesAsked += 1;
      return cache.pieces(key, program);
    },
  };
  setPartMeshProvider(counting);
});
afterAll(() => setPartMeshProvider(null));

const FT = 304.8;
const IN = 25.4;

/** Folding leaves lying flat at (20 ft, 20 ft) with a duct 600 mm to the side they fold toward: clear as they stand, in the way of the fold. */
function leavesAndDuct(partType = exampleFoldingLeaves()): ModelState {
  let model: ModelState = { modelId: "checks-motion", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  let seq = 0;
  const send = (command: Command): void => {
    seq += 1;
    const d = planCommit(model, [], { idempotencyKey: `checks-motion-${seq}-key`, baseRevision: model.revision, actor: { id: "agent:test", name: "Agent", kind: "agent" }, command });
    if (!d.ok) throw new Error(d.error.message);
    model = d.model;
  };
  send({ type: "create_level", levelId: "lvl-1", name: "Level 1", elevationMm: 0 });
  withUpgradePolicy(() => true, () => send({ type: "place_part", partId: "leaves-1", typeId: "folding-leaves", partType, levelId: "lvl-1", position: { x: 20 * FT, y: 20 * FT }, mark: "FP-1", values: { fold_q: 0 } }));
  send({ type: "route_run", idPrefix: "sa", levelId: "lvl-1", domain: "duct", size: { shape: "rect", width: 6 * IN, height: 4 * IN }, elevationMm: 3 * FT, system: { id: "sys-sa", kind: "supply_air", name: "Supply Air 1" }, points: [{ x: 19 * FT, y: 20 * FT + 600 }, { x: 29 * FT, y: 20 * FT + 600 }] });
  return model;
}

describe("checks: motion", () => {
  it("motion is a clash type, and asking for it returns only the motion rules, each with its numbers", () => {
    expect(CLASH_TYPES).toContain("motion");
    const model = leavesAndDuct();
    const found = evaluateClashes(model, { types: ["motion"] });
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((f) => f.rule.startsWith("clash-motion"))).toBe(true);
    const hit = found.find((f) => f.rule === "clash-motion");
    expect(hit?.elementIds).toContain("leaves-1");
    expect(hit?.motion).toMatchObject({ position: "travel", param: "fold_q", reportAs: "fold_deg" });
    expect(hit?.motion?.clashes.length).toBeGreaterThan(0);
    expect(hit?.motion?.missedMm).toBeGreaterThan(0);
    // Asking for the standing clashes leaves the travel out: flat, the duct is clear.
    expect(evaluateClashes(model, { types: ["hard"] })).toEqual([]);
  });

  it("a clash type left out isn't run at all: asking for standing clashes never steps a travel", () => {
    const model = leavesAndDuct();
    const motionRules = ["clash-motion", "clash-motion-near", "clash-motion-self", "clash-motion-untested"];
    // Warm, then count: the same request with the motion rules skipped outright, and as the clash type asks.
    evaluateClashes(model, { types: ["hard"], skipRules: motionRules });
    piecesAsked = 0;
    evaluateClashes(model, { types: ["hard"], skipRules: motionRules });
    const skipped = piecesAsked;
    piecesAsked = 0;
    expect(evaluateClashes(model, { types: ["hard"] })).toEqual([]);
    expect(piecesAsked).toBe(skipped);
    // Asked for, it does step the travel.
    piecesAsked = 0;
    expect(evaluateClashes(model, { types: ["motion"] }).length).toBeGreaterThan(0);
    expect(piecesAsked).toBeGreaterThan(skipped);
  });

  it("the default check steps a travel once, cold, and the motion rules reuse that run", () => {
    // A copy with fresh part types, so nothing is swept yet, and a count of each time the leaves' model is posed (read for its joints).
    const copy = JSON.parse(JSON.stringify(leavesAndDuct())) as ModelState;
    const type = copy.elements["folding-leaves"] as unknown as { definition: { model: object } };
    let posed = 0;
    type.definition.model = new Proxy(type.definition.model, {
      get: (target, key, receiver) => {
        if (key === "joints") posed += 1;
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    const defaults = ["hard", "self", "clearance", "dedicated_space", "ceiling"] as const;
    evaluateClashes(copy, { types: [...defaults] });
    const cold = posed;
    posed = 0;
    evaluateClashes(copy, { types: [...defaults, "motion"] });
    const again = posed;
    // Placed here, the leaves were swept when the write was checked: the default check and motion use that run.
    const leaves = exampleFoldingLeaves();
    let warm = 0;
    const model = leavesAndDuct({ ...leaves, model: new Proxy(leaves.model as object, { get: (target, key, receiver) => { if (key === "joints") warm += 1; return Reflect.get(target, key, receiver) as unknown; } }) as typeof leaves.model });
    const placed = warm;
    warm = 0;
    evaluateClashes(model, { types: [...defaults, "motion"] });
    // Fails before: a placed part's sweep was kept under the model's units and clearance asked without them, so it stepped all 181 states again.
    expect(cold).toBeGreaterThanOrEqual(181);
    expect(placed).toBeGreaterThanOrEqual(181);
    expect(again).toBeLessThan(cold / 10);
    expect(warm).toBeLessThan(placed / 10);
  });

  it("a clash type that can't run here is said in the report, never a clean zero", () => {
    const model = leavesAndDuct();
    setPartMeshProvider(null);
    let report;
    try {
      report = evaluateClashReport(model, { types: ["motion"], detail: "summary" });
    } finally {
      setPartMeshProvider(counting);
    }
    expect(report.total).toBe(0);
    expect(report.not_checked?.map((n) => n.rule).sort()).toEqual(["clash-motion", "clash-motion-near", "clash-motion-self", "clash-motion-untested"]);
    expect(report.not_checked?.[0]?.reason).toMatch(/geometry engine isn't loaded here/);
    expect(evaluateClashReport(model, { types: ["motion"], detail: "summary" }).by_rule["clash-motion"]).toBe(1);
  });

  it("a check of what a script touched answers for the parts placed from a part type it edited", () => {
    // The script changed the type, not the placed part: the clash the leaves' travel makes is still the type's to answer for.
    const model = leavesAndDuct();
    const touched = evaluateClashes(model, { types: ["motion"], scope: "touched" }, ["folding-leaves"]);
    expect(touched.find((f) => f.rule === "clash-motion")?.elementIds).toContain("leaves-1");
  });

  it("the compact report keeps a motion finding's numbers", () => {
    const report = evaluateClashReport(leavesAndDuct(), { types: ["motion"], detail: "compact" });
    expect(report.by_rule["clash-motion"]).toBe(1);
    const row = (report.findings ?? []).find((f) => f.rule === "clash-motion");
    expect(row && "motion" in row ? row.motion?.depthMm : undefined).toBeGreaterThan(25);
  });

  it.each([{ ruleset: "default" as const }, { skipRules: ["clash-motion"] }])("qualifies a requested hard-motion rule omitted by %p", (options) => {
    const model = leavesAndDuct();
    expect(evaluateClashReport(model, { types: ["motion"] }).by_rule["clash-motion"]).toBe(1);
    const report = evaluateClashReport(model, { types: ["motion"], minSeverity: "error", ...options });
    expect(report.total).toBe(0);
    expect(report.not_checked).toContainEqual(expect.objectContaining({ rule: "clash-motion", reason: expect.stringMatching(/ruleset|skipRules/) }));
  });

  it("reports the fine-only leaf as unchecked at medium detail", () => {
    const def = exampleFoldingLeaves();
    const m = def.model;
    if (!m || !isPartModel3(m)) throw new Error("schema 3");
    const fineOnly: PartTypeDefinition = { ...def, model: { ...m, closures: [], bodies: [m.bodies[0]!],
      features: m.features.filter((f) => f.id === "first_leaf").map((f) => ({ ...f, visibility: ["fine"] })),
      joints: [{ kind: "prismatic", id: "slide", name: "Slide", parent: "ground", child: "first", axis: { at: { x: 0, y: 0, z: 0 }, along: "y" }, value: { formula: "600 * fold_q" } }],
    } };
    expect(partMesh(fineOnly, { fold_q: 1 }, "fine").bounds.min[1]).toBe(600);
    expect(partMesh(fineOnly, { fold_q: 1 }, "medium").triangleCount).toBe(0);
    const report = evaluateClashReport(leavesAndDuct(fineOnly), { types: ["motion"], minSeverity: "error" });
    expect(report.total).toBe(0);
    expect(report.not_checked).toContainEqual(expect.objectContaining({ elements: expect.arrayContaining(["leaves-1"]), reason: expect.stringMatching(/medium detail/) }));
  });

  it("keeps simultaneous coverage at either participant's level in the structured report", () => {
    const def = exampleFoldingLeaves();
    const m = def.model;
    if (!m || !isPartModel3(m)) throw new Error("schema 3");
    const slide = (along: "x" | "y"): PartTypeDefinition => ({ ...def,
      typeValues: { ...def.typeValues, leaf_width: 100 },
      model: { ...m, closures: [], bodies: [m.bodies[0]!], features: m.features.filter((f) => f.id === "first_leaf"),
        joints: [{ kind: "prismatic", id: "slide", name: "Slide", parent: "ground", child: "first", axis: { at: { x: 0, y: 0, z: 0 }, along }, value: { formula: "2000 * fold_q" } }],
      },
    });
    const base = leavesAndDuct(slide("x"));
    const a = base.elements["leaves-1"];
    const type = base.elements["folding-leaves"];
    const level = base.elements["lvl-1"];
    if (a?.kind !== "part" || type?.kind !== "part_type" || level?.kind !== "level") throw new Error("missing fixture records");
    const roof = asElementId("roof");
    const roofType = asElementId("roof-slide");
    const roofPart = asElementId("roof-part");
    const model: ModelState = { ...base, elements: {
      [level.id]: level, [roof]: { ...level, id: roof, name: "Roof", elevationMm: 1000 },
      [type.id]: type, [roofType]: { ...type, id: roofType, definition: slide("y") },
      [a.id]: { ...a, position: { x: -1000, y: 0 } },
      [roofPart]: { ...a, id: roofPart, levelId: roof, typeId: roofType, position: { x: 0, y: -1000 }, offsetMm: -1000 },
    } };
    for (const ids of [undefined, ["roof-part"]]) {
      const report = evaluateClashReport(model, { level: "ROOF", ids, types: ["motion"], minSeverity: "error" });
      expect(report.total).toBe(0);
      expect(report.not_checked).toContainEqual(expect.objectContaining({ elements: ["leaves-1", "roof-part"], reason: expect.stringContaining("simultaneous travel") }));
    }
  });

  it("measures the Float32 overlap on a 0.0002 mm slide at 100 m", () => {
    const def = exampleFoldingLeaves();
    const m = def.model;
    if (!m || !isPartModel3(m)) throw new Error("schema 3");
    const slide: PartTypeDefinition = { ...def, positions: def.positions?.map((p) => p.sweep ? { ...p, sweep: { ...p.sweep, steps: 1 } } : p),
      model: { ...m, closures: [], bodies: [m.bodies[0]!], features: m.features.filter((f) => f.id === "first_leaf"),
        sketches: m.sketches.map((s) => s.id !== "first" ? s : { ...s,
          points: s.points.map((p) => ({ ...p, u: p.u === 0 ? 99900 : 100000 })),
          constraints: s.constraints.map((c) => c.kind === "fix" ? { ...c, u: c.u === 0 ? 99900 : 100000 } : c) }),
        joints: [{ kind: "prismatic", id: "slide", name: "Slide", parent: "ground", child: "first", axis: { at: { x: 0, y: 0, z: 0 }, along: "x" }, value: { formula: "0.0041 + 0.0002 * fold_q" } }],
      },
    };
    const base = leavesAndDuct(slide);
    const ductX = 20 * FT + 100000.006 + 50;
    const elements = Object.fromEntries(Object.entries(base.elements).map(([id, el]) => [id, el.kind === "run_segment" ? { ...el, size: { shape: "rect" as const, width: 100, height: 100 }, start: { ...el.start, x: ductX, y: 20 * FT - 200 }, end: { ...el.end, x: ductX, y: 20 * FT + 200 } } : el]));
    const model = { ...base, elements };
    const zero = { toleranceIn: 0, softClearanceIn: 0, structureClearanceIn: 0 } as const;
    const parked = elements["leaves-1"];
    if (parked?.kind !== "part") throw new Error("missing leaf");
    const midpoint = { ...model, elements: { ...elements, "leaves-1": { ...parked, values: { fold_q: 0.5 } } } };
    expect(evaluateClashReport(midpoint, { ...zero, types: ["hard"] }).by_rule["clash-hard"]).toBe(1);
    expect(evaluateClashReport(model, { ...zero, types: ["motion"] }).by_rule["clash-motion"]).toBe(1);
  });

  it("a check around an obstacle never reads clear for a travel that can't be vouched for, whatever the filters (Astra r3 new 9)", () => {
    // 360 q (1 - q) in one step: both tested states are flat, half way the pivot is at 90° and the leaves cross a duct 1000 mm
    // off. The tested box never reaches the duct.
    const leaves = exampleFoldingLeaves();
    const model3 = leaves.model;
    if (!model3 || !isPartModel3(model3)) throw new Error("schema 3");
    const back: PartTypeDefinition = {
      ...leaves,
      positions: leaves.positions?.map((p) => (p.sweep ? { ...p, sweep: { ...p.sweep, steps: 1 } } : p)),
      model: { ...model3, closures: [], joints: model3.joints.map((j) => (j.kind !== "revolute" ? j : j.id === "pivot" ? { kind: "revolute" as const, id: j.id, name: j.name, parent: j.parent, child: j.child, axis: j.axis, value: { formula: "360 * fold_q * (1 - fold_q)" } } : { ...j, value: 0 })) },
    };
    let model = leavesAndDuct(back);
    const duct = elementsOfKind(model.elements, "run_segment").map((el) => el.id);
    expect(duct.length).toBeGreaterThan(0);
    // The duct moved out to 1000 mm, where only the untested half of the travel reaches.
    model = { ...model, elements: Object.fromEntries(Object.entries(model.elements).map(([id, el]) => [id, el.kind === "run_segment" ? { ...el, start: { ...el.start, y: 20 * FT + 1000 }, end: { ...el.end, y: 20 * FT + 1000 } } : el])) };
    const touched = evaluateClashReport(model, { types: ["motion"], scope: "touched", detail: "summary" }, duct);
    expect(touched.not_checked?.some((n) => n.rule === "clash-motion-untested" && n.elements?.includes("leaves-1"))).toBe(true);
    const all = evaluateClashReport(model, { types: ["motion"], minSeverity: "error" });
    expect(all.not_checked).toContainEqual(expect.objectContaining({ elements: expect.arrayContaining(["leaves-1", duct[0]]) }));
    // An error-only report keeps it too: what wasn't checked isn't a finding a severity filter drops.
    const errors = evaluateClashReport(model, { types: ["motion"], scope: "touched", minSeverity: "error", detail: "summary" }, duct);
    expect(errors.total).toBe(0);
    expect(errors.not_checked?.some((n) => n.rule === "clash-motion-untested")).toBe(true);
    // The findings list a script reads carries it as well, still an array.
    const list = evaluateClashes(model, { types: ["motion"], scope: "touched", minSeverity: "error" }, duct);
    expect(Array.isArray(list)).toBe(true);
    expect(list.not_checked?.some((n) => n.rule === "clash-motion-untested")).toBe(true);
    // 20 m off, the duct is past anything the leaves' rigid links can reach from the pivot, whatever the pivot does
    // between tested states (triage item 9): nothing is said of the leaves there.
    const far = { ...model, elements: Object.fromEntries(Object.entries(model.elements).map(([id, el]) => [id, el.kind === "run_segment" ? { ...el, start: { ...el.start, y: 20 * FT + 20_000 }, end: { ...el.end, y: 20 * FT + 20_000 } } : el])) };
    const away = evaluateClashReport(far, { types: ["motion"], scope: "touched", detail: "summary" }, duct);
    expect(away.not_checked?.some((n) => n.elements?.includes("leaves-1")) ?? false).toBe(false);
    expect(away.total).toBe(0);
  });

  it("serializes an error-only uncertified slide with its coverage", () => {
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const slide: PartTypeDefinition = { ...def, model: { ...def.model, closures: [], joints: def.model.joints.map((j) => ({
      kind: "prismatic", id: j.id, name: j.name, parent: j.parent, child: j.child,
      axis: { at: { x: 0, y: 0, z: 0 }, along: "y" }, value: j.id === "pivot" ? { formula: "abs(fold_q)" } : 0,
    })) } };
    const list = evaluateClashes(leavesAndDuct(slide), { minSeverity: "error", types: ["motion"] });
    expect(list).toHaveLength(0);
    expect(JSON.parse(JSON.stringify(list))).toMatchObject({ detail: "full", findings: [], not_checked: expect.arrayContaining([expect.objectContaining({ elements: ["leaves-1"] })]) });
    expect(JSON.parse(JSON.stringify(list.slice().map((f) => f.rule)))).toMatchObject({ total: 0, findings: [], not_checked: list.not_checked });
  });

  it("reports disabled motion coverage even when transformed findings are empty", () => {
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const slide: PartTypeDefinition = { ...def,
      positions: def.positions?.map((p) => p.sweep ? { ...p, sweep: { ...p.sweep, steps: 1 } } : p),
      model: { ...def.model, closures: [], joints: def.model.joints.map((j) => ({ kind: "prismatic", id: j.id,
        name: j.name, parent: j.parent, child: j.child, axis: { at: { x: 0, y: 0, z: 0 }, along: "y" }, value: j.id === "pivot" ? { formula: "2000 * fold_q" } : 0 })) },
    };
    const model = leavesAndDuct(slide);
    const spec = { minSeverity: "error", types: ["motion"], detail: "full" } as const;
    const enabled = evaluateClashReport(model, spec);
    expect(enabled.total).toBe(0);
    expect(enabled.not_checked?.some((n) => n.elements?.includes("leaves-1"))).toBe(true);
    const disabled = evaluateClashReport(model, { ...spec, skipRules: ["clash-motion-untested"] });
    const shown = disabled.findings?.slice().map((f) => f.rule);
    const payload = JSON.parse(JSON.stringify({ ...disabled, findings: shown }));
    expect(payload).toMatchObject({ total: 0, findings: [], not_checked: [
      { rule: "clash-motion-untested", reason: expect.stringMatching(/disabled/) },
    ] });
    expect(evaluateClashReport(model, { types: ["hard"], skipRules: ["clash-motion-untested"] })).not.toHaveProperty("not_checked");
  });
  it("a mover whose body isn't loaded is never an unqualified zero under an error-only filter (Astra r3 new 9)", () => {
    setImportedBodySource(new ImportedBodyStore());
    try {
      const leaves = exampleFoldingLeaves();
      const model3 = leaves.model;
      if (!model3 || !isPartModel3(model3)) throw new Error("schema 3");
      const ref = { fileId: "file-1", format: "gltf" as const, contentHash: "sha256:handle-script", mmPerUnit: 1 };
      const handled: PartTypeDefinition = { ...leaves, model: { ...model3, features: [...model3.features, { kind: "imported" as const, id: "handle", name: "Handle", operation: "join" as const, body: ref, at: { x: 1500, y: 0, z: 100 } }], bodies: model3.bodies.map((b) => (b.id === "second" ? { ...b, features: [...b.features, "handle"] } : b)) } };
      const report = evaluateClashReport(leavesAndDuct(handled), { types: ["motion"], minSeverity: "error", detail: "summary" });
      const list = evaluateClashes(leavesAndDuct(handled), { types: ["motion"], minSeverity: "error" });
      expect(list).toHaveLength(0);
      expect(JSON.parse(JSON.stringify(list))).toMatchObject({ total: 0, findings: [], not_checked: report.not_checked });
      expect(report.total).toBe(0);
      expect(report.not_checked?.find((n) => n.rule === "clash-motion-untested")?.reason).toMatch(/isn't loaded/);
    } finally {
      setImportedBodySource(null);
    }
  });
});
