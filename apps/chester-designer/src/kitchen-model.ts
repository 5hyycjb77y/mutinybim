// The kitchen in the house: Chester's three runs, a real Mutiny part for every cabinet, appliance, counter and wall
// cabinet, and the kitchen read back out of the model (so the elevations and checks draw from what's really there).
// Layouts land through house.apply(), so Mutiny checks every one.
import { priceTakeoff, type ModelState } from "@permitzip/bim-kernel";
import { parts, units } from "@permitzip/bim-script";
import type { House } from "./house";
import { APPLIANCES, BASE_DEPTH, BASE_H, COUNTER_T, IN, TOE_H, WALL_DEPTH, WORDS, counters, counterPrice, inch, itemPrice, place, reflow, upperPrice, uppers, type Item, type Kind, type Line, type Run, type Upper } from "./kitchen";

const mm = (inches: number) => Math.round(inches * 25.4 * 10) / 10;

/**
 * The U as built (GRILL-ANSWERS, the 8 Dec photo): the sink run under the north window, the range leg on the east wall
 * with the fridge at its end, and the peninsula facing the family room. The lines come from the model: the inside faces
 * of the north, east and south walls, and the old peninsula box's faces. Widths are standard-size guesses from the
 * photo until someone tapes them.
 */
export function chesterRuns(): Run[] {
  const north = 16596.36 / 1000, east = 13914.12 / 1000, south = 13651.23 / 1000, penBack = 10814.304 / 1000, penFront = 11423.904 / 1000;
  const eastFront = east - BASE_DEPTH * IN, window = { centre: 12496.8 / 1000, width: 48 };
  const nLen = (eastFront - penFront) / IN, wAt = (window.centre - penFront) / IN;
  const runs: Run[] = [
    { id: "N", name: "Sink wall", start: { x: penFront, y: north }, dir: { x: 1, y: 0 }, front: { x: 0, y: -1 }, length: nLen, cornerAdd: { start: BASE_DEPTH, end: BASE_DEPTH }, fillerAt: "start", uppers: true,
      window: { from: wAt - window.width / 2, to: wAt + window.width / 2, sill: 36, head: 84 },
      items: [{ kind: "base", w: 18 }, { kind: "sink", w: 48 }, { kind: "base", w: 9 }] },
    { id: "E", name: "Range wall", start: { x: east, y: north }, dir: { x: 0, y: -1 }, front: { x: -1, y: 0 }, length: (north - south) / IN, fillerAt: "end", uppers: true,
      items: [{ kind: "blind", w: 36 }, { kind: "range", w: 30, model: "RNG-30-SI" }, { kind: "drawers", w: 18 }, { kind: "fridge", w: 30, model: "REF-30-TF" }] },
    { id: "P", name: "Peninsula", start: { x: penBack, y: north }, dir: { x: 0, y: -1 }, front: { x: 1, y: 0 }, length: 72, fillerAt: "end", uppers: false, overhangBack: 10,
      items: [{ kind: "corner", w: 24 }, { kind: "dw", w: 24, model: "DW-24-BI" }, { kind: "base", w: 24 }] },
  ];
  // The guesses don't come out even against the model's walls: the same re-flow as any change makes them fit.
  return runs.map(r => ({ ...r, items: reflow(r, r.items, "inch").items }));
}

// ---------- parts ----------
const FAMILY: Record<Kind, string> = { base: "Base cabinet", sink: "Sink base", drawers: "Drawer base", blind: "Blind corner base", corner: "Closed corner base", filler: "Filler", range: "Range", fridge: "Fridge", dw: "Dishwasher" };
const n100 = (v: number) => String(Math.round(v * 100));
export const itemTypeId = (it: Item, line: Line) => (it.model ? `kit.app.${it.model}` : `kit.${line}.${it.kind}.${n100(it.w)}`);
const upperTypeId = (u: Upper, line: Line) => (u.kind === "hood" ? `kit.hood.${n100(u.to - u.from)}` : `kit.${line}.wall.${n100(u.to - u.from)}.${n100(u.bottom)}.${n100(u.top)}`);
const counterTypeId = (len: number, back: number) => `kit.counter.${n100(len)}.${n100(back)}`;

// Every box stands a hair clear of its neighbours and the wall: Mutiny hulls touching solids together for clash.
const GAP = 1.5;
function itemType(it: Item, line: Line): any {
  const a = it.model ? APPLIANCES[it.model] : undefined, w = it.w, d = a?.d ?? BASE_DEPTH;
  const b = parts.part(a ? a.name : `${FAMILY[it.kind]} ${inch(w)}`, { type: FAMILY[it.kind], category: "generic", description: a ? `${a.model} · ${a.name}` : `${WORDS[it.kind]}, ${line === "inch" ? "3 in line" : "flat-pack line"}` } as any);
  const across = units.mm(mm(w) - 2 * GAP), deep = units.mm(mm(d) - 2 * GAP);
  if (a?.kind === "range") {
    b.box({ length: deep, width: across, height: units.mm(mm(a.h)) }, { material: "architecture.brushed_stainless" } as any);
    b.clearance({ id: "door", name: "Oven door", purpose: "keep_out", face: "front", depth: units.mm(mm(a.door)), fromFloor: true } as any);
  } else if (a?.kind === "fridge") {
    b.box({ length: deep, width: units.mm(mm(w - 0.5) - 2 * GAP), height: units.mm(mm(a.h)) }, { material: "architecture.brushed_stainless" } as any);
    b.clearance({ id: "door", name: "Fridge door", purpose: "keep_out", face: "front", depth: units.mm(mm(a.door)), fromFloor: true } as any);
  } else if (a?.kind === "dw") {
    b.box({ length: deep, width: across, height: units.mm(mm(BASE_H) - GAP) }, { material: "architecture.brushed_stainless" } as any);
    b.clearance({ id: "door", name: "Dishwasher door", purpose: "keep_out", face: "front", depth: units.mm(mm(a.door)), fromFloor: true } as any);
  } else {
    // The toe kick set back 3 in, and the box over it, to the underside of the counter.
    b.box({ length: units.mm(mm(d - 3) - 2 * GAP), width: across, height: units.mm(mm(TOE_H)) }, { x: units.mm(-mm(1.5)), material: "architecture.charcoal_metal" } as any);
    b.box({ length: deep, width: across, height: units.mm(mm(BASE_H - TOE_H) - GAP) }, { base: units.mm(mm(TOE_H)), material: it.kind === "filler" ? "architecture.wood_oak" : line === "inch" ? "architecture.wood_oak" : "architecture.powder_coat_white" } as any);
  }
  return b.build();
}
function upperType(u: Upper, line: Line): any {
  const w = u.to - u.from, b = parts.part(u.kind === "hood" ? `Hood ${inch(w)}` : `Wall cabinet ${inch(w)}`, { type: u.kind === "hood" ? "Hood" : "Wall cabinet", category: "generic", description: u.kind === "hood" ? "under-cabinet hood" : `wall cabinet, ${line === "inch" ? "3 in line" : "flat-pack line"}` } as any);
  b.box({ length: units.mm(mm(u.depth) - 2 * GAP), width: units.mm(mm(w) - 2 * GAP), height: units.mm(mm(u.top - u.bottom) - GAP) }, { base: units.mm(mm(u.bottom)), material: u.kind === "hood" ? "architecture.brushed_stainless" : line === "inch" ? "architecture.wood_oak" : "architecture.powder_coat_white" } as any);
  return b.build();
}
function counterType(len: number, back: number): any {
  const b = parts.part(`Counter ${inch(len)}`, { type: "Counter", category: "generic", description: "counter top" } as any);
  b.box({ length: units.mm(mm(BASE_DEPTH + back) - 2 * GAP), width: units.mm(mm(len) - 2 * GAP), height: units.mm(mm(COUNTER_T)) }, { base: units.mm(mm(BASE_H)), material: "architecture.quartz_counter" } as any);
  return b.build();
}

const deg = (r: Run) => (Math.atan2(r.front.y, r.front.x) * 180) / Math.PI;
const atMm = (r: Run, along: number, out: number) => ({ x: Math.round((r.start.x + (r.dir.x * along + r.front.x * out) * IN) * 10000) / 10, y: Math.round((r.start.y + (r.dir.y * along + r.front.y * out) * IN) * 10000) / 10 });
const two = (n: number) => String(n).padStart(2, "0");
const isKitchen = (e: any) => e.kind === "part" && /^K-/.test(e.mark ?? "");

/** Kernel commands that take out whatever kitchen is in the house and put these runs in, as real parts. */
export function kitchenCommands(state: ModelState, runs: Run[], line: Line): { commands: object[]; ids: string[] } {
  const els = state.elements as any, level = (Object.values(els) as any[]).find(e => e.kind === "level")?.id;
  const old = (Object.values(els) as any[]).filter(isKitchen).map(e => e.id);
  const commands: object[] = old.length ? [{ type: "delete_elements", ids: old }] : [], ids: string[] = [], made = new Set<string>();
  const put = (id: string, typeId: string, def: () => any, r: Run, along: number, out: number, mark: string) => {
    const typing = els[typeId] || made.has(typeId) ? { typeId } : { typeId, partType: def() };
    made.add(typeId); ids.push(id);
    commands.push({ type: "place_part", partId: id, ...typing, levelId: level, position: atMm(r, along, out), rotationDeg: deg(r), mark });
  };
  for (const r of runs) {
    const k = r.id.toLowerCase();
    for (const p of place(r)) put(`part-k-${k}${two(p.index + 1)}`, itemTypeId(p.item, line), () => itemType(p.item, line), r, (p.from + p.to) / 2, p.depth / 2 + 0.06, `K-${r.id}${two(p.index + 1)}`);
    uppers(r, line).forEach((u, i) => put(`part-k-${k}u${two(i + 1)}`, upperTypeId(u, line), () => upperType(u, line), r, (u.from + u.to) / 2, u.depth / 2 + 0.06, `K-${r.id}U${two(i + 1)}`));
    const back = r.overhangBack ?? 0;
    counters(r).forEach((c, i) => put(`part-k-${k}c${i + 1}`, counterTypeId(c.to - c.from, back), () => counterType(c.to - c.from, back), r, (c.from + c.to) / 2, (BASE_DEPTH - back) / 2 + 0.06, `K-${r.id}C${i + 1}`));
  }
  return { commands, ids };
}

// ---------- reading it back ----------
export interface KitchenNow { runs: Run[]; line: Line; ups: Record<string, Upper[]>; built: boolean; partIds: Record<string, string[]> }
/**
 * The kitchen as it stands in the model: each run's pieces in order along it, their kinds, widths and models from
 * their part types, and the wall cabinets over them. Before the kitchen is built, Chester's as-built U.
 */
export function readKitchen(state: ModelState): KitchenNow {
  const els = state.elements as any, base = chesterRuns(), kit = (Object.values(els) as any[]).filter(e => isKitchen(e) && String(e.typeId).startsWith("kit."));
  if (!kit.length) return { runs: base, line: "inch", ups: Object.fromEntries(base.map(r => [r.id, uppers(r, "inch")])), built: false, partIds: {} };
  let line: Line = "inch";
  const along = (r: Run, p: any) => ((p.position.x / 1000 - r.start.x) * r.dir.x + (p.position.y / 1000 - r.start.y) * r.dir.y) / IN;
  const runs = base.map(r => {
    const mine = kit.filter(p => new RegExp(`^K-${r.id}\\d+$`).test(p.mark)).sort((a, b) => along(r, a) - along(r, b));
    const items: Item[] = mine.map(p => {
      const [, a, b, c] = String(p.typeId).split(".");
      if (a === "app") { const ap = APPLIANCES[b]; return { kind: ap?.kind ?? "base", w: ap?.w ?? 30, model: b }; }
      line = a as Line; return { kind: b as Kind, w: Number(c) / 100 };
    });
    return { ...r, items };
  });
  const ups: Record<string, Upper[]> = {}, partIds: Record<string, string[]> = {};
  for (const r of runs) {
    partIds[r.id] = kit.filter(p => new RegExp(`^K-${r.id}\\d+$`).test(p.mark)).sort((a, b) => along(r, a) - along(r, b)).map(p => p.id);
    ups[r.id] = kit.filter(p => new RegExp(`^K-${r.id}U\\d+$`).test(p.mark)).map(p => {
      const bits = String(p.typeId).split("."), hood = bits[1] === "hood", w = Number(hood ? bits[2] : bits[3]) / 100, mid = along(r, p);
      return hood ? { kind: "hood" as const, from: mid - w / 2, to: mid + w / 2, bottom: 60, top: 66, depth: 18 } : { kind: "wall" as const, from: mid - w / 2, to: mid + w / 2, bottom: Number(bits[4]) / 100, top: Number(bits[5]) / 100, depth: WALL_DEPTH };
    }).sort((a, b) => a.from - b.from);
  }
  return { runs, line, ups, built: true, partIds };
}

/** Kitchen pieces by what she'd call them: "the 48 in sink base", "the range". */
export function nameKitchen(house: House) {
  const k = readKitchen(house.raw); if (!k.built) return;
  for (const r of k.runs) (k.partIds[r.id] ?? []).forEach((id, i) => { const it = r.items[i]; if (it) house.names.set(id, it.model ? WORDS[it.kind] : `${inch(it.w)} ${WORDS[it.kind]}`); });
  for (const e of Object.values(house.raw.elements) as any[]) {
    if (!isKitchen(e)) continue;
    if (/^K-\wU\d+$/.test(e.mark)) house.names.set(e.id, String(e.typeId).startsWith("kit.hood") ? "hood" : "wall cabinet");
    else if (/^K-\wC\d+$/.test(e.mark)) house.names.set(e.id, "counter");
  }
}

// ---------- price ----------
export const KITCHEN_PRICE_NOTE = "Ballpark: the cabinets, the counter, the appliances and the hood, before tax. Not a quote. Not counted: putting it in, the plumber and the electrician, the backsplash, or the floor under it.";
/** The kitchen's price through the kernel's cost kit: one ballpark rate per part type, the kit's own takeoff multiplies it out. */
export function priceKitchen(model: ModelState): { total: number; lines: { what: string; amount: number }[] } | null {
  const k = readKitchen(model); if (!k.built) return null;
  const rates = new Map<string, { dollars: number; what: string }>();
  for (const r of k.runs) {
    for (const it of r.items) rates.set(itemTypeId(it, k.line), { dollars: itemPrice(it, k.line), what: it.model ? "appliances" : "cabinets" });
    for (const u of k.ups[r.id] ?? []) rates.set(upperTypeId(u, k.line), { dollars: upperPrice(u, k.line), what: u.kind === "hood" ? "appliances" : "cabinets" });
    for (const c of counters(r)) rates.set(counterTypeId(c.to - c.from, r.overhangBack ?? 0), { dollars: counterPrice(c.to - c.from + (r.overhangBack ? 10 : 0), k.line), what: "counter" });
  }
  const date = new Date().toISOString().slice(0, 10);
  const source: any = {
    id: "chester-kitchen-ballpark", party: { kind: "design_firm", id: "chester", label: "519 Chester" }, basis: "estimate", currency: "USD", effectiveDate: date, visibility: { kind: "party_only" },
    rates: () => [...rates].map(([typeId, r]) => ({ typeId, measure: "qto.count", per: "ea", unitRate: { minor: r.dollars * 100, currency: "USD" }, description: r.what, provenance: { ownedBy: { party: "chester" }, source: "ballpark rates in the app, not a quote", date } })),
  };
  try {
    const priced: any = priceTakeoff(model, source.id, "chester", { sources: [source] } as any);
    const by = new Map<string, number>();
    for (const l of priced.lines ?? []) { const r = rates.get(l.typeId); if (r) by.set(r.what, (by.get(r.what) ?? 0) + l.amount.minor / 100); }
    const lines = ["cabinets", "counter", "appliances"].filter(w => by.has(w)).map(what => ({ what, amount: by.get(what)! }));
    return lines.length ? { total: lines.reduce((a, l) => a + l.amount, 0), lines } : null;
  } catch { return null; }
}
