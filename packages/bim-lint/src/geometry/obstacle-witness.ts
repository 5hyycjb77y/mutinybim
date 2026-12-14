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
export interface ObstacleClaims {
  /** The chain's plane, so a receiving model's solids can be compared with the obstacles (world mm). */
  readonly frame: { readonly originMm: readonly [number, number, number]; readonly plane: "xy" | "xz" | "yz" };
  readonly bodies: readonly { readonly link: string; readonly pieces: readonly (readonly OP3[])[] }[];
  readonly obstacles: readonly { readonly id: string; readonly pieces: readonly { readonly points: readonly OP3[]; readonly pad: number }[] }[];
  readonly clear: readonly ObstacleClearClaim[];
  readonly contact: ObstacleContactClaim | null;
  readonly notCovered: readonly string[];
}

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
  if (!(b - a < 6)) return [-1, 1];
  let lo = Math.min(Math.cos(a), Math.cos(b)) - TRIG, hi = Math.max(Math.cos(a), Math.cos(b)) + TRIG;
  // Critical points kπ; test k over a range widened past float error in π.
  for (let k = Math.floor(a / Math.PI) - 1; k <= Math.ceil(b / Math.PI) + 1; k++) {
    const c = k * Math.PI, e = 1e-12 * Math.max(1, Math.abs(c));
    if (c + e >= a && c - e <= b) { if (k % 2 === 0) hi = 1; else lo = -1; }
  }
  return [Math.max(-1, lo), Math.min(1, hi)];
}
const sinO = (t: OIv): OIv => cosO(sub(t, iv(Math.PI / 2, Math.PI / 2)));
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
  for (const [k, cl] of claims.clear.entries()) {
    const body = bodyOf(cl?.link, cl?.piece), obstacle = obstacleOf(cl?.obstacle, cl?.opiece);
    if (!body || !obstacle || !Array.isArray(cl.runs)) return fail("obstacle-input", `clear claim ${k} names no body or obstacle piece`);
    const key = `${cl.link}\u0000${cl.piece}\u0000${cl.obstacle}\u0000${cl.opiece}`;
    const segs = covered.get(key) ?? Array<boolean>(n).fill(false);
    covered.set(key, segs);
    for (const run of cl.runs) {
      if (run?.split) {
        const { seg: i, segments: sub, axes } = run.split, parent = segments[i];
        if (!parent || !Array.isArray(sub) || !Array.isArray(axes) || sub.length !== axes.length || sub.length === 0) return fail("obstacle-input", `clear claim ${k}: split`);
        const v = checkChainWitness(ch, { from: parent.from, to: parent.to }, sub);
        if (!v.ok || v.to !== parent.to) return fail("obstacle-split", `clear claim ${k}: the split of segment ${i} is not a certified run over it`);
        for (const [m, s] of sub.entries()) {
          if (!inBox(s, parent)) return fail("obstacle-branch", `clear claim ${k}: split segment ${m} of ${i} leaves the parent's box`);
          const pose = poseOfU(ch, s, cl.link);
          if (!pose || !axisClears(pose, body, obstacle, axes[m]!)) return fail("obstacle-axis", `${cl.link}#${cl.piece} / ${cl.obstacle}#${cl.opiece}: split segment ${m} of ${i}`);
        }
        segs[i] = true;
        continue;
      }
      const [i0, i1] = run?.segs ?? [-1, -1];
      if (!Number.isInteger(i0) || !Number.isInteger(i1) || i0 < 0 || i1 >= n || i0 > i1) return fail("obstacle-input", `clear claim ${k}: segment range`);
      for (let i = i0; i <= i1; i++) {
        const pose = poseOfU(ch, segments[i]!, cl.link);
        if (!pose || !axisClears(pose, body, obstacle, run.axis!)) return fail("obstacle-axis", `${cl.link}#${cl.piece} / ${cl.obstacle}#${cl.opiece}: segment ${i}`);
        segs[i] = true;
      }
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
  return { ok: true, clear, contact, pairs, notCovered: [...claims.notCovered] };
}

// --- a paving's cells (checks.move kind "pave") ------------------------------------------------
/** One axis of a clear cell: it separates this body piece from this obstacle piece at every pose in the cell. */
export interface PaveAxisClaim { readonly link: string; readonly piece: number; readonly obstacle: string; readonly opiece: number; readonly axis: OP3 }
/** What one cell of a paving claims: every body piece cleared from every obstacle piece, a witnessed overlap, or nothing. */
export type PaveCellClaim =
  | { readonly verdict: "clear"; readonly axes: readonly PaveAxisClaim[] }
  | { readonly verdict: "blocked"; readonly link: string; readonly piece: number; readonly obstacle: string; readonly opiece: number; readonly cert: ContactCert }
  | { readonly verdict: "not_proven" };
/** A paving witness's obstacle claims: the scene as in ObstacleClaims, and one claim per cell (in the witness's cell order). */
export interface PaveObstacleClaims {
  readonly frame: ObstacleClaims["frame"];
  readonly bodies: ObstacleClaims["bodies"];
  readonly obstacles: ObstacleClaims["obstacles"];
  readonly cells: readonly PaveCellClaim[];
  readonly notCovered: readonly string[];
}
/** A paving cell as the checker reads it: certified cells carry the pose enclosure u over the whole cell. */
export type PaveClaimCell = { readonly state: "certified"; readonly u: readonly OIv[] } | { readonly state: "not-proven" };
export type PaveClaimsVerdict =
  | {
      readonly ok: true;
      /** Per cell, what the claims re-derive. */
      readonly cells: readonly ("clear" | "blocked" | "not_proven")[];
      readonly clear: number; readonly blocked: number; readonly notProven: number;
      /** Every cell is certified and cleared from every obstacle: every pose in the box is clear (of what the claims list). */
      readonly everyPoseClear: boolean;
      readonly pairs: number;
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
      out.push("clear");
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
    pairs: pairs.length, notCovered: [...claims.notCovered] };
}
