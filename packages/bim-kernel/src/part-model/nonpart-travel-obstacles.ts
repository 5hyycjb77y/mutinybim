import { asCeiling } from "../ceilings/read";
import { elementSolid, solidOfShape } from "../drawing/solids";
import { flatSlabTopOffsetMm } from "../placement/slab-top";
import { levelOf } from "../fields/providers/level-room";
import { classSolidsOf, hasClassSolids } from "../kinds/class-solids-point";
import { activeClassRegistry } from "../registry";
import { sizeWidth, sizeHeight } from "../routing/rules";
import type { Vec3 } from "../parts";
import type { BimElement, ModelState, Vec2 } from "../types";
import type { RigidContactObstacle } from "./rigid-contact";

type Bounds = { min: Vec3; max: Vec3 };

// Some legacy bodies get their height from view rules. Their plan extents
// can exclude them without assuming a particular ceiling or storey height.
function planEnvelope(el: BimElement): { points: readonly Vec2[]; pad: number } | undefined {
  switch (el.kind) {
    case "equipment":
    case "component": return { points: [el.position], pad: Math.hypot(el.size.x, el.size.y) / 2 };
    case "terminal": return { points: [el.position], pad: 300 };
    case "riser_segment":
    case "tap":
    case "elbow":
    case "duct_segment": {
      const p = el.profile;
      const size = p.shape === "rect" ? Math.max(p.width, p.height) : p.diameter;
      return { points: el.kind === "duct_segment" ? [el.start, el.end] : [el.position], pad: size };
    }
    case "mounting_plane": return { points: [el.min, el.max], pad: 0 };
    case "slab": return { points: el.outline, pad: 0 };
    case "ceiling": return { points: asCeiling(el)?.outline ?? [], pad: 75 };
    case "beam": return { points: [el.start, el.end], pad: 400 };
    case "wall": return { points: [el.start, el.end], pad: Math.max(55, el.thickness / 2) };
  }
  return undefined;
}

/** Candidate native solids. A rectangular column provides a contact witness.
 * Other native bodies provide exclusion only, including every component of
 * a multi-mesh class solid. IFC references are outside this native query. */
export function nonpartTravelObstacles(model: ModelState, reach: Bounds): RigidContactObstacle[] {
  const out: RigidContactObstacle[] = [];
  for (const el of Object.values(model.elements)) {
    if (el.kind === "part" || ("deleted" in el && el.deleted)) continue;
    const floor = levelOf(model.elements, el)?.elevationMm ?? 0;
    const plan = planEnvelope(el);
    const slabTop = el.kind === "slab" && !(el.placement?.kind === "area" && el.placement.slope) ? floor + flatSlabTopOffsetMm(el) : undefined;
    const slabOutside = el.kind === "slab" && slabTop !== undefined &&
      (slabTop < reach.min[2] - 0.001 || slabTop - el.thickness > reach.max[2] + 0.001);
    if (plan && !slabOutside) {
      if (!plan.points.length || ![0, 1].some(axis => {
        const values = plan.points.map(p => axis === 0 ? p.x : p.y);
        return values.every(v => v + plan.pad < reach.min[axis]! - 0.001) ||
          values.every(v => v - plan.pad > reach.max[axis]! + 0.001);
      })) out.push({ id: el.id });
      // A class can add geometry beyond the default body.
    }
    const cls = hasClassSolids() && classSolidsOf(el, { elements: model.elements, floorMm: floor }, activeClassRegistry());
    if (!cls && plan) continue;
    const solids = cls ? cls.map(p => solidOfShape(el.id, p.shape)) : [elementSolid(model, el, floor)];
    for (const solid of solids) {
      if (!solid) {
        if (cls || el.kind === "run_segment" || el.kind === "run_fitting" || el.kind === "column") out.push({ id: el.id });
        continue;
      }
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      const grow = (x: number, y: number, z: number) => {
        lo[0] = Math.min(lo[0]!, x); lo[1] = Math.min(lo[1]!, y); lo[2] = Math.min(lo[2]!, z);
        hi[0] = Math.max(hi[0]!, x); hi[1] = Math.max(hi[1]!, y); hi[2] = Math.max(hi[2]!, z);
      };
      for (const p of solid.pieces) for (const ring of [p.r0, p.r1]) for (const v of ring) grow(v.x, v.y, v.z);
      const xyz = solid.mesh?.positions;
      if (xyz) for (let i = 0; i < xyz.length; i += 3) grow(xyz[i]!, xyz[i + 1]!, xyz[i + 2]!);
      // Include the whole curved section and the external insulation. Nominal
      // drawing rings are faceted and cannot supply an exact round witness.
      let pad = solid.sizeMm ?? 0;
      if (el.kind === "run_segment" || el.kind === "run_fitting") {
        const sizes = el.kind === "run_segment" ? [el.size] : el.ports.map(p => p.size);
        for (const size of sizes) pad = Math.max(pad, sizeWidth(size), sizeHeight(size));
        pad += el.insulation?.thicknessMm ?? 0;
      }
      if (lo.every(Number.isFinite) && hi.every(Number.isFinite) && [0, 1, 2].some(k =>
        hi[k]! + pad < reach.min[k]! - 0.001 || lo[k]! - pad > reach.max[k]! + 0.001)) continue;
      const piece = solid.pieces[0];
      if (!cls && el.kind === "column" && piece?.r0.length === 4 && piece.r1.length === 4 && solid.pieces.length === 1 && !solid.mesh) {
        out.push({ id: el.id, vertices: [...piece.r0, ...piece.r1].map(p => [p.x, p.y, p.z]) });
      } else out.push({ id: el.id });
    }
  }
  return out;
}
