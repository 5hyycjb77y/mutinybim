// SPDX-License-Identifier: Apache-2.0
/**
 * @jest-environment node
 *
 * Concrete on a composite deck that no stated weight includes, a stated weight with no span to send it along, and two
 * floors on one spot. Each is said in `problems`. No load changes.
 *
 * Hand check (fixture in two-bay-frame.ts), B2, a W16X26 with a 25 ft tributary width:
 *   bare 3VL deck 2.2 psf + 15 psf           26 + 17.2 × 25   =   456.0 plf
 *   5 in average of 145 pcf concrete          145 × 5/12       =    60.42 psf
 *   one slab, 2.2 + 60.42 + 15 = 77.62 psf    26 + 77.62 × 25  = 1,966.4 plf
 */
import { asElementId, type ElementId, type ElementTypeElement, type ModelState, type ParamValue, type Slab, type Vec2 } from "@permitzip/bim-kernel/types";
import { leastConcretePsf } from "../src/floor-weight-gaps";
import { METAL_DECK_CLASS, steelDeckSdi, steelDeckSdiInputSchema, structuralLoadPath } from "../src";
import { STEEL_DECK_SDI_PROFILES } from "../src/steel-deck-sdi";
import { FT, GROUND, twoBayFrame } from "./two-bay-frame";

const WEIGHT = "struct.deck_self_weight";
const SDL = "struct.deck_superimposed_dead";
const PROFILE = "struct.deck_profile";
const CONCRETE = (145 * 5) / 12;
const N_PER_M_PER_PLF = 4.4482216152605 / 0.3048;
type Values = Readonly<Record<string, ParamValue>>;
interface Floor { readonly id?: string; readonly classId?: string; readonly values: Values; readonly span?: boolean; readonly type?: Values; readonly levelId?: ElementId; readonly shiftMm?: number; readonly outline?: readonly Vec2[]; readonly phases?: Partial<Pick<Slab, "phaseCreated" | "phaseDemolished">> }

/** The two-bay frame with these floors in place of its roof deck. */
function floors(...list: readonly Floor[]): ModelState {
  const model = twoBayFrame();
  const { "DECK-1": deck, ...rest } = model.elements as Record<string, ModelState["elements"][string]>;
  if (deck?.kind !== "slab" || deck.placement?.kind !== "area") throw new Error("DECK-1 is not a slab");
  const elements: Record<string, ModelState["elements"][string]> = { ...rest };
  for (const { id = "DECK-1", classId = METAL_DECK_CLASS, values, span = true, type, levelId, shiftMm = 0, outline: drawn = deck.outline, phases } of list) {
    const outline = drawn.map((p) => ({ x: p.x + shiftMm, y: p.y }));
    const { spanDirectionDeg, ...flat } = deck.placement;
    const typeId = asElementId(`type-${id}`);
    if (type) elements[typeId] = { id: typeId, version: 1, authoredRev: {}, kind: "element_type", name: id, classId, values: type, forKinds: ["slab"] } satisfies ElementTypeElement;
    elements[id] = {
      ...deck, id: asElementId(id), classId, outline, values: { mark: id, ...values }, ...(type ? { typeId } : {}), ...phases,
      placement: { ...flat, outline, ...(levelId ? { levelId } : {}), ...(span && spanDirectionDeg !== undefined ? { spanDirectionDeg } : {}) },
    };
  }
  return { ...model, elements };
}

function read(model: ModelState) {
  const path = structuralLoadPath(model);
  const beam = path.beams.find((b) => b.id === "B2");
  if (!beam) throw new Error("no B2");
  return { problems: path.problems, dead: beam.uniformDead / N_PER_M_PER_PLF, live: beam.uniformLive / N_PER_M_PER_PLF };
}

const OFFICE = { "struct.occupancy": "office_space" };
const BARE: Values = { ...OFFICE, [PROFILE]: "3VL", "struct.deck_gauge": "20", [WEIGHT]: 2.2, [SDL]: 15 };
const ONE_SLAB: Values = { ...OFFICE, "struct.slab_on_deck": "yes", [PROFILE]: "3VL", [WEIGHT]: 2.2 + CONCRETE + 15 };
const TOPPING: Floor = { id: "TOP", classId: "arch.slab", values: { [WEIGHT]: CONCRETE } };

describe("concrete on a composite deck", () => {
  it("is named when the stated dead load can't include it, and no load changes", () => {
    const { problems, dead, live } = read(floors({ values: BARE }));
    expect(problems).toEqual([
      "DECK-1 is on 3VL composite deck and counts 2.2 psf self-weight and 15 psf superimposed dead load, too little to include concrete. Any concrete on it isn't in the beam, column or footing loads. To count it, replace this deck with one arch.slab: On metal deck set to yes, the same span direction and use, and the deck, concrete and other dead load together as its self-weight.",
    ]);
    expect(dead).toBeCloseTo(26 + 17.2 * 25, 6);
    expect(live).toBeCloseTo(1250, 6);
  });

  it("is counted, with nothing to say, in the one-slab form the message names", () => {
    const { problems, dead, live } = read(floors({ classId: "arch.slab", values: ONE_SLAB }));
    expect(problems).toEqual([]);
    expect(dead).toBeCloseTo(26 + (17.2 + CONCRETE) * 25, 6);
    expect(live).toBeCloseTo(1250, 6);
  });

  it("is asked for on a slab on deck that states only the sheet", () => {
    const { problems } = read(floors({ classId: "arch.slab", values: { ...ONE_SLAB, [WEIGHT]: 2.2 } }));
    expect(problems).toEqual([expect.stringMatching(/counts 2\.2 psf self-weight, too little.*State the deck and concrete together as its self-weight\.$/)]);
  });

  it.each(["1.5VL", "2VL", "3VL", "3vl", " 2 VL "])("is named for a composite profile: %s", (profile) => {
    for (const classId of [METAL_DECK_CLASS, "struct.floor_deck"]) expect(read(floors({ classId, values: { ...BARE, [PROFILE]: profile } })).problems).toHaveLength(1);
  });

  it("is read from the deck's type", () => {
    expect(read(floors({ values: { ...OFFICE, [SDL]: 15 }, type: { [PROFILE]: "3VL", [WEIGHT]: 2.2 } })).problems).toHaveLength(1);
  });

  it.each(["1.5B", "1.5WR", "1.5BAD", "3N", "3PLN", ""])("is never raised on a roof profile, or none: %s", (profile) => {
    for (const classId of [METAL_DECK_CLASS, "struct.roof_deck", "struct.floor_deck"]) expect(read(floors({ classId, values: { ...BARE, [PROFILE]: profile } })).problems).toEqual([]);
  });

  it("is never raised on a bare roof deck class, whatever its profile", () => {
    expect(read(floors({ classId: "struct.roof_deck", values: BARE })).problems).toEqual([]);
  });

  it("stays quiet once the stated dead load could hold the lightest concrete, in either value", () => {
    const least = leastConcretePsf("3VL");
    expect(least).toBeCloseTo(26.25, 9);
    expect(read(floors({ values: { ...BARE, [WEIGHT]: 2.2 + CONCRETE } })).problems).toEqual([]);
    expect(read(floors({ values: { ...BARE, [SDL]: 15 + CONCRETE } })).problems).toEqual([]);
    expect(read(floors({ values: { ...BARE, [SDL]: least - 2.2 } })).problems).toEqual([]);
    expect(read(floors({ values: { ...BARE, [SDL]: least - 2.3 } })).problems).toHaveLength(1);
  });

  it("leaves a blank self-weight to its own message", () => {
    const { [WEIGHT]: _blank, ...rest } = BARE;
    expect(read(floors({ values: rest })).problems).toEqual(["DECK-1 has no stated self-weight, so its own weight isn't counted"]);
  });

  it.each(STEEL_DECK_SDI_PROFILES)("uses the lightest floor the composite check takes: %s", (profile) => {
    const ribIn = Number.parseFloat(profile);
    const run = (input: object) => steelDeckSdi(steelDeckSdiInputSchema.parse({ deck_profile: profile, gage: 20, slab_total_depth_in: ribIn + 2, unit_weight_pcf: 90, span_ft: 8, ...input }));
    expect(run({}).wetConcretePsf).toBeCloseTo(leastConcretePsf(profile), 9);
    expect(run({}).toppingOk).toBe(true);
    expect(run({ slab_total_depth_in: ribIn + 1.99 }).toppingOk).toBe(false);
    expect(() => run({ unit_weight_pcf: 89 })).toThrow();
  });
});

describe("concrete entered as a floor of its own", () => {
  const box = (x0: number, y0: number, x1: number, y1: number): Vec2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x = 0, y = 0]) => ({ x: x * FT, y: y * FT }));
  const composite = (problems: readonly string[]) => problems.filter((p) => p.includes("composite deck"));
  const PANELS: Floor[] = [{ id: "P1", values: BARE, outline: box(0, 0, 15, 50) }, { id: "P2", values: BARE, outline: box(15, 0, 30, 50) }];

  it.each<[string, Floor[], Vec2[]]>([
    ["two deck panels under one topping", PANELS, box(0, 0, 30, 50)],
    ["a topping with a point along a straight side", [{ values: BARE }], [...box(0, 0, 30, 50), { x: 0, y: 25 * FT }]],
    ["a topping run 6 in. past the deck", [{ values: BARE }], box(-0.5, -0.5, 30.5, 50.5)],
  ])("is in the loads, so no deck is named: %s", (_name, decks, outline) => {
    const { problems, dead } = read(floors(...decks, { ...TOPPING, outline }));
    expect(composite(problems)).toEqual([]);
    expect(dead).toBeCloseTo(26 + (17.2 + CONCRETE) * 25, 6);
  });

  it("names a topping that covers only part of the deck, and doesn't say to replace the deck", () => {
    const { problems } = read(floors({ values: BARE }, { ...TOPPING, outline: box(0, 0, 15, 50) }));
    expect(composite(problems)).toEqual([
      "DECK-1 is on 3VL composite deck and counts 2.2 psf self-weight and 15 psf superimposed dead load, too little to include concrete. Part of it is covered by TOP, which states enough weight to be its concrete. Any other concrete on it isn't in the beam, column or footing loads. Check what TOP includes before adding weight here, or concrete may count twice.",
    ]);
  });

  it("is in the loads when it is poured in two parts, but not when both parts lie on the same half", () => {
    const half = { ...TOPPING, outline: box(0, 0, 15, 50) };
    expect(composite(read(floors({ values: BARE }, half, { ...TOPPING, id: "TOP-2", outline: box(15, 0, 30, 50) })).problems)).toEqual([]);
    expect(composite(read(floors({ values: BARE }, half, { ...half, id: "TOP-2" })).problems)).toEqual([expect.stringContaining("covered by TOP, TOP-2, which state enough weight")]);
  });

  it("gets one cure, not two, when the topping has no span direction", () => {
    const { problems } = read(floors({ values: BARE }, { ...TOPPING, span: false }));
    expect(problems).toEqual([expect.stringMatching(/^TOP states a self-weight.*Set its span direction/)]);
  });

  it("doesn't answer for a deck beside it, on another level, or under too light a topping", () => {
    const wide = floors({ values: BARE }, { id: "FAR", values: BARE, shiftMm: 3000 * FT }, { ...TOPPING, shiftMm: 30 * FT }, { ...TOPPING, id: "LOW", levelId: GROUND }, { ...TOPPING, id: "THIN", values: { [WEIGHT]: 10 } });
    const said = composite(read(wide).problems);
    expect(said).toHaveLength(2);
    for (const text of said) expect(text).toMatch(/replace this deck with one arch\.slab/);
  });
});

describe("a stated weight with no span direction", () => {
  const SAID = "TOP states a self-weight of 60.4 psf but has no span direction, so no beam, column or footing gets it. Set its span direction if beams carry it, or state that it is on grade.";

  it("is named, its own or its type's, and no load changes", () => {
    for (const top of [{ ...TOPPING, span: false }, { ...TOPPING, span: false, values: {}, type: { [WEIGHT]: CONCRETE } }]) {
      const { problems, dead } = read(floors({ values: { ...BARE, [PROFILE]: "1.5B" } }, top));
      expect(problems).toEqual([SAID]);
      expect(dead).toBeCloseTo(26 + 17.2 * 25, 6);
    }
  });

  it("stays quiet with no weight, a zero, on grade, or on a level with no beam", () => {
    const quiet: Floor[] = [
      { ...TOPPING, values: {} }, { ...TOPPING, values: { [WEIGHT]: 0 } }, { ...TOPPING, values: { [WEIGHT]: "60" } },
      { ...TOPPING, values: { [WEIGHT]: 60, "struct.slab_on_grade": "yes" } }, { ...TOPPING, levelId: GROUND },
    ];
    for (const top of quiet) expect(read(floors({ values: { ...BARE, [PROFILE]: "1.5B" } }, { ...top, span: false })).problems).toEqual([]);
  });
});

describe("two floors on one spot", () => {
  const TWICE = "DECK-1 and TOP cover the same area on one level and both state a use, so live load there may be counted twice. If they are one floor, enter it as one element.";
  const used = { ...TOPPING, values: { ...TOPPING.values, ...OFFICE } };

  it("are named when both state a use, and the live load stays as entered", () => {
    const { problems, dead, live } = read(floors({ values: BARE }, used));
    expect(problems).toEqual([TWICE]);
    expect(dead).toBeCloseTo(26 + (17.2 + CONCRETE) * 25, 6);
    expect(live).toBeCloseTo(2500, 6);
  });

  it("are named when one outline has a point along a straight side", () => {
    const outline = [[0, 0], [30, 0], [30, 50], [0, 50], [0, 25]].map(([x = 0, y = 0]) => ({ x: x * FT, y: y * FT }));
    expect(read(floors({ values: BARE }, { ...used, outline })).problems).toEqual([TWICE]);
  });

  it("are not named when one states no use, and the topping's weight answers for the deck's concrete", () => {
    expect(read(floors({ values: BARE }, TOPPING)).problems).toEqual(["TOP has no use, so it carries no live load"]);
  });

  it("are not named on different levels, beside each other, or never standing together", () => {
    const same = (problems: readonly string[]) => problems.filter((p) => p.includes("same area"));
    for (const top of [{ ...used, levelId: GROUND }, { ...used, shiftMm: 30 * FT }]) expect(same(read(floors({ values: BARE }, top)).problems)).toEqual([]);
    const model = floors({ values: { ...BARE, "struct.separation_group": "A" } }, { ...used, values: { ...used.values, "struct.separation_group": "B" } });
    expect(same(structuralLoadPath(model).problems)).toEqual([]);
  });
});
