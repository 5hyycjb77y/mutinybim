import type { ModelState, PackReadDef } from "@permitzip/bim-pack/runtime";
import { z } from "zod";
import { bounds, intersects, measureCoverage, vector, type Bounds3M, type CoverageScene, type OcclusionTest, type Vec3 } from "./coverage";
const id = z.string().min(1);
const quaternion = z.tuple([z.number(), z.number(), z.number(), z.number()]).readonly().refine(q => Math.abs(Math.hypot(...q) - 1) <= 1e-9, "A rotation needs a unit quaternion.");
const pose = z.strictObject({
  rotation: quaternion,
  translationM: vector
});
const poseSet = z.strictObject({
  domain: z.enum(["finite", "sampled"]),
  poses: z.array(pose).min(1).readonly()
});
export interface RigidPoseProvider {
  poses(): z.output<typeof poseSet>;
}
export const modelSceneSchema = z.strictObject({
  openingId: id,
  levelId: id,
  sourceY: z.enum(["north", "south"]),
  sampleOffsetsMm: z.array(vector).min(1),
  observers: z.array(z.strictObject({
    elementId: id,
    direction: vector,
    rangeM: z.number().positive(),
    halfAngleDeg: z.number().positive().max(180)
  })).min(1),
  obstructions: z.array(z.strictObject({
    elementId: id,
    heightMm: z.number().positive()
  })),
  requiredFraction: z.number().positive().max(1),
  movingBoundsM: z.array(bounds).min(1).optional(),
  poseSet: poseSet.optional()
}).refine(s => !s.poseSet || s.movingBoundsM, "A supplied pose set requires local rigid solids.");
export type ModelCoverageInput = z.input<typeof modelSceneSchema>;
type Status = "pass" | "fail" | "could_not_verify";
export interface ModelCoverageResult {
  status: Status;
  nominal: Status;
  nMinusOne: Status;
  reason: string;
  poseCount: number;
  minimumCoveredFraction: number | null;
  minimumNMinusOneFraction: number | null;
}
const unknown = (reason: string): ModelCoverageResult => ({
  status: "could_not_verify",
  nominal: "could_not_verify",
  nMinusOne: "could_not_verify",
  reason,
  poseCount: 0,
  minimumCoveredFraction: null,
  minimumNMinusOneFraction: null
});
const subtract = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** Intersect in the box's local frame. Transposition inverts the proper rigid rotation. */
function orientedBox(box: Bounds3M, p: z.output<typeof pose>): OcclusionTest {
  const [x, y, z, w] = p.rotation;
  const local = ([i,j,k]: Vec3): Vec3 => [
    (1 - 2*(y*y + z*z))*i + 2*(x*y + w*z)*j + 2*(x*z - w*y)*k,
    2*(x*y - w*z)*i + (1 - 2*(x*x + z*z))*j + 2*(y*z + w*x)*k,
    2*(x*z + w*y)*i + 2*(y*z - w*x)*j + (1 - 2*(x*x + y*y))*k,
  ];
  return (origin, delta) => intersects(box, local(subtract(origin, p.translationM)), local(delta));
}
class SceneError extends Error {}
function extract(model: Pick<ModelState, "elements">, input: z.output<typeof modelSceneSchema>) {
  const {
      elements
    } = model,
    target = elements[input.openingId],
    level = elements[input.levelId];
  const host = target?.kind === "opening" ? elements[target.hostId] : undefined;
  if (level?.kind !== "level" || target?.kind !== "opening" || host?.kind !== "wall") throw new SceneError("A declared opening, wall host or level is missing.");
  const dx = host.end.x-host.start.x, dy = host.end.y-host.start.y, run = Math.hypot(dx,dy);
  const toleranceMm = 1e-3;
  const distance = Math.hypot(host.start.x+dx/run*target.offset-target.position.x, host.start.y+dy/run*target.offset-target.position.y);
  if (!(run>toleranceMm && target.width>0 && distance<=toleranceMm &&
    target.offset-target.width/2>=-toleranceMm && target.offset+target.width/2<=run+toleranceMm)) {
    throw new SceneError("The opening position or extent disagrees with its host.");
  }
  const elevation = level.elevationMm;
  for (const element of [target, host]) {
    const p = "placement" in element ? element.placement : undefined;
    const partition = element.partition?.level;
    if (p && p.levelId !== level.id || partition && partition !== "*" && partition !== level.id && partition !== level.name || !p && (!partition || partition === "*") && Object.values(elements).filter(e => e.kind === "level").length !== 1) throw new SceneError("Opening geometry has an unresolved level.");
  }
  const sign = input.sourceY === "north" ? -1 : 1;
  const metric = (x: number, y: number, z: number): Vec3 => vector.parse([x / 1000, sign * y / 1000, z / 1000]);
  function placed(key: string) {
    const el = elements[key],
      p = el?.kind === "component" ? el.placement : undefined;
    if (el?.kind !== "component" || p?.kind !== "point" || p.levelId !== input.levelId) throw new SceneError("A declared scene component lacks a matching point placement.");
    return {
      el,
      p,
      at: metric(p.position.x, p.position.y, elevation + p.offsetMm)
    };
  }
  const scene: CoverageScene = {
    observers: input.observers.map(o => ({
      id: o.elementId,
      positionM: placed(o.elementId).at,
      direction: [o.direction[0], o.direction[1] * sign, o.direction[2]],
      rangeM: o.rangeM,
      halfAngleDeg: o.halfAngleDeg
    })),
    samplesM: input.sampleOffsetsMm.map(([x, y, z]) => metric(target.position.x + x, target.position.y + y, level.elevationMm + z)),
    requiredFraction: input.requiredFraction,
    obstructionsM: []
  };
  const blockers = input.obstructions.map(o => {
    const {
        el,
        p,
        at
      } = placed(o.elementId),
      x = el.size.x / 2000,
      y = el.size.y / 2000;
    const angle = p.rotationDeg * sign * Math.PI / 360;
    const b = bounds.parse({
      min: [-x, -y, 0],
      max: [x, y, o.heightMm / 1000]
    });
    return orientedBox(b, pose.parse({
      translationM: at,
      rotation: [0, 0, Math.sin(angle), Math.cos(angle)]
    }));
  });
  return {
    scene,
    blockers
  };
}
/** Only aggregate fractions and verdicts leave the model projection. Each
 * finite pose belongs to an explicitly discrete modeled domain. A sampled
 * continuum remains incomplete between the supplied poses. */
export function assessModelCoverage(model: Pick<ModelState, "elements">, raw: unknown, provider?: RigidPoseProvider): ModelCoverageResult {
  const parsed = modelSceneSchema.safeParse(raw);
  if (!parsed.success) return unknown("Could not verify the declared geometry, rigid transforms or sample criteria.");
  const data = parsed.data;
  try {
    const {
      scene,
      blockers
    } = extract(model, data);
    if (provider && data.poseSet) return unknown("Two pose sources were supplied.");
    if (provider && !data.movingBoundsM) return unknown("A pose provider requires local rigid solids.");
    const poses = provider ? poseSet.parse(provider.poses()) : data.poseSet;
    if (data.movingBoundsM && !poses) return unknown("Moving geometry lacks a pose set.");
    let minimumCoveredFraction = 1,
      minimumNMinusOneFraction = 1;
    const positions = poses?.poses ?? [null];
    for (const p of positions) {
      const extra = p ? blockers.concat(data.movingBoundsM!.map(b => orientedBox(b, p))) : blockers;
      const {
        summary,
        nMinusOneFraction
      } = measureCoverage(scene, extra);
      minimumCoveredFraction = Math.min(minimumCoveredFraction, summary.coveredFraction);
      minimumNMinusOneFraction = Math.min(minimumNMinusOneFraction, nMinusOneFraction);
    }
    const verdict = (fraction: number): Status => fraction < scene.requiredFraction ? "fail" : poses?.domain === "sampled" ? "could_not_verify" : "pass";
    const nominal = verdict(minimumCoveredFraction),
      nMinusOne = verdict(minimumNMinusOneFraction);
    const reason = nMinusOne === "fail" ? "At least one evaluated aggregate nominal or single-loss fraction misses the stated criterion." : nMinusOne === "could_not_verify" ? "Sampled poses meet the stated criterion. Coverage between samples is unknown." : "The supplied samples meet both criteria throughout the declared static or finite discrete model.";
    return {
      status: nMinusOne,
      nominal,
      nMinusOne,
      reason,
      poseCount: positions.length,
      minimumCoveredFraction,
      minimumNMinusOneFraction
    };
  } catch (error) {
    return unknown(error instanceof SceneError ? error.message : "Could not verify the supplied geometry or pose evaluation.");
  }
}
export const modelCoverageRead: PackReadDef = {
  id: "security.model_coverage",
  label: "Aggregate modeled opening coverage",
  run: (model, input) => assessModelCoverage(model, input)
};
