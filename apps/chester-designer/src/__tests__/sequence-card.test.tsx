// SPDX-License-Identifier: Apache-2.0
import { act, fireEvent, within } from "@testing-library/react";
import * as THREE from "three";
import { ModelViewer3D, modelSolids, type Solid } from "@permitzip/bim-viewer-3d";
import { boot } from "../house";
import { demoKitchenOptions } from "./kitchen-compare-fixture";
import { renderChanges, unmountChanges } from "../changes-card";
import { originalMap } from "../design-changes";

beforeAll(async () => { await boot(); });
afterEach(() => { act(() => unmountChanges()); document.body.replaceChildren(); });

test.each(["light","dark"])("320px host · Changes → edit placeholder → native 3D highlight → undo in %s", async scheme => {
  const host = document.createElement("div");
  host.id = "panel";
  host.style.width = "320px";
  host.dataset.mutinyScheme = scheme;
  document.body.append(host);
  const { A, B } = demoKitchenOptions();
  const base = A!.state, now = B!.state;
  const map = originalMap(base);

  // Use the viewer’s own native geometry, setGroupSelection, drawOverlay and frameElements.
  // Only the WebGL context and final camera movement are omitted.
  const solidsById = new Map<string, Solid[]>();
  for (const s of modelSolids(now)) solidsById.set(s.elementId, [...(solidsById.get(s.elementId) ?? []), s]);
  const groupRoot = new THREE.Group();
  const frame = jest.fn();
  const viewer = Object.assign(Object.create(ModelViewer3D.prototype) as ModelViewer3D, {
    groupRoot, frame, solidsById, hiddenGroups: new Set(), hiddenElements: new Set(), highlightRoot: new THREE.Group(),
    palette: { groupSelected: new THREE.MeshBasicMaterial(), selectedEdge: new THREE.LineBasicMaterial() },
  });
  act(() => renderChanges(host, { base, now, map, differentBase: false, viewer }));
  const query = within(host);
  fireEvent.click(query.getByText("Draft work sequence"));
  const region = host.querySelector<HTMLElement>(".work-sequence")!;
  expect(region.closest(".changes-card")).toHaveAttribute("data-mutiny-scheme",scheme);
  expect(region.querySelector("svg")).toHaveAttribute("width","100%");
  expect(region.textContent).not.toContain("$");
  const power = within(region).getByLabelText(/Rough-in · power.*placeholder/i);
  const bars = () => region.querySelectorAll("svg rect[data-step]");
  expect(bars()).toHaveLength(7);
  const original = region.querySelector('[data-step="close"]')!.getAttribute("x");
  fireEvent.change(power, { target: { value: "4" } });
  expect(region.querySelector('[data-step="close"]')!.getAttribute("x")).not.toBe(original);
  fireEvent.change(power, { target: { value: "0" } });
  expect(within(region).getByRole("alert")).toHaveTextContent(/whole days/);
  expect(bars()).toHaveLength(0);
  fireEvent.change(power, { target: { value: "2" } });
  expect(bars()).toHaveLength(7);
  expect(within(region).getByRole("button", { name: /Demo · removals/ })).toBeDisabled();
  const select = jest.spyOn(viewer, "setGroupSelection");
  await act(async () => { fireEvent.click(within(region).getByRole("button", { name: /Rough-in · water/ })); });
  const ids = [...select.mock.calls.at(-1)![0]!];
  expect(ids.length).toBeGreaterThan(0);
  expect(ids.every(id => now.elements[id]?.id === id)).toBe(true);
  expect(groupRoot.children.length).toBeGreaterThan(0);
  expect(groupRoot.children[0]).toBeInstanceOf(THREE.Mesh);
  expect(frame).toHaveBeenCalledWith(expect.any(THREE.Box3), false);
  act(() => renderChanges(host, { base, now: base, map, differentBase: false, viewer }));
  expect(groupRoot.children).toHaveLength(0);
  expect(query.queryByText("Draft work sequence")).toBeNull();
});

test("a pending camera frame cannot resurrect an obsolete highlight", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const { A, B } = demoKitchenOptions();
  const base = A!.state, now = B!.state;
  let finish!: (ok: boolean) => void;
  const viewer = {
    frameElements: () => new Promise<boolean>(resolve => { finish = resolve; }),
    setGroupSelection: jest.fn(),
  };
  act(() => renderChanges(host, { base, now, map: originalMap(base), differentBase: false, viewer }));
  fireEvent.click(within(host).getByText("Draft work sequence"));
  fireEvent.click(within(host).getByRole("button", { name: /Rough-in · power/ }));
  act(() => unmountChanges());
  await act(async () => { finish(true); });
  expect(viewer.setGroupSelection).not.toHaveBeenCalled();
});
