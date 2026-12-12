/** @jest-environment node */
// @mutinybim-bare-kernel: use the Tape tab's own model adapter without pack registration.
import { tapeGuide } from "../tape-guide";
import { tapeMeasurements } from "../tape-measurements";
import type { TapeObservation } from "../tape";

const rows = tapeMeasurements({}, {
  runs: [{ id: "N", length: 50 }, { id: "E", length: 100 }], built: true, twin: false,
}, []).slice(0, 3);
const [sink, range, peninsula] = rows;
function read(measurementId: string, measuredMm: number): TapeObservation {
  return { measurementId, measuredMm, modelMmAtCapture: 700, modelRevision: 1, observedAt: "2026-01-01T01:02:03Z" };
}

test.each([[1276.349, false], [1276.35, false], [1276.351, true]] as const)(
  "compares extreme readings (not just the last pair) to a strict quarter inch: %s mm",
  (value, retape) => {
    const group = tapeGuide(rows, [read(sink.id, 1270), read(range.id, 2500), read(sink.id, value), read(sink.id, 1275)]).groups[0];
    expect(group.spreadMm).toBeCloseTo(value - 1270, 8);
    expect(group.retape).toBe(retape);
    expect(group.readings).toHaveLength(3);
  },
);

test("ranks the largest absolute discrepancy across readings against the current model, in row order on ties", () => {
  const history = [read(sink.id, 1250), read(range.id, 2561), read(sink.id, 1270), read("gone", 99999)];
  expect(tapeGuide(rows, history).next).toMatchObject({ row: range, doubtMm: 21 });
  expect(tapeGuide(rows, [...history, read(sink.id, 1249)]).next).toMatchObject({ row: sink, doubtMm: 21 });
  const changed = [{ ...sink, modelMm: 1300 }, range];
  expect(tapeGuide(changed, history).next).toMatchObject({ row: changed[0], doubtMm: 50 });
});

test("untaped and missing dimensions are never treated as zero; inconsistent repeats surface without a model", () => {
  expect(tapeGuide(rows, []).next).toMatchObject({ row: sink, doubtMm: null });
  const history = [read(sink.id, 1270), read(peninsula.id, 500)];
  expect(tapeGuide(rows, history).next?.row).toEqual(range);
  const inconsistent = [...history, read(peninsula.id, 510)];
  expect(tapeGuide(rows, inconsistent).next).toMatchObject({ row: peninsula, doubtMm: null, retape: true });
  expect(tapeGuide(rows, [...history, read(range.id, 2540)]).next).toBeUndefined();
  expect(tapeGuide([], history).next).toBeUndefined();
});
