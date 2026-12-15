// SPDX-License-Identifier: Apache-2.0
/**
 * The material rows of an elastic proof (round 18): model validity, design margin against yield, first-cycle yield
 * (Langer) and fatigue (Goodman), from stress enclosures and signed stress histories. Every elastic proof (the notch
 * stage here, the elastica and the flexspline lanes) calls this one module, so the rows mean the same thing in every
 * answer. Design: WORKSHOP-DESIGN/ELASTIC-GAP-MAP-2026-12-14.md and its reviews; Astra's pre-round rules win.
 *
 * Units: MPa throughout (1 MPa = 1 N/mm²); strain is dimensionless. Every number is an outward-rounded interval
 * (interval.ts). Material bands mean "the true value lies in here": met needs the worst band end, short the best.
 *
 * The rules, exactly:
 *   model-validity       peak equivalent stress ≤ material.reversibleLimit, with NO factor. The gate on the model
 *                        itself: above it the elastic, retraceable model is not the physics, so every other row that
 *                        reads its stresses is not proven, and so is return home (the caller's rule).
 *   design-margin-yield  peak von Mises ≤ Sy / ny.
 *   first-cycle-yield    Langer: |σm| + σa ≤ Sy / ny, per fixed material point. |σm| + σa is max(|σmax|, |σmin|)
 *                        exactly, and is computed that way (one interval, no dependency between σm and σa).
 *   fatigue              Goodman: nf·(σa / Se' + max(0, σm) / Sut) ≤ 1 on the derated endurance Se'
 *                        (Se' = ka·kb·kc·kd·ke·Se / Kf for Marin, or the record's own value for a component record).
 *                        Plus one sub-cycle envelope term, nf·max(0, σmax) / Sut ≤ 1 (see "cycles" below): the row's
 *                        value is the larger of the two. It can only make the row stricter.
 *                        A knee record supports any life. A finite record (Sf at N cycles) supports only "≥ M units"
 *                        with M·cyclesPerUnit ≤ N; an "infinite life" claim on it is refused (not proven).
 *   Validity first: when model-validity is not met, the other three are not proven (the paperclip: a mangled clip
 *   must never get a crisp infinite-life row from stresses its model cannot vouch for).
 *   No defaults: a missing or malformed ny, nf or reversibleLimit gives not_proven with the reason. A factor is a
 *   decision input ≥ 1: changing it regrades the same stresses and never changes them.
 *
 * Grading: an enclosure v against an allowable band [a0, a1]: met if v.hi ≤ a0, short if v.lo > a1, else not_proven.
 * The row's `limit` is a0, the allowable a reader can rely on.
 *
 * Cycles (signed histories, never rectified). A StressHistory is the signed stress at ONE fixed material point over
 * ONE declared cycle, each sample an enclosure. The reduction takes σmax = [max of lows, max of highs] and
 * σmin = [min of lows, min of highs] (both outward: the true extremes of the sampled history lie inside), then
 * σm = (σmax + σmin)/2 and σa = (σmax − σmin)/2 with σa's low end clamped at 0 (σa ≥ 0 always). Rectifying first
 * would turn −100, 0, +100 (amplitude 100) into a pulse of amplitude 50: we never take |σ| before the reduction.
 * A history whose samples prove more than one rise and one fall (counted cyclically with non-overlapping
 * enclosures only) holds sub-cycles. For a knee record they are covered by the row as it stands: any sub-cycle inside
 * [σmin, σmax] has a Goodman value at most max(main cycle's, max(0, σmax)/Sut) (the value is linear in the
 * sub-cycle's amplitude once its mean is pushed to the top), which is why the envelope term is in the row. For a
 * finite record the count matters (each sub-cycle uses up life): see "Rainflow and Miner" below. Between samples the
 * stress is taken to move monotonically (the caller's sampling assumption, to be listed in its `assumes`).
 *
 * Rainflow and Miner (multi-reversal histories on a finite record). rainflow() is ASTM E1049-85 (reapproved 2017)
 * §5.4.4, rainflow counting for a repeating history, on interval samples: the turning points are read cyclically,
 * the sequence is rotated to start at the highest peak, and the three-point rule counts full cycles (X ≥ Y: Y is a
 * cycle), so every peak pairs with exactly one valley and n peaks give n full cycles. On intervals:
 *  - Turning points. A proven turn needs non-overlapping enclosures (provenTurns). Where enclosures overlap a
 *    reversal can neither be proven nor ruled out, so the COUNT is taken at its worst: maxTurns() is the largest
 *    number of turning points any sequence inside the enclosures can have (each sample at an end of its enclosure,
 *    which never lowers the count; a dynamic program over the two ends and the direction). The history is charged
 *    maxTurns/2 full cycles per declared cycle, never the proven count when the two differ.
 *  - Values. A proven peak is the hull of its run's samples' maxima, [max of lows, max of highs]; a valley likewise.
 *  - Pairing. Where a range comparison X ≥ Y is undecided the pairing is not unique. Every admissible pairing (and
 *    every unproven sub-cycle) joins one peak ≤ σmax to one valley ≥ σmin, and Goodman's value grows with the peak
 *    and falls with the valley when the derated endurance lies below Sut (checked: else refused). So the worst
 *    admissible cycle is the main cycle (σmax, σmin), whatever the pairing, and the worst admissible count is
 *    maxTurns/2. The cycle list is reported when every comparison was decided (`decided: true`); the row's figures
 *    use only the worst cycle and the worst count, so an undecided pairing never matters to the answer.
 * Miner's sum (Palmgren–Miner linear damage) is DECLARED with the life claim (life.miner: the critical sum and its
 * source), never defaulted. With one S–N point (Sf at N cycles) and a monotone S–N curve, a cycle within Goodman's
 * allowable (nf·(σa/Se' + max(0, σm)/Sut) ≤ 1) lasts at least N cycles, so it is charged at most 1/N:
 *   D ≤ (maxTurns/2)·cyclesPerUnit·units / N.  met when that bound is ≤ the declared sum and the worst cycle is within
 *   the allowable; short when the main cycle is proven past the allowable (each such cycle costs more than 1/N) and
 *   cyclesPerUnit·units/N alone reaches the declared sum; otherwise not proven. RAINFLOW_ASSUMES lists both
 *   assumptions for the caller's `assumes`. A single proven rise and fall is never rainflow-counted: that path is
 *   unchanged, byte for byte.
 *
 * E factored out (displacement-controlled parts). When the motion imposes the deformation, strain is known without
 * E, and stress is E times it. Work in strain and multiply by E once, after the cycle reduction
 * (reduceStrainHistory): reducing E·ε samples one by one lets each sample take its own E from the band. The t³/t²
 * trap: never get stress through a stiffness. A leaf pushed δ by a tip force has F = E·b·t³·δ/(4L³) and
 * σ = 6FL/(b·t²); in intervals t³/t² does not cancel, and ±5 % on t becomes about ±25 % on σ. From strain,
 * σ = E·3tδ/(2L²): ±5 % stays ±5 % (cantileverSurfaceStrain). The helpers below are the strain forms.
 */
import type { Band, Cited, ElasticMaterial, ElasticRow, ElasticRowId, RowStatus, SafetyFactors, StressHistory } from "./elastic-types";
import { add, mul, neg, powI, pt, recip, scale, sqr, sqrtI, sub, type I } from "./interval";

const isBand = (x: unknown): x is Band =>
  Array.isArray(x) && x.length === 2 && typeof x[0] === "number" && typeof x[1] === "number" && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[0] <= x[1];
const div = (a: I, b: I): I => mul(a, recip(b));
const imax = (a: I, b: I): I => [Math.max(a[0], b[0]), Math.max(a[1], b[1])];
const imin = (a: I, b: I): I => [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
const iabs = (a: I): I => (a[0] >= 0 ? a : a[1] <= 0 ? neg(a) : [0, Math.max(-a[0], a[1])]);
const pos = (a: I): I => [Math.max(0, a[0]), Math.max(0, a[1])];

/** Grade an enclosure against an allowable band: met, short or not_proven (see the header). */
export function grade(value: I, allow: I): RowStatus {
  if (!(value[0] <= value[1]) || !(allow[0] <= allow[1])) return "not_proven";
  return value[1] <= allow[0] ? "met" : value[0] > allow[1] ? "short" : "not_proven";
}
const row = (id: ElasticRowId, value: I, allow: I, unit: ElasticRow["unit"], why: string, status = grade(value, allow)): ElasticRow =>
  ({ id, status, value: [value[0], value[1]], limit: allow[0], unit, why });
/** A refusal: not_proven, the enclosure if one is known (else [0, 0]) and limit 0 (no allowable could be formed),
 *  flagged `refused` so a reader never takes the 0 for an allowable. */
const refuse = (id: ElasticRowId, unit: ElasticRow["unit"], why: string, value: I = [0, 0]): ElasticRow =>
  ({ id, status: "not_proven", value: [value[0], value[1]], limit: 0, unit, why, refused: true });
/** Whether a row's limit is a placeholder (a refusal), for rows built before the `refused` flag as well. */
export const rowRefused = (r: ElasticRow): boolean => r.refused === true;
/** A row's reading sense: "ge" for reach and stability margins, else "le" (the default when absent). */
export const rowSense = (r: ElasticRow): "le" | "ge" => r.sense ?? (r.id === "trace-reach" || r.id === "stability" ? "ge" : "le");

// ---------------------------------------------------------------- declarations
/** Why a declared safety factor can't be used, or null. Undeclared is a refusal, never a default. */
export function factorProblem(name: "ny" | "nf" | "nb", f: SafetyFactors | undefined): string | null {
  const x = f?.[name];
  if (x === undefined) return `safety factor ${name} not declared (no default)`;
  if (typeof x !== "number" || !Number.isFinite(x) || x < 1) return `safety factor ${name} must be a finite number ≥ 1`;
  return null;
}
const citedOk = (c: Cited | undefined, positive: boolean) =>
  !!c && isBand(c.band) && typeof c.source === "string" && c.source.length > 0 && (!positive || c.band[0] > 0);
/** Why a material record can't be used, or null. reversibleLimit is checked by the validity row itself. */
export function materialProblem(m: ElasticMaterial | undefined): string | null {
  if (!m || typeof m !== "object") return "no material record";
  for (const k of ["E", "Sy", "Sut", "density"] as const) if (!citedOk(m[k], true)) return `material ${k} must be a cited band above 0`;
  if (!citedOk(m.nu, false) || !(m.nu.band[0] >= 0 && m.nu.band[1] < 0.5)) return "material nu must be a cited band in [0, 0.5)";
  if (!(m.Sut.band[1] >= m.Sy.band[0])) return "material Sut must not lie below Sy";
  const e = m.endurance;
  if (!e || (e.kind !== "knee" && e.kind !== "finite")) return "material endurance must be a knee or a finite S–N point";
  if (e.kind === "knee" ? !citedOk(e.Se, true) : !(citedOk(e.Sf, true) && Number.isFinite(e.cycles) && e.cycles >= 1)) return "material endurance must be a cited band above 0 (and a finite record its cycle count)";
  const d = m.derating;
  if (!d || (d.kind !== "marin" && d.kind !== "component")) return "material derating must be Marin factors or a component-level record";
  if (d.kind === "marin" && !(["ka", "kb", "kc", "kd", "ke", "Kf"] as const).every((k) => citedOk(d[k], true))) return "every Marin factor and Kf must be a cited band above 0";
  if (d.kind === "marin" && !(d.Kf.band[0] >= 1)) return "the fatigue notch factor Kf must be at least 1";
  if (d.kind === "component" && !(typeof d.source === "string" && d.source.length > 0)) return "a component-level endurance must cite its source";
  return null;
}

/** The derated endurance: Se' (knee) or Sf' at its cycles (finite), MPa. */
export type DeratedEndurance = { readonly ok: true; readonly kind: "knee"; readonly Se: I } | { readonly ok: true; readonly kind: "finite"; readonly Se: I; readonly cycles: number } | { readonly ok: false; readonly why: string };
export function deratedEndurance(m: ElasticMaterial): DeratedEndurance {
  const p = materialProblem(m);
  if (p) return { ok: false, why: p };
  const e = m.endurance, base: I = e.kind === "knee" ? e.Se.band : e.Sf.band;
  let Se: I = [base[0], base[1]];
  const d = m.derating;
  if (d.kind === "marin") {
    for (const f of [d.ka, d.kb, d.kc, d.kd, d.ke]) Se = mul(Se, f.band);
    Se = div(Se, d.Kf.band);
  }
  return e.kind === "knee" ? { ok: true, kind: "knee", Se } : { ok: true, kind: "finite", Se, cycles: e.cycles };
}
/** Marin's surface factor ka = a·Sut^b (Shigley's Mechanical Engineering Design, 10th ed., eq. 6–19 and table 6–2:
 *  machined or cold-drawn a = 4.51, b = −0.265 with Sut in MPa). A helper for building a cited band, not a default. */
export const marinSurface = (a: number, b: number, Sut: I): I => mul(pt(a), powI(Sut, pt(b)));

// ---------------------------------------------------------------- stress and strain
/** von Mises for plane stress, √(σx² − σxσy + σy² + 3τ²), written (σx − σy/2)² + ¾σy² + 3τ² so every term is ≥ 0. */
export function vonMisesPlane(sx: I, sy: I, txy: I): I {
  return sqrtI(add(add(sqr(sub(sx, scale(0.5, sy))), scale(0.75, sqr(sy))), scale(3, sqr(txy))));
}
/** Surface strain of a beam of thickness t bent to curvature κ: ε = κ·t/2 (signed with κ). */
export const bendingSurfaceStrain = (t: I, kappa: I): I => scale(0.5, mul(kappa, t));
/** Root surface strain of a tip-loaded cantilever leaf pushed δ at its tip: ε = 3tδ/(2L²). Never via F = k·δ. */
export const cantileverSurfaceStrain = (t: I, L: I, delta: I): I => div(scale(1.5, mul(t, delta)), sqr(L));
/** Surface strain at either end of a fixed–guided leaf moved δ sideways: ε = 3tδ/L². Never via F = k·δ. */
export const guidedLeafSurfaceStrain = (t: I, L: I, delta: I): I => div(scale(3, mul(t, delta)), sqr(L));
/** Stress from strain: σ = Kt·E·ε (Kt the declared notch factor, 1 for none). E enters once. */
export const stressFromStrain = (E: I, eps: I, Kt: I = [1, 1]): I => mul(mul(E, Kt), eps);

// ---------------------------------------------------------------- cycles
/** One declared cycle at one fixed material point, reduced. MPa. */
export interface StressCycle {
  readonly point: string;
  readonly convention: string;
  readonly max: I;
  readonly min: I;
  readonly mean: I;
  readonly amp: I;
  readonly cyclesPerUnit: number;
  /** Turning points proven by non-overlapping enclosures, counted round the closed cycle: 2 for one rise and fall. */
  readonly turns: number;
  /** Rainflow count (ASTM E1049 §5.4.4), present only for a provably multi-reversal history (turns > 2). */
  readonly rainflow?: RainflowCount;
}
/** One rainflow full cycle: its peak and valley enclosures (MPa, or strain before E is applied). */
export interface RainflowCycle { readonly peak: Band; readonly valley: Band; readonly range: Band; readonly mean: Band }
export interface RainflowCount {
  /** Full cycles per declared cycle charged to fatigue: maxTurns / 2 (the worst admissible count). */
  readonly cycles: number;
  readonly provenTurns: number;
  readonly maxTurns: number;
  /** The E1049 cycle list on the proven turning points; `decided` is false where a range comparison was undecided
   *  (the list is then one admissible pairing, and only the worst cycle and count are used). */
  readonly list: readonly RainflowCycle[];
  readonly decided: boolean;
  readonly how: string;
}
/** The two assumptions a rainflow-and-Miner fatigue row rests on, for the caller's `assumes` ({ id, statement }). */
export const RAINFLOW_ASSUMES: readonly { readonly id: string; readonly statement: string }[] = [
  { id: "fatigue-rainflow", statement: "Multi-reversal histories are rainflow-counted (ASTM E1049-85 (2017) §5.4.4, repeating history) on interval samples; where enclosures overlap, the count is the largest number of reversals any sequence inside them can have, and every cycle is bounded by the main cycle (σmax, σmin)." },
  { id: "fatigue-miner", statement: "Palmgren–Miner linear damage, D ≤ the declared critical sum; with one S–N point (Sf at N cycles) and a monotone S–N curve, each cycle within Goodman's allowable is charged at most 1/N; sequence and mean-stress-relaxation effects are not modelled." },
];
/** A signed strain history (dimensionless), for parts whose motion imposes the deformation. */
export interface StrainHistory { readonly point: string; readonly convention: string; readonly samples: readonly Band[]; readonly cyclesPerUnit: number }
export type CycleResult = { readonly ok: true; readonly cycle: StressCycle } | { readonly ok: false; readonly why: string };

/** Proven turning points of a sampled cycle, read cyclically (the cycle closes on its first sample). A turn needs a
 *  sample whose enclosure lies wholly below every enclosure of the run's peak (or above its trough). */
export function provenTurns(samples: readonly Band[]): number {
  const s = [...samples, samples[0]!];
  let dir = 0, firstDir = 0, turns = 0, peakLo = s[0]![0], troughHi = s[0]![1];
  for (let i = 1; i < s.length; i++) {
    const [lo, hi] = s[i]!;
    if (dir === 0) {
      if (lo > troughHi) { dir = firstDir = 1; peakLo = lo; }
      else if (hi < peakLo) { dir = firstDir = -1; troughHi = hi; }
      else { peakLo = Math.max(peakLo, lo); troughHi = Math.min(troughHi, hi); }
    } else if (dir === 1) {
      if (hi < peakLo) { turns++; dir = -1; troughHi = hi; } else peakLo = Math.max(peakLo, lo);
    } else if (lo > troughHi) { turns++; dir = 1; peakLo = lo; } else troughHi = Math.min(troughHi, hi);
  }
  // Closing the loop: a cycle that rose first and ends falling (or the reverse) turns once more at its start.
  if (firstDir !== 0 && dir !== firstDir) turns++;
  return turns;
}
/** The most turning points any sequence x_i ∈ samples[i] (read cyclically) can have. Each x_i at an end of its
 *  enclosure never lowers the count (a turn wants its extreme; a monotone point moved to an end keeps its run or adds
 *  turns), so a dynamic program over (end chosen, direction in) is exact. Flat steps keep the direction. */
export function maxTurns(samples: readonly Band[]): number {
  const n = samples.length;
  if (n < 2) return 0;
  const v = (i: number, e: number) => samples[i % n]![e]!;
  let best = 0;
  for (let e0 = 0; e0 < 2; e0++) for (const d0 of [-1, 1]) {
    // f[e][d] = most turns so far with x_i at end e, having arrived in direction d (index 0: −1, 1: +1).
    let f = [[-Infinity, -Infinity], [-Infinity, -Infinity]];
    f[e0]![d0 > 0 ? 1 : 0] = 0;
    for (let i = 1; i <= n; i++) {
      const g = [[-Infinity, -Infinity], [-Infinity, -Infinity]];
      for (let a = 0; a < 2; a++) for (let di = 0; di < 2; di++) {
        const cur = f[a]![di]!;
        if (cur === -Infinity) continue;
        for (let b = 0; b < 2; b++) {
          if (i === n && b !== e0) continue; // the cycle closes on x_0 as chosen
          const x = v(i - 1, a), y = v(i, b), d = y > x ? 1 : y < x ? 0 : di;
          const t = cur + (d !== di ? 1 : 0);
          if (t > g[b]![d]!) g[b]![d] = t;
        }
      }
      f = g;
    }
    // Closing: arriving at x_0 in direction d, then leaving it as first assumed (d0).
    for (let di = 0; di < 2; di++) { const t = f[e0]![di]! + ((di === 1 ? 1 : -1) !== d0 ? 1 : 0); if (t > best) best = t; }
  }
  return best;
}
/** Proven turning points with their enclosures, in cyclic order (peaks: hull of the run's maxima; valleys: minima). */
function provenExtremes(samples: readonly Band[]): { kind: 1 | -1; v: I }[] {
  const n = samples.length, out: { kind: 1 | -1; v: I }[] = [];
  if (provenTurns(samples) < 2) return out;
  // Start from a sample after which a proven move begins, so every run is whole: find the first proven turn.
  const s = (i: number) => samples[((i % n) + n) % n]!;
  // Walk twice round, tracking runs as provenTurns does, and record extremes on the second lap.
  let dir = 0, peak: I = s(0) as I, trough: I = s(0) as I, lap2: { kind: 1 | -1; v: I }[] = [];
  for (let i = 1; i <= 2 * n; i++) {
    const x = s(i) as I;
    if (dir === 0) {
      if (x[0] > trough[1]) { dir = 1; peak = x; }
      else if (x[1] < peak[0]) { dir = -1; trough = x; }
      else { peak = imax(peak, x); trough = imin(trough, x); }
    } else if (dir === 1) {
      if (x[1] < peak[0]) { if (i > n) lap2.push({ kind: 1, v: peak }); dir = -1; trough = x; } else peak = imax(peak, x);
    } else if (x[0] > trough[1]) { if (i > n) lap2.push({ kind: -1, v: trough }); dir = 1; peak = x; } else trough = imin(trough, x);
  }
  out.push(...lap2);
  return out;
}
/** ASTM E1049 §5.4.4 rainflow for a repeating history, on interval samples (the header's rules). */
export function rainflow(samples: readonly Band[]): RainflowCount {
  const proven = provenTurns(samples), most = maxTurns(samples), ext = provenExtremes(samples);
  let decided = ext.length === proven;
  const list: RainflowCycle[] = [];
  if (ext.length >= 2) {
    // Rotate to start at the highest peak (by its upper end; ambiguous when another peak's upper end passes its lower).
    let k = 0;
    ext.forEach((p, i) => { if (p.kind === 1 && (ext[k]!.kind !== 1 || p.v[1] > ext[k]!.v[1])) k = i; });
    const top = ext[k]!;
    if (ext.some((p, i) => i !== k && p.kind === 1 && p.v[1] > top.v[0])) decided = false;
    const seq = [...ext.slice(k), ...ext.slice(0, k), top].map((p) => p.v);
    const rng = (a: I, b: I) => iabs(sub(a, b));
    const st: I[] = [];
    for (const x of seq) {
      st.push(x);
      while (st.length >= 3) {
        const X = rng(st[st.length - 1]!, st[st.length - 2]!), Y = rng(st[st.length - 2]!, st[st.length - 3]!);
        // X and Y with the same end bands (the closing top → valley → top) are equal ranges: X ≥ Y, decided.
        const same = st[st.length - 1]![0] === st[st.length - 3]![0] && st[st.length - 1]![1] === st[st.length - 3]![1];
        if (same || X[0] >= Y[1] || !(X[1] < Y[0])) {
          if (!same && !(X[0] >= Y[1])) decided = false; // undecided: count Y (one admissible choice)
          const a = st[st.length - 3]!, b = st[st.length - 2]!, pk = a[1] >= b[1] ? a : b, vl = pk === a ? b : a;
          list.push({ peak: [pk[0], pk[1]], valley: [vl[0], vl[1]], range: rng(pk, vl) as Band, mean: scale(0.5, add(pk, vl)) as Band });
          st.splice(st.length - 3, 2);
        } else break;
      }
    }
  }
  const cycles = most / 2;
  const how = `ASTM E1049 §5.4.4 (repeating history): ${proven} proven turning points, at most ${most} inside the enclosures; charged ${cycles} full cycles per declared cycle${decided ? "" : "; some reversals or range comparisons undecided, so only the worst cycle (σmax, σmin) and the worst count are used"}`;
  return { cycles, provenTurns: proven, maxTurns: most, list, decided, how };
}
function reduceBands(samples: readonly Band[]): { max: I; min: I; mean: I; amp: I } {
  let max: I = samples[0]!, min: I = samples[0]!;
  for (const x of samples) { max = imax(max, x); min = imin(min, x); }
  const mean = scale(0.5, add(max, min)), a = scale(0.5, sub(max, min));
  return { max, min, mean, amp: [Math.max(0, a[0]), Math.max(0, a[1])] };
}
const historyProblem = (h: { point?: unknown; convention?: unknown; samples?: unknown; cyclesPerUnit?: unknown } | undefined): string | null => {
  if (!h || typeof h.point !== "string" || typeof h.convention !== "string") return "a history names its material point and sign convention";
  if (!Array.isArray(h.samples) || h.samples.length === 0 || !h.samples.every(isBand)) return "a history's samples are finite enclosures [lo, hi]";
  if (!(typeof h.cyclesPerUnit === "number" && Number.isFinite(h.cyclesPerUnit) && h.cyclesPerUnit > 0)) return "a history declares its cycles per unit of use, above 0";
  return null;
};
/** Signed stress history → (σmax, σmin, σm, σa) for one declared cycle, outward. */
export function reduceHistory(h: StressHistory): CycleResult {
  const p = historyProblem(h);
  if (p) return { ok: false, why: p };
  const turns = provenTurns(h.samples);
  return { ok: true, cycle: { point: h.point, convention: h.convention, ...reduceBands(h.samples), cyclesPerUnit: h.cyclesPerUnit, turns, ...(turns > 2 ? { rainflow: rainflow(h.samples) } : {}) } };
}
/** Signed strain history → the stress cycle, E applied once after the reduction (displacement-controlled parts). */
export function reduceStrainHistory(h: StrainHistory, E: Band, Kt: Band = [1, 1]): CycleResult {
  const p = historyProblem(h);
  if (p) return { ok: false, why: p };
  if (!isBand(E) || !(E[0] > 0) || !isBand(Kt) || !(Kt[0] > 0)) return { ok: false, why: "E and Kt must be bands above 0" };
  const r = reduceBands(h.samples), f = mul(E, Kt);
  const amp = mul(f, r.amp);
  const turns = provenTurns(h.samples);
  // Rainflow on the strain samples (E applied once, after: the counts and the pairing do not depend on it).
  const rf = turns > 2 ? rainflow(h.samples) : undefined;
  const sc = (c: RainflowCycle): RainflowCycle => ({ peak: mul(f, c.peak) as Band, valley: mul(f, c.valley) as Band, range: mul(f, c.range) as Band, mean: mul(f, c.mean) as Band });
  return { ok: true, cycle: { point: h.point, convention: h.convention, max: mul(f, r.max), min: mul(f, r.min), mean: mul(f, r.mean), amp: [Math.max(0, amp[0]), amp[1]], cyclesPerUnit: h.cyclesPerUnit, turns, ...(rf ? { rainflow: { ...rf, list: rf.list.map(sc) } } : {}) } };
}

// ---------------------------------------------------------------- the four rows
/** What a fatigue row is asked to support: infinite life, or at least `units` units of use (strokes, turns). */
export type LifeClaim = { readonly kind: "infinite" } | { readonly kind: "units"; readonly units: number; readonly miner?: MinerRule };
/** Palmgren–Miner's critical damage sum, declared with its source (never defaulted): needed to count a
 *  multi-reversal history against a finite endurance record. */
export interface MinerRule { readonly limit: number; readonly source: string }

/** model-validity: peak equivalent stress ≤ reversibleLimit, no factor. */
export function modelValidityRow(peak: I, m: ElasticMaterial): ElasticRow {
  const r = m?.reversibleLimit;
  if (!citedOk(r, true)) return refuse("model-validity", "MPa", "reversibleLimit not declared (no default): the model's validity cannot be judged", peak);
  return row("model-validity", peak, r!.band, "MPa", `peak equivalent stress against the reversible limit (${r!.source}), no factor`);
}
/** design-margin-yield: peak von Mises ≤ Sy/ny. */
export function designMarginRow(peakVonMises: I, m: ElasticMaterial, f: SafetyFactors | undefined): ElasticRow {
  const fp = factorProblem("ny", f);
  if (fp) return refuse("design-margin-yield", "MPa", fp, peakVonMises);
  if (!citedOk(m?.Sy, true)) return refuse("design-margin-yield", "MPa", "Sy not declared", peakVonMises);
  return row("design-margin-yield", peakVonMises, div(m.Sy.band, pt(f!.ny!)), "MPa", `peak von Mises against Sy/ny, ny = ${f!.ny}`);
}
/** first-cycle-yield (Langer): |σm| + σa = max(|σmax|, |σmin|) ≤ Sy/ny, worst over the cycles. */
export function firstCycleYieldRow(cycles: readonly StressCycle[], m: ElasticMaterial, f: SafetyFactors | undefined): ElasticRow {
  const fp = factorProblem("ny", f);
  if (fp) return refuse("first-cycle-yield", "MPa", fp);
  if (!citedOk(m?.Sy, true)) return refuse("first-cycle-yield", "MPa", "Sy not declared");
  if (!cycles.length) return refuse("first-cycle-yield", "MPa", "no stress cycle given");
  const allow = div(m.Sy.band, pt(f!.ny!));
  let worst: I = [0, 0], at = "";
  for (const c of cycles) {
    const v = imax(iabs(c.max), iabs(c.min));
    if (v[1] > worst[1] || at === "") at = c.point;
    worst = imax(worst, v);
  }
  return row("first-cycle-yield", worst, allow, "MPa", `Langer |σm| + σa against Sy/ny, ny = ${f!.ny}; worst point ${at}`);
}
/** fatigue: Goodman (plus the sub-cycle envelope term) on the derated endurance, as a ratio against 1. */
export function fatigueRow(cycles: readonly StressCycle[], m: ElasticMaterial, f: SafetyFactors | undefined, life: LifeClaim | undefined): ElasticRow {
  const fp = factorProblem("nf", f);
  if (fp) return refuse("fatigue", "ratio", fp);
  if (!life || (life.kind !== "infinite" && !(life.kind === "units" && Number.isFinite(life.units) && life.units > 0))) return refuse("fatigue", "ratio", "no life claim declared (infinite, or a number of units)");
  if (!cycles.length) return refuse("fatigue", "ratio", "no stress cycle given");
  const en = deratedEndurance(m);
  if (!en.ok) return refuse("fatigue", "ratio", en.why);
  if (en.kind === "finite") {
    if (life.kind === "infinite") return refuse("fatigue", "ratio", `a finite endurance record (Sf at ${en.cycles} cycles) cannot support infinite life`);
    if (cycles.some((c) => c.turns > 2)) return minerFatigueRow(cycles, m, f!, life, en);
    for (const c of cycles) {
      if (life.units * c.cyclesPerUnit > en.cycles) return refuse("fatigue", "ratio", `${life.units} units × ${c.cyclesPerUnit} cycles exceed the record's ${en.cycles} cycles: it supports only ≥ ${en.cycles / c.cyclesPerUnit} units`);
    }
  }
  const nf = pt(f!.nf!), Sut = m.Sut.band;
  let worst: I = [0, 0], at = "", term = "";
  for (const c of cycles) {
    const goodman = mul(nf, add(div(c.amp, en.Se), div(pos(c.mean), Sut)));
    const envelope = mul(nf, div(pos(c.max), Sut));
    const v = imax(goodman, envelope);
    if (v[1] > worst[1] || at === "") { at = c.point; term = envelope[1] > goodman[1] ? "the sub-cycle envelope max(0, σmax)/Sut" : "Goodman"; }
    worst = imax(worst, v);
  }
  const asked = life.kind === "infinite" ? "infinite life" : `≥ ${life.units} units`;
  const what = en.kind === "knee" ? `${asked} (knee record)` : `${asked} (finite record at ${en.cycles} cycles)`;
  return row("fatigue", worst, [1, 1], "ratio", `nf·(σa/Se' + max(0, σm)/Sut) against 1 for ${what}, nf = ${f!.nf}; worst point ${at}, governed by ${term}`);
}

/** The worst Goodman value over the cycles (with the sub-cycle envelope term), and where. */
function goodmanWorst(cycles: readonly StressCycle[], nfv: number, Se: I, Sut: I): { worst: I; at: string; term: string } {
  const nf = pt(nfv);
  let worst: I = [0, 0], at = "", term = "";
  for (const c of cycles) {
    const goodman = mul(nf, add(div(c.amp, Se), div(pos(c.mean), Sut)));
    const envelope = mul(nf, div(pos(c.max), Sut));
    const v = imax(goodman, envelope);
    if (v[1] > worst[1] || at === "") { at = c.point; term = envelope[1] > goodman[1] ? "the sub-cycle envelope max(0, σmax)/Sut" : "Goodman"; }
    worst = imax(worst, v);
  }
  return { worst, at, term };
}
/** A finite record with a provably multi-reversal history: rainflow and Miner (header, "Rainflow and Miner"). */
function minerFatigueRow(cycles: readonly StressCycle[], m: ElasticMaterial, f: SafetyFactors, life: Extract<LifeClaim, { kind: "units" }>, en: Extract<DeratedEndurance, { kind: "finite" }>): ElasticRow {
  const mr = life.miner;
  if (!mr || !(typeof mr.limit === "number" && Number.isFinite(mr.limit) && mr.limit > 0) || !(typeof mr.source === "string" && mr.source.length > 0))
    return refuse("fatigue", "ratio", "rainflow-counting a multi-reversal history against a finite record needs Miner's critical sum declared with its source (life.miner; no default)");
  const Sut = m.Sut.band as I;
  if (!(en.Se[1] < Sut[0])) return refuse("fatigue", "ratio", "rainflow's worst-cycle bound needs the derated endurance below Sut (Goodman then grows with the peak and falls with the valley)");
  const { worst, at, term } = goodmanWorst(cycles, f.nf!, en.Se, Sut);
  // Cycles per declared cycle: the worst admissible count for a multi-reversal history, 1 for a single rise and fall.
  let perUnit = 0, hows: string[] = [];
  for (const c of cycles) {
    const n = c.rainflow ? c.rainflow.cycles : 1;
    perUnit = Math.max(perUnit, n * c.cyclesPerUnit);
    if (c.rainflow) hows.push(`${c.point}: ${c.rainflow.how}`);
  }
  const damage = mul(pt(perUnit * life.units), recip(pt(en.cycles)));
  const base = `rainflow + Miner on a finite record (Sf at ${en.cycles} cycles), ≥ ${life.units} units, nf = ${f.nf}; worst cycle at ${at}, governed by ${term}, Goodman ${worst[0].toPrecision(4)}–${worst[1].toPrecision(4)} against 1; Miner D ≤ ${damage[1].toPrecision(4)} against the declared ${mr.limit} (${mr.source}); ${hows.join("; ")}`;
  const goodmanStatus = grade(worst, [1, 1]);
  let status: RowStatus;
  if (goodmanStatus === "met") status = damage[1] <= mr.limit ? "met" : "not_proven";
  else if (goodmanStatus === "short") {
    // The main cycle is proven past the allowable: each costs more than 1/N, and it occurs once per declared cycle.
    const floor = mul(pt(Math.min(...cycles.map((c) => c.cyclesPerUnit)) * life.units), recip(pt(en.cycles)));
    status = floor[0] >= mr.limit ? "short" : "not_proven";
  } else status = "not_proven";
  return { id: "fatigue", status, value: [worst[0], worst[1]], limit: 1, unit: "ratio", why: status === "met" ? base : `${base}; ${status === "short" ? "short: the main cycle alone exhausts the declared sum" : "not settled"}` };
}

export interface MaterialRowsInput {
  readonly material: ElasticMaterial;
  readonly factors: SafetyFactors | undefined;
  /** Peak equivalent (von Mises; |σ| where uniaxial) over every point and the whole cycle, MPa. */
  readonly peak: I;
  /** One reduced cycle per fixed material point (reduceHistory / reduceStrainHistory). */
  readonly cycles: readonly StressCycle[];
  readonly life: LifeClaim | undefined;
}
/**
 * The four material rows, in order: model-validity, design-margin-yield, first-cycle-yield, fatigue. Validity first:
 * when it is not met, the other three are not proven, whatever their numbers would say.
 */
export function materialRows(x: MaterialRowsInput): ElasticRow[] {
  const mp = materialProblem(x.material);
  const validity = modelValidityRow(x.peak, x.material);
  if (mp) return [validity, ...(["design-margin-yield", "first-cycle-yield"] as const).map((id) => refuse(id, "MPa", mp)), refuse("fatigue", "ratio", mp)];
  if (validity.status !== "met") {
    const why = `model-validity is ${validity.status}: the elastic stresses are not vouched for past the reversible limit`;
    return [validity, refuse("design-margin-yield", "MPa", why, x.peak), refuse("first-cycle-yield", "MPa", why), refuse("fatigue", "ratio", why)];
  }
  return [validity, designMarginRow(x.peak, x.material, x.factors), firstCycleYieldRow(x.cycles, x.material, x.factors), fatigueRow(x.cycles, x.material, x.factors, x.life)];
}
