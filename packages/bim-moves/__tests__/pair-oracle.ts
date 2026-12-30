/**
 * A second answer to "do two moving solids ever overlap?", sharing no code with the shipped check or with `turn-oracle`.
 * It poses both at a moment and looks for a stretch of one solid's edge strictly inside the other. The middle of that
 * stretch lies in both, so an overlap found here is proven. Finding none proves nothing.
 */
export type V = readonly [number, number, number];
export type OracleLeg =
  | { readonly kind: "slide"; readonly dir: V; readonly from: number; readonly to: number }
  | { readonly kind: "turn"; readonly axis: V; readonly pivot: V; readonly from: number; readonly to: number };
export interface Rings { readonly lower: readonly V[]; readonly upper: readonly V[] }

const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const plus = (a: V, b: V, k = 1): V => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const at = <T,>(list: readonly T[], i: number): T => {
  const item = list[i % list.length];
  if (item === undefined) throw new RangeError("empty list");
  return item;
};

function posed(points: readonly V[], leg: OracleLeg, share: number): V[] {
  const go = leg.from + (leg.to - leg.from) * share;
  if (leg.kind === "slide") return points.map((p) => plus(p, leg.dir, go));
  const t = (go % 360) * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
  return points.map((p) => {
    const r = plus(p, leg.pivot, -1), along = dot(leg.axis, r), flat = plus(r, leg.axis, -along);
    return plus(plus(plus(plus(leg.pivot, leg.axis, along), flat, c), cross(leg.axis, r), s), [0, 0, 0]);
  });
}

interface Posed { readonly edges: readonly (readonly [V, V])[]; readonly planes: readonly (readonly [V, number])[] }
function read({ lower, upper }: Rings, leg: OracleLeg, share: number): Posed {
  const a = posed(lower, leg, share), b = posed(upper, leg, share), all = [...a, ...b];
  const middle = all.reduce((m, p) => plus(m, p, 1 / all.length), [0, 0, 0] as V);
  const faces = [a, b, ...a.map((p, i) => [p, at(a, i + 1), at(b, i + 1), at(b, i)])];
  const planes = faces.map((f): readonly [V, number] => {
    const n = cross(plus(at(f, 1), at(f, 0), -1), plus(at(f, 2), at(f, 0), -1)), size = Math.hypot(...n);
    const u: V = [n[0] / size, n[1] / size, n[2] / size], d = dot(u, at(f, 0));
    return dot(u, middle) > d ? [[-u[0], -u[1], -u[2]], -d] : [u, d];
  });
  return { planes, edges: a.flatMap((p, i) => [[p, at(a, i + 1)], [at(b, i), at(b, i + 1)], [p, at(b, i)]] as const) };
}

/** The deepest that the middle of any clipped edge lies inside the other solid, or 0 when no edge goes in. */
export function overlapAt(a: Rings, la: OracleLeg, b: Rings, lb: OracleLeg, share: number): number {
  const A = read(a, la, share), B = read(b, lb, share);
  let deepest = 0;
  for (const [mine, other] of [[A, B], [B, A]] as const) for (const [p, q] of mine.edges) {
    const d = plus(q, p, -1);
    let lo = 0, hi = 1;
    for (const [n, w] of other.planes) {
      const room = w - dot(n, p), v = dot(n, d);
      if (v > 0) hi = Math.min(hi, room / v);
      else if (v < 0) lo = Math.max(lo, room / v);
      else if (room <= 0) hi = -1;
    }
    if (lo >= hi) continue;
    const m = plus(p, d, (lo + hi) / 2);
    deepest = Math.max(deepest, Math.min(...other.planes.map(([n, w]) => w - dot(n, m))));
  }
  return deepest;
}
