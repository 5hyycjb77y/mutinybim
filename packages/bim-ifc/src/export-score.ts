import { asRevision, landImport, withUpgradePolicy, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { exportIfc, type IfcExportOptions, type IfcExportReport } from "./export";
import { importIfc, schemaEntity } from "./import";
import { readStep, type ReadEntity, type StepFile, type StepToken } from "./read";
import { isInstantiableEntity } from "./schema-ifc4x3";

/**
 * Clean Export score harness (P0): measures export-side IFC fidelity on any
 * MutinyBIM model in pure TypeScript (no Python/wasm), pairing STEP product
 * inspection with MutinyBIM's own round-trip import (`importIfc` + `landImport`).
 *
 * Every finding names its kind, IFC entity, STEP handle, GlobalId and source
 * element id where known, so counts serve both as a CI ratchet and a worklist.
 */

export type IfcScoreFindingKind =
  | "bodiless_silent"
  | "bodiless_warned"
  | "unplaced_product"
  | "boxed_steel_member"
  | "broken_circuit";

export interface IfcScoreFinding {
  readonly kind: IfcScoreFindingKind;
  readonly entity: string;
  readonly stepId?: number;
  readonly globalId?: string;
  readonly elementId?: string;
  readonly detail: string;
}

export interface IfcKindCount {
  readonly kind: string;
  readonly source: number;
  readonly roundTrip: number;
  readonly diff: number;
}

export interface IfcExportScore {
  readonly counts: {
    readonly bodilessSilent: number;
    readonly bodilessWarned: number;
    readonly unplaced: number;
    readonly boxedSteel: number;
    readonly brokenCircuits: number;
    readonly exportWarnings: number;
    readonly converted: number;
    readonly stayLinked: number;
    readonly dropped: number;
  };
  readonly bodilessSilentByEntity: Readonly<Record<string, number>>;
  readonly findings: readonly IfcScoreFinding[];
  readonly byKind: Readonly<Record<string, IfcKindCount>>;
  readonly roundTripNotes: readonly string[];
  readonly exportReport: IfcExportReport;
}

export interface ScoreIfcExportOptions {
  readonly project: IfcExportOptions["project"];
  readonly timeStamp?: string;
  readonly disciplines?: readonly string[];
}

const DEFAULT_DISCIPLINES = [
  "architecture",
  "structural",
  "mechanical",
  "electrical",
  "plumbing",
  "fire_protection",
  "civil",
  "site",
] as const;

/** Structural/logical IFC products that legitimately carry no body of their own. */
const NON_BODY_CONTAINERS: ReadonlySet<string> = new Set([
  "IfcSite",
  "IfcBuilding",
  "IfcBuildingStorey",
  "IfcGrid",
  "IfcDistributionPort",
  "IfcOpeningElement",
  "IfcVirtualElement",
  "IfcElementAssembly",
]);

function str(t: StepToken | undefined): string | null {
  return t?.kind === "string" ? t.value : null;
}

function enumOf(t: StepToken | undefined): string | null {
  return t?.kind === "enum" ? t.value.toUpperCase() : null;
}

function refIds(t: StepToken | undefined): number[] {
  if (!t) return [];
  if (t.kind === "ref") return [t.id];
  if (t.kind === "list") return t.items.flatMap((i) => (i.kind === "ref" ? [i.id] : []));
  return [];
}

function activeCountsByKind(model: ModelState): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const el of Object.values(model.elements)) {
    if ("deleted" in el && (el as { readonly deleted?: boolean }).deleted) continue;
    counts[el.kind] = (counts[el.kind] ?? 0) + 1;
  }
  return counts;
}

/** True for a Body made of one literal rectangular extrusion, not an assembled profile. */
function isSingleRectangularBody(step: StepFile, product: ReadEntity): boolean {
  const repId = product.args[6]?.kind === "ref" ? product.args[6].id : null;
  if (repId === null) return false;
  const pds = step.entities.get(repId);
  if (!pds) return false;
  let sawExtrusion = false;
  for (const srId of refIds(pds.args[2])) {
    const sr = step.entities.get(srId);
    if (!sr || str(sr.args[1]) !== "Body") continue;
    for (const itemId of refIds(sr.args[3])) {
      const item = step.entities.get(itemId);
      if (!item || item.type !== "IFCEXTRUDEDAREASOLID") return false;
      const profId = item.args[0]?.kind === "ref" ? item.args[0].id : null;
      const prof = profId !== null ? step.entities.get(profId) : undefined;
      if (sawExtrusion || !prof || prof.type !== "IFCRECTANGLEPROFILEDEF") return false;
      sawExtrusion = true;
    }
  }
  return sawExtrusion;
}

/** The Structural pack's two class IDs explicitly call for wide-flange geometry, including the default section. */
function expectsWideFlange(el: BimElement | undefined): boolean {
  return (el?.kind === "beam" && el.classId === "struct.beam_steel") ||
    (el?.kind === "column" && el.classId === "struct.column_steel");
}

function warningsBySource(report: IfcExportReport) {
  const body = new Set<string>();
  const runInsulation = new Set<string>();
  let fittingInsulation = false;
  for (const warning of report.warnings) {
    if (/^Insulation on \d+ fittings? is in the file with its thickness and material but no shape:/.test(warning)) {
      fittingInsulation = true;
      continue;
    }
    // Use the longest exact exported record ID before a diagnostic delimiter. IDs may
    // themselves include colons, and a mention elsewhere in the message is not attribution.
    let sourceId: string | undefined;
    let reason = "";
    for (let at = warning.indexOf(": "); at !== -1; at = warning.indexOf(": ", at + 2)) {
      const candidate = warning.slice(0, at);
      if (!Object.hasOwn(report.globalIds, candidate)) continue;
      sourceId = candidate;
      reason = warning.slice(at + 2);
    }
    if (!sourceId) continue;
    if (reason.startsWith("its insulation is in the file with its thickness but no shape:")) {
      runInsulation.add(sourceId);
    } else if (/\b(?:has no body in the file|written without a shape|written without a body)\b/.test(reason)) {
      body.add(sourceId);
    }
  }
  return { body, runInsulation, fittingInsulation };
}

function coveringHosts(step: StepFile, elementIds: ReadonlyMap<string, string>): ReadonlyMap<number, string> {
  const hostByCovering = new Map<number, string>();
  for (const rel of step.entities.values()) {
    if (rel.type !== "IFCRELCOVERSBLDGELEMENTS" || rel.args[4]?.kind !== "ref") continue;
    const hostGuid = str(step.entities.get(rel.args[4].id)?.args[0]);
    const hostId = hostGuid ? elementIds.get(hostGuid) : undefined;
    if (hostId) for (const covering of refIds(rel.args[5])) hostByCovering.set(covering, hostId);
  }
  return hostByCovering;
}

/** Export `model` to IFC, audit STEP products and round-trip it through MutinyBIM's importer. */
export function scoreIfcExport(model: ModelState, opts: ScoreIfcExportOptions): IfcExportScore {
  const exported = exportIfc({
    model,
    project: opts.project,
    timeStamp: opts.timeStamp ?? "2026-12-10T00:00:00Z",
  });
  const step = readStep(exported.text);
  const guidToElementId = new Map<string, string>();
  for (const [elementId, globalId] of Object.entries(exported.report.globalIds)) {
    guidToElementId.set(globalId, elementId);
  }

  const warnings = warningsBySource(exported.report);
  const hostByCovering = coveringHosts(step, guidToElementId);
  const findings: IfcScoreFinding[] = [];
  const bodilessSilentByEntity: Record<string, number> = {};
  let bodilessSilent = 0;
  let bodilessWarned = 0;
  let unplaced = 0;
  let boxedSteel = 0;

  for (const e of step.entities.values()) {
    const entity = schemaEntity(e.type);
    if (NON_BODY_CONTAINERS.has(entity)) continue;
    if (entity !== "IfcSpace" && (entity.endsWith("Type") || !isInstantiableEntity(entity))) continue;
    const globalId = str(e.args[0]) ?? undefined;
    const insulation = entity === "IfcCovering" && enumOf(e.args[8]) === "INSULATION";
    const elementId = insulation ? hostByCovering.get(e.id) : globalId ? guidToElementId.get(globalId) : undefined;
    const srcEl = elementId ? model.elements[elementId] : undefined;
    // A planned (unplaced-by-design) part intentionally has no placement or body yet.
    if (srcEl?.kind === "part" && srcEl.planned) continue;

    if (e.args[5]?.kind !== "ref") {
      unplaced++;
      findings.push({
        kind: "unplaced_product",
        entity,
        stepId: e.id,
        ...(globalId ? { globalId } : {}),
        ...(elementId ? { elementId } : {}),
        detail: `${entity} #${e.id} has no ObjectPlacement`,
      });
    }

    if (e.args[6]?.kind !== "ref") {
      const warned = elementId !== undefined && (insulation
        ? (srcEl?.kind === "run_segment" && warnings.runInsulation.has(elementId)) ||
          (srcEl?.kind === "run_fitting" && warnings.fittingInsulation)
        : warnings.body.has(elementId));
      if (warned) {
        bodilessWarned++;
        findings.push({
          kind: "bodiless_warned",
          entity,
          stepId: e.id,
          ...(globalId ? { globalId } : {}),
          ...(elementId ? { elementId } : {}),
          detail: `${entity} #${e.id} has no Representation (warned in export report)`,
        });
      } else {
        bodilessSilent++;
        bodilessSilentByEntity[entity] = (bodilessSilentByEntity[entity] ?? 0) + 1;
        findings.push({
          kind: "bodiless_silent",
          entity,
          stepId: e.id,
          ...(globalId ? { globalId } : {}),
          ...(elementId ? { elementId } : {}),
          detail: `${entity} #${e.id} has no Representation and no export warning`,
        });
      }
      continue;
    }

    if ((entity === "IfcBeam" || entity === "IfcColumn") && expectsWideFlange(srcEl) && isSingleRectangularBody(step, e)) {
      boxedSteel++;
      findings.push({
        kind: "boxed_steel_member",
        entity,
        stepId: e.id,
        ...(globalId ? { globalId } : {}),
        ...(elementId ? { elementId } : {}),
        detail: `${entity} #${e.id} exports as a solid IfcRectangleProfileDef box`,
      });
    }
  }

  const empty: ModelState = {
    modelId: `${model.modelId}-roundtrip`,
    revision: asRevision(0),
    elements: {},
    connections: [],
    settings: model.settings,
  };
  const { plan, landed } = withUpgradePolicy(() => true, () => {
    const p = importIfc(exported.text, {
      model: empty,
      referenceId: "ref-score",
      sourceKey: "score-rt",
      sourceId: "score-rt",
      label: "Score Round-Trip",
      disciplines: opts.disciplines ?? DEFAULT_DISCIPLINES,
    });
    return { plan: p, landed: landImport(empty, p.records) };
  });

  const convertedLinkGids = new Set<string>();
  for (const el of Object.values(landed.model.elements)) {
    if (el.kind !== "service_link") continue;
    const prov = Reflect.get(el, "provenance") as { readonly ifcGlobalId?: string } | undefined;
    if (prov?.ifcGlobalId) convertedLinkGids.add(prov.ifcGlobalId);
  }

  let brokenCircuits = 0;
  for (const el of Object.values(model.elements)) {
    if ("deleted" in el && (el as { readonly deleted?: boolean }).deleted) continue;
    if (el.kind !== "service_link") continue;
    const globalId = exported.report.globalIds[el.id];
    if (!globalId || !convertedLinkGids.has(globalId)) {
      brokenCircuits++;
      findings.push({
        kind: "broken_circuit",
        entity: "IfcDistributionCircuit",
        ...(globalId ? { globalId } : {}),
        elementId: el.id,
        detail: `service_link ${el.id} did not round-trip through importIfc`,
      });
    }
  }

  const srcKinds = activeCountsByKind(model);
  const rtKinds = activeCountsByKind(landed.model);
  const byKind: Record<string, IfcKindCount> = {};
  for (const kind of [...new Set([...Object.keys(srcKinds), ...Object.keys(rtKinds)])].sort()) {
    const source = srcKinds[kind] ?? 0;
    const roundTrip = rtKinds[kind] ?? 0;
    byKind[kind] = { kind, source, roundTrip, diff: roundTrip - source };
  }

  return {
    counts: {
      bodilessSilent,
      bodilessWarned,
      unplaced,
      boxedSteel,
      brokenCircuits,
      exportWarnings: exported.report.warnings.length,
      converted: plan.report.converted,
      stayLinked: plan.report.stayLinked,
      dropped: landed.dropped.length,
    },
    bodilessSilentByEntity,
    findings,
    byKind,
    roundTripNotes: plan.report.notes,
    exportReport: exported.report,
  };
}
