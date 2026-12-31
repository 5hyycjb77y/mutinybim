/** @jest-environment node */
// Several parts moving at once, each on its own clock, through the real model reader. Times worked by hand.
import { DEFAULT_SETTINGS, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { checkStraightMove, checkTogether, checkTurnMove, isMoveAnswerCurrent, linkedMoveBounds, openTogether, type MoveMoment, type TimedMove } from "../src";

type Data = Record<string, unknown>;
type Three = readonly [number, number, number];
const rec = (id: string, kind: string, data: Data) => ({ id, kind, version: 1, authoredRev: {}, partition: { level: "floor" }, ...data }) as unknown as BimElement;
const typeOf = (geometry: readonly object[]) => ({ familyName: "Test", typeName: "Part", category: "generic", typeParams: [], typeValues: {}, instanceParams: [], symbol: [], connectors: [], tagFields: [], source: { kind: "builtin", libraryVersion: "1" }, geometry });
const box = (lo: Three, hi: Three) => ({ kind: "box", center: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]] });
const part = (id: string, geometry: readonly object[], [x, y, z]: Three = [0, 0, 0], rotationDeg = 0) => [rec(`${id}-type`, "part_type", { definition: typeOf(geometry) }),
  rec(id, "part", { typeId: `${id}-type`, levelId: "floor", position: { x, y }, offsetMm: z, rotationDeg, values: {}, mark: id })];
const modelOf = (...parts: readonly (readonly BimElement[])[]): ModelState => {
  const list = [rec("floor", "level", { name: "floor", elevationMm: 0 }), ...parts.flat()];
  return { modelId: "clock", revision: 1 as ModelState["revision"], elements: Object.fromEntries(list.map((e) => [e.id, e])), connections: [], settings: DEFAULT_SETTINGS };
};
/** Pairs of a time and a travel. */
const moments = (...k: readonly (readonly [number, number])[]): MoveMoment[] => k.map(([atS, travel]) => ({ atS, travel }));
const slide = (partId: string, localAxis: Three, ...k: readonly (readonly [number, number])[]): TimedMove => ({ partId, kind: "slide", localAxis, moments: moments(...k) });
const turn = (partId: string, ...k: readonly (readonly [number, number])[]): TimedMove => ({ partId, kind: "turn", localAxis: [0, 0, 1], moments: moments(...k) });
const X: Three = [1, 0, 0], Y: Three = [0, 1, 0], Z: Three = [0, 0, 1];
const go = (model: ModelState, ...movers: readonly TimedMove[]) => checkTogether(model, { kind: "together", movers }, []);

/** Two 1 m carts whose paths cross at the origin, 5 m from each. */
const CART = [box([-500, -500, 0], [500, 500, 1000])];
const CROSSING = modelOf(part("east", CART, [-5000, 0, 0]), part("north", CART, [0, -5000, 0]));

it("tells a crossing in turn from a crossing at once", () => {
  const both = go(CROSSING, slide("east", X, [0, 0], [10, 10_000]), slide("north", Y, [0, 0], [10, 10_000]));
  // Both fronts reach the other's near side after 4000 of 10,000.
  expect(both).toMatchObject({ kind: "together", state: "blocked", spanS: [0, 10], unresolved: [], contacts: [{ partId: "east", obstacleId: "north" }] });
  expect(both.contacts).toHaveLength(1);
  expect(both.contacts[0]?.atS).toBeCloseTo(4, 9);
  expect(both.contacts[0]?.travel).toBeCloseTo(4000, 6);
  expect(both.contacts[0]?.obstacleTravel).toBeCloseTo(4000, 6);
  expect(both.prefix).toEqual({ untilS: both.firstContactS?.freeToS, includesLimit: false });
  // East is over the crossing until its back passes x 500, after 6000. North's front is there after 4000: 2 s later will do.
  const late = (s: number) => go(CROSSING, slide("east", X, [0, 0], [10, 10_000]), slide("north", Y, [s, 0], [s + 10, 10_000]));
  expect(late(1.999).state).toBe("blocked");
  expect(late(2.001)).toMatchObject({ state: "clear", contacts: [], spanS: [0, 12.001], prefix: { untilS: 12.001, includesLimit: true }, firstContactS: null });
  // The order they are listed in changes nothing but the key.
  const swapped = go(CROSSING, slide("north", Y, [0, 0], [10, 10_000]), slide("east", X, [0, 0], [10, 10_000]));
  expect(swapped.contacts).toEqual(both.contacts);
});

it("follows a wait, a change of speed and a way back", () => {
  // East waits short of the crossing from 3 s to 8 s, while north goes over and away.
  const waits = slide("east", X, [0, 0], [3, 3000], [8, 3000], [15, 10_000]);
  expect(go(CROSSING, waits, slide("north", Y, [0, 0], [7, 10_000])).state).toBe("clear");
  // North comes back over it: its own back, now in front, is at y 500 again when it is at 6000, after 7 + 4 x 0.5 s = 9 s.
  // East's front reaches x -500 at 4000, after 9 s as well, so a little later both are in.
  const back = go(CROSSING, waits, slide("north", Y, [0, 0], [7, 10_000], [12, 0]));
  expect(back.contacts[0]?.atS).toBeCloseTo(9, 9);
  // One that stops on the crossing for good is still there after its own last moment.
  const stays = go(CROSSING, slide("north", Y, [0, 0], [1, 5000]), slide("east", X, [20, 0], [30, 10_000]));
  expect(stays.contacts[0]?.atS).toBeCloseTo(24, 9);
});

it("sees each of two doors free with the other parked, and the hit when both open", () => {
  // MOVES-01's own find: a side-hung leaf at the origin and a centre-pivot leaf at (1400, 500).
  const doors = modelOf(part("side", [box([0, -20, 0], [900, 20, 2000])]), part("centre", [box([-600, -20, 0], [600, 20, 2000])], [1400, 500, 0]));
  const spec = (partId: string) => ({ partId, kind: "turn", localAxis: Z, fromDeg: 0, toDeg: 90 }) as const;
  expect(checkTurnMove(doors, spec("side"), []).state).toBe("clear");
  expect(checkTurnMove(doors, spec("centre"), []).state).toBe("clear");
  expect(go(doors, turn("side", [0, 0], [1, 90]), turn("centre", [1, 0], [2, 90])).state).toBe("clear");
  expect(go(doors, turn("side", [1, 0], [2, 90]), turn("centre", [0, 0], [1, 90])).state).toBe("clear");
  const both = go(doors, turn("side", [0, 0], [1, 90]), turn("centre", [0, 0], [1, 90]));
  expect(both.state).toBe("blocked");
  expect(both.contacts[0]?.atS).toBeCloseTo(0.201244, 5);
});

it("lets a mover through where another has already left, which a parked check can't", () => {
  const model = modelOf(part("cart", CART), part("gate", [box([-600, 1000, 0], [600, 1100, 1000])]));
  expect(checkStraightMove(model, { partId: "cart", kind: "slide", localAxis: Y, fromMm: 0, toMm: 3000 }, []).state).toBe("blocked");
  const lift = slide("gate", Z, [0, 0], [2, 2000]);
  expect(go(model, slide("cart", Y, [1.5, 0], [4.5, 3000]), lift).state).toBe("clear");
  // The gate's underside passes the cart's top at 1 s. The cart's front gets there after 500 mm.
  expect(go(model, slide("cart", Y, [0, 0], [3, 3000]), lift).contacts[0]?.atS).toBeCloseTo(0.5, 9);
});

it("still checks each mover against everything that stays put, as the one-part checks do", () => {
  const wall = rec("wall", "wall", { levelId: "floor", start: { x: -3000, y: 3000 }, end: { x: 3000, y: 3000 }, height: 2400, thickness: 200 });
  const model = modelOf(part("cart", CART), part("far", CART, [20_000, 0, 0]), [wall]), away = slide("far", X, [0, 0], [4, 100]);
  const alone = checkStraightMove(model, { partId: "cart", kind: "slide", localAxis: Y, fromMm: 0, toMm: 4000 }, []);
  const together = go(model, slide("cart", Y, [0, 0], [4, 4000]), away);
  expect(alone.firstContactMm).toBeCloseTo(2400, 9);
  expect(together.contacts).toEqual([expect.objectContaining({ partId: "cart", obstacleId: "wall", obstacleTravel: null })]);
  expect(together.contacts[0]?.travel).toBeCloseTo(2400, 9);
  // A turn too: a leaf hinged 2500 from the wall's face with a 2600 reach.
  const leafed = modelOf(part("leaf", [box([0, 0, 0], [2600, 40, 1000])], [0, 400, 0]), part("far", CART, [20_000, 0, 0]), [wall]);
  const one = checkTurnMove(leafed, { partId: "leaf", kind: "turn", localAxis: Z, fromDeg: 0, toDeg: 180 }, []), two = go(leafed, turn("leaf", [0, 0], [180, 180]), away);
  expect(one.state).toBe("blocked");
  expect(two.contacts[0]?.atS).toBeCloseTo(one.firstContactDeg?.hiDeg ?? NaN, 2);
});

it("is never clear when something couldn't be read", () => {
  const east = slide("east", X, [0, 0], [1, 100]), north = slide("north", Y, [0, 0], [1, 100]);
  expect(go(CROSSING, east, north).state).toBe("clear");
  expect(checkTogether(CROSSING, { kind: "together", movers: [east, north] }, linkedMoveBounds([])).state).toBe("not-proven");
  const mystery = modelOf(part("east", CART, [-5000, 0, 0]), part("north", CART, [0, -5000, 0]), [rec("odd", "never_heard_of_it", {})]);
  expect(go(mystery, east, north)).toMatchObject({ state: "not-proven", unresolved: ["odd"], prefix: { untilS: 0, includesLimit: false }, unresolvedEvidence: [{ partId: null, obstacleId: "odd", fromS: 0 }] });
  // A round body only has a shape round it. That shape can rule a meeting out but never witness one.
  const drum = modelOf(part("east", [{ kind: "cylinder", center: [0, 0, 500], radius: 500, height: 1000, axis: "z" }], [-5000, 0, 0]), part("north", CART, [0, -5000, 0]));
  const met = go(drum, slide("east", X, [0, 0], [10, 10_000]), slide("north", Y, [0, 0], [10, 10_000]));
  expect(met).toMatchObject({ state: "not-proven", contacts: [], unresolved: ["north"] });
  // The drum's round side reaches the cart's corner when both are this far along, in metres.
  const round = 5 - 0.5 - 0.5 * Math.SQRT1_2;
  expect(met.prefix.untilS).toBeLessThanOrEqual(round);
  expect(met.prefix.untilS).toBeGreaterThan(round - 0.01);
});

it("refuses what it can't follow, one bad mover at a time", () => {
  const good = slide("north", Y, [0, 0], [1, 100]), east = (more: Data) => ({ ...slide("east", X, [0, 0], [1, 100]), ...more }) as unknown as TimedMove;
  const bad: readonly [string, TimedMove][] = [
    ["does-not-start-where-it-stands", east({ moments: moments([0, 50], [1, 100]) })],
    ...[[], "no", [{ atS: 0 }], moments([0, 0], [0, 100]), moments([1, 0], [0, 100]), moments([0, 0], [NaN, 100]), moments([0, 0], [1, Infinity]), moments([-1.5e308, 0], [1.5e308, 100]), moments([0, 0], [1, 1e308])].map((k): [string, TimedMove] => ["invalid-moments", east({ moments: k })]),
    ["unsupported-path", east({ kind: "arc" })],
    ["invalid-axis", east({ localAxis: [1, 0] })],
    ["invalid-axis", east({ localAxis: [0, 0, 0] })],
    ["invalid-turn-pivot", east({ kind: "turn", localPivotMm: undefined })],
    ["invalid-moments", east({ kind: "turn", moments: moments([0, 0], [1, 400_000]) })],
    ["invalid-rests-on", east({ restsOn: "deck" })],
  ];
  for (const [reason, mover] of bad) expect(go(CROSSING, mover, good)).toMatchObject({ state: "not-proven", contacts: [], unresolvedEvidence: [{ partId: "east", reason }], prefix: { untilS: 0 } });
  expect(go(CROSSING, good, good)).toMatchObject({ state: "not-proven", unresolvedEvidence: [{ reason: "listed-twice" }] });
  expect(go(CROSSING, good, slide("floor", X, [0, 0], [1, 1]))).toMatchObject({ state: "not-proven", unresolvedEvidence: [{ reason: "missing-moving-part" }] });
  expect(go(CROSSING)).toMatchObject({ state: "not-proven", unresolvedEvidence: [{ reason: "no-movers" }] });
});

it("excuses the floor it stands on, and never another mover", () => {
  const slab = rec("deck", "slab", { thickness: 150, outline: [[-9000, -9000], [9000, -9000], [9000, 9000], [-9000, 9000]].map(([x, y]) => ({ x, y })), placement: { kind: "area", levelId: "floor", vertical: "top", offsetMm: 0 } });
  const model = modelOf(part("east", CART, [-5000, 0, 0]), part("north", CART, [0, -5000, 0]), [slab]), on = { restsOn: ["deck"] };
  const east = slide("east", X, [0, 0], [10, 10_000]), later = turn("north", [0, 0], [9, 90]);
  expect(go(model, east, later).state).toBe("blocked");
  expect(go(model, { ...east, ...on }, { ...later, ...on })).toMatchObject({ state: "clear" });
  expect(go(model, { ...east, ...on }, { ...later, ...on }).coverage.find((c) => c.id === "deck")?.reason).toMatch(/stood-on-and-excused$/);
  expect(go(model, { ...east, ...on }, later).contacts.map((c) => [c.partId, c.obstacleId])).toEqual([["north", "deck"]]);
  // A lift isn't level, so the floor isn't excused.
  expect(go(model, { ...slide("east", Z, [0, 0], [1, 100]), ...on }, { ...later, ...on }).state).toBe("blocked");
  // A crate on a moving cart is in contact with it. Being carried is not standing on what stays put.
  const carried = modelOf(part("cart", CART), part("crate", CART, [0, 0, 1000])), ride = [[0, 0], [1, 1000]] as const;
  expect(go(carried, slide("cart", X, ...ride), { ...slide("crate", X, ...ride), restsOn: ["cart"] }).state).toBe("blocked");
});

it("never excuses a mover that comes up into what stands on it, whatever the two are called", () => {
  // Found by another lane's attack: a crate slides on a platform that rises 300 into it. Parked, the platform is all underfoot.
  for (const [crate, lift] of [["crate", "lift"], ["zcrate", "lift"]] as const) {
    const model = modelOf(part(lift, [box([-2000, -2000, -100], [2000, 2000, 0])]), part(crate, CART, [0, 0, 1]));
    const slides = { ...slide(crate, X, [0, 0], [4, 400]), restsOn: [lift] }, rises = slide(lift, Z, [0, 0], [4, 300]);
    const met = go(model, slides, rises);
    expect(met.state).toBe("blocked");
    expect(met.contacts[0]?.atS).toBeCloseTo(4 / 300, 9);
    expect(met.coverage.find((c) => c.id === lift)?.reason).toMatch(/named-as-stood-on-but-not-excused$/);
    // The same platform left alone is only a floor.
    expect(go(model, slides).state).toBe("clear");
  }
});

it("checks three at once, and names every pair that meets", () => {
  const model = modelOf(part("a", CART, [-5000, 0, 0]), part("b", CART, [0, -5000, 0]), part("c", CART, [5000, 3000, 0]));
  const [a, b] = [slide("a", X, [0, 0], [10, 10_000]), slide("b", Y, [2.5, 0], [12.5, 10_000])];
  expect(go(model, a, b).state).toBe("clear");
  // c comes along y 3000 to meet b, whose front is at y 2500 after 7000, at 9.5 s.
  const three = go(model, a, b, slide("c", [-1, 0, 0], [0, 0], [5, 5000]));
  expect(three.contacts.map((x) => [x.partId, x.obstacleId])).toEqual([["b", "c"]]);
  expect(three.contacts[0]?.atS).toBeCloseTo(9.5, 9);
});

it("goes stale when a timetable or either solid changes", () => {
  const movers = [slide("east", X, [0, 0], [1, 100]), slide("north", Y, [0, 0], [1, 100])], one = go(CROSSING, ...movers);
  expect(isMoveAnswerCurrent(one, go(CROSSING, ...movers))).toBe(true);
  expect(isMoveAnswerCurrent(one, go(CROSSING, movers[0] ?? turn("x"), slide("north", Y, [0, 0], [1.5, 100])))).toBe(false);
  const wider = modelOf(part("east", CART, [-5000, 0, 0]), part("north", [box([-501, -500, 0], [500, 500, 1000])], [0, -5000, 0]));
  expect(isMoveAnswerCurrent(one, go(wider, ...movers))).toBe(false);
});

it("counts time from anywhere, and at any size of clock", () => {
  // Seconds since 1970, and two carts that miss by 1 mm in time.
  const t = 1_798_000_000, at = (late: number) => go(CROSSING, slide("east", X, [t, 0], [t + 10, 10_000]), slide("north", Y, [t + late, 0], [t + late + 10, 10_000]));
  expect(at(2.001).state).toBe("clear");
  expect(at(1.999).state).toBe("blocked");
});

it("says when the second may start, and how much it may drift", () => {
  const open = openTogether(CROSSING, []), east = slide("east", X, [0, 0], [10, 10_000]), north = slide("north", Y, [0, 0], [10, 10_000]);
  // Each is on the crossing from 4 s to 6 s of its own clock, so 2 s either way is the least that will do.
  const starts = open.startsOf(east, north);
  expect(starts).toMatchObject({ anyTiming: false, spareS: [0, 0] });
  expect(starts?.notBetweenS).toHaveLength(1);
  const [lo, hi] = starts?.notBetweenS[0] ?? [NaN, NaN];
  expect(lo).toBeLessThanOrEqual(-2); expect(lo).toBeGreaterThan(-2.03);
  expect(hi).toBeGreaterThanOrEqual(2); expect(hi).toBeLessThan(2.03);
  // Three seconds late leaves it about one second of slack toward early, and any amount toward late.
  const late = open.startsOf(east, slide("north", Y, [3, 0], [13, 10_000]));
  expect(late?.spareS[0]).toBeCloseTo(1, 1);
  expect(late?.spareS[0]).toBeLessThanOrEqual(1);
  expect(late?.spareS[1]).toBe(Infinity);
  // If east stops on the crossing for good, north must be through first, and the last moment is when east gets there.
  const stops = open.startsOf(slide("east", X, [0, 0], [5, 5000]), north);
  expect(stops?.notBetweenS).toEqual([[expect.closeTo(-2, 1), Infinity]]);
  // One that is listed but stays on the crossing from its first moment to its last is in the way at every start.
  const sits = modelOf(part("east", CART, [-5000, 0, 0]), part("north", CART));
  expect(openTogether(sits, []).startsOf(east, slide("north", Y, [0, 0], [3, 0]))?.notBetweenS).toEqual([[-Infinity, Infinity]]);
  // Two that can't reach each other need no clock at all. Two that can't be followed get no answer.
  expect(open.startsOf(slide("east", [-1, 0, 0], [0, 0], [10, 10_000]), north)).toEqual({ anyTiming: true, notBetweenS: [], cells: [], spareS: [Infinity, Infinity] });
  expect(open.startsOf(east, slide("north", Y, [0, 5], [10, 10_000]))).toBeNull();
  expect(open.startsOf(east, east)).toBeNull();
});

it("never promises a start that a check finds blocked", () => {
  const doors = modelOf(part("side", [box([0, -20, 0], [900, 20, 2000])]), part("centre", [box([-600, -20, 0], [600, 20, 2000])], [1400, 500, 0]));
  const open = openTogether(doors, []), side = turn("side", [0, 0], [1, 90], [1.5, 90], [3, 0]), centre = turn("centre", [0, 0], [2, 90]);
  const starts = open.startsOf(side, centre, 2);
  if (!starts) throw new Error("no answer");
  const said = { free: 0, blocked: 0 };
  for (let d = -4; d <= 5; d += 0.0371) {
    const state = open.check({ kind: "together", movers: [side, { ...centre, moments: centre.moments.map((k) => ({ ...k, atS: k.atS + d })) }] }).state;
    if (starts.notBetweenS.some(([lo, hi]) => d >= lo && d <= hi)) said.blocked += state === "clear" ? 0 : 1;
    else { said.free++; expect(state).toBe("clear"); }
  }
  expect(said.free).toBeGreaterThan(20);
  expect(said.blocked).toBeGreaterThan(20);
});

it("counts a mover as in the way while it still waits to start", () => {
  // North waits on the crossing itself until 20 s. East gets there after 9000 of its way, at 9 s.
  const model = modelOf(part("east", CART, [-10_000, 0, 0]), part("north", CART));
  const met = go(model, slide("east", X, [0, 0], [20, 20_000]), slide("north", Y, [20, 0], [21, 5000]));
  expect(met.contacts[0]?.atS).toBeCloseTo(9, 9);
});

it("checks every body of a part, about the hinge it is given", () => {
  // A cart with a mast: only the mast, its second body, is as high as the boom. The boom swings about its insertion point, or another.
  const mast = [...CART, box([-50, -50, 1000], [50, 50, 3000])], boom = [box([0, -50, 2000], [3000, 50, 2200])];
  const model = modelOf(part("cart", mast, [0, 0, 0]), part("boom", boom, [-2000, 2000, 0]));
  const swing = (localPivotMm?: Three): TimedMove => ({ ...turn("boom", [0, 0], [9, -90]), ...(localPivotMm ? { localPivotMm } : {}) });
  const away = slide("cart", X, [0, 0], [9, 90]);
  expect(go(modelOf(part("cart", CART), part("boom", boom, [-2000, 2000, 0])), swing(), away).state).toBe("clear");
  expect(go(model, swing(), away).contacts.map((c) => [c.partId, c.obstacleId])).toEqual([["boom", "cart"]]);
  // From 3000 up the hinge line the boom's 3000 can't come down to the mast.
  expect(go(model, swing([0, 3000, 0]), away).state).toBe("clear");
});

it("never stands on a name that isn't there, or on itself", () => {
  const north = slide("north", Y, [0, 0], [1, 100]);
  for (const name of ["no-such-floor", "floor", "east"]) {
    // "floor" is the level: a reference, with nothing to stand on.
    expect(go(CROSSING, { ...slide("east", X, [0, 0], [1, 100]), restsOn: [name] }, north))
      .toMatchObject({ state: "not-proven", contacts: [], unresolvedEvidence: [{ partId: "east", obstacleId: name, reason: "unresolved-resting-support", fromS: 0 }] });
  }
});

it("rules furniture with no stated height out by its outline alone, as the one-part checks do", () => {
  const desk = rec("desk", "component", { category: "furniture", typeName: "Desk", position: { x: 0, y: 3000 }, rotationDeg: 0, levelId: "floor", size: { x: 1000, y: 600 } });
  const model = modelOf(part("cart", CART), part("far", CART, [20_000, 0, 0]), [desk]), far = slide("far", X, [0, 0], [1, 100]);
  const ask = (axis: Three, mm: number) => [checkStraightMove(model, { partId: "cart", kind: "slide", localAxis: axis, fromMm: 0, toMm: mm }, []).state, go(model, slide("cart", axis, [0, 0], [4, mm]), far).state];
  expect(ask(X, 3000)).toEqual(["clear", "clear"]);
  expect(ask(Y, 3000)).toEqual(["not-proven", "not-proven"]);
  // Too high to know what is under it.
  expect(ask(Z, 6e9)).toEqual(["not-proven", "not-proven"]);
  // It is no floor either, however low the desk might be.
  expect(go(model, { ...slide("cart", Y, [0, 0], [4, 3000]), restsOn: ["desk"] }, far).state).toBe("not-proven");
});

it("never calls two overlapping parts clear because a turn's pivot is absurdly far away", () => {
  // The rounding of numbers this large is more than the parts themselves, so the answer can't be clear.
  const slab = [box([0, 0, 0], [100, 100, 100])], model = modelOf(part("turner", slab), part("obstacle", slab));
  for (const reach of [1e6, 1e12, 1e15, 1e18])
    expect(go(model, { ...turn("turner", [0, 0], [1, 90]), localAxis: [2, 1, 1], localPivotMm: [2 * reach, reach, reach] }).state).not.toBe("clear");
});

it("gives the travel at a contact when the clock is too coarse to give the moment", () => {
  // A second and 10 m apart from here, but this late a clock only has steps of 0.12 ms, or 1.2 mm of travel.
  for (const t of [0, 999_999_999_999]) {
    const model = modelOf(part("cart", CART), part("wall", CART, [1000.1, 0, 0]));
    const [contact] = go(model, slide("cart", X, [t, 0], [t + 1, 10_000])).contacts;
    expect(contact?.travel).toBeCloseTo(0.1, 6);
    expect(contact?.freeToS).toBeLessThanOrEqual(contact?.atS ?? -1);
    // They are 0.1 mm apart at `t`, so the time given is the clock's next step.
    expect(contact?.atS).toBeGreaterThan(t);
  }
});

it("never calls a turn clear when its pivot is too far out to work with", () => {
  const slab = [box([0, 0, 0], [100, 100, 100])], model = modelOf(part("turner", slab), part("obstacle", slab));
  const far = (mm: number): TimedMove => ({ ...turn("turner", [0, 0], [1, 90]), localAxis: [1, 1, 1], localPivotMm: [mm, mm, mm] });
  for (const mm of [1.7e308, -1.7e308, 1e200]) expect(go(model, far(mm)).state).not.toBe("clear");
  expect(go(model, far(1.7e308)).unresolvedEvidence).toContainEqual({ partId: "turner", obstacleId: "turner", reason: "non-finite-geometry", fromS: 0 });
  // Asked when the other could start, it doesn't know either.
  expect(openTogether(model, []).startsOf(far(1.7e308), slide("obstacle", X, [0, 0], [1, 10]))).toBeNull();
});

it("finds a later contact with one that only waits", () => {
  const model = modelOf(part("a", CART), part("b", CART, [2000, 0, 0])), a = slide("a", X, [0, 0], [2, 2000]), b = slide("b", Y, [0, 0]);
  for (const answer of [go(model, a, b), go(model, b, a)]) {
    expect(answer.state).toBe("blocked");
    expect(answer.contacts[0]?.atS).toBeCloseTo(1, 9);
    expect(answer.contacts[0]).toMatchObject({ travel: expect.closeTo(1000, 6), obstacleTravel: 0 });
  }
});

it("says when the clock is too coarse to name a moment while they touch", () => {
  // One step of this clock is 0.12 ms, or 12 m of travel at this speed: right past the 1 m wall 10 mm away.
  const startS = 999_999_999_999;
  const model = modelOf(part("cart", CART), part("wall", CART, [1010, 0, 0]));
  const [fast] = go(model, slide("cart", X, [startS, 0], [startS + 1, 1e8])).contacts;
  expect(fast?.travel).toBeCloseTo(10, 5);
  expect(((fast?.atS ?? 0) - startS) * 1e8).toBeGreaterThan(2010);
  expect(fast?.touchingAtS).toBe(false);
  // At a walking pace the same clock's step falls while they touch, and an ordinary clock names the contact itself.
  expect(go(model, slide("cart", X, [startS, 0], [startS + 1, 1000])).contacts[0]?.touchingAtS).toBe(true);
  expect(go(model, slide("cart", X, [0, 0], [1, 1e8])).contacts[0]?.touchingAtS).toBe(true);
});

it("never gives a contact a time when the two are still apart", () => {
  const startS = 999_999_999_999;
  // The clock's steps are 0.1 ms here, and the cart covers 100 m in one.
  const [hit] = go(modelOf(part("cart", CART), part("wall", CART, [1000.1, 0, 0])), slide("cart", X, [startS, 0], [startS + 1, 1e9])).contacts;
  expect(hit?.travel).toBeCloseTo(0.1, 4);
  expect(hit?.atS).toBeGreaterThan(startS);
  expect(hit?.touchingAtS).toBe(false);
  // Touching from the start is met at the start.
  expect(go(modelOf(part("cart", CART), part("wall", CART, [1000, 0, 0])), slide("cart", X, [startS, 0], [startS + 1, 1e9])).contacts[0]).toMatchObject({ atS: startS, touchingAtS: true });
});

it("never puts a contact at the start when the whole move takes the shortest time there is", () => {
  const model = modelOf(part("cart", CART), part("wall", CART, [1500, 0, 0]));
  for (const endS of [Number.MIN_VALUE, 3 * Number.MIN_VALUE, 1e-310]) {
    const [hit] = go(model, slide("cart", X, [0, 0], [endS, 1000])).contacts;
    expect(hit?.travel).toBeCloseTo(500, 6);
    expect(hit?.atS).toBeGreaterThanOrEqual(endS / 2);
    expect(hit?.atS).toBeGreaterThan(0);
    expect(hit?.atS).toBeLessThanOrEqual(endS);
    // Free only up to before they meet, which is halfway.
    expect((hit?.freeToS ?? 1) / endS).toBeLessThanOrEqual(0.5);
  }
});
