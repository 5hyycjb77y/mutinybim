// The shower's rough price: line by line, low and high, installed, Dec 2026 ballpark numbers written into the app.
// Never a quote. The middle of the range is priced through the cost kit against the shower part (shower-house.ts);
// these lines say where it comes from. Never on the Shower sheet (shower-sheet.ts refuses any money).
import type { Derived, ShowerDesign } from "./shower";

export interface RoughLine { what: string; low: number; high: number }
const SQFT = 1 / 144;
/** Per square foot of wall or floor, installed, by tile. */
const TILE: Record<string, [number, number]> = { subway: [18, 30], large: [22, 38], zellige: [35, 60], slab: [45, 90] };
const MAT_EXTRA: Record<string, number> = { "architecture.marble_carrara": 1.6, "architecture.limestone": 1.3, "architecture.terrazzo": 1.4, "architecture.quartz_counter": 1.3 };
const METAL: Record<string, number> = { chrome: 1, nickel: 1.15, black: 1.15, brass: 1.3 };

export function showerRough(design: ShowerDesign, d: Derived): { lines: RoughLine[]; low: number; high: number } {
  const g = d.geo, lines: RoughLine[] = [], add = (what: string, low: number, high: number) => lines.push({ what, low, high });
  const m = MAT_EXTRA[design.finish.wall] ?? 1, metal = METAL[design.finish.metal] ?? 1, t = TILE[design.finish.tile] ?? TILE.subway;
  if (design.room === "bath") add(g.tub ? "Reglaze or replace the tub" : "Take the tub out", g.tub ? 600 : 400, g.tub ? 1800 : 900);
  const wallSf = ((g.w + 2 * g.d) * 80 + (g.stub ? g.d * 80 : 0)) * SQFT, floorSf = g.w * g.inside * SQFT;
  add(`Waterproofing, about ${Math.round(wallSf + floorSf)} sq ft`, (wallSf + floorSf) * 6, (wallSf + floorSf) * 12);
  add(`Wall tile, about ${Math.round(wallSf)} sq ft`, wallSf * t[0] * m, wallSf * t[1] * m);
  if (!g.tub) add(`Floor tile and the sloped bed, about ${Math.round(floorSf)} sq ft`, floorSf * 30, floorSf * 55);
  if (g.stub) add("The short end wall", 600, 1200);
  const glass = { none: [0, 0], fixed: [900, 1800], slider: [1300, 2600], hinged: [1500, 3000] }[design.glass];
  if (glass[1]) add(`Glass: ${design.glass}`, glass[0], glass[1]);
  add("Valve and trim", 450 * metal, 1100 * metal);
  if (design.water.rain) add("Rain head and arm", 250 * metal, 900 * metal);
  if (design.water.hand) add("Handheld on a bar", 200 * metal, 650 * metal);
  if (design.water.sprays) add(`${design.water.sprays} body sprays, piped`, design.water.sprays * 250 * metal, design.water.sprays * 600 * metal);
  if (!g.tub) add(d.geo.drain.kind === "linear" ? "Long drain" : "Drain and grate", d.geo.drain.kind === "linear" ? 600 : 150, d.geo.drain.kind === "linear" ? 1500 : 400);
  if (g.curbless) add("Cut and drop the slab under the shower", 1500, 4000);
  if (g.bench) add(g.bench.kind === "recessed" ? "Seat set into the wall (framing and header)" : "Built-in seat", g.bench.kind === "recessed" ? 900 : 500, g.bench.kind === "recessed" ? 2200 : 1200);
  if (g.niche) add("Niche", 300, 700);
  return { lines, low: lines.reduce((a, l) => a + l.low, 0), high: lines.reduce((a, l) => a + l.high, 0) };
}
