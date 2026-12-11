// What this app knows about 519 Chester that the model doesn't hold.
import type { PlanWall } from "./walls";

/** Walls that came out before she bought it. The second bedroom was two rooms once (GRILL-ANSWERS Q9): the dividing
 * wall is gone, and where it stood is a guess: across the middle of the long room, the two halves near equal. */
export const OLD_WALLS: { wall: PlanWall; room: string; story: string }[] = [
  { wall: { id: "old-bedroom-wall", from: { x: 0.076, y: 9.79 }, to: { x: 3.265, y: 9.79 }, thickness: 0.1143, height: 2.4384 }, room: "Bedroom", story: "The second bedroom was two rooms once. A wall across the middle came out." },
];
