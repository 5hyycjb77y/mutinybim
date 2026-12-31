// SPDX-License-Identifier: Apache-2.0
import type { ModelState } from "@permitzip/bim-kernel";
import { axisOf } from "./moves";

type Vec3 = Parameters<typeof axisOf>[1];
/** Lowest and highest value. Equal where only one was given. */
export type DutyRange = readonly [low: number, high: number];

export interface LiftLoad {
  /** Everything that goes up, with the platform or hook if it rises too. */
  readonly massKg: DutyRange;
  readonly riseMm: number;
  /** How far it travels to rise that much. The same as the rise for a lift straight up. */
  readonly travelMm: number;
  /** Null: not known, and then no power is. */
  readonly seconds: number | null;
  /** Shaft watts for each electrical watt, above 0 through 1. */
  readonly motorEfficiency?: DutyRange;
  /** What the screw, gears or ropes pass on of the shaft's work, above 0 through 1. */
  readonly driveEfficiency?: DutyRange;
}

/** The work of raising a load at one steady speed. */
export interface LiftDuty {
  readonly riseMm: number;
  /** Along the way it travels, against its weight alone. */
  readonly forceN: DutyRange;
  /** Held by the raised load. It is not heat, and comes back when the load comes down. */
  readonly storedJ: DutyRange;
  readonly shaftW: DutyRange | null;
  readonly electricalW: DutyRange | null;
  readonly motorHeatW: DutyRange | null;
  /** Lost between the shaft and the load. */
  readonly driveHeatW: DutyRange | null;
  /** What is null here and why, and what the numbers leave out. */
  readonly notes: readonly string[];
}

const STANDARD_GRAVITY = 9.80665;
const times = ([low, high]: DutyRange, by: number): DutyRange => [low * by, high * by];
/** The most is needed where the least gets through. */
const over = ([low, high]: DutyRange, [least, most]: DutyRange): DutyRange => [low / most, high / least];
const lost = ([low, high]: DutyRange, [least, most]: DutyRange): DutyRange => [low * (1 / most - 1), high * (1 / least - 1)];
const ordered = ([low, high]: DutyRange) => low > 0 && low <= high && Number.isFinite(high);
const share = (range: DutyRange) => ordered(range) && range[1] <= 1;

export function liftDuty({ massKg, riseMm, travelMm, seconds, motorEfficiency, driveEfficiency }: LiftLoad): LiftDuty {
  if (!ordered(massKg)) throw new RangeError("Give the mass above zero, the lower value first.");
  // Rounding in a turned part's axis can leave the rise a hair more than the travel.
  if (!(riseMm > 0) || !Number.isFinite(travelMm) || riseMm > travelMm * (1 + 1e-9)) throw new RangeError("The load has to rise, and by no more than it travels.");
  if (seconds !== null && !(seconds > 0 && Number.isFinite(seconds))) throw new RangeError("Give a time above zero.");
  if (motorEfficiency && !share(motorEfficiency)) throw new RangeError("Give the motor's efficiency above 0 through 1, the lower value first.");
  if (driveEfficiency && !share(driveEfficiency)) throw new RangeError("Give the drive's efficiency above 0 through 1, the lower value first.");
  const weightN = times(massKg, STANDARD_GRAVITY);
  const storedJ = times(weightN, riseMm / 1000);
  const loadW = seconds === null ? null : times(storedJ, 1 / seconds);
  const shaftW = loadW && (driveEfficiency ? over(loadW, driveEfficiency) : loadW);
  const duty = {
    forceN: times(weightN, Math.min(1, riseMm / travelMm)), storedJ, shaftW,
    electricalW: shaftW && motorEfficiency ? over(shaftW, motorEfficiency) : null,
    motorHeatW: shaftW && motorEfficiency ? lost(shaftW, motorEfficiency) : null,
    driveHeatW: loadW && driveEfficiency ? lost(loadW, driveEfficiency) : null,
  };
  if (Object.values(duty).some((range) => range?.some((n) => !Number.isFinite(n)))) throw new RangeError("These values are too large or too small to work out. Check the units.");
  return {
    riseMm, ...duty,
    notes: [
      ...(seconds === null ? ["No time was given, so no power is known."] : []),
      ...(motorEfficiency ? [] : ["No motor efficiency was given, so the electrical power and the motor's heat aren't known."]),
      ...(driveEfficiency ? [] : ["No loss between the shaft and the load was given, so the shaft power is the least it can be."]),
      "One steady speed. Starting current, speeding up, friction on guides, a counterweight and the duty cycle aren't counted.",
    ],
  };
}

/** How much a part rises for each millimetre along this line of its own. Below 0 it goes down. Null when that can't be read. */
export function riseShare(model: Pick<ModelState, "elements">, partId: string, localAxis: Vec3): number | null {
  const part = model.elements[partId];
  return part?.kind === "part" ? axisOf(part, localAxis)?.z ?? null : null;
}
