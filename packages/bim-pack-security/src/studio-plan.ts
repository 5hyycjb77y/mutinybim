/** All lengths in this module are metres in the output plane. */
export type Point = [number, number];
export interface Segment {
  id: string;
  a: Point;
  b: Point;
  thickness: number;
}
export interface Edge extends Segment {
  left?: number;
  right?: number;
  exterior: boolean;
}
export const EPS = 1e-6;
export class GeometryError extends Error {}
export const cmp = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export const minus = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
export const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];
const cross = (a: Point, b: Point) => a[0] * b[1] - a[1] * b[0];
export const length = (a: Point) => Math.hypot(...a);
export const near = (a: Point, b: Point) => length(minus(a, b)) <= EPS;
export const move = (p: Point, v: Point, d: number): Point => [p[0] + v[0] * d, p[1] + v[1] * d];
export function unit(a: Point, b: Point): Point {
  const v = minus(b, a),
    n = length(v);
  if (!(n > EPS && Number.isFinite(n))) throw new GeometryError("A wall needs distinct finite endpoints.");
  return [v[0] / n, v[1] / n];
}
const order = (a: Point, b: Point) => a[0] - b[0] || a[1] - b[1];
export function onSegment(p: Point, a: Point, b: Point) {
  const u = unit(a, b),
    v = minus(p, a),
    d = dot(u, v);
  return Math.abs(cross(u, v)) <= EPS && d >= -EPS && d <= length(minus(b, a)) + EPS;
}
/** Endpoint tests also give the two ends of any collinear overlap. */
function intersections(a: Point, b: Point, c: Point, d: Point): Point[] {
  const found = [a, b].filter(p => onSegment(p, c, d)).concat([c, d].filter(p => onSegment(p, a, b)));
  const ab = minus(b, a),
    cd = minus(d, c),
    det = cross(ab, cd);
  if (det !== 0) {
    const ac = minus(c, a),
      t = cross(ac, cd) / det,
      s = cross(ac, ab) / det;
    if (t > 0 && t < 1 && s > 0 && s < 1) found.push(move(a, ab, t));
  }
  return found;
}
export function area(pts: Point[]): number {
  const origin = pts[0]!;
  return pts.reduce((a, p, i) => a + cross(minus(p, origin), minus(pts[(i + 1) % pts.length]!, origin)), 0) / 2;
}
export function simple(pts: Point[]): boolean {
  if (pts.length < 3 || !Number.isFinite(area(pts)) || Math.abs(area(pts)) <= EPS * EPS) return false;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!,
      b = pts[(i + 1) % pts.length]!,
      prev = pts[(i + pts.length - 1) % pts.length]!;
    if (near(a, b) || near(prev, a) || onSegment(b, prev, a) || onSegment(prev, a, b)) return false;
    for (let j = i + 2; j < pts.length; j++) {
      if (i === 0 && j === pts.length - 1) continue;
      if (near(pts[j]!, pts[(j + 1) % pts.length]!) || intersections(a, b, pts[j]!, pts[(j + 1) % pts.length]!).length) return false;
    }
  }
  return true;
}
export function inside(p: Point, pts: Point[]): boolean {
  let odd = false;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!,
      b = pts[(i + 1) % pts.length]!;
    if (onSegment(p, a, b)) return true;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
}
export function encloses(site: Point[], pts: Point[]): boolean {
  return pts.every((a, i) => {
    const b = pts[(i + 1) % pts.length]!,
      ab = minus(b, a),
      u = unit(a, b);
    if (!inside(a, site)) return false;
    const cuts = [0, length(ab)];
    site.forEach((c, j) => intersections(a, b, c, site[(j + 1) % site.length]!).forEach(p => cuts.push(dot(minus(p, a), u))));
    cuts.sort((x, y) => x - y);
    return cuts.slice(1).every((x, j) => x - cuts[j]! <= EPS || inside(move(a, u, (x + cuts[j]!) / 2), site));
  });
}
function canonical(pts: Point[]): Point[] {
  const ring = area(pts) < 0 ? pts.slice().reverse() : pts.slice();
  const start = ring.reduce((best, p, i) => order(p, ring[best]!) < 0 ? i : best, 0);
  return ring.slice(start).concat(ring.slice(0, start));
}
export function sameRing(a: Point[], b: Point[]): boolean {
  if (!simple(a) || !simple(b)) return false;
  function corners(pts: Point[]) {
    return canonical(pts.filter((p, i) => {
      const prev = pts[(i + pts.length - 1) % pts.length]!,
        next = pts[(i + 1) % pts.length]!;
      return near(prev, next) || !onSegment(p, prev, next);
    }));
  }
  const aa = corners(a),
    bb = corners(b);
  return aa.length === bb.length && bb.some((p, j) => near(aa[0]!, p) && aa.every((v, i) => near(v, bb[(j + i) % bb.length]!)));
}
/** Reserve a deterministic derived ID without truncating its distinguishing suffix. */
export function derivedId(used: Set<string>, stem: string, index: number): string {
  for (let attempt=0; ; attempt++) {
    const suffix=":"+index+(attempt ? ":"+attempt : "");
    const id=stem.slice(0,128-suffix.length)+suffix;
    if (!used.has(id)) { used.add(id); return id; }
  }
}

export function buildPlan(sources: Segment[], reservedIds = new Set(sources.map(s=>s.id))) {
  if (!sources.length) throw new GeometryError("Wall geometry must form at least one closed face.");
  const ordered = sources.slice().sort((a, b) => cmp(a.id, b.id));
  if (new Set(ordered.map(s => s.id)).size !== ordered.length) throw new GeometryError("Wall ids must be unique.");
  const cuts = ordered.map(s => {
    unit(s.a, s.b);
    return [s.a, s.b];
  });
  for (let i = 0; i < ordered.length; i++) for (let j = i + 1; j < ordered.length; j++) {
    const a = ordered[i]!,
      b = ordered[j]!,
      xs = intersections(a.a, a.b, b.a, b.b);
    cuts[i]!.push(...xs);
    cuts[j]!.push(...xs);
  }
  const nodes: Point[] = [],
    vertex = new Map<Point, number>();
  for (const p of cuts.flat().sort(order)) {
    if (vertex.has(p)) continue;
    const hits = nodes.flatMap((v, i) => near(v, p) ? [i] : []);
    if (hits.length > 1) throw new GeometryError("Ambiguous junction within coordinate tolerance.");
    vertex.set(p, hits[0] ?? nodes.push(p) - 1);
  }
  const edges: Edge[] = [],
    endpoints: [number, number][] = [],
    byPair = new Map<string, number>();
  const aliases = new Map<string, Edge[]>();
  for (const [i, s] of ordered.entries()) {
    const u = unit(s.a, s.b),
      verts = [...new Set(cuts[i]!.map(p => vertex.get(p)!))].sort((a, b) => dot(minus(nodes[a]!, nodes[b]!), u));
    const pieces: Edge[] = [];
    for (let k = 1; k < verts.length; k++) {
      const a = verts[k - 1]!,
        b = verts[k]!,
        pair = Math.min(a, b) + "/" + Math.max(a, b);
      let index = byPair.get(pair);
      if (index === undefined) {
        index = edges.length;
        byPair.set(pair, index);
        endpoints.push([a, b]);
        edges.push({
          id: verts.length === 2 ? s.id : derivedId(reservedIds,s.id,k),
          a: nodes[a]!,
          b: nodes[b]!,
          thickness: s.thickness,
          exterior: false
        });
      } else if (Math.abs(edges[index]!.thickness - s.thickness) > EPS) throw new GeometryError("Conflicting thickness on coincident wall portions.");
      pieces.push(edges[index]!);
    }
    aliases.set(s.id, pieces);
  }
  const around = nodes.map((): number[] => []);
  const start = (h: number) => endpoints[h >> 1]![h % 2]!;
  for (let h = 0; h < edges.length * 2; h++) around[start(h)]!.push(h);
  // Peel dangling branches before walking cycles. A retained stub must lie in
  // exactly one bounded face; an open exterior boundary cannot form a mass.
  const degree = around.map(fan => fan.length);
  const tips = degree.flatMap((d,i) => d === 1 ? [i] : []);
  const stubs = new Set<number>();
  for (let i=0;i<tips.length;i++) {
    const v = tips[i]!;
    for (const h of around[v]!) {
      if (stubs.has(h >> 1)) continue;
      stubs.add(h >> 1);
      const next = start(h ^ 1);
      degree[next] = degree[next]! - 1;
      if (degree[next] === 1) tips.push(next);
    }
  }
  for (let i=0;i<around.length;i++) around[i] = around[i]!.filter(h => !stubs.has(h >> 1));
  for (const [i, fan] of around.entries()) {
    const angle = (h: number) => {
      const v = minus(nodes[start(h ^ 1)]!, nodes[i]!);
      return Math.atan2(v[1], v[0]);
    };
    fan.sort((a, b) => angle(a) - angle(b));
  }
  const seen = new Set<number>(),
    faces: Point[][] = [],
    masses: Point[][] = [];
  // In cyclic angular order the predecessor of the twin keeps the face on the left.
  for (let first = 0; first < edges.length * 2; first++) {
    if (seen.has(first) || stubs.has(first >> 1)) continue;
    const cycle: number[] = [];
    let h = first;
    while (!seen.has(h)) {
      seen.add(h);
      cycle.push(h);
      const fan = around[start(h ^ 1)]!;
      h = fan[(fan.indexOf(h ^ 1) + fan.length - 1) % fan.length]!;
    }
    const ring = cycle.map(k => nodes[start(k)]!);
    if (h !== first || !simple(ring)) throw new GeometryError("Walls must enclose simple planar faces without bridges or touching loops.");
    if (area(ring) < 0) {
      masses.push(canonical(ring));
      continue;
    }
    const face = faces.push(canonical(ring)) - 1;
    for (const k of cycle) edges[k >> 1]![k % 2 === 0 ? "left" : "right"] = face;
  }
  if (!masses.length || !faces.length) throw new GeometryError("Wall geometry must have a closed exterior boundary.");
  for (const i of stubs) {
    const e=edges[i]!, mid=move(e.a,minus(e.b,e.a),0.5);
    const hits=faces.flatMap((face,j)=>inside(mid,face) ? [j] : []);
    if (hits.length !== 1) throw new GeometryError("Dangling wall does not lie inside a unique bounded face.");
    e.left=hits[0]!;
    e.right=hits[0]!;
  }
  const degrees = nodes.map(() => 0);
  for (const [i, e] of edges.entries()) {
    e.exterior = e.left === undefined || e.right === undefined;
    if (e.exterior) for (const v of endpoints[i]!) degrees[v] = degrees[v]! + 1;
  }
  if (degrees.some(d => d !== 0 && d !== 2)) throw new GeometryError("Exterior boundary degree must be two.");
  if (masses.some((r, i) => masses.some((s, j) => i !== j && inside(r[0]!, s)))) throw new GeometryError("Nested exterior loops and holes are unsupported.");
  return {
    edges,
    aliases,
    faces,
    masses
  };
}
