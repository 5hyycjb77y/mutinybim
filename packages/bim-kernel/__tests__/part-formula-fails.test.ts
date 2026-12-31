/**
 * @jest-environment node
 *
 * One part whose plan symbol or connector formula can't be worked out used to
 * stop its whole plan, and every sheet showing it. The edit is refused now, as
 * it is for 3D geometry, and a model that already holds such a part still
 * draws: that part is its own body with a note naming it, and the rest is as it was.
 */
import { asElementId, buildSheetSceneFor, buildViewScene, executeCommand, withUpgradePolicy, type BimElement, type Command, type ModelState, type PartTypeDefinition } from "../src";
import { elementSolid } from "../src/drawing/solids";
import { Log, twoLevels } from "./a13a-fixtures";

const ratio = { formula: "gap / n" };
const duct = (over: Partial<PartTypeDefinition["connectors"][number]>): PartTypeDefinition["connectors"][number] => ({
  id: "out", label: "Outlet", domain: "duct", systemKind: "exhaust_air", position: [0, 200, 200], direction: [0, 1, 0], shape: "round", diameter: 100, ...over,
});
const type = (over: Partial<PartTypeDefinition> = {}): PartTypeDefinition => ({
  familyName: "Made up", typeName: "Unit", category: "generic", tagFields: ["mark"], source: { kind: "script" }, connectors: [],
  typeParams: [{ name: "gap", label: "Gap", kind: "length" }], typeValues: { gap: 100 },
  instanceParams: [{ name: "n", label: "Count", kind: "number", default: 2 }, { name: "load", label: "Load", kind: "number" }],
  geometry: [{ kind: "box", center: [0, 0, 200], size: [400, 400, 400] }], symbol: [{ kind: "circle", center: [0, 0], radius: 90 }],
  ...over,
});
const badSymbol = type({ symbol: [{ kind: "circle", center: [0, 0], radius: ratio }] });

function drawn(definition: PartTypeDefinition): Log {
  const m = twoLevels("part-formula-fails");
  m.ok({ type: "save_part_types", label: "Made-up part", types: [{ typeId: "t", definition }] });
  m.ok({ type: "place_part", partId: "good", typeId: "t", levelId: "L1", position: { x: -1000, y: 0 }, mark: "U-1" });
  m.ok({ type: "place_part", partId: "bad", typeId: "t", levelId: "L1", position: { x: 1000, y: 0 }, mark: "U-2" });
  m.ok({ type: "create_view", viewId: "plan", name: "Plan", viewType: "floor_plan", crop: { min: { x: -2000, y: -2000 }, max: { x: 2000, y: 2000 } }, props: { discipline: "architecture", level: "Level 1", scale: 48 } });
  m.ok({ type: "create_sheet", sheetId: "s", number: "A-1", name: "Plan" });
  m.ok({ type: "place_viewport", viewportId: "vp", sheetId: "s", viewId: "plan", center: { x: 300, y: 300 } });
  return m;
}
/** The model as an older version saved it: the value is there, and no edit was checked. */
const held = (m: ModelState, values: Record<string, number>, id = "bad"): ModelState => ({ ...m, elements: { ...m.elements, [id]: { ...m.elements[id], values } as BimElement } });
const set = (n: number): Command => ({ type: "set_parameters", id: "bad", scope: "instance", values: { n } });
const refusal = (m: ModelState, command: Command): string => {
  const r = withUpgradePolicy(() => true, () => executeCommand(m, command));
  return r.ok ? "" : r.error.message;
};
const plan = (m: ModelState) => {
  const { primitives } = buildViewScene(m, "plan").scene;
  return { lines: primitives.filter((p) => p.kind === "line").length, words: primitives.flatMap((p) => (p.kind === "text" ? [p.text] : [])) };
};

describe("an edit that leaves a formula with no answer", () => {
  it.each<[string, PartTypeDefinition, string]>([
    ["a symbol", badSymbol, "U-2: with these values its plan symbol can't be worked out: Division by zero"],
    ["a connector's size", type({ connectors: [duct({ diameter: ratio })] }), 'U-2: with these values its connector "Outlet" can\'t be worked out: Division by zero'],
    ["a connector's position", type({ connectors: [duct({ position: [ratio, 0, 0] })] }), 'U-2: with these values its connector "Outlet" can\'t be worked out: Division by zero'],
    ["a connector's flow", type({ connectors: [duct({ flow: ratio })] }), 'U-2: with these values its connector "Outlet" can\'t be worked out: Division by zero'],
    ["the 3D geometry, as before", type({ geometry: [{ kind: "box", center: [0, 0, 200], size: [ratio, 400, 400] }] }), "U-2: with these values its geometry is invalid: Division by zero"],
  ])("is refused for %s", (_name, definition, message) => {
    const m = drawn(definition);
    expect(refusal(m.head, set(0))).toBe(message);
    expect(refusal(m.head, set(4))).toBe("");
  });

  it("is refused when a type edit leaves a placed part so, and when a new part is placed so", () => {
    const m = drawn(type());
    expect(refusal(m.head, { type: "save_part_types", label: "Edit", types: [{ typeId: "t", definition: { ...badSymbol, typeValues: { gap: 100 }, instanceParams: [{ name: "n", label: "Count", kind: "number", default: 0 }] } }] })).toMatch(/plan symbol can't be worked out: Division by zero$/);
    const ok = drawn(badSymbol);
    expect(refusal(ok.head, { type: "place_part", partId: "new", typeId: "t", levelId: "L1", position: { x: 0, y: 0 }, mark: "U-3", values: { n: 0 } })).toBe("U-3: with these values its plan symbol can't be worked out: Division by zero");
  });

  it("isn't refused for a rating whose load isn't given yet, or for a symbol line these values don't show", () => {
    expect(plan(drawn(type({ connectors: [duct({ flow: { formula: "load * 2" } })] })).head).words).toEqual(["U-1", "U-2"]);
    const m = drawn(type({ instanceParams: [{ name: "n", label: "Count", kind: "number", default: 2 }], symbol: [{ kind: "circle", center: [0, 0], radius: 90 }, { kind: "circle", center: [0, 0], radius: ratio, when: { param: "n", truthy: true } }] }));
    expect(refusal(m.head, set(0))).toBe("");
  });

  it("a type whose defaults give no answer can still be saved, and placed with a value that works", () => {
    const m = twoLevels("part-formula-fails-default");
    m.ok({ type: "save_part_types", label: "Made-up part", types: [{ typeId: "t", definition: { ...badSymbol, connectors: [duct({ diameter: ratio })], instanceParams: [{ name: "n", label: "Count", kind: "number" }] } }] });
    m.ok({ type: "place_part", partId: "p", typeId: "t", levelId: "L1", position: { x: 0, y: 0 }, values: { n: 4 } });
  });
});

describe("a model that already holds such a part", () => {
  it("draws the plan and its sheet: the good part as before, the other as its body, named", () => {
    const before = drawn(badSymbol).head;
    const model = held(before, { n: 0 });
    // Each circle is 24 or 32 lines; the bad part is its box's four sides instead.
    const circle = plan(before).lines / 2;
    expect(plan(model)).toEqual({ lines: circle + 4, words: expect.arrayContaining(["U-1", "U-2", "U-2: FIX FORMULA"]) });
    const sheet = buildSheetSceneFor(model, "s", { projectName: "Synthetic", projectNumber: "1", firmName: "Test" });
    expect(sheet.primitives.flatMap((p) => (p.kind === "text" ? [p.text] : []))).toContain("U-2: FIX FORMULA");
  });

  it("names a part with no mark by its type", () => {
    const m = drawn(badSymbol).head;
    const model = held({ ...m, elements: { ...m.elements, bad: { ...m.elements["bad"], mark: "" } as BimElement } }, { n: 0 });
    expect(plan(model).words).toContainEqual(expect.stringMatching(/^Made up: FIX FORMULA$/));
  });

  it("draws the part and builds its solid when only a connector's size fails", () => {
    const before = drawn(type({ connectors: [duct({ diameter: ratio })] })).head;
    const model = held(before, { n: 0 });
    expect(plan(model)).toEqual(plan(before));
    expect(elementSolid(model, model.elements["bad"]!, 0)?.pieces).toHaveLength(1);
  });

  it("leaves off a hood whose opening has no size, and says so", () => {
    const before = drawn(type({ connectors: [duct({ diameter: ratio, intake: "hood" })] })).head;
    const model = held(before, { n: 0 });
    expect(elementSolid(before, before.elements["bad"]!, 0)?.pieces).toHaveLength(2);
    expect(elementSolid(model, model.elements["bad"]!, 0)?.pieces).toHaveLength(1);
    expect(plan(model).words).toEqual(expect.arrayContaining(["U-2: FIX FORMULA"]));
  });

  it("takes the edit that puts it right, and draws as before", () => {
    const before = drawn(badSymbol).head;
    const model = held(before, { n: 0 });
    expect(refusal(model, { type: "move_elements", ids: [asElementId("bad")], delta: { x: 10, y: 0 } })).not.toBe("");
    const fixed = executeCommand(model, set(2));
    if (!fixed.ok) throw new Error(fixed.error.message);
    expect(plan(fixed.model)).toEqual(plan(before));
  });
});
