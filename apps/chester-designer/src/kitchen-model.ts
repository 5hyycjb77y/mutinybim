// The kitchen in the house: Chester's three runs, a real Mutiny part for every cabinet, appliance, counter and wall
// cabinet, and the kitchen read back out of the model (so the elevations and checks draw from what's really there).
// Layouts land through house.apply(), so Mutiny checks every one.
import { priceTakeoff, type ModelState } from "@permitzip/bim-kernel";
import { parts, units } from "@permitzip/bim-script";
import type { House } from "./house";
import { APPLIANCES, BASE_DEPTH, BASE_H, COUNTER_T, IN, WALL_DEPTH, WORDS, counters, counterPrice, inch, itemPrice, place, reflow, upperPrice, uppers, type Item, type Kind, type Line, type Run, type Upper } from "./kitchen";
import { apart, cabinetBoxes, cutHoles, holesFor, outside, sawFor, sawWords, type Box, type CabKind, type Hole, type Seg } from "./casework";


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
      between: BETWEEN.N, items: [{ kind: "base", w: 18 }, { kind: "sink", w: 48 }, { kind: "base", w: 9 }] },
    { id: "E", name: "Range wall", start: { x: east, y: north }, dir: { x: 0, y: -1 }, front: { x: -1, y: 0 }, length: (north - south) / IN, fillerAt: "end", uppers: true, between: BETWEEN.E,
      items: [{ kind: "blind", w: 36 }, { kind: "range", w: 30, model: "RNG-30-SI" }, { kind: "drawers", w: 18 }, { kind: "fridge", w: 30, model: "REF-30-TF" }] },
    { id: "P", name: "Peninsula", start: { x: penBack, y: north }, dir: { x: 0, y: -1 }, front: { x: 1, y: 0 }, length: 72, fillerAt: "end", uppers: false, overhangBack: 10, between: BETWEEN.P,
      items: [{ kind: "corner", w: 24 }, { kind: "dw", w: 24, model: "DW-24-BI" }, { kind: "base", w: 24 }] },
  ];
  // The guesses don't come out even against the model's walls: the same re-flow as any change makes them fit.
  return runs.map(r => ({ ...r, items: reflow(r, r.items, "inch").items }));
}

// ---------- the measured kitchen (the twin) and the kitchen the tab builds (the kit) ----------
// Both say what they are in their part type's description, so Undo, a saved file and the options all bring it back.
// The twin (scripts/kitchen-twin.mts) tags every piece the tab may replace with its run's frame and where it stands in
// it; the kit tags its own types the same way, so the runs are read from the house, never hard-coded twice.
export const TWIN_TAG = "kitchen-twin:", KIT_TAG = "kitchen-kit:";
export type Frame = Omit<Run, "items">;
/** A frame packed small (a part type's description holds 400 characters): see packFrame. */
type Packed = any[];
export interface TwinTag { replace: true; run?: Packed; item?: Item & { from: number }; upper?: Upper & { run: string } }
interface KitTag { line: Line; run?: Packed; item?: Item; upper?: Upper & { run: string }; counter?: { run: string; len: number; back: number }; holes?: number }
export const RUN_NAME: Record<string, string> = { N: "Sink wall", E: "Range wall", P: "Peninsula" };
export const BETWEEN: Record<string, string> = { N: "peninsula to the corner cabinet", E: "north wall to south wall", P: "north wall to its open end" };
const r3 = (v: number) => Math.round(v * 1000) / 1000;
export function packFrame(f: Frame): Packed {
  const r6 = (v: number) => Math.round(v * 1e6) / 1e6; // the start in metres, to the thousandth of a millimetre
  return [f.id, [r6(f.start.x), r6(f.start.y)], [f.dir.x, f.dir.y], [f.front.x, f.front.y], r3(f.length), f.fillerAt === "start" ? 0 : 1, f.uppers ? 1 : 0,
    f.cornerAdd ? [f.cornerAdd.start ?? 0, f.cornerAdd.end ?? 0] : 0, f.window ? [f.window.from, f.window.to, f.window.sill, f.window.head].map(r3) : 0,
    f.overhangBack ?? 0, f.depth ?? 0, f.anchors?.length ? f.anchors.map(a => [a.kind, r3(a.at)]) : 0, f.sinkCut ? [f.sinkCut.from, f.sinkCut.to, f.sinkCut.out0, f.sinkCut.out1].map(r3) : 0,
    ...(f.id === "P" && f.name === "Island" ? ["island"] : [])];
}
export function unpackFrame(p: Packed): Frame {
  const [id, s, d, fr, length, fa, up, ca, w, ob, dp, an, sc, layout] = p;
  const island = id === "P" && layout === "island";
  return { id, name: island ? "Island" : RUN_NAME[id] ?? id, between: island ? "between the two open ends" : BETWEEN[id], start: { x: s[0], y: s[1] }, dir: { x: d[0], y: d[1] }, front: { x: fr[0], y: fr[1] }, length, fillerAt: fa ? "end" : "start", uppers: !!up,
    ...(ca ? { cornerAdd: { start: ca[0], end: ca[1] } } : {}), ...(w ? { window: { from: w[0], to: w[1], sill: w[2], head: w[3] } } : {}), ...(ob ? { overhangBack: ob } : {}), ...(dp ? { depth: dp } : {}),
    ...(an ? { anchors: an.map((a: [Kind, number]) => ({ kind: a[0], at: a[1] })) } : {}), ...(sc ? { sinkCut: { from: sc[0], to: sc[1], out0: sc[2], out1: sc[3] } } : {}) };
}
function tagOf<T>(els: any, typeId: string, tag: string): T | undefined {
  const d = String(els[typeId]?.definition?.description ?? ""); if (!d.startsWith(tag)) return undefined;
  try { return JSON.parse(d.slice(tag.length)) as T; } catch { return undefined; }
}
/** What a kit part is: from its tag, or (a house saved before the tags) from its type id. */
function kitInfo(els: any, typeId: string): KitTag | undefined {
  const t = tagOf<KitTag>(els, typeId, KIT_TAG); if (t) return t;
  const b = String(typeId).split("."); if (b[0] !== "kit") return undefined;
  if (b[1] === "app") { const a = APPLIANCES[b[2]]; return a ? { line: "inch", item: { kind: a.kind, w: a.w, model: a.model } } : undefined; }
  if (b[1] === "hood") return { line: "inch", upper: { run: "", kind: "hood", from: 0, to: Number(b[2]) / 100, bottom: 60, top: 66, depth: 18 } };
  if (b[1] === "counter") return { line: "inch", counter: { run: "", len: Number(b[2]) / 100, back: Number(b[3]) / 100 } };
  if (b[2] === "wall") return { line: b[1] as Line, upper: { run: "", kind: "wall", from: 0, to: Number(b[3]) / 100, bottom: Number(b[4]) / 100, top: Number(b[5]) / 100, depth: WALL_DEPTH } };
  return { line: b[1] as Line, item: { kind: b[2] as Kind, w: Number(b[3]) / 100 } };
}
const isKit = (e: any) => e.kind === "part" && /^K-/.test(e.mark ?? "") && String(e.typeId).startsWith("kit.");
const frameOf = (r: Run): Frame => { const { items: _i, ...f } = r; return f; };
const packed = (r: Run) => packFrame(frameOf(r));

// ---------- parts ----------
/** Every piece sits this far off the wall. */
const OFF = 0.06;
const FAMILY: Record<Kind, string> = { base: "Base cabinet", sink: "Sink base", drawers: "Drawer base", blind: "Blind corner base", corner: "Closed corner base", filler: "Filler", range: "Range", fridge: "Fridge", dw: "Dishwasher" };
const n100 = (v: number) => String(Math.round(v * 100));
const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
const MAT_OAK = "architecture.wood_oak", MAT_WHITE = "architecture.powder_coat_white", MAT_STEEL = "architecture.brushed_stainless";
/** A piece's boxes as a part, in its own frame: x out of the run's front, y across it, the origin at its middle (`mid` out). */
function boxesToPart(b: any, boxes: Box[], w: number, mid: number, s: number) {
  for (const x of boxes) b.box({ length: units.in(x.b1 - x.b0), width: units.in(x.a1 - x.a0), height: units.in(x.z1 - x.z0) }, { x: units.in((x.b0 + x.b1) / 2 - mid), y: units.in(s * ((x.a0 + x.a1) / 2 - w / 2)), base: units.in(x.z0), material: x.mat } as any);
}
/** The run's "along" is the part's +y (s = 1) or its −y (s = −1), depending on which way the run runs. */
const handed = (r: Run) => (-r.front.y * r.dir.x + r.front.x * r.dir.y >= 0 ? 1 : -1);

/** One cabinet or appliance's boxes, holes sawn where pipes cross. */
function itemBoxes(r: Run, index: number, it: Item, line: Line, d: number, segs: Seg[]): { boxes: Box[]; holes: Hole[] } {
  const a = it.model ? APPLIANCES[it.model] : undefined, w = it.w;
  if (a?.kind === "dw") {
    const bw = w - 0.5, body = Math.min(d, a.body ?? d), toe = a.toe ?? 0;
    return { boxes: apart([{ a0: (w - bw) / 2, a1: (w + bw) / 2, b0: d - body, b1: d, z0: toe, z1: BASE_H - 0.25, mat: MAT_STEEL, name: "dishwasher" }]), holes: [] };
  }
  if (a) return { boxes: apart([{ a0: a.kind === "fridge" ? 0.25 : 0, a1: a.kind === "fridge" ? w - 0.25 : w, b0: 0, b1: a.d, z0: 0, z1: a.h, mat: MAT_STEEL, name: WORDS[a.kind] }]), holes: [] };
  const cornerAt = index === 0 ? "start" : index === r.items.length - 1 ? "end" : undefined;
  const raw = cabinetBoxes(it.kind as CabKind, w, d, { finish: line === "inch" ? MAT_OAK : MAT_WHITE, cornerAt, cornerDepth: BASE_DEPTH });
  const holes = holesFor(raw, segs);
  return { boxes: apart(cutHoles(raw, holes)), holes };
}
function itemType(r: Run, it: Item, line: Line, d: number, boxes: Box[], holes: Hole[]): any {
  const a = it.model ? APPLIANCES[it.model] : undefined;
  const tag: KitTag = { line, run: packed(r), item: { kind: it.kind, w: it.w, ...(it.model ? { model: it.model } : {}) }, ...(holes.length ? { holes: holes.length } : {}) };
  const b = parts.part(a ? a.name : `${FAMILY[it.kind]} ${inch(it.w)}`, { type: FAMILY[it.kind], category: "generic", description: KIT_TAG + JSON.stringify(tag) } as any);
  boxesToPart(b, boxes, it.w, d / 2, handed(r));
  if (a) b.clearance({ id: "door", name: a.kind === "range" ? "Oven door" : a.kind === "fridge" ? "Fridge door" : "Dishwasher door", purpose: "keep_out", face: "front", depth: units.in(a.door), fromFloor: true } as any);
  return b.build();
}
function upperType(r: Run, u: Upper, line: Line): any {
  const w = u.to - u.from, tag: KitTag = { line, upper: { ...u, run: r.id, from: 0, to: w } };
  const b = parts.part(u.kind === "hood" ? `Hood ${inch(w)}` : `Wall cabinet ${inch(w)}`, { type: u.kind === "hood" ? "Hood" : "Wall cabinet", category: "generic", description: KIT_TAG + JSON.stringify(tag) } as any);
  boxesToPart(b, apart([{ a0: 0, a1: w, b0: 0, b1: u.depth, z0: u.bottom, z1: u.top, mat: u.kind === "hood" ? MAT_STEEL : line === "inch" ? MAT_OAK : MAT_WHITE, name: u.kind }]), w, u.depth / 2, handed(r));
  return b.build();
}
/** A counter, `len` along, from `back` behind the run to its front, with a cut-out for a sink that stays. */
function counterType(r: Run, line: Line, from: number, len: number, back: number, d: number): any {
  const tag: KitTag = { line, counter: { run: r.id, len, back } };
  const b = parts.part(`Counter ${inch(len)}`, { type: "Counter", category: "generic", description: KIT_TAG + JSON.stringify(tag) } as any);
  const top = { z0: BASE_H, z1: BASE_H + COUNTER_T, mat: "architecture.quartz_counter", name: "counter" };
  // To the run's own depth line, not past it: at a corner the next run's counter starts there.
  const mid = (d - back) / 2; d -= OFF;
  let boxes: Box[] = [{ a0: 0, a1: len, b0: -back, b1: d, ...top }];
  const c = r.sinkCut, ca0 = c ? c.from - from : 0, ca1 = c ? c.to - from : 0;
  if (c && ca0 > 0 && ca1 < len) boxes = [{ a0: 0, a1: len, b0: -back, b1: c.out0, ...top }, { a0: 0, a1: len, b0: c.out1, b1: d, ...top }, { a0: 0, a1: ca0, b0: c.out0, b1: c.out1, ...top }, { a0: ca1, a1: len, b0: c.out0, b1: c.out1, ...top }];
  // Each piece of a cut-out top stands a hair apart, or clash would hull them into one slab over the sink.
  boxesToPart(b, apart(boxes), len, mid, handed(r));
  return b.build();
}

const deg = (r: Run) => (Math.atan2(r.front.y, r.front.x) * 180) / Math.PI;
const atMm = (r: Run, along: number, out: number) => ({ x: Math.round((r.start.x + (r.dir.x * along + r.front.x * out) * IN) * 10000) / 10, y: Math.round((r.start.y + (r.dir.y * along + r.front.y * out) * IN) * 10000) / 10 });
const two = (n: number) => String(n).padStart(2, "0");

/** The pipes in the house, as straights in one run's frame (inches along it, out from its wall, up). */
function pipesIn(state: ModelState, r: Run): (Seg & { id: string })[] {
  const out: (Seg & { id: string })[] = [];
  for (const e of Object.values(state.elements) as any[]) {
    if (e.kind !== "run_segment" || e.domain !== "pipe" || !e.start || !e.end) continue;
    const to = (p: any): [number, number, number] => { const dx = p.x / 1000 - r.start.x, dy = p.y / 1000 - r.start.y; return [(dx * r.dir.x + dy * r.dir.y) / IN, (dx * r.front.x + dy * r.front.y) / IN - OFF, (p.z ?? 0) / 25.4]; };
    const sys = (state.elements as any)[e.systemId]?.name ?? "pipe", nom = (e.size?.nominalMm ?? 12.7) / 25.4;
    out.push({ id: e.id, p: to(e.start), q: to(e.end), hole: sawFor(outside(nom, String(e.size?.material ?? "copper"))), name: sys });
  }
  return out;
}
/** A pipe's straights, shifted into one piece's own frame. */
const shift = (segs: Seg[], from: number): Seg[] => segs.map(s => ({ ...s, p: [s.p[0] - from, s.p[1], s.p[2]], q: [s.q[0] - from, s.q[1], s.q[2]] }));

export interface Sawn { mark: string; piece: string; panel: string; pipe: string; saw: string }
/**
 * Kernel commands that take out the kitchen that's in the house (the kit's own pieces, the measured twin's cabinets,
 * counters, uppers and appliances, or the old placeholder boxes) and put these runs in as real parts. What the twin
 * keeps stays: the sink and its plumbing, the pipes, the soffit, the end panel, the corbels, the light, the boxes.
 */
export function kitchenCommands(state: ModelState, runs: Run[], line: Line): { commands: object[]; ids: string[]; sawn: Sawn[] } {
  const els = state.elements as any, all = Object.values(els) as any[], level = all.find(e => e.kind === "level")?.id;
  const goes = all.filter(e => e.kind === "part" && (isKit(e) || tagOf<TwinTag>(els, e.typeId, TWIN_TAG)?.replace || (/^K-/.test(e.mark ?? "") && String(e.typeId).startsWith("chester.kitchen."))));
  const ids: string[] = [], sawn: Sawn[] = [], puts: object[] = [], made = new Set<string>(), types = new Set<string>();
  const put = (id: string, typeId: string, def: () => any, r: Run, along: number, out: number, mark: string) => {
    const typing = els[typeId] || made.has(typeId) ? { typeId } : { typeId, partType: def() };
    made.add(typeId); types.add(typeId); ids.push(id);
    puts.push({ type: "place_part", partId: id, ...typing, levelId: level, position: atMm(r, along, out), rotationDeg: deg(r), mark });
  };
  for (const r of runs) {
    const k = r.id.toLowerCase(), segs = pipesIn(state, r), dd = r.depth && Math.abs(r.depth - BASE_DEPTH) > 1e-6 ? `.d${n100(r.depth)}` : "";
    for (const p of place(r)) {
      const mark = `K-${r.id}${two(p.index + 1)}`, { boxes, holes } = itemBoxes(r, p.index, p.item, line, p.depth, shift(segs, p.from));
      const sig = holes.length ? `.h${hash(JSON.stringify(holes.map(h => [h.axis, h.at, h.u, h.v, h.d].map(v => Math.round(Number(v) * 100)))))}` : "";
      const typeId = p.item.model ? `kit.app.${p.item.model}.${r.id}${dd}` : `kit.${line}.${r.id}.${p.item.kind}.${n100(p.item.w)}${dd}${sig}`;
      put(`part-k-${k}${two(p.index + 1)}`, typeId, () => itemType(r, p.item, line, p.depth, boxes, holes), r, (p.from + p.to) / 2, p.depth / 2 + OFF, mark);
      for (const h of holes) sawn.push({ mark, piece: `${inch(p.item.w)} ${WORDS[p.item.kind]}`, panel: h.panel, pipe: h.pipe, saw: sawWords(h.d) });
    }
    uppers(r, line).forEach((u, i) => put(`part-k-${k}u${two(i + 1)}`, u.kind === "hood" ? `kit.hood.${r.id}.${n100(u.to - u.from)}` : `kit.${line}.${r.id}.wall.${n100(u.to - u.from)}.${n100(u.bottom)}.${n100(u.top)}`, () => upperType(r, u, line), r, (u.from + u.to) / 2, u.depth / 2 + OFF, `K-${r.id}U${two(i + 1)}`));
    const back = r.overhangBack ?? 0, d = r.depth ?? BASE_DEPTH;
    counters(r).forEach((c, i) => {
      const len = c.to - c.from, cut = r.sinkCut && r.sinkCut.from > c.from && r.sinkCut.to < c.to ? `.c${n100(r.sinkCut.from - c.from)}` : "";
      put(`part-k-${k}c${i + 1}`, `kit.counter.${line}.${r.id}.${n100(len)}.${n100(back)}${dd}${cut}`, () => counterType(r, line, c.from, len, back, d), r, (c.from + c.to) / 2, (d - back) / 2 + OFF, `K-${r.id}C${i + 1}`);
    });
  }
  // Out with the old pieces, and with their types once nothing uses them (the twin's, the kit's): the house stays lean.
  const gone = new Set(goes.map(e => e.id)), still = new Set(all.filter(e => e.kind === "part" && !gone.has(e.id)).map(e => e.typeId));
  const deadTypes = [...new Set(goes.map(e => e.typeId))].filter(t => !still.has(t) && !types.has(t) && /^(kit\.|chester\.kitchen)/.test(t));
  const commands: object[] = [];
  if (goes.length) commands.push({ type: "delete_elements", ids: goes.map(e => e.id) });
  if (deadTypes.length) commands.push({ type: "delete_elements", ids: deadTypes });
  return { commands: [...commands, ...puts], ids, sawn };
}

// ---------- reading it back ----------
export interface KitchenNow { runs: Run[]; line: Line; ups: Record<string, Upper[]>; built: boolean; twin: boolean; partIds: Record<string, string[]> }
const ORDER = ["N", "E", "P"];
/**
 * The kitchen as it stands in the model: each run's pieces in order along it, their kinds, widths and models, and the
 * wall cabinets over them. Built by the tab: read from the kit's parts. Not built yet: the measured twin if the house
 * has one, else Chester's U from the photo.
 */
export function readKitchen(state: ModelState): KitchenNow {
  const els = state.elements as any, parts_ = (Object.values(els) as any[]).filter(e => e.kind === "part");
  const kit = parts_.filter(isKit);
  if (!kit.length) {
    const twin = parts_.map(e => ({ e, t: tagOf<TwinTag>(els, e.typeId, TWIN_TAG) })).filter(x => x.t) as { e: any; t: TwinTag }[];
    const frames = new Map<string, Frame>(); for (const { t } of twin) if (t.run && t.item) frames.set(t.run[0], unpackFrame(t.run));
    if (frames.size) {
      const partIds: Record<string, string[]> = {};
      const runs: Run[] = [...frames.values()].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id)).map(f => {
        const parts = twin.filter(x => x.t.run?.[0] === f.id && x.t.item).sort((a, b) => a.t.item!.from - b.t.item!.from);
        partIds[f.id] = parts.map(x => x.e.id);
        return { ...f, items: parts.map(({ t: { item } }) => { const { from: _f, ...it } = item!; return it; }) };
      });
      const ups: Record<string, Upper[]> = Object.fromEntries(runs.map(r => [r.id, twin.filter(x => x.t.upper?.run === r.id).map(x => { const { run: _r, ...u } = x.t.upper!; return u; }).sort((a, b) => a.from - b.from)]));
      return { runs, line: "inch", ups, built: false, twin: true, partIds };
    }
    const base = chesterRuns();
    return { runs: base, line: "inch", ups: Object.fromEntries(base.map(r => [r.id, uppers(r, "inch")])), built: false, twin: false, partIds: {} };
  }
  let line: Line = "inch";
  const frames = new Map<string, Frame>(chesterRuns().map(r => [r.id, frameOf(r)]));
  for (const p of kit) { const t = tagOf<KitTag>(els, p.typeId, KIT_TAG); if (t?.run) frames.set(t.run[0], unpackFrame(t.run)); }
  const along = (r: Frame, p: any) => ((p.position.x / 1000 - r.start.x) * r.dir.x + (p.position.y / 1000 - r.start.y) * r.dir.y) / IN;
  const runs: Run[] = [], ups: Record<string, Upper[]> = {}, partIds: Record<string, string[]> = {};
  for (const f of [...frames.values()].sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id))) {
    const mine = kit.filter(p => new RegExp(`^K-${f.id}\\d+$`).test(p.mark)).sort((a, b) => along(f, a) - along(f, b));
    const items: Item[] = mine.map(p => { const t = kitInfo(els, p.typeId); if (t?.line && !t.item?.model) line = t.line; return t?.item ? { ...t.item } : { kind: "base" as Kind, w: 24 }; });
    runs.push({ ...f, items });
    partIds[f.id] = mine.map(p => p.id);
    ups[f.id] = kit.filter(p => new RegExp(`^K-${f.id}U\\d+$`).test(p.mark)).flatMap(p => {
      const u = kitInfo(els, p.typeId)?.upper; if (!u) return [];
      const w = u.to - u.from, mid = along(f, p);
      return [{ kind: u.kind, from: mid - w / 2, to: mid + w / 2, bottom: u.bottom, top: u.top, depth: u.depth }];
    }).sort((a, b) => a.from - b.from);
  }
  const sink = runs.find(r => r.id === "N");
  if (sink && runs.some(r => r.name === "Island")) sink.between = "to the corner cabinet";
  return { runs, line, ups, built: true, twin: false, partIds };
}

/** Kitchen pieces by what she'd call them: "the 48 in sink base", "the range". */
export function nameKitchen(house: House) {
  const k = readKitchen(house.raw); if (!k.built) return;
  for (const r of k.runs) (k.partIds[r.id] ?? []).forEach((id, i) => { const it = r.items[i]; if (it) house.names.set(id, it.model ? WORDS[it.kind] : `${inch(it.w)} ${WORDS[it.kind]}`); });
  for (const e of Object.values(house.raw.elements) as any[]) {
    if (!isKit(e)) continue;
    if (/^K-\wU\d+$/.test(e.mark)) house.names.set(e.id, String(e.typeId).startsWith("kit.hood") ? "hood" : "wall cabinet");
    else if (/^K-\wC\d+$/.test(e.mark)) house.names.set(e.id, "counter");
  }
}

// ---------- price ----------
export const KITCHEN_PRICE_NOTE = "Ballpark: the cabinets, the counter, the appliances and the hood, before tax. Not a quote. Not counted: putting it in, the plumber and the electrician, the backsplash, or the floor under it.";
/** The kitchen's price through the kernel's cost kit: one ballpark rate per part type, the kit's own takeoff multiplies it out. */
export function priceKitchen(model: ModelState): { total: number; lines: { what: string; amount: number }[] } | null {
  const els = model.elements as any, rates = new Map<string, { dollars: number; what: string }>();
  for (const p of (Object.values(els) as any[]).filter(isKit)) {
    const t = kitInfo(els, p.typeId), line = t?.line ?? "inch"; if (!t || rates.has(p.typeId)) continue;
    if (t.item) rates.set(p.typeId, { dollars: itemPrice(t.item, line), what: t.item.model ? "appliances" : "cabinets" });
    else if (t.upper) rates.set(p.typeId, { dollars: upperPrice(t.upper, line), what: t.upper.kind === "hood" ? "appliances" : "cabinets" });
    else if (t.counter) rates.set(p.typeId, { dollars: counterPrice(t.counter.len + (t.counter.back ? 10 : 0), line), what: "counter" });
  }
  if (!rates.size) return null;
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
