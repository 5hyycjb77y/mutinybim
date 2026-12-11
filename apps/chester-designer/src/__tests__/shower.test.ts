// The shower configurator's engine: refusals with reasons, the way in, water and trap, fall, splash, checks. Pure.
import { BATH, ENSUITE } from "./shower-sites";
import { derive, trapFor, pointFall, frameFor, simulateSplash, validDesign, DEFAULTS, AXES, SIZES, type RoomSite, type ShowerDesign } from "../shower";

const walkIn = (over: Partial<ShowerDesign> = {}): ShowerDesign => ({ ...DEFAULTS.bath, layout: "shower", w: 60, d: 34, glass: "fixed", glassIn: 30, ...over });
const said = (d: ReturnType<typeof derive>, re: RegExp) => d.checks.some(c => re.test(c.text));

describe("the frame", () => {
  test("puts the wet end in the chosen corner of the back wall and round-trips", () => {
    const f = frameFor(BATH, "n", "right", 60);
    const wet = f.toPlan(60, 0);
    expect(wet.x).toBeCloseTo(BATH.rect.x1, 6); expect(wet.y).toBeCloseTo(BATH.rect.y1, 6);
    const back = f.toLocal(f.toPlan(12.5, 7)); expect(back.x).toBeCloseTo(12.5, 6); expect(back.y).toBeCloseTo(7, 6);
    expect(f.span).toBeCloseTo(77.1, 0); expect(f.across).toBeCloseTo(103.5, 0);
    const left = frameFor(ENSUITE, "e", "left", 48).toPlan(48, 0); // facing east, the left corner is the north one
    expect(left.y).toBeCloseTo(ENSUITE.rect.y1, 6); expect(left.x).toBeCloseTo(ENSUITE.rect.x1, 6);
  });
});

describe("the defaults", () => {
  test.each([["bath", BATH], ["ensuite", ENSUITE]] as const)("the %s's default shower lands", (key, site) => {
    const d = derive(DEFAULTS[key], site);
    expect(d.refusals).toEqual([]);
    expect(d.ok).toBe(true);
  });
  test("the ensuite's outside wall has a window in the shower, and the house says so", () => {
    expect(said(derive(DEFAULTS.ensuite, ENSUITE), /window sits inside the shower/)).toBe(true);
  });
});

describe("the glass sets the way in", () => {
  test("dragging fixed glass past 22 in of way in is refused, with the reason", () => {
    const d = derive(walkIn({ glassIn: 40 }), BATH);
    expect(d.ok).toBe(false);
    expect(d.refusals.join(" ")).toMatch(/The way in would be 20 in: a shower needs at least 22 in clear to step in \(IRC 2021 P2708\.1\)/);
    expect(derive(walkIn({ glassIn: 38 }), BATH).ok).toBe(true);
  });
  test("a sliver of glass is refused", () => {
    expect(derive(walkIn({ glassIn: 8 }), BATH).refusals.join(" ")).toMatch(/narrower than 12 in/);
  });
  test("a slider's way in is the narrower panel less the overlap", () => {
    const d = derive(walkIn({ glass: "slider", glassIn: 30 }), BATH);
    expect(d.geo.entry[1] - d.geo.entry[0]).toBeCloseTo(28, 6);
    expect(derive(walkIn({ glass: "slider", glassIn: 22 }), BATH).refusals.join(" ")).toMatch(/way in would be 20 in/);
  });
  test("a hinged door: too wide is refused; on a tub it is refused", () => {
    expect(derive(walkIn({ glass: "hinged", glassIn: 0 }), BATH).refusals.join(" ")).toMatch(/60 in glass door is too heavy/);
    expect(derive(walkIn({ glass: "hinged", glassIn: 30 }), BATH).ok).toBe(true);
    expect(derive({ ...DEFAULTS.bath, glass: "hinged" }, BATH).refusals.join(" ")).toMatch(/can't swing over the tub/);
  });
  test("with the door shut, the spray stays in", () => {
    const d = derive(walkIn({ glass: "hinged", glassIn: 30, water: { rain: true, hand: true, sprays: 4, together: true } }), BATH);
    expect(d.splash.doorShut).toBe(true);
    expect(said(d, /spray stays in/)).toBe(true);
  });
});

describe("water and the trap (Table 709.1)", () => {
  test("the rows", () => {
    expect(trapFor(2.5)).toMatchObject({ trapIn: 1.5, dfu: 2 });
    expect(trapFor(9.5)).toMatchObject({ trapIn: 2, dfu: 3 });
    expect(trapFor(20)).toMatchObject({ trapIn: 3 });
  });
  test("every outlet running together sizes the trap; one at a time, the biggest group", () => {
    const all = derive(walkIn({ water: { rain: true, hand: true, sprays: 4, together: true } }), BATH);
    expect(all.water.peak).toBeCloseTo(2.5 + 1.8 + 4 * 1.3, 6);
    expect(all.water.trapIn).toBe(2);
    expect(said(all, /Drain trap at least 2 in: 9\.5 gpm from 6 outlets running together/)).toBe(true);
    const one = derive(walkIn({ water: { rain: true, hand: true, sprays: 4, together: false } }), BATH);
    expect(one.water.peak).toBeCloseTo(5.2, 6);
    expect(one.water.trapIn).toBe(1.5);
  });
  test("a tub keeps the bathtub trap", () => {
    const d = derive(DEFAULTS.bath, BATH);
    expect(d.water.trapIn).toBe(1.5); expect(d.water.row).toBe("Bathtub");
  });
});

describe("drain and fall", () => {
  test("a point drain falls ¼ in per ft from the farthest corner", () => {
    const p = pointFall({ x0: 0, x1: 60, y0: 0, y1: 28 }, { x: 30, y: 14 });
    expect(p.run).toBeCloseTo(Math.hypot(30, 14), 6);
    expect(p.fall).toBeCloseTo(Math.hypot(30, 14) / 48, 6);
  });
  test("under the water: steeper near the wet wall, and said so", () => {
    const d = derive(walkIn({ drain: "wet" }), BATH);
    expect(d.fall.steep!).toBeGreaterThan(0.5);
    expect(said(d, /steeper underfoot/)).toBe(true);
  });
  test("a long drain falls one way; curbless on a slab needs the slab dropped", () => {
    const d = derive(walkIn({ drain: "linear-entry", threshold: "curbless", glassIn: 30 }), BATH);
    expect(d.fall.kind).toBe("linear");
    expect(d.fall.fall).toBeCloseTo((34 - 1 - 1.25) / 48, 6);
    expect(said(d, /slab is cut and dropped about/)).toBe(true);
  });
});

describe("seats and niches", () => {
  test("the drain under a seat is refused, whatever the seat", () => {
    const d = derive(walkIn({ w: 72, d: 36, glassIn: 30, bench: "end", drain: "linear-entry" }), BATH);
    expect(d.refusals.join(" ")).toMatch(/drain would sit under the seat at the dry end: refused/);
    const corner = derive(walkIn({ w: 36, d: 36, glassIn: 12, bench: "corner", drain: "centre" }), BATH);
    expect(corner.refusals.join(" ")).not.toMatch(/drain would sit under/);
  });
  test("a seat by the way in is measured past, at knee height", () => {
    const d = derive(walkIn({ w: 48, d: 36, glassIn: 24, bench: "end", drain: "wet" }), BATH);
    expect(d.entryClear).toBeCloseTo(9, 6);
    expect(d.refusals.join(" ")).toMatch(/leave 9 in to step past at knee height/);
    expect(derive(walkIn({ w: 77, d: 40, glassIn: 30, bench: "end", drain: "wet" }), BATH).ok).toBe(true);
  });
  test("a seat set into the wall needs a real wall, not the new short one", () => {
    expect(derive(walkIn({ bench: "recessed" }), BATH).refusals.join(" ")).toMatch(/new short wall/);
    const full = derive(walkIn({ w: 77, d: 40, glassIn: 30, bench: "recessed" }), BATH);
    expect(full.ok).toBe(true);
    expect(said(full, /takes about 16 in out of the entry \/ hall/)).toBe(true);
  });
  test("a niche in an outside wall is refused; in the back wall it asks the Walls tab's call", () => {
    expect(derive({ ...DEFAULTS.ensuite, niche: "end" }, ENSUITE).refusals.join(" ")).toMatch(/outside wall/);
    expect(said(derive(walkIn({ niche: "back" }), BATH), /niche goes between two studs.*Holds nothing up/)).toBe(true);
    expect(derive(walkIn({ niche: "end" }), BATH).checks.find(c => /between two studs/.test(c.text))!.level).toBe("warn"); // the wet end is a likely-bearing wall
  });
  test("the tub has no seat", () => {
    expect(derive({ ...DEFAULTS.bath, bench: "corner" }, BATH).refusals.join(" ")).toMatch(/With the tub in, there's no seat/);
  });
});

describe("size", () => {
  test("a sliver beside the shower is refused, wall to wall is fine", () => {
    expect(derive(walkIn({ w: 75 }), BATH).refusals.join(" ")).toMatch(/sliver/);
    expect(derive(walkIn({ w: 77, d: 40 }), BATH).ok).toBe(true);
  });
  test("too small and too big are refused", () => {
    expect(derive(walkIn({ w: 30, d: 30, glassIn: 0, glass: "none" }), BATH).refusals.join(" ")).toMatch(/smallest shower the code allows/);
    expect(derive(walkIn({ w: 90 }), BATH).refusals.join(" ")).toMatch(/Too big for the room/);
  });
  test("a shower over the bathroom door is refused", () => {
    // Against the west wall, its wet end south: right across the door.
    expect(derive(walkIn({ back: "w", wetEnd: "left", w: 60, d: 32 }), BATH).refusals.join(" ")).toMatch(/door would open into the shower/);
  });
});

describe("checks in plain words", () => {
  test("the bathroom door and the step-out room", () => {
    const ens60 = derive({ ...DEFAULTS.ensuite, w: 60 }, ENSUITE);
    expect(ens60.checks.some(c => /door swings through where you step out|door would open into the shower/.test(c.text) || /door would open into the shower/.test(ens60.refusals.join(" ")))).toBe(true);
    expect(said(derive(walkIn(), BATH), /Room to step out: 24 in/)).toBe(true);
  });
  test("the switch by the door, assumed, and the 3 ft zone", () => {
    const d = derive(walkIn({ back: "s", wetEnd: "left", w: 60, d: 34, glassIn: 30 }), BATH);
    expect(said(d, /assumed beside the door/)).toBe(true);
    expect(d.checks.filter(c => c.topic === "electric").length).toBeGreaterThan(1);
    const near = derive(walkIn(), { ...BATH, devices: [{ name: "A plug", at: frameFor(BATH, "n", "right", 60).toPlan(10, 40), z: 40 }] });
    expect(said(near, /A plug is 6 in from the shower's way in: inside the 3 ft zone/)).toBe(true);
  });
  test("splash: an estimate, more with sprays and less glass", () => {
    const quiet = derive(walkIn({ water: { rain: true, hand: false, sprays: 0, together: true } }), BATH);
    const loud = derive(walkIn({ glassIn: 14, water: { rain: true, hand: false, sprays: 4, together: true } }), BATH);
    expect(quiet.splash.share).toBeLessThan(loud.splash.share);
    expect(loud.splash.share).toBeGreaterThan(0.02);
    expect(said(loud, /estimate, not CFD/)).toBe(true);
    expect(simulateSplash(loud.geo).rays).toBe(loud.splash.rays);
  });
  test("a hinged shower door's swing is checked", () => {
    const d = derive(walkIn({ glass: "hinged", glassIn: 30 }), BATH);
    expect(d.checks.some(c => c.topic === "glass" && /shower door/.test(c.text))).toBe(true);
  });
});

describe("every combination", () => {
  test("each one either lands or is refused with a reason, never throws", () => {
    let n = 0, ok = 0;
    for (const site of [BATH, ENSUITE]) for (const size of SIZES[site.key]) for (const glass of AXES.glass) for (const glassIn of [0, 14, 30])
      for (const drain of AXES.drain) for (const bench of AXES.bench) for (const niche of AXES.niche) for (const threshold of AXES.threshold) for (const sprays of [0, 4] as const) {
        const ds: ShowerDesign = { ...DEFAULTS[site.key], w: size.w, d: size.d, layout: size.layout, glass, glassIn, drain, bench, niche, threshold, water: { rain: true, hand: true, sprays, together: true } };
        const r = derive(ds, site); n++;
        if (r.ok) ok++; else expect(r.refusals.every(t => t.length > 20)).toBe(true);
        expect(r.checks.every(c => c.text.length > 10)).toBe(true);
        expect(validDesign(ds)).toBe(true);
      }
    expect(n).toBe(7 * 4 * 3 * 4 * 4 * 3 * 2 * 2); // 16,128
    expect(ok).toBeGreaterThan(200);
  });
  test("a bad saved design is caught", () => {
    expect(validDesign({ ...DEFAULTS.bath, glass: "beaded curtain" })).toBe(false);
    expect(validDesign({ ...DEFAULTS.bath, w: Infinity })).toBe(false);
  });
});
