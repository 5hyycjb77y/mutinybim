/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkStraightMove, createRouteRecheck, isMoveAnswerCurrent, type StraightMove } from "../src/moves";
import { linkedMoveBounds, type MoveLink } from "../src/linked-bounds";

function yard(revision: number, y: number | null, angle = 0): ModelState {
  const rec = (id: string, kind: string, fields: object) =>
    ({ id, kind, version: 1, authoredRev: {}, ...fields } as unknown as BimElement);
  const stock = (id: string, size: number[]) => rec(id, "part_type", { definition: {
    familyName: "Yard", typeName: id, category: "generic", typeParams: [], typeValues: {}, instanceParams: [],
    geometry: [{ kind: "box", center: [0, 0, 0], size }], symbol: [], connectors: [], tagFields: [],
    source: { kind: "builtin", libraryVersion: "1" },
  } });
  const place = (id: string, typeId: string, x: number, north: number, rotationDeg = 0) =>
    rec(id, "part", { typeId, levelId: "yard", position: { x, y: north }, offsetMm: 100,
      rotationDeg, values: {}, mark: id });
  const records = [
    rec("yard", "level", { name: "Yard", elevationMm: 0 }),
    stock("cart", [100, 100, 100]), stock("rail", [400, 40, 100]), stock("shed", [500, 100, 100]),
    place("south", "cart", 0, 0), place("north", "cart", 0, 2000),
    // Both rails overlap a swept bounding box but miss the real cart.
    place("s-rail", "rail", 2070, 140, -45), place("n-rail", "rail", 2070, 2140, -45),
    ...(y === null ? [] : [place("temporary", "shed", 1000, y, angle)]),
  ];
  return { modelId: "yard", revision: revision as ModelState["revision"], settings: DEFAULT_SETTINGS,
    elements: Object.fromEntries(records.map(e => [e.id, e])), connections: [] };
}

const route = (partId: string): StraightMove =>
  ({ partId, kind: "slide", localAxis: [1, 0, 0], fromMm: 0, toMm: 2000 });

test("R08: entering, rotating, leaving and resetting a shed preserve full answers on both routes", () => {
  const south = createRouteRecheck(), north = createRouteRecheck();
  let rev = 0;
  function inspect(y: number | null, angle = 0, links: readonly MoveLink[] = []) {
    const model = yard(++rev, y, angle);
    const a = south(model, route("south"), links), b = north(model, route("north"), links);
    for (const [id, result] of [["south", a], ["north", b]] as const) {
      expect(result.answer).toEqual(checkStraightMove(model, route(id), links));
      expect(result.answer.basis.revision).toBe(rev);
    }
    return [a, b] as const;
  }
  const [first, other] = inspect(1000);
  expect(first).toMatchObject({ computed: 1, answer: { state: "clear" } });
  expect(other).toMatchObject({ computed: 1, answer: { state: "clear" } });
  for (let round = 0; round < 3; round++) {
    const [entry, untouched] = inspect(0);
    expect(entry).toMatchObject({ computed: 1, reused: 1, answer: { state: "blocked", firstContactMm: 700 } });
    expect(untouched).toMatchObject({ computed: 0, reused: 1, answer: { state: "clear" } });
    expect(isMoveAnswerCurrent(other.answer, untouched.answer)).toBe(false);
    const [rotated] = inspect(0, 90);
    expect(rotated).toMatchObject({ computed: 1, answer: { firstContactMm: 900 } });
    const [again] = inspect(0, 90);
    expect(again).toMatchObject({ computed: 0, reused: 2 });
    expect(inspect(2000)[1].answer.state).toBe("blocked");
    expect(inspect(null)[1].answer.state).toBe("clear");
    expect(inspect(1000)[0].answer.state).toBe("clear");
  }
  for (const checked of inspect(1000, 0, linkedMoveBounds([]))) {
    expect(checked.answer.state).toBe("not-proven");
  }
  expect(inspect(1000)[0].answer.state).toBe("clear");
});

test("a new stroke invalidates a reused interval even with the same IDs and revision", () => {
  const model = yard(1, 0), recheck = createRouteRecheck();
  for (const distance of [2000, 700, 699, 2000]) {
    const move = { ...route("south"), toMm: distance };
    const result = recheck(model, move, []);
    expect(result.answer).toEqual(checkStraightMove(model, move, []));
    expect(result.answer.state).toBe(distance < 700 ? "clear" : "blocked");
  }
});
