import type { ModelState } from "../types";
import { canonicalJson } from "../canonical";
import type { MeasuredGeometryRef, ObservationElement } from "./types";
import { isObservationRecord } from "./records";

export interface MeasuredObservationDrift {
  readonly observationId: string;
  readonly elementId: string;
  readonly geometryKind: MeasuredGeometryRef["kind"];
  readonly modelValueMm: number;
  readonly measuredValueMm: number;
  /** Model minus measured, in millimetres. */
  readonly differenceMm: number;
  readonly toleranceMm: number;
  readonly withinTolerance: boolean;
  readonly capturedRevision?: number;
  readonly currentRevision: number;
}

export type MeasuredObservationComparison =
  | { readonly status: "compared"; readonly drift: MeasuredObservationDrift }
  | { readonly status: "cannot_compare"; readonly observationId: string; readonly elementId: string; readonly reason: string };

function boundaryAtTransect(
  model: ModelState,
  spaceId: string,
  boundary: NonNullable<MeasuredGeometryRef["fromBoundary"]>,
  axis: "x" | "y",
  transectAtMm: number,
): number | null {
  const space = model.elements[spaceId];
  const wall = model.elements[boundary.elementId];
  if (space?.kind !== "space" || space.bounds.kind !== "bounded" || space.bounds.open || wall?.kind !== "wall") return null;
  const dx = wall.end.x - wall.start.x;
  const dy = wall.end.y - wall.start.y;
  const epsilon = 0.01;
  if (axis === "x" && (Math.abs(dx) > epsilon || Math.abs(dy) <= epsilon)) return null;
  if (axis === "y" && (Math.abs(dy) > epsilon || Math.abs(dx) <= epsilon)) return null;
  for (const edge of space.bounds.boundary) {
    if (edge.elementId !== wall.id) continue;
    const edgeDx = edge.end.x - edge.start.x;
    const edgeDy = edge.end.y - edge.start.y;
    if (axis === "x") {
      if (Math.abs(edgeDx) > epsilon || Math.abs(edgeDy) <= epsilon) continue;
      if (transectAtMm < Math.min(edge.start.y, edge.end.y) - epsilon || transectAtMm > Math.max(edge.start.y, edge.end.y) + epsilon) continue;
    } else {
      if (Math.abs(edgeDy) > epsilon || Math.abs(edgeDx) <= epsilon) continue;
      if (transectAtMm < Math.min(edge.start.x, edge.end.x) - epsilon || transectAtMm > Math.max(edge.start.x, edge.end.x) + epsilon) continue;
    }
    const offsetX = (edge.start.x + edge.end.x) / 2 - (wall.start.x + wall.end.x) / 2;
    const offsetY = (edge.start.y + edge.end.y) / 2 - (wall.start.y + wall.end.y) / 2;
    const isLeft = dx * offsetY - dy * offsetX > 0;
    if (isLeft !== (boundary.face === "left")) continue;
    return axis === "x" ? edge.start.x : edge.start.y;
  }
  return null;
}

/** Read the model's current length for a measured geometry reference. */
export function measuredGeometryValue(model: ModelState, geometry: MeasuredGeometryRef): number | null {
  const element = model.elements[geometry.elementId];
  if (!element) return null;
  switch (geometry.kind) {
    case "wall_run":
      if (element.kind !== "wall" || !geometry.fromEndpoint || !geometry.toEndpoint || geometry.fromEndpoint === geometry.toEndpoint) return null;
      return Math.hypot(element.end.x - element.start.x, element.end.y - element.start.y);
    case "opening_width":
      return element.kind === "opening" ? element.width : null;
    case "opening_height":
      return element.kind === "opening" ? element.height : null;
    case "room_dimension": {
      if (element.kind !== "space" || !geometry.fromBoundary || !geometry.toBoundary || !geometry.axis || geometry.transectAtMm === undefined) return null;
      const from = boundaryAtTransect(model, element.id, geometry.fromBoundary, geometry.axis, geometry.transectAtMm);
      const to = boundaryAtTransect(model, element.id, geometry.toBoundary, geometry.axis, geometry.transectAtMm);
      return from !== null && to !== null && from !== to ? Math.abs(to - from) : null;
    }
    case "level_height": {
      const reference = geometry.referenceDatumId ? model.elements[geometry.referenceDatumId] : undefined;
      return element.kind === "level" && reference?.kind === "level" && reference.id !== element.id
        ? Math.abs(reference.elevationMm - element.elevationMm)
        : null;
    }
  }
}

/** Read a typed measured observation by record id. */
export function measuredObservation(model: ModelState, observationId: string): ObservationElement | null {
  const record = model.elements[observationId];
  return isObservationRecord(record) && record.observation.geometry &&
    typeof record.observation.valueMm === "number" && typeof record.observation.toleranceMm === "number"
    ? record
    : null;
}

/** Compare one dated measurement with the current model geometry. */
export function measuredObservationDrift(model: ModelState, observationId: string): MeasuredObservationDrift | null {
  const comparison = compareMeasuredObservation(model, observationId);
  return comparison.status === "compared" ? comparison.drift : null;
}

/** Resolve a measurement or return the specific datum reason that prevents comparison. */
export function compareMeasuredObservation(model: ModelState, observationId: string): MeasuredObservationComparison {
  const observation = measuredObservation(model, observationId);
  const raw = model.elements[observationId];
  if (!observation) {
    const elementId = raw?.kind === "observation" && raw.observation.geometry ? raw.observation.geometry.elementId : observationId;
    return { status: "cannot_compare", observationId, elementId, reason: "This record is not a complete measured-dimension observation." };
  }
  const { geometry, valueMm, toleranceMm, modelId } = observation.observation;
  if (!geometry || valueMm === undefined || toleranceMm === undefined) return { status: "cannot_compare", observationId, elementId: observation.id, reason: "The observation has no complete geometry binding or measured value." };
  if (modelId !== undefined && modelId !== model.modelId) {
    return { status: "cannot_compare", observationId, elementId: geometry.elementId, reason: "This reading was captured in a different model. Verify its anchors before comparing." };
  }
  if (observation.observation.geometryBindingFingerprint !== undefined && observation.observation.geometryBindingFingerprint !== canonicalJson(geometry)) {
    return { status: "cannot_compare", observationId, elementId: geometry.elementId, reason: "The observation's named geometry binding changed after capture. Review the anchors before comparing." };
  }
  const requiredBasis = geometry.kind === "opening_width" || geometry.kind === "opening_height" ? "rough_opening"
    : geometry.kind === "wall_run" ? "centerline"
      : geometry.kind === "level_height" ? "elevation"
        : geometry.kind === "room_dimension" ? "wall_face"
          : null;
  if (requiredBasis && geometry.basis !== requiredBasis) {
    const reason = geometry.kind === "opening_width" || geometry.kind === "opening_height"
      ? "Choose the rough-opening basis to compare with the model opening width or height."
      : geometry.kind === "wall_run"
        ? "Choose the wall centerline basis or add compatible named face datums before comparing."
        : geometry.kind === "level_height" ? "Choose the elevation basis for this level-to-level height measurement."
          : "Choose the wall-face basis to compare the named room transect.";
    return { status: "cannot_compare", observationId, elementId: geometry.elementId, reason };
  }
  if (geometry.kind === "wall_run" && (!geometry.fromEndpoint || !geometry.toEndpoint || geometry.fromEndpoint === geometry.toEndpoint)) {
    return { status: "cannot_compare", observationId, elementId: geometry.elementId, reason: "Choose two distinct named wall endpoints before comparing this run." };
  }
  if (geometry.kind === "level_height" && geometry.referenceDatumId === geometry.elementId) {
    return { status: "cannot_compare", observationId, elementId: geometry.elementId, reason: "Choose two distinct level datums before comparing this height." };
  }
  const modelValueMm = measuredGeometryValue(model, geometry);
  if (modelValueMm === null) {
    const reason = geometry.kind === "level_height" && !geometry.referenceDatumId
      ? "Choose the second level datum explicitly before comparing this height."
      : geometry.kind === "room_dimension" && (!geometry.fromBoundary || !geometry.toBoundary || !geometry.axis || geometry.transectAtMm === undefined)
        ? "Choose two named boundary faces, a transect axis and a station before comparing the room dimension."
        : geometry.kind === "room_dimension"
          ? "The bounded space, wall face, or transect station no longer resolves. The space may be open or its boundaries may have changed."
        : "The named geometry or datum no longer resolves in the current model.";
    return { status: "cannot_compare", observationId, elementId: geometry.elementId, reason };
  }
  const differenceMm = modelValueMm - valueMm;
  return { status: "compared", drift: {
      observationId,
      elementId: geometry.elementId,
      geometryKind: geometry.kind,
      modelValueMm,
      measuredValueMm: valueMm,
      differenceMm,
      toleranceMm,
      withinTolerance: Math.abs(differenceMm) <= toleranceMm,
      ...(observation.observation.capturedRevision !== undefined ? { capturedRevision: observation.observation.capturedRevision } : {}),
      currentRevision: model.revision,
    } };
}
