import type { Vec3Tuple } from "@permitzip/bim-geometry";
import type { PartSweep } from "./clearance";
import { apply, boxCorners } from "./resolve-2";
import { float32Ulp, type ResolvedBody, type ResolvedJoint } from "./resolve-common";

/**
 * A part's motion as something to ask questions of (parts with bodies and
 * joints, part model schema 3). A sweep names one parameter and the range it
 * moves through; the part is posed at evenly spaced values of it, and each
 * pose is a rigid move per body, so nothing here needs the geometry engine
 * or builds a solid.
 *
 * Sampling can miss what happens between two tested states. Every answer
 * here carries a bound on that, `missedMm`, worked out from the joints, not
 * from where the bodies end up: between two neighbouring states each joint
 * moves by the difference of its two values (a turn's whole travel, so a
 * full revolution in one step counts as one). A point of a body is carried
 * by every joint between it and the fixed piece; a slide moves it as far as
 * the slide goes, and a turn as far as its arc. The arc's radius is the
 * point's distance from that joint's axis plus however far the joints
 * beyond it can carry it, and never more than the rigid links between the
 * point and the axis can reach (so turns that undo each other don't inflate
 * it). Each turn counts its own step, even where two on one line undo
 * each other. The sum of these moves is the longest path the point can take
 * between the two states, so no point is further than half of it from the
 * nearer of the two. That holds whatever order the joints move in within the step, as
 * long as each joint stays between its two values over the step.
 *
 * Which joints do is the caller's to say (`parts.ts`, from the formulas,
 * by an allowlist): a joint whose value is a straight line in the driver
 * does, and a part with anything else (a floor, a sine, an axis or a stop
 * that moves with the driver) is answered with the states but marked
 * `uncertified`, never with a bound that doesn't hold.

 * This file knows nothing of part types: `parts.ts` poses a type's model at
 * each value (`partSweep`) and keeps the result.
 */

/** How many steps a sweep is tested in when it doesn't say. */
export const DEFAULT_SWEEP_STEPS = 180;

export function sweepSteps(sweep: PartSweep): number {
  return sweep.steps ?? DEFAULT_SWEEP_STEPS;
}

/** The driving parameter's value at tested state `i` of `steps + 1`: the two ends exactly, evenly spaced between. */
export function sweepValue(sweep: PartSweep, i: number, steps: number = sweepSteps(sweep)): number {
  if (i <= 0) return sweep.from;
  if (i >= steps) return sweep.to;
  return sweep.from + ((sweep.to - sweep.from) * i) / steps;
}

/** One tested state of a sweep: the driving parameter's value, where each body is, and each joint's value and axis. */
export interface SweepState {
  readonly value: number;
  /** The fixed piece (`ground`) first, then the model's bodies in order. */
  readonly bodies: readonly ResolvedBody[];
  readonly joints: readonly ResolvedJoint[];
}

/** The box a part's bodies pass through over a sweep, in the part's own frame (millimetres). */
export interface SweptBounds {
  /** The box of every tested state, each body grown by its own bound along the axes its joints can move it in. */
  readonly min: Vec3Tuple;
  readonly max: Vec3Tuple;
  /** How far beyond a tested state any point of the part can be between two of them (the largest body's bound). */
  readonly missedMm: number;
  /** The same bound for each body that has a solid, by body id; 0 for one that stays still. */
  readonly missedByBody: Readonly<Record<string, number>>;
  /** Per-body enclosures in the part frame, including axes on which a joint cannot move. */
  readonly byBody: Readonly<Record<string, { min: Vec3Tuple; max: Vec3Tuple }>>;
  /** How many states were tested (steps + 1). */
  readonly states: number;
  /** The most any joint turns between two neighbouring states, degrees (a turn's whole travel, never folded into one revolution). */
  readonly largestTurnDeg: number;
}

/** Enclose both the analytic bodies and the two Float32 writes (as drawn and as posed). */
export function encloseSweptMeshes(bounds: SweptBounds, first: SweepState): SweptBounds {
  const carrier = new Map(first.joints.map((joint) => [joint.child, joint]));
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const byBody: Record<string, { min: Vec3Tuple; max: Vec3Tuple }> = {};
  for (const body of first.bodies) {
    const box = bounds.byBody[body.id];
    if (!box) continue;
    const joints: ResolvedJoint[] = [];
    for (let j = carrier.get(body.id); j; j = carrier.get(j.parent)) joints.push(j);
    const rest = ([0, 1, 2] as const).map((a) => float32Ulp(body.drawnBounds.reduce((m, b) => Math.max(m, Math.abs(b.min[a]), Math.abs(b.max[a])), 0)) / 2);
    const lo: [number, number, number] = [...box.min];
    const hi: [number, number, number] = [...box.max];
    for (const a of [0, 1, 2] as const) {
      const rotates = joints.some((j) => j.kind === "revolute" && j.axis?.along[a] !== 1);
      const slides = joints.some((j) => j.kind === "prismatic" && j.axis?.along[a] !== 0);
      // A rotation can mix the rest-coordinate errors. On an unchanged axis, monotonic
      // rounding of the exact extremes already accounts for the storage error.
      const restPad = rotates ? Math.hypot(...rest) : slides ? rest[a]! : 0;
      lo[a] = Math.min(lo[a], Math.fround(lo[a] - restPad));
      hi[a] = Math.max(hi[a], Math.fround(hi[a] + restPad));
      min[a] = Math.min(min[a], lo[a]);
      max[a] = Math.max(max[a], hi[a]);
    }
    byBody[body.id] = { min: lo, max: hi };
  }
  return { ...bounds, min, max, byBody };
}

/** The most a joint may turn in one step: past a quarter turn a step is too coarse to stand for the motion between its ends, though the bound still holds. */
export const MAX_TURN_PER_STEP_DEG = 90;

/** A sweep the part can't be taken through: the first value it can't be posed at, and why. */
export interface SweepRefusal {
  readonly refusedAt: number;
  readonly why: string;
  /** Set when the only reason is a body this host hasn't loaded: not the part's fault, and another host may answer. */
  readonly unloaded?: true;
}

/** Every tested state of a sweep, posed by `poseAt` (the bodies and joints at a value, or the reason there are none). Stops at the first value that can't be posed. */
export function sweepStates(sweep: PartSweep, poseAt: (value: number) => { readonly bodies: readonly ResolvedBody[]; readonly joints: readonly ResolvedJoint[] } | string): readonly SweepState[] | SweepRefusal {
  const steps = sweepSteps(sweep);
  const out: SweepState[] = [];
  for (let i = 0; i <= steps; i++) {
    const value = sweepValue(sweep, i, steps);
    const pose = poseAt(value);
    if (typeof pose === "string") return { refusedAt: value, why: pose };
    out.push({ value, bodies: pose.bodies, joints: pose.joints });
  }
  return out;
}



/** How far one joint moves between two states: degrees for a turn, millimetres for a slide; a solved turn the shorter way round. */
function jointStep(before: ResolvedJoint, after: ResolvedJoint | undefined): number {
  if (before.kind === "fixed" || before.value === null || after?.value === null || after?.value === undefined) return 0;
  const d = after.value - before.value;
  if (before.kind !== "revolute" || before.solvedBy === undefined) return Math.abs(d);
  return Math.abs(d - 360 * Math.round(d / 360));
}

/** The nearest point to `p` on the line through `at` along the unit direction `along`. */
function foot(p: Vec3Tuple, at: Vec3Tuple, along: Vec3Tuple): Vec3Tuple {
  const t = (p[0] - at[0]) * along[0] + (p[1] - at[1]) * along[1] + (p[2] - at[2]) * along[2];
  return [at[0] + t * along[0], at[1] + t * along[1], at[2] + t * along[2]];
}

const crossLength = (a: Vec3Tuple, b: Vec3Tuple): number => Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);

/** The distance from a point to a line through `at` along the unit direction `along`: the cross product's length, so a point far along the line loses nothing to cancellation. */
function fromAxis(p: Vec3Tuple, at: Vec3Tuple, along: Vec3Tuple): number {
  return crossLength([p[0] - at[0], p[1] - at[1], p[2] - at[2]], along);
}

/** The most any turning joint turns between two neighbouring states, degrees (`sweptBounds` reports the same). */
export function largestTurnDeg(states: readonly SweepState[]): number {
  let most = 0;
  for (let i = 1; i < states.length; i++) {
    const now = new Map((states[i]?.joints ?? []).map((j) => [j.id, j]));
    for (const j of states[i - 1]?.joints ?? []) if (j.kind === "revolute") most = Math.max(most, jointStep(j, now.get(j.id)));
  }
  return most;
}

/**
 * The box every body passes through over the tested states. Each body is
 * its solid features' boxes as drawn, moved by the body's place at each
 * state: exact for box-shaped bodies, a little generous for others, and the
 * same on a host with no geometry engine. Each body keeps its own bound
 * (the joints that carry it), so a body that stays still isn't grown for
 * one that moves, and it is grown only along the axes those joints can move
 * it in: a turn moves nothing along its own axis, a slide nothing square to
 * its own. Null when no body has a solid.
 */
export function sweptBounds(states: readonly SweepState[]): SweptBounds | null {
  interface Reach {
    readonly min: [number, number, number];
    readonly max: [number, number, number];
    readonly moves: [boolean, boolean, boolean];
    missed: number;
    before: Vec3Tuple[] | null;
  }
  const reach = new Map<string, Reach>();
  let largestTurnDeg = 0;
  let prev: SweepState | null = null;
  for (const state of states) {
    // Each joint's move from the last state, and the joint that carries each body, as they were at the last state.
    const steps = new Map<string, number>();
    const carrier = new Map<string, ResolvedJoint>();
    if (prev) {
      const now = new Map(state.joints.map((j) => [j.id, j]));
      for (const j of prev.joints) {
        const step = jointStep(j, now.get(j.id));
        steps.set(j.id, step);
        carrier.set(j.child, j);
        if (j.kind === "revolute") largestTurnDeg = Math.max(largestTurnDeg, step);
      }
    }
    for (const body of state.bodies) {
      if (body.drawnBounds.length === 0) continue;
      const corners = body.drawnBounds.flatMap((b) => boxCorners(b)).map((c) => apply(body.transform, c));
      const r: Reach = reach.get(body.id) ?? { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], moves: [false, false, false], missed: 0, before: null };
      reach.set(body.id, r);
      for (const c of corners) {
        ([0, 1, 2] as const).forEach((a) => {
          if (c[a] < r.min[a]) r.min[a] = c[a];
          if (c[a] > r.max[a]) r.max[a] = c[a];
        });
      }
      if (r.before) {
        // The joints from this body back to the fixed piece, this body's own first.
        const chain: ResolvedJoint[] = [];
        for (let j = carrier.get(body.id); j && chain.length <= carrier.size; j = carrier.get(j.parent)) chain.push(j);
        for (const j of chain) {
          const step = steps.get(j.id) ?? 0;
          if (j.kind === "fixed" || step === 0) continue;
          const along = j.axis?.along;
          ([0, 1, 2] as const).forEach((a) => {
            if (!along || (j.kind === "revolute" ? along.some((v, i) => i !== a && v !== 0) : along[a] !== 0)) r.moves[a] = true;
          });
        }
        // Each turn counts its own step: two on one line can undo each other only when their values cancel exactly, which
        // two values that each read the driver needn't do between tested states (Fable r4c probe).
        const links = chain.map((joint) => ({ joint, step: steps.get(joint.id) ?? 0 }));
        for (const c of r.before) {
          // `path`: how far the joints so far can carry the point. `p` and `held`: a point that rides with the next joint's
          // child and the most the links so far keep the corner from it, whatever those joints do (the rigid chain's reach).
          let path = 0;
          let scale = Math.max(...c.map(Math.abs), ...body.transform.slice(12, 15).map(Math.abs));
          let p: Vec3Tuple = c;
          let held = 0;
          for (const { joint: j, step } of links) {
            scale = Math.max(scale, Math.abs(j.value ?? 0), ...(j.axis?.at.map(Math.abs) ?? []));
            if (j.kind === "fixed" || step === 0) continue;
            if (j.kind !== "revolute") {
              path += step;
              held += step;
              continue;
            }
            if (!j.axis) {
              path = Infinity;
              continue;
            }
            const out = fromAxis(p, j.axis.at, j.axis.along);
            scale = Math.max(scale, (out + held) * Math.abs((j.value ?? 0) * Math.PI / 180));
            path += ((step * Math.PI) / 180) * Math.min(fromAxis(c, j.axis.at, j.axis.along) + path, out + held);
            held += out;
            p = foot(p, j.axis.at, j.axis.along);
          }
          // Conversion to radians and composition of the rigid moves round at the scale of
          // the angle times its lever arm, and of the coordinates added at each joint.
          const roundoff = path > 0 ? 16 * Number.EPSILON * links.length * (scale + path) : 0;
          r.missed = Math.max(r.missed, path / 2 + roundoff);
        }
      }
      r.before = corners;
    }
    prev = state;
  }
  if (reach.size === 0) return null;
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const missedByBody: Record<string, number> = {};
  const byBody: Record<string, { min: Vec3Tuple; max: Vec3Tuple }> = {};
  let missedMm = 0;
  for (const [id, r] of reach) {
    missedByBody[id] = r.missed;
    missedMm = Math.max(missedMm, r.missed);
    ([0, 1, 2] as const).forEach((a) => {
      const grow = r.moves[a] ? r.missed : 0;
      r.min[a] -= grow;
      r.max[a] += grow;
      min[a] = Math.min(min[a], r.min[a]);
      max[a] = Math.max(max[a], r.max[a]);
    });
    byBody[id] = { min: r.min, max: r.max };
  }
  return { min, max, missedMm, missedByBody, byBody, states: states.length, largestTurnDeg };
}
