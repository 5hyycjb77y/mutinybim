/** @jest-environment node */
// @mutinybim-bare-kernel: Tape uses local records only, with no pack registry.
import { changeTape, type TapeHistory } from "../tape-history";
import { tapeExport, type TapeObservation } from "../tape";

const a: TapeObservation = {
  measurementId: "bookcase.opening-width", observedAt: "2026-01-02T03:04:05.000Z",
  measuredMm: 1200, modelMmAtCapture: 1205, modelRevision: 4,
};
const b = { ...a, measurementId: "garage.opening-height", measuredMm: 2080 };
const c = { ...a };
const original: TapeHistory = { observations: [a, b, c], undo: [] };

test("identical readings stay distinct; correction keeps capture basis and the v1 export order", () => {
  const corrected = changeTape(original, { kind: "edit", target: c, mm: 1210 });
  expect(tapeExport("demo", corrected.observations)).toEqual({
    kind: "519-chester-tape-observations", version: 1, modelId: "demo",
    observations: [a, b, { ...c, measuredMm: 1210 }],
  });
  expect(c.measuredMm).toBe(1200);
  const removed = changeTape(corrected, { kind: "delete", target: a });
  expect(removed.observations).toEqual([b, { ...c, measuredMm: 1210 }]);
  expect(changeTape(removed, { kind: "undo" }).observations).toEqual(corrected.observations);
});

test("undo unwinds edits, deletions and additions across entries without disturbing existing readings", () => {
  const deleted = changeTape(original, { kind: "delete", target: b });
  const added = changeTape(deleted, { kind: "add", reading: { ...a, measuredMm: 1400 } });
  let history = changeTape(added, { kind: "edit", target: a, mm: 1199 });
  for (const previous of [added, deleted, original]) {
    history = changeTape(history, { kind: "undo" });
    expect(history).toEqual(previous);
  }
  expect(changeTape(history, { kind: "undo" })).toBe(history);
});

test("stale targets, unchanged values and invalid edits do not overwrite a different row or consume undo", () => {
  const deleted = changeTape(original, { kind: "delete", target: a });
  expect(changeTape(deleted, { kind: "delete", target: a })).toBe(deleted);
  expect(changeTape(deleted, { kind: "edit", target: a, mm: 1250 })).toBe(deleted);
  for (const mm of [0, -1, NaN, Infinity, c.measuredMm]) {
    expect(changeTape(deleted, { kind: "edit", target: c, mm })).toBe(deleted);
  }
});
