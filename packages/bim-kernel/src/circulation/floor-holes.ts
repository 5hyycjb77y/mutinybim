// SPDX-License-Identifier: Apache-2.0
import { planHostHoles } from "../hosting/voids";
import type { PhaseStanding } from "../organization/standing";
import { areaConvexPieces } from "../placement/area-pieces";
import { inspectPlanRings } from "../placement/plan-rings";
import { flatSlabTopOffsetMm, slabIsSloped } from "../placement/slab-top";
import { outlineAreaMm2 } from "../spaces/space-geometry";
import { elementsOfKind, isLiveElement } from "../store";
import { slabMaterialProblem } from "../surfaces/floor-junction-clearance";
import type { ModelState, Slab } from "../types";
import type { PlanObstacle } from "./plan-obstacles";

/** A hole in the floor this wide or wider is walked round, mm. A narrower one is not counted. */
export const FLOOR_HOLE_MM = 300;
/** A floor whose top is within this of the level holds someone walking on the level up, mm. */
const STEP_MM = 50;

export interface FloorHoles {
  /** The holes as convex pieces, each under its slab's id. */
  readonly holes: readonly PlanObstacle[];
  /** Slabs with a hole that couldn't be read. */
  readonly unread: readonly string[];
}

/**
 * The holes in a level's floors that no other floor there covers.
 * `planObstaclesInBand` reads what stands on a floor, not where the floor is missing: a check that says a way or a
 * place to stand is clear reads both. `topMm` is how high above the level the check looks: a hole in a slab wholly
 * above that is overhead. With `standing`, only the floors and cuts that stand in that phase. Reads the level's slabs,
 * not the whole model.
 */
export function floorHolesOnLevel(model: ModelState, levelId: string, topMm: number, standing?: PhaseStanding): FloorHoles {
  const floors = elementsOfKind(model.elements, "slab").flatMap((slab) => {
    if (!isLiveElement(slab) || slab.placement?.kind !== "area" || slab.placement.levelId !== levelId || standing?.of(slab) === "absent") return [];
    return [{ slab, outline: slab.placement.outline, cuts: planHostHoles(model.elements, slab, standing ?? null) }];
  });
  const overhead = (slab: Slab): boolean => !slabIsSloped(slab) && flatSlabTopOffsetMm(slab) - slab.thickness >= topMm;
  const unread = floors.flatMap(({ slab }) => inspectPlanRings(slab)?.problem && !overhead(slab) ? [slab.id] : []).sort();
  if (!floors.some((f) => f.cuts.length)) return { holes: [], unread };
  // A shared level ID does not put two slabs at the same height. Count only
  // flat support at the walking plane, and decompose it once per level.
  const supports = floors.flatMap(({ slab, outline, cuts }) => {
    if (slabIsSloped(slab) || Math.abs(flatSlabTopOffsetMm(slab)) > STEP_MM) return [];
    if (slabMaterialProblem(model.elements, slab)) return [];
    return [{ id: slab.id, pieces: areaConvexPieces(outline, cuts) }];
  });
  const holes = floors.flatMap(({ slab, cuts }) => {
    if (overhead(slab)) return [];
    return cuts.flatMap((ring): PlanObstacle[] => {
      const xs = ring.map((p) => p.x), ys = ring.map((p) => p.y);
      if (Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < FLOOR_HOLE_MM || outlineAreaMm2(ring) <= 0) return [];
      // Only the floor another slab really holds up closes the opening. What it leaves open stays an obstacle.
      const supported = supports.flatMap((s) => s.id === slab.id ? [] : s.pieces);
      // Keep the exposed pieces of a qualifying opening, even narrow strips
      // between supports. Decompose a concave opening even without a cover.
      return areaConvexPieces(ring, supported).map((outline): PlanObstacle => ({ id: slab.id, outline, grade: "exact" }));
    });
  });
  return { holes, unread };
}
