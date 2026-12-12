// SPDX-License-Identifier: Apache-2.0
// @mutinybim-bare-kernel: exercise the same boot path as the designer application
import { boot, House } from "../house";
import { blankKitchen, demoKitchenOptions } from "./kitchen-compare-fixture";
import { readKitchen, packFrame, unpackFrame } from "../kitchen-model";
import { islandRuns, stageScheme } from "../scheme-stage";
import { starterSchemes } from "../schemes";

beforeAll(boot);

function fixture() {
  const commands: object[] = [{ type: "create_level", levelId: "floor", name: "Floor", elevationMm: 0 }];
  const wall = (elementId: string, x: number, y: number, dx: number, dy: number) => commands.push({
    type: "create_element", elementId, levelId: "floor", kind: "wall",
    placement: { kind: "line", start: { x, y }, end: { x: x + dx, y: y + dy } }, size: { thicknessMm: 100, heightMm: 2700 },
  });
  const names = ["Entry / hall", "Living / dining", "Family / kitchen", "Laundry"];
  for (let i = 0; i <= names.length; i++) wall("wall-" + i, i * 6500, 0, 0, 5000);
  for (const [i, name] of names.entries()) {
    const x = 6500 * i;
    wall("south-" + i, x, 0, 6500, 0);
    wall("north-" + i, x, 5000, 6500, 0);
    commands.push(
      { type: "place_space_in_walls", spaceId: "room-" + i, levelId: "floor", seed: { x: x + 1000, y: 1000 }, name },
      { type: "create_element", elementId: "slab-" + i, levelId: "floor", kind: "slab", size: { thicknessMm: 25 },
        placement: { kind: "area", outline: [{ x, y: 0 }, { x: x + 6500, y: 0 }, { x: x + 6500, y: 5000 }, { x, y: 5000 }] } },
    );
  }
  const h = new House(blankKitchen()), r = h.run(commands);
  if ("error" in r) throw Error(r.error);
  const doors = Object.fromEntries([1, 2].map(i => ["door-" + i, {
    kind: "opening", openingType: "door", id: "door-" + i, mark: "Door " + i, version: 1, authoredRev: {}, hostId: "wall-" + i,
    offset: 2500, width: 56.5 * 25.4, height: 80 * 25.4, position: { x: i * 6500, y: 2500 },
  }]));
  return { ...r.state, elements: { ...r.state.elements, ...doors } };
}

test("a complete wall edit, finish, laundry, bookcases and sofa undo in one actual House step", () => {
  const base = fixture(), h = new House(base), before = JSON.stringify(base);
  const request = stageScheme(base, starterSchemes[2]);
  expect(h.raw).toBe(base);
  h.take(request.state, "scheme");
  expect(h.el("wall-2")).toBeUndefined();
  expect(h.el("door-2")).toBeUndefined();
  expect(h.el("door-1").width).toBeCloseTo(1435.1);
  expect(h.el("slab-1").values["material.top_id"]).toBe("architecture.limestone");
  expect(h.furniture().map(p => p.mark)).toEqual(expect.arrayContaining(["BC-TV", "BC-BOOK", "sofa", "Laundry study"]));
  expect(h.rooms()).toHaveLength(3);
  expect(h.undo()).toBe(true);
  expect(h.raw).toBe(base);
  expect(JSON.stringify(base)).toBe(before);
  expect(h.canUndo()).toBe(false);
  expect(h.redo()).toBe(true);
  expect(h.raw).toBe(request.state);
});

test("refused kit or furniture edits leave the entire source untouched", () => {
  const base = fixture(), before = JSON.stringify(base);
  expect(() => stageScheme(base, starterSchemes[0])).toThrow(/fitted kitchen/);
  expect(() => stageScheme(base, starterSchemes[3], req => {
    if (req.action === "place") req.result = { ok: false };
  })).toThrow(/placement was refused/);
  expect(JSON.stringify(base)).toBe(before);
});

test("island keeps the tagged dishwasher and follows the fitted run direction", () => {
  const runs = readKitchen(demoKitchenOptions().A!.state).runs;
  const before = runs.find(r => r.id === "P")!;
  const after = islandRuns(runs).find(r => r.id === "P")!;
  expect(unpackFrame(packFrame(before)).name).toBe("Peninsula");
  expect(unpackFrame(packFrame(after)).name).toBe("Island");
  expect(after.start).not.toEqual(before.start);
  expect(after.items[1]).toEqual(before.items.find(item => item.kind === "dw"));
  expect(after.items.map(i => i.kind)).toEqual(["drawers", "dw", "drawers"]);
  expect(after.length).toBe(after.items.reduce((n, i) => n + i.w, 0));
});
