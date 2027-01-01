// SPDX-License-Identifier: Apache-2.0
/** @jest-environment node */
import { PackSet, withPackSet } from "@permitzip/bim-pack";
import { withUpgradePolicy, type ModelState } from "@permitzip/bim-kernel";
import { compartmentReport, ratedCrossings, ratedOpenings } from "@permitzip/bim-pack-architecture";
import { isRatedWall } from "@permitzip/bim-pack-structural";
import { twoLevels } from "../../bim-kernel/__tests__/a13a-fixtures";
import { OPENINGS_PACK, ratingState } from "../../bim-pack-openings/src";
import { installFirstPartyAddOns } from "../src";

/** One wall and one door, and every check that reads a fire rating asked about the same words on them. */
beforeAll(() => installFirstPartyAddOns());

type Raw = { readonly type: string } & Readonly<Record<string, unknown>>;
type Values = Readonly<Record<string, unknown>>;
const side = (elementId: string, a: readonly [number, number], b: readonly [number, number], values: Values = {}): Raw => ({
  type: "create_element", kind: "wall", elementId, levelId: "L1", size: { thicknessMm: 200, heightMm: 4000 }, placement: { kind: "line", start: { x: a[0], y: a[1] }, end: { x: b[0], y: b[1] } }, values,
});

function model(wall: Values, door: Values): ModelState {
  return withUpgradePolicy(() => true, () => {
    const m = twoLevels("one-fire-rating-read");
    const commands: Raw[] = [
      side("s", [0, 0], [12000, 0]), side("e", [12000, 0], [12000, 5000]), side("n", [12000, 5000], [0, 5000]), side("w", [0, 5000], [0, 0]), side("mid", [6000, 0], [6000, 5000], wall),
      { type: "create_hosted", elementId: "door", kind: "opening", openingType: "door", mark: "D1", hostId: "mid", side: 1, s: 3500, size: { widthMm: 915, heightMm: 2135 }, values: door },
      { type: "place_space_in_walls", spaceId: "r1", levelId: "L1", number: "1", name: "", seed: { x: 3000, y: 2500 } },
      { type: "place_space_in_walls", spaceId: "r2", levelId: "L1", number: "2", name: "", seed: { x: 9000, y: 2500 } },
      { type: "create_zone", zoneId: "A", name: "A", purpose: "fire_area", spaceIds: ["r1"] },
      { type: "route_run", idPrefix: "p", levelId: "L1", domain: "pipe", size: { shape: "pipe", nominalMm: 50.8, material: "copper" }, elevationMm: 1500, system: { id: "cw", kind: "domestic_cold_water", name: "Cold water" }, points: [{ x: 5000, y: 1000 }, { x: 7000, y: 1000 }] },
    ];
    for (const c of commands) m.ok(c);
    return m.head;
  });
}

function ok<T extends object>(out: T | { readonly refused: string }): T {
  if ("refused" in out) throw new Error(out.refused);
  return out;
}

/** What each check says of the wall: its hours, "none", or "not read". */
function wallReadings(values: Values) {
  const m = model(values, {}), { elements } = m, wall = elements.mid!;
  const openings = ok(ratedOpenings(elements, { levelId: "L1", source: "Test", rows: [{ wall: "1 hr", door: "45 min" }, { wall: "2 hr", door: "90 min" }] }));
  const crossings = ok(ratedCrossings(m)), host = crossings.hosts.find((h) => h.id === "mid");
  const bound = ok(compartmentReport(m, { ids: ["A"], wallHours: 1 })).compartments[0]!.sides.find((s) => s.elementId === "mid")!;
  const door = withPackSet(PackSet.create([OPENINGS_PACK]), () => ratingState(elements, wall));
  return {
    fireBlocking: isRatedWall(elements, wall) ? "rated" : "none",
    ratedOpenings: openings.walls[0]?.hours ?? (openings.problems.some((p) => p.problem === "wall_rating_not_read") ? "not read" : "none"),
    crossings: crossings.notRead.some((n) => n.id === "mid") ? "not read" : host?.hours ?? "none",
    compartment: bound.hours ?? "none",
    openingsAddOn: door.s === "rated" ? door.hours : door.s === "unrated" ? "none" : "not read",
  };
}

describe("the same words on one wall mean the same thing in every check", () => {
  it.each<[Values, number]>([
    [{ "arch.fire_resistance": 1 }, 1],
    [{ "arch.fire_resistance": "1 HR" }, 1],
    [{ "arch.fire_rating": "1 hr" }, 1],
    [{ "arch.fire_rating": "1 hour shaft" }, 1],
    [{ "arch.fire_rating": "2-hour shaft enclosure" }, 2],
    [{ "arch.fire_rating": "120 min" }, 2],
  ])("%j is rated", (values, hours) => {
    expect(wallReadings(values)).toEqual({ fireBlocking: "rated", ratedOpenings: hours, crossings: hours, compartment: hours, openingsAddOn: hours });
  });

  it.each<Values>([{}, { "arch.fire_resistance": 0 }])("%j is not rated", (values) => {
    expect(wallReadings(values)).toEqual({ fireBlocking: "none", ratedOpenings: "none", crossings: "none", compartment: "none", openingsAddOn: "none" });
  });
});
