import { lineJoinsOf } from "../../joins/solve";
import type { BimElement, ElementId, Vec2 } from "../../types";
import { containsPoint } from "../space-geometry";
import type { BoundaryRef, Space } from "../types";
import { SAME_POINT_MM } from "./face-walk";

type Elements = Readonly<Record<string, BimElement>>;

/** Inside the body of a line-placed element (between a wall's two faces, doorways included): wall, not floor. */
export function inElementBody(elements: Elements, id: ElementId, at: Vec2): boolean {
  const outline = lineJoinsOf(elements, id)?.outline;
  return outline !== undefined && outline.length >= 3 && containsPoint(outline, at);
}

/** Whether `at` faces this edge squarely from inside the region it bounds (outlines run counter-clockwise). */
function facesEdge(edge: BoundaryRef, at: Vec2): boolean {
  const dx = edge.end.x - edge.start.x;
  const dy = edge.end.y - edge.start.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return false;
  const along = ((at.x - edge.start.x) * dx + (at.y - edge.start.y) * dy) / len;
  const inward = ((at.y - edge.start.y) * dx - (at.x - edge.start.x) * dy) / len;
  return inward >= 0 && along >= -SAME_POINT_MM && along <= len + SAME_POINT_MM;
}

/**
 * The walls that hold `at` in their own body, among those bounding the region
 * traced around it: that region is a wall's footprint, or runs to a wall's far
 * face, and is no room. A wall's loose end over the point bounds nothing there.
 */
export function wallsOverPoint(elements: Elements, boundary: readonly BoundaryRef[], at: Vec2): ElementId[] {
  const facing = new Set(boundary.filter((edge) => facesEdge(edge, at)).map((edge) => edge.elementId));
  return [...facing].filter((id) => inElementBody(elements, id, at));
}

/** The wall standing on an open room's stored point, when that is why it is open. */
export function wallOverRoomPoint(elements: Elements, space: Space): ElementId | null {
  const b = space.bounds;
  const id = b.kind === "bounded" ? b.open?.elementId : undefined;
  return b.kind === "bounded" && id && elements[id] && inElementBody(elements, id, b.seed) ? id : null;
}
