/**
 * @jest-environment node
 *
 * Print Proof: a printed sheet checked against the model that printed it.
 * Tiny models, one lie each: two tags printed on top of each other (#718),
 * an L-shaped space whose default label lands outside it (#746, left for its
 * good-first fix: this only detects it), a tag that agrees with its host, and
 * a metric model whose dimension still prints feet and inches (#659).
 */
import { DEFAULT_SETTINGS, commandSchema, estimatedTextBox, executeCommand, exampleFloorDrain, imperialUnitIn, isNominalSize, sheetProof, type ModelState } from "../src";

const FT = 304.8;

function run(model: ModelState, command: Record<string, unknown> & { type: string }): ModelState {
  const r = executeCommand(model, commandSchema.parse(command));
  if (!r.ok) throw new Error(`${command.type} refused: ${r.error.message}`);
  return { ...r.model, revision: (model.revision + 1) as ModelState["revision"] };
}

/** A level, a 1/4" plan of a 40 x 30 ft crop, placed on sheet A-101. */
function sheetWithPlan(): ModelState {
  let m: ModelState = { modelId: "proof", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS };
  m = run(m, { type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 });
  m = run(m, { type: "create_view", viewId: "v-plan", name: "Level 1", viewType: "floor_plan", props: { level: "Level 1", scale: 48 }, crop: { min: { x: -5 * FT, y: -5 * FT }, max: { x: 35 * FT, y: 25 * FT } } });
  m = run(m, { type: "create_sheet", sheetId: "s-1", number: "A-101", name: "Plan" });
  m = run(m, { type: "place_viewport", viewportId: "vp-1", sheetId: "s-1", viewId: "v-plan", center: { x: 300, y: 250 } });
  return m;
}

function withDrains(m: ModelState): ModelState {
  m = run(m, { type: "place_part", partId: "fd-1", typeId: "test.drain", partType: exampleFloorDrain(), levelId: "L1", discipline: "plumbing", position: { x: 10 * FT, y: 10 * FT }, mark: "FD-1" });
  m = run(m, { type: "place_part", partId: "fd-2", typeId: "test.drain", levelId: "L1", discipline: "plumbing", position: { x: 11 * FT, y: 10 * FT }, mark: "FD-2" });
  return m;
}

const kinds = (m: ModelState, kind: string) => sheetProof(m, "s-1").findings.filter((f) => f.kind === kind);

describe("sheetProof", () => {
  it("estimates a text box from its anchor and cap height", () => {
    const box = estimatedTextBox({ text: "WC-1", at: { x: 100, y: 50 }, size: 2.5, anchor: "middle" });
    expect(box[0]!.y).toBeCloseTo(47.5);
    expect(box[2]!.y).toBeCloseTo(50);
    expect(box[0]!.x + box[1]!.x).toBeCloseTo(200);
    expect(imperialUnitIn(`10'-6"`)).toBe("ft-in");
    expect(imperialUnitIn("126 ft²")).toBe("sq ft");
    expect(imperialUnitIn("3200 mm")).toBeNull();
    expect(imperialUnitIn("REQ ESP 0.26 in. w.g.")).toBeNull();
    expect(isNominalSize(`4" PVC`)).toBe(true);
    expect(isNominalSize(`3/4" EMT`)).toBe(true);
    expect(isNominalSize(`16"x12"`)).toBe(false);
  });

  it("flags two tags printed on top of each other as a collision, naming both tags and the paper spot", () => {
    let m = withDrains(sheetWithPlan());
    // Both heads 100 mm apart in the model: 2 mm on paper at 1:48, so the estimated boxes cross.
    m = run(m, { type: "add_drawing_item", itemId: "tag-1", ownerId: "v-plan", shape: "tag", points: [{ x: 10 * FT, y: 14 * FT }], tag: { elementId: "fd-1", template: "mark", leader: false } });
    m = run(m, { type: "add_drawing_item", itemId: "tag-2", ownerId: "v-plan", shape: "tag", points: [{ x: 10 * FT + 100, y: 14 * FT }], tag: { elementId: "fd-2", template: "mark", leader: false } });
    const hits = kinds(m, "collision").filter((f) => f.ids.includes("tag-1") && f.ids.includes("tag-2"));
    expect(hits).toHaveLength(1);
    expect(hits[0]!.viewId).toBe("v-plan");
    expect(sheetProof(m, "s-1").crowdedLabels).toBe(2);
    expect(hits[0]!.message).toMatch(/estimated boxes of "FD-1" \(tag tag-1\) and "FD-2" \(tag tag-2\)|estimated boxes of "FD-2" \(tag tag-2\) and "FD-1" \(tag tag-1\)/);
    expect(hits[0]!.at.x).toBeGreaterThan(0);
    expect(hits[0]!.at.y).toBeGreaterThan(0);
    // 7.25 mm apart on paper the boxes only touch (0.5 mm): tight, not a collision.
    m = run(m, { type: "update_drawing_item", itemId: "tag-2", points: [{ x: 10 * FT + 7.25 * 48, y: 14 * FT }] });
    expect(kinds(m, "collision").filter((f) => f.ids.includes("tag-2"))).toEqual([]);
    expect(kinds(m, "tight").filter((f) => f.ids.includes("tag-1") && f.ids.includes("tag-2"))).toHaveLength(1);
    // Pulled 3 ft apart (18 mm on paper) they print clear.
    m = run(m, { type: "update_drawing_item", itemId: "tag-2", points: [{ x: 13 * FT + 100, y: 14 * FT }] });
    expect(sheetProof(m, "s-1").findings.filter((f) => f.ids.includes("tag-2"))).toEqual([]);
  });

  it("flags an L-shaped space whose default label prints outside it (#746), not the rectangle beside it", () => {
    let m = sheetWithPlan();
    // Vertex average (8 ft, 8 ft) sits in the cutout, where the closet is.
    const hall = [{ x: 0, y: 0 }, { x: 20 * FT, y: 0 }, { x: 20 * FT, y: 4 * FT }, { x: 4 * FT, y: 4 * FT }, { x: 4 * FT, y: 20 * FT }, { x: 0, y: 20 * FT }];
    const closet = [{ x: 5 * FT, y: 5 * FT }, { x: 11 * FT, y: 5 * FT }, { x: 11 * FT, y: 11 * FT }, { x: 5 * FT, y: 11 * FT }];
    m = run(m, { type: "create_space", spaces: [{ spaceId: "sp-hall", levelId: "L1", number: "100", name: "Hall", outline: hall }, { spaceId: "sp-closet", levelId: "L1", number: "101", name: "Closet", outline: closet }] });
    const off = kinds(m, "label_off_host");
    expect(off.map((f) => f.ids)).toEqual([["sp-hall"]]);
    expect(off[0]!.message).toMatch(/space Hall \("HALL", "100"\) prints outside its outline/);
    // The two labels share the same spot: the overlap check sees it too.
    expect(kinds(m, "collision").some((f) => f.ids.includes("sp-hall") && f.ids.includes("sp-closet"))).toBe(true);
  });

  it("passes a tag whose text is its host's mark, and flags one that prints '?' for a host with no mark", () => {
    let m = withDrains(sheetWithPlan());
    m = run(m, { type: "add_drawing_item", itemId: "tag-1", ownerId: "v-plan", shape: "tag", points: [{ x: 10 * FT, y: 14 * FT }], tag: { elementId: "fd-1", template: "mark", leader: false } });
    expect(sheetProof(m, "s-1").findings).toEqual([]);
    m = run(m, { type: "place_part", partId: "fd-3", typeId: "test.drain", levelId: "L1", discipline: "plumbing", position: { x: 25 * FT, y: 10 * FT } });
    m = run(m, { type: "add_drawing_item", itemId: "tag-3", ownerId: "v-plan", shape: "tag", points: [{ x: 25 * FT, y: 14 * FT }], tag: { elementId: "fd-3", template: "mark", leader: false } });
    const bad = kinds(m, "value_mismatch");
    expect(bad.map((f) => f.ids)).toEqual([["tag-3", "fd-3"]]);
    expect(bad[0]!.message).toMatch(/tag prints "\?"/);
  });

  it("on a metric model, flags a dimension that still prints feet and inches; the imperial model is clean", () => {
    let m = withDrains(sheetWithPlan());
    m = run(m, { type: "add_drawing_item", itemId: "dim-1", ownerId: "v-plan", shape: "dimension", points: [{ x: 0, y: 2 * FT }, { x: 20 * FT, y: 2 * FT }], dim: { kind: "linear", direction: "horizontal", offsetMm: 6 } });
    expect(kinds(m, "unit_leak")).toEqual([]);
    const metric = run(m, { type: "set_model_unit_system", unitSystem: "metric", expected: "imperial" });
    const leaks = kinds(metric, "unit_leak").filter((f) => f.ids.includes("dim-1"));
    expect(leaks).toHaveLength(1);
    expect(leaks[0]!.source).toBe("generated");
    expect(leaks[0]!.message).toMatch(/metric model prints ft-in \(generated\): "20'-0"" \(dimension dim-1\)/);
  });
});
