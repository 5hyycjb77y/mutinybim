// The shower in the house: the room it goes in read from Mutiny's plan, and the shower itself as one real Mutiny part
// (pan or tub, curb, short end wall, seat, glass), with room to step out kept clear in front. It lands through
// house.apply(), so Mutiny checks it against the walls, the doors and every other piece before it's in. The design
// rides along in the part type's description, so Undo, Redo, a saved file and the options all bring it back.
import { parts, units } from "@permitzip/bim-script";
import { priceTakeoff, type ModelState } from "@permitzip/bim-kernel";
import { House, inside, type Point, type Result } from "./house";
import { callWalls, type Framing } from "./walls";
import { OLD_WALLS } from "./chester";
import { derive, validDesign, IN, T, type Derived, type RoomKey, type RoomSite, type ShowerDesign, type Side } from "./shower";

export const MARK: Record<RoomKey, string> = { bath: "SHOWER-BATH", ensuite: "SHOWER-ENSUITE" };
const ROOM: Record<RoomKey, RegExp> = { bath: /^bath$/i, ensuite: /ensuite/i };
const TAG = "shower-design:";

/** The bath or the ensuite as the configurator sees it: its rectangle, doors, windows and the call on each wall. */
export function siteFor(house: House, key: RoomKey, framing: Framing = "joists"): RoomSite | null {
  const rooms = house.rooms(), room = rooms.find(r => ROOM[key].test(r.name)); if (!room) return null;
  const xs = room.outline.map(p => p.x), ys = room.outline.map(p => p.y);
  const rect = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  const walls = house.walls(), byId = new Map(walls.map(w => [w.id, w]));
  const calls = new Map(callWalls(walls, rooms, framing, OLD_WALLS.map(o => o.wall)).map(c => [c.id, c]));
  const edge = (side: Side) => side === "n" ? { a: { x: rect.x0, y: rect.y1 }, b: { x: rect.x1, y: rect.y1 } } : side === "s" ? { a: { x: rect.x0, y: rect.y0 }, b: { x: rect.x1, y: rect.y0 } }
    : side === "e" ? { a: { x: rect.x1, y: rect.y0 }, b: { x: rect.x1, y: rect.y1 } } : { a: { x: rect.x0, y: rect.y0 }, b: { x: rect.x0, y: rect.y1 } };
  const horiz = (s: Side) => s === "n" || s === "s";
  const onEdge = (p: Point, side: Side, slack = 0.2) => {
    const { a, b } = edge(side);
    return horiz(side) ? Math.abs(p.y - a.y) < slack && p.x > a.x - 0.05 && p.x < b.x + 0.05 : Math.abs(p.x - a.x) < slack && p.y > a.y - 0.05 && p.y < b.y + 0.05;
  };
  const sides: Side[] = ["n", "e", "s", "w"];
  const site: RoomSite = { key, name: room.name, rect, doors: [], windows: [], devices: [], walls: {}, slabOnGrade: true };
  for (const o of house.openings()) {
    const side = sides.find(s => onEdge(o.at, s, (byId.get(o.wallId)?.thickness ?? 0.15) / 2 + 0.1)); if (!side) continue;
    (o.kind === "door" ? site.doors : site.windows).push({ at: o.at, width: o.width, side });
  }
  for (const side of sides) {
    const { a, b } = edge(side), len = horiz(side) ? b.x - a.x : b.y - a.y;
    let best: { id: string; over: number } | null = null;
    for (const w of walls) {
      const along = horiz(side) ? Math.abs(w.to.y - w.from.y) < 0.05 && Math.abs((w.from.y + w.to.y) / 2 - a.y) < w.thickness / 2 + 0.08 : Math.abs(w.to.x - w.from.x) < 0.05 && Math.abs((w.from.x + w.to.x) / 2 - a.x) < w.thickness / 2 + 0.08;
      if (!along) continue;
      const lo = horiz(side) ? Math.max(a.x, Math.min(w.from.x, w.to.x)) : Math.max(a.y, Math.min(w.from.y, w.to.y)), hi = horiz(side) ? Math.min(b.x, Math.max(w.from.x, w.to.x)) : Math.min(b.y, Math.max(w.from.y, w.to.y));
      if (hi - lo > Math.max(0.3, len * 0.3) && (!best || hi - lo > best.over)) best = { id: w.id, over: hi - lo };
    }
    const c = best && calls.get(best.id); if (!best || !c) continue;
    const mid = horiz(side) ? { x: (a.x + b.x) / 2, y: a.y } : { x: a.x, y: (a.y + b.y) / 2 }, out = { n: { x: 0, y: 1 }, s: { x: 0, y: -1 }, e: { x: 1, y: 0 }, w: { x: -1, y: 0 } }[side];
    const probe = { x: mid.x + out.x * 0.45, y: mid.y + out.y * 0.45 }, behind = rooms.find(r => r.id !== room.id && inside(probe, r.outline))?.name ?? "";
    site.walls[side] = { id: best.id, verdict: c.verdict, why: c.why, behind };
  }
  // Switches and plugs the plan has (none yet in 519 Chester's: see DESIGNER-ASKS).
  for (const p of house.furniture()) if (/switch|receptacle|outlet|plug|gfci/i.test(p.type + p.name) && inside(p.at, room.outline)) site.devices.push({ name: `The ${p.name}`, at: p.at, z: 44 });
  return site;
}

/** The shower as one Mutiny part. Its frame: +x out of the shower into the room (its front), +y along the back wall. */
export function showerPartType(design: ShowerDesign, d: Derived): any {
  const mm = (inches: number) => units.mm(Math.round(inches * 25.4));
  const g = d.geo, s = sideSign(d), x0 = g.stub ? -T.stub : 0, cx = (x0 + g.w) / 2, cy = g.d / 2, e = 0.1; // a hair off the walls
  const at = (x: number, y: number) => ({ x: mm(y - cy), y: mm(s * (x - cx)) });
  const box = (b: any, name: string, x0: number, x1: number, y0: number, y1: number, h: number, base: number, material: string) =>
    b.box({ length: mm(y1 - y0), width: mm(x1 - x0), height: mm(h) }, { ...at((x0 + x1) / 2, (y0 + y1) / 2), base: mm(base), id: name, material } as any);
  const family = g.tub ? "Tub and shower" : "Walk-in shower";
  const b = parts.part(family, { type: "Shower", category: "plumbing_fixture", description: TAG + JSON.stringify(design) } as any);
  const wall = design.finish.wall, floor = design.finish.floor;
  if (g.tub) box(b, "tub", 0 + e, g.w - e, e, g.d, T.tubH, 0, "architecture.vitreous_china");
  else box(b, "pan", 0 + e, g.w - e, e, g.inside, g.curbless ? 0.25 : 1, 0, floor);
  if (!g.tub && !g.curbless) box(b, "curb", 0 + e, g.w - e, g.inside, g.d, T.curbH, 0, wall);
  if (g.stub) box(b, "end_wall", -T.stub + e, -e, e, g.d, T.ceiling - 1, 0, wall);
  if (g.bench && g.bench.kind !== "recessed") {
    const xs = g.bench.ring.map(p => p.x), ys = g.bench.ring.map(p => p.y), corner = g.bench.kind === "corner";
    box(b, "seat", Math.min(...xs) + e, corner ? 11 : Math.max(...xs), Math.min(...ys) + e, corner ? 11 : Math.max(...ys), g.bench.h, 0, wall);
  }
  for (const [i, p] of g.panels.entries()) box(b, `glass_${i + 1}`, Math.max(p.x0, 0) + e, Math.min(p.x1, g.w) - e, g.front - 0.19 - (p.kind === "leaf" && design.glass === "slider" ? 0.5 : 0), g.front + 0.19 - (p.kind === "leaf" && design.glass === "slider" ? 0.5 : 0), T.glassTop - (g.tub ? T.tubH : g.curbless ? 0 : T.curbH), g.tub ? T.tubH : g.curbless ? 0 : T.curbH, "architecture.curtain_wall_glass");
  b.clearance({ id: "c_step_out", name: "Room to step out", purpose: "working_space", face: "front", depth: mm(T.stepOut), fromFloor: true } as any);
  return b.build();
}
/** Which way the part's +y runs along the back wall: +1 toward the wet end, or -1. */
function sideSign(d: Derived) { const f = d.frame; return Math.sign(f.along.x * -f.inward.y + f.along.y * f.inward.x) || 1; }
export function showerPose(d: Derived) {
  const g = d.geo, x0 = g.stub ? -T.stub : 0, c = d.frame.toPlan((x0 + g.w) / 2, g.d / 2);
  return { at: c, turn: (Math.atan2(d.frame.inward.y, d.frame.inward.x) * 180) / Math.PI };
}

/** The shower part in the house for a room, its type, and the design it carries. */
export function showerIn(house: House | ModelState, key: RoomKey): { id: string; typeId: string; design: ShowerDesign | null } | null {
  const els = (house instanceof House ? house.raw : house).elements as any;
  const part = Object.values(els).find((e: any) => e.kind === "part" && e.mark === MARK[key]) as any; if (!part) return null;
  const text = String(els[part.typeId]?.definition?.description ?? "");
  let design: ShowerDesign | null = null;
  if (text.startsWith(TAG)) { try { const v = JSON.parse(text.slice(TAG.length)); if (validDesign(v)) design = v; } catch { /* an old or hand-edited part: no design */ } }
  return { id: part.id, typeId: part.typeId, design };
}

/** Kernel commands that swap the room's shower for this one: the old part and its type out (the kit's addPiece left the
 * old type behind), the new one in. */
export function showerCommands(house: House, design: ShowerDesign, d: Derived): { commands: object[]; partId: string } {
  const level = (Object.values(house.raw.elements) as any[]).find(e => e.kind === "level");
  const old = showerIn(house, design.room), partId = `part-${MARK[design.room].toLowerCase()}`;
  let n = 1, typeId: string; do typeId = `type-${MARK[design.room].toLowerCase()}-${n++}`; while ((house.raw.elements as any)[typeId]);
  const pose = showerPose(d), commands: object[] = [];
  if (old) commands.push({ type: "delete_elements", ids: [old.id] }, { type: "delete_elements", ids: [old.typeId] });
  commands.push({ type: "place_part", partId, typeId, partType: showerPartType(design, d), levelId: level?.id, position: { x: pose.at.x * 1000, y: pose.at.y * 1000 }, rotationDeg: pose.turn, mark: MARK[design.room] });
  return { commands, partId };
}

/** Land the shower: refused before Mutiny sees it if the design itself is refused; then Mutiny's check. */
export function landShower(house: House, design: ShowerDesign, site: RoomSite, opts: { force?: boolean } = {}): Result & { derived: Derived } {
  const d = derive(design, site);
  if (!d.ok) return { ok: false, error: d.refusals[0], derived: d };
  let built: ReturnType<typeof showerCommands>;
  try { built = showerCommands(house, design, d); } catch (e) { return { ok: false, error: (e as Error).message, derived: d }; }
  const { commands, partId } = built;
  return { ...house.apply(commands, `shower in the ${site.name.toLowerCase()}`, [partId], opts), id: partId, derived: d };
}
export function removeShower(house: House, key: RoomKey): Result {
  const old = showerIn(house, key); if (!old) return { ok: true };
  return house.apply([{ type: "delete_elements", ids: [old.id] }, { type: "delete_elements", ids: [old.typeId] }], "shower out", [], { allowNew: true });
}

/** The rough price through the cost kit: the shower part priced at the middle of its rough range, multiplied out by
 * the kernel's own takeoff (as price.ts does for a beam). Null if the kit can't price it. */
export function priceShower(model: ModelState, partId: string, amount: number): number | null {
  const part = (model.elements as any)[partId]; if (!part) return null;
  const date = new Date().toISOString().slice(0, 10);
  const source: any = {
    id: "chester-shower-ballpark", party: { kind: "design_firm", id: "chester", label: "519 Chester" }, basis: "estimate", currency: "USD", effectiveDate: date,
    visibility: { kind: "party_only" },
    rates: () => [{ typeId: part.typeId, measure: "qto.count", per: "ea", unitRate: { minor: Math.round(amount) * 100, currency: "USD" }, description: "shower, installed (rough)", provenance: { ownedBy: { party: "chester" }, source: "ballpark rates in the app, not a quote", date } }],
  };
  try {
    const priced: any = priceTakeoff(model, source.id, "chester", { sources: [source] } as any);
    const line = priced.lines.find((l: any) => l.typeId === part.typeId);
    return line ? line.amount.minor / 100 : null;
  } catch { return null; }
}
export { IN };
