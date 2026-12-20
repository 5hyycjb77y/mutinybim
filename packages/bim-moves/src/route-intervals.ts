// SPDX-License-Identifier: Apache-2.0
import type { Convex, P3 } from "@permitzip/bim-lint";
import { slideContactInterval } from "./slide-contact";

type Entry = {
  moving: Convex; obstacle: Convex; direction: P3; length: number;
  span: [number, number] | null;
};

function samePoint(a: P3, b: P3) {
  return Object.is(a.x, b.x) && Object.is(a.y, b.y) && Object.is(a.z, b.z);
}

function sameShape(a: Convex, b: Convex) {
  return (["points", "normals", "edges"] as const).every(key =>
    a[key].length === b[key].length && a[key].every((v, i) => samePoint(v, b[key][i]!)));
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
    if (old && Object.is(old.length, length) && samePoint(old.direction, direction)
        && sameShape(old.moving, a) && sameShape(old.obstacle, b)) {
      reused++;
      entries.push(old);
      return old.span;
    }
    computed++;
    const span = slideContactInterval(a, b, direction, length);
    // Keep no mutable model or caller-owned answer objects in the cache.
    entries.push(structuredClone({ moving: a, obstacle: b, direction, length, span }));
    return span;
  }
  return { next, interval, counts: () => ({ computed, reused }) };
}
