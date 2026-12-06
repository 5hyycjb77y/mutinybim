/** @jest-environment node */
import { MeshCache } from "@permitzip/bim-geometry";
import { exampleFoldingLeaves, partClearances, partMesh, partSweep, partTypeIssues, setPartMeshProvider, withUpgradePolicy, type Dim, type PartJoint, type PartModel3, type PartTypeDefinition } from "@permitzip/bim-kernel";
import { nodeManifoldEngine } from "../../bim-geometry/testing/node-manifold";
import { rect, resolved } from "../../bim-kernel/__tests__/part-mechanism-fixtures";
import { blockFinding, LintEngine, lintEdit } from "../src";
import { clearanceRules } from "../src/rules/packs/spatial";
import { config, FT, Model, rulesFired, SUPPLY } from "./fixtures";

const origin = { x: 0, y: 0, z: 0 };
const sweep = { param: "q", from: 0, to: 1, steps: 1 };
const block = (end: Dim = 100) => ({
  kind: "extrude" as const, id: "solid", name: "Solid", operation: "join" as const, profile: "outline", start: 0, end,
});
const slide = (value: Dim) => ({
  kind: "prismatic" as const, id: "slide", name: "Slide", parent: "ground", child: "block",
  axis: { at: origin, along: "y" as const }, value, limits: { min: 0, max: 400 },
});

function part(overrides: Partial<PartModel3> = {}): PartTypeDefinition {
  return {
    ...exampleFoldingLeaves(), familyName: "Block", typeName: "100 x 40", typeParams: [], typeValues: {},
    instanceParams: [{ name: "q", label: "Travel", kind: "number", min: 0, max: 1, default: 0 }],
    positions: [
      { id: "parked", name: "Parked", role: "closed", values: { q: 0 }, envelopes: [] },
      { id: "travel", name: "Block travel", role: "travel", sweep, envelopes: [] },
    ],
    model: {
      schema: 3, id: "block_model", referencePlanes: [], sketches: [rect("foot", "base", 0, 0, 100, 40)],
      profiles: [{ id: "outline", name: "Outline", sketch: "foot", outer: { edges: ["foot_rect"] } }],
      features: [block()], bodies: [{ id: "block", name: "Block", features: ["solid"] }],
      joints: [slide({ param: "q", scale: 10 })], closures: [], symbols: [], types: [], planDisplay: "model", ...overrides,
    },
  };
}

async function meshHost() {
  setPartMeshProvider(new MeshCache(await nodeManifoldEngine()));
}
afterEach(() => setPartMeshProvider(null));

function placed(def: PartTypeDefinition, q: number, transform: { mount?: "on_side"; rotationDeg?: number } = {}) {
  const m = new Model();
  withUpgradePolicy(() => true, () => m.ok({
    type: "place_part", partId: "b", typeId: "t", levelId: "lvl-1", partType: def,
    position: { x: 0, y: 0 }, mark: "B", ...transform, values: { q },
  }));
  return m;
}

function straightPath(dx: number, dz = 1000) {
  return part({
    referencePlanes: [{ id: "xz", name: "XZ", axis: "y", offset: 0 }],
    sketches: [rect("foot", "base", 0, 0, 100, 40), {
      id: "path", name: "Path", plane: "xz", points: [{ id: "a", u: 0, v: 0 }, { id: "b", u: dx, v: dz }],
      entities: [{ kind: "line", id: "edge", a: "a", b: "b" }], constraints: [],
    }],
    features: [{ kind: "sweep", id: "solid", name: "Solid", operation: "join", profile: "outline", path: { sketch: "path", edges: ["edge"] } }],
  });
}

it.each([[0, 1000], [40, 1000], [40, -1000]])("encloses the emitted extrusion for a path to (%i, %i)", async (dx, dz) => {
  const def = straightPath(dx, dz);
  expect(partTypeIssues(def)).toEqual([]);
  const analytic = partSweep(def, {}, sweep);
  await meshHost();
  const represented = partSweep(def, {}, sweep);
  const mesh = partMesh(def, { q: 0.5 });
  for (const run of [analytic, represented]) {
    if ("refusedAt" in run) throw Error(run.why);
    expect(run.uncertified).toBeUndefined();
    expect(run.bounds.min[2]).toBeLessThanOrEqual(mesh.bounds.min[2]);
    expect(run.bounds.max[2]).toBeGreaterThanOrEqual(mesh.bounds.max[2]);
  }
});

it("encloses a fixed oblique rail in the finite reach of an uncertain slider", async () => {
  const def = straightPath(40);
  const model = def.model;
  if (!model || !("schema" in model) || model.schema !== 3) throw Error("expected a mechanism");
  const railAndTab = part({
    ...model, features: [...model.features, { ...block(), id: "tab" }],
    bodies: [{ id: "block", name: "Tab", features: ["tab"] }],
    joints: [{ ...slide({ formula: "4 * q * (1 - q)" }), limits: { min: 0, max: 1 } }],
  });
  expect(partTypeIssues(railAndTab)).toEqual([]);
  const analytic = partSweep(railAndTab, {}, sweep);
  await meshHost();
  const represented = partSweep(railAndTab, {}, sweep);
  const top = partMesh(railAndTab, { q: 0.5 }).bounds.max[2];
  for (const run of [analytic, represented]) {
    if ("refusedAt" in run) throw Error(run.why);
    expect(run.uncertified).toBeDefined();
    expect(run.reach?.max[2]).toBeGreaterThanOrEqual(top);
  }
});

it.each([false, true])("keeps the tested poses without promising a bound on changing solids (provider %s)", async (provider) => {
  if (provider) await meshHost();
  const linear = { ...part({ joints: [], features: [block({ formula: "100 + 80 * q" })] }), positions: [] };
  const nonlinear = { ...part({ joints: [], features: [block({ formula: "100 + 80 * q * (1 - q)" })] }), positions: [] };
  const nonlinearSlide = { ...part({
    joints: [{ ...slide({ formula: "4 * q * (1 - q)" }), limits: { min: 0, max: 1 } }],
    features: [block({ formula: "100 + 4000 * q * (1 - q)" })],
  }), positions: [] };
  for (const def of [linear, nonlinear, nonlinearSlide]) {
    expect(partTypeIssues(def)).toEqual([]);
    const run = partSweep(def, {}, sweep);
    if ("refusedAt" in run) throw Error(run.why);
    expect(run.states.map((state) => state.value)).toEqual([0, 1]);
    expect(run.uncertified).toMatch(/changes a body's drawn shape/);
    expect(run.reach).toBeUndefined();
    const mid = resolved(def, { q: 0.5 }).featureBounds[0]!.max[2];
    expect(mid).toBeGreaterThan(100);
    if (def !== linear) expect(run.bounds.max[2]).toBeLessThan(mid);
  }
});

function moving(joint: PartJoint = slide({ formula: "1600 * q * (1 - q)" }), steps = 1) {
  const def = part({ joints: [joint] });
  return { ...def, positions: def.positions?.map((p) => p.sweep ? { ...p, sweep: { ...p.sweep, steps } } : p) };
}

function probe(m: Model, y: number, x: readonly [number, number] = [-100, 200]) {
  m.duct("probe", SUPPLY, [[x[0] / FT, y / FT], [x[1] / FT, y / FT]], 50 / FT, { shape: "rect", width: 30, height: 30 });
  return rulesFired(m.head, [], { tolerance_in: 0 });
}

const clearance = (messages: ReturnType<typeof rulesFired>) => messages.get("clearance-intrusion") ?? [];

describe.each([false, true])("swept clearance (provider %s)", (provider) => {
  beforeEach(async () => { if (provider) await meshHost(); });

  it("reports possible contact outside the tested box using proven reach", () => {
    const m = placed(moving(), 0);
    const el = m.head.elements.b;
    if (el?.kind !== "part") throw Error("expected a placed part");
    const zone = partClearances(m.head, el).find((z) => z.id === "travel.swept");
    expect(zone?.max[1]).toBeCloseTo(40, 4);
    expect(zone?.reach?.max[1]).toBeGreaterThan(420);
    const messages = probe(m, 420);
    expect(clearance(messages)).toEqual([expect.stringMatching(/possible contact during uncertified travel/i)]);
    expect(messages.get("clash-hard") ?? []).toEqual([]);
  });

  it("reports a witnessed midpoint hit and qualifies the rest of the uncertified travel", () => {
    const messages = probe(placed(moving(undefined, 2), 0), 420);
    expect(clearance(messages)).toEqual([expect.stringMatching(/tested pose q = 0\.5.*uncertified.*into B's block travel/i)]);
    expect(messages.get("clash-hard") ?? []).toEqual([]);
    if (provider) expect(probe(placed(moving(), 0.5), 420).get("clash-hard")?.length).toBeGreaterThan(0);
  });

  it("reports a witnessed endpoint hit as belonging to a tested pose", () => {
    const hits = clearance(probe(placed(moving(), 0), 20));
    expect(hits).toEqual([expect.stringMatching(/tested pose q = 0.*uncertified.*into B's block travel/i)]);
  });

  it("keeps a tested box hit possible when the duct passes between two solids", () => {
    const def = moving();
    const model = def.model;
    if (!model || !("schema" in model) || model.schema !== 3) throw Error("expected a mechanism");
    const gap = part({
      ...model,
      sketches: [...model.sketches, rect("other", "base", 300, 0, 400, 40)],
      profiles: [...model.profiles, { id: "other", name: "Other", sketch: "other", outer: { edges: ["other_rect"] } }],
      features: [...model.features, { ...block(), id: "other", profile: "other" }],
    });
    const hits = clearance(probe(placed(gap, 0), 20, [115, 285]));
    expect(hits).toEqual([expect.stringMatching(/possible contact during uncertified travel/i)]);
  });

  it("treats an overlap with a certified enclosure's sampling padding as possible", () => {
    const def = moving(slide({ param: "q", scale: 10 }));
    const result = partSweep(def, {}, sweep);
    if ("refusedAt" in result) throw Error(result.why);
    expect(result.uncertified).toBeUndefined();
    expect(result.bounds.max[1]).toBeGreaterThan(52);
    expect(clearance(probe(placed(def, 0), 67))).toEqual([expect.stringMatching(/possible contact during travel/i)]);
  });

  it("is clear beyond the certified enclosure and beyond proven reach", () => {
    expect(clearance(probe(placed(moving(slide({ param: "q", scale: 10 })), 0), 420))).toEqual([]);
    expect(clearance(probe(placed(moving(), 0), 900))).toEqual([]);
  });

  it("reports incomplete coverage when no finite reach is proved and there are no candidates", () => {
    const joint = slide({ formula: "1600 * q * (1 - q)" });
    const def = moving({ ...joint, axis: { ...joint.axis, at: { ...origin, x: { param: "q" } } } });
    const hits = clearance(probe(placed(def, 0), 900));
    expect(hits).toEqual([expect.stringMatching(/incomplete clearance coverage.*no proven travel reach/i)]);
  });

  it("mounts and rotates the proven reach along with the tested box", () => {
    const mounted = () => placed(moving(), 0, { mount: "on_side", rotationDeg: 180 });
    expect(clearance(probe(mounted(), -420, [-200, 100]))).toEqual([expect.stringMatching(/possible contact/i)]);
    expect(clearance(probe(mounted(), 900, [-200, 100]))).toEqual([]);
  });
});


const distantSlide = (value: Dim) => ({ ...slide(value), limits: { min: 0, max: 4000 } });
const distantProbe = (m: Model, y: number) => m.duct("distant", SUPPLY, [[-100 / FT, y / FT], [200 / FT, y / FT]], 50 / FT, { shape: "rect", width: 30, height: 30 });
const editClearances = (m: Model, engine: LintEngine, apply: () => string[]) => {
  const before = m.head;
  const changedIds = apply();
  expect(changedIds).not.toContain("b");
  const block = lintEdit(engine, { before, after: m.head, changedIds, options: { config: config() } });
  expect(block.status).toBe("ok");
  return { ...block, new: block.new.filter((f) => f.rule === "clearance-intrusion"), resolved: block.resolved.filter((id) => id.startsWith("clearance-intrusion:")) };
};
const fullClearances = (engine: LintEngine) => engine.check({ config: config() }).filter((f) => f.rule === "clearance-intrusion");

describe.each([false, true])("distant obstacle edits (provider %s)", (provider) => {
  beforeEach(async () => { if (provider) await meshHost(); });

  it.each([
    ["certified", { param: "q", scale: 4000 }, /tested pose q = 1.*1 3\/16" into B's block travel/i],
    ["nonlinear", { formula: "16000 * q * (1 - q)" }, /possible contact during uncertified travel/i],
  ] as const)("adds a distant obstacle the %s sweep reaches", (motion, value, expectedMessage) => {
    const def = moving(distantSlide(value));
    const m = placed(def, 0);
    const engine = new LintEngine();
    engine.build(m.head);
    const added = editClearances(m, engine, () => distantProbe(m, 4020));
    const full = fullClearances(engine);
    expect(full.map((f) => f.message)).toEqual([expect.stringMatching(expectedMessage)]);
    expect(added.new).toEqual(full.map(blockFinding));

    if (motion === "nonlinear") {
      const midpoint = placed(def, 0.5);
      distantProbe(midpoint, 4020);
      const atMidpoint = new LintEngine();
      atMidpoint.build(midpoint.head);
      expect(atMidpoint.check({ config: config() }).some((f) => f.rule === "clash-hard" && f.elementIds.includes("b"))).toBe(true);
    }
  });

  it("finds and resolves the same swept contact when a distant obstacle moves or is deleted", () => {
    const m = placed(moving(distantSlide({ param: "q", scale: 4000 })), 0);
    const [duct] = distantProbe(m, 9000).filter((id) => m.head.elements[id]?.kind === "run_segment");
    if (!duct) throw Error("expected a duct segment");
    const engine = new LintEngine();
    engine.build(m.head);
    expect(fullClearances(engine)).toEqual([]);
    const move = (dy: number) => editClearances(m, engine, () => m.ok({ type: "move_elements", ids: [duct], delta: { x: 0, y: dy } }));
    const movedIn = move(-4980);
    const hit = fullClearances(engine);
    expect(hit).toHaveLength(1);
    expect(movedIn.new).toEqual(hit.map(blockFinding));
    const movedOut = move(4980);
    expect(movedOut.new).toEqual([]);
    expect(movedOut.resolved).toEqual(hit.map((f) => f.id));
    expect(fullClearances(engine)).toEqual([]);
    expect(move(-4980).new).toEqual(hit.map(blockFinding));
    const deleted = editClearances(m, engine, () => m.ok({ type: "delete_elements", ids: [duct], policy: "refuse" }));
    expect(deleted.resolved).toEqual(hit.map((f) => f.id));
    expect(fullClearances(engine)).toEqual([]);
  });

  it("stays clear beyond proven reach", () => {
    const m = placed(moving(distantSlide({ formula: "16000 * q * (1 - q)" })), 0);
    const engine = new LintEngine();
    engine.build(m.head);
    const control = editClearances(m, engine, () => distantProbe(m, 9000));
    expect(fullClearances(engine)).toEqual([]);
    expect(control.new).toEqual([]);
    expect(control.reason).toBeUndefined();
  });

  it("reports incomplete coverage when no proven reach can exclude a distant obstacle", () => {
    const joint = distantSlide({ formula: "16000 * q * (1 - q)" });
    const m = placed(moving({ ...joint, axis: { ...joint.axis, at: { ...origin, x: { param: "q" } } } }), 0);
    const engine = new LintEngine();
    engine.build(m.head);
    const [coverage] = fullClearances(engine);
    expect(coverage?.message).toMatch(/Incomplete clearance coverage.*No proven travel reach/);
    const added = editClearances(m, engine, () => distantProbe(m, 9000));
    expect(added.new).toEqual([]);
    expect(added.resolved).toEqual([]);
    expect(added.reason).toBe(coverage?.message);
  });
});

it("keeps the existing authored static-clearance finding in the edit delta", () => {
  const m = placed({
    ...part({ joints: [] }), positions: [],
    clearances: [{ id: "service", name: "Service access", purpose: "service_access", face: "left", depth: 200 }],
  }, 0);
  const engine = new LintEngine();
  engine.build(m.head);
  const added = editClearances(m, engine, () => distantProbe(m, 100));
  const full = fullClearances(engine);
  expect(full.map((f) => f.message)).toEqual([expect.stringMatching(/into B's service access/i)]);
  expect(added.new).toEqual(full.map(blockFinding));
  expect(added.reason).toBeUndefined();
});

// Incremental lint must give the same clearance findings as full lint for each edit below, or say in `reason` that
// coverage is incomplete. These are the review rounds' red cases (the type-edit probe and the P11 audit's H1, H2a,
// H2b and L1), with their controls. None of these fixtures has a travel without proven reach, so `reason` stays empty.
const coldClearances = (head: Model["head"]) => {
  const cold = new LintEngine();
  cold.build(head);
  return fullClearances(cold);
};
const editDelta = (m: Model, engine: LintEngine, apply: () => string[]) => {
  const before = m.head;
  const changedIds = apply();
  const edit = lintEdit(engine, { before, after: m.head, changedIds, options: { config: config() }, budgetMs: 10_000 });
  expect(edit.status).toBe("ok");
  return { ...edit, new: edit.new.filter((f) => f.rule === "clearance-intrusion"), resolved: edit.resolved.filter((id) => id.startsWith("clearance-intrusion:")) };
};
const saveType = (m: Model, typeId: string, definition: PartTypeDefinition) =>
  withUpgradePolicy(() => true, () => m.ok({ type: "save_part_types", types: [{ typeId, definition }] }));

describe.each([false, true])("part type edits (provider %s)", (provider) => {
  beforeEach(async () => { if (provider) await meshHost(); });
  const travel = (scale: number) => moving(distantSlide({ param: "q", scale }));

  it("a type edit that lengthens travel into a standing distant obstacle", () => {
    const m = placed(travel(2000), 0);
    distantProbe(m, 4020);
    const engine = new LintEngine();
    engine.build(m.head);
    expect(fullClearances(engine)).toEqual([]);
    const edit = editDelta(m, engine, () => saveType(m, "t", travel(4000)));
    const full = coldClearances(m.head);
    expect(full.map((f) => f.message)).toEqual([expect.stringMatching(/tested pose q = 1.*1 3\/16" into B's block travel/i)]);
    expect(edit.reason).toBeUndefined();
    expect(edit.new).toEqual(full.map(blockFinding));
    expect(edit.resolved).toEqual([]);
  });

  it("a type edit that leaves travel unchanged stays quiet", () => {
    const m = placed(travel(4000), 0);
    distantProbe(m, 4020);
    const engine = new LintEngine();
    engine.build(m.head);
    const standing = fullClearances(engine);
    expect(standing).toHaveLength(1);
    const edit = editDelta(m, engine, () => saveType(m, "t", { ...travel(4000), typeName: "100 x 40 renamed" }));
    expect(coldClearances(m.head).map((f) => f.id)).toEqual(standing.map((f) => f.id));
    expect(edit.new).toEqual([]);
    expect(edit.resolved).toEqual([]);
    expect(edit.reason).toBeUndefined();
  });

  it("a type edit that shortens travel away from an obstacle resolves its finding", () => {
    const m = placed(travel(4000), 0);
    distantProbe(m, 4020);
    const engine = new LintEngine();
    engine.build(m.head);
    const standing = fullClearances(engine);
    expect(standing).toHaveLength(1);
    const edit = editDelta(m, engine, () => saveType(m, "t", travel(2000)));
    expect(coldClearances(m.head)).toEqual([]);
    expect(edit.new).toEqual([]);
    expect(edit.resolved).toEqual(standing.map((f) => f.id));
    expect(edit.reason).toBeUndefined();
  });
});

const longStatic = (depth = 5000): PartTypeDefinition => ({
  ...part({ joints: [] }), positions: [],
  clearances: [{ id: "service", name: "Service access", purpose: "service_access", face: "left", depth }],
});

// P11 H1: an obstacle added to, moved into or out of, or deleted from a static or authored zone far from its owner.
describe.each([false, true])("distant static clearances (provider %s)", (provider) => {
  beforeEach(async () => { if (provider) await meshHost(); });

  it("reports an added obstacle in a distant static zone", () => {
    const m = placed(longStatic(), 0);
    const engine = new LintEngine();
    engine.build(m.head);
    expect(coldClearances(m.head)).toEqual([]);
    const edit = editDelta(m, engine, () => distantProbe(m, 4020));
    const full = coldClearances(m.head);
    expect(full.map((f) => f.message)).toEqual([expect.stringMatching(/into B's service access/i)]);
    expect(edit.reason).toBeUndefined();
    expect(edit.new).toEqual(full.map(blockFinding));
  });

  it.each(["in", "out", "delete"] as const)("reports the %s delta", (action) => {
    const m = placed(longStatic(), 0);
    const [duct] = distantProbe(m, action === "in" ? 9000 : 4020).filter((id) => m.head.elements[id]?.kind === "run_segment");
    if (!duct) throw Error("expected a duct segment");
    const engine = new LintEngine();
    engine.build(m.head);
    const beforeFull = coldClearances(m.head);
    expect(beforeFull).toHaveLength(action === "in" ? 0 : 1);
    const edit = editDelta(m, engine, () => action === "delete"
      ? m.ok({ type: "delete_elements", ids: [duct], policy: "refuse" })
      : m.ok({ type: "move_elements", ids: [duct], delta: { x: 0, y: action === "in" ? -4980 : 4980 } }));
    const afterFull = coldClearances(m.head);
    expect(afterFull).toHaveLength(action === "in" ? 1 : 0);
    expect(edit.reason).toBeUndefined();
    expect(edit.new).toEqual(action === "in" ? afterFull.map(blockFinding) : []);
    expect(edit.resolved).toEqual(action === "in" ? [] : beforeFull.map((f) => f.id).sort());
  });

  it("also checks an authored travel envelope without an analytic sweep", () => {
    const def: PartTypeDefinition = {
      ...part({ joints: [] }), clearances: [],
      positions: [
        { id: "parked", name: "Parked", role: "closed", envelopes: [] },
        { id: "travel", name: "Authored travel", role: "travel", envelopes: [{ id: "service", name: "Authored envelope", purpose: "keep_out", face: "left", depth: 5000 }] },
      ],
    };
    const m = placed(def, 0);
    const engine = new LintEngine();
    engine.build(m.head);
    const edit = editDelta(m, engine, () => distantProbe(m, 4020));
    const full = coldClearances(m.head);
    expect(full.map((f) => f.message)).toEqual([expect.stringMatching(/into B's authored envelope/i)]);
    expect(edit.reason).toBeUndefined();
    expect(edit.new).toEqual(full.map(blockFinding));
  });

  it("stays quiet for an obstacle beyond the zone", () => {
    const m = placed(longStatic(), 0);
    const engine = new LintEngine();
    engine.build(m.head);
    const edit = editDelta(m, engine, () => distantProbe(m, 9000));
    expect(coldClearances(m.head)).toEqual([]);
    expect(edit.new).toEqual([]);
    expect(edit.reason).toBeUndefined();
  });
});

// P11 H2a: a type edit grows or shrinks a static zone over a standing obstacle.
describe.each([false, true])("static zone type edits (provider %s)", (provider) => {
  beforeEach(async () => { if (provider) await meshHost(); });

  it.each([true, false])("static type zone grows=%s", (grow) => {
    const m = placed(longStatic(grow ? 200 : 5000), 0);
    distantProbe(m, 4020);
    const engine = new LintEngine();
    engine.build(m.head);
    const beforeFull = coldClearances(m.head);
    expect(beforeFull).toHaveLength(grow ? 0 : 1);
    const edit = editDelta(m, engine, () => saveType(m, "t", longStatic(grow ? 5000 : 200)));
    const afterFull = coldClearances(m.head);
    expect(afterFull).toHaveLength(grow ? 1 : 0);
    expect(edit.reason).toBeUndefined();
    expect(edit.new).toEqual(grow ? afterFull.map(blockFinding) : []);
    expect(edit.resolved).toEqual(grow ? [] : beforeFull.map((f) => f.id).sort());
  });
});

// P11 H2b: the edited type is the obstacle's; its body moves into another part's travel.
describe.each([false, true])("obstacle type edits (provider %s)", (provider) => {
  beforeEach(async () => { if (provider) await meshHost(); });

  it("type geometry can intrude into an unrelated part's travel", () => {
    const m = placed(moving(distantSlide({ param: "q", scale: 4000 })), 0);
    const obstacleType = (minY: number): PartTypeDefinition => ({
      ...part({ joints: [], sketches: [rect("foot", "base", 0, minY, 100, 40)] }),
      positions: [], clearances: [], familyName: "Obstacle", typeName: "Probe",
    });
    expect(partTypeIssues(obstacleType(0))).toEqual([]);
    expect(partTypeIssues(obstacleType(-5000))).toEqual([]);
    withUpgradePolicy(() => true, () => m.ok({ type: "place_part", partId: "c", typeId: "u", levelId: "lvl-1", partType: obstacleType(0), position: { x: 0, y: 9000 }, mark: "C", values: { q: 0 } }));
    const engine = new LintEngine();
    engine.build(m.head);
    expect(coldClearances(m.head)).toEqual([]);
    const edit = editDelta(m, engine, () => {
      const ids = saveType(m, "u", obstacleType(-5000));
      expect(ids).toEqual(["u"]);
      return ids;
    });
    const full = coldClearances(m.head);
    expect(full).toHaveLength(1);
    expect(full[0]?.elementIds).toEqual(["b", "c"]);
    expect(full[0]?.message).toMatch(/possible contact during travel/i);
    expect(edit.reason).toBeUndefined();
    expect(edit.new).toEqual(full.map(blockFinding));
  });
});

// P11 L1: a remote owner's finding carries the same severity override as in full lint.
it("uses the same severity override for remote swept-owner checks", () => {
  const original = moving(distantSlide({ param: "q", scale: 4000 }));
  const def = { ...original, positions: original.positions?.map((p) => p.sweep ? { ...p, sweep: { ...p.sweep, purpose: "combustible" as const } } : p) };
  const cfg = { ...config(), rule_overrides: { "clearance-intrusion": { severity: "warning" as const } } };
  const engine = new LintEngine([clearanceRules[0]!]);
  const m = placed(def, 0);
  engine.build(m.head);
  expect(engine.check({ config: cfg })).toEqual([]);
  const before = m.head;
  const changedIds = distantProbe(m, 4020);
  const edit = lintEdit(engine, { before, after: m.head, changedIds, options: { config: cfg }, budgetMs: 10_000 });
  const full = engine.check({ config: cfg });
  expect(full).toHaveLength(1);
  expect(full[0]?.severity).toBe("warning");
  expect(edit.new).toEqual(full.map(blockFinding));
  expect(edit.open_errors).toBe(0);
});
