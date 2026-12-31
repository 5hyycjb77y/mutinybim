import { elementValues, mountPoint, partBaseMm, partToWorld, type ModelState, type PartInstance, type Vec3 } from "@permitzip/bim-kernel";
import { aabbOfPoints, p3, type Convex } from "@permitzip/bim-lint";
import type { MoveLink } from "./linked-bounds";
import { axisOf, bodyReader, byCodePoint, finite, moveKey, moveScene, readFor, UNRESOLVED_SUPPORT, type Body, type MoveAnswer } from "./moves";
import { pairMeeting, type Leg } from "./pair-contact";
import { meetingCells, type MeetingCell } from "./pair-region";
import { slideRoundoff } from "./slide-contact";

/** Where a part is at one moment on the shared clock: mm along its axis, or degrees about it, from where it stands in the model. */
export interface MoveMoment { readonly atS: number; readonly travel: number }
/** One part and its own timetable. It goes steadily from each moment to the next, and stands still before the first and after the last. */
export interface TimedMove {
  readonly partId: string;
  readonly kind: "slide" | "turn";
  readonly localAxis: Vec3;
  /** For a turn, as in `TurnMove`: left out, it turns about its insertion point. */
  readonly localPivotMm?: Vec3;
  /** At least one, in order of time. The first has travel 0: a part starts where the model has it, so the way there is checked too. */
  readonly moments: readonly MoveMoment[];
  /** As in `StraightMove`, for a level slide or a turn about a vertical axis. Only for what stays put: another mover is never excused. */
  readonly restsOn?: readonly string[];
}
export interface TogetherMove { readonly kind: "together"; readonly movers: readonly TimedMove[] }

/** The first meeting of a mover with one other thing. Free strictly before `freeToS`. They have met by `atS`, the first step of the clock that isn't before they meet. */
export interface TogetherContact {
  readonly partId: string;
  readonly obstacleId: string;
  readonly freeToS: number;
  readonly atS: number;
  /** They touch or overlap at `atS` itself. False: the clock's steps are too long for the speed, and by `atS` they may be past each other. `travel` still says where they meet. */
  readonly touchingAtS: boolean;
  /** How far the mover, and the other thing if it moves too, have travelled when they meet. `atS` is rounded to the clock's steps and this isn't. */
  readonly travel: number;
  readonly obstacleTravel: number | null;
}
export interface TogetherAnswer extends Pick<MoveAnswer, "state" | "unresolved" | "coverage" | "basis"> {
  readonly kind: "together";
  /** The clock the answer covers, from the first moment of any mover to the last. */
  readonly spanS: readonly [number, number] | null;
  /** In order of time. What follows a contact assumes that nothing stopped. */
  readonly contacts: readonly TogetherContact[];
  /** The first contact is between these two times. Null even when contacts exist if something earlier wasn't resolved. */
  readonly firstContactS: { readonly freeToS: number; readonly atS: number } | null;
  /** `partId` is null when it could be in any mover's way. */
  readonly unresolvedEvidence: readonly { readonly partId: string | null; readonly obstacleId: string; readonly reason: string; readonly fromS: number }[];
  /** Proven for every mover from the start up to this time (exclusive unless `includesLimit`). */
  readonly prefix: { readonly untilS: number; readonly includesLimit: boolean };
}

/** Requests can come from code that isn't type-checked. A bad value is never replaced with a good one. */
const isNumber = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const isPoint = (v: unknown): v is Vec3 => Array.isArray(v) && v.length === 3 && v.every(isNumber);
const MAX_DEG = 360_000;
/** Times (s) and slides (mm) past this aren't a building's. Near the largest numbers, one less another overflows and a mover stands still. */
const MAX_NUMBER = 1e12;

interface TimedLeg { readonly leg: Leg; readonly fromS: number; readonly toS: number }
interface Box { readonly lo: readonly [number, number, number]; readonly hi: readonly [number, number, number] }
interface Piece { readonly solid: Convex; readonly exact: boolean; readonly boxes: readonly Box[] }
/** Anything that can be met. What stays put has a single leg that goes nowhere. */
interface Thing {
  readonly id: string;
  readonly mover: TimedMove | null;
  readonly legs: readonly TimedLeg[];
  readonly pieces: readonly Piece[];
  /** Around every piece on every leg. */
  readonly whole: Box;
  readonly reason: string;
  readonly excused: ReadonlySet<string>;
}

function problemWith(m: TimedMove): string | null {
  if (m.kind !== "slide" && m.kind !== "turn") return "unsupported-path";
  if (!isPoint(m.localAxis)) return "invalid-axis";
  if ("localPivotMm" in m && !isPoint(m.localPivotMm)) return "invalid-turn-pivot";
  if (m.restsOn !== undefined && (!Array.isArray(m.restsOn) || Array.from(m.restsOn).some((id) => typeof id !== "string" || !id.trim()))) return "invalid-rests-on";
  if (!Array.isArray(m.moments) || !m.moments.length) return "invalid-moments";
  const moments: readonly (MoveMoment | undefined)[] = Array.from(m.moments as readonly MoveMoment[]);
  if (moments.some((k, i) => !isNumber(k?.atS) || !isNumber(k.travel) || Math.abs(k.atS) > MAX_NUMBER || Math.abs(k.travel) > (m.kind === "turn" ? MAX_DEG : MAX_NUMBER) ||
    (i > 0 && !(k.atS > (moments[i - 1]?.atS ?? Infinity))))) return "invalid-moments";
  return moments[0]?.travel === 0 ? null : "does-not-start-where-it-stands";
}

/** The path of a mover's axis, or null when its frame can't be read. */
function pathOf(model: ModelState, part: PartInstance, m: TimedMove): ((from: number, to: number) => Leg) | null {
  const along = axisOf(part, m.localAxis);
  if (!along || !finite(along)) return null;
  const n = Math.hypot(along.x, along.y, along.z), axis = p3(along.x / n, along.y / n, along.z / n);
  if (m.kind === "slide") return (from, to) => ({ kind: "slide", dir: axis, from, to });
  const [x, y, z] = mountPoint(part.mount, m.localPivotMm ?? [0, 0, 0]), xy = partToWorld(part, { x, y });
  const pivot = p3(xy.x, xy.y, z + partBaseMm(model, part));
  return finite(pivot) ? (from, to) => ({ kind: "turn", axis, pivot, from, to }) : null;
}

function legsOf(moments: readonly MoveMoment[], path: (from: number, to: number) => Leg, [startS, endS]: readonly [number, number]): TimedLeg[] {
  const first = moments[0], last = moments.at(-1);
  if (!first || !last) return [];
  const legs: TimedLeg[] = [];
  if (startS < first.atS || first === last) legs.push({ leg: path(first.travel, first.travel), fromS: startS, toS: first.atS });
  for (const [i, k] of moments.entries()) {
    const next = moments[i + 1];
    if (next) legs.push({ leg: path(k.travel, next.travel), fromS: k.atS, toS: next.atS });
  }
  if (last.atS < endS) legs.push({ leg: path(last.travel, last.travel), fromS: last.atS, toS: endS });
  return legs;
}

/** An outward-rounded box round everywhere a solid gets to on a leg. It only rules out what is far away. */
function sweptBox(solid: Convex, leg: Leg): Box {
  const lo: [number, number, number] = [Infinity, Infinity, Infinity], hi: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  // The largest number that goes into an edge. Far ones can cancel to a small result that still carries their rounding.
  let largest = 0;
  const cover = (k: 0 | 1 | 2, a: number, b: number) => { lo[k] = Math.min(lo[k], a); hi[k] = Math.max(hi[k], b); };
  const from = (...values: readonly number[]) => { for (const v of values) largest = Math.max(largest, Math.abs(v)); };
  for (const p of solid.points) {
    from(p.x, p.y, p.z);
    if (leg.kind === "slide") {
      from(leg.from, leg.to);
      for (const mm of [leg.from, leg.to]) {
        const x = p.x + leg.dir.x * mm, y = p.y + leg.dir.y * mm, z = p.z + leg.dir.z * mm;
        cover(0, x, x); cover(1, y, y); cover(2, z, z);
      }
      continue;
    }
    // The whole circle, whatever part of it the leg uses.
    const { axis: a, pivot: c } = leg, x = p.x - c.x, y = p.y - c.y, z = p.z - c.z, up = a.x * x + a.y * y + a.z * z;
    const radius = Math.hypot(a.y * z - a.z * y, a.z * x - a.x * z, a.x * y - a.y * x);
    from(c.x, c.y, c.z, up, radius);
    for (const [k, centre, tilt] of [[0, c.x + a.x * up, a.x], [1, c.y + a.y * up, a.y], [2, c.z + a.z * up, a.z]] as const) {
      const r = radius * Math.sqrt(Math.max(0, 1 - tilt * tilt) + 1e-15);
      cover(k, centre - r, centre + r);
    }
  }
  const pad = 1e-6 + 1024 * Number.EPSILON * largest;
  return { lo: [lo[0] - pad, lo[1] - pad, lo[2] - pad], hi: [hi[0] + pad, hi[1] + pad, hi[2] + pad] };
}
const apart = (a: Box, b: Box) => a.hi[0] < b.lo[0] || b.hi[0] < a.lo[0] || a.hi[1] < b.lo[1] || b.hi[1] < a.lo[1] || a.hi[2] < b.lo[2] || b.hi[2] < a.lo[2];
/** Far enough out, arithmetic on real numbers overflows. A box with no true edge can't rule anything out. */
const bounded = (b: Box) => [...b.lo, ...b.hi].every((x) => Number.isFinite(x));
function around(boxes: readonly Box[]): Box {
  const edge = (pick: (b: Box) => number, f: (...x: number[]) => number) => boxes.reduce((m, b) => f(m, pick(b)), f());
  return { lo: [edge((b) => b.lo[0], Math.min), edge((b) => b.lo[1], Math.min), edge((b) => b.lo[2], Math.min)],
    hi: [edge((b) => b.hi[0], Math.max), edge((b) => b.hi[1], Math.max), edge((b) => b.hi[2], Math.max)] };
}

function thingOf(id: string, body: Body, legs: readonly TimedLeg[], mover: TimedMove | null, excused: ReadonlySet<string>): Thing {
  const pieces = body.pieces.map((solid, i): Piece => ({ solid, exact: body.grade === "exact" || body.exactPieces?.[i] === true, boxes: legs.map((l) => sweptBox(solid, l.leg)) }));
  return { id, mover, legs, pieces, whole: around(pieces.flatMap((p) => p.boxes)), reason: body.reason, excused };
}

/** The part of a leg between two times inside it. */
function partOf({ leg, fromS, toS }: TimedLeg, startS: number, stopS: number): Leg {
  if (leg.from === leg.to) return leg;
  const at = (s: number) => (s <= fromS ? leg.from : s >= toS ? leg.to : leg.from + (leg.to - leg.from) * ((s - fromS) / (toS - fromS)));
  return { ...leg, from: at(startS), to: at(stopS) };
}
/** Worked out along the leg and not from the clock, whose steps can be longer than the time to the contact. */
const travelled = (leg: Leg, share: number): number => (share >= 1 ? leg.to : leg.from + (leg.to - leg.from) * share);

/** The time `share` of the way from one moment to another, never earlier than it is: between two steps of the clock it goes on to the next one, or a contact would be given a time when the two are still apart. */
function timeAt(startS: number, stopS: number, share: number): number {
  if (share >= 1) return stopS;
  if (share <= 0) return startS;
  // The smallest step there is only changes a time so short that the product could round down, even to none at all.
  const after = (stopS - startS) * share + Number.MIN_VALUE, atS = startS + after;
  return Math.min(stopS, after > atS - startS ? atS + Math.abs(atS) * Number.EPSILON * 0.7 : atS);
}

/** Less than this of a leg, mm or degrees, between a contact and the clock's step for it is rounding, and still the contact. */
const SAME_TRAVEL = 1e-6;

const stillTouching = (now: ReturnType<typeof pairMeeting>): boolean => now.state !== "clear" && now.at !== null;

interface Met { meet: { freeToS: number; atS: number; touchingAtS: boolean; share: number; travel: number; otherTravel: number } | null; doubt: { fromS: number; reason: string } | null }
/** The first certain meeting of two things, and the first doubt before it. */
function meetingOf(a: Thing, b: Thing): Met {
  const met: Met = { meet: null, doubt: null };
  const doubt = (fromS: number, reason: string) => { if (!met.doubt || fromS < met.doubt.fromS) met.doubt = { fromS, reason }; };
  for (let i = 0, j = 0; i < a.legs.length && j < b.legs.length;) {
    const la = a.legs[i], lb = b.legs[j];
    if (!la || !lb) break;
    const startS = Math.max(la.fromS, lb.fromS), stopS = Math.min(la.toS, lb.toS);
    // Both ends of a stretch belong to it, so nothing falls between two of them.
    if (startS <= stopS) {
      const time = (share: number) => (share >= 1 ? stopS : startS + (stopS - startS) * share);
      const legA = partOf(la, startS, stopS), legB = partOf(lb, startS, stopS);
      for (const p of a.pieces) for (const q of b.pieces) {
        const boxA = p.boxes[i], boxB = q.boxes[j];
        if (!boxA || !boxB || apart(boxA, boxB)) continue;
        const found = pairMeeting(p.solid, legA, q.solid, legB);
        if (found.state === "clear") continue;
        // Rounded down: a clock that counts from 1970 only has steps of a quarter of a microsecond.
        const freeToS = Math.max(startS, time(found.free) * (1 - Math.sign(time(found.free)) * 2 * Number.EPSILON) - Number.MIN_VALUE);
        if (!p.exact || !q.exact) { doubt(freeToS, p.exact ? b.reason : a.reason); continue; }
        if (found.state === "unsure") doubt(freeToS, found.reason);
        if (found.at === null) continue;
        const share = Math.min(found.at, met.meet?.share ?? Infinity);
        // Two pieces that meet at the same share meet at the same time: either one can still be touching at the clock's step.
        const atS = timeAt(startS, stopS, share), travel = travelled(legA, share), otherTravel = travelled(legB, share);
        const nowA = partOf(la, atS, atS), nowB = partOf(lb, atS, atS);
        const touching = (found.at === share && Math.abs(nowA.from - travel) <= SAME_TRAVEL && Math.abs(nowB.from - otherTravel) <= SAME_TRAVEL) ||
          stillTouching(pairMeeting(p.solid, nowA, q.solid, nowB));
        const known = met.meet?.atS === atS && met.meet.touchingAtS;
        met.meet = { freeToS: Math.min(freeToS, met.meet?.freeToS ?? Infinity), atS, touchingAtS: known || touching, share, travel, otherTravel };
      }
      if (met.meet) return met;
    }
    if (la.toS <= lb.toS) i++;
    if (lb.toS <= la.toS) j++;
  }
  return met;
}

/** Every pair with a mover in it whose boxes meet, found by going along x once. */
function* nearPairs(things: readonly Thing[]): Generator<readonly [Thing, Thing]> {
  const order = things.filter((t) => t.pieces.length).sort((a, b) => a.whole.lo[0] - b.whole.lo[0]);
  let open: Thing[] = [];
  for (const t of order) {
    open = open.filter((o) => o.whole.hi[0] >= t.whole.lo[0]);
    for (const o of open) if ((o.mover || t.mover) && !apart(o.whole, t.whole)) yield o.mover ? [o, t] : [t, o];
    open.push(t);
  }
}

/** One snapshot of a model, read once. `check` answers as many timetables as you like against it. */
export interface TogetherCheck {
  check(spec: TogetherMove): TogetherAnswer;
  /** When could the second start? Null when either mover can't be followed, or the pair takes too long to map. */
  startsOf(first: TimedMove, second: TimedMove, fineMm?: number): StartTimes | null;
}
/**
 * Every start of the second mover, in seconds after (or before) its own timetable, against the first mover's.
 * This is about the two movers only. What stays put doesn't care when they start: `check` answers for that.
 */
export interface StartTimes {
  /** They never meet, whatever either one's clock does: late, early, fast, slow or stopped halfway. */
  readonly anyTiming: boolean;
  /** Starts that aren't shown free, in order. An end can be infinite. Every start outside them is proven free. */
  readonly notBetweenS: readonly (readonly [number, number])[];
  /** How far the second may drift from its timetable, early or late, and still be proven free. 0 when it isn't free on time. */
  readonly spareS: readonly [early: number, late: number];
  /** Where the two can meet, as travels of the first and the second. */
  readonly cells: readonly MeetingCell[];
}

/**
 * Read a model to try timetables in. Reading and fingerprinting it costs far more than one timetable does. The answers
 * are about the model as it was here: open it again when it changes. `links` is required, as for `checkStraightMove`.
 */
export function openTogether(model: ModelState, links: readonly MoveLink[]): TogetherCheck {
  // With no mover named, every body is read as something in the way. A check takes its own movers out.
  const { obstacleBodies, basis: whole, note, context } = moveScene(model, { partId: "" }, links, undefined);
  const native = elementValues(model.elements).sort((a, b) => byCodePoint(a.id, b.id)), read = bodyReader(model, native);
  const still: Leg = { kind: "slide", dir: p3(1, 0, 0), from: 0, to: 0 }, parked: readonly TimedLeg[] = [{ leg: still, fromS: -Infinity, toS: Infinity }];
  const nothing: ReadonlySet<string> = new Set();
  const obstacles = obstacleBodies.map(([id, body]) => ({ id, body, thing: body.pieces.length ? thingOf(id, body, parked, null, nothing) : null,
    // A height nobody stated is no top to stand on.
    topMm: body.pieces.length && !body.topNotStated ? Math.max(...body.pieces.map((c) => aabbOfPoints(c.points).max.z)) : Infinity }));
  /** What a support can be: anything with a body, or one that couldn't be read, which has its own doubt already. */
  const standable = new Set(obstacleBodies.flatMap(([id, body]) => (body.grade === "reference" ? [] : [id])));
  const tops = new Map(obstacles.map((o) => [o.id, o.topMm]));
  /** As it reads when it moves, which can differ from how it reads in another's way. */
  const moving = new Map<string, { readonly part: PartInstance; readonly body: Body; readonly key: string } | null>();
  const movingBody = (id: string) => {
    let known = moving.get(id);
    if (known === undefined) {
      const part = model.elements[id], body = part?.kind === "part" ? read(part, false) : null;
      known = part?.kind === "part" && body ? { part, body, key: moveKey(body) } : null;
      moving.set(id, known);
    }
    return known;
  };
  return { check, startsOf };

  function check(spec: TogetherMove): TogetherAnswer {
    const movers = Array.isArray(spec.movers) ? Array.from(spec.movers as readonly TimedMove[]) : [];
    const ids = new Set(movers.map((m) => m?.partId));
    const unresolvedEvidence: TogetherAnswer["unresolvedEvidence"][number][] = [];
    const coverage: MoveAnswer["coverage"] = [];
    const problems = movers.map((m) => (m ? problemWith(m) : "invalid-mover"));
    const times = movers.flatMap((m, i) => (problems[i] ? [] : m.moments.map((k) => k.atS)));
    const spanS = times.length ? ([times.reduce((a, b) => Math.min(a, b)), times.reduce((a, b) => Math.max(a, b))] as const) : null;
    const startS = spanS?.[0] ?? 0, endS = spanS?.[1] ?? 0;
    const doubt = (partId: string | null, obstacleId: string, reason: string, fromS = startS) => { unresolvedEvidence.push({ partId, obstacleId, reason, fromS }); };
    if (!movers.length) doubt(null, "", "no-movers");

    const things: Thing[] = [], solids: unknown[] = [];
    const seen = new Set<string>();
    for (const [i, m] of movers.entries()) {
      const partId = String(m?.partId), problem = problems[i];
      if (problem) { doubt(partId, partId, problem); continue; }
      if (seen.has(partId)) { doubt(partId, partId, "listed-twice"); continue; }
      seen.add(partId);
      const known = movingBody(partId);
      if (!known) { doubt(partId, partId, "missing-moving-part"); continue; }
      const { part, body, key } = known, path = pathOf(model, part, m);
      // The same solid can move about another point, which gives a different path.
      solids.push([partId, key, path?.(0, 1) ?? null]);
      coverage.push({ id: partId, grade: body.grade, reason: note(partId, body.reason) });
      if (body.grade === "unknown" || !path) { doubt(partId, partId, body.grade === "unknown" ? body.reason : "invalid-axis"); continue; }
      const legs = legsOf(m.moments, path, [startS, endS]), axis = path(0, 0);
      // A level move keeps its lowest point where it is, so all that lies at or below that can only be stood on.
      const strokeMm = m.moments.reduce((most, k) => Math.max(most, Math.abs(k.travel)), 0), slack = slideRoundoff(body.pieces, m.kind === "slide" ? strokeMm : 0);
      const level = axis.kind === "slide" ? Math.abs(axis.dir.z) * strokeMm <= slack : axis.axis.x === 0 && axis.axis.y === 0;
      const lowestMm = body.lowestMm ?? Math.min(...body.pieces.map((c) => aabbOfPoints(c.points).min.z));
      // Where another mover stands parked says nothing of where it goes, so only what stays put is excused.
      for (const id of new Set(m.restsOn)) if (id === partId || !standable.has(id)) doubt(partId, id, UNRESOLVED_SUPPORT);
      const excused = new Set((m.restsOn ?? []).filter((id) => !ids.has(id) && level && (tops.get(id) ?? Infinity) <= lowestMm + slack));
      const thing = thingOf(partId, body, legs, m, excused);
      if (thing.pieces.length && !thing.pieces.every((p) => p.boxes.every(bounded))) { doubt(partId, partId, "non-finite-geometry"); continue; }
      things.push(thing);
    }
    const named = new Map<string, number>(), excusing = new Map<string, number>();
    const count = (tally: Map<string, number>, id: string) => tally.set(id, (tally.get(id) ?? 0) + 1);
    for (const [i, m] of movers.entries()) if (!problems[i]) for (const id of new Set(m.restsOn)) count(named, id);
    for (const t of things) for (const id of t.excused) count(excusing, id);
    for (const row of coverage) if (named.has(row.id)) row.reason += "; named-as-stood-on-but-not-excused";
    // Furniture with no stated height is drawn only so far up. A mover that gets near there isn't known to pass over it.
    const highestMm = things.reduce((top, t) => Math.max(top, t.whole.hi[2]), -Infinity);
    for (const { id, body: stands, thing } of obstacles) {
      if (ids.has(id)) continue;
      const body = readFor(stands, highestMm), reason = note(id, body.reason);
      const by = named.get(id), free = excusing.get(id);
      const said = !by ? "" : free === by ? "; stood-on-and-excused" : free ? "; stood-on-and-excused-for-some" : "; named-as-stood-on-but-not-excused";
      coverage.push({ id, grade: body.grade, reason: reason + said });
      if (body.grade === "unknown") doubt(null, id, body.reason);
      if (!thing || !body.pieces.length) continue;
      if (bounded(thing.whole)) things.push(thing); else doubt(null, id, "non-finite-geometry");
    }
    const basis: MoveAnswer["basis"] = { ...whole, moveKey: moveKey(spec), geometryKey: moveKey([whole.geometryKey, solids]) };

    const contacts: TogetherContact[] = [];
    for (const [p, q] of nearPairs(things)) {
      const [a, b] = q.mover && byCodePoint(p.id, q.id) > 0 ? [q, p] : [p, q];
      if (!a.mover || (!b.mover && a.excused.has(b.id))) continue;
      const { meet, doubt: open } = meetingOf(a, b);
      if (open) doubt(a.id, b.id, open.reason, open.fromS);
      if (meet) contacts.push({ partId: a.id, obstacleId: b.id, freeToS: meet.freeToS, atS: meet.atS, touchingAtS: meet.touchingAtS, travel: meet.travel, obstacleTravel: b.mover ? meet.otherTravel : null });
    }

    contacts.sort((a, b) => a.atS - b.atS || byCodePoint(a.partId, b.partId) || byCodePoint(a.obstacleId, b.obstacleId));
    unresolvedEvidence.sort((a, b) => a.fromS - b.fromS || byCodePoint(a.partId ?? "", b.partId ?? "") || byCodePoint(a.obstacleId, b.obstacleId));
    const unresolved = [...new Set(unresolvedEvidence.map((e) => e.obstacleId))].sort(byCodePoint);
    const freeToS = contacts.reduce((m, c) => Math.min(m, c.freeToS), Infinity), openS = unresolvedEvidence[0]?.fromS ?? Infinity, hit = contacts[0];
    const untilS = Math.min(freeToS, openS, endS);
    return {
      kind: "together", state: hit ? "blocked" : unresolvedEvidence.length ? "not-proven" : "clear", spanS, contacts,
      firstContactS: hit && hit.atS <= openS ? { freeToS, atS: hit.atS } : null,
      unresolved, unresolvedEvidence, prefix: { untilS, includesLimit: !hit && !unresolvedEvidence.length },
      coverage: [...coverage, ...context], basis,
    };
  }

  function startsOf(first: TimedMove, second: TimedMove, fineMm = 10): StartTimes | null {
    if (first.partId === second.partId) return null;
    const ready = [first, second].map((m) => {
      if (problemWith(m)) return null;
      const known = movingBody(m.partId), path = known && known.body.grade !== "unknown" ? pathOf(model, known.part, m) : null;
      const travels = m.moments.map((k) => k.travel);
      return known && path ? { pieces: known.body.pieces, leg: path(travels.reduce((a, b) => Math.min(a, b)), travels.reduce((a, b) => Math.max(a, b))) } : null;
    });
    const [a, b] = ready;
    if (!a || !b) return null;
    const cells: MeetingCell[] = [];
    for (const p of a.pieces) for (const q of b.pieces) {
      const boxA = sweptBox(p, a.leg), boxB = sweptBox(q, b.leg);
      if (!bounded(boxA) || !bounded(boxB)) return null;
      if (apart(boxA, boxB)) continue;
      const found = meetingCells(p, a.leg, q, b.leg, fineMm);
      if (!found) return null;
      cells.push(...found);
    }
    // The second is late by d. They are both in a cell at once when a time of the first's there is d after one of the second's.
    // A hair is added for the rounding of these divisions. Times are finite here but for the long waits at either end.
    const spans = cells.flatMap((c) => timesWithin(second.moments, c.b).flatMap(([s0, s1]) => timesWithin(first.moments, c.a).map(([f0, f1]): [number, number] => {
      const hair = 1e-9 + 8 * Number.EPSILON * [f0, f1, s0, s1].reduce((m, x) => (Number.isFinite(x) ? Math.max(m, Math.abs(x)) : m), 0);
      return [f0 - s1 - hair, f1 - s0 + hair];
    })));
    const notBetweenS = joined(spans), inside = notBetweenS.some(([lo, hi]) => lo <= 0 && hi >= 0);
    return {
      anyTiming: cells.length === 0, notBetweenS, cells,
      spareS: inside ? [0, 0] : [notBetweenS.reduce((m, [, hi]) => (hi < 0 ? Math.min(m, -hi) : m), Infinity), notBetweenS.reduce((m, [lo]) => (lo > 0 ? Math.min(m, lo) : m), Infinity)],
    };
  }
}

/** When a mover is anywhere between two travels: it stands at its first for ever before, and at its last for ever after. */
function timesWithin(moments: readonly MoveMoment[], [p, q]: readonly [number, number]): [number, number][] {
  const lo = Math.min(p, q), hi = Math.max(p, q), first = moments[0], last = moments.at(-1), times: [number, number][] = [];
  if (!first || !last) return times;
  if (first.travel >= lo && first.travel <= hi) times.push([-Infinity, first.atS]);
  for (const [i, k] of moments.entries()) {
    const next = moments[i + 1];
    if (!next) continue;
    const by = next.travel - k.travel;
    if (by === 0) {
      if (k.travel >= lo && k.travel <= hi) times.push([k.atS, next.atS]);
      continue;
    }
    const at = (x: number) => (x - k.travel) / by;
    const from = Math.max(0, Math.min(at(lo), at(hi))), to = Math.min(1, Math.max(at(lo), at(hi)));
    if (from <= to) times.push([k.atS + (next.atS - k.atS) * from, k.atS + (next.atS - k.atS) * to]);
  }
  if (last.travel >= lo && last.travel <= hi) times.push([last.atS, Infinity]);
  return times;
}

/** Sorted, with spans that meet joined. */
function joined(spans: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const [lo, hi] of spans.sort((a, b) => a[0] - b[0])) {
    const last = out.at(-1);
    if (last && lo <= last[1]) last[1] = Math.max(last[1], hi); else out.push([lo, hi]);
  }
  return out;
}

/**
 * Several parts moving at once, each on its own clock. Every mover is checked against every other as both move, and
 * against everything that stays put. Two that are each clear with the other parked can still meet, and two that block each
 * other when parked can pass in time. `links` is required, as for `checkStraightMove`.
 */
export function checkTogether(model: ModelState, spec: TogetherMove, links: readonly MoveLink[]): TogetherAnswer {
  return openTogether(model, links).check(spec);
}
