// A rough price for an Ask the house option. Quantities come from Mutiny: its takeoff (`takeoffTotals`, what the
// cost kit prices from) counts the pieces before and after, and the wall faces and floors come from the model's own
// geometry. Rates come from a small sample price book below: US dollars, installed, 2026, wide ranges. This is not
// the cost kit's party price book and not a quote; the card always says "rough".
import { takeoffTotals } from "@permitzip/bim-kernel";
import type { House } from "./house";
import type { Action } from "./ask";
import { roomWallFaces, roomSlab } from "./finishes";
import { PRESETS } from "./presets";
import { priceKitchen } from "./kitchen-model";

export interface Rough { low: number; high: number; lines: string[] }

/** Per new piece, by kind. */
const PIECE: Record<string, [number, number]> = {
  "Sofa": [1500, 4000], "Loveseat": [1000, 2500], "Armchair": [500, 1800], "Sectional (L)": [2500, 6000], "Queen bed": [900, 2500], "King bed": [1200, 3000],
  "Round dining table": [600, 2500], "Dining table": [800, 3000], "Sideboard": [700, 2500], "U-desk": [600, 2000], "Bookcase": [200, 900],
};
/** Per square foot of wall face, installed. */
const WALL: Record<string, [number, number]> = {
  "architecture.gypsum_partition": [2, 4], "architecture.plaster_warm": [8, 15], "architecture.stucco_white": [2, 4], "architecture.cedar_siding": [15, 30],
  "architecture.walnut_wood": [25, 45], "architecture.brick_red": [15, 30], "architecture.marble_carrara": [60, 120], "architecture.ceramic_tile": [15, 30],
};
/** Per square foot of floor, installed. */
const FLOOR: Record<string, [number, number]> = {
  "architecture.wood_oak": [8, 15], "architecture.walnut_wood": [12, 22], "architecture.terrazzo": [25, 45], "architecture.ceramic_tile": [12, 25],
  "architecture.marble_carrara": [30, 60], "architecture.concrete_slab": [6, 12], "architecture.limestone": [20, 40],
};
/** Reupholster or refinish one piece. */
const REFINISH: [number, number] = [300, 1500];
const SQFT = 10.7639;
const money = (n: number) => `$${(Math.round(n / 50) * 50).toLocaleString("en-US")}`;
export const roughWords = (r: Rough) => r.high === 0 ? "No cost but an afternoon" : `${money(r.low)}–${money(r.high)}`;

/** The saved kitchen's material/appliance estimate, not the installed room-change prices below. */
export function roughKitchenWords(house: House): string | undefined {
  const price = priceKitchen(house.raw);
  return price ? `About ${money(price.total)} USD` : undefined;
}

/** Pieces by part type, counted by Mutiny's takeoff. */
const counts = (h: House) => {
  const out = new Map<string, number>();
  for (const t of takeoffTotals(h.raw.elements as any) as any[]) if (t.measure?.key === "qto.count" && t.typeId) out.set(t.typeId, (out.get(t.typeId) ?? 0) + Number(t.quantity ?? t.value ?? 0));
  return out;
};

export function roughPrice(before: House, after: House, actions: Action[]): Rough {
  let low = 0, high = 0; const lines: string[] = [];
  const add = (lh: [number, number], times: number, line: string) => { low += lh[0] * times; high += lh[1] * times; lines.push(line); };
  // New pieces: the takeoff's count by part type, after minus before; each priced by the kind she asked for.
  const b = counts(before), a = counts(after), kinds = actions.filter(x => x.do === "place").map(x => (x as any).kind as string);
  let added = 0; for (const [type, n] of a) added += Math.max(0, n - (b.get(type) ?? 0));
  for (const kind of kinds.slice(0, added)) { const k = Object.keys(PRESETS).find(p => p.toLowerCase() === kind.toLowerCase()) ?? kind; const r = PIECE[k]; if (r) add(r, 1, `A new ${k.toLowerCase()}`); }
  for (const x of actions) {
    if (x.do !== "finish") continue;
    if (x.target === "piece") { add(REFINISH, 1, `Re-cover the ${x.piece}`); continue; }
    const room = after.rooms().find(r => r.name.toLowerCase() === (x.room ?? "").toLowerCase()); if (!room) continue;
    if (x.target === "walls") {
      const faces = roomWallFaces(after, room.id), walls = new Map(after.walls().map(w => [w.id, w]));
      const area = faces.reduce((s, f) => { const w = walls.get(f.id); return s + (w ? Math.hypot(w.to.x - w.from.x, w.to.y - w.from.y) * w.height : 0); }, 0) * SQFT;
      const id = (after.el(faces[0]?.id)?.values ?? {})[faces[0]?.key]; const r = WALL[id]; if (r) add(r, area, `About ${Math.round(area)} sq ft of wall`);
    } else {
      const slab = roomSlab(after, room.id), id = slab && after.el(slab.id)?.values?.["material.top_id"], r = id && FLOOR[id];
      if (r) add(r, room.area * SQFT, `About ${Math.round(room.area * SQFT)} sq ft of floor`);
    }
  }
  return { low, high, lines };
}
