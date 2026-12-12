// SPDX-License-Identifier: Apache-2.0
import { boot, House, partTypeFor } from "../house";
import { blankKitchen, demoKitchenOptions } from "./kitchen-compare-fixture";
import { designChanges, originalMap, type Change } from "../design-changes";
import { draftSteps, liveIds, schedule } from "../sequence";

beforeAll(async () => { await boot(); });

test("parallel trades wait for demo and feed their latest finish to close-up; order independent", () => {
  const links = [
    { id: "drywall", after: ["electric", "pipe"], days: 2 },
    { id: "electric", after: ["out"], days: 2 },
    { id: "pipe", after: ["out"], days: 4 },
    { id: "out", after: [], days: 1 },
  ];
  const plan = schedule(links);
  expect(plan.map(s => [s.id, s.start, s.end])).toEqual([
    ["out", 0, 1], ["electric", 1, 3], ["pipe", 1, 5], ["drywall", 5, 7],
  ]);
  expect(schedule([...links].reverse())).toEqual(plan);
  for (const s of plan) for (const prerequisite of s.after) {
    expect(plan.findIndex(x => x.id === prerequisite)).toBeLessThan(plan.indexOf(s));
    expect(plan.find(x => x.id === prerequisite)!.end).toBeLessThanOrEqual(s.start);
  }
});

test("report a cycle instead of hanging; refuse missing or duplicate links and bad durations", () => {
  const a = { id: "walls", after: ["ceiling"], days: 1 };
  const b = { id: "ceiling", after: ["walls"], days: 1 };
  expect(() => schedule([a,b])).toThrow(/cycle.*ceiling.*walls/i);
  expect(() => schedule([a])).toThrow(/missing.*ceiling/i);
  expect(() => schedule([a,a])).toThrow(/duplicate.*walls/i);
  for (const days of [NaN, Infinity, 0, -1, 1.5, 366]) {
    expect(() => schedule([{ ...a, after: [], days }])).toThrow(/days/i);
  }
});

test("actual Changes rows drive the plan; no design edits means no tasks", () => {
  const { A, B } = demoKitchenOptions();
  const base = A!.state, now = B!.state;
  const map = originalMap(base);
  expect(draftSteps(designChanges(base, base, map, map), base, base)).toEqual([]);
  const rows = designChanges(base, now, map, map);
  const steps = schedule(draftSteps(rows, base, now));
  expect(new Set(steps.flatMap(s => s.changes))).toEqual(new Set(rows));
  expect(steps.map(s => s.id)).toEqual(["demo","electrical","hvac","plumbing","inspect","close","finish"]);
  const ids = liveIds(steps.flatMap(s => s.changes), now);
  expect(ids.length).toBeGreaterThan(0);
  expect(ids.every(id => now.elements[id]?.id === id)).toBe(true);
  expect(steps.find(s => s.id === "close")!.start).toBeGreaterThan(steps.find(s => s.id === "inspect")!.start);
});

test("removed wall before ceiling; missing or id-less entries don't become selections; saved bookcases last", () => {
  const house = new House(blankKitchen());
  expect(house.apply([{ type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 },
    { type: "create_element", elementId: "old-wall", kind: "wall", levelId: "L1",
      placement: { kind: "line", start: {x:0,y:0}, end: {x:3000,y:0} } },
    { type: "create_element", elementId: "lid", kind: "ceiling", levelId: "L1",
      placement: { kind: "area", outline: [{x:0,y:0},{x:3000,y:0},{x:3000,y:3000},{x:0,y:3000}] } },
  ], "setup").ok).toBe(true);
  const base = house.raw, map = originalMap(base);
  const after = new House(blankKitchen());
  expect(after.apply([{ type: "create_level", levelId: "L1", name: "Level 1", elevationMm: 0 }], "setup").ok).toBe(true);
  expect(after.place(partTypeFor("Case", "box", .5, .5, 1, 0), { x: 0, y: 0 }, 0, "BC-A2-TV").ok).toBe(true);
  const rows: Change[] = [...designChanges(base, after.raw, map, map),
    {group:"Breakers", text:"Observation"}, {group:"Other geometry", id:"gone", text:"Missing"}];
  const plan = schedule(draftSteps(rows, base, after.raw));
  expect(plan.find(s => s.id === "ceiling")!.after).toContain("walls");
  expect(plan.at(-1)?.id).toBe("bookcases");
  expect(liveIds([...rows,...rows], after.raw)).toEqual([rows.find(r => r.group === "Bookcases")!.id]);
});
