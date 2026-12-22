import type { Vec2 } from "@permitzip/bim-kernel";
import type { gradingSurfaceQuery } from "./surfaces";
import { vertex, makePlanTri, splitValuedByTri, type ValuedPt } from "./tin-clip";

// Discard numerical slivers from coincident edges in body-local millimetres.
function hasArea(poly: ValuedPt[]): boolean {
  if (poly.length < 3) return false;
  const a = vertex(poly, 0);
  let twiceArea = 0;
  for (let i = 2; i < poly.length; i++) {
    const b = vertex(poly, i - 1), c = vertex(poly, i);
    twiceArea += (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
  }
  return Math.abs(twiceArea) > 2e-6;
}

/** Require coverage to both bumpers. Only the span between axles contributes
 * to breakover. The separate approach and departure tests remain sampled. */
export function footprintRise(
  terrain: NonNullable<ReturnType<typeof gradingSurfaceQuery>>,
  rear: Vec2, heading: number, length: number, edge: number, rearEnd: number, frontEnd: number,
  support: (p: Vec2) => number,
): number | null {
  const c = Math.cos(heading), s = Math.sin(heading);
  const local = (x: number, y: number) => ({
    x: (x - rear.x) * c + (y - rear.y) * s, y: (y - rear.y) * c - (x - rear.x) * s,
  });
  const world = (x: number, y: number) => ({ x: rear.x + x * c - y * s, y: rear.y + x * s + y * c });
  const corners = [-rearEnd, length + frontEnd].flatMap(x => [world(x, -edge), world(x, edge)]);
  const xs = corners.map(p => p.x), ys = corners.map(p => p.y);
  const faces = terrain.facesIn({ minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) });
  let peak = 0;
  for (const [lo, hi] of [[0, length], [-rearEnd, 0], [length, length + frontEnd]] as const) {
    if (hi <= lo) continue;
    let gaps: ValuedPt[][] = [[
      { x: lo, y: -edge, h: 0 }, { x: hi, y: -edge, h: 0 },
      { x: hi, y: edge, h: 0 }, { x: lo, y: edge, h: 0 },
    ]];
    // Subtract covered pieces in face order. Summing clipped areas would
    // allow overlapping or repeated faces to cancel an unrelated hole.
    for (const t of faces) {
      if (!gaps.length) break;
      const tri = makePlanTri(local(t.ax, t.ay), local(t.bx, t.by), local(t.cx, t.cy));
      if (tri.maxX < lo || tri.minX > hi || tri.maxY < -edge || tri.minY > edge) continue;
      const next: ValuedPt[][] = [];
      for (const gap of gaps) {
        const { inside, outside } = splitValuedByTri(gap, tri, 0, 1e-7);
        if (!hasArea(inside)) {
          next.push(gap);
          continue;
        }
        next.push(...outside.filter(hasArea));
        if (lo !== 0) continue;
        const rise = (x: number, y: number) => {
          const p = world(x, y);
          return t.az + (p.x - t.ax) * t.riseX + (p.y - t.ay) * t.riseY - support(p);
        };
        // Plane minus bilinear support has no strict interior maximum.
        // Each boundary edge is quadratic and may peak between its ends.
        for (let i = 0; i < inside.length; i++) {
          const a = vertex(inside, i), b = vertex(inside, (i + 1) % inside.length);
          const start = rise(a.x, a.y), end = rise(b.x, b.y);
          const mid = rise((a.x + b.x) / 2, (a.y + b.y) / 2);
          peak = Math.max(peak, start, end);
          const q = 2 * (start + end - 2 * mid), linear = end - start - q;
          if (q < 0) {
            const u = -linear / (2 * q);
            if (u > 0 && u < 1) peak = Math.max(peak, start + u * (linear + q * u));
          }
        }
      }
      gaps = next;
    }
    if (gaps.length) return null;
  }
  return peak;
}
