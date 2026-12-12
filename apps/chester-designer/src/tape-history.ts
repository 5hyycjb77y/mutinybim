import type { TapeObservation } from "./tape";

export type TapeChange =
  | { kind: "add"; reading: TapeObservation }
  | { kind: "edit"; target: TapeObservation; mm: number }
  | { kind: "delete"; target: TapeObservation }
  | { kind: "undo" };

export interface TapeHistory {
  observations: TapeObservation[];
  // Only current observations persist. Deleted values never leak into an export.
  undo: { previous: TapeObservation[]; measurementId: string; kind: "add" | "edit" | "delete" }[];
}

/** V1 has no observation ID. Target the actual record, not a timestamp or filtered row index. */
export function changeTape(state: TapeHistory, change: TapeChange): TapeHistory {
  const { observations, undo } = state;
  if (change.kind === "undo") {
    const last = undo.at(-1);
    return last ? { observations: last.previous, undo: undo.slice(0, -1) } : state;
  }
  const reading = change.kind === "add" ? change.reading : change.target;
  const mm = change.kind === "edit" ? change.mm : reading.measuredMm;
  if (!Number.isFinite(mm) || mm <= 0) return state;
  const next = observations.slice();
  if (change.kind === "add") {
    next.push({ ...reading });
  } else {
    const index = observations.indexOf(reading);
    if (index < 0) return state;
    if (change.kind === "delete") next.splice(index, 1);
    else {
      if (mm === reading.measuredMm) return state;
      // Correct a transcription error, not the date, model revision or reference dimension.
      next[index] = { ...reading, measuredMm: mm };
    }
  }
  return {
    observations: next,
    undo: [...undo.slice(-49), { previous: observations, measurementId: reading.measurementId, kind: change.kind }],
  };
}
