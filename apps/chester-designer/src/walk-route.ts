import { distance, type WalkMap, type XY } from "./walk-map";

type Step = XY & { merit: number; parent?: Step };

/** Run only on a destination tap. Every leg, including shortcuts, uses the same swept test
 * as manual movement. Prefer nearby nodes pointing toward the destination, bounded on failure. */
export function walkRoute(map: WalkMap, start: XY, goal: XY): XY[] | null {
  if (!map.open(start) || !map.open(goal)) return null;
  if (map.open(start, goal)) return [goal];
  const spacing = 0.14;
  const pending: Step[] = [{ x: start.x, y: start.y, merit: 0 }];
  const reached = new Set<number>([0]);
  for (let n = 0; pending.length && n < 18000; n++) {
    const from = pending.pop()!;
    if (distance(from, goal) <= spacing * 2 && map.open(from, goal)) {
      // Walk the predecessor chain backwards and skip as many bends as are safe.
      const path = [goal];
      let last = from;
      for (let p = from.parent; p; p = p.parent) {
        if (!map.open(path[path.length - 1], p)) path.push({ x: last.x, y: last.y });
        last = p;
      }
      return path.reverse();
    }
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const i = Math.round((from.x - start.x) / spacing) + dx, j = Math.round((from.y - start.y) / spacing) + dy;
      const key = i * 65536 + j;
      if (reached.has(key)) continue;
      const pos = { x: start.x + i * spacing, y: start.y + j * spacing };
      if (!map.open(from, pos)) continue;
      reached.add(key);
      const merit = distance(pos, goal);
      let lo = 0, hi = pending.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (pending[mid].merit > merit) lo = mid + 1;
        else hi = mid;
      }
      pending.splice(lo, 0, { ...pos, merit, parent: from });
    }
  }
  return null;
}

/** Spend at most this frame's travel distance. Never cut the corner between two legs. */
export function glide(start: XY, path: XY[], metres: number): XY {
  if (!path.length || metres <= 0) return start;
  const next = path[0], remaining = distance(start, next);
  if (remaining <= metres) return path.shift()!;
  return { x: start.x + (next.x - start.x) * metres / remaining, y: start.y + (next.y - start.y) * metres / remaining };
}
