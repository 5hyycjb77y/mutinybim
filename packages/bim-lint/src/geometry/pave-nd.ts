// SPDX-License-Identifier: Apache-2.0
/**
 * Independent driver boxes for planar trees with lifts. As in pave-chain.ts each
 * setting is reachable by assumption. A proof covers the entire box, including
 * its faces. The optional requirement may concern a smaller, closed sub-box.
 *
 * Binary bisection avoids allocating 2^n children. Bisect a least-refined
 * ancestor of a piece still in doubt. A split consumes exactly one spare leaf,
 * so even a contact surface through all n dimensions has a hard work bound.
 * Store the forest in preorder, driver 0 fastest among the roots. A split is
 * just its driver number. Its two subtrees mean the lower and upper halves.
 * There are no flattened dyadic keys or floating-point volume sums to overflow.
 *
 * Optional scissor law from scissor.ts (equal rigid stages, pins at mid-length,
 * twin packs tied): t = tan(θ/2) in (0,1) fixes the unique opening branch,
 * H = n L 2t/(1+t²). The box is in t, not in ram length. Declare the deck and
 * payload on the lift. A conservative guard around the arms can prove clearance
 * only. The drive, stops, forces and self-contact require separate checks.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import {
  chainCellFrames, contactPointOf, separates,
  type P2, type PaveChainFixture, type PaveChainRequest, type PcAxis, type PcObstacle, type PcPiece, type Range,
} from "./pave-chain";
import { cellBounds } from "./pave3";
import { SPATIAL_SCHEMA } from "./spatial-schema";

export interface NdScissor {
  /** Index of an L joint whose range is in dimensionless t. */
  readonly joint: number;
  readonly stages: number;
  /** Metres between the pins of one arm. */
  readonly armLength: number;
}
export interface NdPiece extends PcPiece {
  /** The piece bounds space that may be occupied. It cannot witness contact. */
  readonly envelopeOnly?: boolean;
}
export interface PaveNdFixture extends PaveChainFixture {
  readonly pieces: readonly NdPiece[];
  /** Splits per driver per branch are bounded by maxLevel. Total leaves, including undecided, by maxLeaves. */
  readonly maxLeaves?: number;
  readonly scissors?: readonly NdScissor[];
}
type Contact = readonly [piece: number, i: number, j: number, eighths: number, heightEighths: number, obstacle: number];
export type NdNode = number
  | { readonly verdict: "clear"; readonly axes: readonly PcAxis[] }
  | { readonly verdict: "blocked"; readonly contact: Contact }
  | { readonly verdict: "undecided"; readonly piece: number; readonly reason: "resolution" | "leaf-budget" };
type Verdict = "clear" | "blocked" | "not_proven";
type Stop = "certified" | "contact" | "resolution" | "leaf-budget" | "invalid-input";
export interface NdRow {
  readonly id: "envelope-clear";
  readonly status: "met" | "short" | "not_proven";
  readonly reason: "clear" | "contact" | "undecided" | "outside" | "invalid-request" | "invalid-input";
}
export interface PaveNdWitness {
  readonly schema: typeof SPATIAL_SCHEMA;
  readonly kind: "pave-nd";
  readonly assumes: readonly string[];
  readonly travel: Omit<PaveNdFixture, "pieces" | "obstacles">;
  readonly obstacles: {
    readonly pieces: readonly NdPiece[];
    readonly obstacles: readonly PcObstacle[];
    readonly request: PaveChainRequest | null;
    readonly row: NdRow | null;
    readonly verdict: Verdict;
    readonly stop: Stop;
    /** IDs of the first witnessed pair, if any. */
    readonly hit: readonly [string, string] | null;
    /** Stored proof only. rowNode names the node witnessing a short row. */
    readonly rowNode: number | null;
    readonly tree: readonly NdNode[];
    readonly count: { readonly clear: number; readonly blocked: number; readonly undecided: number };
  };
  readonly travelDigest: string;
  readonly obstacleDigest: string;
  readonly storedDigest: string;
  readonly digest: string;
}
export interface PaveNdAnswer {
  readonly verdict: Verdict;
  readonly stop: Stop;
  readonly row: NdRow | null;
  readonly witness: PaveNdWitness;
  readonly stats: { readonly evaluated: number; readonly leaves: number };
  readonly problem?: string;
}
const assumes = [
  "Independent drivers, rigid links, no play. Metres and degrees except scissor half-angle tangents.",
  "Equal scissor stages with centre pins and tied packs. Drive limits and forces are separate.",
  "Only declared pieces against obstacles. Touching is not clear. Envelopes cannot prove contact.",
] as const;
const sha = (x: unknown) => "sha256:" + sha256HexOf(canonicalJson(x));

// Keep the same outward arithmetic as the shared frames, including subnormals.
const up = (v: number) => v + (Math.abs(v) * Number.EPSILON + Number.MIN_VALUE);
const iv = (a: number, b: number): Range => [-up(-a), up(b)];
const pt = (x: number): Range => [x, x];
const add = (a: Range, b: Range) => iv(a[0] + b[0], a[1] + b[1]);
const sub = (a: Range, b: Range) => iv(a[0] - b[1], a[1] - b[0]);
function mul(a: Range, b: Range): Range {
  const x = a[0] * b[0], y = a[1] * b[0], z = a[0] * b[1], w = a[1] * b[1];
  return iv(Math.min(x, y, z, w), Math.max(x, y, z, w));
}
type Box = readonly [Range, Range];
function side(a: P2, b: P2, q: Box): number {
  const cross = sub(mul(sub(pt(b[0]), pt(a[0])), sub(q[1], pt(a[1]))),
    mul(sub(pt(b[1]), pt(a[1])), sub(q[0], pt(a[0]))));
  return cross[0] > 0 ? 1 : cross[1] < 0 ? -1 : 0;
}
const scalar = (x: number) => Number.isFinite(x) && Math.abs(x) <= 1e9;
const xy = (v: P2) => Array.isArray(v) && v.length === 2 && scalar(v[0]) && scalar(v[1]);
const range = (v: Range) => xy(v) && v[0] < v[1];
const integer = (x: number, lo: number, hi: number) => Number.isInteger(x) && x >= lo && x <= hi;
function distinct(xs: readonly { id: string }[]): boolean {
  const ids = new Set<string>();
  for (const x of xs) {
    if (typeof x?.id !== "string" || !x.id.length || ids.has(x.id)) return false;
    ids.add(x.id);
  }
  return true;
}

/** Require all other vertices strictly on one side of every edge. Merely
 * checking consecutive triples would also admit some self-crossing stars. */
function convex(points: readonly P2[], min: number): boolean {
  if (!Array.isArray(points) || !integer(points.length, min, 64)) return false;
  for (const p of points) if (!xy(p)) return false;
  let sign = 0;
  for (let i = 0; i < points.length; i++) {
    const j = (i + 1) % points.length;
    for (const [k, q] of points.entries()) {
      if (k === i || k === j) continue;
      const s = side(points[i]!, points[j]!, [pt(q[0]), pt(q[1])]);
      if (!s || (sign && sign !== s)) return false;
      sign = s;
    }
  }
  return true;
}
export function paveNdProblem(f: PaveNdFixture): string | null {
  if (!Array.isArray(f.joints) || !integer(f.joints.length, 1, 12) || !distinct(f.joints)) return "Use 1 to 12 named joints.";
  for (const [i, j] of f.joints.entries()) {
    if (!["R", "P", "L"].includes(j.kind) || !integer(j.parent, -1, i - 1) || !xy(j.at) || !range(j.range)) return "Check joint " + i;
    if (j.kind === "R" && j.range[1] - j.range[0] > 360) return "Limit hinge travel to one revolution.";
    if (j.dir !== undefined && !xy(j.dir)) return "Check the direction of joint " + i;
    if (j.kind === "P" && (!j.dir || (j.dir[0] === 0 && j.dir[1] === 0))) return "Give slide " + i + " a direction.";
  }
  if (f.scissors !== undefined && !Array.isArray(f.scissors)) return "Declare an array of scissor lifts.";
  const seen = new Set<number>();
  for (const s of f.scissors ?? []) {
    const j = f.joints[s?.joint];
    if (!j || !Number.isInteger(s.joint) || j.kind !== "L" || seen.has(s.joint) || !integer(s.stages, 1, 8)
      || !(scalar(s.armLength) && s.armLength > 0 && j.range[0] > 0 && j.range[1] < 1)) return "Scissors need a unique lift, 1–8 stages, positive arm length and 0 < t < 1.";
    seen.add(s.joint);
  }
  if (!Array.isArray(f.grid) || f.grid.length !== f.joints.length || !f.joints.every((_, d) => integer(f.grid[d]!, 1, 4096))
    || !integer(f.maxLevel, 0, 12)) return "Check the root grid and maxLevel (0–12).";
  const roots = f.grid.reduce((x, y) => x * y, 1);
  if (roots > 4096 || !integer(f.maxLeaves === undefined ? 4096 : f.maxLeaves, roots, 16384)) return "Allow one leaf per root, up to 4096 roots and 16384 leaves.";
  if (!Array.isArray(f.pieces) || !integer(f.pieces.length, 1, 128) || !distinct(f.pieces)) return "Use 1 to 128 named pieces.";
  for (const p of f.pieces) {
    if (!integer(p.joint, 0, f.joints.length - 1) || !convex(p.points, 1) || (p.w !== undefined && (!xy(p.w) || p.w[0] > p.w[1]))
      || (p.envelopeOnly !== undefined && typeof p.envelopeOnly !== "boolean")) return "Check piece " + p.id;
  }
  if (!Array.isArray(f.obstacles) || f.obstacles.length > 128 || !distinct(f.obstacles)) return "Use up to 128 named obstacles.";
  for (const o of f.obstacles) {
    if ((o.w !== undefined && !range(o.w)) || !(o.kind === "polygon" ? convex(o.points, 3)
      : o.kind === "circle" && xy(o.center) && scalar(o.radius) && o.radius > 0)) return "Check obstacle " + o.id;
  }
  return null;
}

type Cell = { levels: number[]; indices: number[] };
type Frame = ReturnType<typeof chainCellFrames>[number];
/** The level per dimension is folded into that dimension's root count.
 * chainCellFrames has no three-driver limit. It sums all ancestor hinges and
 * uses its own range-reduced interval Taylor series over the resulting range. */
function frames(f: PaveNdFixture, cell: Cell, bounds: ReturnType<typeof cellBounds>[]) {
  const grid = f.grid.map((g, d) => g * 2 ** cell.levels[d]!);
  const result = chainCellFrames({ ...f, grid }, [0, ...cell.indices]);
  if (f.scissors?.length) {
    for (const [i, joint] of f.joints.entries()) {
      const parent = joint.parent < 0 ? pt(0) : result[joint.parent]!.w;
      const b = bounds[i]!, lift = f.scissors.find(s => s.joint === i);
      let delta: Range = [b.lo[0], b.hi[1]];
      if (lift) {
        // H is strictly increasing on 0 < t < 1. Evaluate both endpoints
        // separately, even if an outward-rounded bound straddles 0 or 1.
        const rise = (t: Range) => {
          const den = add(pt(1), mul(t, t));
          return mul(mul(pt(2 * lift.stages), pt(lift.armLength)), mul(t, iv(1 / den[1], 1 / den[0])));
        };
        delta = [rise(b.lo)[0], rise(b.hi)[1]];
      }
      result[i]!.w = joint.kind === "L" ? add(parent, delta) : parent;
    }
  }
  return result;
}
function inside(o: PcObstacle, q: Box, w: Range) {
  if (o.w && !(w[0] > o.w[0] && w[1] < o.w[1])) return false;
  if (o.kind === "circle") {
    const dx = sub(q[0], pt(o.center[0])), dy = sub(q[1], pt(o.center[1]));
    return add(mul(dx, dx), mul(dy, dy))[1] < mul(pt(o.radius), pt(o.radius))[0];
  }
  const sign = side(o.points[0]!, o.points[1]!, q);
  return !!sign && o.points.every((a, i) => side(a, o.points[(i + 1) % o.points.length]!, q) === sign);
}
function classify(f: PaveNdFixture, F: Frame[]): Exclude<NdNode, number> {
  const axes: PcAxis[] = [];
  let open: number | undefined;
  for (const [pi, p] of f.pieces.entries()) {
    const fr = F[p.joint]!, w = add(fr.w, p.w ?? pt(0));
    const V = p.points.map(([x, y]): Box => [
      add(fr.x, sub(mul(fr.c, pt(x)), mul(fr.s, pt(y)))),
      add(fr.y, add(mul(fr.s, pt(x)), mul(fr.c, pt(y)))),
    ]);
    for (const [oi, o] of f.obstacles.entries()) {
      const candidates: PcAxis[] = [0, 1, 2];
      if (o.kind === "polygon") o.points.forEach((_, k) => candidates.push(3 + k));
      else {
        // Axis from the circle centre towards the nearest point of the swept AABB.
        const offset = (d: 0 | 1) => Math.max(Math.min(...V.map(v => v[d][0])) - o.center[d], 0)
          + Math.min(Math.max(...V.map(v => v[d][1])) - o.center[d], 0);
        candidates.push([offset(0), offset(1)]);
      }
      const axis = candidates.find(a => separates(a, V, w, o));
      if (axis !== undefined) { axes.push(axis); continue; }
      open ??= pi;
      if (p.envelopeOnly) continue;
      // The chord midpoint of any two vertices is a body point by convexity.
      // The shared helper takes a full frame. ms and mc are candidate-axis
      // hints only. Contact uses the enclosing sine and cosine intervals.
      const pose = { ...fr, ms: (fr.s[0] + fr.s[1]) / 2, mc: (fr.c[0] + fr.c[1]) / 2 };
      for (let i = 0; i < V.length; ++i) for (let j = i; j < V.length; ++j) {
        const e = i === j ? 0 : 4;
        for (const z of o.w && p.w ? [4, 0, 8] : [0]) {
          const here = contactPointOf(pose, p, i, j, e, z);
          if (inside(o, here.q, here.w)) return { verdict: "blocked", contact: [pi, i, j, e, z, oi] };
        }
      }
    }
  }
  return open === undefined ? { verdict: "clear", axes } : { verdict: "undecided", piece: open, reason: "resolution" };
}

/** A box may be blocked somewhere and still have a met sub-box row. */
export function paveNd(f: PaveNdFixture, request: PaveChainRequest | null = null): PaveNdAnswer {
  const problem = paveNdProblem(f);
  const tree: NdNode[] = [], count = { clear: 0, blocked: 0, undecided: 0 };
  // Visit every dimension explicitly. Array.every on a sparse request would
  // otherwise skip holes and could certify a box missing a driver.
  const valid = !problem && Array.isArray(request) && request.length === f.joints.length && f.joints.every((_, d) => range(request[d]!));
  let outside = false, open = false, budget = false, rowNode: number | null = null;
  let hit: readonly [string, string] | null = null;
  if (!problem) {
    const roots = f.grid.reduce((a, b) => a * b, 1);
    let spare = (f.maxLeaves ?? 4096) - roots;
    if (valid) outside = request.some(([a, b], d) => a < f.joints[d]!.range[0] || b > f.joints[d]!.range[1]);
    function visit(cell: Cell): void {
      const { levels, indices } = cell;
      const B = f.joints.map((j, d) => cellBounds(j.range, f.grid[d]!, levels[d]!, indices[d]!));
      let node = classify(f, frames(f, cell, B));
      if (node.verdict === "undecided") {
        let axis = -1, best = f.maxLevel;
        for (let d = f.pieces[node.piece]!.joint; d >= 0; d = f.joints[d]!.parent) {
          if (levels[d]! <= best && levels[d]! < f.maxLevel) { best = levels[d]!; axis = d; }
        }
        if (axis >= 0 && spare > 0) {
          --spare;
          tree.push(axis);
          const finer = [...levels];
          finer[axis] = best + 1;
          for (const bit of [0, 1]) {
            const child = [...indices];
            child[axis] = 2 * indices[axis]! + bit;
            visit({ levels: finer, indices: child });
          }
          return;
        }
        if (axis >= 0) { budget = true; node = { ...node, reason: "leaf-budget" }; }
      }
      if (node.verdict === "blocked") {
        const [pi, , , , , oi] = node.contact;
        hit ??= [f.pieces[pi]!.id, f.obstacles[oi]!.id];
        // Nonempty intersection with the *inner* box witnesses an actual setting.
        if (valid && B.every(({ lo, hi }, d) => Math.max(lo[1], request[d]![0]) <= Math.min(hi[0], request[d]![1]))) rowNode ??= tree.length;
      }
      if (valid && node.verdict !== "clear" && B.every(({ lo, hi }, d) => lo[0] <= request[d]![1] && hi[1] >= request[d]![0])) open = true;
      count[node.verdict]++;
      tree.push(node);
    }
    for (let r = 0; r < roots; r++) {
      let k = r;
      const indices = f.grid.map(g => { const v = k % g; k = Math.floor(k / g); return v; });
      visit({ levels: f.grid.map(() => 0), indices });
    }
  }
  const verdict: Verdict = problem ? "not_proven" : count.blocked ? "blocked" : count.undecided ? "not_proven" : "clear";
  const stop: Stop = problem ? "invalid-input" : count.blocked ? "contact" : budget ? "leaf-budget" : count.undecided ? "resolution" : "certified";
  const reason = problem ? "invalid-input" : !valid ? "invalid-request" : rowNode !== null ? "contact" : outside ? "outside" : open ? "undecided" : "clear";
  const row: NdRow | null = request === null ? null : { id: "envelope-clear", status: reason === "clear" ? "met" : reason === "contact" ? "short" : "not_proven", reason };
  const { pieces, obstacles, ...travel } = f;
  // Only declarations and answers name a run. Seal the full proof separately.
  const claims = { pieces, obstacles, request, row, verdict, stop, hit };
  const declared = { schema: SPATIAL_SCHEMA, kind: "pave-nd" as const, assumes, travelDigest: sha(travel), obstacleDigest: sha(claims) };
  const stored = { ...declared, travel, obstacles: { ...claims, tree, count, rowNode } };
  const witness = { ...stored, digest: sha(declared), storedDigest: sha(stored) };
  const stats = { evaluated: tree.length, leaves: count.clear + count.blocked + count.undecided };
  return { verdict, stop, row, witness, stats, ...(problem ? { problem } : {}) };
}
