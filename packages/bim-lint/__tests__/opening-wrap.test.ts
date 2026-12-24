/** @jest-environment node */
// A frame that wraps the edge of its opening. It says the hole, the lap and the throat it is made for, and the clash check holds it to them.
import { OPENING_SILL_KEY, OPENING_WRAP_OFFSET, OPENING_WRAP_PARAMS, openingWrapOf, withUpgradePolicy, type PartTypeDefinition } from "@permitzip/bim-kernel";
import { config, engineFor, Model } from "./fixtures";

const WRAP = { opening_wrap_width: 991, opening_wrap_height: 2182, opening_wrap_lap: 15, opening_wrap_throat: 128, opening_wrap_offset: 77 };

/** Two posts and a head, 1021 x 2197 outside and 154 deep: the block each folded piece fills. */
function frame(values: Partial<typeof WRAP> | null = WRAP, extra: PartTypeDefinition["geometry"] = []): PartTypeDefinition {
  return {
    familyName: "Frame", typeName: "Wrapped", category: "generic",
    typeParams: values ? [...OPENING_WRAP_PARAMS, OPENING_WRAP_OFFSET] : [], typeValues: values ?? {}, instanceParams: [], connectors: [], tagFields: ["mark"],
    geometry: [
      { kind: "box", center: [-484, 77, 1098.5], size: [53, 154, 2197] }, { kind: "box", center: [484, 77, 1098.5], size: [53, 154, 2197] },
      { kind: "box", center: [0, 77, 2170.5], size: [1021, 154, 53] }, ...extra,
    ],
    symbol: [{ kind: "rect", center: [0, 77], size: [1021, 154] }],
    source: { kind: "builtin", libraryVersion: "test" },
  };
}

interface Case { readonly type?: PartTypeDefinition; readonly thick?: number; readonly hole?: readonly [number, number] | null; readonly at?: number; readonly off?: number; readonly turnDeg?: number }
/** What the check says of the frame. The wall runs at `turnDeg`, its middle 77 behind the frame's front. */
function said({ type = frame(), thick = 124, hole = [991, 2182], at = 0, off = 0, turnDeg = 0 }: Case = {}): readonly { readonly rule: string; readonly message: string; readonly hint: string }[] {
  const a = (turnDeg * Math.PI) / 180, on = (x: number, y: number) => ({ x: x * Math.cos(a) - y * Math.sin(a), y: x * Math.sin(a) + y * Math.cos(a) });
  const m = new Model();
  withUpgradePolicy(() => true, () => {
    m.ok({ type: "create_element", elementId: "w", kind: "wall", levelId: "lvl-1", size: { thicknessMm: thick, heightMm: 2700 }, placement: { kind: "line", start: on(-1700, 77), end: on(1500, 77) } });
    if (hole) m.ok({ type: "create_hosted", elementId: "hole", kind: "opening", openingType: "opening", mark: "H-1", hostId: "w", s: 1700, side: 1, size: { widthMm: hole[0], heightMm: hole[1] }, values: { [OPENING_SILL_KEY]: 0 } });
    m.ok({ type: "place_part", partId: "frame", typeId: "frame-type", partType: type, levelId: "lvl-1", position: on(at, off), rotationDeg: turnDeg, mark: "F-1" });
  });
  return engineFor(m.head).check({ config: config({ ruleset: "issue" }) }).filter((f) => f.elementIds.some((id) => id === "frame") && f.rule.startsWith("clash-")).map((f) => ({ rule: f.rule, message: f.message, hint: f.fix?.hint ?? "" }));
}

it("passes in the hole it is made for, whichever way the wall runs", () => {
  for (const turnDeg of [0, 90, 180, 30]) expect({ turnDeg, said: said({ turnDeg }) }).toEqual({ turnDeg, said: [] });
});

it("still clashes when the type says nothing of a wrap, or only part of it", () => {
  const { opening_wrap_throat: _throat, ...partly } = WRAP;
  for (const type of [frame(null), frame(partly)]) {
    expect(openingWrapOf(type)).toBeNull();
    expect(said({ type })).toEqual([expect.objectContaining({ rule: "clash-hard", message: expect.stringContaining("is too small for it") })]);
  }
});

it("asks for the hole it is made for, never one as big as the frame", () => {
  const [small] = said({ hole: [960, 2182] });
  expect(small).toMatchObject({ rule: "clash-hard", message: expect.stringContaining("opening H-1 is too small for it (needs 3'-3 1/16\" x 7'-1 15/16\" clear)") });
  // 991 mm is 39.02 in. A hole as big as the frame would be 40.2.
  expect(small?.hint).toMatch(/^enlarge opening H-1 to at least 3'-3 1\/16"/);
  expect(said({ hole: [993, 2184] })).toEqual([]);
});

it("says when it stands off the hole", () => {
  expect(said({ at: 40 })).toEqual([expect.objectContaining({ rule: "clash-hard", message: expect.stringContaining("off-centre") })]);
});

it("says when the wall is too thick for the throat, or off its middle", () => {
  expect(said({ thick: 130 })).toEqual([{ rule: "clash-hard", message: expect.stringMatching(/ has a throat of 5\.039", and wall Wall is 5\.118" thick$/), hint: "make the frame for a 5.118\" wall, or make the wall thinner" }]);
  // Two each side is all the room there is.
  expect(said({ off: 2 })).toEqual([]);
  expect(said({ off: 20 })).toEqual([expect.objectContaining({ rule: "clash-hard", message: expect.stringMatching(/has its throat 0\.787" off the middle of wall Wall/), hint: expect.stringContaining("across the wall") })]);
});

it("covers nothing past the lap it states, and no wall without a hole", () => {
  // A bar on the frame that runs 200 on into the wall.
  expect(said({ type: frame(WRAP, [{ kind: "box", center: [600, 77, 1000], size: [220, 40, 40] }]) })).toEqual([expect.objectContaining({ rule: "clash-hard" })]);
  expect(said({ type: frame({ ...WRAP, opening_wrap_lap: 5 }) })).toEqual([expect.objectContaining({ rule: "clash-hard" })]);
  expect(said({ hole: null })).toEqual([expect.objectContaining({ rule: "clash-hard", message: expect.stringMatching(/ into wall Wall$/) })]);
});
