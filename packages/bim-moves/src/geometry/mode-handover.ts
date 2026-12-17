// SPDX-License-Identifier: Apache-2.0
/**
 * A contact-mode switch, certified (workshop: cam-and-curved-tracks.md §6, roadmap contradiction 1).
 *
 * One chain certifies one set of contacts. When the contact changes (a roller leaves its flat
 * track for a drop ramp, a follower lands on a second lobe) the run stops: contact-mode-switch.
 * Here the switch becomes a transition between two modes, each its own chain over the same
 * bodies, and the hand-over pose is proven:
 *
 *  1. The source run is certified up to the switch value `at` (one end of its range), and the
 *     target run from the value it is entered at (one end of its range). Each side's pose at
 *     that end is enclosed on the run's own certified branch: the last segment's re-certified
 *     end, or, at a run's start, a short run's enclosure that lies inside the first segment's
 *     uniqueness box X (so it holds the same root).
 *  2. Every mapped body is the same link id in both chains (one body frame in every mode).
 *  3. For each body, every point moves at most gap = |ΔO| + |Δφ|·R between the two poses
 *     (rigid motion: |R(φa)q − R(φb)q| = 2|sin(Δφ/2)|·|q| ≤ |Δφ|·|q|), with R the body's reach
 *     from its link origin, all in outward-rounded intervals. The switch is proven when that
 *     gap is at most the declared hand-over tolerance tolMm.
 *
 * Why a tolerance and never zero: two contact sets meeting at one pose is an equality between
 * two constraint manifolds, which interval enclosures can show only to within their width.
 * Real switches have it too (lead-ins, chamfers, roller play), so it must be declared, the same
 * rule as track-play: no silent zero. Undeclared, the switch stays Not proven.
 *
 * What it does not prove: the motion across the gap itself (≤ tolMm per point) is not swept, so
 * a Clear through a switch lists that as an assumption. Pure: no model, no kernel.
 */
import { certifyChain, type ChainRun, type PlanarChain } from "./chain";
import { add, mul, pt, sqr, sqrtI, sub, type I } from "./interval";

export interface HandoverSide {
  readonly chain: PlanarChain;
  /** The mode's own run (from, to, start, steps), as its chain check runs it. */
  readonly run: ChainRun;
  /** Where the switch happens on this side: run.from or run.to. */
  readonly at: number;
}
export interface Handover {
  readonly ok: boolean;
  /** Upper bound on how far any point of any body moves between the two poses (mm); Infinity if not enclosed. */
  readonly gapMm: number;
  readonly tolMm: number | null;
  readonly detail: string;
}
type PoseI = { x: I; y: I; phi: I };

const within = (a: I, b: I) => a[0] >= b[0] && a[1] <= b[1];
const meet = (a: I, b: I): I => [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
const mag = (x: I) => Math.max(Math.abs(x[0]), Math.abs(x[1]));

/** The pose enclosure of every moving link at `side.at`, on the branch the mode's run follows. */
export function poseAtEnd(side: HandoverSide): { poses: Map<string, PoseI> } | { detail: string } {
  const { chain, run, at } = side;
  if (run.from === run.to) return { detail: "the mode's run is empty" };
  const moving = chain.links.map((l) => l.id).filter((id) => id !== chain.ground);
  const poses = (u: readonly I[]) => new Map(moving.map((id, k) => [id, { x: u[3 * k]!, y: u[3 * k + 1]!, phi: u[3 * k + 2]! }]));
  if (at === run.to) {
    const p = certifyChain(chain, run);
    if (p.state !== "certified" || !p.segments.length) return { detail: `the run is not certified to ${at}${p.state === "not-proven" ? ` (${p.reason})` : ""}` };
    return { poses: poses(p.segments.at(-1)!.end) };
  }
  if (at === run.from) {
    // The first segment's K holds the root at `from`, but loosely (it spans a whole step). A short
    // run from the same start is tight; it holds the same root if it lies in the first box X.
    const p = certifyChain(chain, run), first = p.segments[0];
    if (!first) return { detail: `no certified segment at ${at}` };
    const span = Math.abs(run.to - run.from), d = Math.sign(run.to - run.from) * Math.min(span, Math.max(span * 1e-9, Math.abs(run.from) * 1e-12));
    const q = certifyChain(chain, { ...run, to: run.from + d, maxStep: Math.abs(d) }), tight = q.segments[0];
    if (!tight || !tight.u.every((v, i) => within(v, first.box[i]!))) return { poses: poses(first.u) };
    return { poses: poses(tight.u.map((v, i) => meet(v, first.u[i]!))) };
  }
  return { detail: `${at} is not an end of the mode's run [${run.from}, ${run.to}]` };
}

/**
 * Certify a hand-over from `src` (at its switch value) to `dst` (at its entry value) for the bodies
 * `reach` names (link id → the body's reach from its link origin, mm). Both chains must move every
 * named body; `tolMm` must be declared.
 */
export function certifyHandover(src: HandoverSide, dst: HandoverSide, reach: Readonly<Record<string, number>>, tolMm: number | undefined): Handover {
  const fail = (detail: string, gapMm = Infinity): Handover => ({ ok: false, gapMm, tolMm: tolMm ?? null, detail });
  if (tolMm === undefined || !(Number.isFinite(tolMm) && tolMm >= 0)) return fail("no hand-over tolerance declared (tolMm): two contact sets meet at one pose only to within a declared tolerance");
  const ids = Object.keys(reach).sort();
  if (!ids.length) return fail("no bodies to hand over");
  const a = poseAtEnd(src), b = poseAtEnd(dst);
  if ("detail" in a) return fail(`source: ${a.detail}`);
  if ("detail" in b) return fail(`target: ${b.detail}`);
  let gap = 0, worst = "";
  for (const id of ids) {
    const pa = a.poses.get(id), pb = b.poses.get(id), r = reach[id]!;
    if (!pa || !pb) return fail(`${id} is not a moving link of both chains`);
    if (!(Number.isFinite(r) && r >= 0)) return fail(`${id} has no finite reach`);
    const dO = sqrtI(add(sqr(sub(pa.x, pb.x)), sqr(sub(pa.y, pb.y))));
    const g = add(dO, mul(pt(mag(sub(pa.phi, pb.phi))), pt(r)))[1];
    if (!(g <= gap)) { gap = g; worst = id; }
  }
  if (!(gap <= tolMm)) return fail(`${worst} may move up to ${gap} mm across the switch, more than the declared ${tolMm} mm`, gap);
  return { ok: true, gapMm: gap, tolMm, detail: `every body within ${gap} mm across the switch (declared ${tolMm} mm)` };
}
