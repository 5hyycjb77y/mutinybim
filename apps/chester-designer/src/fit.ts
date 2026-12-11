// Does it fit? Try a piece at every spot and every quarter turn in a room, with Mutiny's full check at each (walls,
// other furniture, doors, everyone's clearances, its own). Then pick the fit with its back nearest a wall (a sofa, a
// bed, a desk) or nearest the middle (a dining table). Ported from import-mutiny's fit.ts.
import { House, inside, type Point } from "./house";

export interface Fit { at: Point; turn: number; wallGap: number; fromCentre: number }
export interface FitResult { room: string; tried: number; fits: Fit[]; best?: Fit; ms: number }

const segDist = (p: Point, a: Point, b: Point) => { const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0; return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };

/** footprint: [deep (the piece's front is +x), across], metres. */
export async function fitPiece(house: House, def: any, roomName: string, footprint: [number, number], opts: { step?: number; prefer?: "wall" | "middle"; without?: string; onProgress?: (done: number, of: number, fits: number) => void } = {}): Promise<FitResult> {
  const t0 = performance.now(), step = opts.step ?? 0.2;
  const room = house.rooms().find(r => r.name === roomName); if (!room) throw new Error(`There's no room called ${roomName}.`);
  const scratch = new House(JSON.parse(JSON.stringify(house.raw)));
  // Finding a better spot for a piece already in the house: try it as if it weren't there.
  if (opts.without) { const r = scratch.run([{ type: "delete_elements", ids: [opts.without] }]); if ("state" in r) scratch.adopt(r.state, "without"); }
  const level = (Object.values(scratch.raw.elements) as any[]).find(e => e.kind === "level");
  const id = "part-try-fit";
  const placed = scratch.apply([{ type: "place_part", partId: id, typeId: "type-try-fit", partType: def, levelId: level?.id, position: { x: room.centre.x * 1000, y: room.centre.y * 1000 }, rotationDeg: 0 }], "try", [], { force: true });
  if (!placed.ok) throw new Error(placed.error ?? "Mutiny wouldn't place it.");
  const xs = room.outline.map(p => p.x), ys = room.outline.map(p => p.y), [d, w] = footprint, walls = house.walls();
  const spots: Point[] = [];
  for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step) for (let y = Math.min(...ys) + step / 2; y < Math.max(...ys); y += step) spots.push({ x, y });
  const fits: Fit[] = []; let tried = 0;
  const total = spots.length * 4, base = scratch.raw;
  for (const turn of [0, 90, 180, 270]) {
    const c = Math.cos(turn * Math.PI / 180), s = Math.sin(turn * Math.PI / 180), rot = (lx: number, ly: number, at: Point) => ({ x: at.x + lx * c - ly * s, y: at.y + lx * s + ly * c });
    for (const at of spots) {
      tried++;
      if (![[-d / 2, -w / 2], [d / 2, -w / 2], [d / 2, w / 2], [-d / 2, w / 2]].every(([lx, ly]) => inside(rot(lx, ly, at), room.outline))) continue;
      const r = scratch.run(scratch.moveCommands(id, { x: at.x, y: at.y, turn }, base), base);
      if ("error" in r) continue;
      if (scratch.check(r.state, [id]).some(p => p.ids.includes(id))) continue;
      const back = rot(-d / 2, 0, at);
      fits.push({ at, turn, wallGap: Math.min(...walls.map(wl => segDist(back, wl.from, wl.to) - wl.thickness / 2)), fromCentre: Math.hypot(at.x - room.centre.x, at.y - room.centre.y) });
    }
    opts.onProgress?.(tried, total, fits.length);
    await new Promise(r => setTimeout(r, 0));
  }
  const best = [...fits].sort(opts.prefer === "middle" ? (a, b) => a.fromCentre - b.fromCentre : (a, b) => a.wallGap - b.wallGap)[0];
  return { room: room.name, tried: total, fits, best, ms: Math.round(performance.now() - t0) };
}
