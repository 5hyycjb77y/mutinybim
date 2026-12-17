// SPDX-License-Identifier: Apache-2.0
/**
 * checks.move kind "modal": a mode graph (geometry/mode-graph.ts) whose moving modes are chain
 * moves. Each reachable mode is checked as an ordinary chain move; the graph composes them.
 *
 * Contact switches (guard kind "contact"): the source and target are two chains over the same
 * bodies, one per contact set. The hand-over is certified here (geometry/mode-handover.ts): both
 * modes in one plane frame, the same parts on the same link ids, and every body's two poses at
 * the switch within the declared tolMm, using each body's reach from its authored solid. A mode
 * entered through a contact switch runs from the switch pose, but its parts are still drawn
 * where its source's parts are drawn (followed back from the initial mode).
 *
 * The bodies must be identical in both modes: the same parts on the same link ids, each drawn at
 * the same pose (so one link frame carries one solid), and the same flex parts. Otherwise the
 * switch is Not proven (contact-mode-switch), however close the poses.
 *
 * The gap is swept: at the source's switch pose (its certified enclosure) every body must be more
 * than tolMm from every obstacle, and checked self-contact pairs more than 2·tolMm apart (both may
 * move), as rigorous lower bounds (clearanceAtPose). Then any motion across the switch that keeps
 * each point within tolMm of where the source leaves it is clear, the target's entry pose among
 * them (gap ≤ tolMm). Otherwise contact-handover-unswept, Not proven.
 *
 * Lifted guard parameters (geometry/mode-graph.ts): a pose guard with an interval or named bound
 * is carried into its target mode as one more coupling row, `guard:<joint>`: 1·joint = the
 * carried interval (an interval offset, so every enclosure holds every admissible value). The
 * target's chain must name the joint and hold it (not free there, not its driver), and every way
 * into the target must carry the same joint; else guard-param-not-carried, Not proven. Several
 * lifted switches into one target hold the joint over the hull of their intervals.
 */
import type { ModelState } from "@permitzip/bim-kernel";
import type { Assumption } from "./geometry/moves-answer";
import { composeModes, modeAssumptions, reachModes, type HandoverEvidence, type HandoverSweep, type ModalState, type ModeGraph, type ModeReach, type ModeTransition } from "./geometry/mode-graph";
import { certifyHandover, poseAtEnd } from "./geometry/mode-handover";
import type { Pose } from "./geometry/chain";
import { checkChainMove, clearanceAtPose, type ChainMove, type ChainMoveAnswer } from "./move-chain";
import { chainMoveScene, type MoveLink } from "./moves";

export * from "./geometry/mode-graph";
export { certifyHandover, poseAtEnd, type Handover, type HandoverSide } from "./geometry/mode-handover";
/** checks.move kind "modal": a mode graph whose moving modes are chain moves. */
export interface ModalMove {
  readonly kind: "modal";
  readonly initial: string;
  readonly modes: readonly { readonly id: string; readonly free: readonly string[]; readonly move?: ChainMove }[];
  readonly transitions: readonly ModeTransition[];
  /** Named guard parameters (intervals), shared by every pose guard that names one. */
  readonly params?: ModeGraph["params"];
}
export interface ModalMoveAnswer {
  readonly kind: "modal";
  readonly state: ModalState;
  readonly modes: readonly { readonly id: string; readonly reachable: boolean; readonly answer: ChainMoveAnswer | null }[];
  readonly transitions: ModeReach["transitions"];
  readonly reasons: ModeReach["reasons"];
  /** Every assumption the answer rests on: each mode's, then the assumed guards and proven contact switches. */
  readonly assumes: readonly Assumption[];
}

type Mode = ModalMove["modes"][number];
const sameFrame = (a: ChainMove["frame"], b: ChainMove["frame"]) => a.plane === b.plane && a.originMm.every((v, i) => v === b.originMm[i]);
const sameLinks = (a: ChainMove["links"], b: ChainMove["links"]) => {
  const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k] === b[k]);
};

/** Each mapped body's reach from its link origin as drawn (mm): the largest in-plane distance of its solid's points. */
export function bodyReaches(model: ModelState, move: ChainMove, drawn: Readonly<Record<string, Pose>>, links: readonly MoveLink[]): Record<string, number> {
  const ids = Object.keys(move.links).sort(), partIds = ids.map((id) => move.links[id]!);
  const { bodies } = chainMoveScene(model, { partId: partIds[0] ?? "" }, links, partIds);
  const [ox, oy, oz] = move.frame.originMm;
  const toPlane = (p: { x: number; y: number; z: number }): [number, number] =>
    move.frame.plane === "xz" ? [p.x - ox, p.z - oz] : move.frame.plane === "yz" ? [p.y - oy, p.z - oz] : [p.x - ox, p.y - oy];
  const out: Record<string, number> = {};
  ids.forEach((id, k) => {
    const body = bodies.get(partIds[k]!), p0 = drawn[id];
    // An unresolved body has no reach: Infinity fails the hand-over closed.
    if (!body || body.grade === "unknown" || !body.pieces.length || !p0) { out[id] = Infinity; return; }
    let r = 0;
    for (const c of body.pieces) for (const q of c.points) { const [u, v] = toPlane(q); r = Math.max(r, Math.hypot(u - p0.x, v - p0.y)); }
    out[id] = r * (1 + 1e-12) + 1e-9;
  });
  return out;
}

export function checkModalMove(model: ModelState, spec: ModalMove, links: readonly MoveLink[]): ModalMoveAnswer {
  const byId = new Map(spec.modes.map((m) => [m.id, m]));
  // Where each mode's parts are drawn: its own start, unless it is entered through a contact switch
  // (first in breadth-first order from the initial mode), when it is its source's.
  const drawn = new Map<string, Readonly<Record<string, Pose>>>();
  const init = byId.get(spec.initial);
  if (init?.move) drawn.set(init.id, init.move.drawn ?? init.move.start);
  for (const queue = [spec.initial], seen = new Set(queue); queue.length;) {
    const at = queue.shift()!;
    for (const t of spec.transitions.filter((x) => x.from === at)) {
      const to = byId.get(t.to);
      if (!to || seen.has(to.id)) continue;
      seen.add(to.id); queue.push(to.id);
      const src = drawn.get(at);
      if (to.move) drawn.set(to.id, t.guard.kind === "contact" && src ? src : to.move.drawn ?? to.move.start);
    }
  }
  // Lifted guards carried into their targets (filled once the graph is reached, below).
  const carry = new Map<string, { joint: string; iv: [number, number] }>();
  const moveOf = (m: Mode): ChainMove | undefined => {
    if (!m.move) return undefined;
    const c = carry.get(m.id), chain = c ? { ...m.move.chain, couplings: [...(m.move.chain.couplings ?? []), { id: `guard:${c.joint}`, terms: [{ joint: c.joint, ratio: 1 }], offset: c.iv }] } : m.move.chain;
    return { ...m.move, ...(c ? { chain } : {}), ...(drawn.has(m.id) ? { drawn: drawn.get(m.id)! } : {}) };
  };

  /** Sweep a certified hand-over: the source's switch pose, every body grown by tol, clear. */
  const sweep = (a: ChainMove, da: Readonly<Record<string, Pose>>, src: Parameters<typeof poseAtEnd>[0], tol: number): HandoverSweep => {
    const at = poseAtEnd(src);
    if ("detail" in at) return { ok: false, clearMm: 0, detail: `source: ${at.detail}` };
    const c = clearanceAtPose(model, { ...a, drawn: da }, links, at.poses);
    if (c.problem) return { ok: false, clearMm: 0, detail: c.problem };
    // Fail closed on float ties, as the chain scan does.
    const beats = (lo: number, need: number) => lo > need * (1 + 1e-9) + 1e-9;
    const short = c.obstacles.find((o) => !beats(o.lo, tol)) ?? c.pairs.find((p) => !beats(p.lo, 2 * tol));
    const clearMm = Math.min(Infinity, ...c.obstacles.map((o) => o.lo), ...c.pairs.map((p) => p.lo / 2));
    if (short) return { ok: false, clearMm, detail: "id" in short
      ? `${short.id} may come within ${short.lo} mm of a body at the switch pose, not more than the declared ${tol} mm`
      : `links ${short.pair.join("/")} may come within ${short.lo} mm of each other at the switch pose, not more than twice the declared ${tol} mm` };
    return { ok: true, clearMm, detail: `every body at the switch pose is at least ${clearMm} mm clear, more than the declared ${tol} mm` };
  };
  const handovers = new Map<string, HandoverEvidence>();
  for (const t of spec.transitions) {
    if (t.guard.kind !== "contact") continue;
    const a = byId.get(t.from)?.move, b = byId.get(t.to)?.move, g = t.guard, name = `${t.from}->${t.to}`;
    if (!a || !b) { handovers.set(name, { ok: false, gapMm: Infinity, tolMm: g.tolMm ?? null, detail: "a contact switch joins two moving modes" }); continue; }
    if (!sameFrame(a.frame, b.frame) || !sameLinks(a.links, b.links)) {
      handovers.set(name, { ok: false, gapMm: Infinity, tolMm: g.tolMm ?? null, detail: "both modes must share one plane frame and map the same parts to the same link ids" });
      continue;
    }
    const da = drawn.get(t.from) ?? a.start, db = drawn.get(t.to) ?? b.drawn ?? b.start;
    const moved = Object.keys(a.links).sort().find((id) => { const p = da[id], q = db[id]; return !p || !q || p.x !== q.x || p.y !== q.y || p.deg !== q.deg; });
    if (moved !== undefined || JSON.stringify(a.flex ?? []) !== JSON.stringify(b.flex ?? [])) {
      handovers.set(name, { ok: false, gapMm: Infinity, tolMm: g.tolMm ?? null, detail: moved !== undefined
        ? `the bodies must be identical in both modes: ${moved} is drawn at ${JSON.stringify(da[moved] ?? null)} in ${t.from} and ${JSON.stringify(db[moved] ?? null)} in ${t.to}`
        : "the bodies must be identical in both modes: their flex parts differ" });
      continue;
    }
    const run = (m: ChainMove) => ({ from: m.from, to: m.to, start: m.start, ...m.steps });
    const src = { chain: a.chain, run: run(a), at: g.at };
    const h = certifyHandover(src, { chain: b.chain, run: run(b), at: g.enter ?? b.from }, bodyReaches(model, a, da, links), g.tolMm);
    handovers.set(name, h.ok ? { ...h, swept: sweep(a, da, src, h.tolMm!) } : h);
  }

  /** The driver joint's own value at a run value: with several drivers the run is t on their path. */
  const driverAt = (m: ChainMove, x: number) => { const d = m.chain.drivers?.[0]; return d ? d.from + x * (d.to - d.from) : x; };
  const graph: ModeGraph = {
    initial: spec.initial, transitions: spec.transitions, ...(spec.params ? { params: spec.params } : {}),
    modes: spec.modes.map((m) => ({ id: m.id, free: m.free, ...(m.move ? { start: { joint: m.move.chain.driver, value: driverAt(m.move, m.move.from) }, end: { joint: m.move.chain.driver, value: driverAt(m.move, m.move.to) } } : {}) })),
  };
  const reached = reachModes(graph, handovers), reachable = new Set(reached.reachable);
  const notCarried: ModeReach["reasons"][number][] = [];
  for (const t of reached.transitions) {
    if (!t.lifted?.carried || t.evidence !== "proven") continue;
    const to = byId.get(t.to), joint = t.lifted.joint, name = `${t.from}->${t.to}`;
    if (!to?.move) continue; // a rest mode holds nothing
    const otherEntry = spec.initial === t.to || reached.transitions.some((x) => x.to === t.to && !(x.evidence === "proven" && x.lifted?.carried && x.lifted.joint === joint));
    if (!to.move.chain.joints.some((j) => j.id === joint) || to.free.includes(joint) || to.move.chain.driver === joint
      || (to.move.chain.drivers ?? []).some((d) => d.joint === joint) || otherEntry) { notCarried.push({ transition: name, reason: "guard-param-not-carried" }); continue; }
    const had = carry.get(t.to), iv = t.lifted.carried;
    carry.set(t.to, { joint, iv: had ? [Math.min(had.iv[0], iv[0]), Math.max(had.iv[1], iv[1])] : [iv[0], iv[1]] });
  }
  const reach: ModeReach = notCarried.length ? { ...reached, reasons: [...reached.reasons, ...notCarried] } : reached;
  const modes = spec.modes.map((m) => { const mv = moveOf(m); return { id: m.id, reachable: reachable.has(m.id), answer: mv && reachable.has(m.id) ? checkChainMove(model, mv, links) : null }; });
  const states = new Map(modes.filter((m) => m.answer).map((m) => [m.id, m.answer!.state] as const));
  const seen = new Set<string>(), assumes: Assumption[] = [];
  for (const a of [...modes.flatMap((m) => m.answer?.proof.assumes ?? []), ...modeAssumptions(reach)]) if (!seen.has(a.id)) { seen.add(a.id); assumes.push(a); }
  return { kind: "modal", state: composeModes(reach, states), modes, transitions: reach.transitions, reasons: reach.reasons, assumes };
}
