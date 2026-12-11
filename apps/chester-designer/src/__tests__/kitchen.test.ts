// The kitchen rules (design guidance, not code): re-flowing a run on 3 in steps, the work triangle, landing space,
// aisles, walkways and swings, and the elevation. Pure module, made-up runs.
import { reflow, swap, toLine, workTriangle, landingSpace, aisles, walkway, swingClashes, overlaps, dishwasherToSink, uppers, counters, elevationSvg, sizesFor, SIZES, IN, type Run, type Item } from "../kitchen";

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
