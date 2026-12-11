/** @jest-environment node */
import { formatTapeMm, loadTape, parseTapeMm, saveTape, tapeDifference, tapeExport, type TapeObservation } from "../tape";
import { tapeMeasurements } from "../tape-measurements";

test.each<[string, number]>([
  ["53 1/4", 1352.55], ["53¼", 1352.55], ["53.25 in", 1352.55], ["⅝", 15.875],
  ["4' 5 1/4\"", 1352.55], ["4′–5¼″", 1352.55], ["4 ft 5 1/4 in", 1352.55],
  ["4 ft", 1219.2], ["1352.55 mm", 1352.55], ["  1000MM ", 1000],
])("reads %s into millimetres", (input, expected) => {
  expect(parseTapeMm(input)).toBeCloseTo(expected, 8);
});

test.each(["", "0", "-4", "5 3/0", "10 cm", "10 mm extra", "1e9", "4 ft 12 in"])("rejects %j", input => {
  expect(parseTapeMm(input)).toBeNull();
});


test("compares absolute deltas but does not flag exactly half an inch", () => {
  expect(tapeDifference(1012.7, 1000)?.flag).toBe(false);
  expect(tapeDifference(987.3, 1000)?.flag).toBe(false);
  expect(tapeDifference(1012.701, 1000)).toMatchObject({ flag: true });
  expect(tapeDifference(980, 1000)).toEqual({ flag: true, deltaMm: -20 });
  expect(tapeDifference(1000, 1000)).toEqual({ flag: false, deltaMm: 0 });
  expect(tapeDifference(1000, null)).toBeNull();
  expect(formatTapeMm(1352.55)).toBe("4′ 5 1/4″ (1352.55 mm)");
});

test("saves dated observations separately by model and exports only measurement records", () => {
  const memory = new Map<string, string>();
  const storage = { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => { memory.set(key, value); } };
  const a: TapeObservation = { measurementId: "bookcase.opening-width", observedAt: "2026-01-02T03:04:05.000Z", measuredMm: 1352.55, modelMmAtCapture: 1300, modelRevision: 2 };
  const b = { ...a, measuredMm: 1353, observedAt: "2026-01-03T03:04:05.000Z", modelRevision: 3 };
  expect(saveTape("fixture", [a, b], storage)).toBe(true);
  expect(loadTape("fixture", storage)).toEqual([a, b]);
  expect(loadTape("another-model", storage)).toEqual([]);
  expect(tapeExport("fixture", [a, b])).toEqual({ kind: "519-chester-tape-observations", version: 1, modelId: "fixture", observations: [a, b] });
  expect(saveTape("fixture", [a], { setItem() { throw new Error("unavailable"); } })).toBe(false);
});

test("seeds ten entries from model fields without reaching for private or baked fixture files", () => {
  const wall = (id: string, start: { x: number; y: number }, end: { x: number; y: number }, level = "L1") =>
    ({ id, kind: "wall", start, end, thickness: 100, partition: { level } });
  const model = {
    liv: { kind: "opening", mark: "LIV", width: 1000, height: 2000, hostId: "host", position: { x: 0, y: 2000 } },
    host: wall("host", { x: 0, y: 0 }, { x: 0, y: 4500 }),
    front: wall("front", { x: 0, y: 500 }, { x: 4500, y: 500 }),
    back: wall("back", { x: 0, y: 3900 }, { x: 3500, y: 3900 }),
    wrongLevel: wall("wrongLevel", { x: 0, y: 3500 }, { x: 3500, y: 3500 }, "L2"),
  } as unknown as Parameters<typeof tapeMeasurements>[0];
  const kitchen = { runs: [{ id: "N", length: 80, cornerAdd: { end: 24 } }], built: true, twin: false };
  const pad = [{ x: 0, y: 0 }, { x: 300, y: 400 }, { x: 100, y: 550 }, { x: -200, y: 150 }];
  const rows = tapeMeasurements(model, kitchen, pad);
  expect(rows).toHaveLength(10);
  expect(Object.fromEntries(rows.map(row => [row.id, row.modelMm]))).toMatchObject({
    "kitchen.sink-wall": 2641.6, "bookcase.front-wall": 950, "bookcase.back-wall": 1350,
    "bookcase.opening-width": 1000, "bookcase.opening-height": 2000, "garage.opening-width": null, "heat-pump.pad-long-edge": 500,
  });
  expect(tapeMeasurements({}, kitchen, [pad[0]!, pad[1]!, pad[2]!]).find(r => r.id === "heat-pump.pad-long-edge")?.modelMm).toBeNull();
});
