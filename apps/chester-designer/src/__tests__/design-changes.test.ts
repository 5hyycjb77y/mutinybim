// SPDX-License-Identifier: Apache-2.0
import { boot, House, partTypeFor } from "../house";
import { blankKitchen, demoKitchenOptions } from "./kitchen-compare-fixture";
import { designChanges, originalMap } from "../design-changes";
import { recordObservation } from "../circuits";
import { parseFile } from "../store";

beforeAll(async () => { await boot(); });
const map = originalMap(blankKitchen());

test("real kitchen kit: same branch revision, different sink; no fallback evidence or price", () => {
  const { A, B } = demoKitchenOptions();
  const a = A!.state, b = B!.state;
  expect(designChanges(a, JSON.parse(JSON.stringify(a)), map, map)).toEqual([]);
  const rows = designChanges(a, b, map, map);
  expect(rows).toContainEqual(expect.objectContaining({ group: "Kitchen", text: expect.stringMatching(/sink base 35.43.*39.37/) }));
  expect(rows.some(r => r.group === "Fixtures" && r.text.startsWith("Removed"))).toBe(true);
  expect(rows.some(r => r.text.includes("$"))).toBe(false);
});

test("new fixtures and bookcases are separate; no preview counted", () => {
  const h = new House(blankKitchen());
  expect(h.apply([{ type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 }], "setup").ok).toBe(true);
  const base = h.raw;
  const box = partTypeFor("Case", "box", .5, .5, 1, 0);
  expect(h.place(box, { x: 0, y: 0 }, 0, "BC-A2-TV").ok).toBe(true);
  expect(h.place(box, { x: 2, y: 0 }).ok).toBe(true);
  expect(designChanges(base, h.raw, map, map).map(r => r.group).sort()).toEqual(["Bookcases", "Fixtures"]);
});

test("distinguish assumed, observed and contradictory readings on the same device", () => {
  const m = blankKitchen();
  const a = originalMap(m);
  for (const slot of [1, 2]) a.breakers.push({ id: "b" + slot, slot, poles: 1, amps: 15, label: "", kind: "standard" });
  const d = a.devices[0]!;
  d.breaker = "b1";
  const b = JSON.parse(JSON.stringify(a));
  recordObservation(b, d.id, "b1", "dead");
  expect(designChanges(m, m, a, b)[0]!.text).toMatch(/assumed.*observed/);
  recordObservation(b, d.id, "b2", "dead");
  expect(designChanges(m, m, a, b)[0]!.text).toMatch(/conflicting/);
});

test("wall removal and real resized axis: only backed, still-current readings count on Open", () => {
  const wall = (length: number) => {
    const h = new House(blankKitchen());
    const r = h.run([{ type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 },
      { type: "create_element", elementId: "w1", kind: "wall", levelId: "L1", placement: {
        kind: "line", start: { x: 0, y: 0 }, end: { x: length, y: 0 },
      } }]);
    if ("error" in r) throw new Error(r.error);
    return { ...r.state, revision: 1 as typeof r.state.revision };
  };
  const a = wall(3000), b = wall(3200);
  expect(designChanges(a, blankKitchen(), map, map)).toContainEqual(expect.objectContaining({ group: "Walls", text: expect.stringMatching(/Removed/) }));
  const receipt = { modelId: a.modelId, elementId: "w1", dimension: "wall.length", observedAt: "2026-01-01T10:00:00Z", beforeMm: 3000, afterMm: 3200, revision: 1 };
  const file = parseFile(JSON.stringify({ app: "519-chester-designer", current: b, appliedTape: [receipt, receipt] }));
  const tape = (m: typeof a, rows = file.appliedTape) => designChanges(a, m, map, map, rows).filter(r => r.group === "Applied tape");
  expect(tape(b)).toHaveLength(1);
  expect(tape(b, [])).toHaveLength(0);
  expect(tape(wall(3250))).toHaveLength(0);
  expect(tape(a)).toHaveLength(0);
});
