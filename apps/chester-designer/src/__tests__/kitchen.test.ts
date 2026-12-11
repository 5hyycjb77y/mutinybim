// The kitchen rules (design guidance, not code): re-flowing a run on 3 in steps, the work triangle, landing space,
// aisles, walkways and swings, and the elevation; and building on the measured kitchen. Made-up runs and a made-up house.
import { reflow, swap, toLine, workTriangle, landingSpace, aisles, walkway, swingClashes, overlaps, dishwasherToSink, uppers, counters, elevationSvg, sizesFor, sinkBaseMin, sinkWidth, SIZES, IN, type Run, type Item } from "../kitchen";
import { apart, cabinetBoxes, cutHoles, holesFor, outside, sawFor, type Box, type Seg, type V3 } from "../casework";
import { TWIN_TAG, kitchenCommands, packFrame, readKitchen, unpackFrame } from "../kitchen-model";

// A galley: a 120 in range wall facing a 120 in sink wall across a 42 in aisle (front to front). Metres for the plan.
const galley = (aisle = 42, rangeItems?: Item[], sinkItems?: Item[]): Run[] => [
  { id: "A", name: "Range wall", start: { x: 0, y: 0 }, dir: { x: 1, y: 0 }, front: { x: 0, y: 1 }, length: 120, fillerAt: "end", uppers: true,
    items: rangeItems ?? [{ kind: "base", w: 24 }, { kind: "range", w: 30, model: "RNG-30-SI" }, { kind: "drawers", w: 36 }, { kind: "fridge", w: 30, model: "REF-30-TF" }] },
  { id: "B", name: "Sink wall", start: { x: 120 * IN, y: (48 + aisle) * IN }, dir: { x: -1, y: 0 }, front: { x: 0, y: -1 }, length: 120, fillerAt: "end", uppers: true,
    window: { from: 36, to: 84, sill: 36, head: 84 },
    items: sinkItems ?? [{ kind: "base", w: 36 }, { kind: "sink", w: 36 }, { kind: "dw", w: 24, model: "DW-24-BI" }, { kind: "base", w: 24 }] },
];
const widths = (items: Item[]) => items.map(i => (i.model ? i.model : `${i.kind}${Math.round(i.w * 100) / 100}`));
const total = (items: Item[]) => items.reduce((a, i) => a + i.w, 0);

describe("re-flowing a run", () => {
  const run: Run = { id: "E", name: "Range wall", start: { x: 0, y: 0 }, dir: { x: 1, y: 0 }, front: { x: 0, y: 1 }, length: 115.95, fillerAt: "end", uppers: true, items: [] };
  const asBuilt: Item[] = [{ kind: "blind", w: 36 }, { kind: "range", w: 30, model: "RNG-30-SI" }, { kind: "drawers", w: 18 }, { kind: "fridge", w: 30, model: "REF-30-TF" }];

  test("a run that doesn't come out even gets a filler strip", () => {
    const r = reflow(run, asBuilt, "inch");
    expect(r.ok).toBe(true);
    expect(widths(r.items)).toEqual(["blind36", "RNG-30-SI", "drawers18", "REF-30-TF", "filler1.95"]);
    expect(total(r.items)).toBeCloseTo(115.95, 6);
  });
  test("swap to a 36 in range: the nearest cabinet steps down 3 in at a time, not the blind corner", () => {
    const start = { ...run, items: reflow(run, asBuilt, "inch").items };
    const s = swap(start, "inch", 1, { kind: "range", w: 36, model: "RNG-36-GS" });
    expect(s.ok).toBe(true);
    expect(widths(s.items)).toEqual(["blind36", "RNG-36-GS", "drawers12", "REF-30-TF", "filler1.95"]);
    expect(s.changed).toEqual(["The 18 in drawer base becomes 12 in."]);
    expect(total(s.items)).toBeCloseTo(115.95, 6);
  });
  test("and back: swapping to a 30 in range grows it back", () => {
    const wide = { ...run, items: [{ kind: "blind", w: 36 }, { kind: "range", w: 36, model: "RNG-36-GS" }, { kind: "drawers", w: 12 }, { kind: "fridge", w: 30, model: "REF-30-TF" }, { kind: "filler", w: 1.95 }] as Item[] };
    expect(widths(swap(wide, "inch", 1, { kind: "range", w: 30, model: "RNG-30-SI" }).items)).toEqual(["blind36", "RNG-30-SI", "drawers18", "REF-30-TF", "filler1.95"]);
  });
  test("every cabinet stays on its line's sizes", () => {
    const s = swap({ ...run, items: reflow(run, asBuilt, "inch").items }, "inch", 1, { kind: "range", w: 36, model: "RNG-36-GS" });
    for (const it of s.items) if (sizesFor(it.kind, "inch")) expect(sizesFor(it.kind, "inch")).toContain(it.w);
    expect(SIZES.inch.base!.every((w, i, a) => i === 0 || w - a[i - 1] === 3)).toBe(true);
  });
  test("too long for anything to give: refused, in plain words", () => {
    const short = { ...run, length: 100 };
    const s = swap({ ...short, items: asBuilt }, "inch", 1, { kind: "range", w: 36, model: "RNG-36-GS" });
    expect(s.ok).toBe(false);
    expect(s.why).toMatch(/too long/);
  });
  test("a longer wall: the nearest cabinet grows to take it up", () => {
    expect(widths(reflow({ ...run, length: 130 }, asBuilt, "inch").items)).toEqual(["blind36", "RNG-30-SI", "drawers33", "REF-30-TF", "filler1"]);
  });
  test("a gap wider than a filler, with nothing to grow, gets a cabinet", () => {
    const r = reflow({ ...run, length: 80 }, [{ kind: "range", w: 30, model: "RNG-30-SI" }, { kind: "fridge", w: 30, model: "REF-30-TF" }], "inch");
    expect(widths(r.items)).toEqual(["RNG-30-SI", "REF-30-TF", "base18", "filler2"]);
    expect(r.changed).toEqual(["An 18 in base cabinet fills the gap."]);
  });
  test("flat-pack: every cabinet on a metric frame size, fillers take up the rest", () => {
    const f = toLine({ ...run, items: reflow(run, asBuilt, "inch").items }, "flat");
    expect(f.ok).toBe(true);
    for (const it of f.items) if (sizesFor(it.kind, "flat")) expect(sizesFor(it.kind, "flat")).toContain(it.w);
    expect(total(f.items)).toBeCloseTo(115.95, 6);
  });
});

describe("the work triangle (design guidance)", () => {
  test("a galley with the sink across from the range: an easy triangle", () => {
    const t = workTriangle(galley())!;
    expect(t.verdict).toBe("ok");
    expect(t.words).toMatch(/in all/);
  });
  test("sink and range face to face across a tight aisle: a leg under 4 ft", () => {
    const g = galley(30, undefined, [{ kind: "base", w: 54 }, { kind: "sink", w: 30 }, { kind: "base", w: 36 }]);
    const t = workTriangle(g)!;
    expect(t.verdict).toBe("tight");
    expect(t.words).toMatch(/Sink to range is under 4 ft/);
  });
});

describe("landing space", () => {
  test("range with 24 in one side and 36 the other passes; the fridge's handle side counts", () => {
    const l = landingSpace(galley());
    expect(l.find(f => /range/.test(f.words))!.verdict).toBe("ok");
    // The fridge at the end of the run hinges on the wall side: its handle faces the 36 in drawer base.
    expect(l.find(f => /fridge/.test(f.words))!.words).toMatch(/handle side: 3 ft of counter/);
  });
  test("a range jammed against the fridge is short of counter", () => {
    const l = landingSpace(galley(42, [{ kind: "base", w: 42 }, { kind: "range", w: 30, model: "RNG-30-SI" }, { kind: "fridge", w: 30, model: "REF-30-TF" }, { kind: "base", w: 18 }]));
    expect(l.find(f => /range/.test(f.words))!.verdict).toBe("tight");
    expect(l.find(f => /range/.test(f.words))!.words).toMatch(/Aim for 15 in on one side and 12/);
  });
  test("counter round a corner counts toward the sink", () => {
    const [, sink] = galley(); const corner = { ...sink, cornerAdd: { start: 24 } };
    const before = landingSpace([galley()[0], sink]).find(f => /sink/.test(f.words))!.words, after = landingSpace([galley()[0], corner]).find(f => /sink/.test(f.words))!.words;
    expect(before).toMatch(/3 ft of counter on the left/);
    expect(after).toMatch(/5 ft of counter on the left/);
  });
});

describe("aisles, walkways and the dishwasher", () => {
  test("42 in is room for one cook, 48 for two, under 36 too tight to pass", () => {
    const flat = (a: number) => galley(a, [{ kind: "base", w: 120 }], [{ kind: "base", w: 120 }]);
    expect(aisles(flat(42))[0].words).toMatch(/Room for one cook/);
    expect(aisles(flat(48))[0].words).toMatch(/Room for two cooks/);
    expect(aisles(flat(40))[0].verdict).toBe("tight");
    expect(aisles(flat(34))[0].verdict).toBe("clash");
  });
  test("the fridge standing proud narrows the aisle in front of it", () => {
    // The fridge is 30 in deep, 6 in past the cabinets: 42 in front to front becomes 36 at the fridge.
    expect(aisles(galley(42))[0].words).toMatch(/3 ft to work in/);
  });
  test("walkway past the end of a peninsula", () => {
    const pen: Run = { id: "P", name: "Peninsula", start: { x: 0, y: 0 }, dir: { x: 1, y: 0 }, front: { x: 0, y: 1 }, length: 72, fillerAt: "end", uppers: false, overhangBack: 10, items: [{ kind: "base", w: 72 }] };
    const room = (end: number) => [{ x: -1, y: -2 }, { x: (72 + end) * IN, y: -2 }, { x: (72 + end) * IN, y: 3 }, { x: -1, y: 3 }];
    expect(walkway(pen, room(40))!.verdict).toBe("ok");
    expect(walkway(pen, room(32))!.verdict).toBe("tight");
  });
  test("the dishwasher within 36 in of the sink", () => {
    expect(dishwasherToSink(galley())!.verdict).toBe("ok");
    expect(dishwasherToSink(galley(42, undefined, [{ kind: "sink", w: 36 }, { kind: "base", w: 36 }, { kind: "base", w: 24 }, { kind: "dw", w: 24, model: "DW-24-BI" }]))!.verdict).toBe("tight");
  });
});

describe("swings", () => {
  test("convex outlines: overlap and apart", () => {
    const sq = (x: number, y: number) => [{ x, y }, { x: x + 1, y }, { x: x + 1, y: y + 1 }, { x, y: y + 1 }];
    expect(overlaps(sq(0, 0), sq(0.5, 0.5))).toBe(true);
    expect(overlaps(sq(0, 0), sq(1.2, 0))).toBe(false);
    expect(overlaps(sq(0, 0), sq(1, 0))).toBe(false); // touching isn't hitting
  });
  test("a dishwasher door and drawers opposite each other across a tight aisle clash", () => {
    const g = galley(36, [{ kind: "base", w: 48 }, { kind: "drawers", w: 24 }, { kind: "base", w: 48 }], [{ kind: "base", w: 48 }, { kind: "dw", w: 24, model: "DW-24-BI" }, { kind: "base", w: 48 }]);
    const c = swingClashes(g);
    expect(c).toHaveLength(1);
    expect(c[0].words).toMatch(/drawer base drawers and the dishwasher door hit each other|dishwasher door and the 24 in drawer base drawers hit each other/);
  });
  test("the same across a wide aisle: clear", () => {
    const g = galley(54, [{ kind: "base", w: 48 }, { kind: "drawers", w: 24 }, { kind: "base", w: 48 }], [{ kind: "base", w: 48 }, { kind: "dw", w: 24, model: "DW-24-BI" }, { kind: "base", w: 48 }]);
    expect(swingClashes(g)).toHaveLength(0);
  });
  test("two cabinet doors are opened one at a time: never a clash", () => {
    const g = galley(20, [{ kind: "base", w: 120 }], [{ kind: "base", w: 120 }]);
    expect(swingClashes(g)).toHaveLength(0);
  });
});

describe("uppers, counters and the elevation", () => {
  test("no wall cabinet over the window; a hood and a short cabinet over the range; a short one over the fridge", () => {
    const [a, b] = galley();
    const ua = uppers(a, "inch"), ub = uppers(b, "inch");
    expect(ua.filter(u => u.kind === "hood")).toHaveLength(1);
    expect(ua.find(u => u.kind === "wall" && u.from === 90 && u.to === 120)!.bottom).toBe(72); // over the fridge
    expect(ub.some(u => u.to > 36 && u.from < 84)).toBe(false);
  });
  test("a wall cabinet past the end of the base run stays inside the drawing (the measured U-NE)", () => {
    // The sink wall as measured: 66.5 in of bases, the NE wall cabinet 60.45–78.5 in (on to the corner cabinet).
    const n: Run = { id: "N", name: "Sink wall", start: { x: 0, y: 0 }, dir: { x: 1, y: 0 }, front: { x: 0, y: -1 }, length: 66.5, fillerAt: "start", uppers: true, items: [{ kind: "sink", w: 48 }, { kind: "base", w: 18.5 }] };
    const ups = [{ kind: "wall" as const, from: -20.55, to: 9.45, bottom: 54, top: 84, depth: 12 }, { kind: "wall" as const, from: 60.45, to: 78.5, bottom: 54, top: 84, depth: 12 }];
    const svg = elevationSvg(n, ups), W = Number(/viewBox="0 0 ([\d.]+)/.exec(svg)![1]);
    expect(W).toBeCloseTo(78.5 + 20.55 + 12, 1);
    for (const m of svg.matchAll(/<rect x="([-\d.]+)" y="[-\d.]+" width="([\d.]+)"/g)) {
      expect(Number(m[1])).toBeGreaterThanOrEqual(0);
      expect(Number(m[1]) + Number(m[2])).toBeLessThanOrEqual(W + 1e-6);
    }
    expect((svg.match(/class="runend"/g) ?? []).length).toBe(2); // where the bases end, both sides
    // The kit's own uppers never run past the run.
    for (const u of uppers(n, "inch")) { expect(u.from).toBeGreaterThanOrEqual(0); expect(u.to).toBeLessThanOrEqual(66.5); }
  });
  test("the counter breaks at the range and the fridge", () => {
    expect(counters(galley()[0])).toEqual([{ from: 0, to: 24 }, { from: 54, to: 90 }]);
  });
  test("an elevation draws every item, and a run seen from its other side is mirrored", () => {
    const [a] = galley(), svg = elevationSvg(a, uppers(a, "inch"));
    expect((svg.match(/<g class="item /g) ?? []).length).toBe(a.items.length);
    expect(svg).toMatch(/30 in slide-in electric range/);
    // Facing the range wall (front +y, so she faces −y), her right is −x: the run, going +x, draws mirrored.
    const first = /<g class="item base" data-i="0">.*?<rect x="([\d.]+)"/.exec(svg)!;
    expect(Number(first[1])).toBeGreaterThan(90);
  });
});

// ---------- building on the measured kitchen (the twin) ----------
// The twin's runs as scripts/kitchen-twin.mts first tagged them (traced walls, before the 11 Dec tape): the sink run's 74.04 in (98.04 to the east wall, less the
// range wall's 24 in corner), the sink anchored over its drain, the dishwasher anchored in the peninsula bay.
const FT = 0.3048, N_FT = 54.45, PK_FT = 37.48, BACKP_FT = 35.48 + 0.75 / 12;
const twinN: Run = { id: "N", name: "Sink wall", start: { x: PK_FT * FT, y: N_FT * FT }, dir: { x: 1, y: 0 }, front: { x: 0, y: -1 }, length: 74.04, cornerAdd: { start: 24, end: 24 }, fillerAt: "start", uppers: true,
  window: { from: 18.24, to: 66.24, sill: 36, head: 84 }, anchors: [{ kind: "sink", at: 42.24 }], sinkCut: { from: 26.49, to: 57.99, out0: 2.25, out1: 22.75 },
  items: [{ kind: "base", w: 18.24 }, { kind: "sink", w: 48 }, { kind: "base", w: 7.8 }] };
const twinE: Run = { id: "E", name: "Range wall", start: { x: 45.65 * FT, y: N_FT * FT }, dir: { x: 0, y: -1 }, front: { x: -1, y: 0 }, length: 115.95, fillerAt: "end", uppers: true,
  items: [{ kind: "blind", w: 31.95 }, { kind: "range", w: 30, model: "RNG-30-SI" }, { kind: "drawers", w: 24 }, { kind: "fridge", w: 30, model: "REF-30-TF" }] };
const twinP: Run = { id: "P", name: "Peninsula", start: { x: BACKP_FT * FT, y: N_FT * FT }, dir: { x: 0, y: -1 }, front: { x: 1, y: 0 }, length: 72, depth: 23.25, fillerAt: "end", uppers: false, overhangBack: 10.75,
  anchors: [{ kind: "dw", at: 36 }], items: [{ kind: "corner", w: 24 }, { kind: "dw", w: 24, model: "DW-24-BI" }, { kind: "base", w: 24 }] };
const startOf = (items: Item[], kind: string) => { let o = 0; for (const i of items) { if (i.kind === kind) return o; o += i.w; } return NaN; };

describe("building on the measured kitchen", () => {
  test("onto the 3 in line, the sink base stays centred over the drain and the odd widths go to fillers", () => {
    const f = toLine(twinN, "inch");
    expect(f.ok).toBe(true);
    // The 7.8 in at the NE end is too wide for a filler: a 6 in pull-out base and a 1.8 in filler against the corner.
    expect(widths(f.items)).toEqual(["filler0.24", "base18", "sink48", "base6", "filler1.8"]);
    expect(startOf(f.items, "sink") + 24).toBeCloseTo(42.24, 6);
    expect(total(f.items)).toBeCloseTo(74.04, 6);
    expect(f.why).toBeUndefined();
    expect(f.items.filter(i => i.kind === "filler").every(i => i.w <= 3)).toBe(true);
  });
  test("a gap too wide for a filler and too narrow for a 9 in base gets a 6 in pull-out", () => {
    const r = reflow({ ...twinN, items: [] }, [{ kind: "base", w: 18 }, { kind: "sink", w: 48 }], "inch");
    expect(widths(r.items)).toEqual(["filler0.24", "base18", "sink48", "base6", "filler1.8"]);
    expect(r.changed).toContain("A 6 in pull-out base fills the gap.");
  });
  test("flat-pack: a smaller sink base, still centred over the drain; the dishwasher stays in its bay", () => {
    const n = toLine(twinN, "flat"), p = toLine(twinP, "flat");
    const sink = n.items.find(i => i.kind === "sink")!;
    expect(startOf(n.items, "sink") + sink.w / 2).toBeCloseTo(42.24, 6);
    expect(total(n.items)).toBeCloseTo(74.04, 6);
    expect(startOf(p.items, "dw")).toBeCloseTo(24, 6);
    for (const it of [...n.items, ...p.items]) if (sizesFor(it.kind, "flat") && it.kind !== "filler") expect(sizesFor(it.kind, "flat")).toContain(it.w);
  });
  test("flat-pack picks a sink base wide enough for the sink: 33 in sink, at least 36 in base", () => {
    expect(sinkWidth(twinN)).toBeCloseTo(33, 6);
    expect(sinkBaseMin(twinN)).toBeCloseTo(36, 6);
    // 80 cm (31 ½ in) and 90 cm (35 ⅜ in) are too narrow; of the frames that take the sink, the nearest at or under the
    // 48 in base that's there (which holds the drain, the trap arm and its wye) is 120 cm.
    expect(sizesFor("sink", "flat", twinN)).toEqual([39.37, 47.24]);
    const sink = toLine(twinN, "flat").items.find(i => i.kind === "sink")!;
    expect(sink.w).toBeCloseTo(47.24, 2);
    // A narrower sink base on the line: the narrowest frame that takes the sink, never one under it.
    expect(toLine({ ...twinN, items: twinN.items.map(i => (i.kind === "sink" ? { ...i, w: 36 } : i)) }, "flat").items.find(i => i.kind === "sink")!.w).toBeCloseTo(39.37, 2);
    expect(sizesFor("sink", "inch", twinN)![0]).toBe(36);
  });
  test("a sink base too narrow for the sink is refused, in plain words", () => {
    const s = swap(twinN, "inch", 1, { kind: "sink", w: 33 });
    expect(s.ok).toBe(false);
    expect(s.why).toMatch(/33 in sink needs a sink base at least 36 in wide/);
    // A sink wider than any flat-pack sink base: the switch says so rather than squeezing it.
    const wide = { ...twinN, sinkCut: { ...twinN.sinkCut!, to: twinN.sinkCut!.from + 45 } }, f = toLine(wide, "flat");
    expect(f.ok).toBe(false);
    expect(f.why).toMatch(/widest sink base is 47 ¼ in/);
    expect(toLine(wide, "inch").why).toMatch(/widest sink base is 48 in/); // the 3 in line tops out too
  });
  test("the 36 in range on the measured range wall: the drawer base gives, the blind corner doesn't", () => {
    const e = { ...twinE, items: toLine(twinE, "inch").items };
    const s = swap(e, "inch", 1, { kind: "range", w: 36, model: "RNG-36-GS" });
    expect(s.ok).toBe(true);
    expect(widths(s.items)).toEqual(["blind36", "RNG-36-GS", "drawers12", "REF-30-TF", "filler1.95"]);
  });
  test("an anchored piece with no room beside it: refused, in plain words", () => {
    const r = reflow({ ...twinN, anchors: [{ kind: "sink", at: 10 }] }, twinN.items, "inch");
    expect(r.ok).toBe(false);
    expect(r.why).toMatch(/stays centred over its plumbing/);
  });
  test("a frame packs small enough for a part type's description, and comes back the same", () => {
    const { items: _i, name: _n, ...f } = twinN, back = unpackFrame(packFrame(twinN));
    expect(JSON.stringify(packFrame(twinN)).length).toBeLessThan(250);
    expect(back).toMatchObject(f);
    expect(back.name).toBe("Sink wall");
  });
});

describe("cabinets as panels, holes where the pipes pass", () => {
  const supply: Seg = { p: [-10, 1.25, 9.5], q: [40, 1.25, 9.5], hole: sawFor(outside(0.375, "copper")), name: "DW supply" };
  const inside = (b: Box, [a, bb, z]: V3, r: number) => a > b.a0 && a < b.a1 && bb + r > b.b0 && bb - r < b.b1 && z + r > b.z0 && z - r < b.z1;
  test("a pipe along the wall goes through both sides of a base cabinet: two holes, and no panel left in its way", () => {
    const raw = cabinetBoxes("base", 18, 24, { finish: "oak" }), holes = holesFor(raw, [supply]);
    expect(holes.map(h => h.panel)).toEqual(["left side", "right side"]);
    expect(sawFor(outside(0.375, "copper"))).toBe(0.75);
    const cut = apart(cutHoles(raw, holes));
    for (const a of [0.375, 17.625]) expect(cut.some(b => inside(b, [a, 1.25, 9.5], 0.25))).toBe(false);
    // and the sides are still there round the hole
    expect(cut.filter(b => /left side/.test(b.name)).length).toBeGreaterThan(2);
  });
  test("a riser through the floor gets a hole in the floor; a drain at a quarter inch per foot still gets its hole", () => {
    const raw = cabinetBoxes("sink", 48, 24, { finish: "oak" });
    const riser: Seg = { p: [12, 0.6, 11.5], q: [12, 0.6, 1.5], hole: 1, name: "riser" };
    const arm: Seg = { p: [-6, 10, 16.25], q: [6, 10, 16], hole: 2.25, name: "trap arm" };
    const holes = holesFor(raw, [riser, arm]);
    expect(holes.map(h => `${h.pipe}:${h.panel}`)).toEqual(["riser:floor", "trap arm:left side"]);
    expect(holes[1].v).toBeCloseTo(16.25 - 0.25 * (6.375 / 12), 2);
  });
  test("panels never touch, so clash sees a hollow cabinet; a closed corner is open on its wall side and has no face", () => {
    const b = apart(cabinetBoxes("base", 24, 24, { finish: "oak" }));
    for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) {
      const x = b[i], y = b[j], touch = x.a0 <= y.a1 && y.a0 <= x.a1 && x.b0 <= y.b1 && y.b0 <= x.b1 && x.z0 <= y.z1 && y.z0 <= x.z1;
      expect(touch).toBe(false);
    }
    const c = cabinetBoxes("corner", 24, 23.25, { finish: "oak", cornerAt: "start" });
    expect(c.some(x => /left side/.test(x.name))).toBe(false);
    expect(c.some(x => /door|front|kick/.test(x.name))).toBe(false);
  });
});

describe("the tab on a house with the twin in it", () => {
  // A tiny house: a level, the twin's pieces (tagged as scripts/kitchen-twin.mts tags them), its sink (kept, untagged)
  // and one pipe along the north wall. Commands only: the full loop through Mutiny is scripts/kitchen-smoke.mts.
  const tag = (o: object) => TWIN_TAG + JSON.stringify(o);
  const els: Record<string, any> = { "level-1": { id: "level-1", kind: "level" } };
  const piece = (mark: string, desc?: string) => { els[`t-${mark}`] = { id: `t-${mark}`, kind: "part_type", definition: { familyName: mark, description: desc ?? "" } }; els[`p-${mark}`] = { id: `p-${mark}`, kind: "part", typeId: `t-${mark}`, mark, position: { x: 0, y: 0 } }; };
  twinN.items.reduce((from, it, i) => { piece(`K-N${i}`, tag({ replace: true, run: packFrame(twinN), item: { ...it, from } })); return from + it.w; }, 0);
  twinP.items.reduce((from, it, i) => { piece(`K-P${i}`, tag({ replace: true, run: packFrame(twinP), item: { ...it, from } })); return from + it.w; }, 0);
  piece("U-NW", tag({ replace: true, upper: { run: "N", kind: "wall", from: 0, to: 30, bottom: 54, top: 84, depth: 12 } }));
  piece("K-TOP-N", tag({ replace: true }));
  piece("K-SINK");
  const mm = (ft: number) => ft * 304.8;
  els["seg-1"] = { id: "seg-1", kind: "run_segment", domain: "pipe", systemId: "sys-1", start: { x: mm(40), y: mm(N_FT) - 1.25 * 25.4, z: 9.5 * 25.4 }, end: { x: mm(36), y: mm(N_FT) - 1.25 * 25.4, z: 9.5 * 25.4 }, size: { nominalMm: 9.525, material: "copper" } };
  els["sys-1"] = { id: "sys-1", kind: "mep_system", name: "NEW DW supply" };
  const state = { elements: els, connections: [] } as any;

  test("it opens on the twin: the measured runs and the wall cabinets, not the photo guess", () => {
    const k = readKitchen(state);
    expect(k.twin).toBe(true); expect(k.built).toBe(false);
    expect(k.runs.map(r => r.id)).toEqual(["N", "P"]);
    expect(widths(k.runs[0].items)).toEqual(["base18.24", "sink48", "base7.8"]);
    expect(k.runs[0].between).toMatch(/corner cabinet/);
    expect(k.ups.N).toHaveLength(1);
  });
  test("make it real: the twin's cabinets, counters and uppers go, the sink stays, and the pipe gets its holes", () => {
    const k = readKitchen(state), runs = k.runs.map(r => ({ ...r, items: toLine(r, "inch").items }));
    const c = kitchenCommands(state, runs, "inch") as any;
    const del = c.commands.find((x: any) => x.type === "delete_elements" && x.ids.some((i: string) => i.startsWith("p-")));
    expect(del.ids.sort()).toEqual(["p-K-N0", "p-K-N1", "p-K-N2", "p-K-P0", "p-K-P1", "p-K-P2", "p-K-TOP-N", "p-U-NW"]);
    expect(del.ids).not.toContain("p-K-SINK");
    expect(c.sawn.length).toBeGreaterThan(0);
    expect(c.sawn.every((s: any) => s.saw === "¾ in" && /supply/.test(s.pipe))).toBe(true);
    const placed = c.commands.filter((x: any) => x.type === "place_part");
    expect(placed.map((x: any) => x.mark)).toContain("K-P02");
    expect(placed.find((x: any) => x.mark === "K-P02").typeId).toMatch(/^kit\.app\.DW-24-BI\.P\.d2325/);
    // Every new type says what it is, within a description's 400 characters.
    for (const x of placed) if (x.partType) expect(String(x.partType.description).length).toBeLessThanOrEqual(400);
    // the counter over the sink has its cut-out
    expect(placed.some((x: any) => /^kit\.counter\.inch\.N\..*\.c/.test(x.typeId))).toBe(true);
  });
});
