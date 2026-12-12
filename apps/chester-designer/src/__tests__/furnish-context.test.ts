import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { demoKitchenOptions } from "./kitchen-compare-fixture";
import { House } from "../house";
import { prepare, schemeRequest, wallFaces, type Request } from "../furnish-context";

function room(door?: object) {
  const house = new House({ modelId: "studio", revision: 0, settings: DEFAULT_SETTINGS, connections: [], elements: {} } as ModelState);
  const state = house.run([
    { type: "create_level", levelId: "ground", name: "Floor", elevationMm: 0 },
    { type: "create_elements", kind: "wall", idPrefix: "outline", levelId: "ground",
      points: [{ x: 0, y: 0 }, { x: 4600, y: 0 }, { x: 4600, y: 3400 }, { x: 0, y: 3400 }, { x: 0, y: 0 }],
      size: { thicknessMm: 150, heightMm: 2500 } },
    { type: "place_space_in_walls", spaceId: "library", levelId: "ground", seed: { x: 1000, y: 1000 }, name: "Library" },
  ]);
  if ("error" in state) throw Error(state.error);
  return new House(door ? { ...state.state, elements: { ...state.state.elements, door } } as ModelState : state.state);
}

it("retains a slit beside the 56½ × 80 inch opening and cuts only the actual host", () => {
  const wall = { id: "host", from: { x: 0, y: 0 }, to: { x: 4, y: 0 }, height: 2.5, thickness: .15 };
  const door = { wallId: "host", at: { x: 2, y: 0 }, width: 56.5 * .0254, height: 80 * .0254 };
  expect(wallFaces(wall, [door])).toHaveLength(2);
  const slit = { ...wall, id: "D-18a", from: { x: 1.55, y: .05 }, to: { x: 1.58, y: .05 } };
  expect(wallFaces(slit, [door])).toEqual([{ from: slit.from, to: slit.to, thickness: slit.thickness }]);
});

it("reads the pack's door swing and distinguishes assumed handing from explicit operation", () => {
  const door = { kind: "opening", openingType: "door", id: "door", mark: "Side",
    position: { x: 2200, y: 0 }, offset: 2200, hostId: "outline-1", width: 56.5 * 25.4, height: 80 * 25.4 };
  const assumed = prepare(room(door)).context();
  expect(assumed.swings[0]?.uncertain).toBe(true);
  const reversed = prepare(room({ ...door, values: { "architecture.door_operation": "SINGLE_SWING_RIGHT", "host.side": -1 } })).context();
  expect(reversed.swings[0]?.uncertain).toBe(false);
  expect(reversed.swings[0]?.ring[1].y).toBeLessThan(0);
  expect(reversed.kitchen).toEqual([]);
});

it("reads actual kitchen work fronts", () => {
  const study = prepare(new House(demoKitchenOptions()!.A!.state));
  expect(study.context().kitchen.some(z => /sink/i.test(z.name))).toBe(true);
});

it("integrates a staged room and returns a computed check without publishing IDs", () => {
  const house = room();
  const request: Request = { action: "place", house, key: "club-chair", at: { x: 2, y: 1.5 }, turn: 90 };
  schemeRequest(request);
  expect(request.result?.ok).toBe(true);
  const checks: Request = { action: "checks", house };
  schemeRequest(checks);
  expect(checks.result).toBe("not proven");
});
