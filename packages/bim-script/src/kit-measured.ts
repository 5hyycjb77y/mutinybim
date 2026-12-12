import {
  measuredGeometryValue,
  measuredObservation,
  compareMeasuredObservation,
  executeCommand,
  openingSillMm,
  openingSillProblem,
  unitSystemOf,
  type MeasuredGeometryRef,
  type MeasuredGeometryKind,
} from "@permitzip/bim-kernel";
import { measure, measureIn, type Measure, type UnitCode } from "@permitzip/bim-units";
import type { ScriptContext } from "./context";
import { onWorking } from "./working";

export interface RecordMeasuredObservationSpec {
  readonly id?: string;
  readonly geometry: MeasuredGeometryRef;
  readonly value: Measure;
  /** Original typed reading as entered. Provide together with sourceUnit, for example sourceValue: 42 and sourceUnit: "in". Defaults to canonical millimetres. */
  readonly sourceValue?: number;
  readonly sourceUnit?: UnitCode;
  readonly tolerance: Measure;
  readonly method: string;
  readonly measuredAt: string;
  readonly source: string;
  readonly measuredBy: string;
  /** Person or agent who transcribed the reading into MutinyBIM. */
  readonly recordedBy: string;
}

export interface MeasuredObservationDrift {
  readonly observationId: string;
  readonly elementId: string;
  readonly geometryKind: MeasuredGeometryKind;
  readonly modelValue: Measure | null;
  readonly measuredValue: Measure;
  readonly difference: Measure | null;
  readonly tolerance: Measure;
  readonly withinTolerance: boolean | null;
  readonly reason?: string;
  readonly measuredAt: string;
  readonly method: string;
  readonly source: string;
  readonly measuredBy: string;
  readonly recordedBy: string;
  readonly sourceValue: number;
  readonly sourceUnit: UnitCode;
  readonly capturedRevision: number;
  readonly currentRevision: number;
}

export interface MeasuredObservationApplyResult {
  readonly status: "applied" | "refused";
  readonly observationId: string;
  readonly expectedRevision: number;
  readonly currentRevision: number;
  readonly reason?: string;
  readonly before?: Measure;
  readonly after?: Measure;
}

function mm(value: Measure, what: string): number {
  if (value.kind !== "length") throw new Error(`${what} is a length; the value given is a ${value.kind}.`);
  const n = measureIn(value, "mm");
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${what} must be greater than zero.`);
  return n;
}

function nonnegativeMm(value: Measure, what: string): number {
  if (value.kind !== "length") throw new Error(`${what} is a length; the value given is a ${value.kind}.`);
  const n = measureIn(value, "mm");
  if (!Number.isFinite(n) || n < 0) throw new Error(`${what} cannot be negative.`);
  return n;
}

/** Record and reconcile dated field measurements against the current model. */
export const measured = {
  /** Attach a tape observation and tolerance to a wall run, opening dimension, room dimension, or level height. */
  record(ctx: ScriptContext, spec: RecordMeasuredObservationSpec): string {
    const id = spec.id ?? ctx.id("observation");
    const valueMm = mm(spec.value, "Measured value");
    if ((spec.sourceValue === undefined) !== (spec.sourceUnit === undefined)) {
      throw new Error("Give both sourceValue and sourceUnit to preserve the original reading.");
    }
    const sourceValue = spec.sourceValue ?? valueMm;
    const sourceUnit = spec.sourceUnit ?? "mm";
    const sourceMm = measureIn(measure("length", sourceValue, sourceUnit), "mm");
    if (Math.abs(sourceMm - valueMm) > 0.001) throw new Error("The original reading and unit must match the typed measured value.");
    ctx.edit({
      type: "record_measured_observation",
      observationId: id,
      geometry: spec.geometry,
      valueMm,
      sourceValue,
      sourceUnit,
      toleranceMm: nonnegativeMm(spec.tolerance, "Tolerance"),
      method: spec.method,
      measuredAt: spec.measuredAt,
      source: spec.source,
      measuredBy: spec.measuredBy,
      recordedBy: spec.recordedBy,
    });
    return id;
  },

  /** Compare the immutable reading with current model geometry, preserving its basis and naming any unresolved datum. */
  drift(ctx: ScriptContext, observationId: string): MeasuredObservationDrift {
    return onWorking(ctx, "measured.drift", (model) => {
      const comparison = compareMeasuredObservation(model, observationId);
      const result = comparison.status === "compared" ? comparison.drift : null;
      const observation = measuredObservation(model, observationId);
      if (!observation?.observation.geometry || observation.observation.valueMm === undefined || observation.observation.toleranceMm === undefined) {
        throw new Error(`There is no measured geometry observation named ${observationId}.`);
      }
      const modelValueMm = result?.modelValueMm ?? null;
      const differenceMm = result?.differenceMm ?? null;
      return {
        observationId,
        elementId: observation.observation.geometry.elementId,
        geometryKind: observation.observation.geometry.kind,
        modelValue: modelValueMm === null ? null : measure("length", modelValueMm, "mm"),
        measuredValue: measure("length", observation.observation.valueMm, "mm"),
        difference: differenceMm === null ? null : measure("length", differenceMm, "mm"),
        tolerance: measure("length", observation.observation.toleranceMm, "mm"),
        withinTolerance: result?.withinTolerance ?? null,
        ...(comparison.status === "cannot_compare" ? { reason: comparison.reason } : {}),
        measuredAt: observation.observation.measuredAt ?? observation.observation.at,
        method: observation.observation.method ?? "",
        source: observation.observation.source ?? "",
        measuredBy: observation.observation.measuredBy ?? observation.observation.observedBy,
        recordedBy: observation.observation.recordedBy ?? "",
        sourceValue: observation.observation.sourceValue ?? observation.observation.valueMm,
        sourceUnit: (observation.observation.sourceUnit ?? "mm") as UnitCode,
        capturedRevision: observation.observation.capturedRevision ?? 0,
        currentRevision: model.revision,
      };
    });
  },

  /** Apply a compatible measured opening width or height through the kernel's normal fit checks at the explicitly reviewed model revision. Other geometry kinds return a reason. */
  apply(ctx: ScriptContext, observationId: string, expectedRevision: number): MeasuredObservationApplyResult {
    return onWorking(ctx, "measured.apply", (model) => {
      const observation = measuredObservation(model, observationId);
      const body = observation?.observation;
      const geometry = body?.geometry;
      const valueMm = body?.valueMm;
      if (!observation || !geometry || valueMm === undefined) return { status: "refused", observationId, expectedRevision, currentRevision: model.revision, reason: `There is no measured geometry observation named ${observationId}.` };
      const element = model.elements[geometry.elementId];
      if (!element) return { status: "refused", observationId, expectedRevision, currentRevision: model.revision, reason: `The measured target ${geometry.elementId} is missing from this script's model slice.` };
      if (expectedRevision !== model.revision) {
        return { status: "refused", observationId, expectedRevision, currentRevision: model.revision, reason: `The model revision changed after this measurement edit was reviewed. Preview it again at revision ${model.revision}.` };
      }
      const comparison = compareMeasuredObservation(model, observationId);
      if (comparison.status === "cannot_compare") return { status: "refused", observationId, expectedRevision, currentRevision: model.revision, reason: comparison.reason };
      const beforeMm = comparison.drift.modelValueMm;
      if (geometry.kind !== "opening_width" && geometry.kind !== "opening_height") {
        return { status: "refused", observationId, expectedRevision, currentRevision: model.revision, reason: `Applying ${geometry.kind.replace(/_/g, " ")} observations is not supported yet.` };
      }
      if (element.kind !== "opening") return { status: "refused", observationId, expectedRevision, currentRevision: model.revision, reason: `${geometry.elementId} is not an opening.` };
      const host = model.elements[element.hostId];
      if (!host) {
        return { status: "refused", observationId, expectedRevision, currentRevision: model.revision, reason: `The host ${element.hostId} for ${geometry.elementId} is missing from this script's model slice, so the measured size cannot be checked safely.` };
      }

      if (beforeMm === valueMm) {
        const current = measure("length", beforeMm, "mm");
        return { status: "applied", observationId, expectedRevision, currentRevision: model.revision, before: current, after: current };
      }
      const originalType = element.typeId ? model.elements[element.typeId] : undefined;
      if (element.typeId && !originalType) {
        return { status: "refused", observationId, expectedRevision, currentRevision: model.revision, reason: `The existing type ${element.typeId} for ${geometry.elementId} is missing from this script's model slice.` };
      }
      if (originalType?.kind === "element_type" && (originalType.classification?.length || originalType.provenance || originalType.valueBasis)) {
        return { status: "refused", observationId, expectedRevision, currentRevision: model.revision, reason: `The existing type ${element.typeId} carries classification or provenance data that the resize command cannot copy safely.` };
      }
      const size = {
        widthMm: geometry.kind === "opening_width" ? valueMm : element.width,
        heightMm: geometry.kind === "opening_height" ? valueMm : element.height,
      };
      const typeId = ctx.id(`measured-type-${observationId}`);
      const typeName = originalType?.kind === "element_type" ? originalType.name : `Measured size ${observationId}`;
      const createType = {
        type: "create_element_type" as const,
        typeId,
        name: typeName,
        forKinds: ["opening"],
        ...(originalType?.kind === "element_type" && originalType.classId ? { classId: originalType.classId } : {}),
        ...(originalType?.kind === "element_type" && originalType.values ? { values: originalType.values } : {}),
        size,
      };
      const setType = { type: "set_element_type" as const, elementIds: [geometry.elementId], typeId };
      const preview = executeCommand(model, { type: "batch_edits", commands: [createType, setType] }, {
        actorId: "script-runner",
        actor: { id: "script-runner", name: "Script", kind: "human" },
      });
      if (!preview.ok) return { status: "refused", observationId, expectedRevision, currentRevision: model.revision, reason: preview.error.message };
      const projectedOpening = preview.model.elements[geometry.elementId];
      const projectedHost = preview.model.elements[element.hostId];
      if (projectedOpening?.kind !== "opening" || !projectedHost) {
        return { status: "refused", observationId, expectedRevision, currentRevision: model.revision, reason: "The measured opening or its host disappeared during kernel preview." };
      }
      const effectiveSillMm = openingSillMm(projectedOpening, preview.model.elements);
      const sillRefusal = openingSillProblem(
        projectedOpening.mark ? `${projectedOpening.openingType} ${projectedOpening.mark}` : projectedOpening.openingType.replace(/_/g, " "),
        effectiveSillMm,
        projectedOpening.height,
        `wall ${projectedHost.id}`,
        projectedHost.kind === "wall" ? projectedHost.height : null,
        unitSystemOf(preview.model),
      );
      if (sillRefusal) return { status: "refused", observationId, expectedRevision, currentRevision: model.revision, reason: sillRefusal };
      const projectedMm = measuredGeometryValue(preview.model, geometry);
      if (projectedMm === null || projectedMm !== valueMm) {
        return { status: "refused", observationId, expectedRevision, currentRevision: model.revision, reason: `The kernel preview did not produce the measured size for ${geometry.elementId}.` };
      }
      ctx.edit(createType);
      ctx.edit(setType);
      const afterMm = onWorking(ctx, "measured.apply", (nextModel) => measuredGeometryValue(nextModel, geometry));
      if (afterMm === null || afterMm !== valueMm) {
        return { status: "refused", observationId, expectedRevision, currentRevision: model.revision, reason: `The model did not accept the measured size for ${geometry.elementId}.` };
      }
      return {
        status: "applied",
        observationId,
        expectedRevision,
        currentRevision: model.revision,
        before: measure("length", beforeMm, "mm"),
        after: measure("length", afterMm, "mm"),
      };
    });
  },
};
