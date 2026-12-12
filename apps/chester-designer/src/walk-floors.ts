import type { XY } from "./walk-map";

export type WalkFloor = { outline: XY[]; top: number };

/** One level with overlapping slabs and finish layers. Pick the highest finished face underfoot.
 * Cache model extents at entry so point tests skip unrelated slabs during routing. */
export function floorHeight(floors: WalkFloor[]) {
  const surfaces = floors.filter(f => Number.isFinite(f.top) && f.outline.length >= 3).map(({ outline, top }) => {
    const xs = outline.map(p => p.x), ys = outline.map(p => p.y);
    return { outline, top, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }).sort((a, b) => b.top - a.top);
  return ({ x, y }: XY): number | undefined => {
    for (const f of surfaces) {
      if (x < f.x0 || x > f.x1 || y < f.y0 || y > f.y1) continue;
      let inside = false;
      for (let i = 0, j = f.outline.length - 1; i < f.outline.length; j = i++) {
        const a = f.outline[i], b = f.outline[j];
        if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
      }
      if (inside) return f.top;
    }
    return undefined;
  };
}
