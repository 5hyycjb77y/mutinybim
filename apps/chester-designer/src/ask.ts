// Ask the house. Her words go to a Worker with a short summary of the house (rooms, sizes, pieces, finishes, the
// walls between rooms). Claude answers with up to three options, each a list of this app's own actions: move, turn,
// place, finish, remove. The Worker never edits anything. Here, in her browser, every option runs on a copy of the
// house through house.ts apply(), so Mutiny checks it before she sees it; an option the house refuses is shown with
// the refusal in plain words. The summary never carries the town, coordinates, owner or a listing (`privacyScrub`).
import type { ModelState } from "@permitzip/bim-kernel";
import { House, inside, partTypeFor, type Point } from "./house";
import { fitPiece } from "./fit";
import { plain, nameFurniture, cm, ftin } from "./words";
import { WALLS, FLOORS, PIECES, roomWallFaces, roomSlab, type Swatch } from "./finishes";
import { PRESETS } from "./presets";
import { roughPrice, type Rough } from "./rough-price";

export type Action =
  | { do: "move"; piece: string; x: number; y: number }
  | { do: "turn"; piece: string; turn: number }
  | { do: "place"; kind: string; room: string; x?: number | null; y?: number | null; turn?: number | null }
  | { do: "finish"; target: "walls" | "floor" | "piece"; room?: string | null; piece?: string | null; swatch: string }
  | { do: "remove"; piece: string };
export interface Option { pitch: string; actions: Action[] }
export interface Answer { reply?: string; options: Option[] }

export interface Summary {
  units: string;
  rooms: { name: string; sqft: number; size: string; box: [number, number, number, number]; windows: number; doors: number; walls?: string; floor?: string }[];
  between: { rooms: [string, string]; length_m: number; doors: number }[];
  pieces: { name: string; room: string; x: number; y: number; turn: number; size_cm: [number, number] }[];
  kinds: string[];
  swatches: { walls: string[]; floors: string[]; pieces: string[] };
  worth_a_look: string[];
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const low = (s: string) => s.trim().toLowerCase();
const swatchName = (list: Swatch[], id: unknown) => list.find(s => s.id === id)?.name;

// ---------- the summary ----------

/** The rooms either side of a wall, probed a little way out from its middle, the viewer's own side rule. */
function sides(house: House, w: { from: Point; to: Point; thickness: number }) {
  const dx = w.to.x - w.from.x, dy = w.to.y - w.from.y, len = Math.hypot(dx, dy); if (len < 0.3) return [];
  const nx = -dy / len, ny = dx / len, probe = Math.max(w.thickness * 0.75, 0.3), rooms = house.rooms();
  const out = new Set<string>();
  for (const t of [0.25, 0.5, 0.75]) for (const s of [1, -1]) {
    const p = { x: w.from.x + dx * t + nx * probe * s, y: w.from.y + dy * t + ny * probe * s };
    const r = rooms.find(r => inside(p, r.outline)); if (r) out.add(r.name);
  }
  return [...out];
}

/** What the Worker gets: only what a designer would sketch. Metres on the plan, names in her words. */
export function summarize(house: House): Summary {
  nameFurniture(house);
  const walls = house.walls(), openings = house.openings(), rooms = house.rooms().filter(r => r.area > 1);
  const wallRooms = new Map(walls.map(w => [w.id, sides(house, w)]));
  const between = new Map<string, { rooms: [string, string]; length_m: number; doors: number }>();
  for (const w of walls) {
    const rs = wallRooms.get(w.id)!; if (rs.length !== 2) continue;
    const pair = [...rs].sort() as [string, string], key = pair.join("|");
    const b = between.get(key) ?? { rooms: pair, length_m: 0, doors: 0 };
    b.length_m += Math.hypot(w.to.x - w.from.x, w.to.y - w.from.y);
    b.doors += openings.filter(o => o.wallId === w.id && o.kind === "door").length;
    between.set(key, b);
  }
  return privacyScrub({
    units: "Plan x and y in metres (x east, y north); turn in degrees; a piece's front faces +x at turn 0.",
    rooms: rooms.map(r => {
      const xs = r.outline.map(p => p.x), ys = r.outline.map(p => p.y), w = Math.max(...xs) - Math.min(...xs), d = Math.max(...ys) - Math.min(...ys);
      const around = walls.filter(w => wallRooms.get(w.id)!.includes(r.name)).map(w => w.id);
      const faces = roomWallFaces(house, r.id), slab = roomSlab(house, r.id);
      const wall = swatchName(WALLS(), house.el(faces[0]?.id)?.values?.[faces[0]?.key]), floor = slab && swatchName(FLOORS(), house.el(slab.id)?.values?.["material.top_id"]);
      return {
        name: r.name, sqft: Math.round(r.area * 10.7639), size: `${ftin(w)} × ${ftin(d)}`, box: [r2(Math.min(...xs)), r2(Math.min(...ys)), r2(Math.max(...xs)), r2(Math.max(...ys))] as [number, number, number, number],
        windows: openings.filter(o => o.kind === "window" && around.includes(o.wallId)).length, doors: openings.filter(o => o.kind === "door" && around.includes(o.wallId)).length,
        ...(wall ? { walls: wall } : {}), ...(floor ? { floor } : {}),
      };
    }),
    between: [...between.values()].map(b => ({ ...b, length_m: r2(b.length_m) })),
    pieces: house.furniture().map(p => {
      const xs = p.footprint.map(q => q.x), ys = p.footprint.map(q => q.y), a = Math.max(...xs) - Math.min(...xs), b = Math.max(...ys) - Math.min(...ys);
      return { name: p.name, room: house.roomAt(p.at)?.name ?? "outside", x: r2(p.at.x), y: r2(p.at.y), turn: Math.round(p.turn), size_cm: [Math.round(Math.max(a, b) * 100), Math.round(Math.min(a, b) * 100)] as [number, number] };
    }),
    kinds: Object.keys(PRESETS),
    swatches: { walls: WALLS().map(s => s.name), floors: FLOORS().map(s => s.name), pieces: PIECES().map(s => s.name) },
    worth_a_look: house.check().map(p => plain(house, p.message)),
  }, siteSecrets(house.raw));
}

// ---------- privacy ----------

/** The site's place name, its parts and its coordinates, read from the model itself (the hosted build has already
 * deleted them; a house opened from her own file might still carry them). */
export function siteSecrets(state: ModelState): string[] {
  const site = (Object.values(state.elements) as any[]).find(e => e?.kind === "site"), loc = site?.location ?? {}, out: string[] = [];
  if (typeof loc.label === "string") { out.push(loc.label); for (const part of loc.label.split(/[,/]/).map((s: string) => s.trim())) if (part.length > 3) out.push(part); }
  for (const k of ["latitudeDeg", "longitudeDeg"]) if (typeof loc[k] === "number") out.push(loc[k].toFixed(2), Math.abs(loc[k]).toFixed(2), String(loc[k]));
  return out;
}

const PRIVATE_KEY = /lat|lon|coord|owner|address|listing|label|realt[o]r|mls|site|photo|image|url|link/i;
const PRIVATE_TEXT = /https?:\/\/|www\.|data:image\/|\b(realt[o]r|zill[o]w|mls[-# ]?\d|listing)\b|@[\w-]+\.\w/i;
/** Deletes any key that could hold the place, the owner or a listing, and blanks any string holding a link, an
 * email, or one of the site's values. Applied to every summary before it leaves the browser. */
export function privacyScrub<T>(value: T, secrets: string[] = []): T {
  const words = secrets.filter(s => s && s.length > 1);
  const clean = (v: any, key = ""): any => {
    if (typeof v === "string") return PRIVATE_TEXT.test(v) || words.some(s => v.includes(s)) ? (key === "name" ? "a room" : "") : v;
    if (typeof v === "number") return words.includes(String(v)) || words.includes(v.toFixed(2)) ? 0 : v;
    if (Array.isArray(v)) return v.map(x => clean(x, key));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([k]) => !PRIVATE_KEY.test(k)).map(([k, x]) => [k, clean(x, k)]));
    return v;
  };
  return clean(value);
}

// ---------- reading the answer ----------

const VERBS = new Set(["move", "turn", "place", "finish", "remove"]);
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown, max = 80) => typeof v === "string" && v.trim().length > 0 && v.length <= max;
/** Why an action can't even be tried, in her words; null when its shape is right. */
function badAction(a: any): string | null {
  if (!a || typeof a !== "object" || !VERBS.has(a.do)) return "The house suggested a step it can't take.";
  if ((a.do === "move" || a.do === "turn" || a.do === "remove") && !str(a.piece)) return "The house didn't say which piece.";
  if (a.do === "move" && !(num(a.x) && num(a.y))) return `The house didn't say where the ${a.piece} goes.`;
  if (a.do === "turn" && !num(a.turn)) return `The house didn't say which way the ${a.piece} turns.`;
  if (a.do === "place" && !(str(a.kind) && str(a.room))) return "The house didn't say what to put where.";
  if (a.do === "finish" && !(str(a.swatch) && ["walls", "floor", "piece"].includes(a.target))) return "The house didn't say which finish.";
  return null;
}
/** The Worker's (or the mock's) JSON, cut to at most three options of at most twelve steps, every step checked for
 * shape. A step with the wrong shape doesn't vanish: the option carries it and is refused in words. */
export function readAnswer(json: any): Answer & { shapeErrors: Map<number, string> } {
  const shapeErrors = new Map<number, string>();
  const options: Option[] = (Array.isArray(json?.options) ? json.options : []).slice(0, 3).map((o: any, i: number) => {
    const actions = (Array.isArray(o?.actions) ? o.actions : []).slice(0, 12);
    const bad = actions.map(badAction).find((x: string | null) => x);
    if (bad) shapeErrors.set(i, bad); else if (!actions.length) shapeErrors.set(i, "That option had nothing to do.");
    return { pitch: typeof o?.pitch === "string" ? o.pitch.slice(0, 160) : "An idea", actions };
  });
  return { reply: typeof json?.reply === "string" ? json.reply.slice(0, 400) : undefined, options, shapeErrors };
}

// ---------- trying an option ----------

export interface Tried {
  option: Option;
  ok: boolean;
  /** The house with the option in it, checked. Only when ok. */
  state?: ModelState;
  changed: string[];
  /** Problems the option makes that the house didn't have, in plain words ("anything still worth a look"). */
  problems: string[];
  refused?: string;
  /** The room to walk into: where most of the change is. */
  room?: string;
  /** Where to look when she walks in: the newest piece, or the last one moved. */
  focus?: Point;
  price?: Rough;
}

const pieceOf = (h: House, name: string) => { const n = low(name).replace(/^the /, ""); return h.furniture().find(p => low(p.name) === n || low(p.mark ?? "") === n); };
const roomOf = (h: House, name: string) => h.rooms().find(r => low(r.name) === low(name));
const swatchOf = (list: Swatch[], name: string) => list.find(s => low(s.name) === low(name) || s.id === name);

/** Run one option on a copy of her house, step by step, each step through house.ts apply() and Mutiny's check. */
export async function tryOption(house: House, option: Option, shapeError?: string): Promise<Tried> {
  const scratch = new House(JSON.parse(JSON.stringify(house.raw))); nameFurniture(scratch);
  const changed: string[] = [], rooms = new Map<string, number>(), placed: string[] = [];
  let focus: Point | undefined, focusFromPlace = false;
  const no = (why: string): Tried => ({ option, ok: false, changed, problems: [], refused: why });
  const said = (r: { ok: boolean; error?: string; problems?: { message: string }[] }) => r.ok ? null : r.problems?.length ? r.problems.map(p => plain(scratch, p.message)).join(" ") : plain(scratch, r.error ?? "The house said no.");
  const at = (room?: string, weight = 1) => { if (room) rooms.set(room, (rooms.get(room) ?? 0) + weight); };
  if (shapeError) return no(shapeError);
  for (const a of option.actions) {
    if (a.do === "move" || a.do === "turn" || a.do === "remove") {
      const p = pieceOf(scratch, a.piece); if (!p) return no(`There's no ${a.piece} in the house.`);
      const name = p.name;
      if (a.do === "remove") { const r = scratch.remove(p.id); const w = said(r); if (w) return no(w); changed.push(`Took out the ${name}.`); at(scratch.roomAt(p.at)?.name ?? house.roomAt(p.at)?.name); continue; }
      const to = a.do === "move" ? { x: a.x, y: a.y } : { turn: ((Math.round(a.turn) % 360) + 360) % 360 };
      const r = scratch.apply(scratch.moveCommands(p.id, to), `${a.do} ${name}`, [p.id]); const w = said(r); if (w) return no(w);
      const after = scratch.find(p.id)!;
      if (a.do === "move") { const d = Math.hypot(after.at.x - p.at.x, after.at.y - p.at.y); changed.push(`Moved the ${name} ${cm(d)} (${ftin(d)})${scratch.roomAt(after.at) && scratch.roomAt(after.at)?.name !== scratch.roomAt(p.at)?.name ? ` into the ${low(scratch.roomAt(after.at)!.name)}` : ""}.`); }
      else changed.push(`Turned the ${name} a ${({ 90: "quarter", 180: "half", 270: "quarter" } as Record<number, string>)[Math.abs(after.turn - p.turn) % 360] ?? `${Math.round(Math.abs(after.turn - p.turn))}°`} turn.`);
      at(scratch.roomAt(after.at)?.name); if (!focusFromPlace) focus = after.at;
    } else if (a.do === "place") {
      const kind = Object.keys(PRESETS).find(k => low(k) === low(a.kind)); if (!kind) return no(`The house doesn't know how to make a ${low(a.kind)} yet.`);
      const room = roomOf(scratch, a.room); if (!room) return no(`There's no room called ${a.room}.`);
      const pr = PRESETS[kind], def = partTypeFor(kind, pr.shape, pr.across, pr.deep, pr.height, pr.front, pr.sitAround);
      let spot: { at: Point; turn: number } | undefined;
      if (num(a.x) && num(a.y)) spot = { at: { x: a.x!, y: a.y! }, turn: num(a.turn) ? a.turn! : 0 };
      else { const fit = await fitPiece(scratch, def, room.name, [pr.deep, pr.across], { prefer: pr.prefer }); if (!fit.best) return no(`${/^[aeiou]/i.test(kind) ? "An" : "A"} ${low(kind)} doesn't fit anywhere in the ${low(room.name)}: ${fit.tried.toLocaleString()} tries, none clear.`); spot = fit.best; }
      const r = scratch.place(def, spot.at, spot.turn); const w = said(r); if (w) return no(w);
      nameFurniture(scratch); if (r.id) placed.push(kind); focus = spot.at; focusFromPlace = true;
      changed.push(`Put ${/^[aeiou]/i.test(kind) ? "an" : "a"} ${low(kind)} in the ${low(room.name)}${num(a.x) ? "" : " (the house found the spot: every spot tried, the best kept)"}.`); at(room.name, 2); // walk her to the new piece
    } else if (a.do === "finish") {
      if (a.target === "piece") {
        const p = pieceOf(scratch, a.piece ?? ""); if (!p) return no(`There's no ${a.piece ?? "piece"} in the house.`);
        const s = swatchOf(PIECES(), a.swatch); if (!s) return no(`The house has no ${low(a.swatch)} for pieces yet.`);
        const r = scratch.setValues([p.id], { "material.id": s.id }, `${p.name} ${s.name}`);
        // Some pieces' kind takes no finish in the kernel yet (DESIGNER-ASKS): say so, not the kernel's words.
        if (!r.ok && /isn't a parameter/.test(r.error ?? "")) return no(`The ${p.name} can't take a new finish yet.`);
        const w = said(r); if (w) return no(w);
        changed.push(`The ${p.name} in ${low(s.name)}.`); at(scratch.roomAt(p.at)?.name); continue;
      }
      const room = roomOf(scratch, a.room ?? ""); if (!room) return no(`There's no room called ${a.room ?? "that"}.`);
      if (a.target === "walls") {
        const s = swatchOf(WALLS(), a.swatch); if (!s) return no(`The house has no ${low(a.swatch)} for walls yet.`);
        const faces = roomWallFaces(scratch, room.id), groups = new Map<string, string[]>();
        for (const f of faces) groups.set(f.key, [...(groups.get(f.key) ?? []), f.id]);
        const w = said(scratch.apply([...groups].map(([key, ids]) => ({ type: "set_element_values", elementIds: ids, values: { [key]: s.id } })), `walls ${s.name}`, faces.map(f => f.id), { allowNew: true })); if (w) return no(w);
        changed.push(`Walls in the ${low(room.name)}: ${low(s.name)}.`);
      } else {
        const s = swatchOf(FLOORS(), a.swatch); if (!s) return no(`The house has no ${low(a.swatch)} for floors yet.`);
        const slab = roomSlab(scratch, room.id); if (!slab) return no(`There's no floor under the ${low(room.name)} to finish.`);
        const w = said(scratch.setValues([slab.id], { "material.top_id": s.id }, `floor ${s.name}`)); if (w) return no(w);
        changed.push(`Floor in the ${low(room.name)}: ${low(s.name)}${slab.shared ? " (the floor is shared with other rooms)" : ""}.`);
      }
      at(room.name);
    }
  }
  const before = new Set(house.check().map(p => p.message));
  const problems = scratch.check().filter(p => !before.has(p.message)).map(p => plain(scratch, p.message));
  const room = [...rooms].sort((a, b) => b[1] - a[1])[0]?.[0];
  return { option, ok: true, state: scratch.raw, changed, problems, room, focus, price: roughPrice(house, scratch, option.actions) };
}

// ---------- asking ----------

/** POST her words and the summary to the Worker, or answer from the fixture when built with `--ask mock`. */
export async function ask(url: string, request: string, summary: Summary): Promise<Answer & { shapeErrors: Map<number, string> }> {
  if (url === "mock") { const { mockAnswer } = await import("./ask-mock"); await new Promise(r => setTimeout(r, 700)); return readAnswer(mockAnswer(summary, request)); }
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ request: request.slice(0, 1000), house: summary }) });
  const j = await r.json().catch(() => ({ error: "The house couldn't answer just now." }));
  if (!r.ok || j.error) throw new Error(j.error ?? "The house couldn't answer just now.");
  return readAnswer(j);
}
