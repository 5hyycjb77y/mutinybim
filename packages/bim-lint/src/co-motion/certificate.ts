/**
 * co-motion/1: a door and a truck on one clock, each clock step certified clear between its samples or said not to
 * be (SPEC.md beside this file). The door's bound comes from the kernel's own `partSweep` run on that step's two
 * states, the truck's from its own one-step sweep as a part on one prismatic joint, and the gap from the lint's
 * convex pieces and GJK lower bound, posed exactly as the lint poses them.
 */
import { float32Ulp, modelShapeParams, partBodyPieces, partSweep, type ParamValue, type PartTypeDefinition, type SweepState } from "@permitzip/bim-kernel";
import { aabbOfPoints, distance, hullConvex, measurePair, p3, type Aabb, type Convex, type P3 } from "../geometry/convex";
import { breaksInside, type Profile } from "./profile";

export interface Mover {
  readonly label: string;
  readonly def: PartTypeDefinition;
  readonly values: Readonly<Record<string, ParamValue>>;
  readonly param: string;
}

export interface FixedObstacle {
  readonly id: string;
  readonly name: string;
  /** Convex pieces in the scene frame (millimetres). */
  readonly pieces: readonly Convex[];
}

export interface CoMotionScene {
  readonly door: Mover;
  readonly truck: Mover;
  readonly fixed: readonly FixedObstacle[];
  readonly clearanceMm: number;
}

export type StepStatus = "certified" | "unproven" | "sampled-clash" | "sampled-only";

export interface PairReading {
  /** Door body id, or `fixed:<id>`. */
  readonly a: string;
  /** Truck body id. */
  readonly b: string;
  /** Lower bounds on the distance at t_k and t_{k+1}, same instant. */
  readonly gapK: number;
  readonly gapK1: number;
  /** Lower bound on the distance from the door body at its nearer sample to the truck body's swept hull. */
  readonly hullGap: number;
  /** M_L (door body's half-step bound plus 2x rounding; 0 when it doesn't move in the step). */
  readonly missA: number;
  /** m_B (truck body's half-step bound plus 2x rounding). */
  readonly missB: number;
  /** The truck body's 2x rounding alone (what the hull form charges). */
  readonly roundB: number;
  readonly scalarMargin: number;
  readonly hullMargin: number;
  /** max(scalar, hull): the pair is clear when this is >= 0. */
  readonly margin: number;
}

export interface StepResult {
  readonly k: number;
  readonly t0: number;
  readonly t1: number;
  readonly q0: number;
  readonly q1: number;
  readonly s0: number;
  readonly s1: number;
  readonly status: StepStatus;
  readonly reason?: string;
  /** The worst pair's margin (mm); clear when >= 0. NaN when the step is sampled-only and no bound applies. */
  readonly marginMm: number;
  /** The least sampled lower-bound gap over all pairs and both ends (mm). */
  readonly sampledGapMm: number;
  /** The pair that set `marginMm`. */
  readonly worst?: { readonly a: string; readonly b: string; readonly form: "hull" | "scalar" };
  /** The largest door and truck bounds subtracted in this step (mm). */
  readonly boundMm: { readonly door: number; readonly truck: number };
  readonly pairs?: readonly PairReading[];
  /** The rule this step was judged by. Only `rule.reviewed` results are certificates (SPEC "Receipts"). */
  readonly rule: RuleReceipt;
}

/**
 * The rule a result was judged by, kept on every result so a receipt can't be read without it. `reviewed` is true only
 * for the reviewed rule: no mutant and a bound scale of 1. Anything else is a mutation control, never a certificate.
 */
export interface RuleReceipt {
  readonly id: "co-motion/1";
  /** "" is the reviewed rule. */
  readonly mutant: string;
  /** 1 is the reviewed rule. */
  readonly boundScale: number;
  /** Where each came from: an option, the environment, or the default. */
  readonly from: { readonly mutant: "option" | "env" | "default"; readonly boundScale: "option" | "env" | "default" };
  readonly reviewed: boolean;
}

export interface CertifyOptions {
  /** A deliberately wrong rule, for mutation tests only. Defaults to `process.env.CHOREO_MUTANT`, else the correct rule. */
  readonly mutant?: string;
  /** Multiplies every subtracted bound. Defaults to `process.env.CHOREO_BOUND_SCALE`, else 1. */
  readonly boundScale?: number;
  /** Keep every pair's reading on each step (costs memory on long timelines). */
  readonly keepPairs?: boolean;
  /** Stop at the first step that isn't certified. */
  readonly stopAtFirstFailure?: boolean;
}

const env = (name: string): string | undefined => (typeof process !== "undefined" ? process.env?.[name] : undefined);

interface Rule {
  readonly mutant: string;
  readonly scale: number;
  readonly reuse: number | null;
  readonly receipt: RuleReceipt;
}

const MUTANTS = new Set(["", "samples-only", "one-end", "no-door-term", "no-truck-term", "strict-gt", "no-breaks"]);

// A mutation control that silently fell back to the reviewed rule would report "survived" for a mutant that never ran,
// so an unknown mutant or an unreadable scale is refused rather than ignored.
function ruleOf(o?: CertifyOptions): Rule {
  const envMutant = env("CHOREO_MUTANT");
  const envScale = env("CHOREO_BOUND_SCALE");
  const mutant = o?.mutant ?? envMutant ?? "";
  const scale = o?.boundScale ?? (envScale !== undefined ? Number(envScale) : 1);
  if (!(Number.isFinite(scale) && scale > 0)) throw new Error(`bound scale must be a finite number above 0 (got ${o?.boundScale ?? envScale})`);
  const reuse = mutant.startsWith("reuse-bound:") ? Number(mutant.slice("reuse-bound:".length)) : null;
  if (reuse !== null && !(Number.isFinite(reuse) && reuse >= 0)) throw new Error(`reuse-bound needs a finite bound in mm (got ${mutant})`);
  if (reuse === null && !MUTANTS.has(mutant)) throw new Error(`unknown mutant "${mutant}"`);
  const from = (opt: unknown, e: string | undefined) => (opt !== undefined ? "option" : e !== undefined ? "env" : "default") as "option" | "env" | "default";
  const receipt: RuleReceipt = {
    id: "co-motion/1", mutant, boundScale: scale,
    from: { mutant: from(o?.mutant, envMutant), boundScale: from(o?.boundScale, envScale) },
    reviewed: mutant === "" && scale === 1,
  };
  return { mutant, scale, reuse, receipt };
}

/** The rule `options` resolve to (options first, then the environment, then the reviewed rule). For a run's receipt. */
export function ruleReceipt(options?: CertifyOptions): RuleReceipt {
  return ruleOf(options).receipt;
}

// ------------------------------------------------------------------------------------------------- posing

type Mat = SweepState["bodies"][number]["transform"];

interface RestBody {
  readonly id: string;
  readonly convexes: readonly Convex[];
  readonly restBox: Aabb;
  readonly restMagnitude: number;
}

interface Slice {
  readonly states: readonly [SweepState, SweepState] | null;
  readonly missedByBody: Readonly<Record<string, number>>;
  readonly byBody: Readonly<Record<string, { min: readonly number[]; max: readonly number[] }>>;
  /** Why the slice can't carry a bound (uncertified or refused), or null. */
  readonly why: string | null;
}

interface MoverRuntime {
  readonly rest: readonly RestBody[];
  readonly slices: Map<string, Slice>;
  readonly posed: Map<string, Map<string, readonly Convex[]>>;
}

const runtimes = new WeakMap<Mover, MoverRuntime>();

function flatToP3(positions: ArrayLike<number>): P3[] {
  const pts: P3[] = [];
  for (let i = 0; i + 2 < positions.length; i += 3) pts.push(p3(positions[i] ?? 0, positions[i + 1] ?? 0, positions[i + 2] ?? 0));
  return pts;
}

function runtimeOf(m: Mover): MoverRuntime {
  let rt = runtimes.get(m);
  if (rt) return rt;
  const bodies = partBodyPieces(m.def, { ...m.values, [m.param]: 0 }, "medium");
  const rest: RestBody[] = [];
  for (const b of bodies) {
    const convexes = b.pieces.pieces.map((piece) => hullConvex(flatToP3(piece.positions), piece.indices));
    if (convexes.length === 0) continue;
    const restBox = aabbOfPoints(convexes.flatMap((c) => c.points));
    const restMagnitude = Math.max(Math.abs(restBox.min.x), Math.abs(restBox.min.y), Math.abs(restBox.min.z), Math.abs(restBox.max.x), Math.abs(restBox.max.y), Math.abs(restBox.max.z));
    rest.push({ id: b.id, convexes, restBox, restMagnitude });
  }
  rt = { rest, slices: new Map(), posed: new Map() };
  runtimes.set(m, rt);
  return rt;
}

const IDENTITY: readonly number[] = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const isIdentity = (t: Mat): boolean => t.every((v, i) => v === IDENTITY[i]);
const sameMat = (a: Mat, b: Mat): boolean => a.every((v, i) => v === b[i]);

/** Rigid: the 3x3 part is orthonormal with determinant +1, bottom row 0 0 0 1. */
function isRigid(t: Mat): boolean {
  const c = [[t[0], t[1], t[2]], [t[4], t[5], t[6]], [t[8], t[9], t[10]]] as number[][];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const d = c[i]![0]! * c[j]![0]! + c[i]![1]! * c[j]![1]! + c[i]![2]! * c[j]![2]!;
    if (Math.abs(d - (i === j ? 1 : 0)) > 1e-9) return false;
  }
  const det = c[0]![0]! * (c[1]![1]! * c[2]![2]! - c[1]![2]! * c[2]![1]!) - c[1]![0]! * (c[0]![1]! * c[2]![2]! - c[0]![2]! * c[2]![1]!) + c[2]![0]! * (c[0]![1]! * c[1]![2]! - c[0]![2]! * c[1]![1]!);
  return Math.abs(det - 1) <= 1e-9 && t[3] === 0 && t[7] === 0 && t[11] === 0 && t[15] === 1;
}

/** Pose a rest piece as the lint does (motion.ts `moveConvex`): into Float32 in part coordinates unless the move is the identity. The scene frame is the part frame. */
function poseConvex(t: Mat, c: Convex): Convex {
  if (isIdentity(t)) return c;
  const points = c.points.map((p) => p3(
    Math.fround(t[0] * p.x + t[4] * p.y + t[8] * p.z + t[12]),
    Math.fround(t[1] * p.x + t[5] * p.y + t[9] * p.z + t[13]),
    Math.fround(t[2] * p.x + t[6] * p.y + t[10] * p.z + t[14]),
  ));
  const turn = (v: P3) => p3(t[0] * v.x + t[4] * v.y + t[8] * v.z, t[1] * v.x + t[5] * v.y + t[9] * v.z, t[2] * v.x + t[6] * v.y + t[10] * v.z);
  return { points, normals: c.normals.map(turn), edges: c.edges.map(turn) };
}

function sliceOf(m: Mover, from: number, to: number): Slice {
  const rt = runtimeOf(m);
  const key = `${from}|${to}`;
  const hit = rt.slices.get(key);
  if (hit) return hit;
  const r = partSweep(m.def, m.values, { param: m.param, from, to, steps: 1 }, "medium");
  let slice: Slice;
  if ("refusedAt" in r) slice = { states: null, missedByBody: {}, byBody: {}, why: `refused at ${m.param} = ${r.refusedAt}: ${r.why}` };
  else {
    const [a, b] = r.states;
    if (!a || !b) throw new Error("a one-step sweep has two states");
    slice = { states: [a, b], missedByBody: r.bounds.missedByBody, byBody: r.bounds.byBody, why: r.uncertified ?? null };
  }
  // Dense resampling poses tens of thousands of values once each: keep the cache bounded.
  if (rt.slices.size > 20000) rt.slices.clear();
  rt.slices.set(key, slice);
  return slice;
}

/** Each body's posed pieces at a state, cached per parameter value. */
function posedAt(m: Mover, value: number, state: SweepState): Map<string, readonly Convex[]> {
  const rt = runtimeOf(m);
  const key = String(value);
  const hit = rt.posed.get(key);
  if (hit) return hit;
  const out = new Map<string, readonly Convex[]>();
  for (const rb of rt.rest) {
    const t = state.bodies.find((b) => b.id === rb.id)?.transform;
    if (!t) continue;
    out.set(rb.id, rb.convexes.map((c) => poseConvex(t, c)));
  }
  if (rt.posed.size > 4096) rt.posed.clear();
  rt.posed.set(key, out);
  return out;
}

/** The lint's rounding allowance for one body over a step (bim-lint motion.ts, the `roundoff` of each rest body). */
function roundoffOf(rb: RestBody, slice: Slice): number {
  const [a, b] = slice.states!;
  const ta = a.bodies.find((x) => x.id === rb.id)?.transform;
  const tb = b.bodies.find((x) => x.id === rb.id)?.transform;
  const stationary = !!ta && !!tb && sameMat(ta, tb);
  const local = slice.byBody[rb.id];
  if (!local || !Number.isFinite(rb.restMagnitude) || (stationary && ta && isIdentity(ta))) return 0;
  return Math.hypot(...local.min.map((lo, i) => float32Ulp(Math.max(Math.abs(lo), Math.abs(local.max[i]!))) / 2)) + (Math.sqrt(3) * float32Ulp(rb.restMagnitude)) / 2;
}

// ------------------------------------------------------------------------------------------------- distances

function aabbGap(a: Aabb, b: Aabb): number {
  return Math.max(a.min.x - b.max.x, b.min.x - a.max.x, a.min.y - b.max.y, b.min.y - a.max.y, a.min.z - b.max.z, b.min.z - a.max.z);
}

const boxes = new WeakMap<Convex, Aabb>();
function boxOf(c: Convex): Aabb {
  let b = boxes.get(c);
  if (!b) {
    b = aabbOfPoints(c.points);
    boxes.set(c, b);
  }
  return b;
}

/** The least lower bound on distance between two unions of convex pieces: max(box gap, GJK supporting-plane bound) per piece pair, as the lint reads it. */
function lowerGap(a: readonly Convex[], b: readonly Convex[], enough = Infinity): number {
  let least = Infinity;
  for (const pa of a) {
    const ba = boxOf(pa);
    for (const pb of b) {
      const bg = aabbGap(ba, boxOf(pb));
      if (bg >= enough || bg >= least) {
        least = Math.min(least, bg);
        continue;
      }
      const lower = Math.max(bg, distance(pa, pb, true));
      if (lower < least) least = lower;
    }
  }
  return least;
}

/** The exact sampled gap (negative: overlap depth) between two unions of pieces. */
function exactGap(a: readonly Convex[], b: readonly Convex[], far: number): number {
  const m = measurePair(a, b, far, true);
  return m.kind === "overlap" ? -m.depthMm : m.gapMm;
}

/** The truck piece's hull over the step: its points at both ends (GJK reads only points). */
function hullOf(k: readonly Convex[], k1: readonly Convex[]): Convex[] {
  return k.map((c, i) => ({ points: [...c.points, ...(k1[i]?.points ?? [])], normals: [], edges: [] }));
}

// ------------------------------------------------------------------------------------------------- the step

/**
 * Certify one clock step. `profiles` are the two movers' profiles (door first), used for the break precondition.
 */
export function certifyStep(scene: CoMotionScene, k: number, t0: number, t1: number, door: Profile, truck: Profile, options?: CertifyOptions): StepResult {
  // A step is an interval: two finite samples, the second later. A zero or reversed interval would make "both ends
  // clear" mean one pose (found by the second independent review).
  if (!(Number.isFinite(t0) && Number.isFinite(t1) && t0 < t1)) throw new Error(`a step needs finite times with t0 < t1 (got ${t0}, ${t1})`);
  return judgeStep(scene, k, t0, t1, door, truck, ruleOf(options), options);
}

/** One step under a resolved rule; the times are already checked. */
function judgeStep(scene: CoMotionScene, k: number, t0: number, t1: number, door: Profile, truck: Profile, rule: Rule, options?: CertifyOptions): StepResult {
  const c = scene.clearanceMm;
  const q0 = door.at(t0);
  const q1 = door.at(t1);
  const s0 = truck.at(t0);
  const s1 = truck.at(t1);
  const base = { k, t0, t1, q0, q1, s0, s1, rule: rule.receipt };

  // Rest solids are drawn once, at the driving parameter's zero, and posed by the sweep's transforms. That holds only
  // when the driving parameter moves joints and draws nothing (found by the independent review).
  const reshaping = [scene.door, scene.truck].filter((mv) => modelShapeParams(mv.def).has(mv.param));
  if (reshaping.length > 0) {
    const reason = reshaping.map((mv) => `${mv.label}: its driving parameter ${mv.param} also sets the drawn shapes, so posing its rest solids doesn't stand for it`).join("; ");
    return { ...base, status: "sampled-only", reason, marginMm: NaN, sampledGapMm: NaN, boundMm: { door: NaN, truck: NaN } };
  }

  const ds = sliceOf(scene.door, q0, q1);
  const ts = sliceOf(scene.truck, s0, s1);
  const reasons: string[] = [];
  if (ds.why) reasons.push(`door: ${ds.why}`);
  if (ts.why) reasons.push(`truck: ${ts.why}`);
  if (rule.mutant !== "no-breaks") {
    const inside = breaksInside([door, truck], t0, t1);
    if (inside.length > 0) reasons.push(`a start, stop, hold or reversal at t = ${inside.map((b) => Math.round(b * 1e6) / 1e6).join(", ")} s falls between the samples ${t0} and ${t1}; the motion between them isn't monotone, so the step needs a sample there`);
  }
  for (const s of [ds, ts]) for (const st of s.states ?? []) for (const b of st.bodies) if (!isRigid(b.transform)) reasons.push(`body ${b.id} is not moved rigidly`);
  if (!ds.states || !ts.states) {
    return { ...base, status: "sampled-only", reason: reasons.join("; "), marginMm: NaN, sampledGapMm: NaN, boundMm: { door: NaN, truck: NaN } };
  }

  const truckStates = ts.states;
  const doorRt = runtimeOf(scene.door);
  const truckRt = runtimeOf(scene.truck);
  const doorK = posedAt(scene.door, q0, ds.states[0]);
  const doorK1 = posedAt(scene.door, q1, ds.states[1]);
  const truckK = posedAt(scene.truck, s0, ts.states[0]);
  const truckK1 = posedAt(scene.truck, s1, ts.states[1]);

  const doorMiss = new Map<string, number>();
  for (const rb of doorRt.rest) {
    let travel = ds.missedByBody[rb.id] ?? 0;
    if (rule.reuse !== null && travel > 0) travel = rule.reuse;
    const miss = travel > 0 ? travel + 2 * roundoffOf(rb, ds) : 0;
    doorMiss.set(rb.id, rule.mutant === "no-door-term" ? 0 : miss * rule.scale);
  }
  const truckMiss = new Map<string, number>();
  const truckRound = new Map<string, number>();
  for (const rb of truckRt.rest) {
    const travel = ts.missedByBody[rb.id] ?? 0;
    const r = travel > 0 ? 2 * roundoffOf(rb, ts) : 0;
    truckMiss.set(rb.id, rule.mutant === "no-truck-term" ? 0 : (travel > 0 ? travel + r : 0) * rule.scale);
    truckRound.set(rb.id, r * rule.scale);
  }

  // Pairs: every door body and every fixed obstacle against every truck body.
  const sides: Array<{ id: string; k: readonly Convex[]; k1: readonly Convex[]; miss: number }> = [];
  for (const rb of doorRt.rest) sides.push({ id: rb.id, k: doorK.get(rb.id) ?? [], k1: doorK1.get(rb.id) ?? [], miss: doorMiss.get(rb.id) ?? 0 });
  for (const f of scene.fixed) sides.push({ id: `fixed:${f.id}`, k: f.pieces, k1: f.pieces, miss: 0 });

  const pairs: PairReading[] = [];
  let worst: PairReading | null = null;
  let sampled = Infinity;
  let doorBound = 0;
  let truckBound = 0;
  for (const side of sides) doorBound = Math.max(doorBound, side.miss);
  // The hull of a piece's two poses holds every pose between them only when the piece translates: same rotation at both
  // ends, and a joint that can't turn in between (found by the independent review). Otherwise only the scalar form.
  const translates = (id: string): boolean => {
    const a = truckStates[0].bodies.find((b) => b.id === id)?.transform;
    const b = truckStates[1].bodies.find((b) => b.id === id)?.transform;
    if (!a || !b) return false;
    for (const i of [0, 1, 2, 4, 5, 6, 8, 9, 10]) if (a[i] !== b[i]) return false;
    return truckStates.every((st) => st.joints.every((j) => j.kind !== "revolute" || j.value === truckStates[0].joints.find((x) => x.id === j.id)?.value));
  };
  for (const rb of truckRt.rest) {
    const bk = truckK.get(rb.id) ?? [];
    const bk1 = truckK1.get(rb.id) ?? [];
    const hullAllowed = translates(rb.id);
    const hull = hullOf(bk, bk1);
    const missB = truckMiss.get(rb.id) ?? 0;
    const roundB = truckRound.get(rb.id) ?? 0;
    truckBound = Math.max(truckBound, missB);
    for (const side of sides) {
      // Enough: a box gap this wide clears the pair whatever the bounds; GJK isn't needed beyond it.
      const enough = c + side.miss + missB + 1;
      const gapK = lowerGap(side.k, bk, enough);
      const gapK1 = rule.mutant === "one-end" ? gapK : lowerGap(side.k1, bk1, enough);
      const noHull = !hullAllowed || rule.mutant === "no-truck-term" || rule.mutant === "samples-only";
      const hullK = noHull ? -Infinity : lowerGap(side.k, hull, enough);
      const hullK1 = noHull || rule.mutant === "one-end" ? hullK : lowerGap(side.k1, hull, enough);
      const hullGap = Math.min(hullK, hullK1);
      const subtract = rule.mutant === "samples-only" ? 0 : 1;
      const scalarMargin = Math.min(gapK, gapK1) - subtract * (side.miss + missB) - c;
      const hullMargin = hullGap - subtract * (side.miss + roundB) - c;
      const margin = Math.max(scalarMargin, hullMargin);
      sampled = Math.min(sampled, gapK, gapK1);
      const reading: PairReading = { a: side.id, b: rb.id, gapK, gapK1, hullGap, missA: side.miss, missB, roundB, scalarMargin, hullMargin, margin };
      if (options?.keepPairs) pairs.push(reading);
      if (!worst || margin < worst.margin) worst = reading;
    }
  }
  const boundMm = { door: doorBound, truck: truckBound };
  const marginMm = worst ? worst.margin : Infinity;
  const worstOut = worst ? { a: worst.a, b: worst.b, form: (worst.hullMargin >= worst.scalarMargin ? "hull" : "scalar") as "hull" | "scalar" } : undefined;
  const extra = options?.keepPairs ? { pairs } : {};

  if (reasons.length > 0) {
    return { ...base, status: "sampled-only", reason: reasons.join("; "), marginMm: NaN, sampledGapMm: sampled, worst: worstOut, boundMm, ...extra };
  }
  const clear = rule.mutant === "strict-gt" ? marginMm > 0 : marginMm >= 0;
  if (clear) return { ...base, status: "certified", marginMm, sampledGapMm: sampled, worst: worstOut, boundMm, ...extra };

  // Not certified: is a sample itself inside the clearance? Measure exactly where the lower bound fell short.
  let clash = false;
  for (const rb of truckRt.rest) {
    for (const side of sides) {
      const bk = truckK.get(rb.id) ?? [];
      const bk1 = truckK1.get(rb.id) ?? [];
      if (lowerGap(side.k, bk) < c && exactGap(side.k, bk, c + 1) < c) clash = true;
      else if (lowerGap(side.k1, bk1) < c && exactGap(side.k1, bk1, c + 1) < c) clash = true;
      if (clash) break;
    }
    if (clash) break;
  }
  return { ...base, status: clash ? "sampled-clash" : "unproven", marginMm, sampledGapMm: sampled, worst: worstOut, boundMm, ...extra };
}

export interface TimelineResult {
  readonly steps: readonly StepResult[];
  /** Every step certified, under `rule`. A certificate only when `rule.reviewed` is true too. */
  readonly certified: boolean;
  readonly firstFailure?: StepResult;
  readonly counts: Readonly<Record<StepStatus, number>>;
  readonly rule: RuleReceipt;
}

/**
 * Certify every step of one clock. Door and truck are posed at the same instants: the clock's. The clock is checked
 * whole before any step is judged: at least two times, every one finite, strictly increasing. An empty or one-time
 * clock has no step, and certifying it would read no geometry (found by the second independent review).
 */
export function certifyTimeline(scene: CoMotionScene, times: readonly number[], door: Profile, truck: Profile, options?: CertifyOptions): TimelineResult {
  if (times.length < 2) throw new Error(`a clock needs at least two times (got ${times.length}); with fewer there is no step to certify`);
  for (let k = 0; k < times.length; k++) {
    if (!Number.isFinite(times[k])) throw new Error(`clock time ${k} is not finite (${times[k]})`);
    if (k > 0 && !(times[k]! > times[k - 1]!)) throw new Error(`clock times must increase (${times[k - 1]} then ${times[k]})`);
  }
  // Resolve the rule once, so every step and the receipt read the same one.
  const rule = ruleOf(options);
  const steps: StepResult[] = [];
  const counts: Record<StepStatus, number> = { certified: 0, unproven: 0, "sampled-clash": 0, "sampled-only": 0 };
  let firstFailure: StepResult | undefined;
  for (let k = 0; k + 1 < times.length; k++) {
    const r = judgeStep(scene, k, times[k]!, times[k + 1]!, door, truck, rule, options);
    steps.push(r);
    counts[r.status]++;
    if (r.status !== "certified" && !firstFailure) {
      firstFailure = r;
      if (options?.stopAtFirstFailure) break;
    }
  }
  return { steps, certified: !firstFailure, ...(firstFailure ? { firstFailure } : {}), counts, rule: rule.receipt };
}

/** Exact gaps (negative: overlap) of every pair at one instant, posed by the kernel at the given parameter values. For resampling. */
export function exactGapsAt(scene: CoMotionScene, q: number, s: number): Array<{ a: string; b: string; gapMm: number }> {
  const ds = sliceOf(scene.door, q, q);
  const ts = sliceOf(scene.truck, s, s);
  if (!ds.states || !ts.states) throw new Error(`can't pose at fold ${q}, slide ${s}: ${ds.why ?? ts.why}`);
  const doorP = posedAt(scene.door, q, ds.states[0]);
  const truckP = posedAt(scene.truck, s, ts.states[0]);
  const out: Array<{ a: string; b: string; gapMm: number }> = [];
  const far = scene.clearanceMm + 1;
  for (const [bid, bp] of truckP) {
    for (const [aid, ap] of doorP) out.push({ a: aid, b: bid, gapMm: exactGap(ap, bp, far) });
    for (const f of scene.fixed) out.push({ a: `fixed:${f.id}`, b: bid, gapMm: exactGap(f.pieces, bp, far) });
  }
  return out;
}
