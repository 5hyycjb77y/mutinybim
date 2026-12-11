import assert from "node:assert/strict";
import { act } from "react";
import type { ModelState } from "@permitzip/bim-kernel";
import { renderBookcases, unmountBookcases } from "../bookcases-card";
import { circuitsMap, renderCircuits, setCircuitsMap } from "../circuits-ui";
import { houseLoad, type CircuitMap } from "../circuits";
import { House } from "../house";

const STAMP = "2026-01-02T03:04:05.000Z";
const house = new House({
  connections: [],
  elements: { room: { id: "room", kind: "room", name: "Workshop", outline: [{ x: 0, y: 0 }, { x: 4200, y: 0 }, { x: 4200, y: 3000 }, { x: 0, y: 3000 }] } },
} as unknown as ModelState);
const actions = { house, say() {}, tellMike() {} };

function mapFixture(): CircuitMap {
  return {
    app: "519-chester-circuits", version: 1, savedAt: STAMP,
    panel: { make: "Synthetic", location: "", mainA: 100, serviceA: 100, spaces: 8, system: "", note: "" },
    breakers: [
      { id: "b1", slot: 1, poles: 1, amps: 15, label: "A", kind: "standard" },
      { id: "b2", slot: 2, poles: 1, amps: 15, label: "B", kind: "standard" },
    ],
    devices: [
      { id: "d1", kind: "light", room: "Workshop", at: { x: 1, y: 1 }, breaker: "b1", from: "model" },
      { id: "d2", kind: "light", room: "Workshop", at: { x: 2, y: 2 }, breaker: "b2", from: "model" },
      { id: "d3", kind: "light", room: "Workshop", at: { x: 3, y: 2 }, breaker: "b1", from: "model" },
    ],
    house: { livingM2: 120, heatWPerM2: 50, heatAllMapped: false, heatPumpInterlocked: false },
    observations: [{ breakerId: "b1", deviceId: "d1", reading: "dead", observedAt: STAMP }],
  };
}

function panel(scheme: "light" | "dark") {
  const p = document.createElement("aside");
  p.id = "panel";
  p.dataset.mutinyScheme = scheme;
  p.style.width = "360px";
  document.body.appendChild(p);
  return p;
}

function button(host: ParentNode, selector: string) {
  const match = host.querySelector<HTMLButtonElement>(selector);
  assert.ok(match, selector);
  return match;
}

for (const scheme of ["light", "dark"] as const) {
  test(`${scheme} panel keeps the load estimate and counts observed breaker records`, () => {
    const host = panel(scheme), map = mapFixture();
    try {
      setCircuitsMap(map);
      renderCircuits(host, actions);
      button(host, '[data-v="load"]').click();
      const margin = () => host.querySelector("[data-load-margin]")?.textContent ?? "";
      const coverage = () => host.querySelector("[data-breaker-coverage]")?.textContent ?? "";
      assert.match(margin(), new RegExp(`^About ${houseLoad(map).headroomA} A to spare.*from assumptions`));
      assert.match(coverage(), /^1 of 2 breakers mapped$/);
      assert.match(host.textContent ?? "", /do not .*establish spare service capacity/);
      map.observations!.push({ breakerId: "b1", deviceId: "d3", reading: "dead", observedAt: STAMP });
      setCircuitsMap(map);
      renderCircuits(host, actions);
      assert.match(coverage(), /^1 of 2 breakers mapped$/);
      map.observations!.push({ breakerId: "b2", deviceId: "d2", reading: "dead", observedAt: STAMP });
      setCircuitsMap(map);
      renderCircuits(host, actions);
      assert.match(coverage(), /^2 of 2 breakers mapped · All listed breakers mapped; load still estimated$/);
      assert.doesNotMatch(margin(), /from assumptions/);
      assert.match(margin(), new RegExp(`^About ${houseLoad(map).headroomA} A to spare`));
      assert.match(host.textContent ?? "", /do not .*establish spare service capacity/);
      map.observations!.push({ breakerId: "b1", deviceId: "d2", reading: "dead", observedAt: STAMP });
      setCircuitsMap(map);
      renderCircuits(host, actions);
      assert.match(coverage(), /^1 of 2 breakers mapped$/);
      assert.match(margin(), /from assumptions/);
    } finally { host.remove(); }
  });

  test(`${scheme} breaker card uses the panel scheme`, () => {
    const host = panel(scheme);
    try {
      setCircuitsMap(mapFixture());
      renderCircuits(host, actions);
      button(host, '[data-v="panel"]').click();
      button(host, '[data-flip="b2"]').click();
      const card = host.querySelector<HTMLElement>(".c-observations")!;
      assert.equal(card.dataset.mutinyScheme, scheme);
      assert.equal(getComputedStyle(card).colorScheme, scheme);
    } finally { host.remove(); }
  });

  test(`${scheme} panel formats a stored observation as a local date`, () => {
    const host = panel(scheme);
    try {
      setCircuitsMap(mapFixture());
      renderCircuits(host, actions);
      button(host, '[data-v="panel"]').click();
      button(host, '[data-flip="b1"]').click();
      const date = host.querySelector<HTMLTimeElement>('[data-device-row="d1"] time')!;
      assert.ok(date);
      assert.equal(date.dateTime, STAMP);
      assert.equal(date.textContent, new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(STAMP)));
      assert.ok(!host.textContent!.includes(STAMP));
    } finally { host.remove(); }
  });

  test(`${scheme} device tap offers just that row a separate mapping action`, () => {
    const host = panel(scheme);
    try {
      setCircuitsMap(mapFixture());
      renderCircuits(host, actions);
      button(host, '[data-v="panel"]').click();
      button(host, '[data-flip="b2"]').click();
      const row = host.querySelector<HTMLElement>('[data-device-row="d2"]')!;
      let scrolled = 0;
      Object.defineProperty(row, "scrollIntoView", { value: () => { scrolled++; } });
      const offered = button(row, "[data-map-from-plan]");
      assert.ok(offered.hidden);
      const mark = host.querySelector('[data-dev="d2"]')!;
      assert.ok(mark.getAttribute("aria-label"));
      mark.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      assert.equal(scrolled, 1);
      assert.equal(offered.hidden, false);
      assert.equal(document.activeElement, offered);
      assert.equal(circuitsMap(house).observations!.length, 1, "a plan tap is not an observation");
      offered.click();
      const observations = circuitsMap(house).observations!;
      assert.equal(observations.length, 2);
      assert.equal(observations[1]!.deviceId, "d2");
      assert.equal(observations[1]!.breakerId, "b2");
      assert.equal(observations[1]!.reading, "dead");
      const localized = host.querySelector<HTMLTimeElement>('[data-device-row="d2"] time')!;
      assert.equal(localized.dateTime, observations[1]!.observedAt);
      assert.equal(localized.textContent, new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(localized.dateTime)));
      assert.ok(!host.textContent!.includes(localized.dateTime), "ISO stays in machine-readable metadata");
      assert.equal(document.activeElement, host.querySelector('[data-observation-key="d2:dead"]'));
    } finally { host.remove(); }
  });

  test(`${scheme} laundry card uses the panel scheme`, () => {
    const host = panel(scheme);
    try {
      setCircuitsMap(mapFixture());
      renderCircuits(host, actions);
      button(host, '[data-v="laundry"]').click();
      const card = host.querySelector<HTMLElement>(".laundry-planner")!;
      assert.ok(card.querySelector('[data-slot="card"]'));
      assert.equal(card.dataset.mutinyScheme, scheme);
      assert.equal(getComputedStyle(card).colorScheme, scheme);
      assert.ok(getComputedStyle(card).getPropertyValue("--mutiny-text"));
    } finally { host.remove(); }
  });

  test(`${scheme} bookcase card uses host scheme, not the opposite OS preference`, async () => {
    const host = panel(scheme), matchMedia = window.matchMedia;
    window.matchMedia = media => ({
      media, matches: scheme === "light", onchange: null, addListener() {}, removeListener() {},
      addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; },
    });
    try {
      await act(async () => { renderBookcases(host); });
      const root = host.querySelector<HTMLElement>(".bookcases-card")!;
      assert.equal(root.dataset.mutinyScheme, scheme);
      assert.ok(root.style.getPropertyValue("--mutiny-panel"));
      assert.ok(root.querySelector('[data-slot="card"]'));
      host.dataset.mutinyScheme = scheme === "light" ? "dark" : "light";
      await act(async () => { renderBookcases(host); });
      assert.equal(root.dataset.mutinyScheme, host.dataset.mutinyScheme, "existing card follows a subsequent host render");
    } finally {
      await act(async () => { unmountBookcases(); });
      host.remove();
      if (matchMedia) window.matchMedia = matchMedia;
      else Reflect.deleteProperty(window, "matchMedia");
    }
  });
}
