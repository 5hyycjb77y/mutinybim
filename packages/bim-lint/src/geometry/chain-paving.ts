// SPDX-License-Identifier: Apache-2.0
/**
 * Contact over a paving of driver space (chain.ts paveChain): for every certified cell, is every
 * driver setting in it clear of the obstacles, is every one of them in contact, or neither?
 *
 * Bodies are convex pieces in a link's own frame; obstacles are convex polygons or circles in the
 * chain's plane. Over a cell, the pose enclosure of a link pushes each piece's vertices into world
 * boxes (outward-rounded intervals). For every pose in the cell, the piece is the hull of its
 * vertices, each in its box, so the piece lies in the hull of those boxes.
 *
 *  - clear: for every piece and obstacle, some axis n on which the vertex boxes and the obstacle
 *    project apart (strictly). Tried: x, y, the obstacle's edge normals, the piece's edge normals at
 *    the cell's mid pose, and the line from the obstacle to the nearest point of the swept hull.
 *  - blocked: some body point, vi + λ(vj − vi) for two vertices of a piece and λ in eighths (on the
 *    piece, since it is convex), lies strictly inside an obstacle for every pose in the cell. That is
 *    contact at every driver setting in the cell, witnessed, not just possible.
 *  - unresolved: neither. The paving splits such a cell down to its minWidth; what is left is listed
 *    unresolved (possible contact, Not proven), never guessed.
 *
 * Touching counts as not clear. Each cell's claim carries its evidence (the axes, or the point), and
 * checkChainPaving (chain-witness.ts) re-proves it from its own pose enclosure.
 */
import { paveChain, type ChainPaving, type PaveCell, type PaveCellCertified, type PaveRun, type PlanarChain } from "./chain";
import { add, mid, mul, pt, sinI, cosI, sqrtI, sub, type I } from "./interval";

type P2 = readonly [number, number];
export type PaveObstacle =
  | { readonly id: string; readonly kind: "polygon"; readonly points: readonly P2[] }
  | { readonly id: string; readonly kind: "circle"; readonly center: P2; readonly radius: number };
/** A link's body as convex pieces (a point, a segment or a convex polygon, no three vertices in a line), in the link's own frame. */
export interface PaveBody { readonly link: string; readonly pieces: readonly (readonly P2[])[] }
export interface PaveScene { readonly bodies: readonly PaveBody[]; readonly obstacles: readonly PaveObstacle[] }
export type CellContact =
  | { readonly verdict: "clear"; readonly axes: readonly { readonly body: number; readonly piece: number; readonly obstacle: number; readonly axis: P2 }[] }
  | { readonly verdict: "blocked"; readonly at: { readonly body: number; readonly piece: number; readonly i: number; readonly j: number; readonly lambda: number; readonly obstacle: number } }
  | { readonly verdict: "unresolved" };
export type ContactCell = (PaveCellCertified & { readonly contact: CellContact }) | Extract<PaveCell, { state: "not-proven" }>;
export interface ContactPaving extends Omit<ChainPaving, "cells"> {
  readonly cells: readonly ContactCell[];
  /** Cells by verdict: certified clear, certified blocked, certified but contact unresolved, Not proven (no pose). */
  readonly count: { readonly clear: number; readonly blocked: number; readonly unresolved: number; readonly notProven: number };
}
type Pose = (link: string) => { readonly x: I; readonly y: I; readonly phi: I };

const world = (p: ReturnType<Pose>, q: readonly [I, I]): [I, I] => {
  const c = cosI(p.phi), s = sinI(p.phi);
  return [add(p.x, sub(mul(c, q[0]), mul(s, q[1]))), add(p.y, add(mul(s, q[0]), mul(c, q[1])))];
};
function project(n: P2, pts: readonly (readonly [I, I])[]): I {
  let lo = Infinity, hi = -Infinity;
  for (const [x, y] of pts) { const p = add(mul(pt(n[0]), x), mul(pt(n[1]), y)); lo = Math.min(lo, p[0]); hi = Math.max(hi, p[1]); }
  return [lo, hi];
}
function obstacleSpan(o: PaveObstacle, n: P2): I {
  if (o.kind === "polygon") return project(n, o.points.map((q) => [pt(q[0]), pt(q[1])] as const));
  const c = add(mul(pt(n[0]), pt(o.center[0])), mul(pt(n[1]), pt(o.center[1])));
  const r = mul(pt(o.radius), sqrtI(add(mul(pt(n[0]), pt(n[0])), mul(pt(n[1]), pt(n[1])))));
  return [sub(c, r)[0], add(c, r)[1]];
}
function strictlyIn(o: PaveObstacle, p: readonly [I, I]): boolean {
  if (o.kind === "circle") {
    const dx = sub(p[0], pt(o.center[0])), dy = sub(p[1], pt(o.center[1])), d2 = add(mul(dx, dx), mul(dy, dy));
    return d2[1] < mul(pt(o.radius), pt(o.radius))[0];
  }
  let sign = 0;
  for (let i = 0; i < o.points.length; i++) {
    const a = o.points[i]!, b = o.points[(i + 1) % o.points.length]!;
    const c = sub(mul(sub(pt(b[0]), pt(a[0])), sub(p[1], pt(a[1]))), mul(sub(pt(b[1]), pt(a[1])), sub(p[0], pt(a[0]))));
    const sg = c[0] > 0 ? 1 : c[1] < 0 ? -1 : 0;
    if (sg === 0 || (sign !== 0 && sg !== sign)) return false;
    sign = sg;
  }
  return sign !== 0;
}
/** Float convex hull (for choosing an axis only). */
function hull(ps: P2[]): P2[] {
  const p = [...ps].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: P2[] = [], hi: P2[] = [];
  for (const q of p) { while (lo.length > 1 && cr(lo.at(-2)!, lo.at(-1)!, q) <= 0) lo.pop(); lo.push(q); }
  for (const q of p.reverse()) { while (hi.length > 1 && cr(hi.at(-2)!, hi.at(-1)!, q) <= 0) hi.pop(); hi.push(q); }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}
function nearestOn(poly: P2[], c: P2): P2 {
  let best: P2 = poly[0] ?? c, bd = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!, ex = b[0] - a[0], ey = b[1] - a[1], L2 = ex * ex + ey * ey || 1;
    const t = Math.max(0, Math.min(1, ((c[0] - a[0]) * ex + (c[1] - a[1]) * ey) / L2)), q: P2 = [a[0] + t * ex, a[1] + t * ey];
    const d = Math.hypot(q[0] - c[0], q[1] - c[1]);
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}

/** The contact claim for one certified cell, with its evidence. */
export function cellContact(scene: PaveScene, pose: Pose): CellContact {
  const axes: { body: number; piece: number; obstacle: number; axis: P2 }[] = [];
  let clear = true;
  for (const [b, body] of scene.bodies.entries()) {
    const p = pose(body.link), phiMid = mid(p.phi);
    for (const [pi, piece] of body.pieces.entries()) {
      const swept = piece.map((v) => world(p, [pt(v[0]), pt(v[1])]));
      const corners = swept.flatMap(([x, y]) => [[x[0], y[0]], [x[0], y[1]], [x[1], y[0]], [x[1], y[1]]] as P2[]), h = hull(corners);
      const own = piece.map((v, i) => { const w = piece[(i + 1) % piece.length]!, ex = w[0] - v[0], ey = w[1] - v[1], c = Math.cos(phiMid), s = Math.sin(phiMid); return [-(s * ex + c * ey), c * ex - s * ey] as P2; });
      for (const [oi, o] of scene.obstacles.entries()) {
        const cand: P2[] = [[1, 0], [0, 1], ...own];
        if (o.kind === "polygon") cand.push(...o.points.map((a, i) => { const z = o.points[(i + 1) % o.points.length]!; return [a[1] - z[1], z[0] - a[0]] as P2; }));
        else { const q = nearestOn(h, o.center); cand.unshift([q[0] - o.center[0], q[1] - o.center[1]]); }
        const axis = cand.find((n) => (n[0] !== 0 || n[1] !== 0) && Number.isFinite(n[0]) && Number.isFinite(n[1]) && (() => {
          const A = project(n, swept), B = obstacleSpan(o, n);
          return A[1] < B[0] || B[1] < A[0];
        })());
        if (axis) axes.push({ body: b, piece: pi, obstacle: oi, axis });
        else clear = false;
      }
    }
  }
  if (clear) return { verdict: "clear", axes };
  // Blocked: a body point strictly inside an obstacle for every pose in the cell.
  for (const [b, body] of scene.bodies.entries()) {
    const p = pose(body.link);
    for (const [pi, piece] of body.pieces.entries()) for (let i = 0; i < piece.length; i++) for (let j = i; j < piece.length; j++) {
      for (let e = 0; e <= (i === j ? 0 : 8); e++) {
        const vi = piece[i]!, vj = piece[j]!, L = pt(e / 8);
        const q: [I, I] = [add(pt(vi[0]), mul(L, sub(pt(vj[0]), pt(vi[0])))), add(pt(vi[1]), mul(L, sub(pt(vj[1]), pt(vi[1]))))];
        const w = world(p, q);
        const oi = scene.obstacles.findIndex((o) => strictlyIn(o, w));
        if (oi >= 0) return { verdict: "blocked", at: { body: b, piece: pi, i, j, lambda: e / 8, obstacle: oi } };
      }
    }
  }
  return { verdict: "unresolved" };
}

/** A scene problem, or null: convex polygons, positive radii, bodies on moving links of the chain. */
export function sceneProblem(chain: PlanarChain, scene: PaveScene): string | null {
  for (const o of scene.obstacles) {
    if (o.kind === "circle" ? !(o.radius > 0 && o.center.every(Number.isFinite)) : !convex(o.points)) return `obstacle ${o.id} must be a convex polygon (no three points in a line) or a circle of positive radius`;
  }
  for (const b of scene.bodies) {
    if (b.link === chain.ground || !chain.links.some((l) => l.id === b.link)) return `body on ${b.link}: not a moving link`;
    // A blocked witness is a point between two vertices: on the piece only if it is convex.
    if (!b.pieces.every((p) => (p.length === 1 || p.length === 2 || convex(p)) && p.every((q) => q.every(Number.isFinite)))) return `body on ${b.link}: each piece must be a point, a segment or a convex polygon`;
  }
  return null;
}
function convex(ps: readonly P2[]): boolean {
  if (ps.length < 3 || !ps.every((q) => q.every(Number.isFinite))) return false;
  let sign = 0;
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]!, b = ps[(i + 1) % ps.length]!, c = ps[(i + 2) % ps.length]!;
    const t = sub(mul(sub(pt(b[0]), pt(a[0])), sub(pt(c[1]), pt(b[1]))), mul(sub(pt(b[1]), pt(a[1])), sub(pt(c[0]), pt(b[0]))));
    const sg = t[0] > 0 ? 1 : t[1] < 0 ? -1 : 0;
    if (sg === 0 || (sign !== 0 && sg !== sign)) return false;
    sign = sg;
  }
  return true;
}

/**
 * Pave the drivers' box and answer contact per cell. A certified cell that is neither clear nor
 * blocked is split while it is wider than minWidth. Bodies need not be convex as a whole: list
 * their convex pieces. A malformed scene answers nothing (reason not-square, with the problem).
 */
export function paveContact(chain: PlanarChain, run: PaveRun, scene: PaveScene): ContactPaving {
  const problem = sceneProblem(chain, scene);
  const none = { clear: 0, blocked: 0, unresolved: 0, notProven: 0 };
  if (problem) return { state: "not-proven", cells: [], seed: -1, joins: 0, attempts: 0, reason: "not-square", detail: problem, count: none };
  const verdicts = new WeakMap<PaveCellCertified, CellContact>();
  const p = paveChain(chain, run, (cell, pose) => {
    const v = cellContact(scene, pose);
    verdicts.set(cell, v);
    return v.verdict === "unresolved" ? "split" : "keep";
  });
  const count = { ...none };
  const cells = p.cells.map((c): ContactCell => {
    if (c.state !== "certified") { count.notProven++; return c; }
    const contact = verdicts.get(c) ?? cellContact(scene, (link) => {
      const k = chain.links.filter((l) => l.id !== chain.ground).findIndex((l) => l.id === link);
      return { x: c.u[3 * k]!, y: c.u[3 * k + 1]!, phi: c.u[3 * k + 2]! };
    });
    count[contact.verdict]++;
    return { ...c, contact };
  });
  return { ...p, cells, count };
}
