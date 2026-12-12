import { catalogue, sized, solids } from "../furnish-catalogue";

it("offers distinct adjustable pieces made of positive, bounded local solids", () => {
  expect(catalogue.length).toBeGreaterThanOrEqual(40);
  expect(new Set(catalogue.map(d => d.key)).size).toBe(catalogue.length);
  for (const d of catalogue) {
    const item = sized(d.key, { width: d.width + 31 })!;
    expect(item.width).toEqual(d.width + 31);
    const parts = solids(item);
    expect(parts.length).toBeGreaterThan(0);
    for (const p of parts) {
      expect(Math.min(p.width, p.height, p.depth)).toBeGreaterThan(0);
      expect(Math.abs(p.x) + p.depth / 2).toBeLessThanOrEqual(item.depth / 2 + .001);
      expect(Math.abs(p.y) + p.width / 2).toBeLessThanOrEqual(item.width / 2 + .001);
    }
    const bottom = item.form === "tv" ? 1200 : 0;
    expect(Math.min(...parts.map(p => p.base))).toBe(bottom);
    expect(Math.max(...parts.map(p => p.base + p.height))).toBeCloseTo(bottom + item.height);
  }
});

it("rejects unknown pieces and invalid sizes, and keeps round pieces circular", () => {
  expect(sized("missing")).toBeUndefined();
  for (const height of [0, -1, 1.5, Infinity, NaN, 7000]) expect(sized("sofa", { height })).toBeUndefined();
  expect(sized("side-round", { width: 580 })?.depth).toBe(580);
});
