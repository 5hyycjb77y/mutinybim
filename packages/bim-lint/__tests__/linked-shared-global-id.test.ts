/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { DEFAULT_LINT_CONFIG, LintEngine, type LinkedModelIndex, type RuleDef } from "../src";
import { Model } from "./fixtures";

const LEVEL = "lvl-1";
const at = { level: "Level 1", x_ft: 0, y_ft: 0, z_ft: 0 };

/** One finding on the level for each linked wall. */
const touches: RuleDef = {
  id: "fixture-touch", version: 1, pack: "coordination", severity: "error", title: "Touches a linked wall", scope: "element", kinds: ["level"],
  run(ctx, el) {
    if (el.id !== LEVEL) return;
    for (const m of ctx.linked) for (const e of m.elements) {
      ctx.emit({ rule: "fixture-touch", severity: "error", elementIds: [el.id], linked: [{ modelId: m.modelId, globalId: e.globalId, name: e.name, ifcClass: e.ifcClass }], at, message: `Touches ${m.label}` });
    }
  },
};

const file = (modelId: string, globalId: string, linkId?: string): LinkedModelIndex => ({
  modelId, ...(linkId ? { linkId } : {}), label: modelId, discipline: "structure", storeys: [],
  elements: [{ globalId, storey: null, name: "Wall", ifcClass: "IfcWall", kind: "wall", box: [0, 0, 0, 200, 400, 3000] }],
});

function check(linked: readonly LinkedModelIndex[], accepted: readonly string[] = []) {
  const engine = new LintEngine([touches]);
  engine.build(new Model().head, linked);
  return engine.check({ config: DEFAULT_LINT_CONFIG, accepted: new Set(accepted) });
}
const ids = (linked: readonly LinkedModelIndex[], accepted?: readonly string[]) => check(linked, accepted).map((f) => f.id).sort();

const SHARED = `fixture-touch:${LEVEL}|linked:G`;
const EAST = `fixture-touch:${LEVEL}|linked:east:G`;
const WEST = `fixture-touch:${LEVEL}|linked:west:G`;

it("gives two linked files that share a GlobalId a finding each, in either link order", () => {
  expect(ids([file("east", "G"), file("west", "G")])).toEqual([EAST, WEST]);
  expect(ids([file("west", "G"), file("east", "G")])).toEqual([EAST, WEST]);
});

it("accepts one file's finding without hiding the other's", () => {
  expect(ids([file("east", "G"), file("west", "G")], [EAST])).toEqual([WEST]);
});

it("keeps the id it has always had where only one file holds the GlobalId", () => {
  expect(ids([file("east", "G"), file("west", "H")])).toEqual([SHARED, `fixture-touch:${LEVEL}|linked:H`]);
  expect(check([file("east", "G")])[0]).not.toHaveProperty("previousLinkedId");
});

it("never lets a decision that names no file hide a clash with a file linked later", () => {
  expect(ids([file("east", "G")], [SHARED])).toEqual([]);
  expect(ids([file("east", "G"), file("west", "G")], [SHARED])).toEqual([EAST, WEST]);
  expect(check([file("east", "G"), file("west", "G")]).map((f) => f.previousLinkedId)).toEqual([SHARED, SHARED]);
  expect(ids([file("east", "G"), file("west", "G"), file("north", "G")], [EAST])).toEqual([`fixture-touch:${LEVEL}|linked:north:G`, WEST]);
});

it("names the link, not the version, so a new issue of the file keeps the decision", () => {
  const other = file("west", "G");
  expect(ids([file("east@2", "G", "east"), other])).toEqual(ids([file("east@1", "G", "east"), other]));
});

it("keeps a link's own punctuation from reading as another part of the id", () => {
  expect(ids([file("a|b:c", "G"), file("west", "G")])).toEqual([`fixture-touch:${LEVEL}|linked:a%7Cb%3Ac:G`, WEST]);
});
