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
 * In 3D the section is extruded over w plus the declared edge allowance. Each template's
 * defeaters are listed under assumes; one marked active is Not proven (flex-defeater-active:<id>).
 *
 * Self-contact (leaf against leaf) is opt-in: `selfContact` names pairs of mapped links whose
 * parts must not meet (default every pair). Links that share a joint touch at it by design, so
 * they are skipped unless `adjacent` is set; a skip is listed as an assumption. Each pair is
 * tested in a relative frame: one link held at its drawn pose (its authored solid, exact), the
 * other at its relative pose R(−φa)(pb − pa), φb − φa, mapped onto that drawn pose in outward-
 * rounded intervals, so one side carries no pose slop at all. Both orders are tried for a clear;
 * the rest is the obstacle logic above: sub-ranges, a look-ahead witness for Blocked (exact
 * bodies only), Not proven (self-contact-unresolved) otherwise. The contact names both links.
 *
 * Least clearance is opt-in: `minClearance` (mm) asks for a requirement row per obstacle that comes
 * within reach, and per checked self-contact pair (geometry/chain-margin.ts). On a Clear run each
 * row encloses the least distance over the whole run: a lower bound from separating-axis gaps
 * taken over each segment's whole pose enclosure (the turn bounded through its cosine, so to
 * second order), an upper bound from a GJK point pair at a witness pose certified at the
 * segment's middle (exact bodies only; else +∞). Segments that could still undercut are
 * re-certified in halves until the two agree to a micron (at most 200 splits a row). D3: a
 * shortfall is status "short" and the verdict stays Clear; Blocked means contact only. An
 * obstacle whose box stays the required distance from every swept box is met by that alone
 * and gets no row unless named. Flex envelopes get no rows. Off a Clear run rows are [0, +∞).
 *
 * The basis covers the whole spec and every moving body, so the U3 guard counts it.
 *
 * A Clear or Blocked run's witness carries its obstacle claims (geometry/obstacle-claims.ts): the bodies
 * in their link frames, the obstacles, a separating axis per pair and segment, the witnessed overlap.
 * checkWitness re-derives them (geometry/obstacle-witness.ts). A Clear run that checked self-contact also claims a
 * separating axis per link-against-link piece pair per segment, re-derived the same way; flex parts (and the
 * self-contact pairs of a Blocked run) are listed as not covered.
 *
 * A re-check after an obstacle edit (recheckObstacles, the editor's background re-check) reuses what the last run proved
 * (ChainMoveCache): the certified travel and its reach boxes while the travel key (the spec, the extra inputs that are not
 * obstacles, the moving bodies) is unchanged; each top-level segment test an unchanged obstacle piece passed; and the
 * claims and clearance rows of unchanged pairs. Everything else runs as in a full run and in the same order, so the answer
 * is the full run's, byte for byte (move-chain-recheck.test.ts). A changed travel key is a full run.
 */
import type { ModelState } from "@permitzip/bim-kernel";
import { aabbOfPoints, growAabb, loftConvex, p3, penetration, type Aabb, type Convex, type P3 } from "@permitzip/bim-lint";
import { flexAssumptions, flexDefeaterAssumptions, flexDefeaterProblems, flexLimitProblem, flexLinks, flexOutlines, flexWidth, type FlexPart } from "./geometry/flex";
import { camQuasiStatic, certifyChain, fleetAngles, linePulls, sheaveEfficiencies, tractionMargins, type ChainSegment, type PlanarChain, type Pose } from "./geometry/chain";
import { RAD_TO_DEG, add, cosI, mul, sinI, sub, type I } from "./geometry/interval";
import { relativePose } from "./geometry/chain-self";
import { boxGapLo, heldPlane, leastClearance, pairBounds } from "./geometry/chain-margin";
import { passFold } from "./geometry/chain-fold";
import { obstacleClaims, type ClaimsMemo } from "./geometry/obstacle-claims";
import { deviationRequirements, type PathDeviation } from "./geometry/path-deviation";
import { chainTravel, composeAnswer, type Assumption, type MoveAnswer as ProofAnswer, type Travel } from "./geometry/moves-answer";
import { chainMoveScene, type MoveAnswer, type MoveBody, type MoveLink, type MovePrefix } from "./moves";

export type ChainPlane = "xy" | "xz" | "yz";
export interface ChainMove {
  kind: "chain";
  chain: PlanarChain;
  frame: { originMm: readonly [number, number, number]; plane: ChainPlane };
  /** Chain link id → part id. The ground link is not listed: it does not move. */
  links: Readonly<Record<string, string>>;
  /** Driver range: degrees for a hinge driver, mm for a slide; t in [0, 1] when the chain lists `drivers`. */
  from: number;
  to: number;
  /** A guess at each moving link's pose at `from`, in plane mm and degrees: picks the branch. */
  start: Readonly<Record<string, Pose>>;
  /** The pose each mapped part is drawn at, when it isn't `start`: a mode entered through a contact
   * switch (move-modes.ts) runs from the switch pose, while its parts stay drawn where the first mode started. */
  drawn?: Readonly<Record<string, Pose>>;
  /** Flexible parts carried by the chain, checked as outer envelopes from declared limits. */
  flex?: readonly FlexPart[];
  /** Solver steps, in driver units. A finer minStep (with a larger budget) brackets a bind
   * tighter: the default stops about 0.25 % of the run short of a fold; 1e-6 mm gets within a micron. */
  steps?: { maxStep?: number; minStep?: number; budget?: number };
  /** Opt-in leaf-against-leaf check between mapped links. `pairs` defaults to every pair of
   * mapped links; pairs that share a joint are skipped unless `adjacent` is true. */
  selfContact?: { pairs?: readonly (readonly [string, string])[]; adjacent?: boolean };
  /** Opt-in least clearance, mm (D3: a shortfall stays Clear, with a "short" row). A number holds
   * for every obstacle and every checked self-contact pair; `by` overrides it per obstacle id or
   * per pair ("linkA/linkB"), and with no `mm` only the named ones get rows. */
  minClearance?: number | { mm?: number; by?: Readonly<Record<string, number>> };
  /** Opt-in path-deviation rows (geometry/path-deviation.ts): a tracer against a declared ruler over a stroke, within a tolerance. */
  deviation?: readonly PathDeviation[];
}
export interface ChainMoveAnswer extends Pick<MoveAnswer, "state" | "coverage" | "basis" | "unresolved"> {
  kind: "chain";
  /** The self-contact pairs, when the spec asks for the check; null otherwise. */
  selfContact: ChainSelfPairs | null;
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
  /** Least-clearance rows, when the spec asks (`minClearance`); null otherwise. Mirrors the
   * requirement rows in proof.requirements, with the driver range where the upper bound was found. */
  clearance: ChainClearance[] | null;
}

/** The least distance from the moving links to one obstacle (or between two links), over the run.
 * `achieved` is [lo, hi] in mm; hi is Infinity when no exact witness pose bounds it (null in JSON). */
export interface ChainClearance {
  id: string; obstacleId: string; links?: [string, string]; required: number;
  achieved: [number, number]; at: [number, number] | null;
}

/** `withLinkId` is set for a self-contact: `obstacleId` is then that link's part. */
export interface ChainContact { at: readonly [number, number]; linkId: string; partId: string; obstacleId: string; overlapMm: number; withLinkId?: string }

/** Self-contact pairs that were checked and skipped (adjacent, by design). */
export interface ChainSelfPairs { checked: [string, string][]; skipped: { pair: [string, string]; reason: "adjacent" }[] }

/** Listed when a self-contact check skipped a pair that shares a joint. */
export const ADJACENT_MAY_TOUCH: Assumption = {
  id: "adjacent-links-touch-by-design",
  statement: "Links that share a joint may touch at it by design; their contact with one another is not checked.",
};

export const DRAWN_AT_FROM: Assumption = {
  id: "parts-drawn-at-from",
  statement: "Each mapped part is drawn at the chain's pose at the start of the range.",
};

/** D1: a rope's Clear rests on its hanging body (proven clear of its stops) and this. */
export const ROPE_TAUT: Assumption = {
  id: "rope-taut-hanging-body",
  statement: "Each rope's hanging body accelerates at less than g, so while it hangs clear of its stops the rope stays taut.",
};

/** A coupling's force sign proven from statics (force pull or push) rests on this. */
export const ROPE_FORCE_SIGN: Assumption = {
  id: "rope-force-sign-gravity",
  statement: "Each force-signed coupling's body has mass, slides without friction, is loaded by gravity along −v of the chain's plane and accelerates along its slide at under maxAccelG·g.",
};
/** A force sign proven from moments about a hinge (force on an R joint, with centre) rests on this. */
export const ROPE_HINGE_MOMENT: Assumption = {
  id: "rope-force-sign-hinge-moment",
  statement: "Each hinged force-signed body has its declared centre of gravity and radius of gyration about its hinge (mm), turns without hinge friction, is loaded by gravity (at least 9.78 m/s²) along −v of the chain's plane and turns at under its declared maxAngAccel.",
};
/** A friction drive (coupling traction) rests on this, and on its declared μ (ropeTraction lists them). */
export const ROPE_TRACTION: Assumption = {
  id: "rope-traction-euler-eytelwein",
  statement: "Each friction drive grips while T_tight/T_slack ≤ e^(μβ) (Euler–Eytelwein) at its declared μ: the rope is massless and inextensible over the wrap, idler sheaves turn without friction, and each end body has its declared mass, slides without friction, is loaded by gravity along −v of the chain's plane and accelerates along its slide at under maxAccelG·g.",
};
/** ROPE_TRACTION with each drive's declared μ named. */
export function ropeTraction(chain: PlanarChain): Assumption {
  const mu = (chain.couplings ?? []).filter((c) => c.traction).map((c) => {
    const m = c.traction!.mu, s = typeof m === "number" ? `${m}` : `[${m[0]}, ${m[1]}]`;
    return `${c.id}: μ ${s} on its drive sheave (declared, not proven)`;
  });
  return { ...ROPE_TRACTION, statement: `${ROPE_TRACTION.statement} ${mu.join("; ")}.` };
}
/** A rope drum (a coupling term's drum) rests on this. */
export const ROPE_DRUM_LAYERS: Assumption = {
  id: "rope-drum-neat-layers",
  statement: "Each rope drum winds in neat layers of its declared turns per layer, each layer one rope diameter further out, and its rope leaves the drum in a fixed direction.",
};
/** A drum's declared fleet angle (drum fleet) rests on this, with each limit named (ropeFleet). */
export function ropeFleet(chain: PlanarChain): Assumption {
  const lim = (chain.couplings ?? []).flatMap((c) => c.terms.filter((t) => t.drum?.fleet).map((t) => `${t.drum!.fleet!.limit}° for ${c.id} on ${t.joint}`));
  return { id: "rope-fleet-angle", statement: `Each drum with a lead sheave winds its rope as a helix of one rope diameter a turn across the barrel, reversing at the flanges, to the sheave where declared; the fleet-angle limits that apply are ${lim.join("; ")} (typically 1.5° grooved, 0.5°–2° plain).` };
}
/** force carries 'both' (a rack, or a chain in a guide) rests on this. */
export const PUSH_PULL_RIGID: Assumption = {
  id: "push-pull-member-rigid",
  statement: "Each coupling declared to carry both pull and push is a rigid member in its guide: it neither buckles nor goes slack.",
};

const SUBDIVIDE = 10;

export interface PlaneMap { toPlane(p: P3): [number, number, number]; toWorld(u: number, v: number, w: number): P3 }
export function planeMap(frame: ChainMove["frame"]): PlaneMap {
  const [ox, oy, oz] = frame.originMm;
  if (frame.plane === "xz") return { toPlane: (p) => [p.x - ox, p.z - oz, p.y], toWorld: (u, v, w) => p3(u + ox, w, v + oz) };
  if (frame.plane === "yz") return { toPlane: (p) => [p.y - oy, p.z - oz, p.x], toWorld: (u, v, w) => p3(w, u + oy, v + oz) };
  return { toPlane: (p) => [p.x - ox, p.y - oy, p.z], toWorld: (u, v, w) => p3(u + ox, v + oy, w) };
}

/** A link's solid in its own frame at `from`: plane points (lx, ly) and a w range. */
export interface LinkSolid {
  readonly linkId: string; readonly partId: string; readonly body: MoveBody; readonly reach: number;
  /** The pose the part is drawn at (the start guess), plane mm and degrees. */
  readonly p0: Pose;
  /** Each piece: plane points in the link frame, its w range, the authored solid, its plane box as drawn. */
  readonly pieces: readonly { local: [number, number][]; w: I; convex: Convex; phi0: number; box: { u: I; v: I; w: I } }[];
}
const RAD = Math.PI / 180;

export function linkSolid(map: PlaneMap, linkId: string, partId: string, body: MoveBody, p0: Pose): LinkSolid {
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
    return { local, w: [wlo, whi] as I, convex, phi0: p0.deg * RAD, box: planeBoxOf(map, aabbOfPoints(convex.points)) };
  });
  return { linkId, partId, pieces, body, reach, p0 };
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

/** How far any point of a piece within `reach` of its link origin can be from where the mid pose puts it. */
const strayOf = (pose: { x: I; y: I; phi: I }, reach: number) =>
  Math.hypot((pose.x[1] - pose.x[0]) / 2, (pose.y[1] - pose.y[0]) / 2) + ((pose.phi[1] - pose.phi[0]) / 2) * (reach + slack(reach)) + slack(reach);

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
  // Normals and edges turn with the link about the plane's normal axis, by its rotation since it was
  // drawn (φ − φ0, kept on the piece): one origin, cosine and sine for every direction.
  const o = map.toWorld(0, 0, 0), t = f - piece.phi0, tc = Math.cos(t), ts = Math.sin(t);
  const rotDir = (d: P3): P3 => {
    const [u, v, w] = map.toPlane(p3(d.x + o.x, d.y + o.y, d.z + o.z));
    const q = map.toWorld(tc * u - ts * v, ts * u + tc * v, w);
    return p3(q.x - o.x, q.y - o.y, q.z - o.z);
  };
  return { ...piece.convex, points, normals: piece.convex.normals.map(rotDir), edges: piece.convex.edges.map(rotDir) };
}

export interface ChainMoveExtra {
  requirements?: Parameters<typeof composeAnswer>[0]["requirements"]; assumes?: readonly Assumption[];
  /** A kind built on a chain move (a latch) names its own witness kind, params and claims. */
  witness?: { kind: Travel["kind"]; params: unknown; claims: unknown };
  /** A sequence step (move-sequence.ts): parts an earlier step moved are no longer where the model
   * draws them. `moved` drops them from the model's obstacles; `held` puts them back where they
   * now are, each piece posed in world mm with `pad`, how far the true body can be from it. */
  moved?: readonly string[]; held?: readonly HeldBody[];
}
export function checkChainMove(model: ModelState, spec: ChainMove, links: readonly MoveLink[], extra: ChainMoveExtra = {}): ChainMoveAnswer {
  return runChainMove(model, spec, links, extra, null).answer;
}

/** What one chain move run keeps for the next (opaque to callers): Level 1, the certified travel; Level 2, what each
 * obstacle piece and pair was proven to do over it. Valid only for the same travel key. */
export interface ChainMoveCache {
  /** The spec, the extra inputs that are not obstacles, and the moving bodies: a change here is another travel. */
  readonly travelKey: string;
  /** The witness's travelDigest (moves-answer.ts): what a second reader keys its own travel cache on. */
  readonly travelDigest: string;
  readonly proof: ReturnType<typeof certifyChain>;
  readonly pass: ReturnType<typeof passFold>;
  readonly reachBoxes: readonly { u: I; v: I; w: I }[];
  /** Top-level segment tests passed: segment, link piece, obstacle piece (or the self pairs), keyed by their geometry.
   * This run's, and those earlier runs on the same travel passed for pieces still in the scene. */
  readonly cleared: ReadonlySet<string>;
  readonly claims: ClaimsMemo["next"];
  readonly rows: ReadonlyMap<string, ChainClearance>;
}
export interface ChainMoveRun {
  readonly answer: ChainMoveAnswer;
  readonly cache: ChainMoveCache;
  /** True when the last run's travel was reused (same travel key); false for a full run. */
  readonly reused: boolean;
  /** Top-level segment tests of an obstacle piece (or of the self pairs) run, and skipped as already passed. */
  readonly tests: { readonly run: number; readonly skipped: number };
}
/** A chain move as checkChainMove, keeping what it proved for recheckObstacles. */
export function checkChainMoveCached(model: ModelState, spec: ChainMove, links: readonly MoveLink[], extra: ChainMoveExtra = {}): ChainMoveRun {
  return runChainMove(model, spec, links, extra, null);
}
/** Re-check a chain move after obstacles changed (moved, added, removed, regraded), reusing the last run's certified travel
 * and re-testing only what changed. Its answer equals checkChainMove's on the same inputs; when the spec, the moving bodies or
 * the non-obstacle extras changed, the travel key differs and this is a full run (`reused` false). */
export function recheckObstacles(prev: ChainMoveCache | null, model: ModelState, spec: ChainMove, links: readonly MoveLink[], extra: ChainMoveExtra = {}): ChainMoveRun {
  return runChainMove(model, spec, links, extra, prev);
}

/** JSON with non-finite numbers spelled out (so Infinity and null differ): a cache key, not a digest. */
const keyOf = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "number" && !Number.isFinite(x) ? `#${x}` : x));

function runChainMove(model: ModelState, spec: ChainMove, links: readonly MoveLink[], extra: ChainMoveExtra, prev: ChainMoveCache | null): ChainMoveRun {
  const linkIds = Object.keys(spec.links).sort();
  const partIds = linkIds.map((id) => spec.links[id]!);
  const { bodies, obstacleBodies, basis, note, massing, coverage } = chainMoveScene(model, { ...spec, partId: partIds[0] ?? "" }, links, partIds);
  const travelKey = keyOf([spec, extra.requirements ?? null, extra.assumes ?? null, extra.witness ?? null, partIds.map((id) => bodies.get(id) ?? null)]);
  const reuse = prev !== null && prev.travelKey === travelKey ? prev : null;
  const cleared = new Set<string>(), claimRuns: ClaimsMemo["next"] = new Map(), rowMemo = new Map<string, ChainClearance>();
  const tests = { run: 0, skipped: 0 };
  const unresolvedEvidence: ChainMoveAnswer["unresolvedEvidence"] = [];
  const map = planeMap(spec.frame);
  const run = { from: spec.from, to: spec.to };
  const proofOf = (contact?: Parameters<typeof composeAnswer>[0]["contact"], obstacles?: unknown) =>
    composeAnswer({ travel: { ...chainTravel(spec.chain, run, chainProof), ...(obstacles ? { obstacles } : {}), ...extra.witness }, declared: [...assumed, ...(extra.assumes ?? [])], needs: [...assumed, ...(extra.assumes ?? [])].map((a) => a.id),
      ...(contact ? { contact } : {}), ...(extra.requirements || clearance?.length || traction || fleet || pulls || spec.deviation?.length ? { requirements: [...(extra.requirements ?? []), ...clearanceReqs(), ...tractionReqs(), ...fleetReqs(), ...pullReqs(),
        ...deviationRequirements(spec.chain, chainProof, spec.deviation)] } : {}) });
  const knownLink = (id: string) => id === spec.chain.ground || spec.chain.links.some((l) => l.id === id);
  // Every reason a flex part proves nothing: an unknown or active defeater, a bad limit, an unknown link.
  const flexProblems = (f: FlexPart) => [...flexDefeaterProblems(f), ...[flexLimitProblem(f) ??
    (flexLinks(f).every(knownLink) ? null : "flex-link-unknown")].filter((x): x is string => x !== null)];
  const flexParts = (spec.flex ?? []).filter((f) => !flexProblems(f).length);
  // Defeaters are listed for every flex part, whatever else is wrong with it (all but the active ones).
  const hinged = (c: NonNullable<PlanarChain["couplings"]>[number]) => c.force?.centre !== undefined && spec.chain.joints.find((j) => j.id === c.force?.on)?.kind === "R";
  const signed = spec.chain.couplings?.some((c) => c.force && c.force.carries !== "both");
  const traction = spec.chain.couplings?.some((c) => c.traction);
  const fleet = spec.chain.couplings?.some((c) => c.terms.some((t) => t.drum?.fleet));
  const pulls = spec.chain.couplings?.some((c) => c.force?.maxPull !== undefined), eta = sheaveEfficiencies(spec.chain), cam = camQuasiStatic(spec.chain);
  const assumed: Assumption[] = [DRAWN_AT_FROM, ...(spec.chain.couplings?.some((c) => c.taut) ? [ROPE_TAUT] : []),
    ...(spec.chain.couplings?.some((c) => c.force && c.force.carries !== "both" && !hinged(c)) ? [ROPE_FORCE_SIGN] : []), ...(spec.chain.couplings?.some(hinged) ? [ROPE_HINGE_MOMENT] : []), ...(traction ? [ropeTraction(spec.chain)] : []), ...(spec.chain.couplings?.some((c) => c.force?.carries === "both") ? [PUSH_PULL_RIGID] : []),
    ...(spec.chain.couplings?.some((c) => c.terms.some((t) => t.drum)) ? [ROPE_DRUM_LAYERS] : []), ...(fleet ? [ropeFleet(spec.chain)] : []), ...(eta ? [eta] : []), ...flexParts.flatMap(flexAssumptions),
    ...(spec.flex ?? []).flatMap(flexDefeaterAssumptions), ...(cam ? [{ id: cam.id, statement: cam.statement }] : [])];
  // A plan (xy) chain has gravity out of its plane: no force sign can be proven there.
  const rawProof: ReturnType<typeof certifyChain> = reuse ? reuse.proof : (signed || traction) && spec.frame.plane === "xy"
    ? { state: "not-proven", reason: "wrap-sign-unproven", detail: "gravity is out of an xy chain's plane", certifiedTo: spec.from, segments: [] }
    : cam?.weighted && spec.frame.plane === "xy" ? { state: "not-proven", reason: "cam-lift-off", detail: "a cam's weight is out of an xy chain's plane", certifiedTo: spec.from, segments: [] }
    : certifyChain(spec.chain, { from: spec.from, to: spec.to, start: spec.start, ...spec.steps });
  // A bind may be a fold of the driver: drive through it by another joint and prove the turn-back.
  const pass = reuse ? reuse.pass : passFold(spec.chain, { from: spec.from, to: spec.to, start: spec.start, ...spec.steps }, rawProof);
  const fold: ChainMoveAnswer["fold"] = pass ? { via: pass.via, kind: pass.kind, limit: [pass.limit[0], pass.limit[1]], viaAt: [pass.viaAt[0], pass.viaAt[1]] } : null;
  const chainProof: typeof rawProof = pass && rawProof.state === "not-proven"
    ? { ...rawProof, reason: "driver-turns-back", detail: `${spec.chain.driver} turns back at ${pass.kind === "peak" ? "most" : "least"} [${pass.limit[0]}, ${pass.limit[1]}] (driven through by ${pass.via})` }
    : rawProof;
  const progress = (t: number) => Math.abs(t - spec.from);

  const badMap = linkIds.find((id) => id === spec.chain.ground || !spec.chain.links.some((l) => l.id === id) || !spec.start[id]);
  for (const [id, b] of obstacleBodies) coverage.push({ id, grade: b.grade, reason: note(id, b.reason) });
  for (const [id, b] of obstacleBodies) if (b.grade === "unknown" && !extra.moved?.includes(id)) unresolvedEvidence.push({ obstacleId: id, reason: b.reason, travel: 0 });
  const solids: LinkSolid[] = [];
  for (const [k, linkId] of linkIds.entries()) {
    const body = bodies.get(partIds[k]!)!;
    if (body.grade === "unknown") { unresolvedEvidence.push({ obstacleId: partIds[k]!, reason: body.reason, travel: 0 }); continue; }
    solids.push(linkSolid(map, linkId, partIds[k]!, body, spec.drawn?.[linkId] ?? spec.start[linkId] ?? { x: 0, y: 0, deg: 0 }));
  }
  // Self-contact pairs: every pair of mapped links unless named; a pair sharing a joint is skipped
  // (it touches at the joint by design) unless `adjacent`, and the skip becomes an assumption.
  const selfContact: ChainSelfPairs | null = spec.selfContact ? { checked: [], skipped: [] } : null;
  const selfPairs: [LinkSolid, LinkSolid][] = [];
  if (spec.selfContact && selfContact) {
    const named = spec.selfContact.pairs ?? linkIds.flatMap((a, i) => linkIds.slice(i + 1).map((b) => [a, b] as const));
    const shares = (a: string, b: string) => spec.chain.joints.some((j) => (j.a === a && j.b === b) || (j.a === b && j.b === a));
    const seen = new Set<string>();
    for (const [a, b] of named) {
      const key = [a, b].sort().join("\u0000");
      if (a === b || seen.has(key)) continue;
      seen.add(key);
      if (!spec.links[a] || !spec.links[b]) { unresolvedEvidence.push({ obstacleId: spec.links[a] ?? a, reason: `self-pair-link-not-mapped:${a}/${b}`, travel: 0 }); continue; }
      if (!spec.selfContact.adjacent && shares(a, b)) { selfContact.skipped.push({ pair: [a, b], reason: "adjacent" }); continue; }
      selfContact.checked.push([a, b]);
      const sa = solids.find((x) => x.linkId === a), sb = solids.find((x) => x.linkId === b);
      if (sa && sb) selfPairs.push([sa, sb]); // An unknown body is already unresolved above.
    }
    if (selfContact.skipped.length) assumed.push(ADJACENT_MAY_TOUCH);
  }
  if (badMap) unresolvedEvidence.push({ obstacleId: spec.links[badMap] ?? badMap, reason: "link-not-in-chain-or-no-start-pose", travel: 0 });
  // Only pieces that meet some link's swept box over the whole certified travel can matter.
  const reachBoxes = reuse ? reuse.reachBoxes : solids.flatMap((s) => s.pieces.map((piece) => {
    let all: { u: I; v: I; w: I } | null = null;
    for (const seg of chainProof.segments) {
      const pose = poseOf(seg, s.linkId);
      if (!pose) continue;
      const b = sweptBox(piece, pose, s.reach);
      all = all ? { u: [Math.min(all.u[0], b.u[0]), Math.max(all.u[1], b.u[1])], v: [Math.min(all.v[0], b.v[0]), Math.max(all.v[1], b.v[1])], w: b.w } : b;
    }
    return all;
  })).filter((b): b is { u: I; v: I; w: I } => b !== null);
  const moved = new Set(extra.moved ?? []);
  const solidObstacles = [...obstacleBodies.filter(([id, b]) => !moved.has(id) && (b.grade === "exact" || b.grade === "outer"))
    .flatMap(([id, b]) => b.pieces.map((piece) => ({ id, grade: b.grade, piece, box: planeBoxOf(map, aabbOfPoints(piece.points)), pad: 0 }))),
  ...(extra.held ?? []).flatMap((h) => h.pieces.map((p) => ({ id: h.id, grade: h.grade, piece: p.convex, box: planeBoxOf(map, growAabb(aabbOfPoints(p.convex.points), p.pad)), pad: p.pad })))];
  const obstacles = solidObstacles.filter((o) => reachBoxes.some((r) => !gapPositive(r, o.box)));
  /** An obstacle piece's identity for the cache: its id, grade, pad and geometry. */
  const pieceKey = new Map(obstacles.map((o) => [o, keyOf([o.id, o.grade, o.pad, o.piece])]));
  for (const f of spec.flex ?? []) {
    const problems = flexProblems(f);
    coverage.push({ id: f.id, grade: problems.length ? "unknown" : "outer", reason: problems[0] ?? `flex-envelope:${f.template}` });
    for (const reason of problems) unresolvedEvidence.push({ obstacleId: f.id, reason, travel: 0 });
  }

  let firstContact: ChainContact | null = null;
  let contactRef: { seg: ChainSegment; s: LinkSolid; piece: LinkSolid["pieces"][number]; o: (typeof solidObstacles)[number] } | null = null;
  /** A link-against-link first contact: the certified tiny segment and the two pieces (for its claim). */
  let selfRef: { seg: ChainSegment; link: string; piece: number; other: string; opiece: number } | null = null;
  const dir = Math.sign(spec.to - spec.from);
  const provenTo = chainProof.state === "certified" ? spec.to : chainProof.certifiedTo;
  /** b's pose in the frame where a sits at its drawn pose p0 (geometry/chain-self.ts). */
  const relPose = (seg: ChainSegment, a: LinkSolid, b: LinkSolid) => relativePose(seg, a.linkId, b.linkId, a.p0);
  /** A moving piece at a relative pose enclosure is clear of a held piece (as drawn): box gap, or a SAT gap past its reach. */
  const relClear = (piece: LinkSolid["pieces"][number], reach: number, pose: { x: I; y: I; phi: I }, held: LinkSolid["pieces"][number]) => {
    if (gapPositive(sweptBox(piece, pose, reach), held.box)) return true;
    const moveMm = Math.hypot((pose.x[1] - pose.x[0]) / 2, (pose.y[1] - pose.y[0]) / 2) + ((pose.phi[1] - pose.phi[0]) / 2) * (reach + slack(reach)) + slack(reach);
    return -penetration(posed(map, piece, pose), held.convex) > moveMm * (1 + 1e-9) + 1e-9;
  };
  /** Up to four leaf widths past seg.from in half-leaf steps, then doubling, within the certified travel. */
  const lookAhead = (seg: ChainSegment, s: LinkSolid, piece: LinkSolid["pieces"][number], obstacle: Convex,
    poseAt: (sg: ChainSegment) => { x: I; y: I; phi: I } | null = (sg) => poseOf(sg, s.linkId), pad = 0) => {
    const w = Math.abs(seg.to - seg.from);
    // Eight half-widths first (tight brackets); then doubling, for poses that are bands
    // (a rope's stretch, a ratio tolerance), whose witness needs overlap deeper than the band.
    for (let k = 1; k <= 8 + 30; k++) {
      const t = seg.from + dir * (k <= 8 ? k / 2 : 4 * 2 ** (k - 8)) * w, tiny = w * 1e-6;
      if ((t - provenTo) * dir > 0) return null;
      const guess = Object.fromEntries(Object.entries(seg.poses).map(([id, p]) => [id, { x: (p.x[0] + p.x[1]) / 2, y: (p.y[0] + p.y[1]) / 2, deg: (p.deg[0] + p.deg[1]) / 2 }]));
      const at = certifyChain(spec.chain, { from: t, to: t + dir * tiny, start: guess });
      const sg = at.state === "certified" ? at.segments[0] : undefined;
      const pose = sg && poseAt(sg);
      if (!pose) continue;
      const moveMm = Math.hypot((pose.x[1] - pose.x[0]) / 2, (pose.y[1] - pose.y[0]) / 2) + ((pose.phi[1] - pose.phi[0]) / 2) * (s.reach + slack(s.reach)) + slack(s.reach);
      const depthMm = penetration(posed(map, piece, pose), obstacle);
      if (depthMm > 2 * moveMm + pad + 1e-9) return { at: t + dir * tiny, depthMm, seg: sg };
    }
    return null;
  };
  /** First event in [seg.from, seg.to]: a witnessed contact, an uncertainty, or none. */
  const scan = (seg: ChainSegment, depth: number, top = -1): boolean => {
    for (const [si, s] of solids.entries()) {
      const pose = poseOf(seg, s.linkId);
      if (!pose) { unresolvedEvidence.push({ obstacleId: s.partId, reason: "link-pose-missing", travel: progress(seg.from) }); return true; }
      for (const [pi, piece] of s.pieces.entries()) {
        const box = sweptBox(piece, pose, s.reach);
        // How far any point of the piece can be from where the mid pose puts it, over the segment.
        const moveMm = Math.hypot((pose.x[1] - pose.x[0]) / 2, (pose.y[1] - pose.y[0]) / 2) + ((pose.phi[1] - pose.phi[0]) / 2) * (s.reach + slack(s.reach)) + slack(s.reach);
        let mid: Convex | null = null;
        for (const o of obstacles) {
          // A top-level test this piece pair passed last run, on the same travel: the same inputs, so the same pass.
          const key = top >= 0 ? `${top}|${si}|${pi}|${pieceKey.get(o)}` : null;
          if (key !== null && reuse?.cleared.has(key)) { cleared.add(key); tests.skipped++; continue; }
          if (key !== null) tests.run++;
          if (gapPositive(box, o.box)) { if (key !== null) cleared.add(key); continue; }
          // A SAT gap on a separating axis is a lower bound on distance: when it exceeds how far
          // the piece can move from its mid pose, the pair is clear for the whole segment.
          mid ??= posed(map, piece, pose);
          if (-penetration(mid, o.piece) > (moveMm + o.pad) * (1 + 1e-9) + 1e-9) { if (key !== null) cleared.add(key); continue; }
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
          const witness = s.body.grade === "exact" && o.grade === "exact" ? lookAhead(seg, s, piece, o.piece, undefined, o.pad) : null;
          if (witness) {
            firstContact = { at: [Math.min(seg.from, witness.at), Math.max(seg.from, witness.at)], linkId: s.linkId, partId: s.partId, obstacleId: o.id, overlapMm: witness.depthMm };
            contactRef = { seg: witness.seg, s, piece, o };
          } else {
            unresolvedEvidence.push({ obstacleId: o.id, reason: s.body.grade !== "exact" ? "moving-body-is-outer" : o.grade !== "exact" ? "obstacle-is-outer" : "possible-contact-unresolved", travel: progress(seg.from) });
          }
          return true;
        }
      }
    }
    // The self pairs don't depend on the obstacles: passed at this top-level segment last run, they pass again.
    const selfKey = top >= 0 && selfPairs.length ? `${top}|self` : null;
    if (selfKey !== null && reuse?.cleared.has(selfKey)) { cleared.add(selfKey); tests.skipped++; return false; }
    if (selfKey !== null) tests.run++;
    for (const [a, b] of selfPairs) {
      const ra = relPose(seg, a, b), rb = relPose(seg, b, a);
      if (!ra || !rb) { unresolvedEvidence.push({ obstacleId: a.partId, reason: "link-pose-missing", travel: progress(seg.from) }); return true; }
      for (const pa of a.pieces) for (const pb of b.pieces) {
        // Clear when either order clears: b moving against a held at its drawn pose, or a against b.
        if (relClear(pb, b.reach, ra, pa) || relClear(pa, a.reach, rb, pb)) continue;
        const split = depth < SUBDIVIDE ? splitScan(seg, depth) : null;
        if (split !== null) return split;
        const witness = a.body.grade === "exact" && b.body.grade === "exact"
          ? lookAhead(seg, b, pb, pa.convex, (sg) => relPose(sg, a, b)) ?? lookAhead(seg, a, pa, pb.convex, (sg) => relPose(sg, b, a))
          : null;
        if (witness) {
          firstContact = { at: [Math.min(seg.from, witness.at), Math.max(seg.from, witness.at)], linkId: b.linkId, partId: b.partId, obstacleId: a.partId, overlapMm: witness.depthMm, withLinkId: a.linkId };
          selfRef = { seg: witness.seg, link: b.linkId, piece: b.pieces.indexOf(pb), other: a.linkId, opiece: a.pieces.indexOf(pa) };
        } else {
          unresolvedEvidence.push({ obstacleId: a.partId, reason: a.body.grade !== "exact" || b.body.grade !== "exact" ? `self-body-is-outer:${a.linkId}/${b.linkId}` : `self-contact-unresolved:${a.linkId}/${b.linkId}`, travel: progress(seg.from) });
        }
        return true;
      }
    }
    if (selfKey !== null) cleared.add(selfKey);
    return false;
  };
  /** Re-certify a segment in halves and scan them; null when a half won't certify. */
  const splitScan = (seg: ChainSegment, depth: number): boolean | null => {
    const mid = (seg.from + seg.to) / 2;
    const guess = Object.fromEntries(Object.entries(seg.poses).map(([id, p]) => [id, { x: (p.x[0] + p.x[1]) / 2, y: (p.y[0] + p.y[1]) / 2, deg: (p.deg[0] + p.deg[1]) / 2 }]));
    const halves = [certifyChain(spec.chain, { from: seg.from, to: mid, start: guess }), certifyChain(spec.chain, { from: mid, to: seg.to, start: guess })];
    if (!halves.every((h) => h.state === "certified")) return null;
    for (const h of halves) for (const sub of h.segments) if (scan(sub, depth + 1)) return true;
    return false;
  };
  /** First flex event in [seg.from, seg.to]: an envelope that can't be cleared, or none. */
  const scanFlex = (seg: ChainSegment, depth: number): boolean => {
    for (const f of flexParts) {
      // Each outline holds the whole part (a BLOB may declare two), so clearing any one clears it.
      // 3D: the section extruded over w grown by the edge allowance (flexWidth).
      const fw = flexWidth(f);
      const envs = flexOutlines(f, (link) => poseOf(seg, link), seg.joints).map((ring) => {
        const box = { u: [Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0]))] as I, v: [Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[1]))] as I, w: fw };
        return { box, scale: Math.max(1, box.u[1] - box.u[0], box.v[1] - box.v[0]),
          env: loftConvex(ring.map(([u, v]) => map.toWorld(u, v, fw[0])), ring.map(([u, v]) => map.toWorld(u, v, fw[1]))) };
      });
      for (const o of solidObstacles) {
        if (f.carriedBy?.includes(o.id)) continue;
        // A SAT gap is a lower bound on distance; ties and near-ties fail closed.
        if (envs.some((e) => gapPositive(e.box, o.box) || -penetration(e.env, o.piece) > 1e-6 * e.scale + o.pad)) continue;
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
  for (const [i, seg] of chainProof.segments.entries()) if (scan(seg, 0, i) || scanFlex(seg, 0)) break;

  /** Least-clearance rows (opt-in): only computed on a Clear run, else [0, +∞) for each. */
  function clearanceRows(clear: boolean): ChainClearance[] {
    const want = spec.minClearance;
    if (want === undefined) return [];
    const by = typeof want === "number" ? undefined : want.by;
    const fallback = typeof want === "number" ? want : want.mm;
    const guessOf = (seg: ChainSegment) => Object.fromEntries(Object.entries(seg.poses).map(([id, p]) => [id, { x: (p.x[0] + p.x[1]) / 2, y: (p.y[0] + p.y[1]) / 2, deg: (p.deg[0] + p.deg[1]) / 2 }]));
    const halves = (seg: ChainSegment): ChainSegment[] | null => {
      const mid = (seg.from + seg.to) / 2, start = guessOf(seg);
      const hs = [certifyChain(spec.chain, { from: seg.from, to: mid, start }), certifyChain(spec.chain, { from: mid, to: seg.to, start })];
      return hs.every((h) => h.state === "certified") ? hs.flatMap((h) => [...h.segments]) : null;
    };
    /** The chain certified over a tiny range at the segment's middle: a witness pose with almost no slop. */
    const witnessSeg = (seg: ChainSegment): ChainSegment | null => {
      const t = (seg.from + seg.to) / 2, w = Math.abs(seg.to - seg.from) * 1e-6;
      if (!(w > 0)) return null;
      const at = certifyChain(spec.chain, { from: t, to: t + dir * w, start: guessOf(seg) });
      return at.state === "certified" ? at.segments[0] ?? null : null;
    };
    const toPlaneDir = (d: P3) => { const o = map.toPlane(p3(0, 0, 0)), q = map.toPlane(d); return [q[0] - o[0], q[1] - o[1], q[2] - o[2]] as const; };
    const moving = (s: LinkSolid, piece: LinkSolid["pieces"][number]) => ({ local: piece.local, w: piece.w, slack: slack(s.reach) });
    const heldOf = new Map<Convex, ReturnType<typeof heldPlane>>();
    const held = (c: Convex) => heldOf.get(c) ?? heldOf.set(c, heldPlane(c.points.map((q) => map.toPlane(q)))).get(c)!;
    const run = (bounds: (seg: ChainSegment, cutoff: number) => { lo: number; hi: number }, required: number) => {
      const r = leastClearance(chainProof.segments, bounds, halves, { enough: required });
      return { achieved: [r.lo, r.hi] as [number, number], at: r.at ? [r.at[0], r.at[1]] as [number, number] : null };
    };
    const rows: ChainClearance[] = [];
    for (const id of [...new Set(solidObstacles.map((o) => o.id))].sort()) {
      const required = by?.[id] ?? fallback;
      if (required === undefined) continue;
      const pieces = solidObstacles.filter((o) => o.id === id);
      // Every swept box at least `required` from every piece's box: met by boxes alone, no row.
      const reachLo = reachBoxes.reduce((m, r) => Math.min(m, ...pieces.map((o) => boxGapLo(r, o.box))), Infinity);
      if (reachLo >= required && by?.[id] === undefined) continue;
      const row = { id: `chain:clearance:${id}`, obstacleId: id, required };
      if (!clear) { rows.push({ ...row, achieved: [0, Infinity], at: null }); continue; }
      // This obstacle's row over the same travel, its pieces unchanged: the same bounds.
      const rowKey = keyOf(["obstacle", id, required, pieces.map((o) => [o.grade, o.pad, o.piece])]), kept = reuse?.rows.get(rowKey);
      if (kept) { rowMemo.set(rowKey, kept); rows.push(kept); continue; }
      rows.push({ ...row, ...run((seg, cutoff) => {
        let lo = Infinity, hi = Infinity, wseg: ChainSegment | null | undefined;
        for (const s of solids) {
          const pose = poseOf(seg, s.linkId);
          if (!pose) return { lo: 0, hi: Infinity };
          for (const piece of s.pieces) {
            const swept = sweptBox(piece, pose, s.reach);
            const witness = () => {
              const wp = (wseg === undefined ? (wseg = witnessSeg(seg)) : wseg) && poseOf(wseg!, s.linkId);
              return wp ? { posed: posed(map, piece, wp), stray: strayOf(wp, s.reach) } : null;
            };
            for (const o of pieces) {
              const b = pairBounds({ moving: moving(s, piece), enclosure: pose, swept, held: o.piece, heldPlane: held(o.piece), heldBox: o.box,
                witness, toPlaneDir, exact: s.body.grade === "exact" && o.grade === "exact" }, Math.min(cutoff, hi));
              lo = Math.min(lo, b.lo - o.pad); hi = Math.min(hi, b.hi + o.pad);
            }
          }
        }
        return { lo: lo === Infinity ? 0 : lo, hi };
      }, required) });
      rowMemo.set(rowKey, rows.at(-1)!);
    }
    for (const [a, b] of selfPairs) {
      const required = by?.[`${a.linkId}/${b.linkId}`] ?? by?.[`${b.linkId}/${a.linkId}`] ?? fallback;
      if (required === undefined) continue;
      const row = { id: `chain:clearance:${a.linkId}/${b.linkId}`, obstacleId: b.partId, links: [a.linkId, b.linkId] as [string, string], required };
      if (!clear) { rows.push({ ...row, achieved: [0, Infinity], at: null }); continue; }
      // A link-against-link row depends on the travel and the two bodies alone.
      const rowKey = keyOf(["self", a.linkId, b.linkId, required]), kept = reuse?.rows.get(rowKey);
      if (kept) { rowMemo.set(rowKey, kept); rows.push(kept); continue; }
      const exact = a.body.grade === "exact" && b.body.grade === "exact";
      rows.push({ ...row, ...run((seg, cutoff) => {
        // Both orders bound the same distance (a rigid motion keeps it): take the better of each.
        const ra = relPose(seg, a, b), rb = relPose(seg, b, a);
        if (!ra || !rb) return { lo: 0, hi: Infinity };
        let lo = Infinity, hi = Infinity, wseg: ChainSegment | null | undefined;
        const wpose = (m: LinkSolid, h: LinkSolid) => (wseg === undefined ? (wseg = witnessSeg(seg)) : wseg) ? relPose(wseg!, h, m) : null;
        for (const pa of a.pieces) for (const pb of b.pieces) {
          const side = (m: LinkSolid, pm: typeof pa, rel: NonNullable<typeof ra>, h: LinkSolid, ph: typeof pa) => pairBounds({
            moving: moving(m, pm), enclosure: rel, swept: sweptBox(pm, rel, m.reach), held: ph.convex, heldPlane: held(ph.convex), heldBox: ph.box,
            witness: () => { const wp = wpose(m, h); return wp ? { posed: posed(map, pm, wp), stray: strayOf(wp, m.reach) } : null; },
            toPlaneDir, exact }, Math.min(cutoff, hi));
          const one = side(b, pb, ra, a, pa), two = side(a, pa, rb, b, pb);
          lo = Math.min(lo, Math.max(one.lo, two.lo)); hi = Math.min(hi, one.hi, two.hi);
        }
        return { lo: lo === Infinity ? 0 : lo, hi };
      }, required) });
      rowMemo.set(rowKey, rows.at(-1)!);
    }
    return rows;
  }
  /** One row per friction drive: the least traction margin e^(μβ)·T_slack/T_tight over the certified run, and over
   * the box that failed when the run halted for slip. */
  function tractionReqs() {
    if (!traction) return [];
    const run = tractionMargins(spec.chain, chainProof.segments) ?? [];
    const failed = chainProof.state === "not-proven" && chainProof.reason === "wrap-traction-slip" ? chainProof.tractionMargin : undefined;
    return (spec.chain.couplings ?? []).filter((c) => c.traction).map((c) => {
      const m = run.find((r) => r.id === c.id)?.margin, lo = Math.min(m?.[0] ?? Infinity, failed?.[0] ?? Infinity), hi = Math.min(m?.[1] ?? Infinity, failed?.[1] ?? Infinity);
      return { id: `traction-${c.id}`, requirement: `${c.id}'s rope grips its drive sheave: e^(μβ)·T_slack/T_tight over the run`, unit: "1", required: 1,
        achieved: (m || failed ? [lo, hi] : [0, Infinity]) as I };
    });
  }
  /** One row per drum with a lead sheave: limit − the largest fleet angle over the certified run (≥ 0 is met). */
  function fleetReqs() {
    if (!fleet) return [];
    const run = fleetAngles(spec.chain, chainProof.segments) ?? [];
    return (spec.chain.couplings ?? []).flatMap((c) => c.terms.filter((t) => t.drum?.fleet).map((t, _, all) => {
      const f = t.drum!.fleet!, a = run.find((r) => r.id === c.id && r.joint === t.joint)?.angle;
      return { id: all.length > 1 ? `fleet-${c.id}-${t.joint}` : `fleet-${c.id}`, requirement: `${c.id}'s rope keeps within ${f.limit}° fleet angle on drum ${t.joint}: limit − largest angle over the run`,
        unit: "°", required: 0, achieved: (a && chainProof.segments.length ? [f.limit - a[1], f.limit - a[0]] : [-Infinity, Infinity]) as I };
    }));
  }
  /** One row per declared maxPull: maxPull − the hoisting line pull over the certified run (linePulls; ≥ 0 is met). */
  function pullReqs() {
    const run = pulls ? linePulls(spec.chain, chainProof.segments) ?? [] : [];
    return (spec.chain.couplings ?? []).filter((c) => c.force?.maxPull !== undefined).map((c) => {
      const f = run.find((r) => r.id === c.id)?.pull, m = c.force!.maxPull!;
      return { id: `pull-${c.id}`, requirement: `${c.id}'s line pull while hoisting stays within ${m}: maxPull − pull over the run`, unit: "mass·g", required: 0,
        achieved: (f && chainProof.segments.length ? [m - f[1], m - f[0]] : [-Infinity, Infinity]) as I };
    });
  }
  function clearanceReqs() {
    return (clearance ?? []).map((c) => ({ id: c.id, requirement: c.links ? `least clearance between links ${c.links[0]} and ${c.links[1]} over the run` : `least clearance to ${c.obstacleId} over the run`,
      unit: "mm", required: c.required, achieved: c.achieved as I }));
  }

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
  const clearance = spec.minClearance === undefined ? null : clearanceRows(state === "clear");
  // A chain's own Clear or Blocked carries its obstacle claims (geometry/obstacle-witness.ts re-derives them).
  const claims = extra.witness || (state !== "clear" && state !== "blocked") ? undefined : (() => {
    const ids = [...new Set(solidObstacles.map((o) => o.id))];
    const ref = contactRef as { seg: ChainSegment; s: LinkSolid; piece: LinkSolid["pieces"][number]; o: (typeof solidObstacles)[number] } | null;
    const sref = selfRef as { seg: ChainSegment; link: string; piece: number; other: string; opiece: number } | null;
    return obstacleClaims({ memo: { ...(reuse ? { prev: reuse.claims } : {}), next: claimRuns }, notCovered: (spec.flex ?? []).map((f) => `flex:${f.id}`), chain: spec.chain, segments: chainProof.segments, frame: { originMm: spec.frame.originMm, plane: spec.frame.plane }, clear: state === "clear",
      bodies: solids.map((s) => ({ link: s.linkId, pieces: s.pieces.map((piece) => piece.local.map(([lx, ly], i) => [lx, ly, map.toPlane(piece.convex.points[i]!)[2]] as const)) })),
      obstacles: ids.map((id) => ({ id, pieces: solidObstacles.filter((o) => o.id === id).map((o) => ({ points: o.piece.points.map((q) => map.toPlane(q)), pad: o.pad })) })),
      ...(ref && !contact?.withLinkId ? { contact: { segment: ref.seg, link: ref.s.linkId, piece: ref.s.pieces.indexOf(ref.piece), obstacle: ref.o.id,
        opiece: solidObstacles.filter((o) => o.id === ref.o.id).indexOf(ref.o) } } : {}),
      // A Blocked run's link-against-link contact gets its certificate too (re-derived; the pair stays listed until it is).
      ...(state === "blocked" && contact?.withLinkId && sref ? { selfContact: { segment: sref.seg, link: sref.link, piece: sref.piece, other: sref.other, opiece: sref.opiece } } : {}),
      // A Clear run claims its self-contact pairs too (link against link, re-derived); otherwise they stay listed as not covered.
      ...(state === "clear" && selfContact?.checked.length ? { self: selfContact.checked }
        : { notCovered: [...(selfContact?.checked ?? []).map(([a, b]) => `self-contact:${a}/${b}`), ...(spec.flex ?? []).map((f) => `flex:${f.id}`)] }) });
  })();
  const composed = proofOf(contact ? { grade: "exact", withId: contact.obstacleId, at: contact.at[0] }
    : unresolved.length ? { grade: "outer", withId: unresolved[0]!, at: spec.from + Math.sign(spec.to - spec.from) * travel } : undefined, claims);
  // A run halted where its rope is proven to slip (the whole margin under 1): that drive's row is short.
  const slipped = chainProof.state === "not-proven" && chainProof.reason === "wrap-traction-slip" && chainProof.tractionMargin && chainProof.tractionMargin[1] < 1;
  const proof: ProofAnswer = slipped ? { ...composed, requirements: composed.requirements.map((r) => (r.id.startsWith("traction-") && r.achieved[1] < 1 ? { ...r, status: "short" as const } : r)) } : composed;
  // What the last run proved and this one didn't reach (a Blocked run stops at its contact; a Not proven one writes no
  // claims) is still true of this travel: carry it forward, for the obstacle pieces still in the scene.
  if (reuse) {
    const present = new Set(pieceKey.values());
    for (const k of reuse.cleared) {
      if (cleared.has(k)) continue;
      const parts = k.split("|");
      if (parts[1] === "self" ? selfPairs.length > 0 : present.has(parts.slice(3).join("|"))) cleared.add(k);
    }
    if (claimRuns.size === 0) for (const [k, v] of reuse.claims) claimRuns.set(k, v);
    if (rowMemo.size === 0) for (const [k, v] of reuse.rows) rowMemo.set(k, v);
  }
  const answer: ChainMoveAnswer = { kind: "chain", fold, selfContact, clearance, state, contacts: contact ? [contact] : [], firstContact: bracket, unresolved, unresolvedEvidence,
    prefix: { travel, includesLimit: limits.length === 0 && state === "clear", limits }, coverage: [...coverage, ...massing], basis, proof };
  return { answer, reused: reuse !== null, tests,
    cache: { travelKey, travelDigest: proof.witness.travelDigest ?? "", proof: rawProof, pass, reachBoxes, cleared, claims: claimRuns, rows: rowMemo } };
}

/** A body held still where an earlier sequence step left it: posed pieces, each within `pad` mm of the true body. */
export interface HeldBody { readonly id: string; readonly grade: "exact" | "outer"; readonly pieces: readonly { readonly convex: Convex; readonly pad: number }[] }

/** Each mapped part posed at a pose enclosure (link id → plane mm and radians): its pieces at the
 * enclosure's mid pose, each with the most any point can stray from there. Null for a link whose
 * body is unresolved or that has no pose. */
export function posedBodies(model: ModelState, spec: ChainMove, links: readonly MoveLink[], poses: ReadonlyMap<string, { x: I; y: I; phi: I }>): Map<string, HeldBody | null> {
  const linkIds = Object.keys(spec.links).sort(), partIds = linkIds.map((id) => spec.links[id]!);
  const { bodies } = chainMoveScene(model, { ...spec, partId: partIds[0] ?? "" }, links, partIds);
  const map = planeMap(spec.frame), out = new Map<string, HeldBody | null>();
  for (const [k, linkId] of linkIds.entries()) {
    const body = bodies.get(partIds[k]!), pose = poses.get(linkId);
    if (!body || (body.grade !== "exact" && body.grade !== "outer") || !body.pieces.length || !pose) { out.set(linkId, null); continue; }
    const s = linkSolid(map, linkId, partIds[k]!, body, spec.drawn?.[linkId] ?? spec.start[linkId] ?? { x: 0, y: 0, deg: 0 });
    const pad = strayOf(pose, s.reach) * (1 + 1e-9) + 1e-9;
    out.set(linkId, { id: partIds[k]!, grade: body.grade, pieces: s.pieces.map((piece) => ({ convex: posed(map, piece, pose), pad })) });
  }
  return out;
}

/** Rigorous least distances at one pose enclosure (geometry/chain-margin.ts pairBounds): per obstacle and per checked self-contact pair. */
export interface PoseClearance {
  readonly obstacles: readonly { readonly id: string; readonly lo: number }[];
  readonly pairs: readonly { readonly pair: readonly [string, string]; readonly lo: number }[];
  /** Why no bound could be given (an unresolved body, a flex part, a missing pose); null when every bound is given. */
  readonly problem: string | null;
}

/**
 * Lower bounds on how far each mapped body sits, at every pose in `poses` (link id → plane mm and
 * radians), from every model obstacle, and from each other for the pairs `selfContact` checks
 * (adjacent pairs skipped as in the run). The same rigorous bounds as least-clearance rows, at one
 * pose instead of over a run. Used to sweep a hand-over (move-modes.ts).
 */
export function clearanceAtPose(model: ModelState, spec: ChainMove, links: readonly MoveLink[], poses: ReadonlyMap<string, { x: I; y: I; phi: I }>): PoseClearance {
  const fail = (problem: string): PoseClearance => ({ obstacles: [], pairs: [], problem });
  if (spec.flex?.length) return fail("flex parts are not swept at a pose");
  const linkIds = Object.keys(spec.links).sort(), partIds = linkIds.map((id) => spec.links[id]!);
  const { bodies, obstacleBodies } = chainMoveScene(model, { ...spec, partId: partIds[0] ?? "" }, links, partIds);
  const map = planeMap(spec.frame);
  const solids: LinkSolid[] = [];
  for (const [k, linkId] of linkIds.entries()) {
    const body = bodies.get(partIds[k]!);
    if (!body || body.grade === "unknown" || !body.pieces.length) return fail(`${partIds[k]} has no resolved body`);
    if (!poses.has(linkId)) return fail(`${linkId} has no pose`);
    solids.push(linkSolid(map, linkId, partIds[k]!, body, spec.drawn?.[linkId] ?? spec.start[linkId] ?? { x: 0, y: 0, deg: 0 }));
  }
  const unknown = obstacleBodies.find(([, b]) => b.grade !== "exact" && b.grade !== "outer");
  if (unknown) return fail(`obstacle ${unknown[0]} is unresolved`);
  const toPlaneDir = (d: P3) => { const o = map.toPlane(p3(0, 0, 0)), q = map.toPlane(d); return [q[0] - o[0], q[1] - o[1], q[2] - o[2]] as const; };
  const bound = (s: LinkSolid, piece: LinkSolid["pieces"][number], pose: { x: I; y: I; phi: I }, held: Convex, heldBox: { u: I; v: I; w: I }, exact: boolean) =>
    pairBounds({ moving: { local: piece.local, w: piece.w, slack: slack(s.reach) }, enclosure: pose, swept: sweptBox(piece, pose, s.reach),
      held, heldPlane: heldPlane(held.points.map((q) => map.toPlane(q))), heldBox,
      witness: () => ({ posed: posed(map, piece, pose), stray: strayOf(pose, s.reach) }), toPlaneDir, exact }).lo;
  const least = new Map<string, number>();
  for (const s of solids) for (const piece of s.pieces) for (const [id, b] of obstacleBodies) for (const o of b.pieces) {
    const lo = bound(s, piece, poses.get(s.linkId)!, o, planeBoxOf(map, aabbOfPoints(o.points)), s.body.grade === "exact" && b.grade === "exact");
    least.set(id, Math.min(least.get(id) ?? Infinity, lo));
  }
  const pairs: { pair: [string, string]; lo: number }[] = [];
  if (spec.selfContact) {
    const named = spec.selfContact.pairs ?? linkIds.flatMap((a, i) => linkIds.slice(i + 1).map((b) => [a, b] as const));
    const shares = (a: string, b: string) => spec.chain.joints.some((j) => (j.a === a && j.b === b) || (j.a === b && j.b === a));
    // relativePose reads a segment's pose record (degrees): carry the enclosures through it.
    const seg = { poses: Object.fromEntries([...poses].map(([id, p]) => [id, { x: p.x, y: p.y, deg: mul(p.phi, RAD_TO_DEG) }])) } as unknown as ChainSegment;
    const seen = new Set<string>();
    for (const [a, b] of named) {
      const key = [a, b].sort().join("\u0000");
      if (a === b || seen.has(key) || (!spec.selfContact.adjacent && shares(a, b))) continue;
      seen.add(key);
      const sa = solids.find((x) => x.linkId === a), sb = solids.find((x) => x.linkId === b);
      if (!sa || !sb) return fail(`self pair ${a}/${b} is not mapped`);
      const rel = relativePose(seg, a, b, sa.p0);
      if (!rel) return fail(`self pair ${a}/${b} has no pose`);
      let lo = Infinity;
      for (const pa of sa.pieces) for (const pb of sb.pieces) lo = Math.min(lo, bound(sb, pb, rel, pa.convex, pa.box, sa.body.grade === "exact" && sb.body.grade === "exact"));
      pairs.push({ pair: [a, b], lo });
    }
  }
  return { obstacles: [...least].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([id, lo]) => ({ id, lo })), pairs, problem: null };
}
