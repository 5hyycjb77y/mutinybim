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
import { axisClears, contactHolds, hingeAxisClears, hingeContactHolds, hingeTurn, poseOfU, selfAxisClears, type DriverSpan, selfContactHolds, type CarriedContact, type ContactCert, type SelfClearClaim, type SelfContactClaim, type PaveSelfAxisClaim, type ObstacleClaimRun, type ObstacleClaims, type ObstacleClearClaim, type OP3, type OPose, type PaveAxisClaim, type PaveCellClaim } from "./obstacle-witness";
import type { CheckerChain, CheckerSegment } from "./chain-witness";

/** Runs of axes per pair, kept between runs over the same certified travel (move-chain.ts recheckObstacles): a pair whose
 * two pieces are unchanged gets the same runs, so `prev` is read and every pair's runs are written to `next`. Pass `prev`
 * only when the chain and segments are the same as the run that wrote it. */
export interface ClaimsMemo {
  readonly prev?: ReadonlyMap<string, readonly ObstacleClaimRun[]>;
  readonly next: Map<string, readonly ObstacleClaimRun[]>;
}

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
  /** The witnessed link-against-link contact of a Blocked run: the tiny certified segment and the two moving pieces. */
  readonly selfContact?: { readonly segment: ChainSegment; readonly link: string; readonly piece: number; readonly other: string; readonly opiece: number };
  readonly notCovered: readonly string[];
  /** Self-contact pairs the run checked: on a Clear run each piece pair gets runs of separating axes. */
  readonly self?: readonly (readonly [string, string])[];
  /** Halvings of one segment before a pair is left unclaimed (default 6). */
  readonly maxSplit?: number;
  readonly memo?: ClaimsMemo;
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

/** The R joint two moving links share, if any. */
function sharedHinge(chain: PlanarChain, a: string, b: string): string | undefined {
  return chain.joints.find((j) => j.kind === "R" && ((j.a === a && j.b === b) || (j.a === b && j.b === a)))?.id;
}
/** An axis in link a's own frame about the hinge it shares with b (hingeAxisClears): candidates from b's piece at the mid turn. */
function hingeAxis(C: CheckerChain, span: DriverSpan, a: string, bodyA: readonly OP3[], b: string, bodyB: readonly OP3[], joint: string, prefer?: OP3): OP3 | null {
  const psi = hingeTurn(C, span, a, b, joint), j = C.joints.find((x) => x.id === joint);
  if (!psi || !j || j.kind !== "R") return null;
  const test = (n: OP3) => hingeAxisClears(C, span, a, bodyA, b, bodyB, joint, n);
  if (prefer && test(prefer)) return prefer;
  const atA = j.a === a ? j.at.a : j.at.b, atB = j.a === a ? j.at.b : j.at.a, f = (psi[0] + psi[1]) / 2, c = Math.cos(f), sn = Math.sin(f);
  const frame: OPose = { x: [-atA[0], -atA[0]], y: [-atA[1], -atA[1]], c: [1, 1], s: [0, 0] };
  const placedB = bodyB.map(([x, y, w]) => [c * (x - atB[0]) - sn * (y - atB[1]), sn * (x - atB[0]) + c * (y - atB[1]), w] as const);
  return candidates(frame, bodyA, placedB).find(test) ?? null;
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
export function paveCellClaim(chain: PlanarChain, cell: { readonly u: readonly (readonly [number, number])[]; readonly t: readonly (readonly [number, number])[] }, bodies: ObstacleClaims["bodies"], obstacles: ObstacleClaims["obstacles"],
  exact: (link: string, obstacle?: string) => boolean, selfPairs: readonly (readonly [string, string])[] = []): PaveCellClaim {
  const C = ch(chain), axes: PaveAxisClaim[] = [], selfAxes: PaveSelfAxisClaim[] = [];
  let clear = true;
  // Self-contact pairs: link against link, both posed over the cell.
  const selfPieces = selfPairs.flatMap(([x, y]) => {
    const A = bodies.find((b) => b.link === x), B = bodies.find((b) => b.link === y), pa = poseOfU(C, cell, x), pb = poseOfU(C, cell, y);
    return A && B ? A.pieces.flatMap((bodyA, p) => B.pieces.map((bodyB, q) => ({ x, p, bodyA, pa, y, q, bodyB, pb }))) : [];
  });
  for (const k of selfPieces) {
    let axis: OP3 | undefined;
    const about = sharedHinge(chain, k.x, k.y);
    if (about !== undefined) axis = hingeAxis(C, { u: cell.u, t: cell.t }, k.x, k.bodyA, k.y, k.bodyB, about) ?? undefined;
    else if (k.pa && k.pb) {
      const pb = k.pb, mx = (pb.x[0] + pb.x[1]) / 2, my = (pb.y[0] + pb.y[1]) / 2, c = (pb.c[0] + pb.c[1]) / 2, sn = (pb.s[0] + pb.s[1]) / 2;
      const placedB = k.bodyB.map(([lx, ly, w]) => [mx + c * lx - sn * ly, my + sn * lx + c * ly, w] as const);
      axis = candidates(k.pa, k.bodyA, placedB).find((n) => selfAxisClears(k.pa!, k.bodyA, pb, k.bodyB, n));
    }
    if (axis) selfAxes.push({ link: k.x, piece: k.p, other: k.y, opiece: k.q, axis, ...(about !== undefined ? { about } : {}) });
    else clear = false;
  }
  for (const b of bodies) {
    const pose = poseOfU(C, cell, b.link);
    for (const [p, body] of b.pieces.entries()) for (const o of obstacles) for (const [q, op] of o.pieces.entries()) {
      const axis = pose ? candidates(pose, body, op.points).find((n) => axisClears(pose, body, op, n)) : undefined;
      if (axis) axes.push({ link: b.link, piece: p, obstacle: o.id, opiece: q, axis });
      else clear = false;
    }
  }
  if (clear) return selfPairs.length ? { verdict: "clear", axes, self: selfAxes } : { verdict: "clear", axes };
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
  // Self-contact, exact bodies only: a vertex of one piece strictly inside the other at every pose.
  for (const k of selfPieces) {
    if (!exact(k.x) || !exact(k.y)) continue;
    const about = sharedHinge(chain, k.x, k.y);
    const certs: ContactCert[] = [...k.bodyA.map((_, i) => ({ kind: "body-vertex" as const, i })), ...k.bodyB.map((_, j) => ({ kind: "obstacle-vertex" as const, j }))];
    const cert = certs.find((c) => about !== undefined ? hingeContactHolds(C, { u: cell.u, t: cell.t }, k.x, k.bodyA, k.y, k.bodyB, about, c)
      : !!k.pa && !!k.pb && selfContactHolds(k.pa, k.bodyA, k.pb, k.bodyB, c));
    if (cert) return { verdict: "blocked", link: k.x, piece: k.p, other: k.y, opiece: k.q, cert, ...(about !== undefined ? { about } : {}) };
  }
  return { verdict: "not_proven" };
}

export function obstacleClaims(input: ClaimsInput): ObstacleClaims {
  const C = ch(input.chain), maxSplit = input.maxSplit ?? 6;
  /** An axis for one segment, from a test and its candidates: `prefer` first (keeps one axis over a run). */
  type Finder = (s: CheckerSegment, prefer?: OP3) => OP3 | null;
  const obstacleFinder = (link: string, body: readonly OP3[], o: { points: readonly OP3[]; pad: number }): Finder => (s, prefer) => {
    const pose = poseOfU(C, s, link);
    if (!pose) return null;
    if (prefer && axisClears(pose, body, o, prefer)) return prefer;
    return candidates(pose, body, o.points).find((n) => axisClears(pose, body, o, n)) ?? null;
  };
  /** Link A's piece against link B's: about their shared hinge if any, else world axes with candidates from B's piece at its mid pose. */
  const selfFinder = (a: string, bodyA: readonly OP3[], b: string, bodyB: readonly OP3[], about: string | undefined): Finder => (s, prefer) => {
    if (about !== undefined) return hingeAxis(C, s, a, bodyA, b, bodyB, about, prefer);
    const pa = poseOfU(C, s, a), pb = poseOfU(C, s, b);
    if (!pa || !pb) return null;
    if (prefer && selfAxisClears(pa, bodyA, pb, bodyB, prefer)) return prefer;
    const x = (pb.x[0] + pb.x[1]) / 2, y = (pb.y[0] + pb.y[1]) / 2, c = (pb.c[0] + pb.c[1]) / 2, sn = (pb.s[0] + pb.s[1]) / 2;
    const placedB = bodyB.map(([lx, ly, w]) => [x + c * lx - sn * ly, y + sn * lx + c * ly, w] as const);
    return candidates(pa, bodyA, placedB).find((n) => selfAxisClears(pa, bodyA, pb, bodyB, n)) ?? null;
  };
  /** Halve a segment into certified sub-runs until every sub-segment has an axis; null if it can't. */
  const split = (s: ChainSegment, find: Finder, depth: number): { segments: ChainSegment[]; axes: OP3[] } | null => {
    if (depth > maxSplit) return null;
    const mid = (s.from + s.to) / 2;
    const guess = Object.fromEntries(Object.entries(s.poses).map(([id, p]) => [id, { x: (p.x[0] + p.x[1]) / 2, y: (p.y[0] + p.y[1]) / 2, deg: (p.deg[0] + p.deg[1]) / 2 }]));
    const halves = [certifyChain(input.chain, { from: s.from, to: mid, start: guess }), certifyChain(input.chain, { from: mid, to: s.to, start: guess })];
    if (!halves.every((h) => h.state === "certified")) return null;
    const segments: ChainSegment[] = [], axes: OP3[] = [];
    for (const sub of halves.flatMap((h) => h.segments)) {
      const a = find(seg(sub));
      if (a) { segments.push(sub); axes.push(a); continue; }
      const deeper = split(sub, find, depth + 1);
      if (!deeper) return null;
      segments.push(...deeper.segments); axes.push(...deeper.axes);
    }
    return { segments, axes };
  };
  /** Runs of segments over the whole travel: one axis kept while it holds, a split where none does. */
  const runsOf = (find: Finder): ObstacleClaimRun[] => {
    const runs: ObstacleClaimRun[] = [];
    let cur: { segs: [number, number]; axis: OP3 } | null = null;
    for (const [i, s] of input.segments.entries()) {
      const a = find(seg(s), cur?.axis);
      if (a && cur && a === cur.axis) { cur.segs[1] = i; continue; }
      if (cur) runs.push(cur);
      cur = null;
      if (a) { cur = { segs: [i, i], axis: a }; continue; }
      const sp = split(s, find, 1);
      if (sp) runs.push({ split: { seg: i, segments: sp.segments.map(seg), axes: sp.axes } });
    }
    if (cur) runs.push(cur);
    return runs;
  };

  /** A pair's runs, from the memo when the same pair was claimed over the same travel before. */
  const memoRuns = (key: string, make: () => ObstacleClaimRun[]): ObstacleClaimRun[] => {
    if (!input.memo) return make();
    const k = `${input.maxSplit ?? 6}|${key}`, runs = (input.memo.prev?.get(k) as ObstacleClaimRun[] | undefined) ?? make();
    input.memo.next.set(k, runs);
    return runs;
  };
  const clear: ObstacleClearClaim[] = [];
  if (input.clear) {
    for (const b of input.bodies) for (const [p, body] of b.pieces.entries()) for (const o of input.obstacles) for (const [q, op] of o.pieces.entries())
      clear.push({ link: b.link, piece: p, obstacle: o.id, opiece: q, runs: memoRuns(JSON.stringify(["o", b.link, body, op]), () => runsOf(obstacleFinder(b.link, body, op))) });
  }
  const self: SelfClearClaim[] = [];
  if (input.clear && input.self) {
    for (const [x, y] of input.self) {
      const A = input.bodies.find((b) => b.link === x), B = input.bodies.find((b) => b.link === y);
      if (!A || !B) continue;
      const about = sharedHinge(input.chain, x, y);
      for (const [p, bodyA] of A.pieces.entries()) for (const [q, bodyB] of B.pieces.entries())
        self.push({ link: x, piece: p, other: y, opiece: q, runs: memoRuns(JSON.stringify(["s", x, bodyA, y, bodyB, about ?? null]), () => runsOf(selfFinder(x, bodyA, y, bodyB, about))), ...(about !== undefined ? { about } : {}) });
    }
  }

  let contact: ObstacleClaims["contact"] = null;
  // A contact found but not certified is named, so the checker reports it carried rather than reading a plain ok.
  let carried: CarriedContact | undefined;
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
    if (!contact && body && op) carried = { link: k.link, piece: k.piece, other: k.obstacle, opiece: k.opiece, self: false, at: [lo, hi] };
  }
  // A link-against-link contact: a vertex of one piece inside the other at every pose in the tiny segment, either way round.
  let selfContact: SelfContactClaim | undefined;
  const sk = input.selfContact;
  if (sk) {
    const A = input.bodies.find((b) => b.link === sk.link)?.pieces[sk.piece], B = input.bodies.find((b) => b.link === sk.other)?.pieces[sk.opiece];
    const lo = Math.min(sk.segment.from, sk.segment.to), hi = Math.max(sk.segment.from, sk.segment.to);
    const parent = input.segments.findIndex((s) => Math.min(s.from, s.to) <= lo && Math.max(s.from, s.to) >= hi);
    const about = sharedHinge(input.chain, sk.link, sk.other), sg = seg(sk.segment), pa = poseOfU(C, sg, sk.link), pb = poseOfU(C, sg, sk.other);
    if (A && B && parent >= 0) {
      const certs: ContactCert[] = [...A.map((_, i) => ({ kind: "body-vertex" as const, i })), ...B.map((_, j) => ({ kind: "obstacle-vertex" as const, j }))];
      const cert = certs.find((c) => about !== undefined ? hingeContactHolds(C, sg, sk.link, A, sk.other, B, about, c) : !!pa && !!pb && selfContactHolds(pa, A, pb, B, c));
      if (cert) selfContact = { segment: sg, parent, link: sk.link, piece: sk.piece, other: sk.other, opiece: sk.opiece, cert, ...(about !== undefined ? { about } : {}) };
    }
    if (!selfContact && A && B) carried = { link: sk.link, piece: sk.piece, other: sk.other, opiece: sk.opiece, self: true, at: [lo, hi] };
  }
  return { frame: input.frame, bodies: input.bodies, obstacles: input.obstacles, clear, contact, notCovered: input.notCovered,
    ...(input.clear && input.self ? { self: { pairs: input.self, clear: self } } : {}), ...(selfContact ? { selfContact } : {}),
    ...(carried ? { contactCarried: carried } : {}) };
}
