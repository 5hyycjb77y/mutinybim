import { act, fireEvent, screen } from "@testing-library/react";
import * as THREE from "three";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { DEFAULT_SETTINGS, type ModelState } from "@permitzip/bim-kernel";
import { mutinyDarkTheme, mutinyDefaultTheme } from "@permitzip/bim-ui";
import { liveDisplayOf, modelSolids, type CategoryView } from "@permitzip/bim-viewer-3d";
import { Log } from "../../../../packages/bim-kernel/__tests__/a13a-fixtures";
import { recordObservation, type CircuitMap } from "../circuits";
import { mountXray } from "../xray";
import { chesterViewModel, xrayCircuits } from "../xray-model";

function fixture(): ModelState {
  installFirstPartyAddOns();
  const model = new Log({ modelId: "synthetic-xray", revision: 0 as ModelState["revision"], elements: {}, connections: [], settings: DEFAULT_SETTINGS });
  const outline = [{ x: 0, y: 0 }, { x: 4000, y: 0 }, { x: 4000, y: 3000 }, { x: 0, y: 3000 }];
  model.ok({ type: "create_level", levelId: "L1", name: "Main", elevationMm: 0 });
  model.ok({ type: "create_level", levelId: "roof", name: "Roof", elevationMm: 2600 });
  model.ok({ type: "create_element", elementId: "wall", kind: "wall", levelId: "L1",
    placement: { kind: "line", start: outline[0], end: outline[1] }, size: { heightMm: 2600, thicknessMm: 150 } });
  model.ok({ type: "create_element", elementId: "slab", kind: "slab", levelId: "L1", placement: { kind: "area", outline }, size: { thicknessMm: 150 } });
  model.ok({ type: "create_element", elementId: "roof-1", kind: "architecture.roof", levelId: "roof", placement: { kind: "area", outline },
    size: { thicknessMm: 120 }, values: { "architecture.roof_form": "flat" } });
  return model.head;
}

const peopleMap = (): CircuitMap => ({
  app: "519-chester-circuits", version: 1, savedAt: "2026-01-01T00:00:00Z",
  panel: { make: "Synthetic", location: "", mainA: 100, serviceA: 100, spaces: 6, system: "", note: "" },
  breakers: [{ id: "b2", slot: 2, poles: 1, amps: 15, label: "West", kind: "standard" },
    { id: "b1", slot: 1, poles: 1, amps: 15, label: "East", kind: "standard" }],
  devices: [
    { id: "d1", kind: "receptacle", room: "Test", at: { x: 1, y: 1 }, heightIn: 20, breaker: "b2", from: "field" },
    { id: "d2", kind: "light", room: "Test", at: { x: 2, y: 1 }, breaker: "b1", from: "model" },
    { id: "unplaced", kind: "light", room: "Test", breaker: "b1", from: "model" },
    { id: "conflict", kind: "light", room: "Test", at: { x: 3, y: 1 }, breaker: "b2", from: "model" },
    { id: "abandoned", kind: "light", room: "Test", at: { x: 3, y: 2 }, breaker: "b1", from: "model", off: true },
  ],
  house: { livingM2: 12, heatWPerM2: 50, heatAllMapped: false, heatPumpInterlocked: false },
  observations: [
    { breakerId: "b1", deviceId: "d1", reading: "dead", observedAt: "2026-01-01T00:00:00Z" },
    { breakerId: "b1", deviceId: "conflict", reading: "dead", observedAt: "2026-01-01T00:00:00Z" },
    { breakerId: "b2", deviceId: "conflict", reading: "dead", observedAt: "2026-01-01T00:00:00Z" },
  ],
});

it("retains separate evidence styles in one circuit and assigns stable distinct theme colors", () => {
  const map = peopleMap();
  const [east, west] = xrayCircuits(map, 100);
  expect(east).toMatchObject({ id: "b1", observed: [[1000, 1000, 608]], assumed: [[2000, 1000, 506.4]], unplaced: 1 });
  expect(west).toMatchObject({ id: "b2", observed: [], assumed: [], unplaced: 0 });
  expect(east!.color).not.toEqual(west!.color);
  map.breakers.reverse();
  expect(xrayCircuits(map, 100).map(x => x.color)).toEqual([east!.color, west!.color]);
});

it.each(["light", "dark"])("enables and restores the real authored 3D view, plus legend on a 360 px %s DOM", (theme) => {
  const model = fixture();
  const map = peopleMap();
  const diagram = theme === "dark";
  if (diagram) map.panel.location = "Garage";
  const host = document.createElement("div");
  host.id = "chester-xray";
  host.style.width = "360px";
  document.body.append(host);
  const scene = new THREE.Scene(), unchanged = new THREE.Group();
  scene.add(unchanged);
  let view: CategoryView | null = null, shown = chesterViewModel(model, false), changed: (() => void) | undefined;
  let ui!: ReturnType<typeof mountXray>;
  const readMap = jest.fn(() => map);
  const redraw = jest.fn(() => {
    shown = chesterViewModel(model, ui.active);
    ui.draw(shown, diagram ? { x: 0.25, y: 0.5 } : undefined);
  });
  act(() => { ui = mountXray(host, { scene, setCategoryView: v => { view = v; } }, readMap, redraw, fn => {
    changed = fn;
    return () => { changed = undefined; };
  }); });
  try {
    host.dataset.mutinyScheme = theme;
    const toggle = screen.getByRole("button", { name: "X-ray" });
    expect(host.style.width).toBe("360px");
    expect(getComputedStyle(host).getPropertyValue("--mutiny-panel")).toBe(
      (theme === "dark" ? mutinyDarkTheme : mutinyDefaultTheme).colors.panel,
    );
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    const baseline = modelSolids(shown);
    expect(baseline.map(s => s.elementId)).toContain("wall");
    expect(baseline.map(s => s.elementId)).not.toContain("roof-1");
    expect(scene.children).toEqual([unchanged]);
    expect(readMap).not.toHaveBeenCalled();
    expect(redraw).not.toHaveBeenCalled();
    expect(liveDisplayOf(shown, null, view)).toBeNull();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Solid = mapped by breaker observation. Dashed = assumed.")).toBeVisible();
    expect(screen.getByText(/1 mapped · 1 assumed · 1 unplaced/)).toBeVisible();
    expect(screen.getByText(diagram ? /diagram point in the garage, not a panel location/ : /no modelled panel to link to/)).toBeVisible();
    const native = modelSolids(shown);
    expect(native.map(s => s.elementId)).toEqual(expect.arrayContaining(["wall", "slab", "roof-1"]));
    const display = liveDisplayOf(shown, null, view)!;
    expect(display(shown.elements.wall!).halftone).toBe(true);
    expect(display(shown.elements["roof-1"]!).halftone).toBe(true);
    expect(display(shown.elements.slab!).halftone).toBe(false);

    const layer = scene.getObjectByName("chester-circuit-xray")!;
    expect(layer.children).toHaveLength(2);
    const [mapped, assumed] = layer.children as THREE.LineSegments[];
    expect(mapped!.material).toBeInstanceOf(THREE.LineBasicMaterial);
    expect(mapped!.material).not.toBeInstanceOf(THREE.LineDashedMaterial);
    expect(assumed!.material).toBeInstanceOf(THREE.LineDashedMaterial);
    expect(assumed!.geometry.hasAttribute("lineDistance")).toBe(true);
    const first = mapped!.geometry.getAttribute("position");
    expect(first.count).toBe(diagram ? 4 : 2);
    expect(first.getX(0)).toBeCloseTo(diagram ? 0.25 : 1);
    expect(first.getY(0)).toBeCloseTo(diagram ? 1.2 : 0.508);
    expect(first.getZ(0)).toBeCloseTo(diagram ? -0.5 : -1);
    expect((mapped!.material as THREE.LineBasicMaterial).color).toEqual((assumed!.material as THREE.LineBasicMaterial).color);

    const dispose = jest.spyOn(mapped!.geometry, "dispose");
    recordObservation(map, "d2", "b1", "dead");
    act(() => changed!());
    expect(screen.getByText(/2 mapped · 0 assumed · 1 unplaced/)).toBeVisible();
    expect(dispose).toHaveBeenCalledTimes(1);

    fireEvent.click(toggle);
    expect(screen.queryByText("Circuit X-ray")).not.toBeInTheDocument();
    expect(scene.children).toEqual([unchanged]);
    expect(modelSolids(shown)).toEqual(baseline);
    expect(liveDisplayOf(shown, null, view)).toBeNull();
    expect(changed).toBeUndefined();
    const calls = readMap.mock.calls.length;
    ui.draw(shown);
    expect(readMap).toHaveBeenCalledTimes(calls);
  } finally {
    act(() => ui.unmount());
    host.remove();
  }
});
