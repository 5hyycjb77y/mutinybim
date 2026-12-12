// @mutinybim-bare-kernel: use the same host boot as the application
import { House } from "../house";
import { blankKitchen } from "./kitchen-compare-fixture";
import { originalMap } from "../design-changes";
import { SchemeSession } from "../scheme-session";
import { starterSchemes } from "../schemes";

test("a saved comparison restores the design and returns the previous working copy on demand", () => {
  const base = blankKitchen(), house = new House({ ...base, revision: 3 as typeof base.revision });
  const ctx = { house, base, tape: () => undefined, setTape: jest.fn(), circuits: () => originalMap(base),
    storage: () => ({ getItem: () => null, setItem: jest.fn() }) };
  const active = starterSchemes[1];
  const s = new SchemeSession({ ...ctx, prior: { home: { state: base }, active, changed: true } });
  house.on(reason => s.changed(reason));
  const restored = house.raw;
  expect(s.current.name).toBe(active.name);
  expect(s.get(active)?.evidence).toBeUndefined();
  expect(s.select()).toBe(true);
  expect(house.raw).toBe(base);
  expect(s.saved).toBeUndefined();
  house.undo();
  expect(house.raw).toBe(restored);
  expect(s.saved?.active.name).toEqual(active.name);
  expect(s.saved?.changed).toBe(true);
  house.redo();
  expect(s.active).toBeUndefined();
});

test("no partial switch on an unresolved house and no fake save on quota error", () => {
  const base = blankKitchen(), house = new House(base);
  const s = new SchemeSession({
    house, base, tape: () => undefined, setTape: jest.fn(), circuits: () => originalMap(base),
    storage: () => ({ getItem: () => null, setItem: () => { throw Error("Full"); } }),
  });
  expect(s.select(s.current)).toBe(false);
  expect(s.problem(s.current)).toMatch(/No match/);
  expect(house.canUndo()).toBe(false);
  expect(s.get(s.current)).toBeUndefined();
  expect(() => s.fork(s.current, "A copy")).toThrow("Full");
  expect(s.list).toHaveLength(4);
});
