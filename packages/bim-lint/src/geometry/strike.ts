// SPDX-License-Identifier: Apache-2.0
/**
 * Rack-and-snail striking for a pendulum clock (toy № 67, "The Strike"; the bell of Tideglass's clock around the № 63
 * escapement). For each hour h in 1..12 the proof re-derives the strike from the declared fixture: the warning
 * releases the rack, its tail drops onto the snail's step for hour h, the gathering pallet gathers the rack back one
 * tooth a turn while a pin lifts and drops the hammer once a turn, and the train locks when the rack is home. The
 * requirement row per hour is "strikes exactly h blows at hour h" (met / short / not proven, with the count's
 * enclosure). strike-witness.ts re-derives every hour, landing, cell and row without importing this file.
 *
 * The model (all of it + − × ÷: no trig, so no engine trig float ever reaches a stored number):
 *  - The snail: 12 steps on the 12-hour arbor. Step k is a circular arc of radius r_k = r1 − (k − 1)·d − wear_k between
 *    straight radial rises; the rise leaving step k sits at snail angle E_k = (k − 1)·30 + 15 + shift_k (degrees), so
 *    step k spans [E_{k−1}, E_k] (E_0 = E_12 − 360) (strike-snail-steps).
 *  - At hour h the rack tail meets the snail at angle (h − 1)·30 + φ0, known to ± the play τ (the proof's resolution on
 *    the snail). A window wholly inside one step (by the margin M) lands on that step; a window touching a rise lands
 *    either side: the count is the union of both steps' counts (step-edge-unresolved).
 *  - The rack (strike-linear-rack): the tail falls R0 − r_k along the snail's ray; the rack's teeth fall that times the
 *    rack ratio, F = (R0 − r_k)·ρ (arc lengths, the chord sag of the tail's arc neglected). The rack hook passes tooth
 *    j's tip at fall j·p − c (c the hook's lead), so the teeth released are n = ⌊(F + c)/p⌋; a z = (F + c)/p within M
 *    of an integer is a tail landing on a tooth tip: the hook may catch either tooth (tooth-edge-unresolved).
 *  - The rack is held on the snail by a declared force (gravity or a spring) toward the fall: round 11's camReengages
 *    on a one-hinge stand-in decides whether it drives the rack onto the snail; if not, cam-lift-off (the tail may hang
 *    short of the step: any count from 0 to n).
 *  - The train (strike-linear-profiles), in degrees γ of the gathering pallet's arbor from the lock: each turn the
 *    pallet gathers the rack one tooth, linearly over [gOn, gOff] of the turn (the first turn from F to (n − 1)·p,
 *    then a pitch a turn); one pin a turn takes the hammer tail at pinOn and lifts the head away from the bell at
 *    liftRate mm a degree, dropping it at pinOff: the blow. After n turns the rack is home and the train locks at the
 *    turn's end (lock).
 *  - The hammer (strike-hammer-flight): at rest its head stands the declared gap off the bell. Dropped, it flies to
 *    the bell and strikes once (quasi-static: the flight takes no train travel; no bounce: cam-quasi-static), its
 *    tail dipping gap·tailRatio below its rest line; the pin that released it stands pinClear below that line. A tail
 *    that dips further hits the pin (contact: Blocked at the blow); a head whose rest gap is below 0 rests on the bell
 *    (contact: Blocked at rest, the first cell).
 *
 * Cells: each hour's train travel 0 → n·360° in cells of the resolution. Each cell stores the rack's fall x, the
 * head's lift and the head's distance to the bell (gap + lift) as outward-rounded intervals on a 2^-30 grid one step
 * outward, and its phase (run, gather, lift, gather-lift, blow, lock). The landing stores the snail window, each
 * touched step's span, radius, fall and z. The classifications read the stored numbers, as the checker does.
 * Rows: one per hour, and three for the hammer (rests off the bell by the margin, lifts at least minLift, the tail
 * clears the pin in the blow).
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { camReengages, type PlanarChain } from "./chain";
import { add, mul, pt, recip, sub, type I } from "./interval";
import type { Assumption, MoveVerdict, RequirementStatus } from "./moves-answer";

export const STRIKE_SCHEMA = "mutiny.strike/1";

export interface StrikeFixture {
  /** r1: step 1's radius (the 1 o'clock step, the snail's largest), mm. */
  readonly snailOuter: number;
  /** d: each step's depth below the last, mm. */
  readonly stepDepth: number;
  /** R0: the rack tail's rest radius on the snail's ray (the rack held home), mm. */
  readonly tailRest: number;
  /** ρ: the rack's teeth arm over its tail arm. */
  readonly rackRatio: number;
  /** p: the rack's tooth pitch at the teeth, mm. */
  readonly rackPitch: number;
  /** c: the hook passes tooth j's tip at fall j·p − c (0 < c < p), mm. */
  readonly hookLead: number;
  /** φ0: where the tail meets the snail at 1 o'clock, degrees from step 1's middle. */
  readonly snailPhase: number;
  /** τ: the snail's angle at the warning is known to ± this, degrees (the proof's resolution on the snail). */
  readonly warnPlay: number;
  /** A step worn (or cut) deeper than drawn, by hour ("1".."12"), mm; negative stands proud. */
  readonly stepWear?: Readonly<Record<string, number>>;
  /** The rise leaving step h moved by this many degrees, by hour ("1".."12"). */
  readonly edgeShift?: Readonly<Record<string, number>>;
  /** The force holding the rack's tail on the snail (gravity or a spring), N at the teeth, toward the fall. */
  readonly rackForce: number | readonly [number, number];
  /** The gathering stroke within each turn of the pallet, degrees: [gatherOn, gatherOff]. */
  readonly gatherOn: number;
  readonly gatherOff: number;
  /** The pin takes the hammer tail at pinOn and drops it at pinOff (the blow), degrees of each turn. */
  readonly pinOn: number;
  readonly pinOff: number;
  /** The head's travel away from the bell per degree of the pallet while the pin lifts it, mm. */
  readonly liftRate: number;
  /** The head's rest gap to the bell, mm (below 0: it rests on the bell). */
  readonly hammerGap: number;
  /** Required rest gap, mm. */
  readonly restMargin: number;
  /** Required head lift at the blow, mm. */
  readonly minLift: number;
  /** The tail's travel per unit of the head's. */
  readonly tailRatio: number;
  /** The releasing pin's clearance below the tail's rest line, mm. */
  readonly pinClear: number;
  /** The proof resolution: the largest cell, degrees of the pallet (360 a whole number of cells, at most 30). */
  readonly resolution: number;
}

export type StrikePhase = "run" | "gather" | "lift" | "gather-lift" | "blow" | "lock";
export type StrikeStop =
  | "certified" | "step-edge-unresolved" | "tooth-edge-unresolved" | "cam-lift-off" | "rack-overrun"
  | "contact" | "contact-possible" | "fixture-invalid";
export interface StrikeCell {
  /** The pallet's turn, 1..n, and the cell's degrees within it. */
  readonly turn: number;
  readonly t: I;
  /** The rack's fall from home, mm at the teeth. */
  readonly x: I;
  /** The head's lift away from its rest, and its distance to the bell (gap + lift), mm. */
  readonly lift: I;
  readonly head: I;
  readonly phase: StrikePhase;
  /** On a stop cell: what the hammer touches (proven, or possibly). */
  readonly contact?: "bell" | "pin";
}
export interface StrikeStep {
  readonly step: number;
  /** The step's span on the snail [E_{k−1}, E_k], degrees, each end stored. */
  readonly from: I;
  readonly to: I;
  readonly radius: I;
  /** The rack's fall F and z = (F + c)/p. */
  readonly fall: I;
  readonly z: I;
  /** The teeth released: ⌊z⌋ over z's band (one number when decided). */
  readonly teeth: readonly [number, number];
}
export interface StrikeLanding {
  /** The tail's snail angle window at the hour, each end stored. */
  readonly lo: I;
  readonly hi: I;
  /** The steps the window touches (one, strictly inside, when decided). */
  readonly steps: readonly StrikeStep[];
  readonly decided: boolean;
}
export interface StrikeHour {
  readonly hour: number;
  readonly landing: StrikeLanding;
  readonly cells: readonly StrikeCell[];
  readonly stop: StrikeStop;
  readonly stopCell: StrikeCell | null;
  /** The blow cells counted on a certified walk; null otherwise. */
  readonly blows: number | null;
}
export interface StrikeRow {
  readonly id: "strikes-exactly-h" | "hammer-rest-margin" | "hammer-lift" | "tail-clears-pin";
  /** For strikes-exactly-h. */
  readonly hour?: number;
  readonly requirement: string;
  readonly unit: string;
  readonly required: number;
  /** null: unbounded that way. */
  readonly achieved: readonly [number | null, number | null];
  readonly status: RequirementStatus;
}
export interface StrikeClaims {
  readonly verdict: MoveVerdict;
  readonly stop: StrikeStop;
  /** The hour the stop was found at (the first contact, else the first hour not certified); null when every hour is. */
  readonly stopHour: number | null;
  /** In hours: requested [0, 12]; verified [0, k], k the hours certified in a row from 1 o'clock. */
  readonly requested: readonly [number, number];
  readonly verified: readonly [number, number];
  readonly stopCell: StrikeCell | null;
  readonly rows: readonly StrikeRow[];
}
export interface StrikeWitness {
  readonly schema: typeof STRIKE_SCHEMA;
  readonly fixture: StrikeFixture;
  readonly hours: readonly StrikeHour[];
  readonly claims: StrikeClaims;
  readonly assumes: readonly Assumption[];
  readonly digest: string;
}
export interface StrikeAnswer extends StrikeClaims {
  readonly kind: "strike";
  readonly hours: readonly StrikeHour[];
  readonly assumes: readonly Assumption[];
  readonly witness: StrikeWitness;
}

export const STRIKE_ASSUMES: readonly Assumption[] = [
  { id: "strike-snail-steps", statement: "Each snail step is a circular arc about the 12-hour arbor between straight radial rises, and the rack tail touches it at a point: the tail lands on the step whose span holds its snail angle." },
  { id: "strike-linear-rack", statement: "The rack tail falls along the snail's ray and the teeth fall that times the rack ratio (arc lengths; the chord sag of the tail's arc is neglected); the hook passes tooth j's tip at fall j·p − c." },
  { id: "strike-force-held", statement: "The rack's tail is held on the snail by the declared force (gravity or a spring) toward the fall; round 11's camReengages decides it drives the rack onto the step (cam-lift-off otherwise)." },
  { id: "strike-linear-profiles", statement: "The gathering pallet gathers one tooth a turn, linearly over its stroke, and one pin a turn lifts the hammer tail linearly from pinOn and drops it at pinOff; the train locks when the rack is home at a turn's end." },
  { id: "cam-quasi-static", statement: "Quasi-static parts: the rack's fall and the hammer's flight take no train travel, the inertia of the rack, hammer and train is neglected, and the contacts are frictionless." },
  { id: "strike-no-bounce", statement: "No bounce: the rack lands on its step and stays, and a dropped hammer strikes the bell once and comes back to rest at its gap, its tail dipping gap × tailRatio below its rest line in the blow." },
];

const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
export const strikeDigest = (w: Omit<StrikeWitness, "digest">) => sha(w);

// ---------------------------------------------------------------- stored numbers
const G = 2 ** 30;
/** One 2^-30 step outward past the grid point at or beyond. */
const store = (x: I): I => [Math.floor(x[0] * G - 1) / G, Math.ceil(x[1] * G + 1) / G];
const asI = (x: number | readonly [number, number]): I => (typeof x === "number" ? [x, x] : [x[0], x[1]]);
const div = (a: I, b: I) => mul(a, recip(b));
/** Engine margin on its own decisions. */
const M = 1e-9;
/** Most teeth an hour may release before the proof stops (rack-overrun). */
export const STRIKE_MAX_TEETH = 24;

const HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const wearOf = (f: StrikeFixture, k: number) => f.stepWear?.[String(k)] ?? 0;
const shiftOf = (f: StrikeFixture, k: number) => f.edgeShift?.[String(k)] ?? 0;

export function strikeFixtureProblem(f: StrikeFixture): string | null {
  const fin = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  const t = asI(f.rackForce);
  const nums = [f.snailOuter, f.stepDepth, f.tailRest, f.rackRatio, f.rackPitch, f.hookLead, f.snailPhase, f.warnPlay, t[0], t[1], f.gatherOn, f.gatherOff, f.pinOn, f.pinOff, f.liftRate, f.hammerGap, f.restMargin, f.minLift, f.tailRatio, f.pinClear, f.resolution];
  if (!nums.every(fin)) return "every dimension must be finite";
  for (const rec of [f.stepWear, f.edgeShift]) if (rec !== undefined) {
    if (typeof rec !== "object" || rec === null) return "wear and shifts are records by hour";
    for (const [k, v] of Object.entries(rec)) if (!HOURS.map(String).includes(k) || !fin(v)) return "wear and shifts are finite numbers keyed by hour 1..12";
  }
  if (!(f.stepDepth > 0 && f.rackRatio > 0 && f.rackPitch > 0 && f.hookLead > 0 && f.hookLead < f.rackPitch)) return "step depth, rack ratio and pitch must be above 0, and the hook's lead inside a pitch";
  if (!(f.warnPlay >= 0 && f.warnPlay < 15)) return "the warning's play must be in [0, 15)°";
  if (!(Math.abs(f.snailPhase) < 30)) return "the snail's phase must be under 30°";
  for (const k of HOURS) {
    const r = f.snailOuter - (k - 1) * f.stepDepth - wearOf(f, k);
    if (!(r > 0)) return `step ${k} must keep a radius above 0`;
    if (!(r < f.tailRest)) return `step ${k} must sit inside the tail's rest radius`;
    if (!(Math.abs(shiftOf(f, k)) < 15)) return "each rise may move under 15°";
  }
  if (!(t[0] <= t[1])) return "the force interval must have lo ≤ hi";
  if (!(f.gatherOn > 0 && f.gatherOn < f.gatherOff && f.gatherOff < 360)) return "the gathering stroke must lie inside the turn";
  if (!(f.resolution >= 0.5 && f.resolution <= 30 && Number.isInteger(360 / f.resolution))) return "the resolution must divide 360 into whole cells, 0.5° to 30°";
  if (!(f.pinOn > 0 && f.pinOn < f.pinOff && f.pinOff < 360 - f.resolution)) return "the pin's lift must lie inside the turn, ending a cell before it";
  if (!(f.liftRate > 0 && f.tailRatio > 0 && f.restMargin >= 0 && f.minLift >= 0)) return "the lift rate and tail ratio must be above 0, the margins at least 0";
  return null;
}

/** The rise leaving step k (k = 0..12; E_0 = E_12 − 360 = −15 + shift_12), stored. */
function riseOf(f: StrikeFixture, k: number): I {
  return store(add(pt(k === 0 ? -15 : (k - 1) * 30 + 15), pt(shiftOf(f, k === 0 ? 12 : k))));
}
/** Step k's radius, fall, z and teeth, stored. */
function stepOf(f: StrikeFixture, k: number): StrikeStep {
  const radius = store(sub(sub(pt(f.snailOuter), mul(pt(k - 1), pt(f.stepDepth))), pt(wearOf(f, k))));
  const fall = store(mul(sub(pt(f.tailRest), radius), pt(f.rackRatio)));
  const z = store(div(add(fall, pt(f.hookLead)), pt(f.rackPitch)));
  return { step: k, from: riseOf(f, k - 1), to: riseOf(f, k), radius, fall, z, teeth: [Math.floor(z[0] - M), Math.floor(z[1] + M)] };
}
/** The tail's landing at hour h: the window and the steps it touches. */
export function strikeLanding(f: StrikeFixture, h: number): StrikeLanding {
  const c = add(pt((h - 1) * 30), pt(f.snailPhase)), lo = store(sub(c, pt(f.warnPlay))), hi = store(add(c, pt(f.warnPlay)));
  const steps: StrikeStep[] = [];
  let inside = 0;
  for (const k of HOURS) {
    const s = stepOf(f, k);
    for (const m of [-360, 0, 360]) {
      if (!(hi[1] > s.from[0] + m - M && lo[0] < s.to[1] + m + M)) continue;
      steps.push(s);
      if (lo[0] > s.from[1] + m + M && hi[1] < s.to[0] + m - M) inside++;
      break;
    }
  }
  return { lo, hi, steps, decided: steps.length === 1 && inside === 1 };
}

/** The rack as a one-hinge follower held by the declared force at a unit radius: camReengages' stand-in. */
function rackChain(f: StrikeFixture): PlanarChain {
  const t = asI(f.rackForce);
  return {
    ground: "frame", driver: "snail", links: [{ id: "frame" }, { id: "snail" }, { id: "rack" }],
    joints: [
      { id: "snail", kind: "R", a: "frame", b: "snail", at: { a: [0, 2], b: [0, 0] } },
      { id: "rack-arbor", kind: "R", a: "frame", b: "rack", at: { a: [0, 0], b: [0, 0] } },
      { id: "tail", kind: "C", a: "snail", b: "rack", closure: "force", point: [1, 0],
        path: [{ kind: "line", from: [0, -1], to: [0, -2] }],
        hold: { cam: "left", on: "rack-arbor", spring: { rate: 0, preload: [t[0], t[1]], at: [1, 0], dir: [0, 1] }, maxSpeed: 1 } },
    ],
  };
}

/** One cell of turn `turn` (1..n) over [t0, t1] degrees, for an hour releasing n teeth from fall F. */
function cellOf(f: StrikeFixture, n: number, F: I, turn: number, t0: number, t1: number): StrikeCell {
  const stroke = sub(pt(f.gatherOff), pt(f.gatherOn));
  const fr = (t: number, end: 0 | 1) => Math.max(0, Math.min(1, div(sub(pt(t), pt(f.gatherOn)), stroke)[end]));
  const frac: I = [fr(t0, 0), fr(t1, 1)];
  const top: I = turn === 1 ? F : mul(pt(n - turn + 1), pt(f.rackPitch)), bottom = mul(pt(n - turn), pt(f.rackPitch));
  const x = store(sub(top, mul(sub(top, bottom), frac)));
  const gather = t1 > f.gatherOn && t0 < f.gatherOff, lifting = t1 > f.pinOn && t0 < f.pinOff, blow = t0 < f.pinOff && f.pinOff <= t1;
  const rate = pt(f.liftRate);
  let lift: I = pt(0);
  if (blow) lift = [0, mul(rate, sub(pt(f.pinOff), pt(f.pinOn)))[1]];
  else if (lifting) lift = [t0 <= f.pinOn ? 0 : mul(rate, sub(pt(t0), pt(f.pinOn)))[0], mul(rate, sub(pt(t1), pt(f.pinOn)))[1]];
  const L = store(lift), head = store(add(pt(f.hammerGap), L));
  const phase: StrikePhase = blow ? "blow" : turn === n && t1 === 360 ? "lock" : gather && lifting ? "gather-lift" : gather ? "gather" : lifting ? "lift" : "run";
  return { turn, t: [t0, t1], x, lift: L, head, phase };
}
/** The tail's clearance over the releasing pin in the blow, stored: pinClear − gap·tailRatio. */
const tailClearance = (f: StrikeFixture) => store(sub(pt(f.pinClear), mul(pt(f.hammerGap), pt(f.tailRatio))));

function walkHour(f: StrikeFixture, h: number, chain: PlanarChain): StrikeHour {
  const landing = strikeLanding(f, h), base = { hour: h, landing };
  if (!landing.decided) return { ...base, cells: [], stop: "step-edge-unresolved", stopCell: null, blows: null };
  const s = landing.steps[0]!;
  if (s.teeth[0] !== s.teeth[1]) return { ...base, cells: [], stop: "tooth-edge-unresolved", stopCell: null, blows: null };
  const n = s.teeth[0];
  if (n > STRIKE_MAX_TEETH) return { ...base, cells: [], stop: "rack-overrun", stopCell: null, blows: null };
  const re = s.fall[1] > 0 ? camReengages(chain, "tail", 0, s.fall[1]) : null;
  if (!re?.driven) return { ...base, cells: [], stop: "cam-lift-off", stopCell: null, blows: null };
  const cells: StrikeCell[] = [], per = Math.round(360 / f.resolution), clear = tailClearance(f);
  let blows = 0;
  for (let turn = 1; turn <= n; turn++) for (let j = 0; j < per; j++) {
    const t0 = j * f.resolution, t1 = j + 1 === per ? 360 : (j + 1) * f.resolution, c = cellOf(f, n, s.fall, turn, t0, t1);
    if (c.head[1] < -M) return { ...base, cells, stop: "contact", stopCell: { ...c, contact: "bell" }, blows: null };
    if (!(c.head[0] > M)) return { ...base, cells, stop: "contact-possible", stopCell: { ...c, contact: "bell" }, blows: null };
    if (c.phase === "blow") {
      if (clear[1] < -M) return { ...base, cells, stop: "contact", stopCell: { ...c, contact: "pin" }, blows: null };
      if (!(clear[0] > M)) return { ...base, cells, stop: "contact-possible", stopCell: { ...c, contact: "pin" }, blows: null };
      blows++;
    }
    cells.push(c);
  }
  return { ...base, cells, stop: "certified", stopCell: null, blows };
}

const band = (r: I, required: number, strict: boolean): RequirementStatus =>
  (strict ? r[0] > required : r[0] >= required) ? "met" : (strict ? r[1] <= required : r[1] < required) ? "short" : "not_proven";
/** The rows: one per hour, then the hammer's three. */
export function strikeRows(f: StrikeFixture, hours: readonly StrikeHour[]): StrikeRow[] {
  const rows: StrikeRow[] = hours.map((hr) => {
    const h = hr.hour, steps = hr.landing.steps;
    let achieved: readonly [number | null, number | null];
    if (hr.stop === "certified") achieved = [hr.blows!, hr.blows!];
    else if (hr.stop === "step-edge-unresolved" || hr.stop === "tooth-edge-unresolved" || hr.stop === "rack-overrun")
      achieved = [Math.min(...steps.map((s) => s.teeth[0])), Math.max(...steps.map((s) => s.teeth[1]))];
    else if (hr.stop === "cam-lift-off") achieved = [0, Math.max(...steps.map((s) => s.teeth[1]))];
    else achieved = [0, null];
    const [lo, hi] = achieved;
    const status: RequirementStatus = lo === h && hi === h ? "met" : (hi !== null && hi < h) || lo! > h ? "short" : "not_proven";
    return { id: "strikes-exactly-h", hour: h, requirement: `Strikes exactly ${h} blow${h > 1 ? "s" : ""} at ${h} o'clock`, unit: "blows", required: h, achieved, status };
  });
  const gap = store(pt(f.hammerGap)), lift = store(mul(pt(f.liftRate), sub(pt(f.pinOff), pt(f.pinOn)))), clear = tailClearance(f);
  rows.push({ id: "hammer-rest-margin", requirement: "Between blows the hammer rests off the bell by the margin", unit: "mm", required: f.restMargin, achieved: gap, status: band(gap, f.restMargin, false) });
  rows.push({ id: "hammer-lift", requirement: "Each blow lifts the hammer's head at least the required lift", unit: "mm", required: f.minLift, achieved: lift, status: band(lift, f.minLift, false) });
  rows.push({ id: "tail-clears-pin", requirement: "In the blow the hammer's tail clears the releasing pin, so the head lands on the bell", unit: "mm", required: 0, achieved: clear, status: band(clear, 0, true) });
  return rows;
}
export const strikeVerdict = (hours: readonly StrikeHour[]): MoveVerdict =>
  hours.some((h) => h.stop === "contact") ? "blocked" : hours.length && hours.every((h) => h.stop === "certified") ? "clear" : "not_proven";

/** Prove the strike at every hour 1..12. */
export function checkStrike(f: StrikeFixture): StrikeAnswer {
  const problem = strikeFixtureProblem(f), chain = problem ? null : rackChain(f);
  const hours: StrikeHour[] = chain ? HOURS.map((h) => walkHour(f, h, chain)) : [];
  const verdict: MoveVerdict = problem ? "not_proven" : strikeVerdict(hours);
  const at = hours.find((h) => h.stop === "contact") ?? hours.find((h) => h.stop !== "certified") ?? null;
  let k = 0;
  while (k < hours.length && hours[k]!.stop === "certified") k++;
  const claims: StrikeClaims = {
    verdict, stop: problem ? "fixture-invalid" : at?.stop ?? "certified", stopHour: at?.hour ?? null,
    requested: [0, 12], verified: [0, k], stopCell: at?.stopCell ?? null, rows: problem ? [] : strikeRows(f, hours),
  };
  const body: Omit<StrikeWitness, "digest"> = { schema: STRIKE_SCHEMA, fixture: f, hours, claims, assumes: STRIKE_ASSUMES };
  return { kind: "strike", ...claims, hours, assumes: STRIKE_ASSUMES, witness: { ...body, digest: strikeDigest(body) } };
}

/** Whether an answer was proven for this fixture: a fixture changed after the check makes it stale. */
export const strikeCurrent = (answer: StrikeAnswer, f: StrikeFixture) => canonicalJson(answer.witness.fixture) === canonicalJson(f);

/** The rack's fall and the head's lift at train travel γ of hour h, midpoints of the stored bands (for drawing only). */
export function strikePoseAt(answer: StrikeAnswer, h: number, gamma: number): { x: number; lift: number; cell: StrikeCell } | null {
  const hr = answer.hours.find((x) => x.hour === h);
  if (!hr) return null;
  for (const c of hr.cells) {
    const g0 = (c.turn - 1) * 360 + c.t[0], g1 = (c.turn - 1) * 360 + c.t[1];
    if (gamma >= g0 && gamma <= g1) {
      const k = g1 > g0 ? (gamma - g0) / (g1 - g0) : 0;
      return { x: c.x[1] + (c.x[0] - c.x[1]) * k, lift: c.phase === "blow" ? 0 : (c.lift[0] + c.lift[1]) / 2, cell: c };
    }
  }
  return null;
}

/**
 * The toy's fixture (№ 67) and its presets: a healthy strike (every hour met), the 6 o'clock step worn 0.8 mm deeper
 * (the rack falls one tooth further: 7 blows, short), the hammer set too close (its head rests 0.2 mm into the bell:
 * Blocked at rest), the rise leaving step 6 moved to the edge of the warning's play (6 or 7: not proven), and the
 * hammer set too far (its tail dips onto the releasing pin: Blocked at the first blow).
 */
export const STRIKE_BASE: StrikeFixture = {
  snailOuter: 20, stepDepth: 1, tailRest: 21, rackRatio: 2, rackPitch: 2, hookLead: 1, snailPhase: 0, warnPlay: 5,
  rackForce: [0.3, 0.5], gatherOn: 40, gatherOff: 140, pinOn: 200, pinOff: 260, liftRate: 0.1, hammerGap: 1,
  restMargin: 0.5, minLift: 4, tailRatio: 0.5, pinClear: 1.5, resolution: 15,
};
export const STRIKE_PRESETS: Readonly<Record<"healthy" | "worn-six" | "too-close" | "edge" | "tail-clash", Partial<StrikeFixture>>> = {
  healthy: {},
  "worn-six": { stepWear: { "6": 0.8 } },
  "too-close": { hammerGap: -0.2 },
  edge: { edgeShift: { "6": -10 } },
  "tail-clash": { hammerGap: 4 },
};
