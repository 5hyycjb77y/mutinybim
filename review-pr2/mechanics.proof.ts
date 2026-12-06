/** @jest-environment node */
import { MeshCache } from "@permitzip/bim-geometry";
import { exampleFoldingLeaves, partBodyMeshes, partMesh, partSweep, partTypeIssues, setPartMeshProvider, withUpgradePolicy, type Dim, type PartModel3, type PartTypeDefinition } from "@permitzip/bim-kernel";
import { nodeManifoldEngine } from "../packages/bim-geometry/testing/node-manifold";
import { rect, resolved } from "../packages/bim-kernel/__tests__/part-mechanism-fixtures";
import { FT, Model, rulesFired, SUPPLY } from "../packages/bim-lint/__tests__/fixtures";
import { exported, ofType, ref, refs } from "../packages/bim-ifc/__tests__/a13a-ifc-support";
import type { StepToken } from "../packages/bim-ifc/src/read";
import { GeometryReader, IDENTITY } from "../packages/bim-ifc/src/import/geometry";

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

function placed(def: PartTypeDefinition, q: number, mount?: "on_side") {
  const m = new Model();
  withUpgradePolicy(() => true, () => m.ok({
    type: "place_part", partId: "b", typeId: "t", levelId: "lvl-1", partType: def,
    position: { x: 0, y: 0 }, mark: "B", mount, values: { q },
  }));
  return m;
}

function straightPath(dx: number) {
  return part({
    referencePlanes: [{ id: "xz", name: "XZ", axis: "y", offset: 0 }],
    sketches: [rect("foot", "base", 0, 0, 100, 40), {
      id: "path", name: "Path", plane: "xz", points: [{ id: "a", u: 0, v: 0 }, { id: "b", u: dx, v: 1000 }],
      entities: [{ kind: "line", id: "edge", a: "a", b: "b" }], constraints: [],
    }],
    features: [{ kind: "sweep", id: "solid", name: "Solid", operation: "join", profile: "outline", path: { sketch: "path", edges: ["edge"] } }],
  });
}

it.each([[0, "control"], [40, "intentional failure"]])("A: path offset %i mm (%s), certified top encloses the mesh", async (dx) => {
  const def = straightPath(Number(dx));
  expect(partTypeIssues(def)).toEqual([]);
  const analytic = partSweep(def, {}, sweep);
  if ("refusedAt" in analytic) throw Error(analytic.why);
  await meshHost();
  const z = partMesh(def, { q: 0.5 }).bounds.max[2];
  const represented = partSweep(def, {}, sweep);
  if ("refusedAt" in represented) throw Error(represented.why);
  expect(represented.bounds.max[2]).toBeGreaterThanOrEqual(z);
  if (!analytic.uncertified) expect(analytic.bounds.max[2]).toBeGreaterThanOrEqual(z);
});

it("A intentional failure: a fixed rail also escapes the finite reach of an uncertain slider on an analytic host", async () => {
  const rail = straightPath(40);
  const model = rail.model;
  if (!model || !("schema" in model) || model.schema !== 3) throw Error("expected a mechanism");
  const def = part({
    ...model, features: [...model.features, { ...block(), id: "tab" }],
    bodies: [{ id: "block", name: "Tab", features: ["tab"] }],
    joints: [{ ...slide({ formula: "4 * q * (1 - q)" }), limits: { min: 0, max: 1 } }],
  });
  expect(partTypeIssues(def)).toEqual([]);
  const analytic = partSweep(def, {}, sweep);
  if ("refusedAt" in analytic) throw Error(analytic.why);
  expect(analytic.uncertified).toBeDefined();
  await meshHost();
  const z = partMesh(def, { q: 0.5 }).bounds.max[2];
  const represented = partSweep(def, {}, sweep);
  if ("refusedAt" in represented) throw Error(represented.why);
  expect(represented.reach!.max[2]).toBeGreaterThanOrEqual(z);
  if (analytic.reach) expect(analytic.reach.max[2]).toBeGreaterThanOrEqual(z);
});

it.each([[1, "control"], [2, "intentional failure"]])("B: invariant 0.01 mm pin gap across %i steps (%s)", (steps) => {
  const def = part({
    joints: [{ kind: "revolute", id: "hinge", name: "Hinge", parent: "ground", child: "block", axis: { at: origin, along: "z" }, value: { param: "q", scale: 90 } }],
    closures: [{ kind: "coincident", id: "pin", name: "Pin",
      a: { body: "block", at: { x: 7, y: 0, z: 0 } }, b: { body: "block", at: { x: 7.01, y: 0, z: 0 } } }],
  });
  expect(partTypeIssues(def)).toEqual([]);
  const run = partSweep(def, {}, { ...sweep, steps: Number(steps) });
  expect(run).not.toHaveProperty("refusedAt");
  expect(run).not.toHaveProperty("uncertified");
});

it.each([["100 + 80 * q", "control"], ["100 + 80 * q * (1 - q)", "intentional failure"]])("C: direct shape sweep %s (%s) encloses midpoint or qualifies it", (formula) => {
  // Only the ad hoc sweep drives the shape. The type has no stored travel.
  const def = { ...part({ joints: [], features: [block({ formula })] }), positions: [] };
  expect(partTypeIssues(def)).toEqual([]);
  const mid = resolved(def, { q: 0.5 }).featureBounds[0]!.max[2];
  const run = partSweep(def, {}, sweep);
  if ("refusedAt" in run) return;
  const claim = run.uncertified ? run.reach : run.bounds;
  if (claim) expect(claim.max[2]).toBeGreaterThanOrEqual(mid);
});

it("C intentional failure: qualifying a nonlinear slide still returns finite reach for a changing body", () => {
  const def = { ...part({
    joints: [{ ...slide({ formula: "4 * q * (1 - q)" }), limits: { min: 0, max: 1 } }],
    features: [block({ formula: "100 + 4000 * q * (1 - q)" })],
  }), positions: [] };
  expect(partTypeIssues(def)).toEqual([]);
  const mid = resolved(def, { q: 0.5 }).featureBounds[0]!.max[2];
  const run = partSweep(def, {}, sweep);
  if ("refusedAt" in run) return;
  const claim = run.uncertified ? run.reach : run.bounds;
  if (claim) expect(claim.max[2]).toBeGreaterThanOrEqual(mid);
});

function withObstacle(q: number, y: number) {
  const def = part({ joints: [slide({ formula: "1600 * q * (1 - q)" })] });
  const m = placed(def, q);
  m.duct("probe", SUPPLY, [[-100 / FT, y / FT], [200 / FT, y / FT]], 50 / FT,
    { shape: "rect", width: 30, height: 30 });
  return { def, messages: rulesFired(m.head, [], { tolerance_in: 0 }) };
}

it("D control: the same obstacle intersects the solid at mid-travel", async () => {
  await meshHost();
  expect(withObstacle(0.5, 420).messages.get("clash-hard")?.length).toBeGreaterThan(0);
});

it("D intentional failure: clearance flags possible travel contact beyond the sampled box", async () => {
  await meshHost();
  const { def, messages } = withObstacle(0, 420);
  const run = partSweep(def, {}, sweep);
  if ("refusedAt" in run) throw Error(run.why);
  expect(run.uncertified).toBeDefined();
  expect(run.bounds.max[1]).toBeCloseTo(40, 4);
  expect(run.reach!.max[1]).toBeGreaterThan(420);
  expect(messages.get("clearance-intrusion") ?? []).not.toHaveLength(0);
});

it("D intentional failure: clearance qualifies a hit on the sampled box", async () => {
  await meshHost();
  const hits = withObstacle(0, 20).messages.get("clearance-intrusion") ?? [];
  expect(hits).not.toHaveLength(0);
  expect(hits.join(" ")).toMatch(/uncertif|uncertain|sample|tested/i);
});

it.each([[true, "control"], [false, "intentional failure"]])("E: on-side block IFC with mesh provider %s (%s)", async (withMesh) => {
  const def = part({ features: [block(250)] });
  const m = placed(def, 1, "on_side");
  if (withMesh) await meshHost();
  const { file } = exported(m.head);
  const shapes = ofType(file, "IFCPRODUCTDEFINITIONSHAPE");
  expect(shapes).toHaveLength(1);
  const reader = new GeometryReader(file, 1);
  const { points } = reader.readShape({ kind: "ref", id: shapes[0]!.id }, IDENTITY);
  expect(points.length).toBeGreaterThan(0);
  // Drawn box [0,100] x [10,50] x [0,250], mounted by (x,y,z) -> (-z,y,x).
  const extents = (["x", "y", "z"] as const).map((axis) => [
    Math.min(...points.map((p) => p[axis])), Math.max(...points.map((p) => p[axis])),
  ]);
  expect(extents).toEqual([[-250, 0], [10, 50], [0, 100]]);
});

it("E control: every half-folded mounted vertex and triangle matches its own IFC item", async () => {
  await meshHost();
  const def = exampleFoldingLeaves();
  const m = new Model();
  const values = { fold_q: 0.5 };
  withUpgradePolicy(() => true, () => m.ok({
    type: "place_part", partId: "leaves", typeId: "t", levelId: "lvl-1", partType: def,
    position: { x: 0, y: 0 }, mark: "L", mount: "on_side", values,
  }));
  const { file } = exported(m.head);
  const bodies = partBodyMeshes(def, values);
  const sets = ofType(file, "IFCTRIANGULATEDFACESET");
  expect(sets).toHaveLength(3);
  expect(bodies.map((b) => b.id)).toEqual(["ground", "first", "second"]);
  const reps = ofType(file, "IFCSHAPEREPRESENTATION");
  expect(reps.map((r) => refs(r, 3))).toContainEqual(sets.map((s) => s.id));
  function rows(token: StepToken | undefined) {
    if (token?.kind !== "list") throw Error("expected STEP list");
    return token.items.map((row) => {
      if (row.kind !== "list") throw Error("expected STEP row");
      return row.items.map((n) => {
        if (n.kind !== "number") throw Error("expected STEP number");
        return n.value;
      });
    });
  }
  for (const [i, set] of sets.entries()) {
    const mesh = bodies[i]!.mesh;
    const xyz = rows(file.entities.get(ref(set, 0))?.args[0]);
    const triangles = rows(set.args[3]);
    expect(set.args[2]).toEqual({ kind: "enum", value: "T" });
    expect(xyz.length * 3).toBe(mesh.positions.length);
    expect(triangles.flat()).toEqual(Array.from(mesh.indices, (n) => n + 1));
    const round = (n: number) => Math.round(n * 100) / 100 || 0;
    xyz.forEach((p, v) => {
      const j = 3 * v;
      expect(p).toEqual([round(-mesh.positions[j + 2]!), round(mesh.positions[j + 1]!), round(mesh.positions[j]!)]);
    });
  }
});
