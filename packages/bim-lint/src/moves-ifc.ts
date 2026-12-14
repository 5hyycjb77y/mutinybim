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
 * and any contact, so Clear and Blocked are both re-derived from it. A chain, fold or latch witness
 * carries the travel only: its obstacle clearance (for Clear) or its contact (for Blocked) is listed
 * under `carried`, never passed off as re-checked. Nor does a re-check compare the witness's own
 * geometry with the imported model's elements: that is carried too.
 */
import { canonicalJson } from "@permitzip/bim-kernel";
import { WITNESS_SCHEMA, checkWitness, type MoveAnswer, type MoveVerdict, type MoveWitness } from "./geometry/moves-answer";
import type { PathWitnessSegment } from "./geometry/path-witness";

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
  | "set-unreadable" | "witness-unreadable" | "digest-mismatch" | "witness-rejected" | "summary-mismatch" | "verdict-unsupported";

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
export function recheckImportedProof(p: ImportedProofData): RecheckedProof {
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
  if (check.status === "rejected") return refuse("witness-rejected", `${check.reason}${check.segment !== undefined ? ` at segment ${check.segment}` : ""}`);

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
  } else {
    if (claimed === "clear" && w.state !== "certified") return refuse("verdict-unsupported", "Clear, but the witness's travel halted");
    if (claimed === "blocked" && !reasons.some((q) => q?.reason === "contact")) return refuse("verdict-unsupported", "Blocked, with no contact reason");
    if (claimed === "clear") carried.push(`obstacle clearance (a ${w.kind} witness holds the travel only)`);
    if (claimed === "blocked") carried.push(`the contact (a ${w.kind} witness holds the travel only)`);
  }
  if (claimed !== "not_proven" && Array.isArray(r.requirements) && r.requirements.length > 0) carried.push("each requirement row's achieved values");
  if (claimed !== "not_proven" && w.assumes.length > 0) carried.push(`the ${w.assumes.length} listed assumption${w.assumes.length === 1 ? "" : "s"}`);
  carried.push(MODEL_NOT_COMPARED);
  return { status: "rechecked", verdict: claimed, certifiedTo: check.certifiedTo, covers, carried, witness: w };
}
