// SPDX-License-Identifier: Apache-2.0
/**
 * checks.move for a planar chain of hinges and slides (Moves slice: chain).
 *
 * The chain lives in a world-axis plane through `originMm` ("xy", "xz" or "yz"); its
 * dimensions are in mm in that plane. `links` maps chain links to model parts, and each
 * part is drawn at the chain's pose at `from` (listed as an assumption on the answer).
 * The solver (geometry/chain.ts) certifies the travel segment by segment; per segment
 * every link's authored solid is swept as an outer box: the solid's points in the link
 * frame, pushed through the segment's pose enclosure in outward-rounded intervals.
 *
 *  - A swept box with a positive gap to an obstacle piece's box clears that pair. So does a
 *    SAT gap (a lower bound on distance) from the piece at the segment's mid pose that is
 *    larger than the most any of its points can move over the segment's pose enclosure.
 *  - An overlap re-certifies the segment in halves, down to 1/1024 of the segment.
 *  - Where it still can't be cleared: with exact bodies on both sides, poses up to four
 *    sub-range widths further on are certified in tiny boxes and tested with SAT. An overlap
 *    deeper than twice that pose box's reach is a witnessed contact (Blocked), and the first
 *    contact lies between the uncleared sub-range's start and that pose. Anything else is
 *    possible contact only: Not proven from there. Outer boxes never witness a contact.
 *  - A solver halt (bind, stop, budget, branch) caps the proven travel: Not proven past it.
 *
 * Flexible parts (`flex`: curtains, coils, belts) are never solved. Per segment each becomes an
 * outer envelope built from its declared limits (geometry/flex.ts), tested with SAT against every
 * obstacle. Separated counts toward Clear and lists the limits it rests on; an overlap is
 * re-certified in halves, then Not proven (flex-envelope-overlap:<template>), never Blocked.
 *
 * Links never test against one another (self-contact is out of scope, as in the roadmap).
 * The basis covers the whole spec and every moving body, so the U3 guard counts it.
 */
import type { ModelState } from "@permitzip/bim-kernel";
import { aabbOfPoints, loftConvex, p3, penetration, type Aabb, type Convex, type P3 } from "./geometry/convex";
import { flexAssumptions, flexLimitProblem, flexLinks, flexOutlines, type FlexPart } from "./geometry/flex";
import { certifyChain, type ChainSegment, type PlanarChain, type Pose } from "./geometry/chain";
import { add, cosI, mul, sinI, sub, type I } from "./geometry/interval";
import { passFold } from "./geometry/chain-fold";
import { chainTravel, composeAnswer, type Assumption, type MoveAnswer as ProofAnswer } from "./geometry/moves-answer";
import { chainMoveScene, type MoveAnswer, type MoveBody, type MoveLink, type MovePrefix } from "./moves";

export type ChainPlane = "xy" | "xz" | "yz";
export interface ChainMove {
  kind: "chain";
  chain: PlanarChain;
  frame: { originMm: readonly [number, number, number]; plane: ChainPlane };
  /** Chain link id → part id. The ground link is not listed: it does not move. */
  links: Readonly<Record<string, string>>;
  /** Driver range: degrees for a hinge driver, mm for a slide. */
  from: number;
  to: number;
  /** A guess at each moving link's pose at `from`, in plane mm and degrees: picks the branch. */
  start: Readonly<Record<string, Pose>>;
  /** Flexible parts carried by the chain, checked as outer envelopes from declared limits. */
  flex?: readonly FlexPart[];
  /** Solver steps, in driver units. A finer minStep (with a larger budget) brackets a bind
   * tighter: the default stops about 0.25 % of the run short of a fold; 1e-6 mm gets within a micron. */
  steps?: { maxStep?: number; minStep?: number; budget?: number };
}
export interface ChainMoveAnswer extends Pick<MoveAnswer, "state" | "coverage" | "basis" | "unresolved"> {
  kind: "chain";
  /** Witnessed contacts (exact bodies, a certified overlapping pose). At most the first one found. */
  contacts: ChainContact[];
  /** The first-contact bracket; null when an unresolved obstacle could come earlier. */
  firstContact: ChainContact | null;
  unresolvedEvidence: { obstacleId: string; reason: string; travel: number }[];
  /** Proven driver travel from `from`, in the driver's unit. */
  prefix: { travel: number; includesLimit: boolean; limits: MovePrefix["limits"] };
  /** The shared Moves answer: verdict, reasons, assumptions and the mutiny.witness/1 proof. */
  proof: ProofAnswer;
  /** When the run stopped at a fold of its driver: the joint that drove through it, and the driver's proven extreme there. */
  fold: { via: string; kind: "peak" | "trough"; limit: [number, number]; viaAt: [number, number] } | null;
}

export interface ChainContact { at: readonly [number, number]; linkId: string; partId: string; obstacleId: string; overlapMm: number }

export const DRAWN_AT_FROM: Assumption = {
  id: "parts-drawn-at-from",
  statement: "Each mapped part is drawn at the chain's pose at the start of the range.",
};

/** D1: a rope's Clear rests on its hanging body (proven clear of its stops) and this. */
export const ROPE_TAUT: Assumption = {
  id: "rope-taut-hanging-body",
  statement: "Each rope's hanging body accelerates at less than g, so while it hangs clear of its stops the rope stays taut.",
};

const SUBDIVIDE = 10;

interface PlaneMap { toPlane(p: P3): [number, number, number]; toWorld(u: number, v: number, w: number): P3 }
function planeMap(frame: ChainMove["frame"]): PlaneMap {
  const [ox, oy, oz] = frame.originMm;
  if (frame.plane === "xz") return { toPlane: (p) => [p.x - ox, p.z - oz, p.y], toWorld: (u, v, w) => p3(u + ox, w, v + oz) };
  if (frame.plane === "yz") return { toPlane: (p) => [p.y - oy, p.z - oz, p.x], toWorld: (u, v, w) => p3(w, u + oy, v + oz) };
  return { toPlane: (p) => [p.x - ox, p.y - oy, p.z], toWorld: (u, v, w) => p3(u + ox, v + oy, w) };
}

/** A link's solid in its own frame at `from`: plane points (lx, ly) and a w range. */
interface LinkSolid { readonly linkId: string; readonly partId: string; readonly pieces: readonly { local: [number, number][]; w: I; convex: Convex; phi0: number }[]; readonly body: MoveBody; readonly reach: number }
const RAD = Math.PI / 180;

function linkSolid(map: PlaneMap, linkId: string, partId: string, body: MoveBody, p0: Pose): LinkSolid {
  const c = Math.cos(-p0.deg * RAD), s = Math.sin(-p0.deg * RAD);
  let reach = 0;
  const pieces = body.pieces.map((convex) => {
    let wlo = Infinity, whi = -Infinity;
    const local = convex.points.map((p) => {
      const [u, v, w] = map.toPlane(p);
      wlo = Math.min(wlo, w); whi = Math.max(whi, w);
      const dx = u - p0.x, dy = v - p0.y, lx = c * dx - s * dy, ly = s * dx + c * dy;
      reach = Math.max(reach, Math.hypot(lx, ly));
      return [lx, ly] as [number, number];
    });
    return { local, w: [wlo, whi] as I, convex, phi0: p0.deg * RAD };
  });
  return { linkId, partId, pieces, body, reach };
}

/** Outward slack for the float steps that put a world point in its link frame. */
const slack = (reach: number) => 1e-9 * Math.max(1, reach);

/** The outer box a piece sweeps over a pose enclosure, in plane coordinates. */
function sweptBox(piece: LinkSolid["pieces"][number], pose: { x: I; y: I; phi: I }, reach: number): { u: I; v: I; w: I } {
  const c = cosI(pose.phi), s = sinI(pose.phi), e = slack(reach);
  let u: I | null = null, v: I | null = null;
  for (const [lx, ly] of piece.local) {
    const lxI: I = [lx - e, lx + e], lyI: I = [ly - e, ly + e];
    const wu = add(pose.x, sub(mul(c, lxI), mul(s, lyI))), wv = add(pose.y, add(mul(s, lxI), mul(c, lyI)));
    u = u ? [Math.min(u[0], wu[0]), Math.max(u[1], wu[1])] : wu;
    v = v ? [Math.min(v[0], wv[0]), Math.max(v[1], wv[1])] : wv;
  }
  return { u: u!, v: v!, w: piece.w };
}

const gapPositive = (a: { u: I; v: I; w: I }, b: { u: I; v: I; w: I }) =>
  a.u[1] < b.u[0] || b.u[1] < a.u[0] || a.v[1] < b.v[0] || b.v[1] < a.v[0] || a.w[1] < b.w[0] || b.w[1] < a.w[0];

function planeBoxOf(map: PlaneMap, b: Aabb): { u: I; v: I; w: I } {
  const corners = [b.min, b.max].flatMap((x) => [b.min, b.max].flatMap((y) => [b.min, b.max].map((z) => map.toPlane(p3(x.x, y.y, z.z)))));
  const span = (k: 0 | 1 | 2): I => [Math.min(...corners.map((c) => c[k])), Math.max(...corners.map((c) => c[k]))];
  return { u: span(0), v: span(1), w: span(2) };
}

/** Pose enclosure of a link in a segment, in radians. */
function poseOf(seg: ChainSegment, linkId: string): { x: I; y: I; phi: I } | null {
  const p = seg.poses[linkId];
  return p ? { x: p.x, y: p.y, phi: mul(p.deg, [RAD * (1 - 4e-16), RAD * (1 + 4e-16)]) } : null;
}

/** A piece posed exactly at the float midpoint of a pose enclosure. */
function posed(map: PlaneMap, piece: LinkSolid["pieces"][number], pose: { x: I; y: I; phi: I }): Convex {
  const x = (pose.x[0] + pose.x[1]) / 2, y = (pose.y[0] + pose.y[1]) / 2, f = (pose.phi[0] + pose.phi[1]) / 2;
  const c = Math.cos(f), s = Math.sin(f);
  const points = piece.convex.points.map((p, i) => {
    const [lx, ly] = piece.local[i]!, w = map.toPlane(p)[2];
    return map.toWorld(x + c * lx - s * ly, y + s * lx + c * ly, w);
  });
  // Normals and edges turn with the link about the plane's normal axis.
  return { ...piece.convex, points, normals: piece.convex.normals.map((n) => rotDir(map, n, f, piece)), edges: piece.convex.edges.map((e) => rotDir(map, e, f, piece)) };
}
/** Turn a direction by the link's rotation since it was drawn (φ − φ0, kept on the piece). */
function rotDir(map: PlaneMap, d: P3, phi: number, piece: { phi0: number }): P3 {
  const o = map.toWorld(0, 0, 0);
  const [u, v, w] = map.toPlane(p3(d.x + o.x, d.y + o.y, d.z + o.z));
  const t = phi - piece.phi0, c = Math.cos(t), s = Math.sin(t);
  const q = map.toWorld(c * u - s * v, s * u + c * v, w);
  return p3(q.x - o.x, q.y - o.y, q.z - o.z);
}

export function checkChainMove(model: ModelState, spec: ChainMove, links: readonly MoveLink[],
  extra: { requirements?: Parameters<typeof composeAnswer>[0]["requirements"]; assumes?: readonly Assumption[] } = {}): ChainMoveAnswer {
  const linkIds = Object.keys(spec.links).sort();
  const partIds = linkIds.map((id) => spec.links[id]!);
  const { bodies, obstacleBodies, basis, note, massing, coverage } = chainMoveScene(model, { ...spec, partId: partIds[0] ?? "" }, links, partIds);
  const unresolvedEvidence: ChainMoveAnswer["unresolvedEvidence"] = [];
  const map = planeMap(spec.frame);
  const run = { from: spec.from, to: spec.to };
  const proofOf = (contact?: Parameters<typeof composeAnswer>[0]["contact"]) =>
    composeAnswer({ travel: chainTravel(spec.chain, run, chainProof), declared: [...assumed, ...(extra.assumes ?? [])], needs: [...assumed, ...(extra.assumes ?? [])].map((a) => a.id),
      ...(contact ? { contact } : {}), ...(extra.requirements ? { requirements: extra.requirements } : {}) });
  const knownLink = (id: string) => id === spec.chain.ground || spec.chain.links.some((l) => l.id === id);
  const flexProblem = (f: FlexPart) => flexLimitProblem(f) ??
    (flexLinks(f).every(knownLink) ? null : "flex-link-unknown");
  const flexParts = (spec.flex ?? []).filter((f) => !flexProblem(f));
  const assumed: Assumption[] = [DRAWN_AT_FROM, ...(spec.chain.couplings?.some((c) => c.taut) ? [ROPE_TAUT] : []), ...flexParts.flatMap(flexAssumptions)];
  const rawProof = certifyChain(spec.chain, { from: spec.from, to: spec.to, start: spec.start, ...spec.steps });
  // A bind may be a fold of the driver: drive through it by another joint and prove the turn-back.
  const pass = passFold(spec.chain, { from: spec.from, to: spec.to, start: spec.start, ...spec.steps }, rawProof);
  const fold: ChainMoveAnswer["fold"] = pass ? { via: pass.via, kind: pass.kind, limit: [pass.limit[0], pass.limit[1]], viaAt: [pass.viaAt[0], pass.viaAt[1]] } : null;
  const chainProof: typeof rawProof = pass && rawProof.state === "not-proven"
    ? { ...rawProof, reason: "driver-turns-back", detail: `${spec.chain.driver} turns back at ${pass.kind === "peak" ? "most" : "least"} [${pass.limit[0]}, ${pass.limit[1]}] (driven through by ${pass.via})` }
    : rawProof;
  const progress = (t: number) => Math.abs(t - spec.from);

  const badMap = linkIds.find((id) => id === spec.chain.ground || !spec.chain.links.some((l) => l.id === id) || !spec.start[id]);
  for (const [id, b] of obstacleBodies) coverage.push({ id, grade: b.grade, reason: note(id, b.reason) });
  for (const [id, b] of obstacleBodies) if (b.grade === "unknown") unresolvedEvidence.push({ obstacleId: id, reason: b.reason, travel: 0 });
  const solids: LinkSolid[] = [];
  for (const [k, linkId] of linkIds.entries()) {
    const body = bodies.get(partIds[k]!)!;
    if (body.grade === "unknown") { unresolvedEvidence.push({ obstacleId: partIds[k]!, reason: body.reason, travel: 0 }); continue; }
    solids.push(linkSolid(map, linkId, partIds[k]!, body, spec.start[linkId] ?? { x: 0, y: 0, deg: 0 }));
  }
  if (badMap) unresolvedEvidence.push({ obstacleId: spec.links[badMap] ?? badMap, reason: "link-not-in-chain-or-no-start-pose", travel: 0 });
  // Only pieces that meet some link's swept box over the whole certified travel can matter.
  const reachBoxes = solids.flatMap((s) => s.pieces.map((piece) => {
    let all: { u: I; v: I; w: I } | null = null;
    for (const seg of chainProof.segments) {
      const pose = poseOf(seg, s.linkId);
      if (!pose) continue;
      const b = sweptBox(piece, pose, s.reach);
      all = all ? { u: [Math.min(all.u[0], b.u[0]), Math.max(all.u[1], b.u[1])], v: [Math.min(all.v[0], b.v[0]), Math.max(all.v[1], b.v[1])], w: b.w } : b;
    }
    return all;
  })).filter((b): b is { u: I; v: I; w: I } => b !== null);
  const solidObstacles = obstacleBodies.filter(([, b]) => b.grade === "exact" || b.grade === "outer")
    .flatMap(([id, b]) => b.pieces.map((piece) => ({ id, grade: b.grade, piece, box: planeBoxOf(map, aabbOfPoints(piece.points)) })));
  const obstacles = solidObstacles.filter((o) => reachBoxes.some((r) => !gapPositive(r, o.box)));
  for (const f of spec.flex ?? []) {
    const problem = flexProblem(f);
    coverage.push({ id: f.id, grade: problem ? "unknown" : "outer", reason: problem ?? `flex-envelope:${f.template}` });
    if (problem) unresolvedEvidence.push({ obstacleId: f.id, reason: problem, travel: 0 });
  }

  let firstContact: ChainContact | null = null;
  const dir = Math.sign(spec.to - spec.from);
  const provenTo = chainProof.state === "certified" ? spec.to : chainProof.certifiedTo;
  /** Up to four leaf widths past seg.from in half-leaf steps, then doubling, within the certified travel. */
  const lookAhead = (seg: ChainSegment, s: LinkSolid, piece: LinkSolid["pieces"][number], obstacle: Convex) => {
    const w = Math.abs(seg.to - seg.from);
    // Eight half-widths first (tight brackets); then doubling, for poses that are bands
    // (a rope's stretch, a ratio tolerance), whose witness needs overlap deeper than the band.
    for (let k = 1; k <= 8 + 30; k++) {
      const t = seg.from + dir * (k <= 8 ? k / 2 : 4 * 2 ** (k - 8)) * w, tiny = w * 1e-6;
      if ((t - provenTo) * dir > 0) return null;
      const guess = Object.fromEntries(Object.entries(seg.poses).map(([id, p]) => [id, { x: (p.x[0] + p.x[1]) / 2, y: (p.y[0] + p.y[1]) / 2, deg: (p.deg[0] + p.deg[1]) / 2 }]));
      const at = certifyChain(spec.chain, { from: t, to: t + dir * tiny, start: guess });
      const sg = at.state === "certified" ? at.segments[0] : undefined;
      const pose = sg && poseOf(sg, s.linkId);
      if (!pose) continue;
      const moveMm = Math.hypot((pose.x[1] - pose.x[0]) / 2, (pose.y[1] - pose.y[0]) / 2) + ((pose.phi[1] - pose.phi[0]) / 2) * (s.reach + slack(s.reach)) + slack(s.reach);
      const depthMm = penetration(posed(map, piece, pose), obstacle);
      if (depthMm > 2 * moveMm + 1e-9) return { at: t + dir * tiny, depthMm };
    }
    return null;
  };
  /** First event in [seg.from, seg.to]: a witnessed contact, an uncertainty, or none. */
  const scan = (seg: ChainSegment, depth: number): boolean => {
    for (const s of solids) {
      const pose = poseOf(seg, s.linkId);
      if (!pose) { unresolvedEvidence.push({ obstacleId: s.partId, reason: "link-pose-missing", travel: progress(seg.from) }); return true; }
      for (const piece of s.pieces) {
        const box = sweptBox(piece, pose, s.reach);
        // How far any point of the piece can be from where the mid pose puts it, over the segment.
        const moveMm = Math.hypot((pose.x[1] - pose.x[0]) / 2, (pose.y[1] - pose.y[0]) / 2) + ((pose.phi[1] - pose.phi[0]) / 2) * (s.reach + slack(s.reach)) + slack(s.reach);
        let mid: Convex | null = null;
        for (const o of obstacles) {
          if (gapPositive(box, o.box)) continue;
          // A SAT gap on a separating axis is a lower bound on distance: when it exceeds how far
          // the piece can move from its mid pose, the pair is clear for the whole segment.
          mid ??= posed(map, piece, pose);
          if (-penetration(mid, o.piece) > moveMm * (1 + 1e-9) + 1e-9) continue;
          if (depth < SUBDIVIDE) {
            const mid = (seg.from + seg.to) / 2;
            const guess = Object.fromEntries(Object.entries(seg.poses).map(([id, p]) => [id, { x: (p.x[0] + p.x[1]) / 2, y: (p.y[0] + p.y[1]) / 2, deg: (p.deg[0] + p.deg[1]) / 2 }]));
            const halves = [certifyChain(spec.chain, { from: seg.from, to: mid, start: guess }), certifyChain(spec.chain, { from: mid, to: seg.to, start: guess })];
            if (halves.every((h) => h.state === "certified")) {
              for (const h of halves) for (const sub of h.segments) if (scan(sub, depth + 1)) return true;
              return false;
            }
          }
          // Smallest sub-range, still not cleared. A witness needs exact bodies and a certified
          // pose a little further on where SAT finds an overlap deeper than that pose's own
          // enclosure can move a point. First contact then lies between seg.from and there.
          const witness = s.body.grade === "exact" && o.grade === "exact" ? lookAhead(seg, s, piece, o.piece) : null;
          if (witness) {
            firstContact = { at: [Math.min(seg.from, witness.at), Math.max(seg.from, witness.at)], linkId: s.linkId, partId: s.partId, obstacleId: o.id, overlapMm: witness.depthMm };
          } else {
            unresolvedEvidence.push({ obstacleId: o.id, reason: s.body.grade !== "exact" ? "moving-body-is-outer" : o.grade !== "exact" ? "obstacle-is-outer" : "possible-contact-unresolved", travel: progress(seg.from) });
          }
          return true;
        }
      }
    }
    return false;
  };
  /** First flex event in [seg.from, seg.to]: an envelope that can't be cleared, or none. */
  const scanFlex = (seg: ChainSegment, depth: number): boolean => {
    for (const f of flexParts) {
      // Each outline holds the whole part (a BLOB may declare two), so clearing any one clears it.
      const envs = flexOutlines(f, (link) => poseOf(seg, link), seg.joints).map((ring) => {
        const box = { u: [Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0]))] as I, v: [Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[1]))] as I, w: [f.w[0], f.w[1]] as I };
        return { box, scale: Math.max(1, box.u[1] - box.u[0], box.v[1] - box.v[0]),
          env: loftConvex(ring.map(([u, v]) => map.toWorld(u, v, f.w[0])), ring.map(([u, v]) => map.toWorld(u, v, f.w[1]))) };
      });
      for (const o of solidObstacles) {
        if (f.carriedBy?.includes(o.id)) continue;
        // A SAT gap is a lower bound on distance; ties and near-ties fail closed.
        if (envs.some((e) => gapPositive(e.box, o.box) || -penetration(e.env, o.piece) > 1e-6 * e.scale)) continue;
        if (depth < SUBDIVIDE) {
          const mid = (seg.from + seg.to) / 2;
          const guess = Object.fromEntries(Object.entries(seg.poses).map(([id, p]) => [id, { x: (p.x[0] + p.x[1]) / 2, y: (p.y[0] + p.y[1]) / 2, deg: (p.deg[0] + p.deg[1]) / 2 }]));
          const halves = [certifyChain(spec.chain, { from: seg.from, to: mid, start: guess }), certifyChain(spec.chain, { from: mid, to: seg.to, start: guess })];
          if (halves.every((h) => h.state === "certified")) {
            for (const h of halves) for (const sub of h.segments) if (scanFlex(sub, depth + 1)) return true;
            return false;
          }
        }
        unresolvedEvidence.push({ obstacleId: o.id, reason: `flex-envelope-overlap:${f.template}`, travel: progress(seg.from) });
        return true;
      }
    }
    return false;
  };
  // Known geometry is always scanned: an unresolved record elsewhere withholds the bracket and
  // any Clear, but cannot erase a witnessed contact (as checkTurnMove).
  for (const seg of chainProof.segments) if (scan(seg, 0) || scanFlex(seg, 0)) break;

  const contact = firstContact as ChainContact | null;
  const unknownAt = unresolvedEvidence.reduce((t, e) => Math.min(t, e.travel), Infinity);
  const contactAt = contact ? Math.min(progress(contact.at[0]), progress(contact.at[1])) : Infinity;
  const halted = chainProof.state === "not-proven" ? progress(chainProof.certifiedTo) : Infinity;
  const travel = Math.min(unknownAt, contactAt, halted, progress(spec.to));
  const unresolved = [...new Set(unresolvedEvidence.map((e) => e.obstacleId))].sort();
  const state: ChainMoveAnswer["state"] = contact ? "blocked" : unresolved.length || chainProof.state === "not-proven" ? "not-proven" : "clear";
  const bracket = contact && contactAt <= unknownAt ? contact : null;
  const limits: MovePrefix["limits"] = bracket ? [{ kind: "witness", obstacleId: bracket.obstacleId }]
    : unresolvedEvidence.filter((e) => e.travel === travel).map((e) => ({ kind: "uncertainty" as const, obstacleId: e.obstacleId }));
  const proof = proofOf(contact ? { grade: "exact", withId: contact.obstacleId, at: contact.at[0] }
    : unresolved.length ? { grade: "outer", withId: unresolved[0]!, at: spec.from + Math.sign(spec.to - spec.from) * travel } : undefined);
  return { kind: "chain", fold, state, contacts: contact ? [contact] : [], firstContact: bracket, unresolved, unresolvedEvidence,
    prefix: { travel, includesLimit: limits.length === 0 && state === "clear", limits }, coverage: [...coverage, ...massing], basis, proof };
}
