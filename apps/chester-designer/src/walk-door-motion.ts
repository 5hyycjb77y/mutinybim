import type { XY } from "./walk-map";

/** Projection onto the wall line and distance from the full opening, including wide doors. */
export function approach(p: XY, at: XY, u: XY, width: number) {
  const dx = p.x - at.x, dy = p.y - at.y;
  const beyond = Math.max(0, Math.abs(dx * u.x + dy * u.y) - width / 2);
  const range = Math.hypot(beyond, dx * u.y - dy * u.x);
  const t = Math.max(0, Math.min(1, (1.95 - range) / 1.2));
  return t * t * (3 - 2 * t);
}

/** Pose of an individual rectangular door primitive. x runs along the host, z points
 * opposite its left normal, and y points up. Amount is the assumed approach animation. */
export function leafPose(op: string, side: 1 | -1, width: number, height: number, x: number, amount: number) {
  const fixed = { x, z: 0, lift: 0, angle: 0, scale: 1 };
  const pair = op.startsWith("DOUBLE_DOOR");
  const dir = (pair ? x > 0 : op.endsWith("RIGHT")) ? 1 : -1;
  if (op.includes("SLIDING")) {
    return { ...fixed, x: x + dir * width * amount / (pair ? 2 : 1) };
  }
  if (op === "ROLLINGUP") return { ...fixed, lift: amount * height, scale: 1 - amount };
  if (op === "REVOLVING") return fixed;
  const hinge = dir * width / 2;
  if (op.includes("FOLDING")) {
    // Two connected panels per jamb. Their meeting joint follows the outer panel.
    const angle = -dir * side * amount * Math.PI * 0.46;
    const panel = width / (pair ? 4 : 2);
    return { ...fixed, x: hinge + (x - hinge) * Math.cos(angle),
      angle: Math.abs(x - hinge) > panel ? -angle : angle, z: -side * panel * Math.abs(Math.sin(angle)) / 2 };
  }
  const angle = -dir * side * amount * Math.PI / 2;
  return { ...fixed, x: hinge + (x - hinge) * Math.cos(angle), z: -(x - hinge) * Math.sin(angle), angle };
}
