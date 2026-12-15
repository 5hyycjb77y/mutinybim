// SPDX-License-Identifier: Apache-2.0
/** Search proposes boxes, inverse matrices, separating directions and routes.
 * The only verdict comes from replaying those plain data in the standalone reader. */
import {
  evaluateGraph, graphDomain, graphGrammar, graphRoute, graphSplit, krawczyk3, midpoint3, replayGraph,
  pairGeometry, type Shape3, type Triple, type Band, type GraphRequest, type GraphTree, type GraphWitness, type Inclusion3, type JointGraph, type Leaf3, type Segment3,
} from "./joint-graph-witness";
type Box = readonly Band[];
const middle = (a: Box) => a.map(midpoint3);
const pin = (a: readonly number[]) => a.map((v): Band => [v, v]);
function invert(matrix: number[][]) {
  const n = matrix.length;
  const a = matrix.map((row, i) => [...row, ...row.map((_, k) => Number(i === k))]);
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let j = i + 1; j < n; j++) if (Math.abs(a[j]![i]!) > Math.abs(a[pivot]![i]!)) pivot = j;
    const v = a[pivot]![i]!;
    if (v === 0 || !Number.isFinite(v)) throw Error("singular pivot");
    [a[pivot], a[i]] = [a[i]!, a[pivot]!];
    a[i] = a[i]!.map(z => z / v);
    for (let k = 0; k < n; k++) if (k !== i) {
      const f = a[k]![i]!;
      a[k] = a[k]!.map((z, l) => z - f * a[i]![l]!);
    }
  }
  return a.map(row => row.slice(n));
}
function propose(g: JointGraph, d: Box, start: readonly number[]): Inclusion3 | null {
  if (!g.seed.length) return { box: [], inverse: [] };
  const point = pin(middle(d));
  let x = start.slice(), inverse: number[][] = [];
  for (let pass = 0; pass < 14; pass++) {
    const f = evaluateGraph(g, point, pin(x), true).residual;
    inverse = invert(f.map(r => x.map((_, i) => midpoint3(r.j[i] ?? [0, 0]))));
    const delta = inverse.map(row => row.reduce((s, v, k) => s + v * midpoint3(f[k]!.v), 0));
    x = x.map((v, i) => v - delta[i]!);
    if (delta.every((v, i) => Math.abs(v) < 1e-11 * (1 + Math.abs(x[i]!)))) break;
  }
  let radii = x.map(v => 1e-10 * (Math.abs(v) + 1));
  for (let pass = 0; pass < 8; pass++) {
    const box = x.map((v, i): Band => [v - radii[i]!, v + radii[i]!]);
    const trial = krawczyk3(g, d, { box, inverse });
    if (trial.contracts) return { box, inverse };
    radii = trial.image.map(([l, h], i) => Math.max(radii[i]!, 1.35 * Math.max(x[i]! - l, h - x[i]!)));
  }
  return null;
}
const axes: Triple[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const vec = (a: readonly number[]): Triple => [a[0]!, a[1]!, a[2]!];
function centre(s: Shape3): Triple {
  if (s.kind === "box") return s.center;
  const v = s.kind === "capsule" ? [s.a, s.b] : s.vertices;
  return vec(axes.map((_, i) => v.reduce((sum, x) => sum + x[i]! / v.length, 0)));
}
function planes(g: JointGraph, state: ReturnType<typeof evaluateGraph>, cert: Inclusion3) {
  const normals: (Triple | null)[] = [];
  const leaf: Leaf3 = { inclusion: cert, planes: normals };
  let unresolved = false;
  for (let i = 0; i < g.pairs.length; i++) {
    const pair = pairGeometry(g, state, i);
    if (!pair) { normals.push(null); continue; }
    const r = pair.rotation.map(middle), u = centre(pair.a), v = centre(pair.b);
    const b = r.map((row, k) => row.reduce((s, x, j) => s + x * v[j]!, midpoint3(pair.offset[k]!)));
    const delta = vec(b.map((x, j) => x - u[j]!));
    const cols = axes.map((_, j) => vec(r.map(row => row[j]!)));
    const normal = [...axes, delta, ...cols].find(pair.separates) ??
      cols.flatMap(c => axes.map((_, j) => vec(c.map((_, k) =>
        k === j ? 0 : (k === (j + 1) % 3 ? -1 : 1) * c[3 - k - j]!)))).find(pair.separates);
    normals.push(normal ?? null);
    if (normal) continue;
    unresolved = true;
    for (const fraction of [0, 1, 0.5, 0.25, 0.75]) {
      const point = vec(u.map((x, k) => x + fraction * delta[k]!));
      if (pair.penetrates(point)) { leaf.contact ??= { pair: i, point }; break; }
    }
  }
  return { leaf, unresolved };
}
function candidate(q: GraphRequest, route: readonly Segment3[], knots: Map<number, Set<number>>): GraphWitness {
  const g = q.graph, roots = graphRoute(q, route);
  let left = g.maxLeaves - roots.length, start = middle(g.seed);
  function walk(box: Box, seg: number, depth: number): GraphTree {
    const d = graphDomain(q, route, seg, box);
    let leaf: Leaf3 = { inclusion: null, planes: [] };
    let axis = -1, cut = 0, score = 0;
    if (q.motion.kind === "box") for (const [i, list] of knots) for (const t of list) {
      if (box[i]![0] < t && t < box[i]![1]) { axis = i; cut = t; score = Infinity; }
    }
    if (axis < 0) {
      try {
        const cert = propose(g, d, start);
        if (cert) {
          const image = krawczyk3(g, d, cert).image;
          const state = evaluateGraph(g, d, image);
          const pairs = planes(g, state, cert);
          leaf = pairs.leaf;
          let clear = true, fail = false;
          for (const row of [...g.guards ?? [], ...g.rows, ...g.hooks?.require ?? []]) {
            const [l, h] = state.expr(row.value).v, t = row.limit;
            if (!Number.isFinite(l) || !Number.isFinite(h)) throw Error("reading overflow");
            const ok = row.relation === ">" ? l > t : row.relation === ">=" ? l >= t : h <= t;
            const bad = row.relation === ">" ? h <= t : row.relation === ">=" ? h < t : l > t;
            if (!ok) clear = false;
            if (bad) fail = true;
          }
          if ((clear && !pairs.unresolved) || fail || leaf.contact) {
            start = middle(image);
            return leaf;
          }
        }
      } catch { leaf = { inclusion: null, planes: [] }; }
    }
    if (depth >= g.maxDepth || left === 0) return leaf;
    box.forEach(([lo, hi], i) => {
      const v = roots[seg]![i]!, weight = (hi - lo) / (v[1] - v[0]), mid = midpoint3([lo, hi]);
      if (weight > score && lo < mid && mid < hi) { score = weight; axis = i; cut = mid; }
    });
    if (axis < 0) return leaf;
    left--;
    const [a, b] = graphSplit(box, axis, cut);
    return { split: axis, cut, left: walk(a, seg, depth + 1), right: walk(b, seg, depth + 1) };
  }
  const proof = roots.map((box, seg) => walk(box, seg, 0));
  const summary = replayGraph(q, route, proof);
  return { schema: "mutiny.spatial/3", kind: "joint-graph", request: q, route, proof, summary };
}

export function solveGraph(request: GraphRequest): GraphWitness {
  const knots = graphGrammar(request.graph), m = request.motion;
  return candidate(request, m.kind === "box" ? [] : m.kind === "path" ? m.segments : [[m.from, m.to]], knots);
}
