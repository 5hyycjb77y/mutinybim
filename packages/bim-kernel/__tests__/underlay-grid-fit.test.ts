// SPDX-License-Identifier: Apache-2.0
/** @jest-environment node */
import { asElementId, DEFAULT_SETTINGS, fitUnderlayPoints, sourceToModel, type ModelState, type UnderlayFitPoint, type Vec2 } from "../src";
import { executeSpaceDesignCommand, type SpaceDesignCommand } from "../src/spaces/space-commands";

const CORNERS = { "A/1": { x: 0, y: 0 }, "A/4": { x: 24_000, y: 0 }, "D/1": { x: 0, y: 18_000 }, "D/4": { x: 24_000, y: 18_000 } };
const GRIDS = { ...CORNERS, "B/2": { x: 8000, y: 6000 }, "C/3": { x: 16_000, y: 12_000 } };
const SCALE = 25, TURN = (3.2 * Math.PI) / 180, AT = { x: 412, y: 977 };
/** Where a model point sits on a scan placed at 25 mm a pixel and turned 3.2 degrees. */
const onSheet = (p: Vec2): Vec2 => ({ x: AT.x + (p.x * Math.cos(TURN) - p.y * Math.sin(TURN)) / SCALE, y: AT.y + (p.x * Math.sin(TURN) + p.y * Math.cos(TURN)) / SCALE });
const picks = (grids: Readonly<Record<string, Vec2>> = GRIDS): UnderlayFitPoint[] => Object.entries(grids).map(([label, modelMm]) => ({ label, modelMm, sheet: onSheet(modelMm) }));
const fitted = (points: readonly UnderlayFitPoint[], tolerance = 50) => { const f = fitUnderlayPoints(points, tolerance); if (typeof f === "string") throw new Error(f); return f; };

it("lands every grid point through the calibration a linked sheet already stores", () => {
  const { calibration, modelAt, rotationDeg, mmPerUnit, worst, within, suspect } = fitted(picks());
  expect(mmPerUnit).toBeCloseTo(SCALE, 6);
  expect(rotationDeg).toBeCloseTo(-3.2, 9);
  expect(worst.missMm).toBeLessThan(1e-6);
  expect([within, suspect]).toEqual([true, null]);
  const L1 = asElementId("L1");
  const run = (m: ModelState, c: SpaceDesignCommand): ModelState => {
    const r = executeSpaceDesignCommand(m, c);
    if (!r.ok) throw new Error(r.error.message);
    return r.model;
  };
  let m: ModelState = { modelId: "fit", revision: 0 as ModelState["revision"], elements: { [L1]: { id: L1, kind: "level", version: 1, authoredRev: {}, name: "Level 1", elevationMm: 0 } }, connections: [], settings: DEFAULT_SETTINGS };
  m = run(m, { type: "place_underlay", underlayId: "u", levelId: L1, source: { format: "image", provider: "host.workspace", ref: "f", name: "scan.png" } });
  m = run(m, { type: "calibrate_underlay", underlayId: "u", calibration, modelAt, rotationDeg });
  const u = m.elements[asElementId("u")];
  if (u?.kind !== "drawing_underlay" || !u.calibration) throw new Error("not calibrated");
  for (const p of picks()) {
    const at = sourceToModel(u.calibration, p.sheet);
    expect(Math.hypot(at.x - p.modelMm.x, at.y - p.modelMm.y)).toBeLessThan(1e-6);
  }
});

it.each([["six points", GRIDS, "B/2", { x: 8000, y: 12_000 }], ["four corners", CORNERS, "D/4", { x: 24_000, y: 12_000 }]] as const)("names the point read as the wrong grid among %s", (_, grids, label, read) => {
  const f = fitted(picks(grids).map((p) => (p.label === label ? { ...p, sheet: onSheet(read) } : p)));
  expect(f.worst.label).toBe(label);
  expect(f.worst.missMm).toBeGreaterThan(1000);
  expect([f.within, f.suspect]).toEqual([false, label]);
});

it("shows a stretched and a mirrored sheet as misses, and blames no single point", () => {
  const stretched = fitted(picks().map((p) => ({ ...p, sheet: { x: p.sheet.x * 1.02, y: p.sheet.y } })));
  const mirrored = fitted(picks().map((p) => ({ ...p, sheet: { x: -p.sheet.x, y: p.sheet.y } })));
  expect(stretched.worst.missMm).toBeGreaterThan(50);
  expect(mirrored.worst.missMm).toBeGreaterThan(1000);
  expect([stretched.within, stretched.suspect, mirrored.within, mirrored.suspect]).toEqual([false, null, false, null]);
});

it("refuses points that can't show a mistake", () => {
  expect(fitUnderlayPoints(picks().slice(0, 2), 50)).toMatch(/at least three/);
  expect(fitUnderlayPoints(picks().map((p) => ({ ...p, label: "A/1" })), 50)).toMatch(/own label/);
  expect(fitUnderlayPoints(picks().map((p) => ({ ...p, sheet: { x: 1, y: 1 } })), 50)).toMatch(/top of each other/);
  expect(fitUnderlayPoints(picks({ "A/1": { x: 0, y: 0 }, "A/2": { x: 8000, y: 0 }, "A/4": { x: 24_000, y: 0 } }), 50)).toMatch(/one line/);
  expect(fitUnderlayPoints(picks(), 0)).toMatch(/tolerance/);
  expect(fitUnderlayPoints(picks().map((p) => ({ ...p, sheet: { x: NaN, y: 0 } })), 50)).toMatch(/finite/);
});

it("doesn't blame the one point off the line when the sheet is mirrored", () => {
  const points = picks({ "A/1": { x: 0, y: 0 }, "A/2": { x: 8000, y: 0 }, "A/4": { x: 24000, y: 0 }, "D/1": { x: 0, y: 18000 } })
    .map((p) => ({ ...p, sheet: { x: p.modelMm.x / 25, y: -p.modelMm.y / 25 } }));
  expect(fitted(points)).toMatchObject({ within: false, suspect: null });
});

it("names no suspect when two corners are misread", () => {
  const wrong: Record<string, { x: number; y: number }> = { "A/1": { x: 3000, y: 4000 }, "D/4": { x: 17000, y: 15000 } };
  expect(fitted(picks(CORNERS).map((p) => (wrong[p.label] ? { ...p, sheet: onSheet(wrong[p.label]!) } : p)))).toMatchObject({ within: false, suspect: null });
});
