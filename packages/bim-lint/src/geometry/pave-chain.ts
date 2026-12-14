// SPDX-License-Identifier: Apache-2.0
/**
 * A multi-driver paving of a ROTATING chain (dof 2–3): an excavator's boom, stick and bucket, a wall jib's two arms
 * and its hoist, a gantry's bridge, trolley and hook. The whole box of driver settings is cut into dyadic cells and
 * every cell is proved clear, proved blocked, or left undecided. The checker is pave-chain-witness.ts (zero imports).
 *
 * The chain: a tree of joints in one plane (x, y), each joint one driver. A joint sits at `at` in its parent's frame
 * (the ground's, or another joint's) and is
 *   R  a hinge: its frame turns by the driver (degrees) about `at`;
 *   P  a slide: its frame moves by driver·dir (metres, dir in the parent's frame);
 *   L  a lift: its frame moves by the driver (metres) along the plane's normal w.
 * Bodies are convex pieces fixed to a joint's frame, with an extent w along the normal (default flat, w = 0).
 * Obstacles are convex polygons or circles in the plane, with an optional extent w (default: all of w).
 *
 * Per cell, the frames are enclosed by interval forward kinematics over the cell's driver box: the angle of each
 * frame is an interval (the sum of its hinges' ranges), its cos and sin are enclosed over the whole interval (the
 * values at both ends, widened to ±1 where a peak falls inside), and each piece vertex lands in a box. For every
 * setting in the cell the piece is the hull of its vertices, each inside its box, so it lies in the hull of the boxes.
 *  - clear: for every piece and obstacle, an axis on which they project strictly apart. Stored per pair as a code
 *    (0 the normal w, 1 x, 2 y, 3 + k the obstacle's edge k normal) or a stored direction [nx, ny] (a piece edge's
 *    normal at the cell's mid angle, or, for a circle, the direction from its centre to the nearest swept corner).
 *  - blocked: a body point vi + (e/8)(vj − vi), at w = w0 + (z/8)(w1 − w0) on the piece, strictly inside an obstacle
 *    for every setting in the cell. Contact at every setting, witnessed: [piece, i, j, e, z, obstacle].
 *  - undecided: neither, at the finest level. Never guessed.
 *
 * No engine trig anywhere: cos and sin are this file's own Taylor enclosures from + − × ÷ (range reduced by an
 * interval π/2), so every engine lays out the same cells with the same stored numbers and the digest (over the
 * declared inputs and the stored integers and axes) is the same on every engine (the `mutiny.spatial/2` rule:
 * no engine trig in a digest).
 *
 * Keys are dyadic, as pave3.ts: [L, i0, i1, (i2)], level L of a root grid; bounds are re-derived from the key
 * (pave3.ts cellBounds), never stored. Shared faces: the cos/sin at a cell corner depend only on the corner's
 * dyadic index, so neighbours (and parents and children) can share them through a corner cache keyed by that index
 * (`shareCorners: true`; byte-identical either way). Measured on the excavator (14 Dec, plain node): it cuts the
 * trig evaluations by 79–83 % but the time by nothing measurable (163 vs 176 ms, 587 vs 596 ms, 2597 vs 2598 ms at
 * levels 2–4: the cost is the per-cell projections, not the corners) and costs 6–31 MB more. It does not pay, so it
 * is off by default.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import { cellBounds } from "./pave3";

// --- outward-rounded intervals: each result rounded to nearest, then moved at least one float outward ------------
type I = readonly [number, number];
const EPS = 2.220446049250313e-16, TINY = 5e-324;
const up = (x: number) => (x === -Infinity ? -Number.MAX_VALUE : x + (Math.abs(x) * EPS + TINY));
const down = (x: number) => -up(-x);
const out = (lo: number, hi: number): I => [down(lo), up(hi)];
const pt = (x: number): I => [x, x];
const add = (x: I, y: I) => out(x[0] + y[0], x[1] + y[1]);
const sub = (x: I, y: I) => out(x[0] - y[1], x[1] - y[0]);
function mul(x: I, y: I): I {
  const a = x[0] * y[0], b = x[0] * y[1], c = x[1] * y[0], d = x[1] * y[1];
  return out(Math.min(a, b, c, d), Math.max(a, b, c, d));
}
function sq(x: I): I {
  const a = x[0] * x[0], b = x[1] * x[1];
  return out(x[0] <= 0 && x[1] >= 0 ? 0 : Math.min(a, b), Math.max(a, b));
}
const divN = (x: I, n: number): I => out(x[0] / n, x[1] / n);
const neg = (x: I): I => [-x[1], -x[0]];
const hull = (x: I, y: I): I => [Math.min(x[0], y[0]), Math.max(x[1], y[1])];
const clamp1 = (x: I): I => [Math.max(-1, x[0]), Math.min(1, x[1])];

// --- this file's own cos and sin (no Math.sin): Taylor on |r| ≤ π/4 after reducing by an interval π/2 -------------
const HP = 1.5707963267948966; // the double below π/2
const HALF_PI: I = [HP, up(HP)];
const D2R: I = divN([3.141592653589793, up(3.141592653589793)], 180);
const ONE = pt(1);
/** [sin, cos] enclosures of a narrow interval x. */
function sinCosAt(x: I): [I, I] {
  const k = Math.round((x[0] + x[1]) / 2 / HP), r = sub(x, mul(pt(k), HALF_PI));
  if (!(Math.abs(r[0]) <= 0.8 && Math.abs(r[1]) <= 0.8)) return [[-1, 1], [-1, 1]];
  const r2 = sq(r);
  let s = ONE, c = ONE;
  for (let n = 9; n >= 1; n--) s = sub(ONE, divN(mul(r2, s), 2 * n * (2 * n + 1)));
  for (let n = 10; n >= 1; n--) c = sub(ONE, divN(mul(r2, c), (2 * n - 1) * (2 * n)));
  s = mul(r, s);
  // Alternating Taylor tails: |r|^21/21! and |r|^22/22! are below 1e-21 for |r| ≤ 0.8.
  s = [down(s[0] - 1e-21), up(s[1] + 1e-21)]; c = [down(c[0] - 1e-21), up(c[1] + 1e-21)];
  const q = ((k % 4) + 4) % 4;
  const [S, C] = q === 0 ? [s, c] : q === 1 ? [c, neg(s)] : q === 2 ? [neg(s), neg(c)] : [neg(c), s];
  return [clamp1(S), clamp1(C)];
}
/** [sin, cos] over the angle range from lo to hi (each end an interval): the ends' values, widened where a peak lies. */
function sinCosOver(lo: I, hi: I, atLo: [I, I], atHi: [I, I]): [I, I] {
  if (hi[1] - lo[0] >= 6.2) return [[-1, 1], [-1, 1]];
  let S = hull(atLo[0], atHi[0]), C = hull(atLo[1], atHi[1]);
  for (let m = Math.floor(lo[0] / HALF_PI[1]) - 1; m <= Math.ceil(hi[1] / HALF_PI[0]) + 1; m++) {
    const p = mul(pt(m), HALF_PI);
    if (p[1] < lo[0] || p[0] > hi[1]) continue;
    const q = ((m % 4) + 4) % 4;
    if (q === 0) C = [C[0], 1]; else if (q === 1) S = [S[0], 1]; else if (q === 2) C = [-1, C[1]]; else S = [-1, S[1]];
  }
  return [S, C];
}

// --- the declared inputs ---------------------------------------------------------------------------------------
export type P2 = readonly [number, number];
export type Range = readonly [number, number];
export interface PcJoint {
  readonly id: string;
  /** R a hinge (driver in degrees), P a slide along dir (metres), L a lift along the plane's normal (metres). */
  readonly kind: "R" | "P" | "L";
  /** The joint whose frame carries this one (an earlier index), or -1 for the ground. */
  readonly parent: number;
  /** Where the joint sits in its parent's frame. */
  readonly at: P2;
  /** P only: the slide direction in the parent's frame (any length; the driver multiplies it). */
  readonly dir?: P2;
  /** The driver's range: the paved box's side. */
  readonly range: Range;
}
export interface PcPiece { readonly id: string; readonly joint: number; readonly points: readonly P2[]; readonly w?: Range }
export type PcObstacle =
  | { readonly id: string; readonly kind: "polygon"; readonly points: readonly P2[]; readonly w?: Range }
  | { readonly id: string; readonly kind: "circle"; readonly center: P2; readonly radius: number; readonly w?: Range };
export interface PaveChainFixture {
  readonly joints: readonly PcJoint[];
  /** Root cells per driver (level 0). */
  readonly grid: readonly number[];
  /** Finest level: an undecided cell is (range)/(grid·2^maxLevel) wide on each driver. */
  readonly maxLevel: number;
  readonly pieces: readonly PcPiece[];
  readonly obstacles: readonly PcObstacle[];
}
/** A requested envelope: one range per driver, every setting in it must be clear. */
export type PaveChainRequest = readonly Range[];
/** A clear cell's axis for one (piece, obstacle) pair: a code (0 the normal w, 1 x, 2 y, 3 + k obstacle edge k) or a direction. */
export type PcAxis = number | readonly [number, number];
export type PcCell =
  | { readonly key: readonly number[]; readonly verdict: "clear"; readonly axes: readonly PcAxis[] }
  | { readonly key: readonly number[]; readonly verdict: "blocked"; readonly contact: readonly [number, number, number, number, number, number] }
  | { readonly key: readonly number[]; readonly verdict: "undecided" };
export type RowStatus = "met" | "short" | "not_proven";
export interface PcRow {
  readonly id: "envelope-clear";
  readonly requirement: string;
  readonly status: RowStatus;
  readonly witness: { readonly cells: readonly number[]; readonly covering: number; readonly reason: string };
}
export interface PaveChainWitness {
  readonly schema: "mutiny.pave-chain/1";
  readonly kind: "rotating-chain";
  readonly inputs: PaveChainFixture;
  readonly inputsDigest: string;
  readonly cells: readonly PcCell[];
  readonly request: PaveChainRequest | null;
  readonly row: PcRow | null;
  readonly count: { readonly clear: number; readonly blocked: number; readonly undecided: number };
  readonly assumes: readonly string[];
  readonly digest: string;
}
export interface PaveChainAnswer {
  readonly verdict: "clear" | "blocked" | "not_proven";
  readonly stop: string;
  readonly witness: PaveChainWitness;
  /** What the run cost (not part of the witness). */
  readonly stats: { readonly evaluated: number; readonly trigEvals: number; readonly cornerHits: number };
  readonly problem?: string;
}

export const PAVE_CHAIN_ASSUMES: readonly string[] = [
  "rigid-links: the links and bodies are rigid and the joints have no play",
  "drivers-independent: every setting in the box is reachable (each joint is its own driver; ram or rope laws are read separately)",
  "touching-not-clear: a body that touches an obstacle is not clear",
  "bodies-vs-obstacles: bodies are checked against the declared obstacles, not against each other",
];
export const PAVE_CHAIN_MAX_LEVEL = 10;
export const PAVE_CHAIN_MAX_ROOTS = 4096;
const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
const fin = (...xs: number[]) => xs.every(Number.isFinite);
const isRange = (r: Range | undefined) => !!r && r.length === 2 && fin(r[0], r[1]) && r[0] < r[1];

/** Strictly convex: no three points in a line, one turning sign (either orientation). */
export function convexPolygon(ps: readonly P2[]): boolean {
  if (ps.length < 3 || !ps.every((q) => q.length === 2 && fin(q[0], q[1]))) return false;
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

/** A problem with the declared inputs, or null. */
export function paveChainProblem(f: PaveChainFixture): string | null {
  const n = f.joints.length;
  if (!(n >= 1 && n <= 3)) return "joints: one to three drivers";
  for (const [j, J] of f.joints.entries()) {
    if (!(J.kind === "R" || J.kind === "P" || J.kind === "L")) return `joint ${J.id}: kind R, P or L`;
    if (!(Number.isInteger(J.parent) && J.parent >= -1 && J.parent < j)) return `joint ${J.id}: parent is -1 or an earlier joint`;
    if (!(J.at.length === 2 && fin(J.at[0], J.at[1]))) return `joint ${J.id}: at is a point`;
    if (J.kind === "P" && !(J.dir && J.dir.length === 2 && fin(J.dir[0], J.dir[1]) && (J.dir[0] !== 0 || J.dir[1] !== 0))) return `joint ${J.id}: a slide needs a direction`;
    if (!isRange(J.range)) return `joint ${J.id}: range low < high`;
    if (J.kind === "R" && !(J.range[1] - J.range[0] <= 360)) return `joint ${J.id}: a hinge range of at most 360°`;
  }
  if (!(f.grid.length === n && f.grid.every((g) => Number.isInteger(g) && g >= 1) && f.grid.reduce((a, b) => a * b, 1) <= PAVE_CHAIN_MAX_ROOTS)) return `grid: one positive integer per driver, at most ${PAVE_CHAIN_MAX_ROOTS} root cells`;
  if (!(Number.isInteger(f.maxLevel) && f.maxLevel >= 0 && f.maxLevel <= PAVE_CHAIN_MAX_LEVEL)) return `maxLevel: an integer 0…${PAVE_CHAIN_MAX_LEVEL}`;
  if (!f.pieces.length) return "pieces: at least one body piece";
  for (const p of f.pieces) {
    if (!(Number.isInteger(p.joint) && p.joint >= 0 && p.joint < n)) return `piece ${p.id}: on a joint`;
    if (!((p.points.length <= 2 && p.points.length >= 1 && p.points.every((q) => fin(q[0], q[1]))) || convexPolygon(p.points))) return `piece ${p.id}: a point, a segment or a convex polygon`;
    if (p.w !== undefined && !(p.w.length === 2 && fin(p.w[0], p.w[1]) && p.w[0] <= p.w[1])) return `piece ${p.id}: w low ≤ high`;
  }
  const ids = new Set<string>();
  for (const o of f.obstacles) {
    if (typeof o.id !== "string" || ids.has(o.id)) return "obstacles: distinct ids";
    ids.add(o.id);
    if (o.kind === "polygon" ? !convexPolygon(o.points) : o.kind === "circle" ? !(o.center.length === 2 && fin(o.center[0], o.center[1], o.radius) && o.radius > 0) : true) return `obstacle ${o.id}: a convex polygon or a circle of positive radius`;
    if (o.w !== undefined && !isRange(o.w)) return `obstacle ${o.id}: w low < high`;
  }
  return null;
}

// --- one cell's frames ----------------------------------------------------------------------------------------
interface Frame { x: I; y: I; w: I; s: I; c: I; ms: number; mc: number }
type Corner = Map<string, [I, I]>;
interface Ctx { f: PaveChainFixture; corner: Corner | null; trig: number; hits: number }
/** The R joints on the way from the ground to joint j (j included when it is R). */
function hinges(f: PaveChainFixture, j: number): number[] {
  const out: number[] = [];
  for (let k = j; k >= 0; k = f.joints[k]!.parent) if (f.joints[k]!.kind === "R") out.unshift(k);
  return out;
}
/** Each driver's [low bound, high bound] intervals over the cell. */
function driverBounds(f: PaveChainFixture, key: readonly number[]): { lo: I; hi: I }[] {
  return f.joints.map((J, d) => cellBounds(J.range, f.grid[d]!, key[0]!, key[d + 1]!));
}
/** cos and sin enclosures at a corner of the cell (cached by the corner's dyadic index when sharing). */
function cornerTrig(ctx: Ctx, hs: readonly number[], key: readonly number[], B: readonly { lo: I; hi: I }[], high: boolean): [I, I] {
  const sh = ctx.f.maxLevel - key[0]!;
  let id = "";
  if (ctx.corner) {
    id = hs.map((h) => (key[h + 1]! + (high ? 1 : 0)) * 2 ** sh).join(",") + "/" + hs.join(",");
    const got = ctx.corner.get(id);
    if (got) { ctx.hits++; return got; }
  }
  let a: I = [0, 0];
  for (const h of hs) a = add(a, high ? B[h]!.hi : B[h]!.lo);
  const v = sinCosAt(mul(a, D2R));
  ctx.trig++;
  if (ctx.corner) ctx.corner.set(id, v);
  return v;
}
function frames(ctx: Ctx, key: readonly number[], B: readonly { lo: I; hi: I }[]): Frame[] {
  const f = ctx.f, F: Frame[] = [];
  const G: Frame = { x: [0, 0], y: [0, 0], w: [0, 0], s: [0, 0], c: [1, 1], ms: 0, mc: 1 };
  for (const [j, J] of f.joints.entries()) {
    const p = J.parent < 0 ? G : F[J.parent]!, drv: I = [B[j]!.lo[0], B[j]!.hi[1]];
    let lx: I = pt(J.at[0]), ly: I = pt(J.at[1]);
    if (J.kind === "P") { lx = add(lx, mul(drv, pt(J.dir![0]))); ly = add(ly, mul(drv, pt(J.dir![1]))); }
    const x = add(p.x, sub(mul(p.c, lx), mul(p.s, ly))), y = add(p.y, add(mul(p.s, lx), mul(p.c, ly)));
    const w = J.kind === "L" ? add(p.w, drv) : p.w;
    if (J.kind !== "R") { F.push({ x, y, w, s: p.s, c: p.c, ms: p.ms, mc: p.mc }); continue; }
    const hs = hinges(f, j);
    let lo: I = [0, 0], hi: I = [0, 0];
    for (const h of hs) { lo = add(lo, B[h]!.lo); hi = add(hi, B[h]!.hi); }
    const [s, c] = sinCosOver(mul(lo, D2R), mul(hi, D2R), cornerTrig(ctx, hs, key, B, false), cornerTrig(ctx, hs, key, B, true));
    // The mid angle's cos and sin, for candidate axes only (a float; the proof never trusts it).
    const mid = sinCosAt(mul(pt((lo[0] + hi[1]) / 2), D2R));
    F.push({ x, y, w, s, c, ms: (mid[0][0] + mid[0][1]) / 2, mc: (mid[1][0] + mid[1][1]) / 2 });
  }
  return F;
}
const world = (F: Frame, q: P2): [I, I] => [add(F.x, sub(mul(F.c, pt(q[0])), mul(F.s, pt(q[1])))), add(F.y, add(mul(F.s, pt(q[0])), mul(F.c, pt(q[1]))))];
const pieceW = (F: Frame, p: PcPiece): I => add(F.w, p.w ? [p.w[0], p.w[1]] : [0, 0]);

// --- separation and contact -----------------------------------------------------------------------------------
function project(n: P2, pts: readonly (readonly [I, I])[]): I {
  let lo = Infinity, hi = -Infinity;
  for (const [x, y] of pts) { const p = add(mul(pt(n[0]), x), mul(pt(n[1]), y)); if (p[0] < lo) lo = p[0]; if (p[1] > hi) hi = p[1]; }
  return [lo, hi];
}
function obstacleSpan(o: PcObstacle, n: P2): I {
  if (o.kind === "polygon") return project(n, o.points.map((q) => [pt(q[0]), pt(q[1])] as const));
  const c = add(mul(pt(n[0]), pt(o.center[0])), mul(pt(n[1]), pt(o.center[1])));
  const r2 = add(sq(pt(n[0])), sq(pt(n[1]))), r = mul(pt(o.radius), [Math.max(0, down(Math.sqrt(r2[0]))), up(Math.sqrt(r2[1]))]);
  return [sub(c, r)[0], add(c, r)[1]];
}
const apart = (a: I, b: I) => a[1] < b[0] || b[1] < a[0];
/** The direction a code names, or null. */
export function axisOf(code: PcAxis, o: PcObstacle): P2 | null {
  if (Array.isArray(code)) return code as unknown as P2;
  if (code === 1) return [1, 0];
  if (code === 2) return [0, 1];
  if (typeof code === "number" && code >= 3 && o.kind === "polygon" && Number.isInteger(code) && code - 3 < o.points.length) {
    const a = o.points[code - 3]!, b = o.points[(code - 2) % o.points.length]!;
    return [a[1] - b[1], b[0] - a[0]];
  }
  return null;
}
/** Does the axis keep the swept piece (vertex boxes V, extent W) off o? */
export function separates(code: PcAxis, V: readonly (readonly [I, I])[], W: I, o: PcObstacle): boolean {
  if (code === 0) return !!o.w && apart(W, o.w);
  const n = axisOf(code, o);
  if (!n || !fin(n[0], n[1]) || (n[0] === 0 && n[1] === 0)) return false;
  return apart(project(n, V), obstacleSpan(o, n));
}
/** Float convex hull of the vertex boxes' corners (choosing a direction only). */
function cornersHull(V: readonly (readonly [I, I])[]): P2[] {
  const ps: P2[] = [];
  for (const [x, y] of V) ps.push([x[0], y[0]], [x[0], y[1]], [x[1], y[0]], [x[1], y[1]]);
  ps.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: P2[] = [], hi: P2[] = [];
  for (const q of ps) { while (lo.length > 1 && cr(lo[lo.length - 2]!, lo[lo.length - 1]!, q) <= 0) lo.pop(); lo.push(q); }
  for (let i = ps.length - 1; i >= 0; i--) { const q = ps[i]!; while (hi.length > 1 && cr(hi[hi.length - 2]!, hi[hi.length - 1]!, q) <= 0) hi.pop(); hi.push(q); }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}
function nearestOn(poly: readonly P2[], c: P2): P2 {
  let best: P2 = poly[0] ?? c, bd = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]!, b = poly[(i + 1) % poly.length]!, ex = b[0] - a[0], ey = b[1] - a[1], L2 = ex * ex + ey * ey || 1;
    const t = Math.max(0, Math.min(1, ((c[0] - a[0]) * ex + (c[1] - a[1]) * ey) / L2)), q: P2 = [a[0] + t * ex, a[1] + t * ey];
    const d = (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2;
    if (d < bd) { bd = d; best = q; }
  }
  return best;
}
/** A separating axis for one pair, or null. Tried: the previous cell's (the parent's), w, x, y, the obstacle's edges,
 *  the piece's edges at the mid angle, and for a circle the direction to the nearest swept corner. */
function findAxis(prev: PcAxis | undefined, F: Frame, p: PcPiece, V: readonly (readonly [I, I])[], W: I, o: PcObstacle): PcAxis | null {
  if (prev !== undefined && separates(prev, V, W, o)) return prev;
  if (o.w && separates(0, V, W, o)) return 0;
  if (o.kind === "circle") {
    const q = nearestOn(cornersHull(V), o.center), n: P2 = [q[0] - o.center[0], q[1] - o.center[1]];
    if ((n[0] !== 0 || n[1] !== 0) && separates(n, V, W, o)) return n;
  }
  if (separates(1, V, W, o)) return 1;
  if (separates(2, V, W, o)) return 2;
  if (o.kind === "polygon") for (let k = 0; k < o.points.length; k++) if (separates(3 + k, V, W, o)) return 3 + k;
  const P = p.points;
  if (P.length >= 2) {
    for (let i = 0; i < (P.length === 2 ? 1 : P.length); i++) {
      const a = P[i]!, b = P[(i + 1) % P.length]!, ex = b[0] - a[0], ey = b[1] - a[1];
      const n: P2 = [-(F.ms * ex + F.mc * ey), F.mc * ex - F.ms * ey];
      if ((n[0] !== 0 || n[1] !== 0) && separates(n, V, W, o)) return n;
    }
  }
  return null;
}
function strictlyIn(o: PcObstacle, q: readonly [I, I], w: I): boolean {
  if (o.w && !(w[0] > o.w[0] && w[1] < o.w[1])) return false;
  if (o.kind === "circle") {
    const d2 = add(sq(sub(q[0], pt(o.center[0]))), sq(sub(q[1], pt(o.center[1]))));
    return d2[1] < mul(pt(o.radius), pt(o.radius))[0];
  }
  let sign = 0;
  for (let i = 0; i < o.points.length; i++) {
    const a = o.points[i]!, b = o.points[(i + 1) % o.points.length]!;
    const c = sub(mul(sub(pt(b[0]), pt(a[0])), sub(q[1], pt(a[1]))), mul(sub(pt(b[1]), pt(a[1])), sub(q[0], pt(a[0]))));
    const sg = c[0] > 0 ? 1 : c[1] < 0 ? -1 : 0;
    if (sg === 0 || (sign !== 0 && sg !== sign)) return false;
    sign = sg;
  }
  return sign !== 0;
}
/** The body point named by a contact, at the cell's frames. */
export function contactPointOf(F: Frame, p: PcPiece, i: number, j: number, e: number, z: number): { q: [I, I]; w: I } {
  const vi = p.points[i]!, vj = p.points[j]!, L = out(e / 8, e / 8);
  const lx = add(pt(vi[0]), mul(L, sub(pt(vj[0]), pt(vi[0])))), ly = add(pt(vi[1]), mul(L, sub(pt(vj[1]), pt(vi[1]))));
  const q: [I, I] = [add(F.x, sub(mul(F.c, lx), mul(F.s, ly))), add(F.y, add(mul(F.s, lx), mul(F.c, ly)))];
  const pw = p.w ?? [0, 0], Z = out(z / 8, z / 8);
  return { q, w: add(F.w, add(pt(pw[0]), mul(Z, sub(pt(pw[1]), pt(pw[0]))))) };
}
function findContact(F: readonly Frame[], f: PaveChainFixture, o: PcObstacle, oi: number, pi: number): [number, number, number, number, number, number] | null {
  const p = f.pieces[pi]!, Fr = F[p.joint]!, n = p.points.length;
  const zs = o.w ? [4, 0, 8, 2, 6] : [0];
  for (const z of zs) for (let i = 0; i < n; i++) for (let j = i; j < n; j++) for (let e = 0; e <= (i === j ? 0 : 8); e++) {
    const { q, w } = contactPointOf(Fr, p, i, j, e, z);
    if (strictlyIn(o, q, w)) return [pi, i, j, e, z, oi];
  }
  return null;
}

// --- the paving ------------------------------------------------------------------------------------------------
/** shareCorners: cache corner cos/sin by dyadic index (byte-identical; measured not to pay, so off by default). */
export interface PaveChainOptions { readonly shareCorners?: boolean }
/** Pave the fixture's driver box. Cells come out in depth-first key order (roots with driver 0 fastest, children 0…2^n−1). */
export function paveChain(f: PaveChainFixture, request: PaveChainRequest | null = null, opts: PaveChainOptions = {}): PaveChainAnswer {
  const problem = paveChainProblem(f);
  const cells: PcCell[] = [];
  const ctx: Ctx = { f, corner: opts.shareCorners === true ? new Map() : null, trig: 0, hits: 0 };
  let evaluated = 0;
  if (!problem) {
    const n = f.joints.length, P = f.pieces.length, O = f.obstacles.length;
    type Job = { key: number[]; axes: (PcAxis | undefined)[] };
    const roots: number[][] = [[]];
    for (let d = 0; d < n; d++) { const next: number[][] = []; for (let m = 0; m < f.grid[d]!; m++) for (const r of roots) next.push([...r, m]); roots.splice(0, roots.length, ...next); }
    // Order roots with driver 0 fastest.
    roots.sort((a, b) => { for (let d = n - 1; d >= 0; d--) if (a[d] !== b[d]) return a[d]! - b[d]!; return 0; });
    for (const r of roots) {
      const stack: Job[] = [{ key: [0, ...r], axes: new Array(P * O).fill(undefined) }];
      while (stack.length) {
        const { key, axes } = stack.pop()!;
        evaluated++;
        const B = driverBounds(f, key), F = frames(ctx, key, B);
        const mine: (PcAxis | undefined)[] = new Array(P * O);
        let blocked: PcCell | null = null, open = false;
        for (let pi = 0; pi < P && !blocked; pi++) {
          const p = f.pieces[pi]!, Fr = F[p.joint]!, V = p.points.map((q) => world(Fr, q)), W = pieceW(Fr, p);
          for (let oi = 0; oi < O && !blocked; oi++) {
            const o = f.obstacles[oi]!, a = findAxis(axes[pi * O + oi], Fr, p, V, W, o);
            if (a !== null) { mine[pi * O + oi] = a; continue; }
            const c = findContact(F, f, o, oi, pi);
            if (c) blocked = { key, verdict: "blocked", contact: c };
            else open = true;
          }
        }
        if (blocked) cells.push(blocked);
        else if (!open) cells.push({ key, verdict: "clear", axes: mine as PcAxis[] });
        else if (key[0]! >= f.maxLevel) cells.push({ key, verdict: "undecided" });
        else {
          for (let m = (1 << n) - 1; m >= 0; m--) stack.push({ key: [key[0]! + 1, ...key.slice(1).map((v, d) => 2 * v + ((m >> d) & 1))], axes: mine });
        }
      }
    }
  }
  const count = { clear: 0, blocked: 0, undecided: 0 };
  for (const c of cells) count[c.verdict]++;
  const row = problem || !request ? null : envelopeRowChain(f, cells, request);
  const body = { schema: "mutiny.pave-chain/1" as const, kind: "rotating-chain" as const, inputs: f, inputsDigest: sha(f), cells, request: problem ? null : request, row, count, assumes: PAVE_CHAIN_ASSUMES };
  const witness: PaveChainWitness = { ...body, digest: sha(body) };
  const verdict = problem ? "not_proven" : count.blocked ? "blocked" : count.undecided ? "not_proven" : "clear";
  const stop = problem ? `inputs: ${problem}` : count.undecided ? `finest level ${f.maxLevel} reached with ${count.undecided} cell(s) undecided` : "every cell decided";
  const stats = { evaluated, trigEvals: ctx.trig, cornerHits: ctx.hits };
  return problem ? { verdict, stop, witness, stats, problem } : { verdict, stop, witness, stats };
}

/** A cell's outer box per driver: [outer low, outer high]. */
export function chainCellBox(f: PaveChainFixture, key: readonly number[]): I[] {
  return driverBounds(f, key).map((b) => [b.lo[0], b.hi[1]] as I);
}
/** A cell's inner box per driver: [inner low, inner high] (inside the true cell). */
export function chainCellInner(f: PaveChainFixture, key: readonly number[]): I[] {
  return driverBounds(f, key).map((b) => [b.lo[1], b.hi[0]] as I);
}
/** The swept frames of one cell (for a page drawing a certificate; the checker derives its own). */
export function chainCellFrames(f: PaveChainFixture, key: readonly number[]): { x: I; y: I; w: I; s: I; c: I }[] {
  return frames({ f, corner: null, trig: 0, hits: 0 }, key, driverBounds(f, key)).map(({ x, y, w, s, c }) => ({ x, y, w, s, c }));
}

/**
 * The envelope row, as pave3.ts: short when a blocked cell's inner box meets the (closed) envelope; met when the
 * envelope lies in the driver box and every cell whose outer box meets the envelope's interior is clear; else not proven.
 */
export function envelopeRowChain(f: PaveChainFixture, cells: readonly PcCell[], e: PaveChainRequest): PcRow {
  const R = (status: RowStatus, cs: number[], covering: number, reason: string): PcRow =>
    ({ id: "envelope-clear", requirement: "every driver setting in the requested envelope keeps every body clear", status, witness: { cells: cs, covering, reason } });
  const n = f.joints.length;
  if (!(e.length === n && e.every((r) => isRange(r)))) return R("not_proven", [], 0, "the envelope is not one range low < high per driver");
  const touching: number[] = [];
  for (const [ci, c] of cells.entries()) {
    if (c.verdict === "blocked") {
      const inner = chainCellInner(f, c.key);
      if (inner.every((b, d) => b[0] <= e[d]![1] && e[d]![0] <= b[1])) return R("short", [ci], 0, "a blocked cell meets the envelope: a body is in contact there");
    }
    const outer = chainCellBox(f, c.key);
    if (outer.every((b, d) => b[0] < e[d]![1] && e[d]![0] < b[1])) touching.push(ci);
  }
  if (!e.every((r, d) => r[0] >= f.joints[d]!.range[0] && r[1] <= f.joints[d]!.range[1])) return R("not_proven", [], 0, "the envelope reaches outside the paved driver box");
  const open = touching.filter((ci) => cells[ci]!.verdict !== "clear");
  if (open.length) return R("not_proven", open, touching.length - open.length, `${open.length} undecided cell(s) meet the envelope`);
  return R("met", [], touching.length, "every cell that meets the envelope is clear");
}
