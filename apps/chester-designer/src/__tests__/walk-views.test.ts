// @mutinybim-bare-kernel: local view storage needs no registered model packs.
import { viewpoints } from "../walk-views";

const pose = { x: 3.2, y: 0, yaw: -0.8, pitch: 0.1 };
beforeEach(() => localStorage.clear());

it("round trips a named heading, pitch and position across sessions without model metadata", () => {
  const tagged = { ...pose, elementId: "synthetic-element", site: "synthetic-site" };
  expect(viewpoints().save("  Kitchen   sink   ", tagged)).toBe(true);
  const before = { ...pose };
  tagged.yaw += 1;
  expect(viewpoints().saved()).toEqual([{ name: "Kitchen sink", pose: before }]);
  expect(JSON.stringify(localStorage)).not.toContain("synthetic");
});
it("changes one named viewpoint without discarding another", () => {
  const store = viewpoints();
  store.save("Nook", pose);
  store.save("Hall", pose);
  store.save("NOOK", { ...pose, pitch: 0 });
  expect(store.saved()).toEqual([{ name: "NOOK", pose: { ...pose, pitch: 0 } }, { name: "Hall", pose }]);
});
it("rejects missing headings, bad angles, blank names and failed writes", () => {
  const store = viewpoints();
  expect(store.save(" ", pose)).toBe(false);
  expect(store.save("Hall", { ...pose, pitch: 90 })).toBe(false);
  expect(store.save("Hall", { ...pose, yaw: NaN })).toBe(false);
  expect(viewpoints(() => { throw new Error("no storage"); }).save("Hall", pose)).toBe(false);
  expect(viewpoints(() => ({ getItem: () => "broken", setItem: jest.fn() })).saved()).toEqual([]);
  expect(store.saved()).toEqual([]);
});
