/** @jest-environment node */
// SPDX-License-Identifier: Apache-2.0
// Which drawn bodies are read as wheels, and what else on the ground stops an answer.
import type { ModelState } from "@permitzip/bim-kernel";
import { checkHillTow, checkWheelLoads, type PartHillTowAsk, type PartWheelLoadAsk } from "../src";
import { across, disc, join, lug, R, ring, turned, vehicle, WHEELS, type Drawn, type Spot } from "./wheel-fixtures";

const ask: PartWheelLoadAsk = {
  partId: "part", axles: [{ id: "front", wheels: ["w0", "w1"] }, { id: "rear", wheels: ["w2", "w3"] }], weight: { forceN: [20_000, 20_000] },
  center: { x: [0, 0], y: [0, 0], z: [0.8, 0.8] }, grade: 0, crossSlope: 0, balanced: [], limits: [],
};
const first = (model: ModelState) => { const a = checkWheelLoads(model, ask); return "refused" in a ? a.refused : a.wheels[0]; };
const square = (i: number) => { const [x, y] = WHEELS[i] ?? [0, 0]; return across(`w${i}`, [[[y - R, 0], [y + R, 0], [y + R, 2 * R], [y - R, 2 * R]]], [x - 150, x + 150]); };
/** As many flat sides, with its corners on the circle. */
const sides = (n: number) => across("t", [Array.from({ length: n }, (_, i) => [900 + R * Math.cos((2 * Math.PI * i) / n), R + R * Math.sin((2 * Math.PI * i) / n)] as const)], [-930, -630]);
const plain = disc("w0", [-780, 900]);

it("reads a round wheel however it is turned, and never a square one", () => {
  for (const turn of [0, 45, 17]) {
    expect(first(vehicle(plain, { turn }))).toMatchObject({ id: "w0", xMm: -780, yMm: expect.closeTo(900, 9) as number, radiusMm: expect.closeTo(400, 9) as number });
    expect(first(vehicle(square(0), { turn, all: square }))).toMatch(/"w0" can't be read as a wheel: it isn't drawn round about its axle/);
    expect(first(vehicle(square(0), { turn }))).toMatch(/isn't drawn round/);
  }
});

it("reads the round shapes wheels are drawn as", () => {
  const tire = [[-930, 0], [-930, 360], [-900, 400], [-660, 400], [-630, 360], [-630, 0]] as const;
  const round: Record<string, Drawn> = {
    turned: turned("t", tire),
    "crowned, so it touches at its middle": turned("t", [[-930, 0], [-930, 390], [-780, 400], [-630, 390], [-630, 0]]),
    "grooved round its tread": join(turned("t", tire), turned("g", [[-790, 380], [-790, 450], [-770, 450], [-770, 380]], { operation: "cut" })),
    "a tire on a rim, with a square hub to one side": join(across("t", [{ at: [900, R], r: R }, { at: [900, R], r: 250 }], [-930, -630]), across("rim", [{ at: [900, R], r: 250 }], [-800, -700]), across("hub", [[[850, 350], [950, 350], [950, 450], [850, 450]]], [-1000, -600])),
    "with windows and an axle hole": join(plain, across("win", [[[850, 550], [950, 550], [950, 650], [850, 650]]], [-1000, 0], "cut"), ring("wins", "win_f", 5), across("bore", [{ at: [900, R], r: 40 }], [-1000, 0], "cut")),
    "two halves of a circle": { ...plain, sketches: plain.sketches.map(s => ({ ...s, points: [...s.points, { id: "h0", u: 1300, v: 400 }, { id: "h1", u: 500, v: 400 }], constraints: [{ kind: "fix" as const, point: "w0_c0", u: 900, v: 400 }, { kind: "fix" as const, point: "h0", u: 1300, v: 400 }, { kind: "fix" as const, point: "h1", u: 500, v: 400 }], entities: [{ kind: "arc" as const, id: "w0_e0", center: "w0_c0", start: "h0", end: "h1" }, { kind: "arc" as const, id: "w0_e1", center: "w0_c0", start: "h1", end: "h0" }] })), profiles: plain.profiles.map(p => ({ ...p, outer: { edges: ["w0_e0", "w0_e1"] } })) },
    // No gap is over 2 degrees, so flat ground never sits deeper than 0.1 mm into one.
    "a tread whose blocks leave no real gap": join(disc("t", [-780, 900], 390), lug("l", 380, 400, 4), ring("ls", "l_f", 60)),
    // 400 mm less 400 cos(180/80 degrees) is 0.31 mm.
    "eighty sides": sides(80),
  };
  for (const [name, drawn] of Object.entries(round)) for (const turn of [0, 31]) {
    const got = first(vehicle(drawn, { turn }));
    if (typeof got !== "object") throw new Error(`${name}: ${String(got)}`);
    expect(got.radiusMm).toBeCloseTo(400, 6);
    expect(got.xMm).toBeCloseTo(-780, 6);
    expect(got.yMm).toBeCloseTo(900, 6);
  }
});

it("says why a shape can't be read as a wheel", () => {
  const box = (id: string, v: Spot, operation: "cut" | "intersect") => across(id, [[[700, v[0]], [1100, v[0]], [1100, v[1]], [700, v[1]]]], [-2000, 0], operation);
  const not: readonly (readonly [string, Drawn, RegExp])[] = [
    ["a round body off its axle", across("t", [{ at: [900, 420], r: R }], [-930, -630]), /axle doesn't run through its middle/],
    ["turned about a line off its axle", turned("t", [[-930, 0], [-930, 400], [-630, 400], [-630, 0]], { off: 20 }), /axle doesn't run through its middle/],
    ["a round body off its axle inside a wheel, past its tread", join(plain, across("t", [{ at: [900, 410], r: 395 }], [-930, -630])), /isn't drawn round/],
    ["a flat cut on it", join(plain, box("c", [760, 900], "cut")), /a cut may reach its tread/],
    ["a notch cut in it", join(plain, across("c", [[[895, 700], [905, 700], [905, 900], [895, 900]]], [-2000, 0], "cut")), /a cut may reach its tread/],
    ["cut down to a box", join(plain, box("c", [0, 800], "intersect")), /a cut may reach its tread/],
    ["three quarters of a turn", turned("t", [[-930, 0], [-930, 400], [-630, 400], [-630, 0]], { sweep: 270 }), /isn't drawn round/],
    ["twelve blocks with gaps", join(disc("t", [-780, 900], 360), lug("l", 350, 400, 10), ring("ls", "l_f", 12)), /isn't drawn round/],
    ["an eight sided one", sides(8), /isn't drawn round/],
    ["a forty sided one", sides(40), /isn't drawn round/],
    ["a cone", turned("t", [[-930, 0], [-930, 400], [-630, 340], [-630, 0]]), /slopes to one side/],
    ["two wheels on one axle", join(across("a", [{ at: [900, R], r: R }], [-930, -630]), across("b", [{ at: [900, R], r: R }], [630, 930]), across("s", [{ at: [900, R], r: 40 }], [-700, 700])), /two places too far apart/],
  ];
  for (const [name, drawn, why] of not) for (const turn of [0, 45]) {
    const got = first(vehicle(drawn, { turn }));
    if (typeof got !== "string") throw new Error(`${name} was read as a wheel`);
    expect(got).toMatch(why);
  }
});

it("gives no verdict, tip or load when something else may stand on the ground", () => {
  const foot = (bottom: number) => across("foot", [[[1800, bottom], [2000, bottom], [2000, 200], [1800, 200]]], [-100, 100]);
  // By itself this goes over its front wheels. A foot ahead of them can carry 7,900 N at y = 1.9 m and hold it level:
  // 2 x 5,550 N at 0.9 m, 2 x 500 N at -1 m and the foot make 20,000 N and its 24,000 N m.
  expect(2 * 5550 + 2 * 500 + 7900).toBe(20_000);
  expect(2 * 5550 * 0.9 - 2 * 500 + 7900 * 1.9).toBeCloseTo(20_000 * 1.2, 6);
  const nose = { ...ask, center: { ...ask.center, y: [1.2, 1.2] as const } };
  expect(checkWheelLoads(vehicle(plain), nose)).toMatchObject({ verdict: "short", tips: "yes" });
  for (const asked of [ask, nose]) for (const bottom of [0, -50]) expect(checkWheelLoads(vehicle(plain, { ground: foot(bottom) }), asked)).toEqual({ refused: "The fixed part of this model may reach the ground too and carry some of this, so what the wheels carry isn't known." });
  // Clear of the ground, it changes nothing.
  expect(checkWheelLoads(vehicle(plain, { ground: foot(1) }), nose)).toEqual(checkWheelLoads(vehicle(plain), nose));
});

it("says the same for hills: round wheels only, and nothing else on the ground", () => {
  const grip = { holding: [0.8, 0.9] as const }, hill: PartHillTowAsk = {
    partId: ask.partId, axles: ask.axles, weight: { forceN: [20_000, 20_000] }, center: { x: [0, 0], y: [0, 0], z: [0.7, 0.7] }, drag: [0.02, 0.03], drives: { axles: ["rear"] }, brakes: { axles: ["front"] },
    gripCounts: "before_drag", grip: { front: grip, rear: grip }, grade: 0.1, crossSlope: 0.02,
  };
  expect(checkHillTow(vehicle(plain, { turn: 45 }), hill)).toMatchObject({ up: { verdict: "met" }, hold: { verdict: "met" }, down: { verdict: "met" } });
  expect(checkHillTow(vehicle(sides(4), { turn: 45 }), hill)).toEqual({ refused: expect.stringMatching(/^"w0" can't be read as a wheel: it isn't drawn round about its axle/) });
  const foot = across("foot", [[[1800, 0], [2000, 0], [2000, 200], [1800, 200]]], [-100, 100]);
  expect(checkHillTow(vehicle(plain, { ground: foot }), hill)).toEqual({ refused: expect.stringMatching(/^The fixed part of this model may reach the ground too/) });
});
