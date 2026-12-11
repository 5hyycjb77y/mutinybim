// The kitchen, for real: cabinet runs on 3 in steps (and a flat-pack line on metric sizes), appliances by model, the
// checks a kitchen designer runs by eye, and the elevations. Pure: runs and items in, layouts, findings and drawings
// out, so it tests without the kernel. Widths and depths are inches (how cabinets are sold); plan points are metres.
//
// Every number in the checks is design guidance: the rules of thumb kitchen designers use (the work triangle, landing
// space, aisles, swings). None of it is a code check or an approval.

export type Pt = { x: number; y: number };
export type Line = "inch" | "flat";
export type Kind = "base" | "sink" | "drawers" | "blind" | "corner" | "filler" | "range" | "fridge" | "dw";
/** One thing standing in a run, left to right along it. `model` only for appliances. */
export interface Item { kind: Kind; w: number; model?: string }
export interface Run {
  id: string;
  name: string;
  /** Where the run starts: the back corner at its start, on the wall (or the back of a peninsula). */
  start: Pt;
  /** Along the run, and out of its front into the room. Unit vectors. */
  dir: Pt;
  front: Pt;
  /** Inches from start to end. */
  length: number;
  /** Counter that carries on round a corner at each end (the other run's corner square), for landing space. */
  cornerAdd?: { start?: number; end?: number };
  /** Where the filler strip goes when a run doesn't come out even. */
  fillerAt: "start" | "end";
  /** Wall cabinets over it (a peninsula has none). */
  uppers: boolean;
  /** A window in the wall behind, inches along the run, and its sill and head. */
  window?: { from: number; to: number; sill: number; head: number };
  /** Counter past the back (a peninsula's overhang to the room behind). */
  overhangBack?: number;
  /** How deep its cabinets are, if not the usual 24 in (a peninsula with an end panel behind it). */
  depth?: number;
  /** Pieces that stay put, centred where their plumbing is (`at`, inches along): the sink over its drain, the dishwasher in its bay. */
  anchors?: { kind: Kind; at: number }[];
  /** A sink that stays in the counter: the counter's cut-out for it, inches along and out from the back. */
  sinkCut?: { from: number; to: number; out0: number; out1: number };
  /** What its length runs between, in her words ("peninsula to the corner"). */
  between?: string;
  items: Item[];
}

export const IN = 0.0254;
export const GUIDE = "Design guidance (the rules of thumb kitchen designers use), not a code check.";
export const BASE_DEPTH = 24, WALL_DEPTH = 12, BASE_H = 34.5, COUNTER_T = 1.5, TOE_H = 4, CEILING = 96;
export const UPPER_BOTTOM = 54, UPPER_TOP = 84;
/** A filler strip any wider than this is a gap, not a filler. */
export const MAX_FILLER = 3;

// ---------- the catalogue ----------
const steps = (from: number, to: number, by = 3) => Array.from({ length: Math.floor((to - from) / by) + 1 }, (_, i) => from + i * by);
const cmIn = (cms: number[]) => cms.map(c => Math.round((c / 2.54) * 100) / 100);
/** Widths each cabinet comes in. The 3 in line is the usual US face-frame line (its 6 in base is the narrow pull-out
 * that closes a gap too wide for a filler: the sink wall's 7 ¾ in at the NE corner becomes a 6 in pull-out and a 1 ¾ in
 * filler against the corner); the flat-pack line is metric frames. */
export const SIZES: Record<Line, Partial<Record<Kind | "wall", number[]>>> = {
  inch: { base: steps(6, 48), sink: steps(24, 48), drawers: steps(12, 36), blind: steps(36, 48), wall: steps(9, 36) },
  flat: { base: cmIn([15, 20, 30, 40, 60, 80]), sink: cmIn([60, 80, 90, 100, 120]), drawers: cmIn([30, 40, 60, 80]), blind: cmIn([90, 100, 120]), wall: cmIn([15, 20, 30, 40, 60, 80]) },
};
export const LINE_NAME: Record<Line, string> = { inch: "Oak face-frame, 3 in steps", flat: "Flat-pack, metric frames" };
/** Ballpark dollars per inch of width, by line: rough Dec 2026 numbers written into the app, not a quote. */
export const PER_INCH: Record<Line, Partial<Record<Kind | "wall" | "counter", number>>> = {
  inch: { base: 16, sink: 14, drawers: 22, blind: 14, corner: 8, wall: 12, counter: 3.5, filler: 6 },
  flat: { base: 7, sink: 6, drawers: 10, blind: 7, corner: 4, wall: 6, counter: 3.5, filler: 3 },
};
export interface Appliance { model: string; kind: "range" | "fridge" | "dw"; name: string; w: number; d: number; h: number; door: number; price: number; body?: number; toe?: number }
/** Sample models, by model number (made up for the app, not a product listing). `w` is the space it takes. */
export const APPLIANCES: Record<string, Appliance> = {
  "RNG-30-SI": { model: "RNG-30-SI", kind: "range", name: "30 in slide-in electric range", w: 30, d: 26, h: 36, door: 21, price: 1400 },
  "RNG-36-GS": { model: "RNG-36-GS", kind: "range", name: "36 in gas range, 5 burners", w: 36, d: 27, h: 36, door: 22, price: 3200 },
  "REF-30-TF": { model: "REF-30-TF", kind: "fridge", name: "Top-freezer fridge, 30 in (29 ½ × 30 × 67 in)", w: 30, d: 30, h: 67, door: 29.5, price: 1100 },
  // The dishwasher's body sits flush at the front and stops short of the back, with its feet in a 4 ½ in space under
  // the tub: the supply, the drain hose and the cable run behind and under it (the 519 Chester rough-in does).
  "DW-24-BI": { model: "DW-24-BI", kind: "dw", name: "24 in built-in dishwasher", w: 24, d: 24, h: 34.5, door: 27, price: 800, body: 20.75, toe: 4.5 },
};
export const HOOD_PRICE = 250;

const FLEX: Kind[] = ["base", "drawers", "blind"];
export const isAppliance = (k: Kind) => k === "range" || k === "fridge" || k === "dw";
export const WORDS: Record<Kind, string> = { base: "base cabinet", sink: "sink base", drawers: "drawer base", blind: "blind corner base", corner: "closed corner", filler: "filler", range: "range", fridge: "fridge", dw: "dishwasher" };
export const inch = (v: number) => { const r = Math.round(v * 8) / 8, whole = Math.floor(r), f = r - whole, q: Record<number, string> = { 0.125: "⅛", 0.25: "¼", 0.375: "⅜", 0.5: "½", 0.625: "⅝", 0.75: "¾", 0.875: "⅞" }; return f ? `${whole ? whole + " " : ""}${q[f]} in` : `${whole} in`; };
export const ftIn = (v: number) => { const t = Math.round(v), f = Math.floor(t / 12), i = t % 12; return f ? `${f} ft${i ? ` ${i} in` : ""}` : `${i} in`; };
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const sum = (items: Item[]) => items.reduce((a, i) => a + i.w, 0);
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/** The widths a kind comes in on a line; appliances and fixed pieces only come as they are. With a run, a sink base
 * only comes as wide as its sink needs (sinkBaseMin). */
export function sizesFor(kind: Kind, line: Line, run?: Run): number[] | undefined {
  const s = SIZES[line][kind as keyof (typeof SIZES)["inch"]], min = kind === "sink" && run ? sinkBaseMin(run) : undefined;
  return s && min ? s.filter(w => w >= min - 1e-6) : s;
}

/** A drop-in sink's rim stands this far past its counter cut-out on each side. */
export const SINK_RIM = 0.75;
/** A sink base is at least this much wider than its sink: the cabinet sides, and room to set the sink in. */
export const SINK_BASE_EXTRA = 3;
/** How wide the run's sink is (from its counter cut-out), and so the narrowest sink base that takes it. */
export function sinkWidth(run: Run): number | undefined { return run.sinkCut ? run.sinkCut.to - run.sinkCut.from + 2 * SINK_RIM : undefined; }
export function sinkBaseMin(run: Run): number | undefined { const w = sinkWidth(run); return w === undefined ? undefined : w + SINK_BASE_EXTRA; }
const sinkTooNarrow = (run: Run, w: number) => { const min = sinkBaseMin(run); return min !== undefined && w < min - 1e-6 ? min : undefined; };
const sinkWhy = (run: Run, w: number, min: number) => `The ${inch(sinkWidth(run)!)} sink needs a sink base at least ${inch(min)} wide; ${inch(w)} is too narrow.`;

// ---------- re-flowing a run ----------
export interface Reflow { ok: boolean; items: Item[]; changed: string[]; why?: string }

/**
 * Make a run come out even. `keep` is the item she just changed: it stays as she set it, and the cabinets nearest it
 * shrink or grow in their own steps to take up the difference (the far side first on a tie, away from a corner). What
 * the steps can't take up goes into a filler strip; a gap wider than a filler gets a cabinet if one fits.
 */
export function reflow(run: Run, items: Item[], line: Line, keep = -1): Reflow {
  // Anchored pieces stay centred where their plumbing is; the stretches between them re-flow on their own.
  const anchors = (run.anchors ?? []).map(a => ({ a, i: items.findIndex(it => it.kind === a.kind) })).filter(x => x.i >= 0).sort((p, q) => p.i - q.i);
  if (!anchors.length) return flow(run, items, line, keep);
  const out: Item[] = [], changed: string[] = [], whys: string[] = [];
  let start = 0, edge = 0;
  for (let s = 0; s <= anchors.length; s++) {
    const x = anchors[s], end = x ? x.i : items.length, to = x ? x.a.at - items[x.i].w / 2 : run.length, len = to - edge;
    if (len < -1e-6) return { ok: false, items, changed: [], why: `The ${WORDS[(x ?? anchors[s - 1]).a.kind]} stays centred over its plumbing, and there isn't room for that beside it.` };
    const part = items.slice(start, end);
    if (part.length || len > 1e-6) {
      const sub: Run = { ...run, length: Math.max(0, len), anchors: undefined, fillerAt: s === 0 ? "start" : s === anchors.length ? "end" : run.fillerAt };
      const r = flow(sub, part, line, keep >= start && keep < end ? keep - start : -1);
      if (!r.ok) return { ...r, items };
      out.push(...r.items); changed.push(...r.changed); if (r.why) whys.push(r.why);
    }
    if (x) { out.push({ ...items[x.i] }); edge = x.a.at + items[x.i].w / 2; start = x.i + 1; }
  }
  return { ok: true, items: out, changed, why: whys.join(" ") || undefined };
}
function flow(run: Run, items: Item[], line: Line, keep = -1): Reflow {
  const out = items.filter(i => i.kind !== "filler").map(i => ({ ...i }));
  const k = keep >= 0 && items[keep]?.kind !== "filler" ? items.slice(0, keep).filter(i => i.kind !== "filler").length : -1;
  const keptItem = k >= 0 ? out[k] : undefined;
  const before = new Map(out.map(i => [i, i.w]));
  let over = sum(out) - run.length;
  // Nearest first, outward from what she changed; with nothing changed, from the filler end inward.
  const flex = out.map((_, j) => j).filter(j => j !== k && FLEX.includes(out[j].kind) && sizesFor(out[j].kind, line));
  const from = k >= 0 ? k : run.fillerAt === "end" ? out.length : -1;
  flex.sort((a, b) => Math.abs(a - from) - Math.abs(b - from) || (out[a].kind === "blind" ? 1 : 0) - (out[b].kind === "blind" ? 1 : 0) || b - a);
  for (const j of flex) {
    if (Math.abs(over) < 1e-6 || (over < 0 && -over <= MAX_FILLER)) break;
    const sizes = sizesFor(out[j].kind, line)!, w = out[j].w;
    // Shrink to the biggest size that makes it fit (or as small as it comes); grow to the biggest size that still fits.
    const target = w - over, fits = sizes.filter(s => s <= target + 1e-6);
    const next = fits.length ? fits[fits.length - 1] : over > 0 ? sizes[0] : w;
    over += next - w; out[j].w = next;
  }
  if (over > 1e-6) return { ok: false, items, changed: [], why: `The run is ${inch(over)} too long: nothing beside it can get smaller. Try a smaller piece, or take a cabinet out.` };
  let gap = -over;
  if (gap > MAX_FILLER) {
    // Too wide for a filler: a cabinet in the gap, at the filler end.
    const sizes = sizesFor("base", line)!, fit = sizes.filter(s => s <= gap + 1e-6).pop();
    if (fit) { const b = { kind: "base" as Kind, w: fit }; if (run.fillerAt === "end") out.push(b); else out.unshift(b); gap -= fit; }
  }
  if (gap > 1e-6) { const f = { kind: "filler" as Kind, w: Math.round(gap * 1000) / 1000 }; if (run.fillerAt === "end") out.push(f); else out.unshift(f); }
  const changed = out.flatMap(it => {
    const was = before.get(it);
    if (it.kind === "filler" || it === keptItem || (was !== undefined && near(was, it.w))) return [];
    const what = it.kind === "base" && it.w < 9 ? "pull-out base" : WORDS[it.kind];
    return [was !== undefined ? `The ${inch(was)} ${WORDS[it.kind]} becomes ${inch(it.w)}.` : `${/^(8|11|18)\b/.test(inch(it.w)) ? "An" : "A"} ${inch(it.w)} ${what} fills the gap.`];
  });
  const why = gap > MAX_FILLER ? `A ${inch(gap)} gap is left: a filler panel or a narrow pull-out.` : undefined;
  return { ok: true, items: out, changed, why };
}

/** Swap one item for another (an appliance by model, or a cabinet by width) and re-flow the run around it. */
export function swap(run: Run, line: Line, index: number, to: Item): Reflow {
  const min = to.kind === "sink" ? sinkTooNarrow(run, to.w) : undefined;
  if (min !== undefined) return { ok: false, items: run.items, changed: [], why: sinkWhy(run, to.w, min) };
  const items = run.items.map((it, j) => (j === index ? { ...to } : { ...it }));
  return reflow(run, items, line, index);
}

/** Every cabinet to its line's nearest size at or under its width (or its smallest), then re-flowed. */
export function toLine(run: Run, line: Line): Reflow {
  // A sink base comes only as wide as its sink needs: the nearest size at or under its width that still takes the sink,
  // else the narrowest that does; a line with none wide enough says so.
  const sink = run.items.find(i => i.kind === "sink"), min = sinkBaseMin(run);
  if (sink && min !== undefined && !sizesFor("sink", line, run)!.length) {
    const widest = Math.max(...sizesFor("sink", line)!);
    return { ok: false, items: run.items, changed: [], why: `${LINE_NAME[line]}: the widest sink base is ${inch(widest)}, and the ${inch(sinkWidth(run)!)} sink needs at least ${inch(min)}. Keep the other line, or pick a smaller sink.` };
  }
  // A plain cabinet narrower than anything the line makes comes out, and the re-flow fills its gap.
  const items = run.items.filter(i => i.kind !== "filler").flatMap(i => {
    const s = sizesFor(i.kind, line, run); if (!s) return [{ ...i }];
    const fit = s.filter(x => x <= i.w + 1e-6).pop();
    return fit === undefined && i.kind === "base" ? [] : [{ ...i, w: fit ?? s[0] }];
  });
  return reflow(run, items, line);
}

// ---------- where things are ----------
export interface Placed { run: Run; item: Item; index: number; from: number; to: number; depth: number; height: number; footprint: Pt[]; frontMid: Pt }
const at = (r: Run, along: number, out: number): Pt => ({ x: r.start.x + (r.dir.x * along + r.front.x * out) * IN, y: r.start.y + (r.dir.y * along + r.front.y * out) * IN });
/** How deep a piece stands: an appliance by its model (a built-in dishwasher is flush with the run), a cabinet by its run. */
export const depthOf = (it: Item, r?: Run) => { const run = r?.depth ?? BASE_DEPTH, a = it.model ? APPLIANCES[it.model] : undefined; return a ? (a.kind === "dw" ? run : a.d) : run; };
export const heightOf = (it: Item) => (it.model ? APPLIANCES[it.model]?.h ?? BASE_H : BASE_H);
export function place(r: Run): Placed[] {
  let o = 0;
  return r.items.map((item, index) => {
    const from = o, to = o + item.w, d = depthOf(item, r); o = to;
    return { run: r, item, index, from, to, depth: d, height: heightOf(item), footprint: [at(r, from, 0), at(r, to, 0), at(r, to, d), at(r, from, d)], frontMid: at(r, (from + to) / 2, d) };
  });
}
const all = (runs: Run[]) => runs.flatMap(place);
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y) / IN;

/** Wall cabinets that follow the bases: none over the window, a hood and a short cabinet over the range, a short one over the fridge. */
export interface Upper { kind: "wall" | "hood"; from: number; to: number; bottom: number; top: number; depth: number }
export function uppers(r: Run, line: Line): Upper[] {
  if (!r.uppers) return [];
  const out: Upper[] = [], sizes = SIZES[line].wall!;
  for (const p of place(r)) {
    const w = p.to - p.from, k = p.item.kind;
    if (k === "filler" || (r.window && p.to > r.window.from + 0.5 && p.from < r.window.to - 0.5)) continue;
    if (k === "range") { out.push({ kind: "hood", from: p.from, to: p.to, bottom: 60, top: 66, depth: 18 }, { kind: "wall", from: p.from, to: p.to, bottom: 66, top: UPPER_TOP, depth: WALL_DEPTH }); continue; }
    if (k === "fridge") { out.push({ kind: "wall", from: p.from, to: p.to, bottom: 72, top: UPPER_TOP, depth: WALL_DEPTH }); continue; }
    // A wall cabinet of the nearest size that fits over it, centred.
    const fit = sizes.filter(s => s <= w + 1e-6).pop(); if (!fit) continue;
    const pad = (w - fit) / 2;
    out.push({ kind: "wall", from: p.from + pad, to: p.to - pad, bottom: UPPER_BOTTOM, top: UPPER_TOP, depth: WALL_DEPTH });
  }
  return out;
}
/** Counter runs: every stretch that isn't a range or a fridge. */
export function counters(r: Run): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  for (const p of place(r)) {
    if (p.item.kind === "range" || p.item.kind === "fridge") continue;
    const last = out[out.length - 1];
    if (last && near(last.to, p.from)) last.to = p.to; else out.push({ from: p.from, to: p.to });
  }
  // A filler strip on its own beside a tall piece is a panel, not a counter.
  return out.filter(c => c.to - c.from > MAX_FILLER + 1e-6);
}

// ---------- the checks ----------
export type Verdict = "ok" | "tight" | "clash";
export interface Finding { rule: "triangle" | "landing" | "aisle" | "walkway" | "swing" | "dishwasher"; verdict: Verdict; words: string; ids?: string[] }
const find = (runs: Run[], k: Kind) => all(runs).find(p => p.item.kind === k);
const id = (p: Placed) => `${p.run.id}${p.index}`;

/** Sink, range and fridge, centre front to centre front: each leg 4–9 ft, all three 13–26 ft. */
export function workTriangle(runs: Run[]): Finding | undefined {
  const s = find(runs, "sink"), r = find(runs, "range"), f = find(runs, "fridge"); if (!s || !r || !f) return undefined;
  const legs: [string, number][] = [["sink to range", dist(s.frontMid, r.frontMid)], ["range to fridge", dist(r.frontMid, f.frontMid)], ["fridge to sink", dist(f.frontMid, s.frontMid)]];
  const total = legs.reduce((a, [, v]) => a + v, 0), short = legs.filter(([, v]) => v < 48 - 0.5), long = legs.filter(([, v]) => v > 108 + 0.5);
  const said = `The work triangle: ${legs.map(([n, v]) => `${n} ${ftIn(v)}`).join(", ")}; ${ftIn(total)} in all.`;
  if (total > 26 * 12 + 0.5) return { rule: "triangle", verdict: "tight", words: `${said} That's a lot of walking: aim for under 26 ft.`, ids: [id(s), id(r), id(f)] };
  if (total < 13 * 12 - 0.5) return { rule: "triangle", verdict: "tight", words: `${said} Very tight: aim for at least 13 ft so two people don't collide.`, ids: [id(s), id(r), id(f)] };
  if (short.length) return { rule: "triangle", verdict: "tight", words: `${said} ${cap(short.map(([n]) => n).join(" and "))} ${short.length > 1 ? "are" : "is"} under 4 ft: close enough to bump into each other.`, ids: [id(s), id(r), id(f)] };
  if (long.length) return { rule: "triangle", verdict: "tight", words: `${said} ${cap(long.map(([n]) => n).join(" and "))} ${long.length > 1 ? "are" : "is"} over 9 ft: a long walk with a hot pan.`, ids: [id(s), id(r), id(f)] };
  return { rule: "triangle", verdict: "ok", words: `${said} Each leg between 4 and 9 ft: an easy triangle.`, ids: [id(s), id(r), id(f)] };
}

/** Counter either side of something, up to the next tall thing or the end of the run (plus a corner it turns). */
function landing(p: Placed): [number, number] {
  const items = place(p.run), counts = (k: Kind) => k !== "range" && k !== "fridge";
  let left = 0, right = 0, j = p.index - 1, reachedStart = true, reachedEnd = true;
  for (; j >= 0; j--) { if (!counts(items[j].item.kind)) { reachedStart = false; break; } left += items[j].item.w; }
  for (j = p.index + 1; j < items.length; j++) { if (!counts(items[j].item.kind)) { reachedEnd = false; break; } right += items[j].item.w; }
  if (reachedStart) left += p.run.cornerAdd?.start ?? 0;
  if (reachedEnd) right += p.run.cornerAdd?.end ?? 0;
  return [left, right];
}
/** Landing space: sink 24 in one side and 18 the other; range 12 and 15; fridge 15 on the handle side. */
export function landingSpace(runs: Run[]): Finding[] {
  const out: Finding[] = [];
  const pair = (p: Placed, name: string, big: number, small: number) => {
    const [l, r] = landing(p), hi = Math.max(l, r), lo = Math.min(l, r), ok = hi >= big - 0.01 && lo >= small - 0.01;
    out.push({ rule: "landing", verdict: ok ? "ok" : "tight", ids: [id(p)], words: `Beside the ${name}: ${ftIn(l)} of counter on the left, ${ftIn(r)} on the right.${ok ? "" : ` Aim for ${big} in on one side and ${small} on the other.`}` });
  };
  const s = find(runs, "sink"), r = find(runs, "range"), f = find(runs, "fridge");
  if (s) pair(s, "sink", 24, 18);
  if (r) pair(r, "range", 15, 12);
  if (f) {
    const [l, r2] = landing(f), handle = fridgeHinge(f) === "start" ? r2 : l, ok = handle >= 15 - 0.01;
    out.push({ rule: "landing", verdict: ok ? "ok" : "tight", ids: [id(f)], words: `Beside the fridge, on its handle side: ${ftIn(handle)} of counter.${ok ? "" : " Aim for 15 in to put the groceries down."}` });
  }
  return out;
}
/** The fridge's door hinges on the side nearer the end of its run (the wall side), so it opens toward the counter. */
function fridgeHinge(f: Placed): "start" | "end" { return f.from < f.run.length - f.to ? "start" : "end"; }

/** Aisles between runs that face each other: 42 in for one cook, 48 for two; under 36 you can't pass. */
export function aisles(runs: Run[]): Finding[] {
  const out: Finding[] = [];
  for (let a = 0; a < runs.length; a++) for (let b = a + 1; b < runs.length; b++) {
    const A = runs[a], B = runs[b]; if (A.front.x * B.front.x + A.front.y * B.front.y > -0.99) continue;
    let min = Infinity;
    for (const p of place(A)) for (const q of place(B)) {
      // Spans along the runs' shared axis must overlap; the aisle is the gap between their fronts.
      const span = (r: Placed) => { const e = [r.footprint[0], r.footprint[1]].map(v => v.x * A.dir.x + v.y * A.dir.y).sort((u, v) => u - v); return e; };
      const [p0, p1] = span(p), [q0, q1] = span(q); if (Math.min(p1, q1) - Math.max(p0, q0) < 0.05) continue;
      const pf = p.frontMid.x * A.front.x + p.frontMid.y * A.front.y, qf = q.frontMid.x * A.front.x + q.frontMid.y * A.front.y;
      min = Math.min(min, (qf - pf) / IN);
    }
    if (!Number.isFinite(min)) continue;
    min = Math.round(min * 100) / 100;
    const v: Verdict = min < 36 ? "clash" : min < 42 ? "tight" : "ok";
    out.push({ rule: "aisle", verdict: v, words: `Between the ${A.name.toLowerCase()} and the ${B.name.toLowerCase()}: ${ftIn(min)} to work in.${v === "ok" ? min >= 48 ? " Room for two cooks." : " Room for one cook; 48 in for two." : v === "tight" ? " Tight: aim for 42 in, 48 for two cooks." : " Too tight to pass someone: aim for 42 in."}` });
  }
  return out;
}

/** Past the open end of a run (a peninsula) to the room's edge: 36 in to walk by. */
export function walkway(r: Run, room: Pt[]): Finding | undefined {
  const end = at(r, r.length, BASE_DEPTH / 2), d = r.dir;
  let best = Infinity;
  for (let i = 0; i < room.length; i++) {
    const a = room[i], b = room[(i + 1) % room.length], ex = b.x - a.x, ey = b.y - a.y, den = d.x * ey - d.y * ex; if (Math.abs(den) < 1e-9) continue;
    const qx = a.x - end.x, qy = a.y - end.y, t = (qx * ey - qy * ex) / den, u = (qx * d.y - qy * d.x) / den;
    if (t > 1e-6 && u >= -1e-6 && u <= 1 + 1e-6) best = Math.min(best, t);
  }
  if (!Number.isFinite(best)) return undefined;
  const v = best / IN, ok = v >= 36 - 0.01;
  return { rule: "walkway", verdict: ok ? "ok" : v < 30 ? "clash" : "tight", words: `Past the end of the ${r.name.toLowerCase()}: ${ftIn(v)} to walk by.${ok ? "" : " Aim for 36 in."}` };
}

/** The dishwasher's nearest edge within 36 in of the sink. */
export function dishwasherToSink(runs: Run[]): Finding | undefined {
  const s = find(runs, "sink"), d = find(runs, "dw"); if (!s || !d) return undefined;
  let v = Infinity; for (const a of s.footprint) for (const b of d.footprint) v = Math.min(v, dist(a, b));
  const ok = v <= 36 + 0.01;
  return { rule: "dishwasher", verdict: ok ? "ok" : "tight", ids: [id(s), id(d)], words: `The dishwasher is ${ftIn(v)} from the sink.${ok ? "" : " Aim for within 36 in: the hoses and the dripping plates."}` };
}

/** What sweeps out in front of a door, drawer or appliance when it's open: a convex outline in plan. */
export interface Swing { id: string; what: string; kind: "door" | "drawer" | "appliance"; run: string; outline: Pt[] }
const quarter = (hinge: Pt, along: Pt, out: Pt, r: number): Pt[] => {
  const pts: Pt[] = [hinge];
  for (let k = 0; k <= 8; k++) { const a = (k / 8) * (Math.PI / 2), c = Math.cos(a) * r * IN, s = Math.sin(a) * r * IN; pts.push({ x: hinge.x + along.x * c + out.x * s, y: hinge.y + along.y * c + out.y * s }); }
  return pts;
};
export function swings(runs: Run[]): Swing[] {
  const out: Swing[] = [];
  for (const p of all(runs)) {
    const r = p.run, k = p.item.kind, w = p.to - p.from, name = k === "range" || k === "fridge" || k === "dw" ? `the ${WORDS[k]}` : `the ${inch(w)} ${WORDS[k]}`;
    const rect = (from: number, to: number, depth: number): Pt[] => [at(r, from, p.depth), at(r, to, p.depth), at(r, to, p.depth + depth), at(r, from, p.depth + depth)];
    const neg = { x: -r.dir.x, y: -r.dir.y };
    if (k === "range" || k === "dw") out.push({ id: id(p), what: `${name} door`, kind: "appliance", run: r.id, outline: rect(p.from, p.to, APPLIANCES[p.item.model!]?.door ?? 21) });
    else if (k === "fridge") { const s = fridgeHinge(p) === "start"; out.push({ id: id(p), what: `${name} door`, kind: "appliance", run: r.id, outline: quarter(at(r, s ? p.from : p.to, p.depth), s ? r.dir : neg, r.front, APPLIANCES[p.item.model!]?.door ?? w) }); }
    else if (k === "drawers") out.push({ id: id(p), what: `${name} drawers`, kind: "drawer", run: r.id, outline: rect(p.from, p.to, 20) });
    else if (k === "base" || k === "sink") {
      // Doors over 24 in come as a pair, each hinged at its outside edge.
      if (w > 24) { out.push({ id: id(p), what: `${name} doors`, kind: "door", run: r.id, outline: quarter(at(r, p.from, p.depth), r.dir, r.front, w / 2) }, { id: id(p), what: `${name} doors`, kind: "door", run: r.id, outline: quarter(at(r, p.to, p.depth), neg, r.front, w / 2) }); }
      else { const hingeEnd = p.from < r.length - p.to; out.push({ id: id(p), what: `${name} door`, kind: "door", run: r.id, outline: quarter(at(r, hingeEnd ? p.from : p.to, p.depth), hingeEnd ? r.dir : neg, r.front, w) }); }
    } else if (k === "blind") { const ex = Math.max(0, w - BASE_DEPTH); if (ex > 1) out.push({ id: id(p), what: `${name} door`, kind: "door", run: r.id, outline: quarter(at(r, p.to, p.depth), neg, r.front, ex) }); }
  }
  return out;
}
/** Two convex outlines overlap (separating axis), by more than a hair. */
export function overlaps(a: Pt[], b: Pt[], hair = 0.005): boolean {
  for (const poly of [a, b]) for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], nx = -(q.y - p.y), ny = q.x - p.x, L = Math.hypot(nx, ny); if (L < 1e-9) continue;
    const pa = a.map(v => (v.x * nx + v.y * ny) / L), pb = b.map(v => (v.x * nx + v.y * ny) / L);
    if (Math.max(...pa) - hair <= Math.min(...pb) || Math.max(...pb) - hair <= Math.min(...pa)) return false;
  }
  return true;
}
/** Swings that hit each other: anything with an appliance door or a drawer, across runs. Two cabinet doors you open one at a time, so they pass. */
export function swingClashes(runs: Run[]): Finding[] {
  const s = swings(runs), out: Finding[] = [], seen = new Set<string>();
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
    const a = s[i], b = s[j]; if (a.run === b.run || (a.kind === "door" && b.kind === "door")) continue;
    const key = [a.id, b.id].sort().join("|"); if (seen.has(key) || !overlaps(a.outline, b.outline)) continue; seen.add(key);
    out.push({ rule: "swing", verdict: "clash", ids: [a.id, b.id], words: `${cap(a.what)} and ${b.what} hit each other when both are open.` });
  }
  return out;
}

/** Everything, worst first. */
export function checkKitchen(runs: Run[], room?: Pt[]): Finding[] {
  const order: Record<Verdict, number> = { clash: 0, tight: 1, ok: 2 };
  const open = runs.filter(r => r.overhangBack);
  const list = [workTriangle(runs), ...landingSpace(runs), dishwasherToSink(runs), ...aisles(runs), ...(room ? open.map(r => walkway(r, room)) : []), ...swingClashes(runs)].filter((f): f is Finding => !!f);
  return list.sort((a, b) => order[a.verdict] - order[b.verdict]);
}

// ---------- price ----------
/** Ballpark dollars for one item, one upper or one length of counter. */
export function itemPrice(it: Item, line: Line): number {
  if (it.model) return APPLIANCES[it.model]?.price ?? 0;
  return Math.round((PER_INCH[line][it.kind] ?? 10) * it.w);
}
export const upperPrice = (u: Upper, line: Line) => (u.kind === "hood" ? HOOD_PRICE : Math.round((PER_INCH[line].wall ?? 10) * (u.to - u.from) * ((u.top - u.bottom) / 30)));
export const counterPrice = (inches: number, line: Line) => Math.round((PER_INCH[line].counter ?? 3.5) * inches);

// ---------- elevations ----------
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
/**
 * One run as she'd see it standing in front of it: floor to ceiling, bases with their toe kick, doors and drawers,
 * the counter, the window, the uppers and the hood, and the widths along the bottom. Drawn from what's in the model.
 * A wall cabinet that runs on past the base run (the measured U-NE runs to the corner cabinet, over the range wall's
 * blind corner) widens the drawing to take it, with the wall behind it and a dashed line where the bases end.
 */
export function elevationSvg(r: Run, ups: Upper[], opts: { highlight?: number; width?: number } = {}): string {
  // Facing the run, her right is the facing direction turned clockwise. If that's against the run, draw it mirrored.
  const facing = { x: -r.front.x, y: -r.front.y }, right = { x: facing.y, y: -facing.x }, flip = right.x * r.dir.x + right.y * r.dir.y < 0;
  const L = r.length, pad = 6, H = CEILING + 16;
  const lo = Math.min(0, ...ups.map(u => u.from)), hi = Math.max(L, ...ups.map(u => u.to)), W = hi - lo + pad * 2;
  const X = (v: number) => (pad + (flip ? hi - v : v - lo)).toFixed(2), Y = (h: number) => (CEILING + 2 - h).toFixed(2);
  const box = (a: number, b: number, lo: number, hi: number, cls: string, extra = "") => { const x0 = Math.min(Number(X(a)), Number(X(b))), w = Math.abs(b - a); return `<rect x="${x0.toFixed(2)}" y="${Y(hi)}" width="${w.toFixed(2)}" height="${(hi - lo).toFixed(2)}" class="${cls}"${extra}/>`; };
  const hline = (a: number, b: number, h: number, cls: string) => `<line x1="${X(a)}" y1="${Y(h)}" x2="${X(b)}" y2="${Y(h)}" class="${cls}"/>`;
  const vline = (v: number, lo: number, hi: number, cls: string) => `<line x1="${X(v)}" y1="${Y(lo)}" x2="${X(v)}" y2="${Y(hi)}" class="${cls}"/>`;
  let s = `<svg viewBox="0 0 ${W.toFixed(1)} ${H}" xmlns="http://www.w3.org/2000/svg" class="elev"${opts.width ? ` width="${opts.width}"` : ""}>`;
  if (!r.overhangBack) s += box(lo, hi, 0, CEILING, "wallface"); // a peninsula has no wall behind it
  for (const end of [lo < -1e-6 ? 0 : undefined, hi > L + 1e-6 ? L : undefined]) if (end !== undefined) s += `<line x1="${X(end)}" y1="${Y(0)}" x2="${X(end)}" y2="${Y(CEILING)}" class="runend" stroke="#8a8172" stroke-width=".35" stroke-dasharray="2 1.5"/>`;
  if (r.window) s += box(r.window.from, r.window.to, r.window.sill, r.window.head, "win") + vline((r.window.from + r.window.to) / 2, r.window.sill, r.window.head, "mull");
  for (const c of counters(r)) s += box(c.from, c.to, BASE_H, BASE_H + COUNTER_T, "counter");
  for (const p of place(r)) {
    const k = p.item.kind, a = p.from, b = p.to, w = b - a, on = opts.highlight === p.index ? " on" : "";
    const title = `<title>${esc(k === "range" || k === "fridge" || k === "dw" ? APPLIANCES[p.item.model!]?.name ?? WORDS[k] : `${inch(w)} ${WORDS[k]}`)}</title>`;
    s += `<g class="item ${k}${on}" data-i="${p.index}">${title}`;
    if (k === "filler") s += box(a, b, TOE_H, BASE_H, "carcass");
    else if (k === "range") { const h = heightOf(p.item); s += box(a, b, 0, h, "appliance") + box(a + 2, b - 2, 4, h - 10, "oven") + box(a + 4, b - 4, 10, h - 14, "glass") + hline(a, b, h - 4, "knobs"); }
    else if (k === "fridge") { const h = heightOf(p.item); s += box(a + 0.25, b - 0.25, 0, h, "appliance") + hline(a + 0.25, b - 0.25, h - 20, "seam") + vline(fridgeHinge(p) === "start" ? b - 3 : a + 3, h - 18, h - 6, "pull") + vline(fridgeHinge(p) === "start" ? b - 3 : a + 3, h - 40, h - 24, "pull"); }
    else if (k === "dw") s += box(a, b, 0, TOE_H, "toe") + box(a, b, TOE_H, BASE_H, "appliance") + hline(a + 2, b - 2, BASE_H - 3, "pull");
    else {
      s += box(a, b, 0, TOE_H, "toe") + box(a, b, TOE_H, BASE_H, "carcass");
      if (k === "drawers") for (const h of [TOE_H + 7.5, TOE_H + 15, TOE_H + 22.5]) s += hline(a + 0.75, b - 0.75, h, "split");
      else if (k === "sink" || k === "base") { s += hline(a + 0.75, b - 0.75, BASE_H - 6, "split"); if (w > 24) s += vline((a + b) / 2, TOE_H + 0.75, BASE_H - 6, "split"); }
      else if (k === "blind" || k === "corner") s += box(a, b, TOE_H, BASE_H, "blindpanel");
    }
    s += `</g>`;
  }
  for (const u of ups) s += u.kind === "hood" ? box(u.from, u.to, u.bottom, u.top, "hood") : box(u.from, u.to, u.bottom, u.top, "upper") + ((u.to - u.from) > 24 ? vline((u.from + u.to) / 2, u.bottom + 0.75, u.top - 0.75, "split") : "");
  if (r.window) s += box(r.window.from - 1, r.window.to + 1, r.window.head, r.window.head + 1.5, "trim");
  // The widths along the bottom.
  const tick = (v: number) => `<line x1="${X(v)}" y1="${(CEILING + 4).toFixed(1)}" x2="${X(v)}" y2="${(CEILING + 8).toFixed(1)}" class="dim"/>`;
  s += `<line x1="${X(0)}" y1="${CEILING + 6}" x2="${X(L)}" y2="${CEILING + 6}" class="dim"/>` + tick(0);
  for (const p of place(r)) { s += tick(p.to); const w = p.to - p.from; if (w >= 5) s += `<text x="${X((p.from + p.to) / 2)}" y="${CEILING + 13}" class="dimt">${esc(inch(w).replace(" in", "″"))}</text>`; }
  return s + `</svg>`;
}
