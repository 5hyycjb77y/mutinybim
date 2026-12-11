// The house underneath: MutinyBIM's kernel running in her browser. Every edit is a real kernel command, every edit is
// checked with Mutiny's own clash report before it lands, and the app only ever speaks metres, degrees and plain words.
// Ported from the import-mutiny kit (apps/import-mutiny/src/mutiny.ts) onto main.
import { executeCommand as kernelExecute, partClearances, partFootprint, partGeometryReady, previewRoomFromWalls, setPartMeshProvider, withUpgradePolicy, type ModelState } from "@permitzip/bim-kernel";
import { loadManifoldEngine, MeshCache } from "@permitzip/bim-geometry";
import { evaluateClashReport, parts, units } from "@permitzip/bim-script";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";

export type Point = { x: number; y: number };
export interface Room { id: string; name: string; outline: Point[]; area: number; centre: Point }
export interface Wall { id: string; from: Point; to: Point; thickness: number; height: number }
export interface Opening { id: string; kind: "door" | "window"; at: Point; width: number; wallId: string }
export interface Piece { id: string; mark?: string; name: string; type: string; at: Point; turn: number; footprint: Point[]; clearances: { name: string; outline: Point[] }[] }
export interface Problem { severity: "error" | "warning" | "info"; message: string; ids: string[] }
export interface Result { ok: boolean; error?: string; id?: string; problems?: Problem[] }

const M = (mm: number) => mm / 1000;
const pt = (p: { x: number; y: number }): Point => ({ x: M(p.x), y: M(p.y) });
const area = (ring: Point[]) => Math.abs(ring.reduce((a, p, i) => { const q = ring[(i + 1) % ring.length]; return a + p.x * q.y - q.x * p.y; }, 0) / 2);
const centre = (ring: Point[]): Point => ({ x: ring.reduce((a, p) => a + p.x, 0) / ring.length, y: ring.reduce((a, p) => a + p.y, 0) / ring.length });
export const inside = (p: Point, ring: Point[]) => { let k = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) k = !k; } return k; };
// Her copy is its own model server: nothing older to stay readable for, so every stored feature is on.
const executeCommand: typeof kernelExecute = (model, command) => withUpgradePolicy(() => true, () => kernelExecute(model, command));
const CHECKS = { types: ["hard", "clearance", "placement", "dedicated_space"], detail: "full", maxFindings: 100 } as const;

let ready: Promise<void> | null = null;
/** The add-ons (materials, clash rules) and the solid geometry engine, once per tab. */
export function boot(): Promise<void> {
  ready ??= (async () => {
    installFirstPartyAddOns();
    if (!partGeometryReady()) setPartMeshProvider(new MeshCache(await loadManifoldEngine()));
  })();
  return ready;
}

export class House {
  private state: ModelState;
  private past: ModelState[] = [];
  private future: ModelState[] = [];
  private listeners = new Set<(why: string) => void>();
  /** Names a person would use: marks and part ids to "the sofa". */
  names = new Map<string, string>();

  constructor(state: ModelState) {
    const s = state as Partial<ModelState>;
    if (!s || typeof s !== "object" || !s.elements || !Array.isArray(s.connections)) throw new Error("That file isn't a house from this app.");
    this.state = state;
  }

  get raw(): ModelState { return this.state; }
  private els() { return Object.values(this.state.elements) as any[]; }
  el(id: string): any { return this.state.elements[id]; }

  rooms(): Room[] {
    return this.els().filter(e => (e.kind === "space" && e.bounds?.outline) || (e.kind === "room" && e.outline)).map(e => {
      const outline = ((e.bounds?.outline ?? e.outline) as any[]).map(pt);
      return { id: e.id, name: e.name, outline, area: area(outline), centre: centre(outline) };
    });
  }
  walls(): Wall[] { return this.els().filter(e => e.kind === "wall").map(e => ({ id: e.id, from: pt(e.start), to: pt(e.end), thickness: M(e.thickness), height: M(e.height) })); }
  openings(): Opening[] { return this.els().filter(e => e.kind === "opening").map(e => ({ id: e.id, kind: e.openingType === "window" ? "window" : "door", at: pt(e.position), width: M(e.width), wallId: e.hostId })); }
  slabs(): any[] { return this.els().filter(e => e.kind === "slab"); }

  furniture(): Piece[] {
    return this.els().filter(e => e.kind === "part").map(part => {
      const type = this.state.elements[part.typeId] as any, def = type?.definition ?? {};
      return {
        id: part.id, mark: part.mark, name: this.nameOf(part.id), type: def.typeName ?? "",
        at: pt(part.position), turn: part.rotationDeg ?? 0,
        footprint: type ? partFootprint(type, part).map(pt) : [],
        clearances: partClearances(this.state, part).map(z => ({ name: z.name ?? z.id, outline: z.corners.map(pt) })),
      };
    });
  }
  nameOf(id: string): string {
    const e = this.el(id); if (!e) return "something";
    if (this.names.has(id)) return this.names.get(id)!;
    if (e.kind === "part") { const d = (this.el(e.typeId) as any)?.definition; return (d?.familyName ?? "piece").toLowerCase(); }
    if (e.kind === "wall") return "a wall";
    if (e.kind === "opening") return e.openingType === "window" ? "a window" : "a door";
    if (e.kind === "space") return e.name;
    return "the house";
  }
  find(id: string): Piece | undefined { return this.furniture().find(p => p.id === id || p.mark === id); }
  roomAt(p: Point): Room | undefined { return this.rooms().find(r => inside(p, r.outline)); }

  /** Mutiny's clash report: hard clashes, clearances, placement and dedicated spaces. */
  check(state: ModelState = this.state, ids?: string[]): Problem[] {
    const report = evaluateClashReport(state, { ...CHECKS, ...(ids ? { ids } : {}) } as any) as any, seen = new Map<string, Problem>();
    for (const f of report.findings ?? []) {
      const had = seen.get(f.message);
      if (had) { for (const id of f.elementIds ?? []) if (!had.ids.includes(id)) had.ids.push(id); continue; }
      seen.set(f.message, { severity: f.severity, message: f.message, ids: [...(f.elementIds ?? [])] });
    }
    return [...seen.values()].filter(p => p.severity !== "info");
  }

  /**
   * Try commands on a copy, run Mutiny's check, and only then land them. Refused if the kernel says no, or if the change
   * makes a new problem that touches what she moved ("the sofa would sit in the doorway"). `force` lands it anyway.
   */
  /** Run kernel commands on a state without landing them: the next state, or the kernel's refusal. */
  run(commands: object[], from: ModelState = this.state): { state: ModelState } | { error: string } {
    let next = from;
    for (const c of commands) {
      const r = executeCommand(next, c as any);
      if (!r.ok) return { error: r.error.message };
      next = r.model;
    }
    return { state: next };
  }

  apply(commands: object[], why: string, touched: string[] = [], opts: { force?: boolean; allowNew?: boolean } = {}): Result {
    const ran = this.run(commands);
    if ("error" in ran) return { ok: false, error: ran.error };
    const next = ran.state;
    if (next === this.state) return { ok: true };
    const before = new Set(this.check().map(p => p.message)), after = this.check(next);
    const fresh = after.filter(p => !before.has(p.message) && (touched.length === 0 || p.ids.some(id => touched.includes(id))));
    if (fresh.length && !opts.force && !opts.allowNew) return { ok: false, problems: fresh };
    this.commit(next, why);
    return { ok: true, problems: fresh };
  }

  /** Where a move would put a piece, as kernel commands (a turn, then a slide). */
  moveCommands(id: string, to: { x?: number; y?: number; turn?: number }, from: ModelState = this.state): object[] {
    const part = (from.elements as any)[id]; if (!part) return [];
    const out: object[] = [];
    if (to.turn !== undefined && Math.abs(to.turn - (part.rotationDeg ?? 0)) > 1e-9) out.push({ type: "rotate_elements", ids: [id], angleDeg: to.turn - (part.rotationDeg ?? 0) });
    // A rotation turns about the part's own origin, so the position stays put: the slide is from where it is now.
    const dx = to.x === undefined ? 0 : to.x * 1000 - part.position.x, dy = to.y === undefined ? 0 : to.y * 1000 - part.position.y;
    if (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6) out.push({ type: "move_elements", ids: [id], delta: { x: dx, y: dy } });
    return out;
  }

  /** A piece made from a few numbers (see piece.ts), placed as a real Mutiny part. */
  place(def: any, at: Point, turn = 0, mark?: string): Result {
    const level = this.els().find(e => e.kind === "level");
    if (!level) return { ok: false, error: "This house has no floor to put things on." };
    const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "piece";
    let n = 1, partId: string;
    do partId = `part-${slug(mark ?? def.familyName ?? "piece")}-${n++}`; while (this.state.elements[partId]);
    const key = JSON.stringify(def), same = this.els().find(e => e.kind === "part_type" && JSON.stringify(e.definition) === key);
    const typing = same ? { typeId: same.id } : { typeId: `type-${partId.slice(5)}`, partType: def };
    const r = this.apply([{ type: "place_part", partId, ...typing, levelId: level.id, position: { x: at.x * 1000, y: at.y * 1000 }, rotationDeg: turn, ...(mark ? { mark } : {}) }], `add ${def.familyName}`, [partId]);
    return r.ok ? { ...r, id: partId } : r;
  }

  remove(id: string): Result { return this.apply([{ type: "delete_elements", ids: [id] }], `remove ${this.nameOf(id)}`); }

  /**
   * Take a wall out: its doors and windows go with it, every room the opening joins becomes one (the biggest keeps its
   * name and its ceiling, stretched over the lot), and a beam, if given, goes in over the opening. All as kernel
   * commands, landed through apply() so Mutiny checks the result.
   */
  takeOutCommands(wallId: string, beam?: { def: any; name: string }, from: ModelState = this.state): { commands: object[]; merged: string[]; keep?: string; beamId?: string } | { error: string } {
    const wall = (from.elements as any)[wallId]; if (!wall || wall.kind !== "wall") return { error: "That wall isn't in the house." };
    const hosted = Object.values(from.elements).filter((e: any) => e.kind === "opening" && e.hostId === wallId).map((e: any) => e.id);
    const first: object[] = [{ type: "delete_elements", ids: [wallId, ...hosted] }];
    const gone = this.run(first, from); if ("error" in gone) return gone;
    // Which rooms the opening joins: flood from the biggest room touching the wall, then every room whose inside lies in it.
    const level = wall.placement?.levelId ?? wall.levelId ?? (Object.values(from.elements) as any[]).find(e => e.kind === "level")?.id, before = new House(from).rooms(), w = { from: pt(wall.start), to: pt(wall.end) };
    const touching = before.filter(r => [0.3, -0.3].some(o => { const L = Math.hypot(w.to.x - w.from.x, w.to.y - w.from.y) || 1, m = { x: (w.from.x + w.to.x) / 2, y: (w.from.y + w.to.y) / 2 }; return inside({ x: m.x - ((w.to.y - w.from.y) / L) * o, y: m.y + ((w.to.x - w.from.x) / L) * o }, r.outline); }));
    const keep = touching.sort((a, b) => b.area - a.area)[0];
    if (!keep) return { commands: first, merged: [] };
    const seed = innerPoint(keep.outline), found = previewRoomFromWalls(gone.state.elements, level, { x: seed.x * 1000, y: seed.y * 1000 }) as any;
    if (!found.ok) return { commands: first, merged: [] };
    const outline = found.outline.map(pt);
    const merged = before.filter(r => inside(innerPoint(r.outline), outline)).map(r => r.id);
    const ceilings = Object.values(from.elements).filter((e: any) => e.kind === "ceiling" && merged.includes(e.spaceId)) as any[];
    const keepCeiling = ceilings.find(c => c.spaceId === keep.id) ?? ceilings[0];
    const commands: object[] = [
      ...first,
      ...ceilings.map(c => ({ type: "edit_ceiling", ceilingId: c.id, spaceId: null })),
      ...(ceilings.length > 1 ? [{ type: "delete_ceilings", ceilingIds: ceilings.filter(c => c !== keepCeiling).map(c => c.id) }] : []),
      { type: "delete_spaces", spaceIds: merged },
      { type: "place_space_in_walls", spaceId: keep.id, levelId: level, seed: { x: seed.x * 1000, y: seed.y * 1000 }, name: [keep.name, ...before.filter(r => merged.includes(r.id) && r.id !== keep.id && !r.name.toLowerCase().startsWith(keep.name.toLowerCase())).sort((a, b) => b.area - a.area).map(r => r.name.toLowerCase())].join(" + ").slice(0, 80) },
      ...(keepCeiling ? [{ type: "edit_ceiling", ceilingId: keepCeiling.id, spaceId: keep.id, outline: found.outline }] : []),
    ];
    let beamId: string | undefined;
    if (beam) {
      let n = 1; do beamId = `part-beam-${n++}`; while ((from.elements as any)[beamId]);
      const angle = (Math.atan2(wall.end.y - wall.start.y, wall.end.x - wall.start.x) * 180) / Math.PI;
      commands.push({ type: "place_part", partId: beamId, typeId: `type-${beamId.slice(5)}`, partType: beam.def, levelId: level, position: { x: (wall.start.x + wall.end.x) / 2, y: (wall.start.y + wall.end.y) / 2 }, rotationDeg: angle, offsetMm: wall.height + 25, mark: beam.name }); // just above the ceiling board: up in the attic
    }
    return { commands, merged, keep: keep.id, beamId };
  }
  takeOutWall(wallId: string, beam?: { def: any; name: string }): Result {
    const plan = this.takeOutCommands(wallId, beam); if ("error" in plan) return { ok: false, error: plan.error };
    const r = this.apply(plan.commands, "take out a wall", plan.beamId ? [plan.beamId] : [], { allowNew: true });
    return r.ok ? { ...r, id: plan.beamId } : r;
  }

  /** Put a wall back where one used to be, and split the room it crosses into the two it was. Metres. */
  putWallBack(from: Point, to: Point, thickness: number, height: number, names: [string, string]): Result {
    const level = this.els().find(e => e.kind === "level"); if (!level) return { ok: false, error: "This house has no floor." };
    const m = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 }, room = this.roomAt(m);
    let n = 1, id: string; do id = `wall-back-${n++}`; while (this.state.elements[`${id}-1`]);
    const commands: object[] = [{ type: "create_elements", idPrefix: id, levelId: level.id, points: [from, to].map(p => ({ x: p.x * 1000, y: p.y * 1000 })), kind: "wall", size: { thicknessMm: thickness * 1000, heightMm: height * 1000 } }];
    if (room) {
      const L = Math.hypot(to.x - from.x, to.y - from.y) || 1, nx = -(to.y - from.y) / L, ny = (to.x - from.x) / L, off = thickness / 2 + 0.4;
      const ceilings = this.els().filter(e => e.kind === "ceiling" && e.spaceId === room.id);
      commands.push(...ceilings.map(c => ({ type: "edit_ceiling", ceilingId: c.id, spaceId: null })), { type: "delete_spaces", spaceIds: [room.id] });
      [1, -1].forEach((s, k) => commands.push({ type: "place_space_in_walls", spaceId: k ? `${room.id}-b` : room.id, levelId: level.id, seed: { x: (m.x + nx * off * s) * 1000, y: (m.y + ny * off * s) * 1000 }, name: names[k] }));
      if (ceilings[0]) commands.push({ type: "edit_ceiling", ceilingId: ceilings[0].id, spaceId: room.id });
    }
    return this.apply(commands, "put a wall back", [`${id}-1`], { allowNew: true });
  }

  /** Set element values (finishes): one kernel command, checked like any other change. */
  setValues(ids: string[], values: Record<string, unknown>, why: string): Result {
    return this.apply([{ type: "set_element_values", elementIds: ids, values }], why, ids, { allowNew: true });
  }

  undo(): boolean { const s = this.past.pop(); if (!s) return false; this.future.push(this.state); this.state = s; this.emit("undo"); return true; }
  redo(): boolean { const s = this.future.pop(); if (!s) return false; this.past.push(this.state); this.state = s; this.emit("redo"); return true; }
  canUndo() { return this.past.length > 0; }
  canRedo() { return this.future.length > 0; }
  /** Take a whole other house (an option, a file, Start over). Clears undo. */
  adopt(state: ModelState, why: string) { this.state = state; this.past = []; this.future = []; this.emit(why); }
  /** Land a whole house that was already checked elsewhere (an Ask the house option) as one step Undo can take back. */
  take(state: ModelState, why: string) { if (state !== this.state) this.commit(state, why); }

  on(fn: (why: string) => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  toJSON(): ModelState { return this.state; }

  private commit(next: ModelState, why: string) { this.past.push(this.state); if (this.past.length > 80) this.past.shift(); this.future = []; this.state = next; this.emit(why); }
  private emit(why: string) { for (const fn of this.listeners) fn(why); }
}

/** A point well inside a room (an L-shaped room's average corner can sit outside it): its middle if that's in, else the
 * grid point furthest from its edges. */
export function innerPoint(ring: Point[]): Point {
  const c = centre(ring); if (inside(c, ring) && edgeDistance(c, ring) > 0.3) return c;
  const xs = ring.map(p => p.x), ys = ring.map(p => p.y); let best = c, far = -1;
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += 0.2) for (let y = Math.min(...ys); y <= Math.max(...ys); y += 0.2) {
    const p = { x, y }; if (!inside(p, ring)) continue; const d = edgeDistance(p, ring); if (d > far) { far = d; best = p; }
  }
  return best;
}
function edgeDistance(p: Point, ring: Point[]): number {
  return Math.min(...ring.map((a, i) => { const b = ring[(i + 1) % ring.length], dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0; return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); }));
}

/** A flush beam: one box as long as the opening, its width and depth in metres, sat on top of the ceiling. */
export function beamTypeFor(name: string, length: number, width: number, depth: number): any {
  const mm = (v: number) => units.mm(Math.round(v * 1000));
  const b = parts.part(name, { type: "Beam", category: "generic", description: "flush beam over a wall that came out (design-level)" } as any);
  b.box({ length: mm(length), width: mm(width), height: mm(depth) }, { id: "body_1" } as any);
  return b.build();
}

/** A made-up piece's Mutiny part type: a box, a round, an L or a U, with room kept clear in front. Metres. */
export function partTypeFor(name: string, shape: "box" | "round" | "L" | "U", across: number, deep: number, height: number, front: number, roundSit = false): any {
  const mm = (v: number) => units.mm(Math.round(v * 1000));
  const cm = (m: number) => Math.round(m * 100);
  const b = parts.part(`${name} ${cm(across)}×${cm(shape === "round" ? across : deep)}`, { type: name, category: "generic", description: `${shape} piece the designer described` } as any);
  const arm = Math.min(0.6, deep, across / 2), x0 = -deep / 2, y0 = -across / 2;
  let n = 0; const body = () => ({ id: `body_${++n}` });
  if (shape === "round") b.cylinder({ diameter: mm(across), height: mm(height), axis: "z" }, body() as any);
  else if (shape === "box") b.box({ length: mm(deep), width: mm(across), height: mm(height) }, body() as any);
  else {
    b.box({ length: mm(arm), width: mm(across), height: mm(height) }, { x: mm(x0 + arm / 2), y: mm(0), ...body() } as any);
    b.box({ length: mm(deep - arm), width: mm(arm), height: mm(height) }, { x: mm(x0 + arm + (deep - arm) / 2), y: mm(y0 + arm / 2), ...body() } as any);
    if (shape === "U") b.box({ length: mm(deep - arm), width: mm(arm), height: mm(height) }, { x: mm(x0 + arm + (deep - arm) / 2), y: mm(-y0 - arm / 2), ...body() } as any);
  }
  if (front > 0) {
    const sides = shape === "round" && roundSit ? ["front", "back", "left", "right"] : ["front"];
    for (const side of sides) b.clearance({ id: `c_room_${side}`, name: front >= 0.9 ? "Room to walk in" : "Room to sit", purpose: "working_space", face: side, depth: mm(front), fromFloor: true } as any);
  }
  return b.build();
}
