// @mutinybim-bare-kernel: public sheet nester, no add-ons required.
import { measureIn } from "@permitzip/bim-units";
import { bookcaseOption } from "../bookcase-options";
import { optionAv2 } from "../bookcases";
import { planBookcaseAlternate } from "../bookcase-cuts";

const layout = optionAv2();
const option = { tv: layout.tvLeaf, book: layout.bookLeaf };

it("takes physical panel levels (including the shelves behind the TV), not book fill", () => {
  const before = JSON.stringify(option);
  const { parts } = planBookcaseAlternate(option);
  expect(parts).toHaveLength(42);
  expect(new Set(parts.map(p => p.id)).size).toBe(parts.length);
  for (const key of ["tv", "book"] as const) {
    const s = option[key], cuts = parts.filter(p => p.leaf === key);
    const byKind = (k: string) => cuts.filter(p => p.kind === k);
    const inside = s.width - 1.5;
    expect(byKind("Side")).toHaveLength(2);
    expect(byKind("Side")[0]).toMatchObject({ widthIn: s.depth, heightIn: s.height - s.bottom, band: "front" });
    expect(byKind("Back")).toHaveLength(2);
    expect(byKind("Back")[0]).toMatchObject({ widthIn: inside / 2, heightIn: s.height - s.bottom, band: "none" });
    expect(byKind("Shelf")).toHaveLength(2 * (s.panels.length - 2));
    expect(byKind("Shelf")[0]).toMatchObject({ widthIn: (inside - 0.75) / 2, heightIn: s.depth - 0.25 });
    expect(byKind("Divider")[0].heightIn).toBe(s.panels.at(-1)! - s.panels[0] - 0.75);
    expect(byKind("Base")[0].widthIn).toBe(inside);
    expect(byKind("Kick")[0].heightIn).toBe(s.panels[0] - s.bottom);
    expect(byKind("Top")[0].heightIn + byKind("Cap")[0].heightIn).toBe(s.depth - 0.25);
    for (const p of cuts) {
      expect(p.stock).toBe(p.kind === "Back" ? "¼ in" : "¾ in");
      expect(p.grain).toBe(["Side", "Back", "Divider"].includes(p.kind) ? "height" : "width");
    }
  }
  expect(JSON.stringify(option)).toBe(before);
});

it.each([
  ["v3a", "model"], ["v3b", "model"], ["v3a", "tape"], ["v3b", "tape"],
] as const)("conserves area, stock, kerf, grain and unique placements: %s %s", (version, basis) => {
  const selected = bookcaseOption(version, basis);
  const { parts, nest } = planBookcaseAlternate(selected);
  expect(parts).toHaveLength(42);
  expect(parts.filter(p => p.kind === "Back").map(p => p.widthIn))
    .toEqual([selected.tv, selected.book].flatMap(s => Array(2).fill((s.width - 1.5) / 2)));
  const unused = new Map(parts.map(p => [p.id, p]));
  const stockArea = 48 * 96 * 0.0254 ** 2;
  for (const s of nest.sheets) {
    let area = 0;
    for (const [i, p] of s.placements.entries()) {
      const piece = unused.get(p.id)!;
      expect(piece.stock).toBe(s.stock);
      expect(p.rotated).toBe(piece.grain === "width");
      expect(measureIn(p.width, "in")).toBeCloseTo(p.rotated ? piece.heightIn : piece.widthIn, 9);
      expect(measureIn(p.height, "in")).toBeCloseTo(p.rotated ? piece.widthIn : piece.heightIn, 9);
      area += piece.widthIn * piece.heightIn * 0.0254 ** 2;
      expect(Math.min(p.x.value, p.y.value)).toBeGreaterThanOrEqual(0);
      expect(p.x.value + p.width.value).toBeLessThanOrEqual(48 * 0.0254 + 1e-10);
      expect(p.y.value + p.height.value).toBeLessThanOrEqual(96 * 0.0254 + 1e-10);
      for (const q of s.placements.slice(0, i)) {
        const gap = Math.max(q.x.value - p.x.value - p.width.value, p.x.value - q.x.value - q.width.value,
          q.y.value - p.y.value - p.height.value, p.y.value - q.y.value - q.height.value);
        expect(gap).toBeGreaterThanOrEqual(0.125 * 0.0254 - 1e-10);
      }
      unused.delete(p.id);
    }
    expect(s.usedArea.value).toBeCloseTo(area, 10);
    expect(area + s.kerfArea.value + s.offcutArea.value).toBeCloseTo(stockArea, 10);
    expect(s.yieldPct).toBeCloseTo(100 * area / stockArea, 9);
  }
  expect(unused.size).toBe(0);
  expect(nest.yieldPct).toBeCloseTo(100 * parts.reduce((sum, p) => sum + p.widthIn * p.heightIn, 0) / (nest.sheets.length * 48 * 96));
  expect(planBookcaseAlternate(selected)).toEqual({ parts, nest });
});

it("refuses unsupported layouts and oversized stock, without a partial list", () => {
  const tall = optionAv2({ height: 100 });
  expect(() => planBookcaseAlternate({ tv: tall.tvLeaf, book: tall.bookLeaf })).toThrow(/too large/i);
  for (const invalid of [{ panels: [] }, { panels: [3.5, 3.6, 91.75] }, { width: NaN }, { depth: 0 }, { dividers: 0 }]) {
    expect(() => planBookcaseAlternate({ ...option, tv: { ...option.tv, ...invalid } })).toThrow(/TV leaf/);
  }
});
