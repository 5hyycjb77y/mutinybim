import {
  applyMat4, inFrame, mountPoint, partBaseMm, partToWorld, resolveDim, resolvePartModel, type ModelState, type PartInstance, type PartTypeDefinition,
} from "@permitzip/bim-kernel";
import { loftConvex, p3, type Convex } from "@permitzip/bim-lint";
import { isConvexQuad, savedMechanism } from "./move-parked-part";

/** One solid feature where the saved joints hold it. */
export interface HeldPiece {
  readonly solid: Convex;
  /** Its outline is a circle, and `solid` has only the drawn corners of it: the true round reaches past its flats. */
  readonly round: boolean;
}

/**
 * A part made of several bodies (a forklift: truck, mast, forks) as one rigid whole, its joints held where they are
 * saved. One piece per feature, unpadded: a straight-sided extrusion carried by its body's rigid pose is the authored
 * solid itself. Null when any feature is cut, hidden, imported or curved in another way, so no body is ever left out.
 */
export function moveHeldPieces(m: ModelState, part: PartInstance, def: PartTypeDefinition): readonly HeldPiece[] | null {
  const model = savedMechanism(m, part, def);
  if (!model) return null;
  const unread = new Map<string, { round: boolean }>();
  for (const f of model.features) {
    if (f.kind !== "extrude" || f.operation !== "join" || f.visibility || unread.has(f.id)) return null;
    const profile = model.profiles.find(p => p.id === f.profile);
    const sketch = model.sketches.find(s => s.id === profile?.sketch);
    if (!profile || !sketch || profile.holes?.length) return null;
    const drawn = profile.outer.edges.map(id => sketch.entities.find(e => e.id === id)?.kind);
    const round = drawn.length === 1 && drawn[0] === "circle";
    if (!round && !drawn.every(kind => kind === "line") && !(drawn.length === 1 && drawn[0] === "rectangle")) return null;
    unread.set(f.id, { round });
  }

  const pose = resolvePartModel(model, d => resolveDim(def, part.values, d), { detail: "fine" });
  if (pose.issues.length || pose.unloaded?.length || !pose.bodies) return null;
  const base = partBaseMm(m, part);
  const pieces: HeldPiece[] = [];
  for (const body of pose.bodies) {
    for (const { id, op, operation, transform } of body.program.steps) {
      const feature = unread.get(id), loop = op.kind === "extrude" && op.loops.length === 1 ? op.loops[0] : undefined;
      if (!feature || !loop || op.kind !== "extrude" || operation !== "join" || transform || !(op.end - op.start > 1e-6)) return null;
      if (!feature.round && !isConvexQuad(loop)) return null;
      unread.delete(id);
      const end = (along: number) => loop.map(([u, v]) => {
        const [x, y, z] = mountPoint(part.mount, applyMat4(body.transform, inFrame(op.frame, u, v, along)));
        const at = partToWorld(part, { x, y });
        return p3(at.x, at.y, base + z);
      });
      pieces.push({ round: feature.round, solid: loftConvex(end(op.start), end(op.end), { preserveDirections: !feature.round }) });
    }
  }
  return unread.size === 0 ? pieces : null;
}
