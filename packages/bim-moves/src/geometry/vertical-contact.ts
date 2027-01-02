// SPDX-License-Identifier: Apache-2.0
import { copyPlainData } from "@permitzip/bim-kernel";
import type { Measure, SiInput } from "@permitzip/bim-units";
import { add, exactly, mul, reciprocal, root, sub, type Interval } from "../interval";

type Range<T> = readonly [T, T];
type Seconds = SiInput<"time", "s">;
type Newtons = SiInput<"force", "N">;

/** One rigid load initially resting on a level deck. Only gravity and the upward
 * normal act on it. The deck translates vertically without tilting or rotating. */
export interface VerticalContactInput {
  readonly motion: "vertical-minimum-jerk";
  readonly contact: "unrestrained-on-level-deck";
  /** Signed displacement in metres. Positive is up. */
  readonly riseM: SiInput<"length", "m">;
  readonly durationS: Seconds;
  readonly massKg: Range<SiInput<"mass", "kg">>;
  /** Positive downward magnitude in m/s², constant during the stroke. */
  readonly gravityMPerS2: Range<SiInput<"acceleration", "m/s2">>;
}

export type VerticalContactAnswer =
  | {
      readonly verdict: "kept" | "not_kept" | "not_proven";
      /** Force required to follow the deck. A negative demand cannot be supplied. */
      readonly minimumRequiredN: Range<Newtons>;
      /** Time of minimum demand from stroke start, not the instant of separation. */
      readonly atSeconds: Range<Seconds>;
    }
  | {
      readonly verdict: "not_proven";
      readonly reason: "invalid_declaration" | "numeric_range";
      readonly minimumRequiredN: null;
      readonly atSeconds: null;
    };

function positiveRange(x: Interval): boolean {
  return Array.isArray(x) && x.length === 2 && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[0] > 0 && x[0] <= x[1];
}

function invalid(): VerticalContactAnswer {
  return { verdict: "not_proven", reason: "invalid_declaration", minimumRequiredN: null, atSeconds: null };
}

/** Check the entire prescribed stroke. Numeric fields declare coherent SI.
 * Use checkMeasuredVerticalContact for serialized data with dimension tags.
 * Recompute after any edit. An interrupted stroke is outside this model.
 * Strict compression proves support for
 * every declared mass and gravity. A strictly negative minimum for every case
 * disproves retention. Grazing or mixed signs remain unresolved. No post-loss
 * trajectory, impact, load sharing or strength calculation is implied. */
export function checkVerticalContact(input: VerticalContactInput): VerticalContactAnswer {
  let q: VerticalContactInput;
  try {
    q = copyPlainData(input, () => { throw new Error("Invalid contact"); }, { depth: 2, entries: 11, characters: 256 });
  } catch {
    return invalid();
  }
  if (!q || Object.keys(q).length !== 6 || q.motion !== "vertical-minimum-jerk" || q.contact !== "unrestrained-on-level-deck"
    || !Number.isFinite(q.riseM) || q.riseM === 0 || !Number.isFinite(q.durationS) || q.durationS <= 0
    || !positiveRange(q.massKg) || !positiveRange(q.gravityMPerS2)) {
    return invalid();
  }

  // z = h(10u³ − 15u⁴ + 6u⁵), u = t/T. Its acceleration is 60h u(1−u)(1−2u)/T².
  // Both ends have zero acceleration. The minimum is −10|h|/(√3 T²) at
  // (3 + √3)/6 on the way up and (3 − √3)/6 on the way down.
  const sqrt3 = root(exactly(3));
  const u = mul((q.riseM > 0 ? add : sub)(exactly(3), sqrt3), reciprocal(exactly(6)));
  const duration = exactly(q.durationS);
  const atSeconds = mul(duration, u);
  // Divide twice so squaring a long duration cannot overflow.
  const inverseT = reciprocal(duration);
  const scale = mul(mul(exactly(Math.abs(q.riseM)), inverseT), inverseT);
  const peak = mul(scale, mul(exactly(10), reciprocal(sqrt3)));
  const minimumRequiredN = mul(q.massKg, sub(q.gravityMPerS2, peak));
  if (!minimumRequiredN.every(Number.isFinite) || !atSeconds.every(Number.isFinite)) {
    return { verdict: "not_proven", reason: "numeric_range", minimumRequiredN: null, atSeconds: null };
  }
  const verdict = minimumRequiredN[0] > 0 ? "kept" : minimumRequiredN[1] < 0 ? "not_kept" : "not_proven";
  return { verdict, minimumRequiredN, atSeconds };
}

function record(x: unknown, size: number): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x) && Object.keys(x).length === size;
}

function reading(x: unknown, kind: Measure["kind"]): x is Measure {
  return record(x, 2) && Object.hasOwn(x, "kind") && Object.hasOwn(x, "value")
    && x.kind === kind && Number.isFinite(x.value);
}

function pair(x: unknown, kind: Measure["kind"]): x is Range<Measure> {
  return Array.isArray(x) && x.length === 2 && reading(x[0], kind) && reading(x[1], kind);
}

/** Read a serialized stroke. Keep motion and contact as in VerticalContactInput.
 * Supply rise, duration, mass and gravity as coherent SI Measures ({kind, value}),
 * with two endpoints for mass and gravity. Refuse untagged or mixed values. */
export function checkMeasuredVerticalContact(input: unknown): VerticalContactAnswer {
  let q: unknown;
  try {
    q = copyPlainData(input, () => { throw new Error("Invalid measures"); }, { depth: 3, entries: 23, characters: 256 });
  } catch {
    return invalid();
  }
  if (!record(q, 6) || !["motion", "contact", "rise", "duration", "mass", "gravity"].every(k => Object.hasOwn(q, k))
    || q.motion !== "vertical-minimum-jerk" || q.contact !== "unrestrained-on-level-deck"
    || !reading(q.rise, "length") || !reading(q.duration, "time") || !pair(q.mass, "mass") || !pair(q.gravity, "acceleration")) {
    return invalid();
  }
  return checkVerticalContact({
    motion: q.motion, contact: q.contact, riseM: q.rise.value, durationS: q.duration.value,
    massKg: [q.mass[0].value, q.mass[1].value], gravityMPerS2: [q.gravity[0].value, q.gravity[1].value],
  });
}
