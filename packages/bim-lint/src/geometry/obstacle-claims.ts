// SPDX-License-Identifier: Apache-2.0
/**
 * The producer side of a chain witness's obstacle claims (checker: obstacle-witness.ts).
 * Given the certified segments, the moving bodies in their link frames and the obstacles in plane
 * coordinates, it finds a separating axis per segment for every body piece and obstacle piece
 * (keeping one axis over a run of segments while it holds), splitting a segment into a certified
 * sub-run where no single axis holds, and, for a Blocked run, a certificate for the witnessed contact.
 * Candidate axes are tried with the checker's own tests, so a claim written is a claim that checks.
 * A pair it cannot clear is left unclaimed: the checker then reads the run as not cleared by claims.
 */
import { certifyChain, type ChainSegment, type PlanarChain } from "./chain";
import { axisClears, contactHolds, poseOfU, type ContactCert, type ObstacleClaimRun, type ObstacleClaims, type ObstacleClearClaim, type OP3, type OPose, type PaveAxisClaim, type PaveCellClaim } from "./obstacle-witness";
import type { CheckerChain, CheckerSegment } from "./chain-witness";

export interface ClaimsInput {
  readonly chain: PlanarChain;
  readonly segments: readonly ChainSegment[];
  readonly frame: ObstacleClaims["frame"];
  readonly bodies: ObstacleClaims["bodies"];
  readonly obstacles: ObstacleClaims["obstacles"];
  /** Write clear claims (a Clear run). */
  readonly clear: boolean;
  /** The witnessed contact of a Blocked run: the tiny certified segment and the two pieces. */
  readonly contact?: { readonly segment: ChainSegment; readonly link: string; readonly piece: number; readonly obstacle: string; readonly opiece: number };
  readonly notCovered: readonly string[];
  /** Halvings of one segment before a pair is left unclaimed (default 6). */
  readonly maxSplit?: number;
}

const ch = (c: PlanarChain) => c as unknown as CheckerChain;
const seg = (s: ChainSegment) => s as unknown as CheckerSegment;

/** 2D hull edge normals (outward for a ccw hull) of a point set's (u, v), both signs: candidate plan axes. */
function planNormals(points: readonly (readonly [number, number])[]): OP3[] {
  const out: OP3[] = [];
  const s = [...new Map(points.map((p) => [`${p[0]},${p[1]}`, p])).values()];
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
    const dx = s[j]![0] - s[i]![0], dy = s[j]![1] - s[i]![1], L = Math.hypot(dx, dy);
    if (L > 0) out.push([dy / L, -dx / L, 0], [-dy / L, dx / L, 0]);
  }
  return out;
}
const BASIS: OP3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

/** Candidate axes for a body piece at a pose against an obstacle piece. */
function candidates(pose: OPose, body: readonly OP3[], obstacle: readonly OP3[]): OP3[] {
  const x = (pose.x[0] + pose.x[1]) / 2, y = (pose.y[0] + pose.y[1]) / 2, c = (pose.c[0] + pose.c[1]) / 2, s = (pose.s[0] + pose.s[1]) / 2;
  const placed = body.map(([lx, ly]) => [x + c * lx - s * ly, y + s * lx + c * ly] as const);
  const cA = placed.reduce((m, p) => [m[0] + p[0] / placed.length, m[1] + p[1] / placed.length], [0, 0] as [number, number]);
  const cB = obstacle.reduce<[number, number]>((m, p) => [m[0] + p[0] / obstacle.length, m[1] + p[1] / obstacle.length], [0, 0]);
  const d: [number, number] = [cB[0] - cA[0], cB[1] - cA[1]], L = Math.hypot(d[0]!, d[1]!);
  return [...BASIS, ...(L > 0 ? [[d[0]! / L, d[1]! / L, 0] as OP3] : []), ...planNormals(obstacle.map((p) => [p[0], p[1]])), ...planNormals(placed)];
}

/** A certificate that the body piece (at every pose) overlaps the obstacle piece, or null: vertices first, then crossing edges. */
function contactCert(pose: OPose, body: readonly OP3[], op: { readonly points: readonly OP3[]; readonly pad: number }): ContactCert | null {
  const certs: ContactCert[] = [
    ...body.map((_, i) => ({ kind: "body-vertex" as const, i })),
    ...op.points.map((_, j) => ({ kind: "obstacle-vertex" as const, j })),
    ...body.flatMap((_, i) => body.map((__, i2) => [i, i2] as const)).filter(([i, i2]) => i < i2)
      .flatMap((a) => op.points.flatMap((_, j) => op.points.map((__, j2) => [j, j2] as const)).filter(([j, j2]) => j < j2).map((b) => ({ kind: "edges-cross" as const, a, b }))),
  ];
  return certs.find((c) => contactHolds(pose, body, op, c)) ?? null;
}

/**
 * One paving cell's claim (checks.move kind "pave"): an axis for every body piece against every obstacle
 * piece over the cell's whole pose enclosure (clear), else a witnessed overlap of a pair `exact` allows
 * (blocked), else nothing (not_proven). Tried with the checker's own tests, as obstacleClaims.
 */
export function paveCellClaim(chain: PlanarChain, cell: { readonly u: readonly (readonly [number, number])[] }, bodies: ObstacleClaims["bodies"], obstacles: ObstacleClaims["obstacles"],
  exact: (link: string, obstacle: string) => boolean): PaveCellClaim {
  const C = ch(chain), axes: PaveAxisClaim[] = [];
  let clear = true;
  for (const b of bodies) {
    const pose = poseOfU(C, cell, b.link);
    for (const [p, body] of b.pieces.entries()) for (const o of obstacles) for (const [q, op] of o.pieces.entries()) {
      const axis = pose ? candidates(pose, body, op.points).find((n) => axisClears(pose, body, op, n)) : undefined;
      if (axis) axes.push({ link: b.link, piece: p, obstacle: o.id, opiece: q, axis });
      else clear = false;
    }
  }
  if (clear) return { verdict: "clear", axes };
  for (const b of bodies) {
    const pose = poseOfU(C, cell, b.link);
    if (!pose) continue;
    for (const [p, body] of b.pieces.entries()) for (const o of obstacles) {
      if (!exact(b.link, o.id)) continue;
      for (const [q, op] of o.pieces.entries()) {
        const cert = contactCert(pose, body, op);
        if (cert) return { verdict: "blocked", link: b.link, piece: p, obstacle: o.id, opiece: q, cert };
      }
    }
  }
  return { verdict: "not_proven" };
}

export function obstacleClaims(input: ClaimsInput): ObstacleClaims {
  const C = ch(input.chain), maxSplit = input.maxSplit ?? 6;
  const findAxis = (s: CheckerSegment, link: string, body: readonly OP3[], o: { points: readonly OP3[]; pad: number }, prefer?: OP3): OP3 | null => {
    const pose = poseOfU(C, s, link);
    if (!pose) return null;
    if (prefer && axisClears(pose, body, o, prefer)) return prefer;
    return candidates(pose, body, o.points).find((n) => axisClears(pose, body, o, n)) ?? null;
  };
  /** Halve a segment into certified sub-runs until every sub-segment has an axis; null if it can't. */
  const split = (s: ChainSegment, link: string, body: readonly OP3[], o: { points: readonly OP3[]; pad: number }, depth: number): { segments: ChainSegment[]; axes: OP3[] } | null => {
    if (depth > maxSplit) return null;
    const mid = (s.from + s.to) / 2;
    const guess = Object.fromEntries(Object.entries(s.poses).map(([id, p]) => [id, { x: (p.x[0] + p.x[1]) / 2, y: (p.y[0] + p.y[1]) / 2, deg: (p.deg[0] + p.deg[1]) / 2 }]));
    const halves = [certifyChain(input.chain, { from: s.from, to: mid, start: guess }), certifyChain(input.chain, { from: mid, to: s.to, start: guess })];
    if (!halves.every((h) => h.state === "certified")) return null;
    const segments: ChainSegment[] = [], axes: OP3[] = [];
    for (const sub of halves.flatMap((h) => h.segments)) {
      const a = findAxis(seg(sub), link, body, o);
      if (a) { segments.push(sub); axes.push(a); continue; }
      const deeper = split(sub, link, body, o, depth + 1);
      if (!deeper) return null;
      segments.push(...deeper.segments); axes.push(...deeper.axes);
    }
    return { segments, axes };
  };

  const clear: ObstacleClearClaim[] = [];
  if (input.clear) {
    for (const b of input.bodies) for (const [p, body] of b.pieces.entries()) for (const o of input.obstacles) for (const [q, op] of o.pieces.entries()) {
      const runs: ObstacleClaimRun[] = [];
      let cur: { segs: [number, number]; axis: OP3 } | null = null;
      for (const [i, s] of input.segments.entries()) {
        const a = findAxis(seg(s), b.link, body, op, cur?.axis);
        if (a && cur && a === cur.axis) { cur.segs[1] = i; continue; }
        if (cur) runs.push(cur);
        cur = null;
        if (a) { cur = { segs: [i, i], axis: a }; continue; }
        const sp = split(s, b.link, body, op, 1);
        if (sp) runs.push({ split: { seg: i, segments: sp.segments.map(seg), axes: sp.axes } });
      }
      if (cur) runs.push(cur);
      clear.push({ link: b.link, piece: p, obstacle: o.id, opiece: q, runs });
    }
  }

  let contact: ObstacleClaims["contact"] = null;
  const k = input.contact;
  if (k) {
    const body = input.bodies.find((b) => b.link === k.link)?.pieces[k.piece], op = input.obstacles.find((o) => o.id === k.obstacle)?.pieces[k.opiece];
    const pose = poseOfU(C, seg(k.segment), k.link);
    const lo = Math.min(k.segment.from, k.segment.to), hi = Math.max(k.segment.from, k.segment.to);
    const parent = input.segments.findIndex((s) => Math.min(s.from, s.to) <= lo && Math.max(s.from, s.to) >= hi);
    if (body && op && pose && parent >= 0) {
      const cert = contactCert(pose, body, op);
      if (cert) contact = { segment: seg(k.segment), parent, link: k.link, piece: k.piece, obstacle: k.obstacle, opiece: k.opiece, cert };
    }
  }
  return { frame: input.frame, bodies: input.bodies, obstacles: input.obstacles, clear, contact, notCovered: input.notCovered };
}
