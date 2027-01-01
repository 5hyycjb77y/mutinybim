// SPDX-License-Identifier: Apache-2.0
import { copyPlainData, isLiveElement, isReadonlyArray, type ModelState, type PartInstance, type Vec3 } from "@permitzip/bim-kernel";
import { aabbOfPoints, aabbOverlap, growAabb, p3, type Aabb, type Convex, type P3 } from "@permitzip/bim-lint";
import { depthOf, TOUCH_MM } from "./goes-deeper";
import type { MoveLink } from "./linked-bounds";
import { axisOf, byCodePoint, checkStraightMove, moveKey, openOrder, SEAT_MM, type Body, type MoveAnswer, type OrderScene } from "./moves";
import { slideContactInterval } from "./slide-contact";

/** Along the model's own axes, tried in this order. */
const WAYS = [["up", p3(0, 0, 1)], ["+x", p3(1, 0, 0)], ["+y", p3(0, 1, 0)], ["-x", p3(-1, 0, 0)], ["-y", p3(0, -1, 0)]] as const;
export type ApartDirection = (typeof WAYS)[number][0];
/** The search asks at most 3 n (n + 1) moves about n pieces, and 6 n more on the way back, so the count is bounded. */
export const MAX_APART_PIECES = 40;
/** A piece counts as out this far past the box round all of them, unless the request says otherwise. */
const PAST_MM = 100;
/** Leaving is asked from here on, because touching at the start is a hit. The check itself looks back over this last bit. */
const OFF_MM = 1;
/** How far down the nearest thing under an unsupported piece is looked for. */
const BELOW_MM = 1000;

export interface TakeApart {
  /** Ids of 1 to 40 placed parts. Whatever isn't named stays where it is, and in the way. */
  readonly pieces: readonly string[];
  /** How far past the box round all the pieces one has to get to count as out. 100 when left out. Beyond it nothing is checked. */
  readonly pastMm?: number;
}
export interface ApartTry { readonly direction: ApartDirection; readonly travelMm: number; readonly state: MoveAnswer["state"]; readonly by: readonly string[] }
/** Pieces of one round were each free with all of that round still there, so within it they can go in any order. */
export interface PieceOut { readonly partId: string; readonly round: number; readonly direction: ApartDirection; readonly travelMm: number }
export interface StuckPiece {
  readonly partId: string;
  /** "no-straight-way-out": all five are proven blocked. "not-proven": none is clear, and not all are proven blocked. */
  readonly why: "carries" | "no-straight-way-out" | "not-proven";
  readonly by: readonly string[];
  readonly tries: readonly ApartTry[];
  readonly says: string;
}
export interface PieceSupport {
  readonly partId: string;
  /** "held": it touches something it rests on, and that leads down to something that isn't one of the pieces. Not a check of strength. */
  readonly state: "held" | "unsupported" | "not-proven";
  readonly on: readonly { readonly id: string; readonly how: "recorded" | "touches" }[];
  /** What it may rest on, known only by an outline or overlapping it. Never counted as a support. */
  readonly mayTouch: readonly string[];
  /** For one that isn't held: the nearest thing straight below, within a metre. */
  readonly below: { readonly id: string; readonly gapMm: number } | null;
}
interface Refused { readonly refused: readonly { readonly id: string; readonly reason: string }[] }
export interface FitOrder {
  /** Every piece, first in first. Without a direction all five are tried. It comes in against the direction it would leave by. */
  readonly order: readonly { readonly partId: string; readonly direction?: ApartDirection }[];
  readonly pastMm?: number;
}
export interface FitStep {
  readonly partId: string;
  readonly state: "fits" | "refused" | "not-proven" | "not-asked";
  readonly why: "support-not-in-yet" | "no-straight-way-in" | "not-proven" | null;
  readonly by: readonly string[];
  readonly direction: ApartDirection | null;
  /** What it is proven to come down on to at the very end. Empty for one that comes in sideways. */
  readonly landsOn: readonly string[];
  readonly tries: readonly ApartTry[];
}
export interface FitOrderAnswer extends Refused {
  /** "fits" says each piece has a straight way in, in this order, and is held once in. */
  readonly state: "fits" | "refused" | "not-proven";
  /** The step that stopped it, counted from 0. Steps after it aren't asked. */
  readonly refusedAt: number | null;
  readonly steps: readonly FitStep[];
  readonly supports: readonly PieceSupport[];
}
/** An order the geometry allows, for a person to review. */
export interface TakeApartAnswer extends Refused {
  /** "order-found": every piece came out, each is held until then, and the order read backwards fits. */
  readonly state: "order-found" | "stuck" | "not-proven";
  readonly off: readonly PieceOut[];
  readonly stuck: readonly StuckPiece[];
  readonly supports: readonly PieceSupport[];
  /** `off` read backwards and asked again from the order alone. The stuck pieces count as in from the start. */
  readonly putBack: FitOrderAnswer;
  /** Straight moves asked about, the way back included. */
  readonly checks: number;
  readonly reviewRequired: true;
  readonly basis: MoveAnswer["basis"];
}

type Solid = { readonly solid: Convex; readonly exact: boolean; readonly box: Aabb };
const solidsOf = (b: Body): Solid[] => b.pieces.map((solid, i) => ({ solid, exact: b.grade === "exact" || b.exactPieces?.[i] === true, box: aabbOfPoints(solid.points) }));
const DOWN = p3(0, 0, -1);
const lowered = (c: Convex, mm: number): Convex => ({ ...c, points: c.points.map(p => p3(p.x, p.y, p.z - mm)) });
const around = (boxes: readonly Aabb[]) => aabbOfPoints(boxes.flatMap(b => [b.min, b.max]));
const unique = (ids: readonly string[]) => [...new Set(ids)].sort(byCodePoint);

interface Yard {
  readonly pieces: readonly string[];
  readonly supports: readonly PieceSupport[];
  /** The supports of a piece that are pieces themselves. */
  readonly holders: (id: string) => readonly string[];
  /** Whether this piece goes to or from its place along this line, with only `here` of the pieces there. */
  readonly ask: (id: string, here: ReadonlySet<string>, way: (typeof WAYS)[number]) => { tried: ApartTry; free: boolean; landsOn: readonly string[] };
  readonly checks: () => number;
  readonly savedKey: string;
}

/** Reads the model once. After that only what stands near the pieces, or can't be placed, is looked at again. */
function openYard(model: ModelState, named: readonly string[], pastMm: number, links: readonly MoveLink[]): Yard {
  const pieces = unique(named), isPiece = new Set(pieces), order = openOrder(model, links);
  const parts = new Map(pieces.map(id => [id, model.elements[id] as PartInstance]));
  const own = new Map([...parts].map(([id, part]) => [id, order.read(part, false)]));
  const boxes = new Map([...own].filter(([, b]) => b.pieces.length).map(([id, b]) => [id, around(solidsOf(b).map(s => s.box))]));
  const all = boxes.size ? around([...boxes.values()]) : { min: p3(0, 0, 0), max: p3(0, 0, 0) };
  // No piece gets further than its own size and `pastMm` beyond the box round all of them.
  const reach = growAabb(all, Math.max(all.max.x - all.min.x, all.max.y - all.min.y, all.max.z - all.min.z, BELOW_MM) + pastMm + 1);
  const near = order.bodies.filter(([id, b]) => isPiece.has(id) || b.grade === "unknown" || b.pieces.some(c => aabbOverlap(aabbOfPoints(c.points), reach)));
  const scene: OrderScene = { ...order, native: [], bodies: near };
  const around1 = near.map(([id, b]) => [id, solidsOf(own.get(id) ?? b)] as const), standing = new Set(near.map(([id]) => id));

  const recorded = new Map<string, Set<string>>(pieces.map(id => [id, new Set()]));
  for (const e of order.native) if ("supports" in e && isReadonlyArray(e.supports)) for (const id of e.supports) if (id !== e.id) recorded.get(id)?.add(e.id);
  for (const [id, part] of parts) for (const on of [part.host && "elementId" in part.host ? part.host.elementId : undefined, part.planeId]) if (on) recorded.get(id)?.add(on);

  const read = pieces.map((partId): PieceSupport & { touches: boolean } => {
    const mine = solidsOf(own.get(partId) ?? { pieces: [], grade: "unknown", reason: "" }), said = recorded.get(partId) ?? new Set<string>();
    const touching = new Set<string>(), resting = new Set<string>(), maybe = new Set<string>();
    let below: PieceSupport["below"] = null;
    for (const [id, theirs] of around1) if (id !== partId) for (const a of mine) for (const b of theirs) {
      if (!aabbOverlap(growAabb(b.box, TOUCH_MM), { min: p3(a.box.min.x, a.box.min.y, a.box.min.z - BELOW_MM), max: a.box.max })) continue;
      const exact = a.exact && b.exact, now = depthOf(a.solid, b.solid).mm;
      if (now < -TOUCH_MM) {
        const falls = exact ? slideContactInterval(a.solid, b.solid, DOWN, BELOW_MM) : null;
        if (falls && falls[0] > 0 && (!below || falls[0] < below.gapMm)) below = { id, gapMm: falls[0] };
      }
      // It rests on what it touches now and would be pressed into a millimetre lower. A shared edge or a side face isn't that.
      const rests = now >= -TOUCH_MM && depthOf(lowered(a.solid, 1), b.solid).mm > TOUCH_MM;
      if (exact && now <= TOUCH_MM) { if (now >= -TOUCH_MM) touching.add(id); if (rests) resting.add(id); }
      else if (rests) maybe.add(id);
    }
    const on = unique([...said, ...resting]).map(id => ({ id, how: said.has(id) ? "recorded" as const : "touches" as const }));
    const touches = resting.size > 0 || [...said].some(id => touching.has(id));
    // A recorded support with no solid of its own, such as a mounting plane, can't be seen to touch.
    const unseen = [...said].some(id => !standing.has(id));
    const state = touches ? "held" : maybe.size || unseen || !mine.length ? "not-proven" : "unsupported";
    return { partId, state, on, mayTouch: unique([...maybe].filter(id => !resting.has(id))), below: touches ? null : below, touches };
  });
  // Held means held by something outside, directly or through other held pieces.
  const held = new Set<string>();
  for (let more = true; more;) { more = false; for (const s of read) if (s.touches && !held.has(s.partId) && s.on.some(({ id }) => !isPiece.has(id) || held.has(id))) { held.add(s.partId); more = true; } }
  const supports = read.map(({ touches: _, ...s }): PieceSupport => s.state !== "held" || held.has(s.partId) ? s :
    { ...s, state: s.on.some(({ id }) => read.find(r => r.partId === id)?.state === "not-proven") ? "not-proven" : "unsupported" });
  const onOf = new Map(supports.map(s => [s.partId, s.on.map(o => o.id)]));

  let checks = 0;
  return {
    pieces, supports, savedKey: order.savedKey, checks: () => checks,
    holders: id => (onOf.get(id) ?? []).filter(o => isPiece.has(o)),
    ask(id, here, [direction, way]) {
      const part = parts.get(id), box = boxes.get(id);
      const travelMm = !box ? 0 : pastMm + (way.z ? all.max.z - box.min.z : way.x > 0 ? all.max.x - box.min.x : way.x < 0 ? box.max.x - all.min.x : way.y > 0 ? all.max.y - box.min.y : box.max.y - all.min.y);
      // This line in the part's own frame: the part may be turned or lie on its side.
      const dot = (v: P3 | null) => v ? v.x * way.x + v.y * way.y + v.z * way.z : NaN;
      const along = (axis: Vec3) => dot(part ? axisOf(part, axis) : null);
      const localAxis: Vec3 = [along([1, 0, 0]), along([0, 1, 0]), along([0, 0, 1])];
      const gone = new Set(pieces.filter(p => p !== id && !here.has(p))), restsOn = (onOf.get(id) ?? []).filter(o => standing.has(o) && !gone.has(o));
      const check = (fromMm: number, toMm: number) => { checks++; return checkStraightMove(model, { partId: id, kind: "slide", localAxis, fromMm, toMm, restsOn }, links, { ...scene, gone }); };
      const isFree = (a: MoveAnswer) => a.state === "clear" || a.state === "seated";
      // Down on to its support is asked as coming in, which ends seated. The rest is asked as leaving, where parting from a face it only touched is no hit.
      const arrives = (): MoveAnswer => check(travelMm, 0), leaves = (): MoveAnswer => check(OFF_MM, travelMm);
      let answer = way.z ? arrives() : leaves();
      if (way.z && !isFree(answer)) { const again = leaves(); if (isFree(again)) answer = again; }
      // Coming down on to its own support at the very end stops nothing, so it isn't named beside what does.
      const lands = (c: MoveAnswer["contacts"][number]) => way.z > 0 && restsOn.includes(c.obstacleId) && travelMm - c.enterMm <= SEAT_MM;
      const by = unique(answer.state === "blocked" ? answer.contacts.filter(c => !lands(c)).map(c => c.obstacleId) : answer.unresolved);
      return { tried: { direction, travelMm, state: answer.state, by: isFree(answer) ? [] : by }, free: isFree(answer), landsOn: answer.seatedOn ?? [] };
    },
  };
}

function fit(yard: Yard, order: FitOrder["order"], already: readonly string[]): FitOrderAnswer {
  const here = new Set(already), steps: FitStep[] = [];
  let refusedAt: number | null = null;
  for (const [i, { partId, direction }] of order.entries()) {
    const blank = { partId, by: [], direction: null, landsOn: [], tries: [] };
    if (refusedAt !== null) { steps.push({ ...blank, state: "not-asked", why: null }); continue; }
    const waitsFor = yard.holders(partId).filter(h => !here.has(h)), tries: ApartTry[] = [];
    let found: FitStep | null = waitsFor.length ? { ...blank, state: "refused", why: "support-not-in-yet", by: waitsFor } : null;
    for (const way of found ? [] : WAYS.filter(([name]) => direction === undefined || name === direction)) {
      const { tried, free, landsOn } = yard.ask(partId, here, way);
      tries.push(tried);
      if (free) { found = { ...blank, state: "fits", why: null, direction: way[0], landsOn, tries }; break; }
    }
    const blocked = tries.every(t => t.state === "blocked");
    found ??= { ...blank, state: blocked ? "refused" : "not-proven", why: blocked ? "no-straight-way-in" : "not-proven", by: unique(tries.flatMap(t => t.by)), tries };
    steps.push(found);
    if (found.state === "fits") here.add(partId); else refusedAt = i;
  }
  const stopped = refusedAt === null ? null : steps[refusedAt];
  const state = stopped ? stopped.state === "refused" ? "refused" : "not-proven" : yard.supports.every(s => s.state === "held") ? "fits" : "not-proven";
  return { state, refusedAt, steps, supports: yard.supports, refused: [] };
}

const noFit = (refused: Refused["refused"]): FitOrderAnswer => ({ state: "not-proven", refusedAt: null, steps: [], supports: [], refused });

function problemWith(model: ModelState, ids: readonly unknown[], pastMm: unknown): Refused["refused"] {
  if (ids.length < 1 || ids.length > MAX_APART_PIECES || !ids.every((id): id is string => typeof id === "string" && id.trim() !== "")) return [{ id: "", reason: "invalid-piece-list" }];
  if (pastMm !== undefined && !(typeof pastMm === "number" && Number.isFinite(pastMm) && pastMm >= 0)) return [{ id: "", reason: "invalid-distance-past" }];
  return unique(ids).flatMap(id => {
    const e = Object.hasOwn(model.elements, id) ? model.elements[id] : undefined;
    return !isLiveElement(e) || e.kind !== "part" || e.planned ? [{ id, reason: "not-a-placed-part" }] : ids.filter(other => other === id).length > 1 ? [{ id, reason: "listed-twice" }] : [];
  });
}
const plain = <T>(value: T): T | null => { try { return copyPlainData(value, () => { throw new Error("not plain data"); }, { depth: 6, entries: 1024, characters: 65_536 }); } catch { return null; } };

/** Whether pieces already placed could have come in in this order, each along one straight line, with the later ones not there yet.
 * Reads the model once, then asks at most six moves for each piece. */
export function checkFitOrder(model: ModelState, request: FitOrder, links: readonly MoveLink[]): FitOrderAnswer {
  const spec = plain(request), order = isReadonlyArray(spec?.order) ? spec.order : [];
  const refused = problemWith(model, order.map(s => s?.partId), spec?.pastMm);
  if (refused.length) return noFit(refused);
  const lost = order.filter(s => s.direction !== undefined && !WAYS.some(([name]) => name === s.direction));
  if (lost.length) return noFit(lost.map(s => ({ id: s.partId, reason: "unknown-direction" })));
  return fit(openYard(model, order.map(s => s.partId), spec?.pastMm ?? PAST_MM, links), order, []);
}

/**
 * Takes placed parts apart in rounds: each round removes every piece that nothing left rests on and that has a clear straight way
 * out, up or along x or y, with all the others still there. Taking one away only ever frees others, so the rounds, and what is
 * stuck at the end, don't depend on how the pieces are listed. Within a round they come sorted by id, and each leaves by the first
 * clear way of five.
 *
 * Cost: one read of the model, as for one `checkStraightMove`, then at most 3 n (n + 1) moves for n pieces, and 6 n more on the way
 * back: one for each level way and two for up. Each looks only at what stands near the pieces or can't be placed.
 *
 * Level, a piece may slide along a support only if all of that support lies below it, as for any slide. So one drawn as a single
 * part with the housing round it stays in, and says so.
 *
 * It tries no bends, turns, tilts or two pieces at once, and checks no strength, balance, lifting gear or room for people.
 */
export function takeApart(model: ModelState, request: TakeApart, links: readonly MoveLink[]): TakeApartAnswer {
  const spec = plain(request), pieces = isReadonlyArray(spec?.pieces) ? spec.pieces : [], pastMm = spec?.pastMm ?? PAST_MM;
  const refused = problemWith(model, pieces, spec?.pastMm);
  const basis = (key: string): MoveAnswer["basis"] => ({ modelId: model.modelId, revision: Number(model.revision), contact: "closed", toleranceMm: 0, moveKey: moveKey({ kind: "take-apart", pieces: refused.length ? [] : unique(pieces), pastMm }), geometryKey: key });
  if (refused.length) return { state: "not-proven", off: [], stuck: [], supports: [], putBack: noFit(refused), checks: 0, reviewRequired: true, refused, basis: basis(moveKey(null)) };

  const yard = openYard(model, pieces, pastMm, links), here = new Set(yard.pieces), off: PieceOut[] = [];
  let stuck: StuckPiece[] = [];
  for (let round = 1; here.size; round++) {
    const out: PieceOut[] = [];
    stuck = [];
    for (const partId of yard.pieces) {
      if (!here.has(partId)) continue;
      const load = yard.pieces.filter(p => here.has(p) && yard.holders(p).includes(partId)), tries: ApartTry[] = [];
      if (load.length) { stuck.push({ partId, why: "carries", by: load, tries, says: `stays while it carries ${load.join(", ")}` }); continue; }
      let free = false;
      for (const way of WAYS) {
        const asked = yard.ask(partId, here, way);
        tries.push(asked.tried);
        if (asked.free) { free = true; out.push({ partId, round, direction: way[0], travelMm: asked.tried.travelMm }); break; }
      }
      if (free) continue;
      const blocked = tries.every(t => t.state === "blocked"), by = unique(tries.filter(t => blocked || t.state !== "blocked").flatMap(t => t.by));
      stuck.push({ partId, why: blocked ? "no-straight-way-out" : "not-proven", by, tries,
        says: blocked ? `no straight way out found: ${by.join(", ")} in the way` : `not proven: ${by.join(", ")} can't be ruled out` });
    }
    if (!out.length) break;
    off.push(...out);
    for (const { partId } of out) here.delete(partId);
  }
  const putBack = fit(yard, [...off].reverse(), [...here]);
  const state = here.size ? stuck.some(s => s.why === "not-proven") ? "not-proven" : "stuck" : putBack.state === "fits" ? "order-found" : "not-proven";
  return { state, off, stuck: here.size ? stuck : [], supports: yard.supports, putBack, checks: yard.checks(), reviewRequired: true, refused: [], basis: basis(yard.savedKey) };
}
