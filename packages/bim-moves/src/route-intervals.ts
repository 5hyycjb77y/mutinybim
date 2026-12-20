// SPDX-License-Identifier: Apache-2.0
import type { Convex, P3 } from "@permitzip/bim-lint";
import { slideContactInterval } from "./slide-contact";

type Entry = {
  moving: Convex; obstacle: Convex; direction: P3; length: number;
  span: [number, number] | null;
};

const same = Object.is;
function samePoint(a: P3, b: P3) {
  return same(a.x, b.x) && same(a.y, b.y) && same(a.z, b.z);
}

function sameVectors(a: readonly P3[], b: readonly P3[]) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!samePoint(a[i]!, b[i]!)) return false;
  return true;
}

function sameShape(a: Convex, b: Convex) {
  return sameVectors(a.points, b.points) && sameVectors(a.normals, b.normals) && sameVectors(a.edges, b.edges);
}

const copyPoint = ({ x, y, z }: P3) => ({ x, y, z });
function snapshot(shape: Convex): Convex {
  return { points: shape.points.map(copyPoint), normals: shape.normals.map(copyPoint), edges: shape.edges.map(copyPoint) };
}

// One caller-owned generation per route. Reuse only pure interval arithmetic.
// Entries are paired by obstacle and call order. Reordering can cost a miss,
// but every input read by slideContactInterval must still match exactly.
export function intervalPass(previous = new Map<string, Entry[]>()) {
  const next = new Map<string, Entry[]>();
  let computed = 0, reused = 0;
  function interval(id: string, a: Convex, b: Convex, direction: P3, length: number) {
    let entries = next.get(id);
    if (!entries) next.set(id, entries = []);
    const old = previous.get(id)?.[entries.length];
    if (old && same(old.length, length) && samePoint(old.direction, direction)
        && sameShape(old.moving, a) && sameShape(old.obstacle, b)) {
      reused++;
      entries.push(old);
      return old.span && [old.span[0], old.span[1]] as [number, number];
    }
    computed++;
    const span = slideContactInterval(a, b, direction, length);
    // Keep no mutable model or caller-owned answer objects in the cache.
    entries.push({ moving: snapshot(a), obstacle: snapshot(b), direction: copyPoint(direction), length,
      span: span && [span[0], span[1]] });
    return span;
  }
  return { next, interval, counts: () => ({ computed, reused }) };
}
