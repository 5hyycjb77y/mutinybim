// SPDX-License-Identifier: Apache-2.0
/**
 * Moves proofs across IFC, the bim-lint side (Moves roadmap step 10). bim-ifc's kinematics.ts writes
 * and reads the `MutinyBIM_MoveProof` set; it can't import bim-lint, so the two ends meet here in
 * plain data (the shapes below match bim-ifc's `MoveProofRecord` and `ImportedMoveProof`).
 *
 *  - `moveProofRecord(elementId, answer)`: a Moves answer as the record the exporter writes.
 *  - `recheckImportedProof(imported)`: an imported proof reads Not proven ("imported-not-rechecked")
 *    until this runs. It parses the witness, checks the set's digest against it, re-checks it with
 *    the kind's independent checker (`checkWitness`: digest, then a checker that does not import the
 *    solver), and refuses any summary field that disagrees with the witness. Only then is the
 *    reported verdict restored. It is never upgraded: a reported Not proven stays Not proven.
 *
 * What a re-check covers depends on the witness. A vehicle (path) witness carries every obstacle pair
 * and any contact, so Clear and Blocked are both re-derived from it. So does a chain witness with
 * obstacle claims (geometry/obstacle-witness.ts): a separating axis per body piece, obstacle piece and
 * segment for Clear, a witnessed overlap for Blocked; a forged axis or overlap is refused. What those
 * claims list as not covered (self-contact pairs, flex envelopes) is carried. A Blocked run whose first contact is
 * link against link carries that contact's certificate too (`selfContact`), so it is re-derived, not carried.
 * A paving witness (kind "pave") is re-derived cell by cell: the cells tile the box, and each cell's clear axes
 * or witnessed overlap re-check; a Clear must clear every pose in the box and a Blocked must hold a blocked cell.
 * A fold or latch witness, or a chain witness without claims, carries the travel only: its obstacle clearance
 * (for Clear) or its contact (for Blocked) is listed under `carried`, never passed off as re-checked.
 *
 * The witness's geometry is its own. Given `receiving` (the receiving model's solids per element id
 * and a tolerance), a chain witness's obstacles are compared with that model: each obstacle piece must
 * match one of the element's convex pieces, every vertex within the tolerance both ways, or the proof
 * is refused ("model-mismatch": it holds for the sender's model, not this one). Without it, or for the
 * moving bodies and for obstacles the witness doesn't list, the match is carried.
 *
 * GlobalIds (Moves proofs, part three). The record lists the elements the witness names (`Elements`: each obstacle,
 * and each moving body with its link and drawn pose when `moveProofRecord` is given the move's scene), and the
 * exporter writes each one's GlobalId in the file. When the receiving model can be searched by GlobalId
 * (`byGlobalId`), the re-check matches every listed element there instead of by model id: one that isn't there is
 * refused ("model-missing"); an obstacle or a moving body (its pieces placed at its drawn pose) whose geometry
 * differs beyond the tolerance is refused ("model-mismatch"). Given `elements`, it also lists every element of the
 * receiving model within `nearMm` of the bodies' swept region (an outer box over every certified segment) that the
 * witness doesn't name, as carried `model-extra-near:<GlobalId>`: the witness says nothing about them, and saying
 * they are clear would take a new solve.
 */
import { canonicalJson } from "@permitzip/bim-kernel";
import { graphDrawing, readGraph, sameGraphSolid, type GraphRequest, type GraphWitness } from "./geometry/joint-graph-witness";
import { tierSha } from "./geometry/tier-pave-witness";
import { WITNESS_SCHEMA, checkWitness, type MoveAnswer, type MoveVerdict, type MoveWitness } from "./geometry/moves-answer";
import type { PathWitnessSegment } from "./geometry/path-witness";
import type { ObstacleClaims, PaveObstacleClaims } from "./geometry/obstacle-witness";

export const MOVES_PRODUCER = "MutinyBIM Moves (bim-lint checks.move)";

/** An element the witness names, as the record lists it (structurally bim-ifc's `MoveProofElement`). */
export interface ProofElementData {
  readonly id: string;
  readonly role: "body" | "obstacle";
  readonly link?: string;
  readonly drawn?: { readonly x: number; readonly y: number; readonly deg: number };
  readonly globalId?: string;
}
/** A chain or paving move's scene: which part each link is, and where it is drawn (`drawn`, else `start`). */
export interface ProofScene {
  readonly links: Readonly<Record<string, string>>;
  readonly start: Readonly<Record<string, { readonly x: number; readonly y: number; readonly deg: number }>>;
  readonly drawn?: Readonly<Record<string, { readonly x: number; readonly y: number; readonly deg: number }>>;
}

/** The record bim-ifc writes (structurally its `MoveProofRecord`). */
export interface MoveProofRecordData {
  readonly elementId: string;
  readonly verdict: MoveVerdict;
  readonly kind: string;
  readonly driver: { readonly joint: string; readonly kind: string; readonly unit: string; readonly from: number; readonly to: number };
  readonly certifiedTo: number;
  readonly reasons: MoveAnswer["reasons"];
  readonly assumes: MoveAnswer["assumes"];
  readonly requirements: readonly { readonly id: string; readonly requirement: string; readonly unit: string; readonly required: number; readonly achieved: readonly [number, number]; readonly status: string }[];
  readonly witness: MoveWitness;
  readonly producer: string;
  readonly elements?: readonly ProofElementData[];
}

/** The scene a chain or paving witness's claims hold (frame, bodies, obstacles), or null for other witnesses. */
function sceneOf(w: MoveWitness): Pick<ObstacleClaims, "frame" | "bodies" | "obstacles"> | null {
  const o = w.obstacles as Partial<ObstacleClaims> | undefined;
  return (w.kind === "chain" || w.kind === "pave") && o && typeof o === "object" && o.frame && Array.isArray(o.bodies) && Array.isArray(o.obstacles)
    ? (o as Pick<ObstacleClaims, "frame" | "bodies" | "obstacles">) : null;
}
/** The elements a witness names: its moving bodies (given the scene) and its obstacles. */
function elementsOf(w: MoveWitness, scene?: ProofScene): ProofElementData[] | undefined {
  const c = sceneOf(w);
  if (!c) return undefined;
  const bodies = scene ? c.bodies.flatMap((b): ProofElementData[] => {
    const id = scene.links[b.link], p = scene.drawn?.[b.link] ?? scene.start[b.link];
    return id !== undefined && p ? [{ id, role: "body", link: b.link, drawn: { x: p.x, y: p.y, deg: p.deg } }] : [];
  }) : [];
  return [...bodies, ...c.obstacles.map((o): ProofElementData => ({ id: o.id, role: "obstacle" }))];
}

/** What drives a witness (workshop contradiction 12: any unknown): a chain joint's kind, "route" for a path's length s. */
export function driverKindOf(w: Pick<MoveWitness, "kind" | "params" | "driver">): string {
  if (w.kind === "fold") return "R";
  if (w.kind === "path") return "route";
  const params = w.params as { joints?: unknown; chain?: { joints?: unknown } } | null;
  const joints = w.kind === "chain" ? params?.joints : w.kind === "latch" ? params?.chain?.joints : undefined;
  const j = Array.isArray(joints) ? (joints as { id?: unknown; kind?: unknown }[]).find((x) => x?.id === w.driver.joint) : undefined;
  return typeof j?.kind === "string" ? j.kind : "unknown";
}

/**
 * A Moves answer as the proof record the IFC exporter writes on `elementId`. Given the move's scene (its `links`,
 * `start` and `drawn`), a chain or paving record also lists its moving bodies under `elements`, so a receiving
 * office can match them by GlobalId; its obstacles are listed either way.
 */
export function moveProofRecord(elementId: string, answer: MoveAnswer, producer = MOVES_PRODUCER, scene?: ProofScene): MoveProofRecordData {
  const w = answer.witness, elements = elementsOf(w, scene);
  return {
    ...(elements ? { elements } : {}),
    elementId, verdict: answer.verdict, kind: w.kind,
    driver: { joint: w.driver.joint, kind: driverKindOf(w), unit: w.driver.unit, from: w.driver.from, to: w.driver.to },
    certifiedTo: w.certifiedTo, reasons: answer.reasons, assumes: answer.assumes,
    requirements: answer.requirements.map((r) => ({ id: r.id, requirement: r.requirement, unit: r.unit, required: r.required, achieved: [r.achieved[0], r.achieved[1]] as const, status: r.status })),
    witness: w, producer,
  };
}

/** An imported proof as bim-ifc's `readMoveProofs` gives it (structurally its `ImportedMoveProof`). */
export interface ImportedProofData {
  readonly reported: {
    readonly verdict: string;
    readonly kind: string | null;
    readonly driver: { readonly joint: string | null; readonly kind: string | null; readonly unit: string | null; readonly from: number | null; readonly to: number | null };
    readonly certifiedTo: number | null;
    readonly reasons: unknown;
    readonly assumes: unknown;
    readonly requirements: unknown;
    readonly witnessSchema: string | null;
    readonly witnessDigest: string | null;
    /** `Elements` as read (bim-ifc parses the JSON); null or absent when the set has none. */
    readonly elements?: unknown;
  };
  /** The element the set is on (its GlobalId), when the reader gives it. */
  readonly element?: { readonly globalId: string | null };
  readonly witnessText: string | null;
  readonly problems: readonly string[];
}

export type RecheckRefusal =
  | "set-unreadable" | "witness-unreadable" | "digest-mismatch" | "witness-rejected" | "summary-mismatch" | "verdict-unsupported" | "model-mismatch" | "model-missing";

type XYZ = { readonly x: number; readonly y: number; readonly z: number };
/** An element's convex pieces as vertex lists in world mm. */
export type ReceivingSolids = readonly (readonly XYZ[])[];
/** An element of the receiving model: its own id, its GlobalId, its solids. */
export interface ReceivingElement { readonly id: string; readonly globalId: string | null; readonly solids: ReceivingSolids }

/** The receiving model, for comparing a witness's obstacles with it (world mm). */
export interface ReceivingModel {
  /** An element's convex pieces as vertex lists in world mm; null when the model has no such element or solid. */
  readonly solids: (id: string) => ReceivingSolids | null;
  /** How far a witness vertex may be from the model's, and back, in mm. */
  readonly toleranceMm: number;
  /** The element with this GlobalId, or null. Given it (and a record that lists Elements), elements are matched by GlobalId. */
  readonly byGlobalId?: (globalId: string) => ReceivingElement | null;
  /** Every element with solids, to list the ones near the swept region the witness doesn't name. */
  readonly elements?: () => readonly ReceivingElement[];
  /** How near the swept region's box an unnamed element is listed, mm (default 300). */
  readonly nearMm?: number;
}

/** A chain witness's plane point (u, v, w) in world mm. */
function worldOf(frame: ObstacleClaims["frame"], [u, v, w]: readonly [number, number, number]): { x: number; y: number; z: number } {
  const [ox, oy, oz] = frame.originMm;
  return frame.plane === "xz" ? { x: u + ox, y: w, z: v + oz } : frame.plane === "yz" ? { x: w, y: u + oy, z: v + oz } : { x: u + ox, y: v + oy, z: w };
}
/** Each obstacle piece in the witness against the receiving model: the first that doesn't match, or null. */
function obstacleMismatch(claims: Pick<ObstacleClaims, "frame" | "obstacles">, model: ReceivingModel): string | null {
  const tol = model.toleranceMm;
  for (const o of claims.obstacles) {
    const solids = model.solids(o.id);
    if (!solids?.length) return `${o.id} is not in the receiving model`;
    for (const [k, piece] of o.pieces.entries()) {
      const pts = piece.points.map((q) => worldOf(claims.frame, q));
      if (!solids.some((s) => near(pts, s, tol) && near(s, pts, tol))) return `${o.id} piece ${k} differs from the receiving model's by more than ${tol} mm`;
    }
  }
  return null;
}

const near = (a: readonly XYZ[], b: readonly XYZ[], tol: number) => a.every((p) => b.some((q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) <= tol));
/** The first of `pieces` that matches none of the solids (every vertex within the tolerance both ways), or null. */
function pieceOff(pieces: readonly (readonly XYZ[])[], solids: ReceivingSolids, tol: number): number | null {
  const k = pieces.findIndex((pts) => !solids.some((s) => near(pts, s, tol) && near(s, pts, tol)));
  return k < 0 ? null : k;
}
const RAD = Math.PI / 180;
/** A body's link-frame piece placed at a pose (x, y mm, deg) in the plane, then in world mm. */
function placedPiece(frame: ObstacleClaims["frame"], piece: readonly (readonly [number, number, number])[], at: { readonly x: number; readonly y: number; readonly deg: number }): XYZ[] {
  const c = Math.cos(at.deg * RAD), s = Math.sin(at.deg * RAD);
  return piece.map(([lx, ly, w]) => worldOf(frame, [at.x + c * lx - s * ly, at.y + s * lx + c * ly, w]));
}
type Iv = readonly [number, number];
/** A moving link's pose enclosure (x, y, φ rad) over a segment or cell, from its u, by the params' link order. */
function poseIn(params: unknown, u: readonly Iv[], link: string): { x: Iv; y: Iv; phi: Iv } | null {
  const p = params as { ground?: unknown; links?: readonly ({ id?: unknown } | null)[] } | null;
  const links = Array.isArray(p?.links) ? p.links : [];
  const k = links.filter((l) => l?.id !== p?.ground).findIndex((l) => l?.id === link);
  const x = u[3 * k], y = u[3 * k + 1], phi = u[3 * k + 2];
  return k >= 0 && x && y && phi ? { x, y, phi } : null;
}
/** The spans the travel is certified over: a chain's segments, a paving's certified cells (their u). */
function spansOf(w: MoveWitness): readonly (readonly Iv[])[] {
  return (w.segments as readonly ({ state?: unknown; u?: unknown } | null)[])
    .filter((s) => Array.isArray(s?.u) && (w.kind !== "pave" || s?.state === "certified")).map((s) => s!.u as readonly Iv[]);
}
/** The span the drawn pose should lie in: a chain's first segment, a paving's certified cell at the box's corner t = 0. */
function startSpan(w: MoveWitness): readonly Iv[] | null {
  const spans = w.segments as readonly ({ state?: unknown; u?: readonly Iv[]; t?: readonly Iv[] } | null)[];
  if (w.kind === "chain") return spans[0]?.u ?? null;
  return spans.find((c) => c?.state === "certified" && Array.isArray(c.t) && c.t.every((x) => x[0] === 0))?.u ?? null;
}
type Box = { readonly lo: readonly number[]; readonly hi: readonly number[] };
/**
 * An outer box, world mm, of every body piece over every certified span: per span a piece point lies within its
 * chord between the span's two angle ends, moved by the span's x and y widths, plus reach × the angle width (which
 * bounds the arc's bulge). A search region, not a proof: it only says where else to look.
 */
function sweptWorldBox(w: MoveWitness, c: Pick<ObstacleClaims, "frame" | "bodies">): Box | null {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const grow = (q: XYZ) => [q.x, q.y, q.z].forEach((v, i) => { lo[i] = Math.min(lo[i]!, v); hi[i] = Math.max(hi[i]!, v); });
  for (const u of spansOf(w)) for (const b of c.bodies) {
    const pose = poseIn(w.params, u, b.link);
    if (!pose) continue;
    for (const piece of b.pieces) {
      const reach = Math.max(0, ...piece.map(([lx, ly]) => Math.hypot(lx, ly))), bulge = reach * (pose.phi[1] - pose.phi[0]);
      let ulo = Infinity, uhi = -Infinity, vlo = Infinity, vhi = -Infinity, wlo = Infinity, whi = -Infinity;
      for (const [lx, ly, ww] of piece) for (const f of pose.phi) {
        const pu = Math.cos(f) * lx - Math.sin(f) * ly, pv = Math.sin(f) * lx + Math.cos(f) * ly;
        ulo = Math.min(ulo, pu); uhi = Math.max(uhi, pu); vlo = Math.min(vlo, pv); vhi = Math.max(vhi, pv); wlo = Math.min(wlo, ww); whi = Math.max(whi, ww);
      }
      for (const pu of [pose.x[0] + ulo - bulge, pose.x[1] + uhi + bulge]) for (const pv of [pose.y[0] + vlo - bulge, pose.y[1] + vhi + bulge])
        for (const pw of [wlo, whi]) grow(worldOf(c.frame, [pu, pv, pw]));
    }
  }
  return lo[0]! <= hi[0]! ? { lo, hi } : null;
}
/** Least distance between a set of solids' box and a box (0 when they meet). */
function boxGap(solids: ReceivingSolids, box: Box): number {
  const pts = solids.flat();
  if (pts.length === 0) return Infinity;
  const lo = [Math.min(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y)), Math.min(...pts.map((p) => p.z))];
  const hi = [Math.max(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.z))];
  return Math.hypot(...[0, 1, 2].map((i) => Math.max(0, lo[i]! - box.hi[i]!, box.lo[i]! - hi[i]!)));
}
/** A record's Elements, checked for shape, or null when there are none; "bad" when they aren't a list of elements. */
function listedElements(v: unknown): readonly ProofElementData[] | null | "bad" {
  if (v === null || v === undefined) return null;
  const ok = Array.isArray(v) && v.every((e: unknown) => {
    const x = e as ProofElementData | null;
    return !!x && typeof x.id === "string" && (x.role === "body" || x.role === "obstacle") && (x.globalId === undefined || typeof x.globalId === "string")
      && (x.link === undefined || typeof x.link === "string")
      && (x.drawn === undefined || (!!x.drawn && [x.drawn.x, x.drawn.y, x.drawn.deg].every((n) => typeof n === "number" && Number.isFinite(n))));
  });
  return ok ? (v as ProofElementData[]) : "bad";
}

type ModelCompare = { readonly refusal: RecheckRefusal; readonly detail: string } | { readonly covers: string[]; readonly carried: string[] };
/**
 * The witness's named elements against the receiving model, matched by GlobalId: a refusal, or what the match
 * covers and what it leaves carried (moving bodies with no element listed, a body drawn off the travel's start,
 * and every unnamed element near the swept region).
 */
function compareByGlobalId(w: MoveWitness, c: Pick<ObstacleClaims, "frame" | "bodies" | "obstacles">, listed: readonly ProofElementData[], model: ReceivingModel,
  byGlobalId: (globalId: string) => ReceivingElement | null, own: string | null): ModelCompare {
  const tol = model.toleranceMm, matched = new Set<string>(), names: string[] = [], carried: string[] = [];
  const find = (e: ProofElementData | undefined, what: string): { refusal: "model-missing"; detail: string } | { el: ReceivingElement; gid: string } => {
    if (!e?.globalId) return { refusal: "model-missing", detail: `${what} has no GlobalId in the proof's Elements` };
    const el = byGlobalId(e.globalId);
    return el ? { el, gid: e.globalId } : { refusal: "model-missing", detail: `${what} (GlobalId ${e.globalId}) is not in the receiving model` };
  };
  for (const o of c.obstacles) {
    const m = find(listed.find((x) => x.role === "obstacle" && x.id === o.id), o.id);
    if ("refusal" in m) return m;
    const k = pieceOff(o.pieces.map((p) => p.points.map((q) => worldOf(c.frame, q))), m.el.solids, tol);
    if (k !== null) return { refusal: "model-mismatch", detail: `${o.id} (GlobalId ${m.gid}) piece ${k} differs from the receiving model's by more than ${tol} mm` };
    matched.add(m.gid); names.push(o.id);
  }
  const start = startSpan(w);
  for (const b of c.bodies) {
    const e = listed.find((x) => x.role === "body" && x.link === b.link);
    if (!e) { carried.push(`that moving body ${b.link} is the receiving model's (the proof names no element for it)`); continue; }
    const m = find(e, `moving body ${e.id}`);
    if ("refusal" in m) return m;
    matched.add(m.gid);
    const drawn = e.drawn;
    if (!drawn) { carried.push(`that moving body ${e.id} is the receiving model's (no drawn pose listed)`); continue; }
    const k = pieceOff(b.pieces.map((p) => placedPiece(c.frame, p, drawn)), m.el.solids, tol);
    if (k !== null) return { refusal: "model-mismatch", detail: `moving body ${e.id} (GlobalId ${m.gid}) piece ${k} at its drawn pose differs from the receiving model's by more than ${tol} mm` };
    names.push(`${e.id} (moving)`);
    // Its drawn pose must be where the travel starts, or the shape matched is not the one that moved.
    const pose = start && poseIn(w.params, start, b.link), reach = Math.max(1, ...b.pieces.flat().map(([lx, ly]) => Math.hypot(lx, ly)));
    const d = pose ? drawn.deg * RAD - (pose.phi[0] + pose.phi[1]) / 2 : 0, turn = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
    const at = !!pose && drawn.x >= pose.x[0] - tol && drawn.x <= pose.x[1] + tol && drawn.y >= pose.y[0] - tol && drawn.y <= pose.y[1] + tol
      && turn <= (pose.phi[1] - pose.phi[0]) / 2 + tol / reach;
    if (!at) carried.push(`that moving body ${e.id} is drawn where the witnessed travel starts (its drawn pose is not within the first span's pose enclosure)`);
  }
  const covers = [`the witness's named elements are the receiving model's, matched by GlobalId (within ${tol} mm): ${names.join(", ")}`];
  if (model.elements) {
    const box = sweptWorldBox(w, c), nearMm = model.nearMm ?? 300;
    const extra = box ? model.elements().filter((e) => !(e.globalId !== null && (matched.has(e.globalId) || e.globalId === own)) && boxGap(e.solids, box) <= nearMm) : [];
    for (const e of extra) carried.push(`model-extra-near:${e.globalId ?? e.id}`);
    if (!box) carried.push("that the receiving model has no element the witness doesn't name near the swept region (no swept region)");
    else if (extra.length === 0) covers.push(`no element of the receiving model the witness doesn't name lies within ${nearMm} mm of the swept region's box`);
  } else carried.push("that the receiving model has no element the witness doesn't name near the swept region (not searched)");
  return { covers, carried };
}
/** The witness's scene against the receiving model: by GlobalId when the record lists Elements and the model can be searched by it, else by model id. */
function compareWithModel(w: MoveWitness, c: Pick<ObstacleClaims, "frame" | "bodies" | "obstacles">, elements: unknown, model: ReceivingModel, own: string | null): ModelCompare {
  const listed = listedElements(elements);
  if (listed === "bad") return { refusal: "set-unreadable", detail: "Elements is not a list of named elements" };
  if (listed && model.byGlobalId) return compareByGlobalId(w, c, listed, model, model.byGlobalId, own);
  const off = obstacleMismatch(c, model);
  if (off) return { refusal: "model-mismatch", detail: off };
  return { covers: [`the witness's obstacles are the receiving model's solids (within ${model.toleranceMm} mm)`],
    carried: ["that the moving bodies are the receiving model's, and that it has no obstacle the witness doesn't list"] };
}

export type RecheckedProof =
  | {
      readonly status: "rechecked";
      /** The reported verdict, restored: it agrees with a witness the independent checker accepted. */
      readonly verdict: MoveVerdict;
      readonly certifiedTo: number;
      /** What the checker re-derived from the witness. */
      readonly covers: readonly string[];
      /** What the verdict also rests on that the re-check did not derive: the sender's word. */
      readonly carried: readonly string[];
      readonly witness: MoveWitness;
    }
  | { readonly status: "refused"; readonly verdict: "not_proven"; readonly reason: "imported-recheck-refused"; readonly refusal: RecheckRefusal; readonly detail: string }
  | { readonly status: "unchecked"; readonly verdict: "not_proven"; readonly reason: "no-independent-checker"; readonly detail: string };

const refuse = (refusal: RecheckRefusal, detail: string): RecheckedProof => ({ status: "refused", verdict: "not_proven", reason: "imported-recheck-refused", refusal, detail });
/** A summary real went through a STEP real (15 significant digits). */
const same15 = (a: number | null, b: number): boolean => a !== null && Number(a.toPrecision(15)) === Number(b.toPrecision(15));
const VERDICT_OF: Readonly<Record<string, MoveVerdict>> = { Clear: "clear", Blocked: "blocked", NotProven: "not_proven" };
const statusOf = (required: number, achieved: readonly [number, number]): string =>
  achieved[0] >= required ? "met" : achieved[1] < required ? "short" : "not_proven";
const MODEL_NOT_COMPARED = "that the witness's geometry is the imported model's (not compared)";

/** Re-check an imported proof. Until this says "rechecked", the proof is Not proven. */
export function recheckImportedProof(p: ImportedProofData, receiving?: ReceivingModel): RecheckedProof {
  if (p.problems.length > 0) return refuse("set-unreadable", p.problems.join("; "));
  const r = p.reported;
  const claimed = VERDICT_OF[r.verdict];
  if (!claimed) return refuse("set-unreadable", `Verdict "${r.verdict}"`);
  let w: MoveWitness;
  try {
    w = JSON.parse(p.witnessText ?? "") as MoveWitness;
  } catch {
    return refuse("witness-unreadable", "Witness is not JSON");
  }
  if (!w || typeof w !== "object" || w.schema !== WITNESS_SCHEMA) return refuse("witness-unreadable", `Witness schema is not ${WITNESS_SCHEMA}`);
  if (r.witnessSchema !== w.schema || r.witnessDigest !== w.digest) return refuse("digest-mismatch", "WitnessDigest or WitnessSchema differs from the witness's own");
  const check = checkWitness(w);
  if (check.status === "unchecked") return { status: "unchecked", verdict: "not_proven", reason: "no-independent-checker", detail: `no independent checker for kind ${check.kind}` };
  if (check.status === "rejected") return refuse("witness-rejected", `${check.reason}${check.segment !== undefined ? ` at segment ${check.segment}` : ""}${check.detail ? `: ${check.detail}` : ""}`);

  // The summary must say what the witness says.
  const d = r.driver;
  const off: string[] = [];
  if (r.kind !== w.kind) off.push("MoveKind");
  if (d.joint !== w.driver.joint) off.push("DriverJoint");
  if (d.unit !== w.driver.unit) off.push("DriverUnit");
  if (d.kind !== driverKindOf(w)) off.push("DriverKind");
  if (!same15(d.from, w.driver.from)) off.push("DriverFrom");
  if (!same15(d.to, w.driver.to)) off.push("DriverTo");
  if (!same15(r.certifiedTo, w.certifiedTo)) off.push("CertifiedTo");
  if (canonicalJson(r.assumes) !== canonicalJson(w.assumes)) off.push("Assumptions");
  // A row's status is re-derived from its numbers (the numbers themselves are the sender's: carried).
  const rowOk = (q: unknown): boolean => {
    if (!q || typeof q !== "object") return false;
    const { required, achieved, status } = q as { required?: unknown; achieved?: unknown; status?: unknown };
    if (typeof required !== "number" || !Array.isArray(achieved) || achieved.length !== 2 || !achieved.every((x) => typeof x === "number")) return false;
    return status === (claimed === "clear" ? statusOf(required, achieved as [number, number]) : "not_proven");
  };
  if (!Array.isArray(r.requirements) || !r.requirements.every(rowOk)) off.push("Requirements");
  if (off.length > 0) return refuse("summary-mismatch", off.join(", "));

  // The verdict must be one the witness supports. A Not proven is never upgraded.
  const reasons = Array.isArray(r.reasons) ? (r.reasons as { reason?: unknown }[]) : [];
  const carried: string[] = [];
  const covers = ["travel"];
  if (w.kind === "path") {
    covers.push("every obstacle pair and contact in the witness");
    const pairs = (w.segments as readonly PathWitnessSegment[]).flatMap((s) => s.pairs);
    const contact = pairs.some((q) => q.contactAt !== null);
    if (claimed === "clear" && (w.state !== "certified" || contact || pairs.some((q) => !(q.lower > 0)))) return refuse("verdict-unsupported", "Clear, but the witness does not clear every pair over the whole route");
    if (claimed === "blocked" && !contact) return refuse("verdict-unsupported", "Blocked, but the witness holds no contact");
  } else if (w.kind === "chain" && check.obstacles) {
    const o = check.obstacles, claims = w.obstacles as ObstacleClaims;
    if (claimed === "clear" && w.state !== "certified") return refuse("verdict-unsupported", "Clear, but the witness's travel halted");
    if (claimed === "clear" && (o.contact || o.selfContact || o.carriedContact)) return refuse("verdict-unsupported", "Clear, but the witness holds a contact");
    if (claimed === "blocked" && !reasons.some((q) => q?.reason === "contact")) return refuse("verdict-unsupported", "Blocked, with no contact reason");
    if (claimed === "clear") {
      if (o.clear) covers.push(`obstacle clearance: ${o.pairs} body/obstacle piece pairs, a separating axis each over every segment`);
      else carried.push("obstacle clearance (the witness's claims do not clear every pair)");
      if (o.selfCleared?.length) covers.push(`self-contact clearance: ${o.selfCleared.map((x) => x.replace(/^self-contact:/, "")).join(", ")}, a separating axis per piece pair over every segment`);
    }
    if (claimed === "blocked") {
      if (o.contact) covers.push(`the contact with ${o.contact.obstacle} over [${o.contact.at[0]}, ${o.contact.at[1]}]`);
      else if (o.selfContact) covers.push(`the self-contact of ${o.selfContact.links[0]} with ${o.selfContact.links[1]} over [${o.selfContact.at[0]}, ${o.selfContact.at[1]}]`);
      else if (o.carriedContact) carried.push(`the contact with ${o.carriedContact.with} over [${o.carriedContact.at[0]}, ${o.carriedContact.at[1]}] (the witness names it with no certificate: the sender's word)`);
      else carried.push("the contact (the witness holds no re-checkable overlap)");
    }
    if (claimed !== "not_proven") for (const x of o.notCovered) carried.push(`${x} (checked by the sender, not in the claims)`);
    if (receiving) {
      const m = compareWithModel(w, claims, r.elements, receiving, p.element?.globalId ?? null);
      if ("refusal" in m) return refuse(m.refusal, m.detail);
      covers.push(...m.covers); carried.push(...m.carried);
    }
  } else if (w.kind === "pave" && check.paving) {
    // A paving: the cells tile the box (checkChainPaving) and each cell's claim is re-derived (checkPaveClaims).
    const pv = check.paving, claims = w.obstacles as PaveObstacleClaims;
    if (claimed === "clear" && !(w.state === "certified" && pv.everyPoseClear)) return refuse("verdict-unsupported", "Clear, but the witness's cells do not clear every pose in the box");
    if (claimed === "blocked" && (pv.blocked === 0 || !reasons.some((q) => q?.reason === "contact"))) return refuse("verdict-unsupported", "Blocked, but no cell holds a re-derived contact");
    const n = pv.clear + pv.blocked + pv.notProven;
    covers.push(`the paving: ${n} cell${n === 1 ? "" : "s"} tiling the box, each claim re-derived (${pv.clear} clear, ${pv.blocked} blocked, ${pv.notProven} not proven)`);
    if (claimed === "clear") covers.push(`every pose in the box is clear: a separating axis for each of ${pv.pairs} body/obstacle piece pairs${pv.selfPairs ? ` and ${pv.selfPairs} self-contact piece pairs` : ""} in every cell`);
    if (claimed === "blocked") covers.push(`${pv.blocked} blocked cell${pv.blocked === 1 ? "" : "s"}, each a witnessed overlap at every pose in it`);
    if (claimed !== "not_proven") for (const x of pv.notCovered) carried.push(`${x} (checked by the sender, not in the claims)`);
    if (receiving) {
      const m = compareWithModel(w, claims, r.elements, receiving, p.element?.globalId ?? null);
      if ("refusal" in m) return refuse(m.refusal, m.detail);
      covers.push(...m.covers); carried.push(...m.carried);
    }
  } else {
    if (claimed === "clear" && w.state !== "certified") return refuse("verdict-unsupported", "Clear, but the witness's travel halted");
    if (claimed === "blocked" && !reasons.some((q) => q?.reason === "contact")) return refuse("verdict-unsupported", "Blocked, with no contact reason");
    if (claimed === "clear") carried.push(`obstacle clearance (a ${w.kind} witness holds the travel only)`);
    if (claimed === "blocked") carried.push(`the contact (a ${w.kind} witness holds the travel only)`);
  }
  if (claimed !== "not_proven" && Array.isArray(r.requirements) && r.requirements.length > 0) carried.push("each requirement row's achieved values");
  if (claimed !== "not_proven" && w.assumes.length > 0) carried.push(`the ${w.assumes.length} listed assumption${w.assumes.length === 1 ? "" : "s"}`);
  if (!(receiving && ((w.kind === "chain" && check.obstacles) || (w.kind === "pave" && check.paving)))) carried.push(MODEL_NOT_COMPARED);
  return { status: "rechecked", verdict: claimed, certifiedTo: check.certifiedTo, covers, carried, witness: w };
}

/** Spatial/3 is carried by the existing IFC property set. Each body id is
 * its source model element id. A receiving office supplies its own question
 * and body-to-GlobalId mapping, independently of the imported property set. */
export function graphProofRecord(elementId: string, w: GraphWitness) {
  if (readGraph(w).status !== "ok" || !w.request.graph.bodies.some(b => b.id === elementId)) throw Error("Unbound graph proof");
  const { summary, request } = w;
  return {
    elementId, verdict: summary.verdict, kind: w.kind,
    driver: { joint: "graph", kind: request.motion.kind, unit: "leaves", from: 0, to: summary.leaves },
    certifiedTo: summary.prefix, reasons: [{ reason: summary.stop ?? "certified" }],
    assumes: [{ id: "declared-set", statement: "Listed body pairs, driver domain, branch and external declarations only." }],
    requirements: [], witness: { ...w, digest: tierSha(w) }, producer: MOVES_PRODUCER,
    elements: request.graph.bodies.map(b => ({ id: b.id, role: b.frame < 0 ? "obstacle" as const : "body" as const })),
  };
}
export interface GraphReceivingModel extends Pick<ReceivingModel, "toleranceMm"> {
  question: GraphRequest;
  hostGlobalId: string;
  globalIds: Readonly<Record<string, string>>;
  byGlobalId: (globalId: string) => ReceivingElement | null;
}
/** The verdict belongs to the declared geometry. Vertex agreement within
 * tolerance does not prove clearance for perturbed or additional objects. */
export function recheckImportedGraph(p: ImportedProofData, model: GraphReceivingModel) {
  const fail = (reason: string) => ({ status: "refused" as const, verdict: "not_proven" as const, reason });
  try {
    if (!model?.question) return fail("receiving-question-missing");
    if (p.problems.length || !p.witnessText) return fail("set-unreadable");
    const { digest, ...w } = JSON.parse(p.witnessText) as GraphWitness & { digest: string };
    const result = readGraph(w, model.question);
    if (result.status !== "ok") return fail(result.reason);
    const r = p.reported, solids = graphDrawing(w), bodies = w.request.graph.bodies;
    if (!bodies.length || !model.hostGlobalId || p.element?.globalId !== model.hostGlobalId ||
      !Array.isArray(r.elements) || r.elements.length !== bodies.length) return fail("model-missing");
    const ids = new Set<string>();
    for (const [i, b] of bodies.entries()) {
      const id = model.globalIds[b.id], element = r.elements[i] as ProofElementData;
      if (!Object.hasOwn(model.globalIds, b.id) || typeof id !== "string" || !id || ids.has(id) || id !== element.globalId || element.id !== b.id ||
        element.role !== (b.frame < 0 ? "obstacle" : "body")) return fail("GlobalId mismatch");
      ids.add(id);
      const actual = model.byGlobalId(id);
      if (!actual || actual.globalId !== id || actual.solids.length !== 1 ||
        !sameGraphSolid(solids[i]!, actual.solids[0]!, model.toleranceMm)) return fail("model-mismatch: " + b.id);
    }
    if (!ids.has(model.hostGlobalId)) return fail("unbound host");
    const rec = graphProofRecord(bodies[0]!.id, w);
    if (r.kind !== w.kind || r.witnessSchema !== w.schema || VERDICT_OF[r.verdict] !== result.summary.verdict ||
      r.certifiedTo !== rec.certifiedTo || canonicalJson(r.driver) !== canonicalJson(rec.driver) ||
      canonicalJson(r.assumes) !== canonicalJson(rec.assumes) || canonicalJson(r.reasons) !== canonicalJson(rec.reasons) ||
      canonicalJson(r.requirements) !== "[]") return fail("summary-mismatch");
    if (digest !== r.witnessDigest || digest !== rec.witness.digest) return fail("digest-mismatch");
    return { status: "rechecked" as const, verdict: result.summary.verdict, summary: result.summary,
      scope: "Declared graph and listed pairs. Drawing vertices compared at the first pose within the receiving tolerance." };
  } catch (e) { return fail(String(e)); }
}
