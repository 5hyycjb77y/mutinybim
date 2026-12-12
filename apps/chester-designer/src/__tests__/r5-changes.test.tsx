// SPDX-License-Identifier: Apache-2.0
import { act } from "@testing-library/react";
import { changeChecks } from "../change-checks";
import { renderChanges, unmountChanges } from "../changes-card";
import { seedMap } from "../circuits";
import { originalMap } from "../design-changes";
import { boot, House } from "../house";
import { parseFile } from "../store";
import { blankKitchen } from "./kitchen-compare-fixture";

beforeAll(async () => { await boot(); });
afterEach(() => { act(() => unmountChanges()); document.body.replaceChildren(); });

test("negative heat density cannot be reported as within estimate while density-based heat is enabled", () => {
  const map = seedMap([], 100);
  map.panel.serviceA = 125;
  map.house.heatAllMapped = false;
  map.house.heatWPerM2 = -100;
  expect(changeChecks(blankKitchen(), map)["House load"].status).toBe("Not checked");
});

test("Changes preserves unknown load, ceiling, and clearance before and after an empty model", () => {
  const base = blankKitchen(), now = blankKitchen(), map = originalMap(base);
  const host = document.createElement("div");
  host.dataset.mutinyScheme = "dark";
  host.style.width = "320px";
  document.body.append(host);
  act(() => renderChanges(host, { base, now, map, differentBase: false }));
  expect(host.textContent?.match(/Before: Not checked/g)).toHaveLength(3);
  expect(host.textContent?.match(/Now: Not checked/g)).toHaveLength(3);
  expect(document.querySelector(".changes-paper")?.textContent?.match(/Not checked/g)).toHaveLength(6);
  expect(host.textContent).not.toMatch(/Within estimate|No flags/);
});

test("saved option receipts follow their option inputs even when the models have identical geometry", () => {
  function wall(length: number) {
    const h = new House(blankKitchen());
    const r = h.run([{ type: "create_level", levelId: "L1", name: "Lower", elevationMm: 0 },
      { type: "create_element", elementId: "w1", kind: "wall", levelId: "L1",
        placement: { kind: "line", start: { x: 0, y: 0 }, end: { x: length, y: 0 } } }]);
    if ("error" in r) throw new Error(r.error);
    return { ...r.state, revision: 1 as typeof r.state.revision };
  }
  const base = wall(3000), changed = wall(3200), map = originalMap(base);
  const receipt = { elementId: "w1", dimension: "wall.length", beforeMm: 3000, afterMm: 3200,
    modelId: base.modelId, observedAt: "2026-01-01T10:00:00Z", revision: 1 };
  const options = parseFile(JSON.stringify({ app: "519-chester-designer", version: 1, current: changed,
    options: { A: { state: changed, appliedTape: [receipt] }, B: { state: changed } } })).options;
  const host = document.createElement("div");
  document.body.append(host);
  const show = (slot: "A" | "B") => {
    const entry = options[slot]!;
    act(() => renderChanges(host, { base, now: entry.state, tape: entry.appliedTape, map, differentBase: false }));
  };
  show("A");
  expect(host.textContent).toMatch(/Applied tape \(1\)/);
  show("B");
  expect(host.textContent).not.toMatch(/Applied tape \(1\)/);
  expect(document.querySelector(".changes-paper")?.textContent).toContain("Applied tape (0)");
  show("A");
  expect(host.textContent).toMatch(/Applied tape \(1\)/);
});
