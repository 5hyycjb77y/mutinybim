import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { House } from "../house";
import { catalogue, sized } from "../furnish-catalogue";
import { inventory, placeDesign, reposition, schedule, tvPose } from "../furnish-model";

function synthetic() {
  const house = new House({ modelId: "synthetic", revision: 0, settings: DEFAULT_SETTINGS, connections: [], elements: {} } as ModelState);
  const result = house.run([{ type: "create_level", levelId: "ground", name: "Floor", elevationMm: 0 }]);
  if ("error" in result) throw Error(result.error);
  const room = { kind: "space", id: "room", levelId: "ground", name: "Library", bounds: { outline:
    [{ x: 0, y: 0 }, { x: 16000, y: 0 }, { x: 16000, y: 16000 }, { x: 0, y: 16000 }] } };
  const m = result.state;
  return new House({ ...m, elements: { ...m.elements, room } } as ModelState);
}

it("builds native parts, reads dimensions back and preserves undo and redo", () => {
  const h = synthetic();
  const before = h.raw;
  const r = placeDesign(h, sized("side-round")!, { x: 3, y: 3 }, 31);
  expect(r).toMatchObject({ ok: true });
  expect(inventory(h)[0]).toMatchObject({ name: "Round side table", turn: 31, room: "Library" });
  expect(h.undo()).toBe(true);
  expect(h.raw).toBe(before);
  expect(h.redo()).toBe(true);
  expect(schedule(inventory(h))).toMatchObject({ total: 1, rows: [{ size: "460 × 460 × 580" }] });
});

it("keeps a printable quantity by type, size and room while excluding fixed equipment and IDs", () => {
  const h = synthetic();
  expect(placeDesign(h, sized("club-chair")!, { x: 2, y: 3 }, 0)).toMatchObject({ ok: true });
  const a = inventory(h)[0];
  const report = schedule([a, { ...a, turn: 45 }, { ...a, width: .89 }, { ...a, room: "Hall" }, { ...a, loose: false }]);
  expect(report.total).toBe(4);
  expect(report.rows.map(r => r.quantity)).toEqual([1, 2, 1]);
  expect(JSON.stringify(report)).not.toContain(a.id);
  expect(schedule([])).toEqual({ total: 0, rows: [] });
});

it("lands every design through native part commands without downloading a visual", () => {
  for (const d of catalogue) {
    const h = synthetic();
    const r = placeDesign(h, d, { x: 5, y: 5 }, 18);
    expect([d.key, r.error, r.ok]).toEqual([d.key, undefined, true]);
    const item = inventory(h)[0];
    expect(item.height).toBeCloseTo(d.height / 1000);
    expect(item.width).toBeCloseTo(d.width / 1000, 2);
    expect(item.depth).toBeCloseTo(d.depth / 1000, 2);
    expect(h.el(h.el(r.id!).typeId).definition.visualAsset).toBeUndefined();
  }
});

it("refuses unanchored and off-plan placements", () => {
  const h = synthetic();
  expect(tvPose(h, sized("media-tv")!)).toBeUndefined();
  expect(placeDesign(h, sized("sofa")!, { x: -1, y: -1 }, 0).ok).toBe(false);
});

it("moves a library piece onto and off a rug in undoable steps", () => {
  const house = synthetic();
  const rug = { x: 5, y: 5 };
  expect(placeDesign(house, sized("rug")!, rug, 0).ok).toBe(true);
  expect(placeDesign(house, sized("bar-stool")!, { x: 2, y: 2 }, 0).ok).toBe(true);
  const stool = () => inventory(house).find(p => p.name === "Bar stool")!;
  const original = stool();
  expect(reposition(house, original, { ...original, at: rug }).ok).toBe(true);
  expect(stool().bottom).toBeCloseTo(.008);
  expect(reposition(house, stool(), original).ok).toBe(true);
  expect(stool().bottom).toBe(0);
  house.undo();
  expect(stool().bottom).toBeCloseTo(.008);
});
