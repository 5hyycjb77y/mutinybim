// SPDX-License-Identifier: Apache-2.0
/**
 * checks.move kind "pave": a whole box of driver space at once (a crane's or an arm's reach map).
 *
 * The chain lists `drivers` (each one axis of the box, from its `from` to its `to`); geometry/chain.ts
 * paveChain paves the box with cells, each a Krawczyk proof that the chain closes at exactly one pose
 * for every driver setting in it, all of them joined face to face into one branch. Over each certified
 * cell every mapped part (drawn at the chain's pose at `start`, listed as an assumption) is tested
 * against every model obstacle with the checker's own tests (geometry/obstacle-claims.ts paveCellClaim):
 *
 *  - clear: a separating axis for every body piece and obstacle piece over the cell's whole pose enclosure;
 *  - blocked: a witnessed overlap (a vertex strictly inside, or two edges crossing, exact prisms on
 *    both sides) at every pose in the cell;
 *  - neither: the cell is split while it is wider than minWidth, then left Not proven (possible contact).
 *
 * A cell the paving could not certify is Not proven too. The answer lists every cell with its verdict and
 * says "every pose in the box is clear" only when every cell is. Its verdict: blocked when any cell is
 * (contact is witnessed somewhere in the box), clear when every cell is, else not_proven.
 *
 * The witness (kind "pave") carries the cells as its segments and a claim per cell; checkWitness re-checks
 * the cells with chain-witness.ts checkChainPaving (tiling, each cell, every face joined) and re-derives
 * every cell's claim with obstacle-witness.ts checkPaveClaims. Unresolved obstacles and bodies are listed
 * as not covered and keep the box Not proven. Flex parts are not part of this kind.
 *
 * Self-contact is opt-in, as for a chain: `selfContact` names pairs of mapped links whose parts must not
 * meet (default every pair; pairs sharing a joint skipped unless `adjacent`, the skip an assumption). A
 * clear cell then also names an axis separating each pair's pieces, both posed over the cell; a cell where
 * a vertex of one lies strictly inside the other at every pose (exact bodies) is blocked with both links
 * named. The arm folded into itself is refused like any other contact.
 */
import type { ModelState } from "@permitzip/bim-kernel";
import { paveChain, type PaveCell, type PaveCellCertified, type PlanarChain, type Pose } from "./geometry/chain";
import { paveCellClaim } from "./geometry/obstacle-claims";
import type { ObstacleClaims, PaveCellClaim, PaveObstacleClaims } from "./geometry/obstacle-witness";
import { composeAnswer, type Assumption, type MoveAnswer as ProofAnswer, type MoveReason } from "./geometry/moves-answer";
import { ADJACENT_MAY_TOUCH, linkSolid, planeMap, type ChainPlane, type ChainSelfPairs, type LinkSolid } from "./move-chain";
import { chainMoveScene, type MoveAnswer, type MoveLink } from "./moves";

export interface PaveMove {
  kind: "pave";
  /** A planar chain with `drivers`: each driver is one axis of the box, from its from to its to. */
  chain: PlanarChain;
  frame: { originMm: readonly [number, number, number]; plane: ChainPlane };
  /** Chain link id → part id. The ground link is not listed: it does not move. */
  links: Readonly<Record<string, string>>;
  /** A guess at each moving link's pose at `at`, in plane mm and degrees: picks the branch. Parts are drawn there. */
  start: Readonly<Record<string, Pose>>;
  /** Where the start is, t in [0, 1] per driver (default all 0: every driver at its from). */
  at?: readonly number[];
  /** Cells per axis to begin with (a power of two, default 4); the smallest cell (a power of two, default 1/64); most cells tried. */
  grid?: number;
  minWidth?: number;
  budget?: number;
  /** Opt-in link-against-link check, as for kind chain. */
  selfContact?: { pairs?: readonly (readonly [string, string])[]; adjacent?: boolean };
}
export type PaveCellVerdict = "clear" | "blocked" | "not_proven";
export interface PaveMoveCell {
  /** The cell in t, one interval per driver. */
  t: [number, number][];
  /** The same cell in driver units (degrees for a hinge, mm for a slide), one interval per driver. */
  drivers: [number, number][];
  verdict: PaveCellVerdict;
  /** Blocked: the link and obstacle in contact (for a self-contact, obstacleId is the other link's part and withLinkId that link). */
  linkId?: string;
  obstacleId?: string;
  withLinkId?: string;
  /** Not proven: why (a solver halt, or possible-contact). */
  reason?: string;
}
export interface PaveMoveAnswer extends Pick<MoveAnswer, "state" | "coverage" | "basis" | "unresolved"> {
  kind: "pave";
  /** The driver joints, in box-axis order. */
  axes: string[];
  cells: PaveMoveCell[];
  /** The self-contact pairs, when the spec asks for the check; null otherwise. */
  selfContact: ChainSelfPairs | null;
  count: { clear: number; blocked: number; notProven: number };
  /** Every cell certified and clear of every obstacle: every pose in the box is. */
  everyPoseClear: boolean;
  summary: string;
  unresolvedEvidence: { obstacleId: string; reason: string }[];
  proof: ProofAnswer;
}

export const DRAWN_AT_START: Assumption = {
  id: "parts-drawn-at-start",
  statement: "Each mapped part is drawn at the chain's pose at the paving's start.",
};

const halt = (r: string | undefined): MoveReason => (r === "cell-budget" ? "segment-budget" : (r ?? "bind-or-unresolved") as MoveReason);

export function checkPaveMove(model: ModelState, spec: PaveMove, links: readonly MoveLink[]): PaveMoveAnswer {
  const linkIds = Object.keys(spec.links).sort();
  const partIds = linkIds.map((id) => spec.links[id]!);
  const { bodies, obstacleBodies, basis, note, massing, coverage } = chainMoveScene(model, { ...spec, partId: partIds[0] ?? "" }, links, partIds);
  const map = planeMap(spec.frame);
  const unresolvedEvidence: PaveMoveAnswer["unresolvedEvidence"] = [];
  const drivers = spec.chain.drivers ?? [];
  for (const [id, b] of obstacleBodies) coverage.push({ id, grade: b.grade, reason: note(id, b.reason) });
  for (const [id, b] of obstacleBodies) if (b.grade === "unknown") unresolvedEvidence.push({ obstacleId: id, reason: b.reason });
  const solids: LinkSolid[] = [];
  for (const [k, linkId] of linkIds.entries()) {
    const body = bodies.get(partIds[k]!)!;
    if (linkId === spec.chain.ground || !spec.chain.links.some((l) => l.id === linkId) || !spec.start[linkId]) {
      unresolvedEvidence.push({ obstacleId: partIds[k]!, reason: "link-not-in-chain-or-no-start-pose" });
      continue;
    }
    if (body.grade === "unknown") { unresolvedEvidence.push({ obstacleId: partIds[k]!, reason: body.reason }); continue; }
    solids.push(linkSolid(map, linkId, partIds[k]!, body, spec.start[linkId]!));
  }
  const exactLink = new Set(solids.filter((s) => s.body.grade === "exact").map((s) => s.linkId));
  const known = obstacleBodies.filter(([, b]) => b.grade === "exact" || b.grade === "outer");
  const exactObstacle = new Set(known.filter(([, b]) => b.grade === "exact").map(([id]) => id));
  const claimBodies: ObstacleClaims["bodies"] = solids.map((s) => ({ link: s.linkId, pieces: s.pieces.map((piece) => piece.local.map(([lx, ly], i) => [lx, ly, map.toPlane(piece.convex.points[i]!)[2]] as const)) }));
  const ids = [...new Set(known.map(([id]) => id))];
  const claimObstacles: ObstacleClaims["obstacles"] = ids.map((id) => ({ id, pieces: known.filter(([k]) => k === id).flatMap(([, b]) => b.pieces.map((p) => ({ points: p.points.map((q) => map.toPlane(q)), pad: 0 }))) }));
  const exact = (link: string, obstacle?: string) => exactLink.has(link) && (obstacle === undefined || exactObstacle.has(obstacle));
  const assumed: Assumption[] = [DRAWN_AT_START];
  const selfContact: ChainSelfPairs | null = spec.selfContact ? { checked: [], skipped: [] } : null;
  if (spec.selfContact && selfContact) {
    const named = spec.selfContact.pairs ?? linkIds.flatMap((a, i) => linkIds.slice(i + 1).map((b) => [a, b] as const));
    const shares = (a: string, b: string) => spec.chain.joints.some((j) => (j.a === a && j.b === b) || (j.a === b && j.b === a));
    const seen = new Set<string>();
    for (const [a, b] of named) {
      const key = [a, b].sort().join("\u0000");
      if (a === b || seen.has(key)) continue;
      seen.add(key);
      if (!spec.links[a] || !spec.links[b]) { unresolvedEvidence.push({ obstacleId: spec.links[a] ?? a, reason: `self-pair-link-not-mapped:${a}/${b}` }); continue; }
      if (!spec.selfContact.adjacent && shares(a, b)) { selfContact.skipped.push({ pair: [a, b], reason: "adjacent" }); continue; }
      selfContact.checked.push([a, b]);
    }
    if (selfContact.skipped.length) assumed.push(ADJACENT_MAY_TOUCH);
  }
  const selfPairs = (selfContact?.checked ?? []).filter(([a, b]) => solids.some((x) => x.linkId === a) && solids.some((x) => x.linkId === b));

  const claimOf = new WeakMap<PaveCellCertified, PaveCellClaim>();
  const judge = (cell: PaveCellCertified) => {
    const c = paveCellClaim(spec.chain, cell, claimBodies, claimObstacles, exact, selfPairs);
    claimOf.set(cell, c);
    return c.verdict === "not_proven" ? "split" as const : "keep" as const;
  };
  const paving = paveChain(spec.chain, { start: spec.start, ...(spec.at ? { at: spec.at } : {}), ...(spec.grid !== undefined ? { grid: spec.grid } : {}),
    minWidth: spec.minWidth ?? 1 / 64, ...(spec.budget !== undefined ? { budget: spec.budget } : {}) }, judge);
  const claims: PaveCellClaim[] = paving.cells.map((c) => c.state !== "certified" ? { verdict: "not_proven" } : claimOf.get(c) ?? paveCellClaim(spec.chain, c, claimBodies, claimObstacles, exact, selfPairs));
  const unresolved = [...new Set(unresolvedEvidence.map((e) => e.obstacleId))].sort();
  const inDrivers = (t: readonly (readonly [number, number])[]) => t.map((x, i) => {
    const d = drivers[i]!, a = d.from + x[0] * (d.to - d.from), b = d.from + x[1] * (d.to - d.from);
    return [Math.min(a, b), Math.max(a, b)] as [number, number];
  });
  const cells: PaveMoveCell[] = paving.cells.map((c: PaveCell, i) => {
    const base = { t: c.t.map((x) => [x[0], x[1]] as [number, number]), drivers: inDrivers(c.t) };
    const k = claims[i]!;
    if (c.state !== "certified") return { ...base, verdict: "not_proven", reason: c.reason };
    if (k.verdict === "blocked" && "other" in k) return { ...base, verdict: "blocked", linkId: k.link, obstacleId: spec.links[k.other]!, withLinkId: k.other };
    if (k.verdict === "blocked") return { ...base, verdict: "blocked", linkId: k.link, obstacleId: k.obstacle };
    if (k.verdict === "clear") return unresolved.length ? { ...base, verdict: "not_proven", reason: `unresolved:${unresolved[0]}` } : { ...base, verdict: "clear" };
    return { ...base, verdict: "not_proven", reason: "contact-possible" };
  });
  const count = { clear: cells.filter((c) => c.verdict === "clear").length, blocked: cells.filter((c) => c.verdict === "blocked").length, notProven: 0 };
  count.notProven = cells.length - count.clear - count.blocked;
  const everyPoseClear = cells.length > 0 && count.clear === cells.length && paving.state === "certified";
  const witnessClaims: PaveObstacleClaims = { frame: { originMm: spec.frame.originMm, plane: spec.frame.plane }, bodies: claimBodies, obstacles: claimObstacles, cells: claims,
    notCovered: unresolved.map((id) => `unresolved:${id}`), ...(selfContact ? { selfPairs } : {}) };
  const certified = paving.state === "certified" && paving.cells.length > 0;
  const firstBlocked = cells.find((c) => c.verdict === "blocked"), firstOpen = cells.find((c) => c.verdict === "not_proven" && (c.reason === "contact-possible" || c.reason?.startsWith("unresolved:")));
  const composed = composeAnswer({
    travel: { kind: "pave", params: spec.chain, driver: { joint: drivers.map((d) => d.joint).join("+"), unit: "t", from: 0, to: 1 }, certified, certifiedTo: certified ? 1 : 0,
      ...(certified ? {} : { halt: { reason: halt(paving.reason), detail: paving.detail ?? `${paving.cells.filter((c) => c.state !== "certified").length} of ${paving.cells.length} cells not certified` } }),
      segments: paving.cells, obstacles: witnessClaims },
    declared: assumed, needs: assumed.map((a) => a.id),
    ...(firstBlocked ? { contact: { grade: "exact" as const, withId: firstBlocked.obstacleId!, at: 0 } }
      : firstOpen || unresolved.length ? { contact: { grade: "outer" as const, withId: unresolved[0] ?? "contact-possible", at: 0 } } : {}),
  });
  // A box has no single contact value: name the cell instead of a driver value.
  const where = (c: PaveMoveCell) => c.drivers.map((x, i) => `${drivers[i]!.joint} [${x[0]}, ${x[1]}]`).join(", ");
  const proof: ProofAnswer = { ...composed, reasons: composed.reasons.map((r) =>
    r.reason === "contact" && firstBlocked ? { reason: r.reason, detail: `${firstBlocked.obstacleId} in the cell ${where(firstBlocked)}` }
      : r.reason === "contact-possible" && firstOpen ? { reason: r.reason, detail: `${firstOpen.reason === "contact-possible" ? "possible contact" : firstOpen.reason} in the cell ${where(firstOpen)}` } : r) };
  const state: PaveMoveAnswer["state"] = proof.verdict === "not_proven" ? "not-proven" : proof.verdict;
  const summary = everyPoseClear ? `every pose in the box is clear (${cells.length} cells)`
    : `${count.clear} clear, ${count.blocked} blocked, ${count.notProven} not proven of ${cells.length} cells`;
  return { kind: "pave", axes: drivers.map((d) => d.joint), cells, selfContact, count, everyPoseClear, summary, state, unresolved, unresolvedEvidence, coverage: [...coverage, ...massing], basis, proof };
}
