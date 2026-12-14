// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for a chain witness's obstacle claims (Moves proofs that travel).
 *
 * A chain witness's segments prove the motion; the `obstacles` block claims what that motion
 * meets. Everything is in the chain's plane coordinates (u, v along the plane, w out of it), in mm:
 *
 *  - `bodies`: each moving link's pieces as points in the link's own frame (lx, ly, w). A link at
 *    pose (x, y, φ) puts a point at (x + lx·cos φ − ly·sin φ, y + lx·sin φ + ly·cos φ, w).
 *  - `obstacles`: each obstacle's pieces as points (u, v, w), with `pad`: how far the true body may
 *    lie from those points (a body an earlier sequence step left behind; 0 for model geometry).
 *  - `clear`: per body piece and obstacle piece, runs of segments each with a separating axis
 *    n = (a, b, c). The claim: over every pose in the segment's enclosure, every body point lies
 *    strictly below every obstacle point along n, with room for the pad. A run may instead split one
 *    segment into a sub-run of certified segments (re-checked here with checkChainWitness, and each
 *    inside the parent segment's uniqueness box, so on the same branch), each with its own axis.
 *  - `contact`: a tiny certified segment and a witnessed overlap between one body piece and one
 *    obstacle piece, for every pose in it. Both pieces must be prisms along w (the checker tests
 *    this itself), their w ranges must overlap, and in plan one of: a body vertex strictly inside the
 *    obstacle's footprint hull, an obstacle vertex strictly inside the body's, or a body edge and an
 *    obstacle edge that cross properly. The checker computes the hulls itself; a float hull that is
 *    slightly off is still sound for "strictly left of every edge" (a point left of every edge of a
 *    closed chain of the set's points has winding ≥ 1, so lies in the set's hull).
 *  - `selfContact`: for a Blocked run whose first contact is link against link, the same for two moving
 *    pieces: a tiny certified segment on the witness's branch and a vertex of one piece strictly inside the
 *    other's footprint at every pose in it (selfContactHolds; across a hinge the two share, hingeContactHolds).
 *    The pair must be one the run checked (listed in `notCovered`); re-derived, it is no longer listed.
 *  - `notCovered`: what the motion was also checked against that these claims do not hold
 *    (self-contact pairs, flex envelopes). A re-check lists them as carried.
 *
 * Poses come from each segment's `u` (x, y, φ rad per moving link, in link order), which
 * checkChainWitness backs to within its SLACK (2^-40 relative); they are widened here by 2^-36.
 * Its own interval arithmetic: each result rounded to nearest, then stepped one float outward;
 * cos and sin widened by 2^-50 absolute (ECMA-262 bounds neither, real engines are within an ulp).
 * It imports nothing from the solver; from chain-witness.ts only its public verdict, checkChainWitness.
 */
import { checkChainWitness, type CheckerChain, type CheckerSegment } from "./chain-witness";

export type OIv = readonly [number, number];
export type OP3 = readonly [number, number, number];

export interface ObstacleClaimRun {
  /** Segments [first, last] of the witness (inclusive), all cleared by `axis`. */
  readonly segs?: readonly [number, number];
  readonly axis?: OP3;
  /** One witness segment split into a certified sub-run, one axis per sub-segment. */
  readonly split?: { readonly seg: number; readonly segments: readonly CheckerSegment[]; readonly axes: readonly OP3[] };
}
export interface ObstacleClearClaim { readonly link: string; readonly piece: number; readonly obstacle: string; readonly opiece: number; readonly runs: readonly ObstacleClaimRun[] }
export type ContactCert =
  | { readonly kind: "body-vertex"; readonly i: number }
  | { readonly kind: "obstacle-vertex"; readonly j: number }
  | { readonly kind: "edges-cross"; readonly a: readonly [number, number]; readonly b: readonly [number, number] };
export interface ObstacleContactClaim {
  readonly segment: CheckerSegment;
  /** The witness segment whose uniqueness box holds this one: the same branch. */
  readonly parent: number;
  readonly link: string; readonly piece: number; readonly obstacle: string; readonly opiece: number;
  readonly cert: ContactCert;
}
/** Link against link (self-contact), per piece pair: runs of segments with an axis separating the two moving pieces. */
export interface SelfClearClaim { readonly link: string; readonly piece: number; readonly other: string; readonly opiece: number; readonly runs: readonly ObstacleClaimRun[];
  /** A hinge the two links share: the axes are then in link's own frame about it (hingeAxisClears), else world axes (selfAxisClears). */
  readonly about?: string }
/** A Blocked run's link-against-link contact: as ObstacleContactClaim, with the other moving piece in place of an obstacle. */
export interface SelfContactClaim {
  readonly segment: CheckerSegment;
  readonly parent: number;
  readonly link: string; readonly piece: number; readonly other: string; readonly opiece: number;
  /** A vertex kind only: "body-vertex" i is link's vertex inside other's piece, "obstacle-vertex" j the reverse. */
  readonly cert: ContactCert;
  /** A hinge the two links share: the overlap is then read across it (hingeContactHolds). */
  readonly about?: string;
}
export interface ObstacleClaims {
  /** The chain's plane, so a receiving model's solids can be compared with the obstacles (world mm). */
  readonly frame: { readonly originMm: readonly [number, number, number]; readonly plane: "xy" | "xz" | "yz" };
  readonly bodies: readonly { readonly link: string; readonly pieces: readonly (readonly OP3[])[] }[];
  readonly obstacles: readonly { readonly id: string; readonly pieces: readonly { readonly points: readonly OP3[]; readonly pad: number }[] }[];
  readonly clear: readonly ObstacleClearClaim[];
  readonly contact: ObstacleContactClaim | null;
  readonly notCovered: readonly string[];
  /** Self-contact pairs the run checked, and per piece pair a separating axis between the two links over
   * every segment. Present on a Clear run that checked self-contact; a pair not cleared by these claims is
   * listed as not covered by the re-check. */
  readonly self?: { readonly pairs: readonly (readonly [string, string])[]; readonly clear: readonly SelfClearClaim[] };
  /** A Blocked run's first contact when it is link against link (present only then). */
  readonly selfContact?: SelfContactClaim;
  /** A Blocked run's first contact that no certificate re-derives (a padded or non-prism piece, say): named here, so the
   * checker reports it carried on the sender's word rather than a plain ok. Present only then. */
  readonly contactCarried?: CarriedContact;
}
/** The pieces and driver range of a contact the producer found but could not certify. `other` is a link when `self`, else an obstacle. */
export interface CarriedContact { readonly link: string; readonly piece: number; readonly other: string; readonly opiece: number; readonly self: boolean; readonly at: OIv }

export type ObstacleFault = "obstacle-input" | "obstacle-axis" | "obstacle-split" | "obstacle-contact" | "obstacle-branch";
export type ObstacleVerdict =
  | {
      readonly ok: true;
      /** Every body piece is cleared from every obstacle piece over every witness segment. */
      readonly clear: boolean;
      /** A contact re-derived from the witness: the driver range it holds over and the obstacle. */
      readonly contact: { readonly at: OIv; readonly obstacle: string } | null;
      readonly pairs: number;
      readonly notCovered: readonly string[];
      /** Self-contact pairs re-derived clear over every segment (present when the claims carry self-contact). */
      readonly selfCleared?: readonly string[];
      /** A link-against-link contact re-derived from the witness: the driver range it holds over and the two links. */
      readonly selfContact?: { readonly at: OIv; readonly links: readonly [string, string] };
      /** On a Blocked witness: "re-derived" when `contact` or `selfContact` was re-derived here, "carried" when the
       * witness names a contact no certificate backs (`carriedContact`): the overlap is then the sender's word. */
      readonly contactCheck?: "re-derived" | "carried";
      /** The contact carried, not re-derived (with contactCheck "carried"). */
      readonly carriedContact?: { readonly at: OIv; readonly with: string; readonly self: boolean };
    }
  | { readonly ok: false; readonly reason: ObstacleFault; readonly detail: string };

// --- the checker's own interval arithmetic --------------------------------------------------
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function up(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x; u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const down = (x: number) => -up(-x);
const iv = (lo: number, hi: number): OIv => [down(lo), up(hi)];
const P = (x: number): OIv => [x, x];
const add = (x: OIv, y: OIv) => iv(x[0] + y[0], x[1] + y[1]);
const sub = (x: OIv, y: OIv) => iv(x[0] - y[1], x[1] - y[0]);
function mul(x: OIv, y: OIv): OIv {
  const p = [x[0] * y[0], x[0] * y[1], x[1] * y[0], x[1] * y[1]];
  return iv(Math.min(...p), Math.max(...p));
}
const TRIG = 2 ** -50;
/** cos over [a, b]: endpoint values widened, and ±1 wherever a critical point could lie. */
function cosO(t: OIv): OIv {
  const [a, b] = t;
  // Past 2^40 rad say [−1, 1]: beyond 2^53·π the k loop below could not step, and spun forever.
  if (!(b - a < 6) || !(Math.abs(a) <= 2 ** 40 && Math.abs(b) <= 2 ** 40)) return [-1, 1];
  let lo = Math.min(Math.cos(a), Math.cos(b)) - TRIG, hi = Math.max(Math.cos(a), Math.cos(b)) + TRIG;
  // Critical points kπ; test k over a range widened past float error in π.
  for (let k = Math.floor(a / Math.PI) - 1; k <= Math.ceil(b / Math.PI) + 1; k++) {
    const c = k * Math.PI, e = 1e-12 * Math.max(1, Math.abs(c));
    if (c + e >= a && c - e <= b) { if (k % 2 === 0) hi = 1; else lo = -1; }
  }
  return [Math.max(-1, lo), Math.min(1, hi)];
}
const sinO = (t: OIv): OIv => cosO(sub(t, iv(Math.PI / 2, Math.PI / 2)));
/** The checker's own cos and sin, for tests. */
export const checkerTrig = { cos: cosO, sin: sinO };
const widen = (x: OIv): OIv => { const w = 2 ** -36 * Math.max(1, Math.abs(x[0]), Math.abs(x[1])); return [x[0] - w, x[1] + w]; };

// --- poses ------------------------------------------------------------------------------------
export interface OPose { readonly x: OIv; readonly y: OIv; readonly c: OIv; readonly s: OIv }
/** A moving link's pose over a segment, from its `u` (x, y, φ rad), widened past the chain checker's SLACK. */
export function poseOfU(ch: CheckerChain, seg: { readonly u: readonly OIv[] }, link: string): OPose | null {
  const k = ch.links.filter((l) => l.id !== ch.ground).findIndex((l) => l.id === link);
  if (k < 0) return null;
  const x = seg.u[3 * k], y = seg.u[3 * k + 1], f = seg.u[3 * k + 2];
  if (!x || !y || !f) return null;
  const phi = widen(f);
  return { x: widen(x), y: widen(y), c: cosO(phi), s: sinO(phi) };
}
/** A link-frame point (lx, ly) at a pose, as plane (u, v) intervals. */
function placed(p: OPose, lx: number, ly: number): [OIv, OIv] {
  const X = P(lx), Y = P(ly);
  return [add(p.x, sub(mul(p.c, X), mul(p.s, Y))), add(p.y, add(mul(p.s, X), mul(p.c, Y)))];
}
const finite3 = (q: unknown): q is OP3 => Array.isArray(q) && q.length === 3 && q.every(Number.isFinite);

/**
 * Does the axis separate the body piece (at every pose in `pose`) from the obstacle piece?
 * Every body point's n-projection must lie strictly below every obstacle point's, less the pad (|n|₁ bounds |n|).
 */
export function axisClears(pose: OPose, body: readonly OP3[], obstacle: { readonly points: readonly OP3[]; readonly pad: number }, n: OP3): boolean {
  if (!finite3(n) || !(n[0] !== 0 || n[1] !== 0 || n[2] !== 0)) return false;
  const [a, b, c] = n.map(P) as [OIv, OIv, OIv];
  let hiA = -Infinity, loB = Infinity;
  for (const [lx, ly, w] of body) {
    const [pu, pv] = placed(pose, lx, ly);
    hiA = Math.max(hiA, add(add(mul(a, pu), mul(b, pv)), mul(c, P(w)))[1]);
  }
  for (const [u, v, w] of obstacle.points) loB = Math.min(loB, add(add(mul(a, P(u)), mul(b, P(v))), mul(c, P(w)))[0]);
  const padB = mul(P(obstacle.pad), add(add(P(Math.abs(n[0])), P(Math.abs(n[1]))), P(Math.abs(n[2]))))[1];
  return hiA < sub([loB, loB], [padB, padB])[0];
}

/**
 * Does the axis separate two moving pieces: link A's (at every pose in poseA) below link B's (at every pose
 * in poseB)? Both read from the same segment, so their enclosures hold together at every driver value in it.
 */
export function selfAxisClears(poseA: OPose, bodyA: readonly OP3[], poseB: OPose, bodyB: readonly OP3[], n: OP3): boolean {
  if (!finite3(n) || !(n[0] !== 0 || n[1] !== 0 || n[2] !== 0)) return false;
  const [a, b, c] = n.map(P) as [OIv, OIv, OIv];
  const proj = (pose: OPose, q: OP3) => { const [pu, pv] = placed(pose, q[0], q[1]); return add(add(mul(a, pu), mul(b, pv)), mul(c, P(q[2]))); };
  let hiA = -Infinity, loB = Infinity;
  for (const q of bodyA) hiA = Math.max(hiA, proj(poseA, q)[1]);
  for (const q of bodyB) loB = Math.min(loB, proj(poseB, q)[0]);
  return hiA < loB;
}

/** Where a segment or a paving cell lies in driver space: a segment's from/to (θ, or t with several drivers), a cell's t box. */
export interface DriverSpan { readonly u: readonly OIv[]; readonly from?: number; readonly to?: number; readonly t?: readonly OIv[] }
/**
 * The turn ψ = φ(other) − φ(link) across a hinge they share, in radians, over a segment or cell: from the two
 * links' angles in u, narrowed by the driver row when the hinge is driven (its value is then the driven one,
 * exactly, at every root). Null when the joint is not an R joint between the two moving links.
 */
export function hingeTurn(ch: CheckerChain, span: DriverSpan, link: string, other: string, joint: string): OIv | null {
  const j = ch.joints.find((x) => x.id === joint);
  if (!j || j.kind !== "R" || !((j.a === link && j.b === other) || (j.a === other && j.b === link))) return null;
  const moving = ch.links.filter((l) => l.id !== ch.ground);
  const phi = (id: string) => { const k = moving.findIndex((l) => l.id === id), f = k < 0 ? undefined : span.u[3 * k + 2]; return f ? widen(f) : null; };
  const fl = phi(link), fo = phi(other);
  if (!fl || !fo) return null;
  let psi = sub(fo, fl);
  // Driven: φb − φa = the driven value (radians). θ in degrees for one hinge driver; from + t·(to − from) for several.
  const RADI: OIv = [down(Math.PI / 180), up(Math.PI / 180)];
  let goal: OIv | null = null;
  const k = ch.drivers?.findIndex((d) => d.joint === joint) ?? -1, dv = k >= 0 ? ch.drivers![k] : undefined;
  if (dv) {
    const t = span.t ? span.t[k] : span.from !== undefined && span.to !== undefined ? iv(Math.min(span.from, span.to), Math.max(span.from, span.to)) : undefined;
    if (t) goal = mul(add(P(dv.from), mul(t, sub(P(dv.to), P(dv.from)))), RADI);
  } else if (!ch.drivers && ch.driver === joint && span.from !== undefined && span.to !== undefined) goal = mul(iv(Math.min(span.from, span.to), Math.max(span.from, span.to)), RADI);
  if (goal) {
    const g = j.a === link ? goal : sub(P(0), goal), lo = Math.max(psi[0], g[0]), hi = Math.min(psi[1], g[1]);
    if (!(lo <= hi)) return null;
    psi = [lo, hi];
  }
  return psi;
}
/**
 * Does the axis m, in link's own frame, separate link's piece from other's across the hinge they share, at
 * every pose in the span? The hinge's world point J is the same for both (it is a joint), so with n = R(φ)m in
 * the world, n·p = n·J + m·(q − at) for link's points and n·J + m·R(ψ)(q' − at') for other's: J cancels and only
 * the turn ψ across the hinge is read (hingeTurn), not the two links' world poses.
 */
export function hingeAxisClears(ch: CheckerChain, span: DriverSpan, link: string, bodyA: readonly OP3[], other: string, bodyB: readonly OP3[], joint: string, m: OP3): boolean {
  if (!finite3(m) || !(m[0] !== 0 || m[1] !== 0 || m[2] !== 0)) return false;
  const j = ch.joints.find((x) => x.id === joint), psi = hingeTurn(ch, span, link, other, joint);
  if (!j || j.kind !== "R" || !psi) return false;
  const atA = j.a === link ? j.at.a : j.at.b, atB = j.a === link ? j.at.b : j.at.a;
  const c = cosO(psi), sn = sinO(psi), [ma, mb, mc] = m.map(P) as [OIv, OIv, OIv];
  let hiA = -Infinity, loB = Infinity;
  for (const [x, y, w] of bodyA) hiA = Math.max(hiA, add(add(mul(ma, sub(P(x), P(atA[0]))), mul(mb, sub(P(y), P(atA[1])))), mul(mc, P(w)))[1]);
  for (const [x, y, w] of bodyB) {
    const dx = sub(P(x), P(atB[0])), dy = sub(P(y), P(atB[1]));
    const rx = sub(mul(c, dx), mul(sn, dy)), ry = add(mul(sn, dx), mul(c, dy));
    loB = Math.min(loB, add(add(mul(ma, rx), mul(mb, ry)), mul(mc, P(w)))[0]);
  }
  return hiA < loB;
}

/**
 * A vertex of one piece strictly inside the other's footprint across the hinge they share, at every turn ψ in
 * the span (both prisms along w, w ranges overlapping): "body-vertex" i, link's vertex mapped into other's frame
 * (at' + R(−ψ)(q − at)); "obstacle-vertex" j, other's vertex into link's frame (at + R(ψ)(q' − at')).
 */
export function hingeContactHolds(ch: CheckerChain, span: DriverSpan, link: string, bodyA: readonly OP3[], other: string, bodyB: readonly OP3[], joint: string, cert: ContactCert): boolean {
  const A = prism(bodyA), B = prism(bodyB), j = ch.joints.find((x) => x.id === joint), psi = hingeTurn(ch, span, link, other, joint);
  if (!A || !B || !j || j.kind !== "R" || !psi || !(Math.max(A.w[0], B.w[0]) < Math.min(A.w[1], B.w[1]))) return false;
  const atA = j.a === link ? j.at.a : j.at.b, atB = j.a === link ? j.at.b : j.at.a;
  const turn = (q: OP3, from: readonly [number, number], to: readonly [number, number], angle: OIv): [OIv, OIv] => {
    const c = cosO(angle), sn = sinO(angle), dx = sub(P(q[0]), P(from[0])), dy = sub(P(q[1]), P(from[1]));
    return [add(P(to[0]), sub(mul(c, dx), mul(sn, dy))), add(P(to[1]), add(mul(sn, dx), mul(c, dy)))];
  };
  if (cert.kind === "body-vertex") { const q = bodyA[cert.i]; return !!q && strictlyIn(hull(B.foot), turn(q, atA, atB, sub(P(0), psi))); }
  if (cert.kind === "obstacle-vertex") { const q = bodyB[cert.j]; return !!q && strictlyIn(hull(A.foot), turn(q, atB, atA, psi)); }
  return false;
}

/**
 * Does a vertex of one moving piece lie strictly inside the other's footprint at every pose (both prisms
 * along w, their w ranges overlapping)? "body-vertex" i: A's vertex in B; "obstacle-vertex" j: B's vertex in A.
 */
export function selfContactHolds(poseA: OPose, bodyA: readonly OP3[], poseB: OPose, bodyB: readonly OP3[], cert: ContactCert): boolean {
  const A = prism(bodyA), B = prism(bodyB);
  if (!A || !B || !(Math.max(A.w[0], B.w[0]) < Math.min(A.w[1], B.w[1]))) return false;
  const into = (pose: OPose, p: readonly [OIv, OIv]): [OIv, OIv] => {
    const du = sub(p[0], pose.x), dv = sub(p[1], pose.y);
    return [add(mul(pose.c, du), mul(pose.s, dv)), sub(mul(pose.c, dv), mul(pose.s, du))];
  };
  if (cert.kind === "body-vertex") { const q = bodyA[cert.i]; return !!q && strictlyIn(hull(B.foot), into(poseB, placed(poseA, q[0], q[1]))); }
  if (cert.kind === "obstacle-vertex") { const q = bodyB[cert.j]; return !!q && strictlyIn(hull(A.foot), into(poseA, placed(poseB, q[0], q[1]))); }
  return false;
}

/** A footprint's prism split: the w range and the (u, v) points, or null when the points aren't a prism along w. */
function prism(points: readonly OP3[]): { w: [number, number]; foot: [number, number][] } | null {
  const ws = [...new Set(points.map((p) => p[2]))].sort((x, y) => x - y);
  if (ws.length !== 2) return null;
  const at = (w: number) => [...new Set(points.filter((p) => p[2] === w).map((p) => `${p[0]},${p[1]}`))].sort();
  const lo = at(ws[0]!), hi = at(ws[1]!);
  if (lo.length !== hi.length || lo.some((k, i) => k !== hi[i])) return null;
  return { w: [ws[0]!, ws[1]!], foot: lo.map((k) => k.split(",").map(Number) as [number, number]) };
}
/** Andrew's monotone chain, counter-clockwise; float, which is sound for the strict test below. */
function hull(pts: readonly [number, number][]): [number, number][] {
  const s = [...pts].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o: readonly number[], a: readonly number[], b: readonly number[]) => (a[0]! - o[0]!) * (b[1]! - o[1]!) - (a[1]! - o[1]!) * (b[0]! - o[0]!);
  const half = (list: [number, number][]) => {
    const h: [number, number][] = [];
    for (const p of list) { while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, p) <= 0) h.pop(); h.push(p); }
    return h.slice(0, -1);
  };
  return [...half(s), ...half([...s].reverse())];
}
/** (b − a) × (p − a), all as intervals. */
const orient = (a: readonly [OIv, OIv], b: readonly [OIv, OIv], p: readonly [OIv, OIv]) =>
  sub(mul(sub(b[0], a[0]), sub(p[1], a[1])), mul(sub(b[1], a[1]), sub(p[0], a[0])));
const exact2 = (q: readonly [number, number]): [OIv, OIv] => [P(q[0]), P(q[1])];
/** Strictly left of every edge of the hull: inside it. */
function strictlyIn(h: readonly [number, number][], p: readonly [OIv, OIv]): boolean {
  if (h.length < 3) return false;
  return h.every((q, i) => orient(exact2(q), exact2(h[(i + 1) % h.length]!), p)[0] > 0);
}
const strictSign = (x: OIv) => (x[0] > 0 ? 1 : x[1] < 0 ? -1 : 0);

/** Does the certificate witness an overlap of the body piece (at every pose) and the obstacle piece? */
export function contactHolds(pose: OPose, body: readonly OP3[], obstacle: { readonly points: readonly OP3[]; readonly pad: number }, cert: ContactCert): boolean {
  if (obstacle.pad !== 0) return false;
  const A = prism(body), B = prism(obstacle.points);
  if (!A || !B || !(Math.max(A.w[0], B.w[0]) < Math.min(A.w[1], B.w[1]))) return false;
  if (cert.kind === "body-vertex") {
    const q = body[cert.i];
    return !!q && strictlyIn(hull(B.foot), placed(pose, q[0], q[1]));
  }
  if (cert.kind === "obstacle-vertex") {
    const q = obstacle.points[cert.j];
    if (!q) return false;
    // Into the link frame: R(−φ)(q − (x, y)).
    const du = sub(P(q[0]), pose.x), dv = sub(P(q[1]), pose.y);
    return strictlyIn(hull(A.foot), [add(mul(pose.c, du), mul(pose.s, dv)), sub(mul(pose.c, dv), mul(pose.s, du))]);
  }
  const a1 = body[cert.a[0]], a2 = body[cert.a[1]], b1 = obstacle.points[cert.b[0]], b2 = obstacle.points[cert.b[1]];
  if (!a1 || !a2 || !b1 || !b2) return false;
  const A1 = placed(pose, a1[0], a1[1]), A2 = placed(pose, a2[0], a2[1]), B1 = exact2([b1[0], b1[1]]), B2 = exact2([b2[0], b2[1]]);
  const s1 = strictSign(orient(B1, B2, A1)), s2 = strictSign(orient(B1, B2, A2)), s3 = strictSign(orient(A1, A2, B1)), s4 = strictSign(orient(A1, A2, B2));
  return s1 * s2 === -1 && s3 * s4 === -1;
}

/** A sub-run or a contact segment lies on the witness's branch: its enclosure strictly inside the parent's uniqueness box. */
const inBox = (seg: CheckerSegment, parent: CheckerSegment) =>
  seg.u.length === parent.box.length && seg.u.every((x, i) => { const w = widen(x); return w[0] > parent.box[i]![0] && w[1] < parent.box[i]![1]; });
const within = (seg: { readonly from: number; readonly to: number }, parent: { readonly from: number; readonly to: number }) =>
  Math.min(seg.from, seg.to) >= Math.min(parent.from, parent.to) && Math.max(seg.from, seg.to) <= Math.max(parent.from, parent.to);

/** The bodies and obstacles of a claims block are well formed. */
function scene(claims: Pick<ObstacleClaims, "bodies" | "obstacles" | "notCovered"> | null | undefined): boolean {
  return !!claims && Array.isArray(claims.bodies) && Array.isArray(claims.obstacles) && Array.isArray(claims.notCovered)
    && claims.bodies.every((b) => typeof b?.link === "string" && Array.isArray(b.pieces) && b.pieces.every((p: unknown) => Array.isArray(p) && p.length > 0 && p.every(finite3)))
    && claims.obstacles.every((o) => typeof o?.id === "string" && Array.isArray(o.pieces) && o.pieces.every((p: { points?: unknown; pad?: unknown } | undefined) => Array.isArray(p?.points) && p.points.length > 0 && p.points.every(finite3) && typeof p.pad === "number" && Number.isFinite(p.pad) && p.pad >= 0));
}

/**
 * Re-derive a chain witness's obstacle claims. Call it only on segments checkChainWitness has
 * accepted: the poses read from them are backed by that checker. A false claim is a fault; a
 * missing one only leaves `clear` false (nothing claimed, nothing re-derived).
 */
export function checkObstacleClaims(ch: CheckerChain, segments: readonly CheckerSegment[], claims: ObstacleClaims): ObstacleVerdict {
  const fail = (reason: ObstacleFault, detail: string): ObstacleVerdict => ({ ok: false, reason, detail });
  if (!scene(claims) || !Array.isArray(claims.clear)) return fail("obstacle-input", "claims are malformed");
  const bodyOf = (link: string, piece: number) => claims.bodies.find((b) => b.link === link)?.pieces[piece];
  const obstacleOf = (id: string, piece: number) => claims.obstacles.find((o) => o.id === id)?.pieces[piece];
  const n = segments.length;
  const covered = new Map<string, boolean[]>();
  /** Re-check one claim's runs with `clears` (a pose test per segment), marking the segments it covers. */
  const runsHold = (k: number, label: string, what: string, runs: readonly ObstacleClaimRun[], segs: boolean[], clears: (s: CheckerSegment, n: OP3) => boolean): ObstacleVerdict | null => {
    for (const run of runs) {
      if (run?.split) {
        const { seg: i, segments: sub, axes } = run.split, parent = segments[i];
        if (!parent || !Array.isArray(sub) || !Array.isArray(axes) || sub.length !== axes.length || sub.length === 0) return fail("obstacle-input", `${what} ${k}: split`);
        const v = checkChainWitness(ch, { from: parent.from, to: parent.to }, sub);
        if (!v.ok || v.to !== parent.to) return fail("obstacle-split", `${what} ${k}: the split of segment ${i} is not a certified run over it`);
        for (const [m, sg] of sub.entries()) {
          if (!inBox(sg, parent)) return fail("obstacle-branch", `${what} ${k}: split segment ${m} of ${i} leaves the parent's box`);
          if (!clears(sg, axes[m]!)) return fail("obstacle-axis", `${label}: split segment ${m} of ${i}`);
        }
        segs[i] = true;
        continue;
      }
      const [i0, i1] = run?.segs ?? [-1, -1];
      if (!Number.isInteger(i0) || !Number.isInteger(i1) || i0 < 0 || i1 >= n || i0 > i1) return fail("obstacle-input", `${what} ${k}: segment range`);
      for (let i = i0; i <= i1; i++) {
        if (!clears(segments[i]!, run.axis!)) return fail("obstacle-axis", `${label}: segment ${i}`);
        segs[i] = true;
      }
    }
    return null;
  };
  for (const [k, cl] of claims.clear.entries()) {
    const body = bodyOf(cl?.link, cl?.piece), obstacle = obstacleOf(cl?.obstacle, cl?.opiece);
    if (!body || !obstacle || !Array.isArray(cl.runs)) return fail("obstacle-input", `clear claim ${k} names no body or obstacle piece`);
    const key = `${cl.link}\u0000${cl.piece}\u0000${cl.obstacle}\u0000${cl.opiece}`;
    const segs = covered.get(key) ?? Array<boolean>(n).fill(false);
    covered.set(key, segs);
    const bad = runsHold(k, `${cl.link}#${cl.piece} / ${cl.obstacle}#${cl.opiece}`, "clear claim", cl.runs, segs, (sg, axis) => {
      const pose = poseOfU(ch, sg, cl.link);
      return !!pose && axisClears(pose, body, obstacle, axis);
    });
    if (bad) return bad;
  }
  // Self-contact: link against link, both posed from the same segment.
  const selfCleared: string[] = [], selfOpen: string[] = [];
  if (claims.self !== undefined) {
    const sf = claims.self;
    if (!sf || !Array.isArray(sf.pairs) || !Array.isArray(sf.clear) || !sf.pairs.every((q) => Array.isArray(q) && q.length === 2 && q.every((x) => typeof x === "string") && q[0] !== q[1]))
      return fail("obstacle-input", "self-contact claims are malformed");
    const selfCovered = new Map<string, boolean[]>();
    for (const [k, cl] of sf.clear.entries()) {
      const a = bodyOf(cl?.link, cl?.piece), b = bodyOf(cl?.other, cl?.opiece);
      if (!a || !b || cl.link === cl.other || !Array.isArray(cl.runs)) return fail("obstacle-input", `self claim ${k} names no two body pieces`);
      const key = `${cl.link}\u0000${cl.piece}\u0000${cl.other}\u0000${cl.opiece}`;
      const segs = selfCovered.get(key) ?? Array<boolean>(n).fill(false);
      selfCovered.set(key, segs);
      const bad = runsHold(k, `${cl.link}#${cl.piece} / ${cl.other}#${cl.opiece}`, "self claim", cl.runs, segs, (sg, axis) => {
        if (cl.about !== undefined) return hingeAxisClears(ch, sg, cl.link, a, cl.other, b, cl.about, axis);
        const pa = poseOfU(ch, sg, cl.link), pb = poseOfU(ch, sg, cl.other);
        return !!pa && !!pb && selfAxisClears(pa, a, pb, b, axis);
      });
      if (bad) return bad;
    }
    for (const [x, y] of sf.pairs) {
      const A = claims.bodies.find((q) => q.link === x), B = claims.bodies.find((q) => q.link === y);
      const done = n > 0 && !!A && !!B && A.pieces.every((_, p) => B.pieces.every((__, q) =>
        (selfCovered.get(`${x}\u0000${p}\u0000${y}\u0000${q}`)?.every(Boolean) ?? false) || (selfCovered.get(`${y}\u0000${q}\u0000${x}\u0000${p}`)?.every(Boolean) ?? false)));
      (done ? selfCleared : selfOpen).push(`self-contact:${x}/${y}`);
    }
  }
  // Clear: every body piece against every obstacle piece over every segment.
  let pairs = 0, clear = n > 0;
  for (const b of claims.bodies) for (const [p] of b.pieces.entries()) for (const o of claims.obstacles) for (const [q] of o.pieces.entries()) {
    pairs++;
    if (!(covered.get(`${b.link}\u0000${p}\u0000${o.id}\u0000${q}`)?.every(Boolean) ?? false)) clear = false;
  }
  let contact: { at: OIv; obstacle: string } | null = null;
  const c = claims.contact;
  if (c) {
    const parent = segments[c.parent], body = bodyOf(c.link, c.piece), obstacle = obstacleOf(c.obstacle, c.opiece);
    if (!parent || !body || !obstacle || !c.segment || !c.cert) return fail("obstacle-input", "contact claim names no segment, body or obstacle piece");
    const v = checkChainWitness(ch, { from: c.segment.from, to: c.segment.to }, [c.segment]);
    if (!v.ok) return fail("obstacle-contact", `the contact's segment does not certify (${v.reason})`);
    if (!within(c.segment, parent) || !inBox(c.segment, parent)) return fail("obstacle-branch", "the contact's segment is not on the witness's branch");
    const pose = poseOfU(ch, c.segment, c.link);
    if (!pose || !contactHolds(pose, body, obstacle, c.cert)) return fail("obstacle-contact", `${c.link}#${c.piece} / ${c.obstacle}#${c.opiece}: no overlap re-derived`);
    contact = { at: [Math.min(c.segment.from, c.segment.to), Math.max(c.segment.from, c.segment.to)], obstacle: c.obstacle };
  }
  let selfContact: { at: OIv; links: [string, string] } | null = null;
  const sc = claims.selfContact;
  if (sc !== undefined) {
    const parent = sc && segments[sc.parent], a = sc && bodyOf(sc.link, sc.piece), b = sc && bodyOf(sc.other, sc.opiece);
    if (!sc || !parent || !a || !b || sc.link === sc.other || !sc.segment || !sc.cert || (sc.cert.kind !== "body-vertex" && sc.cert.kind !== "obstacle-vertex"))
      return fail("obstacle-input", "self-contact claim names no segment or two body pieces");
    if (!claims.notCovered.includes(`self-contact:${sc.link}/${sc.other}`) && !claims.notCovered.includes(`self-contact:${sc.other}/${sc.link}`))
      return fail("obstacle-input", `self-contact claim names ${sc.link}/${sc.other}, a pair the run did not check`);
    const v = checkChainWitness(ch, { from: sc.segment.from, to: sc.segment.to }, [sc.segment]);
    if (!v.ok) return fail("obstacle-contact", `the self-contact's segment does not certify (${v.reason})`);
    if (!within(sc.segment, parent) || !inBox(sc.segment, parent)) return fail("obstacle-branch", "the self-contact's segment is not on the witness's branch");
    const pa = poseOfU(ch, sc.segment, sc.link), pb = poseOfU(ch, sc.segment, sc.other);
    const holds = sc.about !== undefined ? hingeContactHolds(ch, sc.segment, sc.link, a, sc.other, b, sc.about, sc.cert) : !!pa && !!pb && selfContactHolds(pa, a, pb, b, sc.cert);
    if (!holds) return fail("obstacle-contact", `${sc.link}#${sc.piece} / ${sc.other}#${sc.opiece}: no overlap re-derived`);
    selfContact = { at: [Math.min(sc.segment.from, sc.segment.to), Math.max(sc.segment.from, sc.segment.to)], links: [sc.link, sc.other] };
  }
  // A contact named but not certified: well formed, the only contact, and reported carried.
  let carriedContact: { at: OIv; with: string; self: boolean } | null = null;
  const cc = claims.contactCarried;
  if (cc !== undefined) {
    const named = cc && typeof cc.link === "string" && typeof cc.other === "string" && typeof cc.self === "boolean" && Number.isInteger(cc.piece) && Number.isInteger(cc.opiece);
    const at = cc?.at;
    if (!named || !Array.isArray(at) || at.length !== 2 || !at.every(Number.isFinite) || !(at[0] <= at[1]) || (cc.self ? !bodyOf(cc.other, cc.opiece) : !obstacleOf(cc.other, cc.opiece)) || !bodyOf(cc.link, cc.piece))
      return fail("obstacle-input", "the carried contact names no driver range or pieces");
    if (contact || selfContact) return fail("obstacle-input", "a carried contact beside a re-derived one");
    carriedContact = { at: [at[0], at[1]], with: cc.other, self: cc.self };
  }
  const derived = selfContact ? [`self-contact:${selfContact.links[0]}/${selfContact.links[1]}`, `self-contact:${selfContact.links[1]}/${selfContact.links[0]}`] : [];
  return { ok: true, clear, contact, pairs, notCovered: [...claims.notCovered.filter((x) => !derived.includes(x)), ...selfOpen], ...(claims.self !== undefined ? { selfCleared } : {}),
    ...(selfContact ? { selfContact } : {}),
    ...(contact || selfContact ? { contactCheck: "re-derived" as const } : carriedContact ? { contactCheck: "carried" as const, carriedContact } : {}) };
}

// --- a paving's cells (checks.move kind "pave") ------------------------------------------------
/** One axis of a clear cell: it separates this body piece from this obstacle piece at every pose in the cell. */
export interface PaveAxisClaim { readonly link: string; readonly piece: number; readonly obstacle: string; readonly opiece: number; readonly axis: OP3 }
/** What one cell of a paving claims: every body piece cleared from every obstacle piece, a witnessed overlap, or nothing. */
/** One self-contact axis of a clear cell: it separates link's piece from other's piece at every pose in the cell. */
export interface PaveSelfAxisClaim { readonly link: string; readonly piece: number; readonly other: string; readonly opiece: number; readonly axis: OP3;
  /** As SelfClearClaim.about. */
  readonly about?: string }
export type PaveCellClaim =
  | { readonly verdict: "clear"; readonly axes: readonly PaveAxisClaim[]; readonly self?: readonly PaveSelfAxisClaim[] }
  | { readonly verdict: "blocked"; readonly link: string; readonly piece: number; readonly obstacle: string; readonly opiece: number; readonly cert: ContactCert }
  /** Self-contact: a vertex of link's piece inside other's piece, or the reverse (ContactCert vertex kinds only), about their shared hinge when `about`. */
  | { readonly verdict: "blocked"; readonly link: string; readonly piece: number; readonly other: string; readonly opiece: number; readonly cert: ContactCert; readonly about?: string }
  | { readonly verdict: "not_proven" };
/** A paving witness's obstacle claims: the scene as in ObstacleClaims, and one claim per cell (in the witness's cell order). */
export interface PaveObstacleClaims {
  readonly frame: ObstacleClaims["frame"];
  readonly bodies: ObstacleClaims["bodies"];
  readonly obstacles: ObstacleClaims["obstacles"];
  readonly cells: readonly PaveCellClaim[];
  readonly notCovered: readonly string[];
  /** Link pairs that must not meet (self-contact): a clear cell then also names an axis per piece pair. */
  readonly selfPairs?: readonly (readonly [string, string])[];
}
/** A paving cell as the checker reads it: certified cells carry the pose enclosure u over the whole cell. */
export type PaveClaimCell = { readonly state: "certified"; readonly u: readonly OIv[]; readonly t: readonly OIv[] } | { readonly state: "not-proven" };
export type PaveClaimsVerdict =
  | {
      readonly ok: true;
      /** Per cell, what the claims re-derive. */
      readonly cells: readonly ("clear" | "blocked" | "not_proven")[];
      readonly clear: number; readonly blocked: number; readonly notProven: number;
      /** Every cell is certified and cleared from every obstacle: every pose in the box is clear (of what the claims list). */
      readonly everyPoseClear: boolean;
      readonly pairs: number;
      /** Self-contact piece pairs every clear cell clears too. */
      readonly selfPairs: number;
      readonly notCovered: readonly string[];
    }
  | { readonly ok: false; readonly reason: ObstacleFault; readonly detail: string; readonly cell: number };

/**
 * Re-derive a paving's per-cell obstacle claims. Call it only on cells checkChainPaving has accepted:
 * each certified cell's u then holds every pose over the whole cell. A clear cell must name an axis for
 * every body piece against every obstacle piece, and every axis it names must separate; a blocked cell
 * must re-derive its overlap (exact prisms, as for a chain's contact) at every pose in the cell. A cell
 * that claims more than it shows is a fault; "not_proven" claims nothing.
 */
export function checkPaveClaims(ch: CheckerChain, cells: readonly PaveClaimCell[], claims: PaveObstacleClaims): PaveClaimsVerdict {
  const fail = (reason: ObstacleFault, detail: string, cell = -1): PaveClaimsVerdict => ({ ok: false, reason, detail, cell });
  if (!scene(claims) || !Array.isArray(claims.cells) || claims.cells.length !== cells.length) return fail("obstacle-input", "claims are malformed or not one per cell");
  const selfPairs = claims.selfPairs ?? [];
  if (!Array.isArray(selfPairs) || !selfPairs.every((q) => Array.isArray(q) && q.length === 2 && q[0] !== q[1] && q.every((x) => claims.bodies.some((b) => b.link === x))))
    return fail("obstacle-input", "self pairs are malformed or name a link with no body");
  const selfNeeded: { a: string; p: number; b: string; q: number }[] = [];
  for (const [a, b] of selfPairs) {
    const A = claims.bodies.find((x) => x.link === a)!, B = claims.bodies.find((x) => x.link === b)!;
    for (const [p] of A.pieces.entries()) for (const [q] of B.pieces.entries()) selfNeeded.push({ a, p, b, q });
  }
  const bodyOf = (link: string, piece: number) => claims.bodies.find((b) => b.link === link)?.pieces[piece];
  const obstacleOf = (id: string, piece: number) => claims.obstacles.find((o) => o.id === id)?.pieces[piece];
  const pairs: { link: string; p: number; id: string; q: number }[] = [];
  for (const b of claims.bodies) for (const [p] of b.pieces.entries()) for (const o of claims.obstacles) for (const [q] of o.pieces.entries()) pairs.push({ link: b.link, p, id: o.id, q });
  const out: ("clear" | "blocked" | "not_proven")[] = [];
  for (const [i, claim] of claims.cells.entries()) {
    const cell = cells[i]!;
    if (!claim || claim.verdict === "not_proven") { out.push("not_proven"); continue; }
    if (cell.state !== "certified") return fail("obstacle-input", `cell ${i} is not certified but claims ${String(claim.verdict)}`, i);
    if (claim.verdict === "clear") {
      if (!Array.isArray(claim.axes)) return fail("obstacle-input", `cell ${i}: axes`, i);
      const done = new Set<string>();
      for (const a of claim.axes) {
        const body = bodyOf(a?.link, a?.piece), obstacle = obstacleOf(a?.obstacle, a?.opiece), pose = body && poseOfU(ch, cell, a.link);
        if (!body || !obstacle) return fail("obstacle-input", `cell ${i}: an axis names no body or obstacle piece`, i);
        if (!pose || !axisClears(pose, body, obstacle, a.axis)) return fail("obstacle-axis", `cell ${i}: ${a.link}#${a.piece} / ${a.obstacle}#${a.opiece}`, i);
        done.add(`${a.link}\u0000${a.piece}\u0000${a.obstacle}\u0000${a.opiece}`);
      }
      const missing = pairs.find((x) => !done.has(`${x.link}\u0000${x.p}\u0000${x.id}\u0000${x.q}`));
      if (missing) return fail("obstacle-input", `cell ${i} claims clear with no axis for ${missing.link}#${missing.p} / ${missing.id}#${missing.q}`, i);
      const selfDone = new Set<string>();
      for (const a of claim.self ?? []) {
        const A = bodyOf(a?.link, a?.piece), B = bodyOf(a?.other, a?.opiece);
        if (!A || !B || a.link === a.other) return fail("obstacle-input", `cell ${i}: a self axis names no two body pieces`, i);
        const pa = poseOfU(ch, cell, a.link), pb = poseOfU(ch, cell, a.other);
        const holds = a.about !== undefined ? hingeAxisClears(ch, { u: cell.u, t: cell.t }, a.link, A, a.other, B, a.about, a.axis) : !!pa && !!pb && selfAxisClears(pa, A, pb, B, a.axis);
        if (!holds) return fail("obstacle-axis", `cell ${i}: ${a.link}#${a.piece} / ${a.other}#${a.opiece}`, i);
        selfDone.add(`${a.link}\u0000${a.piece}\u0000${a.other}\u0000${a.opiece}`).add(`${a.other}\u0000${a.opiece}\u0000${a.link}\u0000${a.piece}`);
      }
      const selfMissing = selfNeeded.find((x) => !selfDone.has(`${x.a}\u0000${x.p}\u0000${x.b}\u0000${x.q}`));
      if (selfMissing) return fail("obstacle-input", `cell ${i} claims clear with no axis for ${selfMissing.a}#${selfMissing.p} / ${selfMissing.b}#${selfMissing.q}`, i);
      out.push("clear");
      continue;
    }
    if (claim.verdict === "blocked" && "other" in claim) {
      const A = bodyOf(claim.link, claim.piece), B = bodyOf(claim.other, claim.opiece);
      if (!A || !B || !claim.cert || !selfPairs.some(([x, y]) => (x === claim.link && y === claim.other) || (y === claim.link && x === claim.other)))
        return fail("obstacle-input", `cell ${i}: the self-contact names no checked pair`, i);
      const pa = poseOfU(ch, cell, claim.link), pb = poseOfU(ch, cell, claim.other);
      const holds = claim.about !== undefined ? hingeContactHolds(ch, { u: cell.u, t: cell.t }, claim.link, A, claim.other, B, claim.about, claim.cert) : !!pa && !!pb && selfContactHolds(pa, A, pb, B, claim.cert);
      if (!holds) return fail("obstacle-contact", `cell ${i}: ${claim.link}#${claim.piece} / ${claim.other}#${claim.opiece}: no overlap re-derived`, i);
      out.push("blocked");
      continue;
    }
    if (claim.verdict === "blocked") {
      const body = bodyOf(claim.link, claim.piece), obstacle = obstacleOf(claim.obstacle, claim.opiece);
      if (!body || !obstacle || !claim.cert) return fail("obstacle-input", `cell ${i}: the contact names no body or obstacle piece`, i);
      const pose = poseOfU(ch, cell, claim.link);
      if (!pose || !contactHolds(pose, body, obstacle, claim.cert)) return fail("obstacle-contact", `cell ${i}: ${claim.link}#${claim.piece} / ${claim.obstacle}#${claim.opiece}: no overlap re-derived`, i);
      out.push("blocked");
      continue;
    }
    return fail("obstacle-input", `cell ${i}: unknown verdict`, i);
  }
  const clear = out.filter((v) => v === "clear").length, blocked = out.filter((v) => v === "blocked").length;
  return { ok: true, cells: out, clear, blocked, notProven: out.length - clear - blocked, everyPoseClear: out.length > 0 && clear === out.length,
    pairs: pairs.length, selfPairs: selfNeeded.length, notCovered: [...claims.notCovered] };
}
