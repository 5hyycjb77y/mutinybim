/** @jest-environment node */
import { asElementId, type ModelState, type PartTypeDefinition } from "@permitzip/bim-kernel";
import { installFirstPartyPacks } from "@permitzip/bim-kernel/packs";
import { DEFAULT_LINT_CONFIG, LintEngine, type Finding } from "@permitzip/bim-lint";
import { PLUMBING_GAS_PACK, outfallFixCommand, outfallWalk, outfallWalkFindingsAt } from "../src";
import { drainageRules } from "../src/lint/drainage";
import { DrainageBuilding, SEWER_CONNECTION } from "../../bim-kernel/__tests__/drainage-fixtures";
import { combDrain } from "./sewer-comb-fixture";
import { FT, SewerSite } from "./p13-fixtures";

// Two independent branches on one floor, each joined to its own
// inlet. Only the second branch rises toward the outfall. All data is invented.
const OUTFALL = asElementId("outfall");
const TYPE: PartTypeDefinition = {
  ...SEWER_CONNECTION,
  familyName: "Sample drainage node",
  typeName: "Two inlets",
  connectors: ["a", "b"].map((id, i) => ({
    id, label: `Inlet ${id}`, domain: "pipe", systemKind: "sanitary",
    position: [-300, i * 400, 0], direction: [-1, 0, 0], shape: "round",
    diameter: 50.8, flowDirection: "in",
  })),
};
const SIZE = { shape: "pipe", nominalMm: 50.8, material: "pvc", spec: "dwv_sch40" } as const;
const SYSTEM = { id: "sample-sanitary", kind: "sanitary", name: "Sample sanitary" } as const;
const ORDER = ["falling", "rising"] as const;

function branches(
  order: readonly (typeof ORDER[number])[] = ORDER,
  allFalling = false,
  values: Record<string, number | string | boolean> = { sewer_invert: 2800, sewer_rim: -100, elevation_confidence: "verified" },
): ModelState {
  const s = new DrainageBuilding();
  s.ok({ type: "place_part", partId: OUTFALL, typeId: "outfall-type", partType: TYPE,
    levelId: "lvl-1", position: { x: 6500, y: 12000 }, offsetMm: 3000, mark: "OUTFALL", values });
  for (const id of order) {
    const rising = id === "rising";
    s.ok({ type: "route_run", idPrefix: id, levelId: "lvl-1", domain: "pipe", size: SIZE, system: SYSTEM,
      elevationMm: 3000, slopeInPerFt: 0.25, flow: rising && !allFalling ? "against_points" : "with_points",
      points: [{ x: 1200, y: rising ? 12400 : 12000 }], to: { kind: "part", partId: OUTFALL, connectorId: rising ? "b" : "a" } });
  }
  return s.head;
}

function lint(model: ModelState): Finding[] {
  const engine = new LintEngine(drainageRules);
  engine.build(model, []);
  return engine.check({ config: { ...DEFAULT_LINT_CONFIG, ruleset: "issue" } }).filter((f) => f.rule === "sewer-walk");
}

describe("sewer walk checks every branch", () => {
  beforeAll(() => installFirstPartyPacks([PLUMBING_GAS_PACK]));

  it.each([
    { name: "falling branch connected first", order: ORDER },
    { name: "rising branch connected first", order: [...ORDER].reverse() },
  ])("retains the uphill sibling in the walk and lint: $name", ({ order }) => {
    const model = branches(order);
    const falling = outfallWalk(model, asElementId("falling-s1"));
    const rising = outfallWalk(model, asElementId("rising-s1"));
    expect(falling.outfall?.elementId).toBe(OUTFALL);
    expect(falling.profile[0]?.slopeInPerFt).toBeCloseTo(0.25);
    expect(falling.findings).toEqual([]);
    expect(rising.outfall?.elementId).toBe(OUTFALL);
    expect(rising.profile[0]?.slopeInPerFt).toBeCloseTo(-0.25);
    expect(rising.findings).toEqual([expect.objectContaining({ code: "runs_uphill", selectIds: ["rising-s1"] })]);

    expect(outfallWalkFindingsAt(model, OUTFALL)).toEqual(rising.findings);
    expect(lint(model)).toEqual([expect.objectContaining({ severity: "error", message: rising.findings[0]?.message, elementIds: ["rising-s1", OUTFALL].sort() })]);
  });

  it("keeps two falling siblings clear", () => {
    const model = branches(ORDER, true);
    expect(outfallWalkFindingsAt(model, OUTFALL)).toEqual([]);
    expect(lint(model)).toEqual([]);
  });

  it("keeps equal-worded findings and fixes for different branch targets", () => {
    const model = branches(ORDER, true, { sewer_invert: 2800, sewer_rim: 100, elevation_confidence: "verified" });
    const findings = outfallWalkFindingsAt(model, OUTFALL);
    expect(findings).toHaveLength(2);
    expect(findings.map((f) => [f.code, f.selectIds, f.fix?.at]).sort()).toEqual([
      ["backwater_required", ["falling-s1"], "falling-s1"],
      ["backwater_required", ["rising-s1"], "rising-s1"],
    ]);
    expect(new Set(findings.map((f) => f.message)).size).toBe(1);
    expect(lint(model).map((f) => f.elementIds).sort()).toEqual([["falling-s1", OUTFALL], ["rising-s1", OUTFALL].sort()]);
  });

  it("says a missing outfall invert and rim once even when both branches reach it", () => {
    const model = branches(ORDER, true, {});
    const findings = outfallWalkFindingsAt(model, OUTFALL);
    expect(findings.map((f) => [f.code, f.selectIds])).toEqual([["invert_missing", [OUTFALL]], ["rim_missing", [OUTFALL]]]);
  });

  it("offers a valve only on the unprotected head of a shared basement drain", () => {
    const s = new SewerSite();
    s.manhole({ invertFt: -15, rimFt: -2 });
    s.drawDrain();
    const trunk = s.segments[0]!;
    s.ok({ type: "route_run", idPrefix: "side", levelId: "lvl-b", domain: "pipe", size: SIZE,
      system: { id: "san-1", kind: "sanitary", name: "Sanitary" }, elevationMm: 300,
      points: [{ x: 10 * FT, y: 10 * FT }, { x: 10 * FT, y: 0 }], to: { kind: "run_branch", segmentId: trunk } });
    s.linkToPart("mh-1");
    const side = s.head.elements["side-s1"];
    if (side?.kind !== "run_segment") throw new Error("missing side branch");
    const command = outfallFixCommand(s.head, { label: "Place a valve", places: "backwater_valve", at: side.id }, "valve");
    if ("refused" in command) throw new Error(command.refused);
    s.ok(command);
    const valve = s.head.elements.valve;
    if (valve?.kind !== "part") throw new Error("missing valve");
    const inlet = asElementId("protected-head");
    const model: ModelState = { ...s.head, elements: { ...s.head.elements,
      [inlet]: { ...side, id: inlet, links: { end: { elementId: valve.id, port: "in" } } },
      [valve.id]: { ...valve, links: { in: { elementId: inlet, port: "end" }, out: { elementId: side.id, port: "start" } } },
      [side.id]: { ...side, links: { ...side.links, start: { elementId: valve.id, port: "out" } } },
    } };
    expect(outfallWalk(model, inlet).findings).toEqual([]);
    const expected = outfallWalk(model, trunk).findings;
    expect(expected).toEqual([expect.objectContaining({ code: "backwater_required", fix: expect.objectContaining({ at: trunk }) })]);
    expect(outfallWalkFindingsAt(model, asElementId("mh-1"))).toEqual(expected);
    expect(lint(model)).toEqual([expect.objectContaining({ elementIds: [trunk, "mh-1"].sort() })]);
  });

  it("bounds graph reads on a comb with one branch at each trunk segment", () => {
    const count = 64;
    const { model, heads } = combDrain(count);
    let reads = 0;
    const elements = new Proxy(model.elements, { get(target, key, receiver) {
      reads++;
      return Reflect.get(target, key, receiver);
    } });
    const findings = outfallWalkFindingsAt({ ...model, elements }, asElementId("mh-1"));
    expect(findings.map(f => f.fix?.at).sort()).toEqual(heads.sort());
    expect(reads).toBeLessThan(100 * count);
  });

  it("assigns a shared network's head to the same nearest outfall as its individual walk", () => {
    const { model } = combDrain(1);
    const pipe = model.elements["trunk-0"];
    const far = model.elements["mh-1"];
    if (pipe?.kind !== "run_segment" || far?.kind !== "part") throw new Error("missing drain");
    const near = asElementId("mh-2");
    const twoOutfalls = { ...model, elements: { ...model.elements,
      [near]: { ...far, id: near, mark: "MH-2", links: { inlet: { elementId: pipe.id, port: "start" } } },
      [pipe.id]: { ...pipe, links: { ...pipe.links, start: { elementId: near, port: "inlet" } } },
    } };
    const walk = outfallWalk(twoOutfalls, asElementId("side-0"));
    expect(walk.outfall?.elementId).toBe(near);
    expect(walk.findings.map(f => [f.code, f.selectIds])).toEqual([
      ["runs_uphill", [pipe.id]], ["backwater_required", ["side-0"]],
    ]);
    expect(outfallWalkFindingsAt(twoOutfalls, near)).toEqual(walk.findings);
    expect(outfallWalkFindingsAt(twoOutfalls, far.id)).toEqual([]);
  });

  it("says a shared downstream uphill pipe once when more than one head reaches it", () => {
    const s = new SewerSite();
    s.manhole({ invertFt: -12, rimFt: -14 });
    s.drawDrain();
    const trunk = s.segments[0];
    const downstream = s.segments[1];
    if (!trunk || !downstream) throw new Error("missing synthetic drain");
    s.ok({ type: "route_run", idPrefix: "side", levelId: "lvl-b", domain: "pipe", size: SIZE,
      system: { id: "san-1", kind: "sanitary", name: "Sanitary" }, elevationMm: 300,
      points: [{ x: 10 * FT, y: 10 * FT }, { x: 10 * FT, y: 0 }], to: { kind: "run_branch", segmentId: trunk } });
    // Like the adjacent single-drain tests, set the exact centreline heights
    // after routing so this read-only test owns the adverse geometry.
    s.slope([[-300, -400], [-400, -200]]);
    s.linkToPart("mh-1");
    const uphill = { code: "runs_uphill", selectIds: [downstream] };
    for (const head of [trunk, asElementId("side-s1")]) {
      expect(outfallWalk(s.head, head).findings).toEqual([expect.objectContaining(uphill)]);
    }
    expect(outfallWalkFindingsAt(s.head, asElementId("mh-1"))).toEqual([expect.objectContaining(uphill)]);
    expect(lint(s.head)).toEqual([expect.objectContaining({ elementIds: [downstream, "mh-1"] })]);
  });
});
