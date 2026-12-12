// SPDX-License-Identifier: Apache-2.0
import { act, fireEvent, within } from "@testing-library/react";
import { boot } from "../house";
import { blankKitchen, demoKitchenOptions } from "./kitchen-compare-fixture";
import { renderChanges, unmountChanges } from "../changes-card";
import { originalMap } from "../design-changes";

beforeAll(async () => { await boot(); });
afterEach(() => { act(() => unmountChanges()); document.body.replaceChildren(); });

test.each(["light", "dark"])("enter Changes in %s, print, update and leave without stale details", scheme => {
  const host = document.createElement("div");
  host.dataset.mutinyScheme = scheme;
  document.body.append(host);
  const { A, B } = demoKitchenOptions();
  const base = A!.state;
  const map = originalMap(base);
  const print = jest.spyOn(window, "print").mockImplementation(() => {});
  act(() => renderChanges(host, { base, now: B!.state, map, differentBase: true }));
  expect(host.querySelector(".changes-card")).not.toBeNull();
  expect(host.textContent).toMatch(/sink base 35.43.*39.37/);
  expect(host.textContent).toContain("older or unstamped");
  fireEvent.click(within(host).getByRole("button", { name: "Print one-page summary" }));
  expect(print).toHaveBeenCalledTimes(1);
  expect(document.querySelectorAll(".changes-paper")).toHaveLength(1);
  expect(document.querySelectorAll(".changes-paper tbody tr")).toHaveLength(3);
  act(() => renderChanges(host, { base, now: base, map, differentBase: false }));
  expect(host.textContent).toContain("No differences");
  expect(document.querySelector(".changes-paper")?.textContent).toContain("0 differences");
  act(() => unmountChanges());
  expect(document.querySelector(".changes-paper")).toBeNull();
});

test("bounded paper, complete list, no free-text circuit notes", () => {
  const base = blankKitchen(), map = originalMap(base);
  const host = document.createElement("div");
  for (let i = 0; i < 250; i++) map.breakers.push({
    id: "b" + i, slot: i, label: "private line", note: "private note", amps: 15, poles: 1, kind: "standard",
  });
  act(() => renderChanges(host, { base, now: base, map, differentBase: false }));
  expect(host.textContent).toContain("slot 249");
  expect(host.textContent).not.toContain("private");
  const text = document.querySelector(".changes-paper")!.textContent!;
  expect(text).toContain("Breakers (250)");
  expect(text).not.toContain("slot 249");
  expect(text.length).toBeLessThan(1500);
});
