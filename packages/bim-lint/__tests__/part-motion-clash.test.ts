/**
 * @jest-environment node
 *
 * Motion in the coordination check: a part that moves is stepped through its
 * travel in one check, and each thing in its way is one finding with the
 * stretch of the travel it clashes over, the body, the depth and a bound on
 * what the sampling could miss. Fails before the motion pack: a check saw
 * the part only where it stood.
 */
import { MeshCache } from "@permitzip/bim-geometry";
import { ImportedBodyStore, partSweep, setImportedBodySource } from "@permitzip/bim-kernel";
import { exampleFoldingLeaves, isPartModel3, partDefinition, setPartMeshProvider, withUpgradePolicy, type ModelState, type PartTypeDefinition } from "@permitzip/bim-kernel";
import { nodeManifoldEngine } from "../../bim-geometry/testing/node-manifold";
import { blockFinding, BLOCK_MOTION_INTERVALS, boxConvex, fineInches, LintDeadline, LintEngine, lintEdit, measurePair, refineMotionContact, type Finding, type RuleDef } from "../src";
import { p3 } from "../src/geometry/convex";
import { elementShape } from "../src/shapes";
import { config, engineFor, FT, IN, Model, ROOF_ELEVATION, SUPPLY } from "./fixtures";

let provider: MeshCache;
beforeAll(async () => {
  provider = new MeshCache(await nodeManifoldEngine());
  setPartMeshProvider(provider);
});
afterAll(() => setPartMeshProvider(null));

const small = { shape: "rect", width: 6 * IN, height: 4 * IN } as const;
const reads = (): boolean => true;

/** The leaves at (20 ft, 20 ft), folded by `fold_q`, with a duct `ductOffMm` to the side they fold toward, 3 ft up. */
function withLeaves(foldQ: number, ductOffMm: number | null = 600, def: PartTypeDefinition = exampleFoldingLeaves(), mount?: "on_side"): Model {
  const m = new Model();
  withUpgradePolicy(reads, () => m.ok({ type: "place_part", partId: "leaves-1", typeId: "folding-leaves", partType: def, levelId: "lvl-1", position: { x: 20 * FT, y: 20 * FT }, mark: "FP-1", values: { fold_q: foldQ }, ...(mount ? { mount } : {}) }));
  if (ductOffMm !== null) m.duct("sa", SUPPLY, [[20 - 1, 20 + ductOffMm / FT], [20 + 9, 20 + ductOffMm / FT]], 3, small, "lvl-1");
  return m;
}

function showcaseDoorStop(): Model {
  const model = new Model();
  const folding = exampleFoldingLeaves();
  const door = { ...folding, typeName: "900 x 2100", typeValues: { ...folding.typeValues, leaf_width: 900 } };
  withUpgradePolicy(reads, () => model.ok({ type: "place_part", partId: "fd-1", typeId: "showcase-door", partType: door, levelId: "lvl-1", position: { x: 20 * FT, y: 20 * FT }, mark: "FD-1" }));
  const cabinet = partDefinition("Parked cabinet", {
    typeName: "250 x 200 x 1000", category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
    connectors: [], tagFields: ["mark"], source: { kind: "builtin", libraryVersion: "showcase-1" },
    symbol: [{ kind: "rect", center: [0, 0], size: [250, 200] }],
    geometry: [{ kind: "box", center: [0, 0, 500], size: [250, 200, 1000] }],
  });
  model.ok({ type: "place_part", partId: "fd-stop", typeId: "showcase-door-stop", partType: cabinet, levelId: "lvl-1", position: { x: 20 * FT + 450, y: 20 * FT + 450 }, mark: "FD-STOP" });
  return model;
}

function check(model: ModelState, ruleset: "coordination" | "default" | "issue" = "coordination"): Finding[] {
  return engineFor(model).check({ config: config({ ruleset }) });
}

const of = (findings: readonly Finding[], rule: string): Finding[] => findings.filter((f) => f.rule === rule);

describe("part-motion-clash", () => {
  it("uses the indexed intake pieces without transforming the hood again during narrow phase", () => {
    const def: PartTypeDefinition = {
      ...exampleFoldingLeaves(),
      connectors: [{
        id: "oa", label: "Outdoor air", domain: "duct", systemKind: "outside_air",
        position: [2500, 0, 1000], direction: [-1, 0, 0], shape: "rect",
        width: 400, height: 400, flowDirection: "in", intake: "hood",
      }],
    };
    const model = withLeaves(0, null, def);
    const part = model.head.elements["leaves-1"];
    const type = model.head.elements["folding-leaves"];
    if (part?.kind !== "part" || type?.kind !== "part_type") throw new Error("missing placed part/type");
    // Leave just the hood, so every world transform belongs to the intake.
    const hoodOnly = { ...type, definition: { ...type.definition, model: undefined, geometry: [] } };
    let rotations = 0;
    const placed = { ...part, get rotationDeg() { rotations++; return part.rotationDeg; } };
    const shape = elementShape({ ...model.head.elements, [type.id]: hoodOnly }, placed, () => 0);
    if (!shape) throw new Error("missing hood shape");
    const indexed = rotations;
    expect(indexed).toBeGreaterThan(0);
    expect(shape.pieces().length).toBeGreaterThan(0);
    expect(rotations).toBe(indexed);
  });

  it.each([undefined, "on_side"] as const)("includes a stationary hood in mounted ground and self clashes (%s)", (mount) => {
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const withHood: PartTypeDefinition = {
      ...def,
      // On its side the hood is the only ground solid.
      model: mount ? { ...def.model, features: def.model.features.filter((f) => f.id !== "track_rail") } : def.model,
      connectors: [{
        id: "oa",
        label: "Outdoor air",
        domain: "duct",
        systemKind: "outside_air",
        position: [2500, 0, 1000],
        direction: [-1, 0, 0],
        shape: "rect",
        width: 400,
        height: 400,
        flowDirection: "in",
        intake: "hood",
      }],
    };
    const m = withLeaves(0, null, withHood, mount);
    const x = 20 + (mount ? -1000 : 2450) / FT;
    const z = (mount ? 2450 : 1000) / FT;
    const ids = m.duct("hood-obstacle", SUPPLY, [[x, 20 + 200 / FT], [x, 22]], z, { shape: "rect", width: 2 * IN, height: 2 * IN }, "lvl-1");
    const duct = ids.find((id) => m.head.elements[id]?.kind === "run_segment");
    if (!duct) throw new Error("missing hood obstacle");
    const findings = check(m.head);
    expect(of(findings, "clash-hard").some((f) => f.elementIds.includes(duct))).toBe(true);
    expect(of(findings, "clash-motion").find((f) => f.elementIds.includes(duct))?.motion?.bodyId).toBe("ground");
    const aroundDuct = engineFor(m.head).check({ ids: [duct], config: config({ ruleset: "coordination" }) });
    expect(of(aroundDuct, "clash-motion").find((f) => f.elementIds.includes(duct))?.motion?.bodyId).toBe("ground");
    expect(of(findings, "clash-motion-self").some(({ motion }) =>
      [motion?.bodyId, motion?.otherBodyId].includes("ground") && [motion?.bodyId, motion?.otherBodyId].includes("second"))).toBe(true);
  });

  it("does not certify a sweep when its outdoor-air connector moves with the sweep parameter", () => {
    const def = exampleFoldingLeaves();
    const movingConnector: PartTypeDefinition = {
      ...def,
      connectors: [{
        id: "oa",
        label: "Outdoor air",
        domain: "duct",
        systemKind: "outside_air",
        // clear_width is driven through fold_deg by fold_q.
        position: [{ param: "clear_width" }, 0, 1000],
        direction: [-1, 0, 0],
        shape: "rect",
        width: 400,
        height: 300,
        flowDirection: "in",
        intake: "hood",
      }],
    };
    const findings = check(withLeaves(0, null, movingConnector).head);
    const [untested] = of(findings, "clash-motion-untested");
    expect(untested?.message).toContain("a connector moves with fold_q");
  });

  it.each([[2000, 1, 600, 0.3], [2000, 1, 78, 0.03], [36000, undefined, 120, 1 / 360]] as const)(
    "qualifies a duct crossed between samples of a %i mm slide (%s steps, duct at %i mm)",
    (length, steps, offset, parked) => {
      const def = exampleFoldingLeaves();
      if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
      const slide: PartTypeDefinition = { ...def,
        positions: def.positions?.map((p) => p.sweep ? { ...p, sweep: { ...p.sweep, steps } } : p),
        model: { ...def.model, closures: [], bodies: [def.model.bodies[0]!], features: def.model.features.filter((f) => f.id === "first_leaf"),
          joints: [{ kind: "prismatic", id: "slide", name: "Slide", parent: "ground", child: "first", axis: { at: { x: 0, y: 0, z: 0 }, along: "y" }, value: { formula: `${length} * fold_q` } }] },
      };
      const at = (q: number) => {
        const m = withLeaves(q, null, slide);
        m.duct("sa", SUPPLY, [[19, 20 + offset / FT], [29, 20 + offset / FT]], 3, { shape: "rect", width: 2 * IN, height: 2 * IN }, "lvl-1");
        return check(m.head);
      };
      expect(of(at(parked), "clash-hard")).toHaveLength(1);
      const findings = at(0);
      if (offset === 78) expect(of(findings, "clash-motion-near")).toHaveLength(1);
      expect(of(findings, "clash-motion-untested")).toEqual([expect.objectContaining({ elementIds: expect.arrayContaining(["leaves-1", expect.stringContaining("sa")]) })]);
    },
  );

  it.each(["fold_q", "abs(fold_q)"])("a Z pivot at 1e20 leaves the touched high duct clear for %s", (driver) => {
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const turns: PartTypeDefinition = { ...def, model: { ...def.model, closures: [], joints: def.model.joints.map((j) => j.kind !== "revolute" ? j :
      { ...j, limits: undefined, value: j.id === "pivot" ? { formula: `90 + 90 * ${driver}` } : 0, axis: { ...j.axis, at: { ...j.axis.at, z: 1e20 } } }) } };
    const m = withLeaves(1 / 360, null, turns);
    m.duct("sa", SUPPLY, [[19, 20 + 600 / FT], [21, 20 + 600 / FT]], 17000 / FT, small, "lvl-1");
    const ids = Object.values(m.head.elements).filter((e) => e.kind === "run_segment").map((e) => e.id);
    const findings = engineFor(m.head).check({ ids, config: config({ ruleset: "coordination" }) });
    expect(findings.filter((f) => f.elementIds.includes("leaves-1") && f.elementIds.some((id) => ids.some((duct) => duct === id)))).toEqual([]);
  });

  it("qualifies two bodies that pass through each other between sampled states", () => {
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const slides: PartTypeDefinition = { ...def,
      positions: def.positions?.map((p) => p.sweep ? { ...p, sweep: { ...p.sweep, steps: 1 } } : p),
      model: { ...def.model, closures: [], features: def.model.features.filter((f) => f.id !== "track_rail"),
        joints: ["first", "second"].map((child, i) => ({ kind: "prismatic", id: child + "_slide", name: child, parent: "ground", child, axis: { at: { x: 0, y: 0, z: 0 }, along: "x" }, value: { formula: i ? "1800 - 3000 * fold_q" : "3000 * fold_q" } })) },
    };
    const report = check(withLeaves(0, null, slides).head);
    expect(of(report, "clash-motion-self")).toEqual([]);
    expect(of(report, "clash-motion-untested")[0]?.message).toMatch(/first leaf.*second leaf/i);
  });

  it.each([false, true, "mixed", "colliding-label"] as const)("names every unresolved self-pair when three bodies cross between samples (duplicate names: %s)", (duplicateNames) => {
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const third = def.model.features.find((f) => f.id === "first_leaf")!;
    const slides: PartTypeDefinition = { ...def,
      positions: def.positions?.map((p) => p.sweep ? { ...p, sweep: { ...p.sweep, steps: 1 } } : p),
      model: { ...def.model, closures: [],
        features: [...def.model.features.filter((f) => f.id !== "track_rail"), { ...third, id: "third_leaf", name: "Third leaf" }],
        bodies: [...def.model.bodies, { id: "third", name: "Third leaf", features: ["third_leaf"] }].map((b) =>
          duplicateNames === "colliding-label" && b.id === "third" ? { ...b, name: "Leaf (second)" }
          : duplicateNames === true || (duplicateNames && b.id !== "third") ? { ...b, name: "Leaf" } : b),
        joints: [["first", "6000 * fold_q"], ["second", "600"], ["third", "6000 - 6000 * fold_q"]].map(([child, formula]) =>
          ({ kind: "prismatic", id: `${child}_slide`, name: child!, parent: "ground", child: child!, axis: { at: { x: 0, y: 0, z: 0 }, along: "x" }, value: { formula: formula! } })),
      },
    };
    const findings = check(withLeaves(0, null, slides).head);
    expect(of(findings, "clash-motion-self")).toEqual([]);
    const [coverage] = of(findings, "clash-motion-untested");
    expect(coverage?.untestedSelfPairs).toEqual([
      { position: "travel", bodyIds: ["first", "second"] },
      { position: "travel", bodyIds: ["first", "third"] },
      { position: "travel", bodyIds: ["second", "third"] },
    ]);
    const names = duplicateNames ? ["Leaf (first)", "Leaf (second)", duplicateNames === true ? "Leaf (third)" : duplicateNames === "colliding-label" ? "Leaf (second) (third)" : "Third leaf"] : ["First leaf", "Second leaf", "Third leaf"];
    for (const [a, b] of [[0, 1], [0, 2], [1, 2]]) expect(coverage?.message).toContain(`${names[a!]} and ${names[b!]}`);
  });

  it("flat, nothing touches the leaves; one check still finds the duct in the way of the fold, and over what stretch", () => {
    const findings = check(withLeaves(0).head);
    expect(of(findings, "clash-hard")).toEqual([]);
    const [hit, ...rest] = of(findings, "clash-motion");
    expect(rest).toEqual([]);
    if (!hit?.motion) throw new Error("no motion finding");
    expect(hit.severity).toBe("error");
    expect(hit.elementIds).toContain("leaves-1");
    expect(hit.elementIds).toHaveLength(2);
    expect(hit.message).toMatch(/^FP-1's (First|Second) leaf passes [\d.]+ in\. into .* in its folding travel, from 2\d(\.\d)?° to 90°$/);
    const m = hit.motion;
    expect(m).toMatchObject({ position: "travel", param: "fold_q", from: 0, to: 1, states: 181, reportAs: "fold_deg", near: expect.any(Array) });
    // One stretch: from where a leaf reaches the duct's near side (600 mm out, less half its width) to fully folded.
    expect(m.clashes).toHaveLength(1);
    const reach = (Math.asin((600 - 3 * IN) / 1200) * 180) / Math.PI;
    expect(m.clashes[0]?.reportFrom).toBeGreaterThan(reach - 1);
    expect(m.clashes[0]?.reportFrom).toBeLessThan(reach + 1.5);
    expect(m.clashes[0]?.reportTo).toBe(90);
    expect(m.clashes[0]?.to).toBe(1);
    expect(["first", "second"]).toContain(m.bodyId);
    expect(m.depthMm).toBeGreaterThan(25);
    expect(m.depthAt).not.toBeNull();
    expect(m.missedMm).toBeGreaterThan(0);
  });

  it("refines the first sampled clear-to-overlap bracket to a physical contact pose", () => {
    const model = withLeaves(0).head;
    const hit = of(check(model), "clash-motion")[0];
    if (!hit) throw new Error("no motion finding");
    const contact = refineMotionContact(model, hit);
    if (contact.status !== "resolved") throw new Error(contact.reason);
    const firstReportedClash = hit.motion?.clashes[0]?.reportFrom;
    expect(contact.reportValue).toBeDefined();
    expect(firstReportedClash).toBeDefined();
    expect(contact.reportValue).toBeLessThan(firstReportedClash!);
    expect(firstReportedClash! - contact.reportValue!).toBeLessThan(3);
    expect(contact.bracket.after - contact.bracket.before).toBeLessThanOrEqual(contact.toleranceDriver);
    expect(contact.geometryDetail).toBe("medium");
    expect(contact.coarseStepDriver).toBeCloseTo(1 / 180, 8);
  });

  it("resolves FD-1's first contact with the Showcase FD-STOP", () => {
    const model = showcaseDoorStop().head;
    const hit = of(check(model), "clash-motion").find((finding) => finding.elementIds.includes("fd-stop"));
    if (!hit) throw new Error("FD-1 travel did not report FD-STOP");
    const contact = refineMotionContact(model, hit);
    if (contact.status !== "resolved") throw new Error(contact.reason);
    expect(contact.moverElementId).toBe("fd-1");
    expect(contact.otherElementId).toBe("fd-stop");
    expect(contact.reportValue).toBeCloseTo(27.922027, 3);
    expect(contact.value).toBe(contact.bracket.before);
    expect(contact.bracket.after - contact.bracket.before).toBeLessThanOrEqual(contact.toleranceDriver);
  });

  it("the one call finds exactly the states that stepping the part and checking each would", () => {
    const m = of(check(withLeaves(0).head), "clash-motion")[0]?.motion;
    if (!m) throw new Error("no motion finding");
    const stepped: number[] = [];
    for (let k = 0; k <= 180; k += 4) {
      const at = withLeaves(k / 180).head;
      if (of(check(at), "clash-hard").some((f) => f.elementIds.includes("leaves-1"))) stepped.push(k);
    }
    const first = Math.round((m.clashes[0]?.from ?? -1) * 180);
    const last = Math.round((m.clashes[0]?.to ?? -1) * 180);
    // Every stepped state that clashes is inside the stretch, and every one inside it that was stepped clashes.
    expect(stepped.every((k) => k >= first && k <= last)).toBe(true);
    for (let k = 0; k <= 180; k += 4) expect(stepped.includes(k)).toBe(k >= first && k <= last);
    expect(m.clashes[0]?.states).toBe(last - first + 1);
  });

  it("a duct the leaves pass close to, never into, is a near miss with the gap and where; one out of reach is nothing", () => {
    // The leaves reach 1200.7 mm from the track at most; a duct whose near side is 1224 mm out is 23 mm clear, inside the 1 in. between services.
    const near = check(withLeaves(0, 1224 + 3 * IN).head);
    expect(of(near, "clash-motion")).toEqual([]);
    const [warn] = of(near, "clash-motion-near");
    if (!warn?.motion) throw new Error("no near finding");
    expect(warn.severity).toBe("warning");
    expect(warn.message).toMatch(/^FP-1's (First|Second) leaf comes within 0\.\d+ in\. of .* in its folding travel, at 8\d(\.\d)?° \(clearance 1 in\.\)$/);
    expect(warn.motion.clashes).toEqual([]);
    expect(warn.motion.gapMm).toBeGreaterThan(22);
    expect(warn.motion.gapMm).toBeLessThan(25);
    expect(warn.motion.depthMm).toBe(0);
    expect(warn.motion.gapMm).toBeGreaterThan(0);
    expect(warn.motion.missedMm).toBeGreaterThan(0);
    const far = check(withLeaves(0, 2000).head);
    expect([...of(far, "clash-motion"), ...of(far, "clash-motion-near")]).toEqual([]);
  });

  it("with no geometry engine the motion rules say they can't check, never that the travel is clear", () => {
    const model = withLeaves(0).head;
    setPartMeshProvider(null);
    try {
      const engine = engineFor(model);
      const said = engine.availability(config({ ruleset: "coordination" })).filter((r) => r.rule.startsWith("clash-motion"));
      expect(said.map((r) => r.rule).sort()).toEqual(["clash-motion", "clash-motion-near", "clash-motion-self", "clash-motion-untested"]);
      for (const r of said) expect(r).toMatchObject({ available: false, reason: expect.stringMatching(/geometry engine isn't loaded here/) });
      expect(engine.check({ config: config({ ruleset: "coordination" }) }).filter((f) => f.rule.startsWith("clash-motion"))).toEqual([]);
    } finally {
      setPartMeshProvider(provider);
    }
    expect(of(check(model), "clash-motion")).toHaveLength(1);
  });

  it("a part whose travel can't be taken through here says so, never reads as clear", () => {
    // A handle on the second leaf from a body file this host hasn't loaded: the duct is in the way, and nothing can say so.
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const body = { fileId: "file-1", format: "gltf" as const, contentHash: "sha256:handle", mmPerUnit: 1 };
    const handled: PartTypeDefinition = { ...def, model: { ...def.model, features: [...def.model.features, { kind: "imported" as const, id: "handle", name: "Handle", operation: "join" as const, body, at: { x: 1500, y: 0, z: 100 } }], bodies: def.model.bodies.map((b) => (b.id === "second" ? { ...b, features: [...b.features, "handle"] } : b)) } };
    const findings = check(withLeaves(0, 600, handled).head);
    expect(of(findings, "clash-motion")).toEqual([]);
    expect(of(findings, "clash-motion-self")).toEqual([]);
    const [said, pair] = of(findings, "clash-motion-untested");
    expect(pair?.elementIds).toEqual(["leaves-1", "sa-s1"]);
    expect(said).toMatchObject({ severity: "warning", elementIds: ["leaves-1"] });
    expect(said?.message).toMatch(/^FP-1's folding travel can't be checked for clashes: .*"Handle".*isn't loaded here/);
  });

  it("a travel that can't be checked has its own finding, and never hides a clash another travel measured", () => {
    // The track dropped 100 mm into the leaves: the folding travel measures a self-clash. A second travel in one step turns
    // the fold hinge 180° and can't be taken; stored as it is (before the commands checked it), it is said on its own.
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const low: PartTypeDefinition = { ...def, model: { ...def.model, features: def.model.features.map((f) => (f.id === "track_rail" && f.kind === "extrude" ? { ...f, start: -100 } : f)) } };
    const m = withLeaves(0, null, low);
    const type = m.head.elements["folding-leaves"];
    if (type?.kind !== "part_type") throw new Error("no type");
    m.put({ ...type, definition: { ...type.definition, positions: [...(type.definition.positions ?? []), { id: "snap", name: "Snap travel", role: "travel", envelopes: [], sweep: { param: "fold_q", from: 0, to: 1, steps: 1 } }] } });
    const findings = check(m.head);
    const [self, ...rest] = of(findings, "clash-motion-self");
    expect(rest).toEqual([]);
    expect(self).toMatchObject({ severity: "error" });
    expect(self?.motion?.depthMm).toBeGreaterThan(20);
    const [untested, ...more] = of(findings, "clash-motion-untested");
    expect(more).toEqual([]);
    expect(untested).toMatchObject({ severity: "warning", elementIds: ["leaves-1"] });
    expect(untested?.message).toMatch(/snap travel can't be checked for clashes: .*turns 180° in one step/);
  });

  it.each([0, 5000])("reports the widest failed sweep for an obstacle %i mm from the part", (offset) => {
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const visibleAtFine: PartTypeDefinition = { ...def,
      model: { ...def.model, features: def.model.features.map((f) => f.id === "track_rail" && f.kind === "extrude" ? { ...f, visibility: ["fine"] as const } : f) },
    };
    const m = withLeaves(0, null, visibleAtFine);
    const type = m.head.elements["folding-leaves"];
    if (type?.kind !== "part_type") throw new Error("no type");
    m.put({ ...type, definition: { ...type.definition, positions: [
      ...(def.positions ?? []).map((p) => p.sweep ? { ...p, name: "Normal open" } : p),
      { id: "maintenance", name: "Maintenance fold", role: "travel", envelopes: [], sweep: { param: "fold_q", from: 0, to: 1, steps: 1 } },
    ] } });
    const offsetFt = offset / FT;
    const obstacleIds = m.duct("far", SUPPLY, [[20 + offsetFt, 20], [22 + offsetFt, 20]], 3, small, "lvl-1");
    const findings = engineFor(m.head).check({ ids: obstacleIds, config: config({ ruleset: "coordination" }) });
    const pair = of(findings, "clash-motion-untested").filter((f) => f.elementIds.includes("leaves-1") && f.elementIds.some((id) => obstacleIds.includes(id)));
    expect(pair).toHaveLength(1);
    expect(pair[0]?.message).toMatch(/maintenance fold can't be checked for clashes: .*turns 180° in one step/i);
    expect(pair[0]?.message).not.toMatch(/normal open can omit material at medium detail/i);
  });

  it("a travel whose bound can't be shown is checked at its states and said, never certified between them", () => {
    // The pivot turns back (360 q (1 - q)): the states are tested, the stretch between them isn't vouched for.
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const back: PartTypeDefinition = { ...def, positions: def.positions?.map((p) => (p.sweep ? { ...p, sweep: { param: "fold_q", from: 0, to: 1 } } : p)), model: { ...def.model, closures: [], joints: def.model.joints.map((j) => (j.kind !== "revolute" ? j : j.id === "pivot" ? { kind: "revolute" as const, id: j.id, name: j.name, parent: j.parent, child: j.child, axis: j.axis, value: { formula: "360 * fold_q * (1 - fold_q)" } } : { ...j, value: 0 })) } };
    const findings = check(withLeaves(0, 600, back).head);
    const [hit] = of(findings, "clash-motion");
    expect(hit?.motion?.missedMm).toBeNull();
    expect(of(findings, "clash-motion-untested")[0]?.message).toMatch(/^FP-1's folding travel can't be vouched for between its tested states: "Pivot"'s angle/);
    // The swept clearance checks the travel's proven reach, and each clearance finding on it says the travel is uncertified.
    const clearance = of(findings, "clearance-intrusion").filter((f) => f.elementIds.includes("leaves-1"));
    expect(clearance.length).toBeGreaterThan(0);
    for (const f of clearance) expect(f.message).toMatch(/\(uncertified travel\)|^Incomplete clearance coverage/);
  });

  it("a move or room a person is told to give rounds up at the figure shown", () => {
    expect(fineInches(1.12 * IN, true)).toBe("1.25 in.");
    expect(fineInches(1.12 * IN)).toBe("1 in.");
    expect(fineInches(1.25 * IN, true)).toBe("1.25 in.");
    expect(fineInches(0.912 * IN, true)).toBe("0.92 in.");
  });

  it("names an unloaded stationary obstacle before spatial filtering and clashes when its tetrahedron loads", () => {
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const body = { fileId: "obstacle", format: "gltf" as const, contentHash: "sha256:stationary", mmPerUnit: 1 };
    const obstacle: PartTypeDefinition = { ...def, positions: [], model: { ...def.model, bodies: [], joints: [], closures: [],
      features: [{ id: "tetra", name: "Tetrahedron", kind: "imported", operation: "join", body, at: { x: 0, y: 0, z: 100 } }] } };
    const m = withLeaves(0, null);
    withUpgradePolicy(reads, () => m.ok({ type: "place_part", partId: "stationary", typeId: "tetra", partType: obstacle, levelId: "lvl-1", position: { x: 20 * FT + 600, y: 20 * FT + 600 }, mark: "T-1" }));
    const store = new ImportedBodyStore();
    setImportedBodySource(store);
    try {
      const pair = (f: Finding) => f.elementIds.includes("stationary") && f.elementIds.includes("leaves-1");
      const engine = new LintEngine();
      const options = { config: config({ ruleset: "coordination" }) };
      engine.build(m.head);
      const missing = of(engine.check(options), "clash-motion-untested").find(pair);
      // A missing file has no extent. Even a check around its distant anchor must name the pair.
      const station = m.head.elements["stationary"];
      if (station?.kind !== "part") throw new Error("no obstacle");
      engine.build({ ...m.head, elements: { ...m.head.elements, stationary: { ...station, position: { x: 100000, y: 100000 } } } });
      for (const id of ["stationary", "leaves-1"]) expect(of(engine.check({ ...options, ids: [id] }), "clash-motion-untested").some(pair)).toBe(true);
      store.put(body.contentHash, { fine: { positions: new Float32Array([0,0,0,200,0,0,0,200,0,0,0,200]), indices: new Uint32Array([0,2,1,0,1,3,0,3,2,1,2,3]), triangleCount: 4, bounds: { min: [0,0,0], max: [200,200,200] } } });
      engine.build(m.head);
      expect(of(engine.check(options), "clash-motion").find(pair)?.motion?.depthMm).toBeCloseTo(158.68, 2);
      expect(missing?.message).toMatch(/isn't loaded/);
    } finally {
      setImportedBodySource(null);
    }
  });

  it("a placed part with nothing it can build here, and an obstacle whose pieces can't be read, are each said, never skipped", () => {
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const body = { fileId: "file-1", format: "gltf" as const, contentHash: "sha256:handle", mmPerUnit: 1 };
    // Leaves drawn only from a body file this host hasn't loaded, and no track.
    const ghost: PartTypeDefinition = { ...def, model: { ...def.model, features: def.model.features.filter((f) => f.id !== "track_rail").map((f) => (f.id === "first_leaf" || f.id === "second_leaf" ? { kind: "imported" as const, id: f.id, name: f.name, operation: "join" as const, body, at: { x: f.id === "first_leaf" ? 600 : 1800, y: 0, z: 100 } } : f)) } };
    const only = check(withLeaves(0, 600, ghost).head);
    expect(of(only, "clash-motion-untested")[0]?.message).toMatch(/^FP-1's folding travel can't be checked for clashes: .*isn't loaded here/);
    // A good mover beside a second, still pair carrying a handle from that file: the pair it can't read is said, the run goes on.
    const handled: PartTypeDefinition = { ...def, model: { ...def.model, features: [...def.model.features, { kind: "imported" as const, id: "handle", name: "Handle", operation: "join" as const, body, at: { x: 1500, y: 0, z: 100 } }], bodies: def.model.bodies.map((b) => (b.id === "second" ? { ...b, features: [...b.features, "handle"] } : b)) } };
    const m = withLeaves(0, null);
    withUpgradePolicy(reads, () => m.ok({ type: "place_part", partId: "leaves-2", typeId: "handled-leaves", partType: { ...handled, positions: [] }, levelId: "lvl-1", position: { x: 20 * FT + 600, y: 20 * FT + 600 }, mark: "FP-2", values: { fold_q: 0 } }));
    const findings = check(m.head);
    const said = of(findings, "clash-motion-untested").find((f) => f.elementIds.includes("leaves-1") && f.elementIds.includes("leaves-2"));
    expect(said?.message).toMatch(/^FP-1's folding travel can't be checked against FP-2: .*isn't loaded here/);
  });

  it("a body wholly inside what it passes is in as deep as it must move to clear it, never a touch", () => {
    // A 10 mm cube in the middle of a 100 mm one shares 10 mm with it on every axis, but must move 55 mm to clear it.
    const small = boxConvex({ min: p3(-5, -5, -5), max: p3(5, 5, 5) });
    const big = boxConvex({ min: p3(-50, -50, -50), max: p3(50, 50, 50) });
    expect(measurePair([small], [big], 0, true)).toEqual({ kind: "overlap", depthMm: 55 });
    // Overlapping only in part, the two readings agree.
    const side = boxConvex({ min: p3(45, -5, -5), max: p3(55, 5, 5) });
    expect(measurePair([side], [big], 0, true)).toEqual(measurePair([side], [big], 0));
    // A clash check that cuts a solid into pieces keeps the shared length, so a piece reads as deep as the whole.
    expect(measurePair([small], [big], 0)).toEqual({ kind: "overlap", depthMm: 10 });
  });

  it("a solid cut into pieces reads as deep as the whole: a body on the seam must clear all of it", () => {
    // A 900 x 100 x 100 bar as a mesh engine may give it, two pieces meeting at x = 0, and a 10 mm cube on the seam.
    const small = boxConvex({ min: p3(-5, -5, -5), max: p3(5, 5, 5) });
    const whole = boxConvex({ min: p3(-450, -50, -50), max: p3(450, 50, 50) });
    const halves = [boxConvex({ min: p3(-450, -50, -50), max: p3(0, 50, 50) }), boxConvex({ min: p3(0, -50, -50), max: p3(450, 50, 50) })];
    expect(measurePair([small], [whole], 0, true)).toEqual({ kind: "overlap", depthMm: 55 });
    expect(measurePair([small], halves, 0, true)).toEqual({ kind: "overlap", depthMm: 55, depthIsUpperBound: true });
    // Either way round: the moving body cut in two, the still one whole.
    expect(measurePair(halves, [small], 0, true)).toEqual({ kind: "overlap", depthMm: 55, depthIsUpperBound: true });
    // Off the seam, in one piece only, as before.
    const inOne = boxConvex({ min: p3(-205, -5, -5), max: p3(-195, 5, 5) });
    expect(measurePair([inOne], halves, 0, true)).toEqual({ ...measurePair([inOne], [whole], 0, true), depthIsUpperBound: true });
    // Shared length is untouched: each half shares 5 mm, as before (the standing clash rules read a cut slab by its seam).
    expect(measurePair([small], halves, 0)).toEqual({ kind: "overlap", depthMm: 5 });
  });

  it("a body in pieces never reads shallower than the material really overlaps: both cut, or round a corner (Astra r3 new 5)", () => {
    // Two coincident 20 mm cubes, each cut in two along x: they overlap by 20 mm, past the 1/2 in. tolerance.
    const halvesOf = (x0: number) => [boxConvex({ min: p3(x0, 0, 0), max: p3(x0 + 10, 20, 20) }), boxConvex({ min: p3(x0 + 10, 0, 0), max: p3(x0 + 20, 20, 20) })];
    const both = measurePair(halvesOf(0), halvesOf(0), 0, true);
    expect(both.kind).toBe("overlap");
    expect(both.kind === "overlap" ? both.depthMm : 0).toBeGreaterThanOrEqual(20);
    // An L with 200 mm legs as two boxes, and a 10 mm probe across its inside corner: it is out after 1.43 mm, but the
    // reading may be larger (a separating move for the whole L, accepted as design), never smaller.
    const ell = [boxConvex({ min: p3(0, 0, 0), max: p3(1000, 200, 100) }), boxConvex({ min: p3(0, 200, 0), max: p3(200, 1000, 100) })];
    const probe = boxConvex({ min: p3(199, 199, 40), max: p3(209, 209, 60) });
    const corner = measurePair([probe], ell, 0, true);
    expect(corner.kind === "overlap" ? corner.depthMm : 0).toBeGreaterThanOrEqual(Math.hypot(1, 1));
  });

  it("records the conservative depth at a tall L's inside corner", () => {
    const box = (x: number, y: number, xx: number, yy: number) => boxConvex({ min: p3(x, y, 0), max: p3(xx, yy, 1000) });
    const legs = [box(0, 0, 1000, 200), box(0, 200, 200, 1000)];
    expect(measurePair([box(199, 199, 209, 209)], legs, 0, true)).toEqual({ kind: "overlap", depthMm: 209, depthIsUpperBound: true });
    expect(measurePair([box(200.01, 200.01, 210.01, 210.01)], legs, 0, true).kind).toBe("gap");
  });

  it("where the parameter a travel reads as has no value, the driver is said by its own name, never passed off as it", () => {
    // An angle that exists only past half way: the duct is in the way from about a quarter of the fold.
    const def = exampleFoldingLeaves();
    const odd: PartTypeDefinition = {
      ...def,
      instanceParams: [...def.instanceParams, { name: "odd_deg", label: "Odd", kind: "angle", formula: "90 * sqrt(fold_q - 0.5)" }],
      positions: def.positions?.map((p) => (p.sweep ? { ...p, sweep: { ...p.sweep, reportAs: "odd_deg" } } : p)),
    };
    const [hit] = of(check(withLeaves(0, 600, odd).head), "clash-motion");
    const first = hit?.motion?.clashes[0];
    if (!first) throw new Error("no motion finding");
    expect(first.from).toBeLessThan(0.5);
    expect(first).not.toHaveProperty("reportFrom");
    expect(first.reportTo).toBeCloseTo(90 * Math.sqrt(0.5), 9);
    expect(hit?.message).toMatch(new RegExp(`, from fold_q ${Math.round(first.from * 1000) / 1000} to 63\\.6°$`));
  });

  it("runs in a coordination check and an issue check, not in the check after every edit", () => {
    const model = withLeaves(0).head;
    expect(of(check(model, "coordination"), "clash-motion")).toHaveLength(1);
    expect(of(check(model, "issue"), "clash-motion")).toHaveLength(1);
    expect(check(model, "default").filter((f) => f.rule.startsWith("clash-motion"))).toEqual([]);
  });

  it("two bodies of the part itself: touching along a hinge is fine, passing through each other is said with both bodies", () => {
    expect(of(check(withLeaves(0, null).head), "clash-motion-self")).toEqual([]);
    // The track dropped 100 mm into the leaves' height: both leaves pass through it wherever they are under it.
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const low: PartTypeDefinition = { ...def, model: { ...def.model, features: def.model.features.map((f) => (f.id === "track_rail" && f.kind === "extrude" ? { ...f, start: -100 } : f)) } };
    const [self, ...rest] = of(check(withLeaves(0, null, low).head), "clash-motion-self");
    expect(rest).toEqual([]);
    if (!self?.motion) throw new Error("no self finding");
    expect(self.elementIds).toEqual(["leaves-1"]);
    expect(self.message).toMatch(/^FP-1's ground passes [\d.]+ in\. into its own (First|Second) leaf in its folding travel, from 0° to /);
    expect(self.message).toMatch(/and 1 more pair of its bodies/);
    expect(self.motion.bodyId).toBe("ground");
    expect(["first", "second"]).toContain(self.motion.otherBodyId);
    expect(self.motion.depthMm).toBeGreaterThan(20);
  });

  it("two thin bodies can't pass through each other unreported: self-clash has its own, tighter tolerance", () => {
    // The worked case: a link 8 mm thick. An overlap of two bodies is never deeper than the thinner one, so under the
    // model's 1/2 in. (12.7 mm) tolerance an 8 mm link goes clean through another and nothing is said. Here the track
    // is dropped 8 mm into the leaves' height, which is that overlap: 8 mm deep, however far the leaves fold.
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const model = def.model;
    const dropped = (mm: number): PartTypeDefinition => ({ ...def, model: { ...model, features: model.features.map((f) => (f.id === "track_rail" && f.kind === "extrude" ? { ...f, start: -mm } : f)) } });
    const selfAt = (mm: number, over: Parameters<typeof config>[0] = {}): Finding[] => of(engineFor(withLeaves(0, null, dropped(mm)).head).check({ config: config({ ruleset: "coordination", ...over }) }), "clash-motion-self");
    expect(config().self_clash_tolerance_in).toBe(1 / 16);
    const [thin] = selfAt(8);
    if (!thin?.motion) throw new Error("no self finding for an 8 mm overlap");
    expect(thin.motion.depthMm).toBeGreaterThan(7.9);
    expect(thin.motion.depthMm).toBeLessThan(8.1);
    // Held to the model's tolerance, as it was, the same part reads clean.
    expect(selfAt(8, { self_clash_tolerance_in: 0.5 })).toEqual([]);
    // Just past it, the depth is said to the figure, not rounded to a quarter inch that reads as nothing.
    expect(selfAt(2)[0]?.message).toMatch(/^FP-1's ground passes 0\.079 in\. into its own (First|Second) leaf/);
    // Under 1/16 in. (1.6 mm) is what faces drawn touching overlap by, not a clash; it is the person's to tighten.
    expect(selfAt(1)).toEqual([]);
    expect(selfAt(1, { self_clash_tolerance_in: 0 })).toHaveLength(1);
    // The model's tolerance still decides a clash with something else: the self-clash one doesn't leak into it.
    expect(of(engineFor(withLeaves(0, 1192.7 + 3 * IN).head).check({ config: config({ ruleset: "coordination", self_clash_tolerance_in: 0 }) }), "clash-motion")).toEqual([]);
  });

  it("within-tolerance contact in a near miss reports 'touches' at the contact angle, not 'comes within' at an earlier gap", () => {
    // Leaves reach ~1200.7 mm in +Y; placing the duct's near face at 1192.7 mm gives ~8 mm overlap (<= 12.7 mm tolerance) at 90°,
    // preceded by a small positive gap at 81°. The finding must report touching at 90°, not a separated gap at 81°.
    const base = exampleFoldingLeaves();
    const coarse: PartTypeDefinition = { ...base, positions: base.positions?.map((p) => (p.sweep ? { ...p, sweep: { ...p.sweep, steps: 20 } } : p)) };
    const hits = check(withLeaves(0, 1192.7 + 3 * IN, coarse).head);
    expect(of(hits, "clash-motion")).toEqual([]);
    const [warn] = of(hits, "clash-motion-near");
    if (!warn?.motion) throw new Error("no near finding");
    expect(warn.motion.depthMm).toBeGreaterThan(5);
    expect(warn.motion.depthAt).toBe(1);
    expect(warn.message).toMatch(/touches .* in its folding travel, at 90° \(clearance 1 in\.\)$/);
    // 25.4 mm of clearance and about 8 mm of contact is 1.31 in.: told to the quarter inch, it rounds up, never leaving part of it to find.
    expect(warn.fix?.hint).toMatch(/1\.5 in\. more room/);
  });

  it("multiple travel sweeps pick the worst sweep per obstacle and never emit both clash-motion and clash-motion-near for one pair", () => {
    const base = exampleFoldingLeaves();
    const withoutTravel = (base.positions ?? []).filter((p) => p.role !== "travel");
    // Partial near sweep first, full clash sweep second: only clash-motion may fire.
    const mixed: PartTypeDefinition = {
      ...base,
      positions: [
        ...withoutTravel,
        { id: "travel_a", name: "Partial fold", role: "travel", envelopes: [], sweep: { param: "fold_q", from: 0, to: 0.272, steps: 60, reportAs: "fold_deg" } },
        { id: "travel_b", name: "Full fold", role: "travel", envelopes: [], sweep: { param: "fold_q", from: 0, to: 1, steps: 180, reportAs: "fold_deg" } },
      ],
    };
    const mixedHits = check(withLeaves(0, 600, mixed).head);
    expect(of(mixedHits, "clash-motion")).toHaveLength(1);
    expect(of(mixedHits, "clash-motion")[0]?.motion?.position).toBe("travel_b");
    expect(of(mixedHits, "clash-motion-near")).toEqual([]);

    // Shallow clash sweep first, deeper clash sweep second: the deeper sweep wins.
    const twoClashes: PartTypeDefinition = {
      ...base,
      positions: [
        ...withoutTravel,
        { id: "travel_shallow", name: "Shallow fold", role: "travel", envelopes: [], sweep: { param: "fold_q", from: 0, to: 0.28, steps: 60, reportAs: "fold_deg" } },
        { id: "travel_deep", name: "Full fold", role: "travel", envelopes: [], sweep: { param: "fold_q", from: 0, to: 1, steps: 180, reportAs: "fold_deg" } },
      ],
    };
    const [deepest] = of(check(withLeaves(0, 600, twoClashes).head), "clash-motion");
    expect(deepest?.motion?.position).toBe("travel_deep");
    expect(deepest?.motion?.depthMm).toBeGreaterThan(35);
  });

  it("zero soft and structure clearances still report hard clashes (both clash-motion and clash-hard)", () => {
    const zeroCfg = config({ ruleset: "coordination", soft_clearance_in: 0, structure_clearance_in: 0 });
    const motionHits = engineFor(withLeaves(0, 600).head).check({ config: zeroCfg });
    expect(of(motionHits, "clash-motion")).toHaveLength(1);
    expect(of(motionHits, "clash-motion-near")).toEqual([]);
    const hardHits = engineFor(withLeaves(0.5, 600).head).check({ config: zeroCfg });
    expect(of(hardHits, "clash-hard")).toHaveLength(1);
  });

  it("mounted and rotated parts match clash-hard at stepped states", () => {
    for (const mount of ["turned_over", "on_side"] as const) {
      const ductZFt = mount === "turned_over" ? 7 : 12;
      const ductY = mount === "turned_over" ? 18.5 : 21.5;
      const at = (foldQ: number) => {
        const m = new Model();
        withUpgradePolicy(reads, () => m.ok({
          type: "place_part",
          partId: "leaves-1",
          typeId: "folding-leaves",
          partType: exampleFoldingLeaves(),
          levelId: "lvl-1",
          position: { x: 20 * FT, y: 20 * FT },
          rotationDeg: 35,
          offsetMm: 10 * FT,
          mount,
          mark: "FP-M",
          values: { fold_q: foldQ },
        }));
        m.duct("sa", SUPPLY, [[17, ductY], [23, ductY]], ductZFt, small, "lvl-1");
        return check(m.head);
      };
      const motion = of(at(0), "clash-motion")[0]?.motion;
      if (!motion) throw new Error(`expected clash-motion for mount=${mount}`);
      expect(of(at(motion.depthAt ?? 0.5), "clash-hard").some((f) => f.elementIds.includes("leaves-1"))).toBe(true);
    }
  });

  it("a tool result carries the finding's motion, and a travel with many stretches lists the first few and counts the rest", () => {
    const [hit] = of(check(withLeaves(0).head), "clash-motion");
    if (!hit?.motion) throw new Error("no motion finding");
    const block = blockFinding(hit);
    expect(block.motion).toEqual(hit.motion);
    expect(block.motion).toMatchObject({ position: "travel", param: "fold_q", bodyId: hit.motion.bodyId, depthMm: hit.motion.depthMm, missedMm: hit.motion.missedMm });
    // A finding of another rule has none.
    expect(blockFinding({ ...hit, motion: undefined }).motion).toBeUndefined();
    const stretch = (i: number) => ({ from: i / 10, to: i / 10 + 0.05, states: 9 });
    const many = blockFinding({ ...hit, motion: { ...hit.motion, clashes: [0, 1, 2, 3, 4].map(stretch), near: [5, 6].map(stretch) } });
    expect(many.motion?.clashes).toHaveLength(BLOCK_MOTION_INTERVALS);
    expect(many.motion?.clashes_more).toBe(5 - BLOCK_MOTION_INTERVALS);
    expect(many.motion?.near).toHaveLength(2);
    expect(many.motion?.near_more).toBeUndefined();
  });

  it("a check around a new obstacle finds the parked part whose travel it stands in, though the part itself is out of scope", () => {
    // Flat, the leaves are 484 mm from the duct: outside a 1 ft scope around it. Their travel is not.
    const m = withLeaves(0, null);
    const ductIds = m.duct("sa", SUPPLY, [[20 - 1, 20 + 600 / FT], [20 + 9, 20 + 600 / FT]], 3, small, "lvl-1");
    const cfg = config({ ruleset: "coordination", scope_radius_ft: 1 });
    const e = engineFor(m.head);
    const around = e.check({ config: cfg, ids: ductIds });
    const [hit, ...rest] = of(around, "clash-motion");
    expect(rest).toEqual([]);
    expect(hit?.elementIds).toContain("leaves-1");
    // The same finding the whole-model check gives.
    expect(hit).toEqual(of(e.check({ config: cfg }), "clash-motion")[0]);
    // A part whose travel doesn't reach the scope is left alone: the duct moved well clear.
    const clear = withLeaves(0, null);
    const farIds = clear.duct("sa", SUPPLY, [[20 - 1, 85], [20 + 9, 85]], 3, small, "lvl-1");
    expect(engineFor(clear.head).check({ config: cfg, ids: farIds }).filter((f) => f.rule.startsWith("clash-motion"))).toEqual([]);
  });

  it("an edit of a part type answers for the parts placed from it: a wider leaf in a duct is new in the edit's own check", () => {
    // The duct 1350 mm out: clear of 1200 mm leaves, in the way of 1500 mm ones.
    const m = withLeaves(0, 1350 + 3 * IN + 20);
    const before = m.head;
    const cfg = config({ ruleset: "coordination" });
    const engine = engineFor(before);
    expect(of(check(before), "clash-motion")).toEqual([]);
    const changedIds = withUpgradePolicy(reads, () => m.ok({ type: "set_parameters", id: "folding-leaves", scope: "type", values: { leaf_width: 1500 } }));
    expect(changedIds).toEqual(["folding-leaves"]);
    const block = lintEdit(engine, { before, after: m.head, changedIds, options: { config: cfg }, budgetMs: 60_000 });
    expect(block.new.map((f) => f.rule)).toContain("clash-motion");
    // And a check around the type is a check around its parts.
    expect(of(engineFor(m.head).check({ config: cfg, ids: ["folding-leaves"] }), "clash-motion")).toHaveLength(1);
  });

  it.each([
    { phase: "reach", title: "a scoped check holds its time budget inside the scan for parts whose reach meets it, not only after it" },
    { phase: "run", title: "the budget holds between the parts whose reach meets the scope, not only while finding them" },
  ])("$title", ({ phase }) => {
    let calls = 0;
    const slow = () => {
      calls++;
      const start = performance.now();
      while (performance.now() - start < 2) {
        // Stand in for resolving or stepping a travel.
      }
    };
    const rule: RuleDef = {
      id: `test-slow-${phase}`,
      version: 1,
      pack: "coordination",
      severity: "info",
      title: `Slow travel ${phase}`,
      scope: "element",
      kinds: ["run_segment"],
      reach: () => {
        if (phase !== "reach") return { min: p3(-1e9, -1e9, -1e9), max: p3(1e9, 1e9, 1e9) };
        slow();
        return null;
      },
      run: phase === "run" ? slow : () => undefined,
    };
    const m = new Model();
    const ids = Array.from({ length: 40 }, (_, i) => m.duct(`d${i}`, SUPPLY, [[i * 30, 0], [i * 30 + 5, 0]], 3, small, "lvl-1").find((id) => id.startsWith(`d${i}-`)) as string);
    const engine = new LintEngine([rule]);
    engine.build(m.head);
    expect(() => engine.check({ config: config({ ruleset: "coordination" }), ids: [ids[0] as string], deadline: performance.now() + 10 })).toThrow(LintDeadline);
    expect(calls).toBeLessThan(20);
  });

  it("after an edit, an unchanged moving part answers only for what the edit changed", () => {
    // Two ducts in the way of the fold; the edit added the second. The lint on that edit (pairsFrom: what changed)
    // says the new duct is in the travel, and leaves the old pair, which is the same as before the edit, unsaid.
    const m = withLeaves(0, 600);
    const added = m.duct("sb", SUPPLY, [[20 - 1, 20 + 900 / FT], [20 + 9, 20 + 900 / FT]], 3, small, "lvl-1");
    const cfg = config({ ruleset: "coordination", scope_radius_ft: 1 });
    const e = engineFor(m.head);
    expect(of(e.check({ config: cfg }), "clash-motion")).toHaveLength(2);
    const hits = e.run({ ...e.scopeFor(added, e.boxesIn(m.head, added), [], cfg.scope_radius_ft * FT), pairsFrom: added }, { config: cfg });
    const motion = of(hits, "clash-motion");
    expect(motion).toHaveLength(1);
    expect(motion[0]?.elementIds).toContain("leaves-1");
    expect(motion[0]?.elementIds.some((id) => added.includes(id))).toBe(true);
  });

  it("two moving parts in each other's way are one finding, the worse of the two readings, whichever is asked first", () => {
    // A (1200 leaves) folds toward B and goes deep into it where B stands; B (900 leaves, turned to face A) folds
    // toward A and stops 14 mm short of it. Read from A the pair is a clash, from B a near miss: the clash speaks.
    const def = exampleFoldingLeaves();
    const narrow: PartTypeDefinition = { ...def, typeName: "900 x 2100", typeValues: { ...def.typeValues, leaf_width: 900 } };
    const pair = (idA: string, idB: string): Finding[] => {
      const m = new Model();
      withUpgradePolicy(reads, () => {
        m.ok({ type: "place_part", partId: idA, typeId: "folding-leaves", partType: def, levelId: "lvl-1", position: { x: 20 * FT, y: 20 * FT }, mark: "FP-A", values: { fold_q: 0 } });
        m.ok({ type: "place_part", partId: idB, typeId: "folding-leaves-900", partType: narrow, levelId: "lvl-1", position: { x: 20 * FT + 2400, y: 20 * FT + 955 }, rotationDeg: 180, mark: "FP-B", values: { fold_q: 0 } });
      });
      return check(m.head).filter((f) => f.rule === "clash-motion" || f.rule === "clash-motion-near");
    };
    const first = pair("leaves-a", "leaves-b");
    expect(first.map((f) => f.rule)).toEqual(["clash-motion"]);
    expect(first[0]?.elementIds).toEqual(["leaves-a", "leaves-b"]);
    expect(first[0]?.message).toMatch(/^FP-A's (First|Second) leaf passes [\d.]+ in\. into FP-B in its folding travel/);
    // The ids the other way round, so B is asked first: the same reading, the same words, the same numbers.
    const second = pair("leaves-z", "leaves-b");
    expect(second.map((f) => f.rule)).toEqual(["clash-motion"]);
    expect(second[0]?.message).toBe(first[0]?.message);
    // The numbers name the part that moved, so a script can put that one at `depthAt`; the rest is the same.
    expect(first[0]?.motion?.moverElementId).toBe("leaves-a");
    expect(second[0]?.motion?.moverElementId).toBe("leaves-z");
    expect(second[0]?.motion).toEqual({ ...first[0]?.motion, moverElementId: "leaves-z" });
  });

  it("names perpendicular movers that cross only while both are in motion, on either level", () => {
    const leaves = exampleFoldingLeaves();
    if (!leaves.model || !isPartModel3(leaves.model)) throw new Error("schema 3");
    const model = leaves.model;
    const slide = (along: "x" | "y"): PartTypeDefinition => ({ ...leaves,
      typeValues: { ...leaves.typeValues, leaf_width: 100 },
      model: { ...model, closures: [], bodies: [model.bodies[0]!], features: model.features.filter((f) => f.id === "first_leaf"),
        joints: [{ kind: "prismatic", id: "slide", name: "Slide", parent: "ground", child: "first", axis: { at: { x: 0, y: 0, z: 0 }, along }, value: { formula: "2000 * fold_q" } }] },
    });
    const at = (q: number, bX = 0) => {
      const m = new Model();
      withUpgradePolicy(reads, () => {
        m.ok({ type: "place_part", partId: "slider-a", typeId: "slide-x", partType: slide("x"), levelId: "lvl-1", position: { x: -1000, y: 0 }, mark: "Slide A", values: { fold_q: q } });
        m.ok({ type: "place_part", partId: "slider-b", typeId: "slide-y", partType: slide("y"), levelId: "lvl-roof", offsetMm: -ROOF_ELEVATION, position: { x: bX, y: -1000 }, mark: "Slide B", values: { fold_q: q } });
      });
      return m.head;
    };
    const cfg = config({ ruleset: "coordination", scope_radius_ft: 1 });
    expect(of(check(at(0.5)), "clash-hard")).toHaveLength(1);
    const engine = engineFor(at(0));
    for (const ids of [undefined, ["slider-a"], ["slider-b"]]) {
      const findings = engine.check({ config: cfg, ids });
      expect(of(findings, "clash-motion")).toHaveLength(0);
      expect(of(findings, "clash-motion-untested")).toEqual([expect.objectContaining({
        elementIds: ["slider-a", "slider-b"], message: expect.stringMatching(/Slide A.*Slide B.*simultaneous travel/),
      })]);
    }
    expect(of(check(at(0, 3000)), "clash-motion-untested")).toEqual([]);
    for (const ids of [undefined, ["slider-b"]]) {
      expect(of(engine.check({ config: cfg, ids, level: "ROOF" }), "clash-motion-untested")).toEqual([
        expect.objectContaining({ elementIds: ["slider-a", "slider-b"] }),
      ]);
    }
  });

  it("clash-motion-self still runs when pairsFrom excludes the part, and multi-sweep doesn't double-count the same body pair", () => {
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const withoutTravel = (def.positions ?? []).filter((p) => p.role !== "travel");
    const lowTwoSweeps: PartTypeDefinition = {
      ...def,
      positions: [
        ...withoutTravel,
        { id: "travel_a", name: "First sweep", role: "travel", envelopes: [], sweep: { param: "fold_q", from: 0, to: 0.5, steps: 30, reportAs: "fold_deg" } },
        { id: "travel_b", name: "Second sweep", role: "travel", envelopes: [], sweep: { param: "fold_q", from: 0, to: 1, steps: 60, reportAs: "fold_deg" } },
      ],
      model: { ...def.model, features: def.model.features.map((f) => (f.id === "track_rail" && f.kind === "extrude" ? { ...f, start: -100 } : f)) },
    };
    const model = withLeaves(0, null, lowTwoSweeps).head;
    const e = engineFor(model);
    const hits = e.run({ box: null, documents: [], changed: [], all: true, pairsFrom: ["unrelated-id"] }, { config: config({ ruleset: "coordination" }) });
    const [self] = of(hits, "clash-motion-self");
    expect(self).toBeDefined();
    // Two distinct pairs (ground-first and ground-second) across two sweeps = "and 1 more pair", never "and 3 more pairs".
    expect(self?.message).toMatch(/and 1 more pair of its bodies/);
  });

  it("reports a mover with no standing body when only the nearby duct is checked", () => {
    const model = withLeaves(0).head;
    const type = model.elements["folding-leaves"];
    const part = model.elements["leaves-1"];
    const duct = Object.values(model.elements).find((element) => element.kind === "run_segment");
    if (type?.kind !== "part_type" || !type.definition.model || !isPartModel3(type.definition.model) || !part || !duct) throw new Error("missing fixture");
    const mechanism = { ...type.definition.model, features: [], bodies: [], joints: [], closures: [] };
    const elements = { ...model.elements, [type.id]: { ...type, definition: { ...type.definition, model: mechanism } } };
    expect(elementShape(elements, part, () => 0)).toBeNull();
    const findings = engineFor({ ...model, elements }).check({ config: config({ ruleset: "coordination" }), ids: [duct.id] });
    expect(of(findings, "clash-motion-untested")).toContainEqual(expect.objectContaining({
      elementIds: expect.arrayContaining([part.id, duct.id]), message: expect.stringMatching(/no solid/),
    }));
  });

  it("lintEdit reports simultaneous travel overlap when editing a part type widens its placed parts into another moving part", () => {
    const def = exampleFoldingLeaves();
    const narrow: PartTypeDefinition = { ...def, typeName: "200 x 2100", typeValues: { ...def.typeValues, leaf_width: 200 } };
    const m = new Model();
    withUpgradePolicy(reads, () => {
      m.ok({ type: "place_part", partId: "leaves-a", typeId: "folding-leaves-a", partType: narrow, levelId: "lvl-1", position: { x: 20 * FT, y: 20 * FT }, mark: "FP-A", values: { fold_q: 0 } });
      m.ok({ type: "place_part", partId: "leaves-b", typeId: "folding-leaves-b", partType: narrow, levelId: "lvl-1", position: { x: 20 * FT + 150, y: 20 * FT + 955 }, rotationDeg: 180, mark: "FP-B", values: { fold_q: 0 } });
    });
    const before = m.head;
    const cfg = config({ ruleset: "coordination", scope_radius_ft: 1 });
    const engine = engineFor(before);
    expect(of(check(before), "clash-motion-untested")).toEqual([]);
    const changedIds = withUpgradePolicy(reads, () => m.ok({ type: "set_parameters", id: "folding-leaves-a", scope: "type", values: { leaf_width: 1200 } }));
    expect(changedIds).toEqual(["folding-leaves-a"]);
    const block = lintEdit(engine, { before, after: m.head, changedIds, options: { config: cfg }, budgetMs: 60_000 });
    expect(block.new).toContainEqual(expect.objectContaining({ rule: "clash-motion-untested", msg: expect.stringMatching(/simultaneous travel/) }));
  });

  it("ignores a coarse-only imported feature at medium detail", () => {
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const body = { fileId: "file-coarse", format: "gltf" as const, contentHash: "sha256:coarse", mmPerUnit: 1 };
    const coarseOnly: PartTypeDefinition = { ...def, model: { ...def.model, features: [...def.model.features, {
      kind: "imported" as const, id: "coarse", name: "Coarse insert", operation: "join" as const, visibility: ["coarse"] as const, body, at: { x: 0, y: 0, z: 0 },
    }], bodies: def.model.bodies.map((b) => b.id === "first" ? { ...b, features: [...b.features, "coarse"] } : b) } };
    const model = withLeaves(0, null, coarseOnly).head;
    const part = model.elements["leaves-1"];
    if (part?.kind !== "part") throw new Error("missing part");
    const shape = elementShape(model.elements, part, () => 0);
    expect(shape).toBeDefined();
    expect(shape?.unavailable).toBeUndefined();
    const sweep = coarseOnly.positions?.find((p) => p.role === "travel")?.sweep;
    if (!sweep) throw new Error("missing travel");
    expect("refusedAt" in partSweep(coarseOnly, part.values, sweep, "medium")).toBe(false);
    expect(of(check(model), "clash-motion-untested").some((f) => f.elementIds.includes(part.id))).toBe(false);
  });

  it("warns about a mover beside a fine-only join that extends beyond medium bounds", () => {
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const leaf = def.model.features.find((f) => f.id === "first_leaf");
    if (!leaf || leaf.kind !== "extrude") throw new Error("missing leaf");
    // The 500 mm cabinet clears even the overhead track. Only its fine handle reaches the leaf.
    const obstacle: PartTypeDefinition = { ...def, positions: [], model: { ...def.model, schema: 2, features: [
      { ...leaf, id: "cabinet", start: 2500, end: 3000 },
      { ...leaf, id: "fine_handle", name: "Fine handle", visibility: ["fine"], start: 2050, end: 2550 },
    ] } };
    const m = withLeaves(0, null);
    withUpgradePolicy(reads, () => m.ok({ type: "place_part", partId: "fine-obstacle", typeId: "fine-obstacle-type", partType: obstacle, levelId: "lvl-1", position: { x: 20 * FT, y: 20 * FT }, mark: "FH-1", values: { fold_q: 0 } }));
    const part = m.head.elements["fine-obstacle"];
    if (part?.kind !== "part") throw new Error("missing obstacle");
    const shape = elementShape(m.head.elements, part, () => 0);
    expect(shape).toBeDefined();
    expect(shape?.unavailable).toMatch(/Fine handle.*fine-detail only/);
    expect(shape?.box.min.z).toBeLessThanOrEqual(2050);
    expect(shape?.box.max.z).toBeGreaterThanOrEqual(3000);
    expect(of(check(m.head), "clash-motion-untested")).toContainEqual(expect.objectContaining({
      elementIds: expect.arrayContaining(["leaves-1", "fine-obstacle"]),
    }));
  });

  it("reports an unloaded fine-only imported join as unavailable to medium motion checks", () => {
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const body = { fileId: "file-fine", format: "gltf" as const, contentHash: "sha256:fine", mmPerUnit: 1 };
    const imported: PartTypeDefinition = { ...def, model: { ...def.model, features: [...def.model.features, {
      kind: "imported" as const, id: "fine_import", name: "Fine imported join", operation: "join" as const, visibility: ["fine"] as const, body, at: { x: 0, y: 0, z: 0 },
    }], bodies: def.model.bodies.map((b) => b.id === "first" ? { ...b, features: [...b.features, "fine_import"] } : b) } };
    const model = withLeaves(0, null, imported).head;
    const part = model.elements["leaves-1"];
    if (part?.kind !== "part") throw new Error("missing part");
    const shape = elementShape(model.elements, part, () => 0);
    expect(shape).toBeDefined();
    expect(shape?.unavailable).toMatch(/Fine imported join.*isn't loaded/);
    expect(of(check(model), "clash-motion-untested")).toContainEqual(expect.objectContaining({ elementIds: [part.id] }));
  });

  it("keeps a fine-only cut available and does not warn that its medium sweep was missed", () => {
    const def = exampleFoldingLeaves();
    if (!def.model || !isPartModel3(def.model)) throw new Error("schema 3");
    const rail = def.model.features.find((f) => f.id === "track_rail");
    if (!rail || rail.kind !== "extrude") throw new Error("missing rail");
    const fineCut: PartTypeDefinition = { ...def, model: { ...def.model, features: [...def.model.features, {
      ...rail, id: "fine_groove", name: "Fine groove", operation: "cut" as const, visibility: ["fine"] as const,
    }], bodies: def.model.bodies.map((b) => b.features.includes("track_rail") ? { ...b, features: [...b.features, "fine_groove"] } : b) } };
    const model = withLeaves(0, null, fineCut).head;
    const part = model.elements["leaves-1"];
    if (part?.kind !== "part") throw new Error("missing part");
    const shape = elementShape(model.elements, part, () => 0);
    expect(shape).toBeDefined();
    expect(shape?.unavailable).toBeUndefined();
    expect(of(check(model), "clash-motion-untested").some((f) => f.elementIds.includes(part.id))).toBe(false);
  });
  it("withholds a medium clearance when a fine-only join fills the recess around a moving leaf", () => {
    const def = exampleFoldingLeaves();
    const model = def.model;
    if (!model || !isPartModel3(model)) throw new Error("schema 3");
    const mover = { ...def, typeValues: { ...def.typeValues, leaf_height: 100 } };
    const report = (fill: "empty" | "visible" | "fine-only") => {
      const block = { id: "front", name: "Cabinet front", kind: "extrude", operation: "join", profile: "first_outline", start: 0, end: 220 } as const;
      const cabinet: PartTypeDefinition = {
        ...def, positions: [], model: {
          schema: 2, id: "recess-cabinet", referencePlanes: model.referencePlanes, sketches: model.sketches,
          profiles: model.profiles, planDisplay: "model", symbols: [], types: [],
          features: [block, { ...block, id: "back", profile: "second_outline" },
            { ...block, id: "recess", name: "Leaf recess", operation: "cut", start: -1, end: 180 },
            ...(fill === "empty" ? [] : [{ ...block, id: "fill", name: "Recess handle", start: 20, end: 80,
              ...(fill === "fine-only" ? { visibility: ["fine" as const] } : {}) }])],
        },
      };
      // At q=0 the leaf ends 100 mm inside the opening. The roof clears the track,
      // and the back starts another 1200 mm beyond the opening.
      const m = withLeaves(0, null, mover);
      withUpgradePolicy(reads, () => m.ok({
        type: "place_part", partId: "cabinet", typeId: "cabinet-type", partType: cabinet,
        levelId: "lvl-1", position: { x: 20 * FT + 2300, y: 20 * FT }, mark: "RC-1",
      }));
      if (fill === "fine-only") {
        const obstacle = m.head.elements.cabinet;
        if (obstacle?.kind !== "part") throw new Error("missing cabinet");
        expect(elementShape(m.head.elements, obstacle, () => 0)?.unavailable).toMatch(/Recess handle.*fine-detail only/);
      }
      return check(m.head).filter((f) => f.elementIds.includes("cabinet") && f.elementIds.includes("leaves-1"));
    };
    expect(of(report("empty"), "clash-motion")).toHaveLength(0);
    expect(of(report("visible"), "clash-motion").length).toBeGreaterThan(0);
    expect(of(report("fine-only"), "clash-motion-untested")).toContainEqual(expect.objectContaining({
      message: expect.stringMatching(/Recess handle.*fine-detail only/),
    }));
  });

});
