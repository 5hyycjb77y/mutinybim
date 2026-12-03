/**
 * Motion on a shared clock: each mover's driving parameter as a function of time, the times where its motion
 * changes regime (`breaks`: a start, a stop, a hold, a reversal), and the clock that samples them.
 *
 * Between two neighbouring breaks every profile here is monotone, which is what the certificate needs: a step with
 * no break strictly inside it sees each parameter stay between its two sampled values.
 */

export interface Profile {
  /** The parameter's value at time `t` (seconds). */
  at(t: number): number;
  /** Times where the motion changes regime. Between neighbouring breaks the profile is monotone. */
  readonly breaks: readonly number[];
  /** Plain description for receipts. */
  readonly describe: string;
}

/** Linear between knots `(t, value)` (times strictly increasing), constant before the first and after the last. */
export function piecewiseLinear(knots: ReadonlyArray<readonly [number, number]>, describe = "piecewise linear"): Profile {
  if (knots.length === 0) throw new Error("a profile needs at least one knot");
  for (let i = 1; i < knots.length; i++) if (!(knots[i]![0] > knots[i - 1]![0])) throw new Error(`knot times must increase (${knots[i - 1]![0]} then ${knots[i]![0]})`);
  const ks = knots.map(([t, v]) => [t, v] as const);
  return {
    describe,
    breaks: ks.map(([t]) => t),
    at(t: number): number {
      if (t <= ks[0]![0]) return ks[0]![1];
      const last = ks[ks.length - 1]!;
      if (t >= last[0]) return last[1];
      let lo = 0;
      let hi = ks.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (ks[mid]![0] <= t) lo = mid;
        else hi = mid;
      }
      const [t0, v0] = ks[lo]!;
      const [t1, v1] = ks[hi]!;
      // Exact at the knots; between them the straight line.
      if (t === t0) return v0;
      return v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    },
  };
}

export interface DoorTiming {
  /** When the door starts to open (s, relative to the truck being ready to roll at t = 0). */
  readonly tOpen: number;
  /** Seconds for a full stroke, fold_q 0 to 1 (the door's speed; uniform travel is ASSUMED, read: p3-doors.json). */
  readonly strokeS: number;
  /** How far it opens, fold_q (partial fold when < 1). */
  readonly qPart: number;
  /** When it starts to close (s). If this comes before it reaches `qPart`, it reverses there. */
  readonly tClose: number;
}

/** The door's fold_q over time: open at the stroke rate to `qPart`, hold, close at the same rate. */
export function doorProfile(d: DoorTiming): Profile {
  if (!(d.strokeS > 0) || !(d.qPart > 0 && d.qPart <= 1)) throw new Error("stroke must be positive and qPart in (0, 1]");
  const rate = 1 / d.strokeS;
  const tFull = d.tOpen + d.qPart * d.strokeS;
  const describe = `door: opens at ${d.tOpen} s at 1/${d.strokeS} per s to fold_q ${d.qPart}, closes from ${d.tClose} s`;
  if (d.tClose <= d.tOpen) return piecewiseLinear([[d.tOpen, 0]], describe);
  if (d.tClose < tFull) {
    // Reverses before reaching qPart.
    const qRev = (d.tClose - d.tOpen) * rate;
    return piecewiseLinear([[d.tOpen, 0], [d.tClose, qRev], [d.tClose + qRev * d.strokeS, 0]], describe);
  }
  if (d.tClose === tFull) return piecewiseLinear([[d.tOpen, 0], [tFull, d.qPart], [tFull + d.qPart * d.strokeS, 0]], describe);
  return piecewiseLinear([[d.tOpen, 0], [tFull, d.qPart], [d.tClose, d.qPart], [d.tClose + d.qPart * d.strokeS, 0]], describe);
}

export interface TruckMotion {
  /** When the truck starts to roll (s). The dispatch delay is this minus 0 (the truck is ready at t = 0). */
  readonly tGo: number;
  /** Acceleration from rest, mm/s² (ASSUMED). */
  readonly accelMmS2: number;
  /** Top speed through the door, mm/s (ASSUMED). */
  readonly vmaxMmS: number;
  /**
   * The slide (mm) at which the truck is past everything it could meet. From then on it holds there: it is out of the
   * scene. Without it a cruising truck passes the kernel's ±131072 mm pose limit and every later step is sampled-only.
   */
  readonly exitSlideMm?: number;
}

/** The truck's slide (mm travelled toward the exterior) over time: at rest, constant acceleration, then constant speed. Never reverses. */
export function truckProfile(m: TruckMotion): Profile {
  if (!(m.accelMmS2 > 0) || !(m.vmaxMmS > 0)) throw new Error("acceleration and top speed must be positive");
  if (m.exitSlideMm !== undefined && !(m.exitSlideMm > 0)) throw new Error("the exit slide must be positive");
  const tCruise = m.tGo + m.vmaxMmS / m.accelMmS2;
  const sCruise = (m.vmaxMmS * m.vmaxMmS) / (2 * m.accelMmS2);
  const roll = (t: number): number => {
    if (t <= m.tGo) return 0;
    if (t <= tCruise) {
      const dt = t - m.tGo;
      return 0.5 * m.accelMmS2 * dt * dt;
    }
    return sCruise + m.vmaxMmS * (t - tCruise);
  };
  const exit = m.exitSlideMm;
  // When the truck reaches its exit, in closed form for each regime.
  const tExit = exit === undefined ? undefined
    : exit <= sCruise ? m.tGo + Math.sqrt((2 * exit) / m.accelMmS2) : tCruise + (exit - sCruise) / m.vmaxMmS;
  const breaks = [m.tGo, tCruise];
  if (tExit !== undefined) {
    if (tExit < tCruise) breaks.splice(1, 1, tExit);
    else if (tExit > tCruise) breaks.push(tExit);
  }
  return {
    describe: `truck: rolls at ${m.tGo} s, ${m.accelMmS2 / 1000} m/s² to ${m.vmaxMmS / 1000} m/s${exit === undefined ? "" : `, out of the scene at ${exit} mm`}`,
    breaks,
    at(t: number): number {
      if (tExit !== undefined && t >= tExit) return exit!;
      return roll(t);
    },
  };
}

/** A profile that never moves. */
export function still(value: number): Profile {
  return { describe: `still at ${value}`, breaks: [], at: () => value };
}

/**
 * The clock: from `t0` to `t1` every `dt` seconds, plus (by default) every break of every profile inside the range,
 * so that no regime change falls strictly between two samples. Grid times are rounded to the microsecond (they are
 * artificial); breaks are kept exactly as the profiles compute them, and a grid time within a nanosecond of a break
 * gives way to the break.
 */
export function buildClock(t0: number, t1: number, dt: number, profiles: readonly Profile[], insertBreaks = true): number[] {
  if (!(dt > 0) || !(t1 > t0)) throw new Error("the clock needs dt > 0 and t1 > t0");
  const r = (t: number) => Math.round(t * 1e6) / 1e6;
  const grid: number[] = [];
  const n = Math.round((t1 - t0) / dt);
  for (let i = 0; i <= n; i++) grid.push(i === 0 ? t0 : r(Math.min(t1, t0 + i * dt)));
  grid.push(t1);
  const breaks = insertBreaks ? profiles.flatMap((p) => p.breaks.filter((b) => b > t0 && b < t1)) : [];
  const all = [...grid.map((t) => ({ t, exact: t === t0 || t === t1 })), ...breaks.map((t) => ({ t, exact: true }))].sort((a, b) => a.t - b.t);
  const out: Array<{ t: number; exact: boolean }> = [];
  for (const e of all) {
    const prev = out[out.length - 1];
    if (prev && Math.abs(e.t - prev.t) <= 1e-9) {
      if (e.t === prev.t) {
        prev.exact ||= e.exact;
        continue;
      }
      if (e.exact && !prev.exact) out[out.length - 1] = e;
      else if (e.exact && prev.exact) out.push(e);
      continue;
    }
    out.push(e);
  }
  return out.map((e) => e.t);
}

/** Breaks that fall strictly inside (t0, t1), compared exactly. */
export function breaksInside(profiles: readonly Profile[], t0: number, t1: number): number[] {
  const out: number[] = [];
  for (const p of profiles) for (const b of p.breaks) if (b > t0 && b < t1) out.push(b);
  return out;
}
