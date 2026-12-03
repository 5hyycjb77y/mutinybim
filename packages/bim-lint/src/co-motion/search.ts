/**
 * Door timings for one departure: the timeline each choreography makes, its projected aperture area-time, the
 * earliest the truck can roll and the earliest the door can close behind it, found two ways over the same grid:
 * a search that assumes later is always safer (bisection), and exhaustive enumeration that assumes nothing. The two
 * must agree (IDEA-233: a small option set is checked by enumeration).
 */
import { buildClock, doorProfile, truckProfile, type Profile } from "./profile";
import { certifyTimeline, type CertifyOptions, type CoMotionScene, type RuleReceipt, type StepResult } from "./certificate";

export interface Choreography {
  readonly strokeS: number;
  readonly qPart: number;
  readonly tOpen: number;
  readonly tGo: number;
  readonly tClose: number;
}

export interface Staging {
  readonly accelMmS2: number;
  readonly vmaxMmS: number;
  /** Clock step (s). Breaks are always added as samples. */
  readonly dt: number;
  /** Slide (mm) at which the truck is past everything it could meet (its rear beyond the head plus the clearance). */
  readonly exitSlideMm: number;
  /** Projected aperture (m²) at a fold_q. */
  readonly areaM2: (q: number) => number;
}

export interface Timeline {
  readonly door: Profile;
  readonly truck: Profile;
  readonly times: number[];
  readonly doorClosedAt: number;
  readonly truckExitAt: number;
}

/** When the truck's slide reaches `slide` (a break of the profile when it is the truck's exit). */
export function timeAtSlide(truck: Profile, tGo: number, slide: number): number {
  const exact = truck.breaks.find((b) => b >= tGo && truck.at(b) === slide);
  if (exact !== undefined) return exact;
  let lo = tGo;
  let hi = tGo + 1;
  while (truck.at(hi) < slide) {
    hi = tGo + (hi - tGo) * 2;
    // A profile that holds short of the slide (the truck's exit) never reaches it (found by the independent review).
    if (hi - tGo > 1e7) throw new Error(`the truck never reaches slide ${slide} mm (it holds at ${truck.at(hi)} mm)`);
  }
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (truck.at(mid) < slide) lo = mid;
    else hi = mid;
  }
  return hi;
}

export function timelineOf(c: Choreography, st: Staging): Timeline {
  const door = doorProfile({ tOpen: c.tOpen, strokeS: c.strokeS, qPart: c.qPart, tClose: c.tClose });
  const truck = truckProfile({ tGo: c.tGo, accelMmS2: st.accelMmS2, vmaxMmS: st.vmaxMmS, exitSlideMm: st.exitSlideMm });
  const doorClosedAt = door.breaks[door.breaks.length - 1] ?? c.tOpen;
  const truckExitAt = timeAtSlide(truck, c.tGo, st.exitSlideMm);
  const t0 = Math.min(c.tOpen, c.tGo);
  const t1 = Math.max(doorClosedAt, truckExitAt);
  return { door, truck, times: buildClock(t0, t1, st.dt, [door, truck]), doorClosedAt, truckExitAt };
}

/** ∫ A(fold_q(t)) dt over the door event, m²·s (composite Simpson on each linear piece of the door profile). */
export function areaTime(door: Profile, areaM2: (q: number) => number): number {
  const b = door.breaks;
  let total = 0;
  for (let i = 0; i + 1 < b.length; i++) {
    const t0 = b[i]!;
    const t1 = b[i + 1]!;
    const n = Math.max(2, 2 * Math.ceil((t1 - t0) / 0.01));
    const h = (t1 - t0) / n;
    let s = areaM2(door.at(t0)) + areaM2(door.at(t1));
    for (let j = 1; j < n; j++) s += (j % 2 ? 4 : 2) * areaM2(door.at(t0 + j * h));
    total += (s * h) / 3;
  }
  return total;
}

export interface Evaluation {
  readonly choreo: Choreography;
  readonly certified: boolean;
  /** The first step that wasn't certified, when any. */
  readonly failure?: StepResult;
  readonly areaTimeM2s: number;
  readonly delayS: number;
  readonly truckExitAt: number;
  readonly doorClosedAt: number;
  readonly steps: number;
  /** The rule the timeline was judged by; a certificate only when `rule.reviewed`. */
  readonly rule: RuleReceipt;
}

export interface SearchContext {
  readonly scene: CoMotionScene;
  readonly staging: Staging;
  readonly options?: CertifyOptions;
  /** How many full timelines were certified (for receipts). */
  evaluations: number;
  readonly memo: Map<string, Evaluation>;
}

export function searchContext(scene: CoMotionScene, staging: Staging, options?: CertifyOptions): SearchContext {
  return { scene, staging, ...(options ? { options } : {}), evaluations: 0, memo: new Map() };
}

const keyOf = (c: Choreography) => `${c.strokeS}|${c.qPart}|${c.tOpen}|${c.tGo}|${c.tClose}`;

export function evaluate(ctx: SearchContext, c: Choreography): Evaluation {
  const key = keyOf(c);
  const hit = ctx.memo.get(key);
  if (hit) return hit;
  const tl = timelineOf(c, ctx.staging);
  const r = certifyTimeline(ctx.scene, tl.times, tl.door, tl.truck, { ...ctx.options, stopAtFirstFailure: true });
  ctx.evaluations++;
  const out: Evaluation = {
    choreo: c, certified: r.certified, ...(r.firstFailure ? { failure: r.firstFailure } : {}),
    areaTimeM2s: areaTime(tl.door, ctx.staging.areaM2), delayS: c.tGo, truckExitAt: tl.truckExitAt, doorClosedAt: tl.doorClosedAt, steps: r.steps.length, rule: r.rule,
  };
  ctx.memo.set(key, out);
  return out;
}

export interface Grid {
  readonly strokeS: readonly number[];
  readonly qPart: readonly number[];
  readonly tOpen: readonly number[];
  readonly tGo: readonly number[];
  readonly tClose: readonly number[];
}

export interface FrontierPoint {
  readonly choreo: Choreography;
  readonly delayS: number;
  readonly areaTimeM2s: number;
}

/** The points no other point beats on both delay and area-time (ties kept once, the earlier found). */
export function paretoFront(points: readonly FrontierPoint[]): FrontierPoint[] {
  const sorted = [...points].sort((a, b) => a.delayS - b.delayS || a.areaTimeM2s - b.areaTimeM2s);
  const out: FrontierPoint[] = [];
  let best = Infinity;
  for (const p of sorted) {
    if (p.areaTimeM2s < best - 1e-9) {
      out.push(p);
      best = p.areaTimeM2s;
    }
  }
  return out;
}

/** The least index i such that ok(values[i]), by bisection, assuming ok is monotone (false…false true…true). -1 if none. */
function firstTrue(values: readonly number[], ok: (v: number) => boolean): number {
  if (values.length === 0 || !ok(values[values.length - 1]!)) return -1;
  let lo = -1;
  let hi = values.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ok(values[mid]!)) hi = mid;
    else lo = mid;
  }
  return hi;
}

/**
 * The search: for each stroke, partial fold and opening offset, the earliest roll (door held open to the last close
 * in the grid), then the earliest close for that roll, both by bisection. Assumes later is always safer.
 */
export function optimise(ctx: SearchContext, grid: Grid): { candidates: FrontierPoint[]; front: FrontierPoint[] } {
  const candidates: FrontierPoint[] = [];
  const lastClose = grid.tClose[grid.tClose.length - 1]!;
  for (const strokeS of grid.strokeS) for (const qPart of grid.qPart) for (const tOpen of grid.tOpen) {
    const go = firstTrue(grid.tGo, (tGo) => evaluate(ctx, { strokeS, qPart, tOpen, tGo, tClose: lastClose }).certified);
    if (go < 0) continue;
    const tGo = grid.tGo[go]!;
    const close = firstTrue(grid.tClose, (tClose) => evaluate(ctx, { strokeS, qPart, tOpen, tGo, tClose }).certified);
    if (close < 0) continue;
    const e = evaluate(ctx, { strokeS, qPart, tOpen, tGo, tClose: grid.tClose[close]! });
    candidates.push({ choreo: e.choreo, delayS: e.delayS, areaTimeM2s: e.areaTimeM2s });
  }
  return { candidates, front: paretoFront(candidates) };
}

/** Every grid point certified in full; the front of the certified ones. Assumes nothing. */
export function exhaustive(ctx: SearchContext, grid: Grid): { feasible: FrontierPoint[]; front: FrontierPoint[]; evaluated: number } {
  const feasible: FrontierPoint[] = [];
  let evaluated = 0;
  for (const strokeS of grid.strokeS) for (const qPart of grid.qPart) for (const tOpen of grid.tOpen) for (const tGo of grid.tGo) for (const tClose of grid.tClose) {
    const e = evaluate(ctx, { strokeS, qPart, tOpen, tGo, tClose });
    evaluated++;
    if (e.certified) feasible.push({ choreo: e.choreo, delayS: e.delayS, areaTimeM2s: e.areaTimeM2s });
  }
  return { feasible, front: paretoFront(feasible), evaluated };
}
