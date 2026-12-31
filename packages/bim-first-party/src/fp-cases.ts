// SPDX-License-Identifier: Apache-2.0
import { asElementId, canonicalJson, elementsOfKind, formScheduleSupport, isLiveElement, isReadonlyArray, type ModelState } from "@permitzip/bim-kernel";
import { liveStudy, pinnedStudy } from "./fp-schedule";
import { readFpDevices } from "./fp-devices";

export interface WetCase {
  readonly label: string;
  readonly model: ModelState;
  /** Digest saved with an earlier study. The case refuses if the model no longer matches it. */
  readonly expectedSnapshotDigest?: string;
}

type Report = ReturnType<typeof liveStudy>;
type Solved = Pick<Report, "entryPsi" | "totalGpm" | "audit">;

/** Records that several cases share are looked at once. */
function holdsCode(value: unknown, seen: WeakSet<object>): boolean {
  const queue: unknown[] = [value];
  while (queue.length) {
    const v = queue.pop();
    if (typeof v === "function") return true;
    if (v === null || typeof v !== "object" || seen.has(v)) continue;
    seen.add(v);
    for (const key of Reflect.ownKeys(v)) {
      const field = Object.getOwnPropertyDescriptor(v, key);
      if (!field || !("value" in field)) return true;
      if (typeof field.value === "object" || typeof field.value === "function") queue.push(field.value);
    }
  }
  return false;
}

const CASE_FIELDS = new Set<unknown>(["label", "model", "expectedSnapshotDigest"]);

/** Every case, looked at without reading a getter or skipping a hole. Null when any of them isn't plain. */
function plainCases(cases: unknown): readonly Readonly<Record<string, unknown>>[] | null {
  if (holdsCode(cases, new WeakSet()) || !isReadonlyArray(cases) || !cases.length ||
      Object.keys(cases).length !== cases.length) return null;
  const out: Record<string, unknown>[] = [];
  for (const item of cases) {
    if (item === null || typeof item !== "object" || isReadonlyArray(item) ||
        Reflect.ownKeys(item).some(key => !CASE_FIELDS.has(key))) return null;
    out.push({ ...item });
  }
  return out;
}

const outletMinimums = (solved: Solved) => new Map(solved.audit.outlets.map(h => [h.id, h] as const));

/** Differences between two solved cases. An unknown supply value stays unknown. */
export function caseDelta(before: Solved, after: Solved) {
  const a = before.audit.supplyCurve, b = after.audit.supplyCurve;
  const change = (x: number | null | undefined, y: number | null | undefined) => x == null || y == null ? null : y - x;
  const governing = (s: Solved) => canonicalJson(s.audit.criticalPaths.map(p => p.headId).sort());
  return {
    entryPsi: after.entryPsi - before.entryPsi,
    totalGpm: after.totalGpm - before.totalGpm,
    availablePsi: change(a?.availablePsi, b?.availablePsi),
    marginPsi: change(a?.marginPsi, b?.marginPsi),
    governingChanged: governing(before) !== governing(after),
  };
}

export type Withheld = "NO_MINIMUM_CHANGED" | "SHARED_TYPE" | "SEVERAL_CHANGES" | "BASELINE_REFUSED" | "OUT_OF_RANGE";

const same = (a: unknown, b: unknown) => a === b || canonicalJson(a) === canonicalJson(b);

/** Whether the two models match apart from one type's minimum pressure and what saving it stamps. */
function onlyMinimumMoved(before: ModelState, after: ModelState, typeId: string): boolean {
  const { elements: was, revision: _was, ...rest } = before;
  const { elements: now, revision: _now, ...others } = after;
  if (!same(rest, others)) return false;
  for (const id of new Set([...Object.keys(was), ...Object.keys(now)])) {
    const a = was[id], b = now[id];
    if (id !== typeId) {
      if (!same(a, b)) return false;
      continue;
    }
    if (a?.kind !== "part_type" || b?.kind !== "part_type") return false;
    const typeValues = { ...b.definition.typeValues, fp_min_psi: a.definition.typeValues.fp_min_psi };
    if (!same(a, { ...b, version: a.version, authoredRev: a.authoredRev, definition: { ...b.definition, typeValues } })) return false;
  }
  return true;
}

/**
 * Change per psi between the two cases, for one sprinkler whose own type moved
 * and nothing else. It is the slope between two solved points, not a derivative.
 */
export function caseSensitivity(before: { model: ModelState; solved: Solved }, after: { model: ModelState; solved: Solved }) {
  const withhold = (withheld: Withheld) => ({ sensitivity: null, withheld });
  const old = outletMinimums(before.solved);
  const moved = after.solved.audit.outlets.filter(h => old.get(h.id)?.minimumPsi !== h.minimumPsi);
  const head = moved[0];
  if (!head) return withhold("NO_MINIMUM_CHANGED");
  if (moved.some(h => h.typeId !== head.typeId)) return withhold("SEVERAL_CHANGES");
  const users = elementsOfKind(after.model.elements, "part").filter(p => isLiveElement(p) && p.typeId === head.typeId);
  if (users.length !== 1) return withhold("SHARED_TYPE");
  const from = old.get(head.id);
  if (from?.typeId !== head.typeId || !onlyMinimumMoved(before.model, after.model, head.typeId)) return withhold("SEVERAL_CHANGES");
  const delta = caseDelta(before.solved, after.solved);
  const span = head.minimumPsi - from.minimumPsi;
  const sensitivity = {
    headId: head.id, typeId: head.typeId, fromPsi: from.minimumPsi, toPsi: head.minimumPsi,
    entryPsiPerPsi: delta.entryPsi / span,
    gpmPerPsi: delta.totalGpm / span,
    marginPsiPerPsi: delta.marginPsi === null ? null : delta.marginPsi / span,
  };
  if (![sensitivity.entryPsiPerPsi, sensitivity.gpmPerPsi, sensitivity.marginPsiPerPsi ?? 0].every(Number.isFinite))
    return withhold("OUT_OF_RANGE");
  return { sensitivity, withheld: null };
}

export type WetCaseRow =
  | { readonly label: string; readonly refused: string }
  | { readonly label: string; readonly report: Report; readonly delta: ReturnType<typeof caseDelta> | null;
      readonly sensitivity: ReturnType<typeof caseSensitivity>["sensitivity"]; readonly withheld: Withheld | null };

/**
 * Compare one wet system across complete models. The first case is the
 * reference; if it refuses, the others are still solved but nothing stands in
 * for it. Each model is digested once, when its case is solved.
 */
export function compareWetCases(systemId: string, cases: readonly WetCase[]) {
  const plain = plainCases(cases);
  if (!plain) return { refused: "INVALID_CASES Pass a list of plain cases, each with a label and a model" };
  const labels = new Set<string>();
  let modelId: string | undefined;
  let baseline: { model: ModelState; solved: Report } | undefined;
  const rows = plain.map(({ label: given, model: value, expectedSnapshotDigest }, index): WetCaseRow => {
    let label = "Case " + (index + 1);
    try {
      if (typeof given !== "string" || !given.trim() || given.length > 100 || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(given))
        throw Error("INVALID_LABEL Use one line of up to 100 characters");
      label = given.trim();
      if (labels.has(label.toUpperCase())) throw Error("DUPLICATE_CASE Use a different label for each case");
      labels.add(label.toUpperCase());
      const model = value as ModelState | undefined;
      if (!model || typeof model !== "object" || !model.elements || !formScheduleSupport.completeModel(model))
        throw Error("INCOMPLETE_SCOPE Complete model and connections required");
      modelId ??= model.modelId;
      if (model.modelId !== modelId) throw Error("DIFFERENT_MODEL Compare cases of one model");
      const report = expectedSnapshotDigest === undefined ? liveStudy(model, systemId) :
        pinnedStudy(model, { modelId, revision: model.revision, systemId, snapshotDigest: expectedSnapshotDigest });
      const now = { model, solved: report };
      if (index === 0) {
        baseline = now;
        return { label, report, delta: null, sensitivity: null, withheld: null };
      }
      if (!baseline) return { label, report, delta: null, sensitivity: null, withheld: "BASELINE_REFUSED" };
      return { label, report, delta: caseDelta(baseline.solved, report), ...caseSensitivity(baseline, now) };
    } catch (error) {
      return { label, refused: error instanceof Error ? error.message : "Invalid hydraulic case" };
    }
  });
  return { systemId, rows };
}

export interface OutletMinimum { readonly typeId: string; readonly minimumPsi: number }

/** An unsaved copy of the model with other minimum pressures on this system's sprinkler types. */
export function withMinimums(model: ModelState, systemId: string, minimums: readonly OutletMinimum[]): ModelState {
  const parts = new Set(readFpDevices(model, systemId).map(d => d.id));
  const types = new Set<string>(elementsOfKind(model.elements, "part").filter(p => parts.has(p.id)).map(p => p.typeId));
  const elements = { ...model.elements };
  const changed = new Set<string>();
  for (const { typeId, minimumPsi } of minimums) {
    const type = types.has(typeId) ? elements[typeId] : undefined;
    if (type?.kind !== "part_type" || !Object.hasOwn(type.definition.typeValues, "fp_min_psi"))
      throw Error("OUTLET_TYPE Expected a rated sprinkler type on this system: " + typeId);
    if (changed.has(typeId)) throw Error("OUTLET_TYPE Give each type one minimum: " + typeId);
    changed.add(typeId);
    elements[asElementId(typeId)] = { ...type, definition: { ...type.definition, typeValues: { ...type.definition.typeValues, fp_min_psi: minimumPsi } } };
  }
  return { ...model, elements };
}
