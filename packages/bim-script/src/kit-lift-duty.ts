// SPDX-License-Identifier: Apache-2.0
import { copyPlainData } from "@permitzip/bim-kernel";
import type { DutyRange, LiftDuty, MoveAnswer } from "@permitzip/bim-moves";
import { measureIn, type Measure } from "@permitzip/bim-units";
import type { ScriptContext } from "./context";
import { move, type SlideCheckSpec } from "./kit-move";
import { assertKnownOptions, knownOptionKeys } from "./option-keys";
import { onCompleteWorking, ScriptBuildError } from "./working";

export interface LiftDutySpec {
  /** The lift, as `checks.move` takes a slide. */
  readonly lift: SlideCheckSpec;
  /** Everything that goes up, with the platform if it rises too. One value, or the lowest and highest. */
  readonly mass: Measure | readonly [low: Measure, high: Measure];
  /** How long the whole lift takes. Left out, no power is known. */
  readonly time?: Measure;
  /** Shaft power out for electrical power in, above 0 through 1. One value, or the lowest and highest. */
  readonly motorEfficiency?: number | readonly [low: number, high: number];
  /** What the screw, gears or ropes pass on, above 0 through 1. One value, or the lowest and highest. */
  readonly driveEfficiency?: number | readonly [low: number, high: number];
}
export interface LiftDutyAnswer {
  /** Whether the way up is clear, as `checks.move` says. The duty doesn't prove it. */
  readonly state: MoveAnswer["state"];
  readonly move: MoveAnswer;
  /** Null when the lift is blocked, or the load doesn't go up. `reason` says which. */
  readonly duty: LiftDuty | null;
  readonly reason: string | null;
}

const OPTIONS = knownOptionKeys<LiftDutySpec>({ lift: true, mass: true, time: true, motorEfficiency: true, driveEfficiency: true });
const LIFT_OPTIONS = knownOptionKeys<SlideCheckSpec>({ partId: true, kind: true, localAxis: true, from: true, to: true, restsOn: true });
const invalid = (): never => { throw new ScriptBuildError("Give checks.liftDuty plain data: a slide as lift, a mass, and a time and efficiencies if you have them. Leave out what you don't have instead of passing undefined."); };

function measured(value: Measure, kind: "mass" | "time", unit: "kg" | "s"): number {
  if (value?.kind !== kind || !Number.isFinite(value.value) || value.value <= 0) throw new ScriptBuildError(`Give checks.liftDuty a ${kind} above zero, such as units.of("${kind}", ${kind === "mass" ? "500, \"kg\"" : "20, \"s\""}).`);
  return measureIn(value, unit);
}
const isPair = <T>(value: T | readonly [T, T]): value is readonly [T, T] => Array.isArray(value);
function rangeOf<T>(given: T | readonly [T, T], name: string, read: (value: T) => number): DutyRange {
  const pair = isPair(given) ? given : [given, given] as const;
  if (pair.length !== 2) throw new ScriptBuildError(`Give ${name} in checks.liftDuty as one value, or as the lowest and highest.`);
  const range = [read(pair[0]), read(pair[1])] as const;
  if (range[0] > range[1]) throw new ScriptBuildError(`Give the lower value of ${name} first in checks.liftDuty.`);
  return range;
}
function efficiency(value: number): number {
  if (typeof value !== "number" || !(value > 0 && value <= 1)) throw new ScriptBuildError("Give an efficiency in checks.liftDuty as a fraction above 0 through 1. 90% is 0.9.");
  return value;
}

/** What it takes to raise a load along a lift, with whether the way is clear. */
export async function liftDuty(ctx: ScriptContext, request: LiftDutySpec): Promise<LiftDutyAnswer> {
  const spec = copyPlainData(request, invalid);
  assertKnownOptions(spec, OPTIONS, "checks.liftDuty");
  if (spec.lift?.kind !== "slide") throw new ScriptBuildError("Give checks.liftDuty a slide as lift: { partId, kind: \"slide\", localAxis, from, to }.");
  assertKnownOptions(spec.lift, LIFT_OPTIONS, "checks.liftDuty lift");
  const massKg = rangeOf(spec.mass, "mass", (value) => measured(value, "mass", "kg"));
  const seconds = spec.time === undefined ? null : measured(spec.time, "time", "s");
  const motorEfficiency = spec.motorEfficiency === undefined ? undefined : rangeOf(spec.motorEfficiency, "motorEfficiency", efficiency);
  const driveEfficiency = spec.driveEfficiency === undefined ? undefined : rangeOf(spec.driveEfficiency, "driveEfficiency", efficiency);
  const { lift } = spec;
  const answer = await move(ctx, lift);
  const none = (reason: string): LiftDutyAnswer => ({ state: answer.state, move: answer, duty: null, reason });
  if (answer.state === "blocked") return none("Something is in the way of this lift.");
  const { liftDuty: dutyOf, riseShare } = await import("@permitzip/bim-moves");
  const share = onCompleteWorking(ctx, "checks.liftDuty", (model) => riseShare(model, lift.partId, lift.localAxis));
  const byMm = measureIn(lift.to, "mm") - measureIn(lift.from, "mm");
  const riseMm = share === null ? NaN : share * byMm;
  if (!Number.isFinite(riseMm)) return none("Which way this lift goes can't be read.");
  // A level slide of a turned part can come out a hair up or down.
  if (riseMm <= Math.abs(byMm) * 1e-9) return none("The load doesn't go up.");
  return { state: answer.state, move: answer, reason: null, duty: dutyOf({ massKg, riseMm, travelMm: Math.abs(byMm), seconds, ...(motorEfficiency ? { motorEfficiency } : {}), ...(driveEfficiency ? { driveEfficiency } : {}) }) };
}
