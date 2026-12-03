import type { PackReadDef } from "@permitzip/bim-pack/runtime";
import { z } from "zod";

const axes = [0, 1, 2] as const;
export const vector = z.tuple([z.number(), z.number(), z.number()]).readonly();
export type Vec3 = z.output<typeof vector>;
export const bounds = z.strictObject({ min: vector, max: vector })
  .refine(b => axes.every(axis => b.min[axis] < b.max[axis]), "An obstruction needs positive volume on every axis.");
export type Bounds3M = z.output<typeof bounds>;
const observer = z.strictObject({
  id: z.string().trim().min(1), positionM: vector, direction: vector, rangeM: z.number().positive(),
  halfAngleDeg: z.number().positive().max(180),
});
export const sceneSchema = z.strictObject({
  observers: z.array(observer).min(1).readonly(),
  samplesM: z.array(vector).min(1).readonly(),
  obstructionsM: z.array(bounds).readonly(),
  requiredFraction: z.number().positive().max(1),
});
export type CoverageScene = z.output<typeof sceneSchema>;

/** A provider supplies conservative occupied bounds in the scene's metre frame.
 * The optional union represents all sweep poses at once.
 */
export interface MovingLeafSweepProvider {
  sweptBoundsM(): readonly Bounds3M[];
}
export interface CoverageSummary {
  readonly samples: number;
  readonly observers: number;
  readonly obstructionModel: "static" | "static_and_swept_bounds";
  readonly coveredSamples: number;
  readonly coveredFraction: number;
  readonly nominal: "pass" | "fail";
  readonly nMinusOne: "pass" | "fail";
}

function prepareObserver(input: z.output<typeof observer>) {
  const magnitude = Math.hypot(...input.direction);
  if (!Number.isFinite(magnitude) || magnitude === 0) throw new RangeError("An observer needs a finite, nonzero direction.");
  const [x, y, z] = input.direction;
  const aim: Vec3 = [x / magnitude, y / magnitude, z / magnitude];
  return { position: input.positionM, aim, range: input.rangeM, cosHalfAngle: Math.cos(input.halfAngleDeg * Math.PI / 180) };
}

/** Closed segment versus a solid axis-aligned box, clipping its parameter to [0, 1]. */
export function intersects(box: Bounds3M, origin: Vec3, delta: Vec3): boolean {
  let lo = 0;
  let hi = 1;
  for (const axis of axes) {
    const d = delta[axis];
    if (d === 0) {
      if (origin[axis] < box.min[axis] || origin[axis] > box.max[axis]) return false;
      continue;
    }
    const a = (box.min[axis] - origin[axis]) / d;
    const b = (box.max[axis] - origin[axis]) / d;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
    if (lo > hi) return false;
  }
  return true;
}

export type OcclusionTest = (origin: Vec3, delta: Vec3) => boolean;
function observes(sensor: ReturnType<typeof prepareObserver>, sample: Vec3, solids: readonly Bounds3M[], extra: readonly OcclusionTest[]): boolean {
  const delta: Vec3 = [sample[0] - sensor.position[0], sample[1] - sensor.position[1], sample[2] - sensor.position[2]];
  const distance = Math.hypot(...delta);
  if (distance === 0 || distance > sensor.range) return false;
  const [x, y, z] = sensor.aim;
  const cosine = x * (delta[0] / distance) + y * (delta[1] / distance) + z * (delta[2] / distance);
  if (cosine + 4 * Number.EPSILON < sensor.cosHalfAngle) return false;
  return !solids.some(box => intersects(box, sensor.position, delta)) && !extra.some(blocks => blocks(sensor.position, delta));
}

/** Each supplied sample has equal weight. Removing one observer loses exactly
 * its exclusively observed samples. Only aggregate diagnostics leave this read.
 */
export function measureCoverage(input: CoverageScene, extra: readonly OcclusionTest[], sweep?: MovingLeafSweepProvider) {
  const scene = sceneSchema.parse(input);
  if (new Set(scene.observers.map(s => s.id)).size !== scene.observers.length) throw new TypeError("Observer ids must be unique.");
  const sensors = scene.observers.map(prepareObserver);
  const solids = sweep ? [...scene.obstructionsM, ...z.array(bounds).parse(sweep.sweptBoundsM())] : scene.obstructionsM;
  const exclusive = sensors.map(() => 0);
  let coveredSamples = 0;
  for (const sample of scene.samplesM) {
    let hits = 0;
    let first = 0;
    for (const [index, sensor] of sensors.entries()) {
      if (!observes(sensor, sample, solids, extra)) continue;
      if (++hits === 2) break;
      first = index;
    }
    if (hits > 0) coveredSamples++;
    if (hits === 1) exclusive[first] = exclusive[first]! + 1;
  }
  const worstLoss = exclusive.reduce((largest, count) => Math.max(largest, count), 0);
  const samples = scene.samplesM.length;
  const coveredFraction = coveredSamples / samples;
  const nMinusOneFraction = (coveredSamples - worstLoss) / samples;
  const summary: CoverageSummary = {
    samples, observers: sensors.length, obstructionModel: sweep ? "static_and_swept_bounds" : "static",
    coveredSamples, coveredFraction, nominal: coveredFraction >= scene.requiredFraction ? "pass" : "fail",
    nMinusOne: nMinusOneFraction >= scene.requiredFraction ? "pass" : "fail",
  };
  return { summary, nMinusOneFraction };
}

export function coverageSummary(input: CoverageScene, sweep?: MovingLeafSweepProvider): CoverageSummary {
  return measureCoverage(input, [], sweep).summary;
}

export const coverageRead: PackReadDef = {
  id: "security.static_coverage", label: "Aggregate synthetic coverage",
  run(_model, input) {
    const parsed = sceneSchema.safeParse(input);
    if (!parsed.success) return { refused: "Supply finite 3D fixture geometry, observers and a positive target fraction." };
    try { return coverageSummary(parsed.data); }
    catch (error) {
      if (error instanceof TypeError || error instanceof RangeError) return { refused: error.message };
      throw error;
    }
  },
};
