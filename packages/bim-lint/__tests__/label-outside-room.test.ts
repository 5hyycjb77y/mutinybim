// SPDX-License-Identifier: Apache-2.0
/**
 * @jest-environment node
 *
 * A tag placed for a room but printing outside it, with no leader back, shows in the Checks panel. Print Proof already
 * found it; the everyday check didn't. The label a plan prints by itself already lands inside the room.
 */
import type { Command, Sheet, ViewElement, Viewport } from "@permitzip/bim-kernel";
import { config, engineFor, FT, id, Model } from "./fixtures";

const meta = { version: 0, authoredRev: {} };
const docs = { partition: { level: "project", zone: "documents", discipline: "mechanical" as const } };

function view(viewId: string): ViewElement {
  return { ...meta, ...docs, id: id(viewId), kind: "view", name: viewId, viewType: "floor_plan", cropMin: { x: 0, y: 0 }, cropMax: { x: 60 * FT, y: 40 * FT }, props: { level: "Level 1" } } as ViewElement;
}
function sheet(sheetId: string): Sheet {
  return { ...meta, ...docs, id: id(sheetId), kind: "sheet", number: "A-101", title: "Plan", viewIds: [] } as Sheet;
}
function viewport(vpId: string, sheetId: string, viewId: string): Viewport {
  return { ...meta, ...docs, id: id(vpId), kind: "viewport", sheetId: id(sheetId), viewId: id(viewId), center: { x: 300, y: 250 }, size: { x: 300, y: 200 }, scale: 48 } as Viewport;
}

const pt = (x: number, y: number) => ({ x: x * FT, y: y * FT });
/** An L-shaped hall. (8, 8) is in the empty corner of the L; (2, 10) is in the hall. */
const L_HALL = [pt(0, 0), pt(20, 0), pt(20, 4), pt(4, 4), pt(4, 20), pt(0, 20)];

/** The hall on a plan on a sheet, with a tag placed at `at`, or only the label the plan prints by itself. */
function planWith(at?: { x: number; y: number }, leader = false) {
  const m = new Model();
  m.put(view("v-a"), sheet("s-1"), viewport("vp-a", "s-1", "v-a"));
  m.ok({ type: "create_space", spaces: [{ spaceId: "sp-hall", levelId: "lvl-1", number: "100", name: "Hall", outline: L_HALL }] } as Command);
  if (at) m.ok({ type: "add_drawing_item", itemId: "tag-hall", ownerId: "v-a", shape: "tag", points: [at], tag: { elementId: "sp-hall", template: "auto", leader } } as Command);
  return m;
}

const found = (m: Model, rule = "label-outside-room", ruleset: "default" | "documents" = "documents") =>
  engineFor(m.head).check({ config: config({ ruleset }), projectName: "Hilltop Bistro" }).filter((f) => f.rule === rule);

describe("a room label printed outside its room", () => {
  it.each(["documents", "default"] as const)("is named with its room and where it prints, in the %s checks", (ruleset) => {
    const hits = found(planWith(pt(8, 8)), "label-outside-room", ruleset);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.message).toMatch(/^Sheet A-101: 1 label prints outside its room; space Hall \("HALL", "100"\) at \d+, \d+ mm$/);
    expect(hits[0]!.elementIds).toEqual(expect.arrayContaining([id("s-1"), id("sp-hall"), id("tag-hall")]));
    expect(hits[0]!.fix?.hint).toMatch(/leader/);
  });

  it.each([
    ["the label the plan prints by itself", planWith],
    ["a tag inside the room", () => planWith(pt(2, 10))],
    ["a tag outside with a leader back to it", () => planWith(pt(8, 8), true)],
  ])("is quiet for %s", (_name, make) => {
    expect(found(make())).toEqual([]);
  });

  it("isn't also called a collision", () => {
    expect(found(planWith(pt(8, 8)), "labels-collide-on-sheet")).toEqual([]);
  });

  it("clears once the tag is moved into the room", () => {
    const m = planWith(pt(8, 8));
    const engine = engineFor(m.head);
    const now = () => engine.check({ config: config({ ruleset: "documents" }), projectName: "Hilltop Bistro" }).filter((f) => f.rule === "label-outside-room").length;
    expect(now()).toBe(1);
    m.ok({ type: "update_drawing_item", itemId: "tag-hall", points: [pt(2, 10)] } as Command);
    engine.build(m.head);
    expect(now()).toBe(0);
  });
});
