// SPDX-License-Identifier: Apache-2.0
/**
 * Moves proofs in IFC (Moves roadmap step 10): one property set per moving element that carries a
 * proof Moves already produced, and the reader that takes it back out of a file.
 *
 * Export states only what was proven; import proves nothing. Whatever verdict a file reports, an
 * imported proof reads Not proven ("imported-not-rechecked") until its witness is re-checked by the
 * independent checker (bim-lint `recheckImportedProof`, moves-ifc.ts). This package can't import
 * bim-lint, so the record here is plain data and the re-check lives there.
 *
 * The set is `MutinyBIM_MoveProof`: a MutinyBIM-namespaced custom set, never a reserved `Pset_` name
 * (properties.ts: a value with no standard home goes under `MutinyBIM_`). It does not write
 * `Pset_ElementKinematics`: whether that bSDD set is Preview or Active is an open question
 * (workshop contradiction 11), and its seven properties carry ranges and timing, not proofs.
 *
 * Driver (workshop contradiction 12): any unknown, not just R (rad) or P (mm). `DriverKind` names
 * what drives: a chain joint's kind (R, P, H, C), "route" (a vehicle's arc length s along its path),
 * or "unknown"; `DriverUnit` is the witness's own ("deg" or "len"), so a screw's turns, a roller's
 * arc length or a bar position all fit.
 *
 * Witness carriage: the whole `mutiny.witness/1` as JSON text in one IfcText (`Witness`). Why text,
 * not reals or a document reference: STEP reals are written to 15 significant digits (`stepReal`),
 * and a witness's enclosures are outward-rounded doubles whose last bit matters to its digest and to
 * its checker; JSON keeps every double exactly (shortest round-trip form), and `stepString` /
 * `decodeStepString` round-trip any text (non-ASCII as \X2\). An IfcDocumentReference would point
 * outside the file, so the proof would not travel with it. The summary properties (verdict, driver,
 * certified travel) are for other tools to read; the re-check trusts only the witness and refuses a
 * summary that disagrees with it.
 *
 * Elements (Moves proofs, part three): a chain or paving witness names its moving bodies and obstacles by model id.
 * `Elements` lists them, each with the IFC GlobalId the exporter gave it in this file (export.ts fills it), so the
 * receiving office can match them to its own model's elements by GlobalId (bim-lint `recheckImportedProof`). The
 * list is the sender's word about which element is which; the re-check compares the geometry itself. Written only
 * when the record has elements, so a set without them is byte-for-byte as before.
 *
 * Runtime-pure: no kernel import (PropertyBag is a type only), so a toy page can use it as is.
 */
import type { PropertyBag, PropertyInput } from "./properties";
import { readStep, type ReadEntity, type StepFile, type StepToken } from "./read";

export const MOVE_PROOF_SET = "MutinyBIM_MoveProof";
/** Bumped when a property's meaning changes. */
export const MOVE_PROOF_SET_VERSION = "1";
export const MOVE_PROOF_NOTE = "Imported proofs are Not proven until the Witness is re-checked by an independent checker.";

export type MoveProofVerdict = "clear" | "blocked" | "not_proven";
const LABEL: Readonly<Record<MoveProofVerdict, string>> = { clear: "Clear", blocked: "Blocked", not_proven: "NotProven" };
const VERDICT_OF: Readonly<Record<string, MoveProofVerdict>> = { Clear: "clear", Blocked: "blocked", NotProven: "not_proven" };
export const verdictLabel = (v: MoveProofVerdict): string => LABEL[v];

/** What drives the move: any unknown (contradiction 12). */
export interface MoveProofDriver {
  readonly joint: string;
  /** "R", "P", "H", "C" (a chain joint's kind), "route" (a vehicle's path length s), or "unknown". */
  readonly kind: string;
  /** The witness's unit: "deg" or "len" (mm). */
  readonly unit: string;
  readonly from: number;
  readonly to: number;
}

export interface MoveProofRequirement {
  readonly id: string;
  readonly requirement: string;
  readonly unit: string;
  readonly required: number;
  /** [lo, hi]; hi may be Infinity (no witness pose bounds it). */
  readonly achieved: readonly [number, number];
  readonly status: string;
}

/** An element the witness names: a moving body (a chain link, with the pose it is drawn at) or an obstacle. */
export interface MoveProofElement {
  /** The model id the witness uses (an obstacle's id; the part a link is mapped to). */
  readonly id: string;
  readonly role: "body" | "obstacle";
  /** A body's link in the witness. */
  readonly link?: string;
  /** A body's drawn pose in the witness's plane (x, y mm, deg): where the model has it. */
  readonly drawn?: { readonly x: number; readonly y: number; readonly deg: number };
  /** Its GlobalId in the exported file (export.ts fills it; absent when the element was not written). */
  readonly globalId?: string;
}

/** One proof for one element, as Moves gave it (bim-lint `moveProofRecord` builds it from an answer). */
export interface MoveProofRecord {
  readonly elementId: string;
  readonly verdict: MoveProofVerdict;
  readonly kind: string;
  readonly driver: MoveProofDriver;
  readonly certifiedTo: number;
  readonly reasons: readonly { readonly reason: string; readonly detail?: string }[];
  readonly assumes: readonly { readonly id: string; readonly statement: string; readonly source?: string }[];
  readonly requirements: readonly MoveProofRequirement[];
  /** The `mutiny.witness/1` object, with its schema and digest. Written whole, as JSON. */
  readonly witness: { readonly schema: string; readonly digest: string };
  /** Who produced it, e.g. "MutinyBIM Moves (bim-lint checks.move)". */
  readonly producer: string;
  /** The model elements the witness names (chain and paving witnesses with claims). */
  readonly elements?: readonly MoveProofElement[];
}

const text = (name: string, value: string): PropertyInput => ({ kind: "text", name, value });
const num = (name: string, value: number): PropertyInput => ({ kind: "number", name, value });
/** JSON with Infinity kept as null (JSON has no infinity); `requirementsOf` reads null back as Infinity. */
const json = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (typeof x === "number" && !Number.isFinite(x) ? null : x));

/** The set's properties, in name order. Numbers are plain reals in the witness's unit (named in DriverUnit). */
export function moveProofProperties(r: MoveProofRecord): PropertyInput[] {
  const props: PropertyInput[] = [
    text("Assumptions", json(r.assumes)),
    num("CertifiedTo", r.certifiedTo),
    num("DriverFrom", r.driver.from),
    text("DriverJoint", r.driver.joint),
    text("DriverKind", r.driver.kind),
    num("DriverTo", r.driver.to),
    text("DriverUnit", r.driver.unit),
    ...(r.elements ? [text("Elements", json(r.elements))] : []),
    text("MoveKind", r.kind),
    text("Note", MOVE_PROOF_NOTE),
    text("Producer", r.producer),
    text("Reasons", json(r.reasons)),
    text("Requirements", json(r.requirements)),
    text("SetVersion", MOVE_PROOF_SET_VERSION),
    text("Verdict", LABEL[r.verdict]),
    text("Witness", json(r.witness)),
    text("WitnessDigest", r.witness.digest),
    text("WitnessSchema", r.witness.schema),
  ];
  return props;
}

/**
 * Put a record's set in an element's bag (export.ts does this for `moveProofs`). `globalIdOf` gives the GlobalId
 * each named element has in this file (undefined when it isn't written); it fills `Elements`' globalId.
 */
export function moveProofSet(bag: PropertyBag, r: MoveProofRecord, globalIdOf?: (id: string) => string | undefined): void {
  const elements = r.elements && globalIdOf ? r.elements.map((e) => {
    const { globalId: _old, ...rest } = e, g = globalIdOf(e.id);
    return g === undefined ? rest : { ...rest, globalId: g };
  }) : r.elements;
  for (const p of moveProofProperties(elements === r.elements ? r : { ...r, elements })) bag.set(MOVE_PROOF_SET, p);
}

// ---------------------------------------------------------------- import

/** What the file says, read as it is: a report, not a proof. */
export interface ReportedMoveProof {
  readonly verdict: string;
  readonly kind: string | null;
  readonly driver: { readonly joint: string | null; readonly kind: string | null; readonly unit: string | null; readonly from: number | null; readonly to: number | null };
  readonly certifiedTo: number | null;
  readonly reasons: unknown;
  readonly assumes: unknown;
  readonly requirements: unknown;
  readonly witnessSchema: string | null;
  readonly witnessDigest: string | null;
  readonly producer: string | null;
  readonly setVersion: string | null;
  /** `Elements` as written (parsed JSON), or null when the set has none. */
  readonly elements: unknown;
}

export interface ImportedMoveProof {
  /** The element the set is on: its GlobalId, entity and name. */
  readonly element: { readonly globalId: string | null; readonly entity: string; readonly name: string | null; readonly step: number };
  /** Always Not proven: an imported proof proves nothing until re-checked. */
  readonly verdict: "not_proven";
  readonly reason: "imported-not-rechecked";
  readonly reported: ReportedMoveProof;
  /** The witness as written (JSON text), or null when the set has none. */
  readonly witnessText: string | null;
  /** Fields that could not be read (bad JSON, a number that isn't one); a re-check refuses on any. */
  readonly problems: readonly string[];
}

const strOf = (t: StepToken | undefined): string | null => (t?.kind === "string" ? t.value : t?.kind === "typed" ? strOf(t.value) : null);
const numOf = (t: StepToken | undefined): number | null => (t?.kind === "number" ? t.value : t?.kind === "typed" ? numOf(t.value) : null);
const refsOf = (t: StepToken | undefined): number[] => (t?.kind === "ref" ? [t.id] : t?.kind === "list" ? t.items.flatMap(refsOf) : []);

/** Every `MutinyBIM_MoveProof` set in a file, with the element it is on. Never throws on a bad set: it lists problems. */
export function readMoveProofs(source: string | StepFile): ImportedMoveProof[] {
  const file = typeof source === "string" ? readStep(source) : source;
  const out: ImportedMoveProof[] = [];
  for (const rel of file.entities.values()) {
    if (rel.type !== "IFCRELDEFINESBYPROPERTIES") continue;
    for (const setId of refsOf(rel.args[5])) {
      const set = file.entities.get(setId);
      if (set?.type !== "IFCPROPERTYSET" || strOf(set.args[2]) !== MOVE_PROOF_SET) continue;
      const values = new Map<string, StepToken | undefined>();
      for (const id of refsOf(set.args[4])) {
        const p = file.entities.get(id);
        if (p?.type === "IFCPROPERTYSINGLEVALUE") values.set(strOf(p.args[0]) ?? "", p.args[2]);
      }
      for (const elId of refsOf(rel.args[4])) {
        const el = file.entities.get(elId);
        if (el) out.push(readOne(el, values));
      }
    }
  }
  return out.sort((a, b) => a.element.step - b.element.step);
}

function readOne(el: ReadEntity, values: ReadonlyMap<string, StepToken | undefined>): ImportedMoveProof {
  const problems: string[] = [];
  const s = (k: string) => strOf(values.get(k));
  const n = (k: string) => {
    const v = numOf(values.get(k));
    if (values.has(k) && v === null) problems.push(`${k} is not a number`);
    return v;
  };
  const parsed = (k: string): unknown => {
    const t = s(k);
    if (t === null) { problems.push(`${k} is missing`); return null; }
    try { return JSON.parse(t); } catch { problems.push(`${k} is not JSON`); return null; }
  };
  const verdict = s("Verdict") ?? "";
  if (!(verdict in VERDICT_OF)) problems.push(`Verdict "${verdict}" is not Clear, Blocked or NotProven`);
  const witnessText = s("Witness");
  if (witnessText === null) problems.push("Witness is missing");
  const requirements = parsed("Requirements");
  const reported: ReportedMoveProof = {
    verdict, kind: s("MoveKind"),
    driver: { joint: s("DriverJoint"), kind: s("DriverKind"), unit: s("DriverUnit"), from: n("DriverFrom"), to: n("DriverTo") },
    certifiedTo: n("CertifiedTo"),
    reasons: parsed("Reasons"), assumes: parsed("Assumptions"),
    requirements: Array.isArray(requirements) ? requirements.map((r: unknown) => (r && typeof r === "object" && Array.isArray((r as { achieved?: unknown }).achieved)
      ? { ...r, achieved: ((r as { achieved: unknown[] }).achieved).map((x) => (x === null ? Infinity : x)) } : r)) : requirements,
    witnessSchema: s("WitnessSchema"), witnessDigest: s("WitnessDigest"), producer: s("Producer"), setVersion: s("SetVersion"),
    elements: values.has("Elements") ? parsed("Elements") : null,
  };
  return {
    element: { globalId: strOf(el.args[0]), entity: el.type, name: strOf(el.args[2]), step: el.id },
    verdict: "not_proven", reason: "imported-not-rechecked", reported, witnessText, problems,
  };
}

/** The reported verdict word as a verdict, or null when it is none of the three. */
export const reportedVerdict = (word: string): MoveProofVerdict | null => VERDICT_OF[word] ?? null;
