// SPDX-License-Identifier: Apache-2.0
/**
 * Tier "M", a globoidal (roller-gear) cam indexer with roller hand-over: an input shaft turns a globoidal cam whose
 * rib drives a turret on a crossed axis, the turret carrying N rollers; each input turn indexes the turret one pitch
 * (360°/N) by a declared law (cycloidal or modified sine) and holds it for the rest of the turn, two rollers
 * straddling the rib. Corpus M271. crossed-cam.ts's globoidalIndexer proves one roller's swing; this file proves the
 * whole cycle over a full turret revolution: which rollers bear on the rib's flanks at every input angle, the hand-over
 * from a leaving roller to an entering one, each index's size and the dwell's lock.
 * The model, the proofs and the witness are documented with the checker, crossed-globoid-witness.ts, which imports
 * nothing; this file is the solver. In short: the rib crosses the rollers' pitch circle at γ_m = g(θ) + m·p, its
 * flanks at γ_m ± β; a flank is there where its pitch point lies on the cam's face (|x| < F/2, on the cam's side);
 * a + flank bounds the turret from below (ψ ≥ g + β + δ), a − flank from above (ψ ≤ g + p − β − δ), δ = asin(ρ/L) the
 * roller's half-width at the pitch circle. Held: a flank present on each side, every pair leaving its rollers room.
 * Float: no flank on one side (the turret free that way). Interference: two present flanks whose rollers cannot both
 * fit (an oversized roller jammed against the rib).
 *
 * Verdicts: Clear (every segment held over the requested range), Blocked (an interference proven, the travel stops
 * there), Not proven (a proven float: stop "float", the held row short, witnessed at its input and turret angles; or a
 * flank or a fit at the resolution: "hand-over-possible" / "interference-possible"). Past a first undecided segment the
 * run goes on, to find a proven float or interference; the verified range ends at that first undecided segment.
 *
 * Witness: `mutiny.spatial/2`, kind "crossed", variant "cam/globoid", sealed by the checker's rule (spatial-schema.ts).
 * Arithmetic: interval.ts (Rump outward rounding); every stored number widened 2⁻³⁰ (relative) so the checker's own
 * one-ulp arithmetic lands inside it, and every decision taken with that margin.
 */
import { add, cosI, DEG_TO_RAD, mul, PI_I, pt, recip, sinI, sub, type I } from "./interval";
import {
  globDigest, globHandovers, globInDwell, globRepresentative, globRollerOf, globSpecProblem, checkGloboidWitness, sealGlob, GLOB_SCHEMA, GLOB_VARIANT,
  type GlobEventC, type GlobFlankC, type GlobHandoverC, type GlobLaw, type GlobObstaclesC, type GlobRequirementC, type GlobRowC, type GlobRowPieceC,
  type GlobSegmentC, type GlobSide, type GlobSpecC, type GlobTravelC, type GlobVerdictC, type GlobWitnessC,
} from "./crossed-globoid-witness";
import type { SpatialEnvelope } from "./spatial-schema";

export type GloboidSpec = GlobSpecC;
export type GloboidRequirement = GlobRequirementC;
export type GloboidWitness = GlobWitnessC & SpatialEnvelope<"crossed", GlobTravelC, GlobObstaclesC> & { readonly variant: typeof GLOB_VARIANT };
export interface GloboidOptions {
  /** Largest input step, degrees (default 30). */
  readonly maxStep?: number;
  /** Smallest input step before a segment is kept as undecided, degrees (default 1/1024). */
  readonly minStep?: number;
  /** Most segments (default 20000). */
  readonly budget?: number;
  /** A held segment with a flank undecided is split down to this, degrees, to place the hand-overs (default 1/64). */
  readonly resolution?: number;
}
export type GloboidStop = "certified" | "interference" | "float" | "hand-over-possible" | "interference-possible" | "spec-invalid" | "segment-budget";
export interface GloboidAnswer {
  readonly verdict: "clear" | "blocked" | "not_proven";
  readonly stop: GloboidStop;
  readonly detail?: string;
  readonly requested: readonly [number, number];
  /** The held prefix of the input range (equal ends: 0° of travel). */
  readonly verified: readonly [number, number];
  /** Where the certified travel ends (the stop segment's end on a Blocked or float run). */
  readonly travelTo: number;
  /** Blocked: the + flank's roller and the − flank's roller that cannot both fit, the input angles, the turret's g. */
  readonly interference?: { readonly plus: number; readonly minus: number; readonly at: readonly [number, number]; readonly g: readonly [number, number] };
  /** A float: the free side, the input angles, the turret's one remaining bound [below, above] (null: free). */
  readonly float?: { readonly side: GlobSide; readonly at: readonly [number, number]; readonly turret: readonly [number | null, number | null] };
  readonly handovers: readonly GlobHandoverC[];
  readonly rows: readonly GlobRowC[];
  readonly witness: GloboidWitness;
  readonly ms: number;
}

export const GLOBOID_ASSUMES = [
  { id: "globoid-flanks", statement: "In the turret's plane the rib crosses the rollers' pitch circle once per wrap of its thread, at g(θ) + m·360°/N, and its two flanks are radial lines at ±β from each crossing; a flank is there where its pitch point lies on the cam's face (|x| < F/2 along the cam's axis, on the cam's side of the turret) and nowhere else: its ends, the cam's body and the rollers' crowns are not modelled." },
  { id: "globoid-rollers", statement: "Each roller is a disc of its declared radius on the pitch circle, touching a flank when its centre is asin(ρ/L) from the flank's line; the rib is cut for the declared law, so the turret's free band is the room its present flanks leave. Load, inertia, deflection, friction and wear are not modelled." },
  { id: "fixed-axes", statement: "The input shaft's and the turret's axes are fixed and square, the turret's plane through the cam's axis." },
] as const;
export const GLOBOID_ARITHMETIC = "solver: Rump outward rounding (interval.ts), stored numbers widened 2^-30; checker: one-float outward steps; Math.cos/sin widened by ulps, not ECMA-262 bounded";
const POSSIBLE_STEP = 1 / 16;

// ---------------------------------------------------------------- intervals
const hull = (x: I, y: I): I => [Math.min(x[0], y[0]), Math.max(x[1], y[1])];
const div = (x: I, y: I) => mul(x, recip(y));
const mag = (x: I) => Math.max(Math.abs(x[0]), Math.abs(x[1]));
const W = 2 ** -30;
const widen = (x: I, scale = 0): I => { const w = W * Math.max(1, mag(x), scale); return [x[0] - w, x[1] + w]; };
const D2R = DEG_TO_RAD;
const TWO_PI = add(PI_I, PI_I), FOUR_PI = add(TWO_PI, TWO_PI), PI3 = div(PI_I, pt(3)), MS_DEN = add(pt(4), PI_I);

// ---------------------------------------------------------------- the law
function lawAt(law: GlobLaw, x: number): I {
  const X = pt(x);
  if (law === "cycloidal") return sub(X, div(sinI(mul(TWO_PI, X)), TWO_PI));
  const quarter = (c: number) => div(sub(add(pt(c), mul(PI_I, X)), mul(pt(0.25), sinI(mul(FOUR_PI, X)))), MS_DEN);
  if (x <= 0.125) return quarter(0);
  if (x >= 0.875) return quarter(4);
  return div(sub(add(pt(2), mul(PI_I, X)), mul(pt(2.25), sinI(add(PI3, div(mul(FOUR_PI, X), pt(3)))))), MS_DEN);
}
function gAt(spec: GlobSpecC, theta: number): I {
  const n = Math.floor(theta / 360), tau = sub(pt(theta), pt(360 * n)), a = spec.index.from, b = spec.index.to;
  const xi = div(sub(tau, pt(a)), sub(pt(b), pt(a)));
  const lo = xi[0] <= 0 ? pt(0) : xi[0] >= 1 ? pt(1) : lawAt(spec.law, xi[0]);
  const hi = xi[1] <= 0 ? pt(0) : xi[1] >= 1 ? pt(1) : lawAt(spec.law, xi[1]);
  return add(pt(spec.phase), mul(div(pt(360), pt(spec.rollers)), add(pt(n), [Math.max(0, lo[0]), Math.min(1, hi[1])])));
}
/** The law's s(ξ), floats (for drawing): cycloidal or modified sine. */
export function globoidLaw(law: GlobLaw, xi: number): number {
  const x = Math.min(1, Math.max(0, xi)), P = Math.PI;
  if (law === "cycloidal") return x - Math.sin(2 * P * x) / (2 * P);
  if (x <= 0.125) return (P * x - 0.25 * Math.sin(4 * P * x)) / (4 + P);
  if (x >= 0.875) return (4 + P * x - 0.25 * Math.sin(4 * P * x)) / (4 + P);
  return (2 + P * x - 2.25 * Math.sin(P / 3 + (4 * P * x) / 3)) / (4 + P);
}
/** g(θ), floats: the rib's crossing 0 at input angle θ (for drawing). */
export function globoidG(spec: GlobSpecC, theta: number): number {
  const n = Math.floor(theta / 360), a = spec.index.from, b = spec.index.to;
  return spec.phase + (360 / spec.rollers) * (n + globoidLaw(spec.law, (theta - 360 * n - a) / (b - a)));
}

// ---------------------------------------------------------------- flanks
type Presence = "present" | "absent" | "unknown";
function presence(spec: GlobSpecC, G: I, m: number, side: GlobSide): Presence {
  const c = add(G, mul(pt(m), div(pt(360), pt(spec.rollers)))), lam = side === "+" ? add(c, pt(spec.rib)) : sub(c, pt(spec.rib));
  const t = mul(lam, D2R), x = widen(mul(pt(spec.arm), cosI(t)), spec.arm), s = widen(sinI(t)), h = spec.face / 2;
  if (x[0] > h || x[1] < -h || s[0] > 0) return "absent";
  return x[0] > -h && x[1] < h && s[1] < 0 ? "present" : "unknown";
}
/** δ = asin(ρ/L), degrees, enclosed and confirmed by sin's monotonicity. */
function deltaOf(rho: number, arm: number): I {
  const d = (Math.asin(rho / arm) * 180) / Math.PI, r = div(pt(rho), pt(arm));
  for (let w = W * Math.max(1, d); w < 1e-3; w *= 16) {
    const D: I = [Math.max(0, d - w), d + w];
    if (sinI(mul(pt(D[0]), D2R))[1] < r[0] && sinI(mul(pt(D[1]), D2R))[0] > r[1]) return D;
  }
  return [0, 89.999];
}
const maxIv = (xs: readonly I[]): I => [Math.max(...xs.map((x) => x[0])), Math.max(...xs.map((x) => x[1]))];

interface SegEval { seg: GlobSegmentC; lo: I | null; hi: I | null; G: I; possible: boolean; kind: "held" | "float" | "interference" | "possible"; why?: "hand-over" | "interference" }
function evalSegment(spec: GlobSpecC, D: readonly I[], t0: number, t1: number): SegEval {
  const N = spec.rollers, pI = div(pt(360), pt(N));
  const G = widen([gAt(spec, t0)[0], gAt(spec, t1)[1]]), gMid = G[0] / 2 + G[1] / 2;
  const flanks: GlobFlankC[] = [];
  for (let c = 0; c < N; c++) for (const side of ["+", "-"] as const) {
    const m = globRepresentative(N, gMid, c), st = presence(spec, G, m, side);
    if (st !== "absent") flanks.push({ m, side, status: st === "present" ? "present" : "possible" });
  }
  const roll = (side: GlobSide, present: boolean) => flanks.filter((f) => f.side === side && (!present || f.status === "present")).map((f) => globRollerOf(N, f.m, side));
  const plus = roll("+", true), minus = roll("-", true), plusAny = roll("+", false), minusAny = roll("-", false);
  const lo = plus.length ? widen(add(add(G, pt(spec.rib)), maxIv(plus.map((j) => D[j]!)))) : null;
  const hi = minus.length ? widen(sub(add(G, sub(pI, pt(spec.rib))), maxIv(minus.map((j) => D[j]!)))) : null;
  const room = (a: number, b: number) => widen(sub(sub(sub(pI, pt(2 * spec.rib)), D[a]!), D[b]!), 360 / N);
  const base = { from: t0, to: t1, g: G, flanks, below: lo ? lo[0] : null, above: hi ? hi[1] : null };
  const possible = flanks.some((f) => f.status === "possible");
  if (!plusAny.length || !minusAny.length) {
    const side: GlobSide = !plusAny.length ? "+" : "-";
    return { seg: { ...base, state: "float", side }, lo, hi, G, possible, kind: "float" };
  }
  for (const [ip, fp] of flanks.entries()) {
    if (fp.side !== "+" || fp.status !== "present") continue;
    for (const [im, fm] of flanks.entries()) {
      if (fm.side !== "-" || fm.status !== "present") continue;
      if (room(globRollerOf(N, fp.m, "+"), globRollerOf(N, fm.m, "-"))[1] < 0) return { seg: { ...base, state: "interference", pair: [ip, im] }, lo, hi, G, possible, kind: "interference" };
    }
  }
  const fits = plusAny.every((a) => minusAny.every((b) => room(a, b)[0] > 0));
  if (plus.length && minus.length && fits) return { seg: { ...base, state: "held" }, lo, hi, G, possible, kind: "held" };
  return { seg: { ...base, state: "possible" }, lo, hi, G, possible, kind: "possible", why: fits ? "hand-over" : "interference" };
}

// ---------------------------------------------------------------- requirement rows
function rowsOf(spec: GlobSpecC, evs: readonly SegEval[], float: GloboidAnswer["float"], handovers: readonly GlobHandoverC[]): GlobRowC[] {
  const segs = evs.map((e) => e.seg);
  let n = 0;
  while (n < segs.length && segs[n]!.state === "held") n++;
  const p = 360 / spec.rollers, pI = div(pt(360), pt(spec.rollers));
  return (spec.requirements ?? []).map((r) => {
    const lo = r.stroke.from, hi = r.stroke.to;
    let verified: [number, number] | null = null;
    if (n) { const v0 = Math.max(segs[0]!.from, lo), v1 = Math.min(segs[n - 1]!.to, hi); verified = v0 <= v1 ? [v0, v1] : null; }
    const whole = verified !== null && verified[0] <= lo && verified[1] >= hi;
    const floatIn = float && float.at[1] > lo && float.at[0] < hi ? float : undefined;
    if (r.kind === "held") {
      const hs = handovers.filter((h) => h.to > lo && h.from < hi);
      return { id: r.id, kind: r.kind, status: floatIn ? "short" : whole ? "met" : "not_proven", verified, enclosure: null, at: floatIn ? floatIn.at : null, pieces: [], handovers: hs };
    }
    const tol = widen(div(pt(r.arcmin), pt(60))), pieces: GlobRowPieceC[] = [];
    let shortAt: readonly [number, number] | null = null;
    if (r.kind === "index") {
      let count = 0;
      const band = (k: number): I | null => (k >= 0 && k < n && evs[k]!.lo && evs[k]!.hi ? [evs[k]!.lo![0], evs[k]!.hi![1]] : null);
      for (let t = Math.floor((lo - spec.index.from) / 360) - 1; 360 * t + spec.index.from <= hi; t++) {
        const s = 360 * t + spec.index.from, e = 360 * t + spec.index.to;
        if (s < lo || e > hi) continue;
        count++;
        const B = band(segs.findIndex((g) => g.to === s)), A = band(segs.findIndex((g) => g.from === e));
        if (!B || !A) continue;
        const value = widen(sub(A, B));
        pieces.push({ from: s, to: e, value });
        if (!shortAt && (value[0] > add(pI, tol)[1] || value[1] < sub(pI, tol)[0])) shortAt = [s, e];
      }
      const within = pieces.every((x) => x.value[0] > sub(pI, tol)[1] && x.value[1] < add(pI, tol)[0]);
      const status = shortAt ? "short" : whole && count > 0 && pieces.length === count && within ? "met" : "not_proven";
      return { id: r.id, kind: r.kind, status, verified, enclosure: pieces.length ? pieces.map((x) => x.value).reduce(hull) : null, at: shortAt, pieces };
    }
    const X = r.arcmin, m = W * Math.max(1, X);
    for (let k = 0; k < n; k++) {
      const s = segs[k]!, ev = evs[k]!;
      if (!(s.to > lo && s.from < hi) || !globInDwell(spec, s.from, s.to)) continue;
      const nominal = add(ev.G, pt(p / 2));
      const offLo = widen(mul(sub(ev.lo!, nominal), pt(60))), offHi = widen(mul(sub(ev.hi!, nominal), pt(60)));
      pieces.push({ from: s.from, to: s.to, value: [offLo[0], offHi[1]] });
      if (!shortAt && !ev.possible && (offHi[0] > X + m || offLo[1] < -X - m)) shortAt = [s.from, s.to];
    }
    if (!shortAt && floatIn && globInDwell(spec, floatIn.at[0], floatIn.at[1])) shortAt = floatIn.at;
    const within = pieces.every((x) => x.value[0] > -X + m && x.value[1] < X - m);
    const status = shortAt ? "short" : whole && pieces.length > 0 && within ? "met" : "not_proven";
    return { id: r.id, kind: r.kind, status, verified, enclosure: pieces.length ? pieces.map((x) => x.value).reduce(hull) : null, at: shortAt, pieces };
  });
}

// ---------------------------------------------------------------- the move
/** Prove a globoidal indexer over its input range: flanks, hand-overs, interference, index and lock rows, and the witness. */
export function checkGloboidMove(spec: GlobSpecC, opts: GloboidOptions = {}): GloboidAnswer {
  const t00 = performance.now();
  const maxStep = opts.maxStep && opts.maxStep > 0 ? opts.maxStep : 30, minStep = opts.minStep && opts.minStep > 0 ? opts.minStep : 2 ** -10;
  const budget = opts.budget ?? 20000, resolution = opts.resolution && opts.resolution > 0 ? opts.resolution : 2 ** -6;
  const problem = globSpecProblem(spec);
  const evs: SegEval[] = [];
  let stop: GloboidStop = "certified", detail: string | undefined, interference: GloboidAnswer["interference"], float: GloboidAnswer["float"];
  const D: I[] = problem ? [] : spec.radii.map((r) => deltaOf(r, spec.arm));
  if (problem) { stop = "spec-invalid"; detail = problem; }
  let firstPossible: number | null = null, possibleKind: GloboidStop = "hand-over-possible", possibleDetail = "";
  if (!problem) {
    const N = spec.rollers, a = spec.index.from, b = spec.index.to;
    // The law's corners: every index's start and end is a segment boundary (the index and lock rows read them).
    const nextCorner = (t: number) => {
      const k = Math.floor(t / 360);
      for (const c of [360 * k + a, 360 * k + b, 360 * (k + 1) + a, 360 * (k + 1) + b]) if (c > t) return c;
      return Infinity;
    };
    let t = spec.from, step = maxStep;
    while (t < spec.to) {
      if (evs.length >= budget) { stop = "segment-budget"; break; }
      const t1 = Math.min(t + step, spec.to, nextCorner(t));
      const ev = evalSegment(spec, D, t, t1);
      if (ev.kind === "held") {
        // Held with a flank undecided: split, so the hand-over's overlap is placed to the resolution.
        if (ev.possible && step / 2 >= Math.max(minStep, resolution) && t1 - t > resolution) { step /= 2; continue; }
        evs.push(ev); t = t1; step = Math.min(maxStep, step * 2); continue;
      }
      if (ev.kind === "interference") {
        evs.push(ev); t = t1;
        const pr = ev.seg.pair!;
        interference = { plus: globRollerOf(N, ev.seg.flanks[pr[0]]!.m, "+"), minus: globRollerOf(N, ev.seg.flanks[pr[1]]!.m, "-"), at: [ev.seg.from, ev.seg.to], g: ev.G };
        if (t !== spec.to) stop = "interference";
        break;
      }
      if (ev.kind === "float") {
        // A float is proven over the whole segment; take it on a short one, so its input angle is close.
        if (step / 2 >= minStep && t1 - t > POSSIBLE_STEP) { step /= 2; continue; }
        evs.push(ev); t = t1;
        float = { side: ev.seg.side!, at: [ev.seg.from, ev.seg.to], turret: [ev.seg.below, ev.seg.above] };
        if (t !== spec.to) stop = "float";
        break;
      }
      if (step / 2 >= (firstPossible !== null ? Math.max(minStep, POSSIBLE_STEP) : minStep)) { step /= 2; continue; }
      if (firstPossible === null) {
        firstPossible = t;
        possibleKind = ev.why === "interference" ? "interference-possible" : "hand-over-possible";
        possibleDetail = ev.why === "interference" ? `two rollers may not fit beside the rib from ${t}°` : `a flank may be the turret's only hold from ${t}°, at the resolution`;
      }
      evs.push(ev); t = t1; step = Math.min(maxStep, step * 2);
    }
    if (stop === "certified" && firstPossible !== null && !interference && !float) { stop = possibleKind; detail = possibleDetail; }
  }
  const segments = evs.map((e) => e.seg);
  const end = segments.length ? segments.at(-1)!.to : spec?.from;
  const reached = segments.length > 0 && end === spec.to;
  const firstNot = segments.findIndex((s) => s.state !== "held");
  const verdict = interference ? "blocked" : reached && firstNot < 0 ? "clear" : "not_proven";
  const verified: [number, number] = [spec?.from, firstNot >= 0 ? segments[firstNot]!.from : end];
  const finalStop: GloboidStop = interference ? "interference" : float ? "float" : verdict === "clear" ? "certified" : stop === "certified" ? "hand-over-possible" : stop;
  const handovers = problem ? [] : globHandovers(spec.rollers, segments, evs.map((e) => e.G));
  const rows = problem ? [] : rowsOf(spec, evs, float, handovers);
  const travel: GlobTravelC = {
    spec: { rollers: spec?.rollers, arm: spec?.arm, radii: spec?.radii, rib: spec?.rib, face: spec?.face, phase: spec?.phase, law: spec?.law, index: spec?.index, from: spec?.from, to: spec?.to, requirements: spec?.requirements ?? [] },
    deltas: D, segments, state: reached ? "certified" : "halted", certifiedTo: end, ...(reached ? {} : { halt: { reason: finalStop, ...(detail ? { detail } : {}) } }),
    rows, assumes: GLOBOID_ASSUMES, arithmetic: GLOBOID_ARITHMETIC,
  };
  const event: GlobEventC | undefined = interference ? { kind: "interference", plus: interference.plus, minus: interference.minus } : float ? { kind: "float", side: float.side } : undefined;
  const obstacles: GlobObstaclesC = { travelDigest: "", verdict, stop: finalStop, verified, ...(event ? { event } : {}) };
  const witness = sealGlob({ schema: GLOB_SCHEMA, kind: "crossed", variant: GLOB_VARIANT, travel, travelDigest: "", obstacles, obstacleDigest: "", storedDigest: "", digest: "" } as GloboidWitness);
  return {
    verdict, stop: finalStop, ...(detail && verdict !== "clear" && !interference && !float ? { detail } : {}), requested: [spec?.from, spec?.to], verified, travelTo: end,
    ...(interference ? { interference } : {}), ...(float ? { float } : {}), handovers, rows, witness, ms: performance.now() - t00,
  };
}

/** The turret angle ψ (roller 0) at an input angle, floats, mid-band (for drawing). */
export function globoidTurretAt(spec: GlobSpecC, theta: number): number {
  return globoidG(spec, theta) + 180 / spec.rollers;
}
/** Each roller's half-width at the pitch circle, δ = asin(ρ/L), degrees, floats (for drawing). */
export const globoidDelta = (rho: number, arm: number) => (Math.asin(rho / arm) * 180) / Math.PI;

/** Whether an answer was proven for this spec: a spec changed after the check makes the old answer stale. */
export function globoidCurrent(answer: GloboidAnswer, spec: GlobSpecC): boolean {
  const t = answer.witness.travel.spec;
  try { return globDigest(t) === globDigest({ ...spec, requirements: spec.requirements ?? [] }); } catch { return false; }
}

/** The second reader: crossed-globoid-witness.ts, which imports nothing from this file. */
export function recheckGloboid(w: GloboidWitness): GlobVerdictC { return checkGloboidWitness(w); }
export { checkGloboidWitness, sealGlob, GLOB_SCHEMA, GLOB_VARIANT };
