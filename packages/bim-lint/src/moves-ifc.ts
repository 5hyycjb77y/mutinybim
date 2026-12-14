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
 * claims list as not covered (self-contact pairs, flex envelopes) is carried. A fold or latch witness,
 * or a chain witness without claims, carries the travel only: its obstacle clearance (for Clear) or
 * its contact (for Blocked) is listed under `carried`, never passed off as re-checked.
 *
 * The witness's geometry is its own. Given `receiving` (the receiving model's solids per element id
 * and a tolerance), a chain witness's obstacles are compared with that model: each obstacle piece must
 * match one of the element's convex pieces, every vertex within the tolerance both ways, or the proof
 * is refused ("model-mismatch": it holds for the sender's model, not this one). Without it, or for the
 * moving bodies and for obstacles the witness doesn't list, the match is carried.
 */
import { canonicalJson } from "@permitzip/bim-kernel";
import { WITNESS_SCHEMA, checkWitness, type MoveAnswer, type MoveVerdict, type MoveWitness } from "./geometry/moves-answer";
import type { PathWitnessSegment } from "./geometry/path-witness";
import type { ObstacleClaims } from "./geometry/obstacle-witness";

export const MOVES_PRODUCER = "MutinyBIM Moves (bim-lint checks.move)";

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

/** A Moves answer as the proof record the IFC exporter writes on `elementId`. */
export function moveProofRecord(elementId: string, answer: MoveAnswer, producer = MOVES_PRODUCER): MoveProofRecordData {
  const w = answer.witness;
  return {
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
  };
  readonly witnessText: string | null;
  readonly problems: readonly string[];
}

export type RecheckRefusal =
  | "set-unreadable" | "witness-unreadable" | "digest-mismatch" | "witness-rejected" | "summary-mismatch" | "verdict-unsupported" | "model-mismatch";

/** The receiving model, for comparing a witness's obstacles with it (world mm). */
export interface ReceivingModel {
  /** An element's convex pieces as vertex lists in world mm; null when the model has no such element or solid. */
  readonly solids: (id: string) => readonly (readonly { readonly x: number; readonly y: number; readonly z: number }[])[] | null;
  /** How far a witness vertex may be from the model's, and back, in mm. */
  readonly toleranceMm: number;
}

/** A chain witness's plane point (u, v, w) in world mm. */
function worldOf(frame: ObstacleClaims["frame"], [u, v, w]: readonly [number, number, number]): { x: number; y: number; z: number } {
  const [ox, oy, oz] = frame.originMm;
  return frame.plane === "xz" ? { x: u + ox, y: w, z: v + oz } : frame.plane === "yz" ? { x: w, y: u + oy, z: v + oz } : { x: u + ox, y: v + oy, z: w };
}
/** Each obstacle piece in the witness against the receiving model: the first that doesn't match, or null. */
function obstacleMismatch(claims: ObstacleClaims, model: ReceivingModel): string | null {
  const tol = model.toleranceMm;
  const near = (a: readonly { x: number; y: number; z: number }[], b: readonly { x: number; y: number; z: number }[]) =>
    a.every((p) => b.some((q) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) <= tol));
  for (const o of claims.obstacles) {
    const solids = model.solids(o.id);
    if (!solids?.length) return `${o.id} is not in the receiving model`;
    for (const [k, piece] of o.pieces.entries()) {
      const pts = piece.points.map((q) => worldOf(claims.frame, q));
      if (!solids.some((s) => near(pts, s) && near(s, pts))) return `${o.id} piece ${k} differs from the receiving model's by more than ${tol} mm`;
    }
  }
  return null;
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
    if (claimed === "clear" && o.contact) return refuse("verdict-unsupported", "Clear, but the witness holds a contact");
    if (claimed === "blocked" && !reasons.some((q) => q?.reason === "contact")) return refuse("verdict-unsupported", "Blocked, with no contact reason");
    if (claimed === "clear") {
      if (o.clear) covers.push(`obstacle clearance: ${o.pairs} body/obstacle piece pairs, a separating axis each over every segment`);
      else carried.push("obstacle clearance (the witness's claims do not clear every pair)");
      if (o.selfCleared?.length) covers.push(`self-contact clearance: ${o.selfCleared.map((x) => x.replace(/^self-contact:/, "")).join(", ")}, a separating axis per piece pair over every segment`);
    }
    if (claimed === "blocked") {
      if (o.contact) covers.push(`the contact with ${o.contact.obstacle} over [${o.contact.at[0]}, ${o.contact.at[1]}]`);
      else carried.push("the contact (the witness holds no re-checkable overlap)");
    }
    if (claimed !== "not_proven") for (const x of o.notCovered) carried.push(`${x} (checked by the sender, not in the claims)`);
    if (receiving) {
      const off = obstacleMismatch(claims, receiving);
      if (off) return refuse("model-mismatch", off);
      covers.push(`the witness's obstacles are the receiving model's solids (within ${receiving.toleranceMm} mm)`);
      carried.push("that the moving bodies are the receiving model's, and that it has no obstacle the witness doesn't list");
    }
  } else {
    if (claimed === "clear" && w.state !== "certified") return refuse("verdict-unsupported", "Clear, but the witness's travel halted");
    if (claimed === "blocked" && !reasons.some((q) => q?.reason === "contact")) return refuse("verdict-unsupported", "Blocked, with no contact reason");
    if (claimed === "clear") carried.push(`obstacle clearance (a ${w.kind} witness holds the travel only)`);
    if (claimed === "blocked") carried.push(`the contact (a ${w.kind} witness holds the travel only)`);
  }
  if (claimed !== "not_proven" && Array.isArray(r.requirements) && r.requirements.length > 0) carried.push("each requirement row's achieved values");
  if (claimed !== "not_proven" && w.assumes.length > 0) carried.push(`the ${w.assumes.length} listed assumption${w.assumes.length === 1 ? "" : "s"}`);
  if (!(receiving && w.kind === "chain" && check.obstacles)) carried.push(MODEL_NOT_COMPARED);
  return { status: "rechecked", verdict: claimed, certifiedTo: check.certifiedTo, covers, carried, witness: w };
}
