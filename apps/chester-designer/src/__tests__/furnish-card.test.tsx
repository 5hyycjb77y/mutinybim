import { act, fireEvent, render, screen } from "@testing-library/react";
import * as THREE from "three";
import { House } from "../house";
import { blankKitchen } from "./kitchen-compare-fixture";
import { FurnitureCard, connectFurniture } from "../furnish-card";
import type { Tools } from "../furnish-gestures";
import { inventory } from "../furnish-model";
import type { Request } from "../furnish-context";

function fixture(empty = false) {
  const h = new House(blankKitchen());
  if (empty) return h;
  const start = h.run([
    { type: "create_level", levelId: "ground", name: "Floor", elevationMm: 0 },
    { type: "create_elements", kind: "wall", idPrefix: "outline", levelId: "ground",
      points: [{ x: 0, y: 0 }, { x: 4600, y: 0 }, { x: 4600, y: 3400 }, { x: 0, y: 3400 }, { x: 0, y: 0 }],
      size: { thicknessMm: 150, heightMm: 2500 } },
    { type: "place_space_in_walls", spaceId: "lounge", levelId: "ground", seed: { x: 1000, y: 1000 }, name: "Lounge" },
  ]);
  if ("error" in start) throw Error(start.error);
  return new House(start.state);
}
function run(scheme: "light" | "dark", empty = false) {
  const house = fixture(empty), release = jest.fn(), select = jest.fn();
  const stage = document.createElement("div");
  document.body.append(stage);
  Object.defineProperty(document, "elementFromPoint", { configurable: true, value: (x: number) => x < 0 ? null : stage });
  const viewer: Tools["viewer"] = {
    scene: new THREE.Scene(), claimPointer: () => release, getMode: () => "3d", setMode: jest.fn(), frame: jest.fn(),
    pickSurface: (x, y) => ({ point: { x, y, z: 100 }, normal: null, elementId: null, linked: null }),
    planPointAt: (x, y) => ({ x, y }), gameWalking: () => false, pickNative: () => null,
  };
  const tools: Tools = { house, viewer, stage, select, active: () => true, land: r => r.ok };
  const mounted = render(<FurnitureCard tools={tools} scheme={scheme} selected={null} />);
  function pointer(type: string, pointerId: number, clientX: number, clientY: number, target = stage) {
    const event = new MouseEvent(type, { clientX, clientY, bubbles: true, cancelable: true });
    Object.defineProperty(event, "pointerId", { value: pointerId });
    act(() => { target.dispatchEvent(event); });
  }
  return { stage, house, viewer, release, select, pointer, ...mounted };
}

afterEach(() => {
  document.body.querySelectorAll(":scope > div:empty").forEach(x => x.remove());
  Reflect.deleteProperty(document, "elementFromPoint");
});

it.each(["light", "dark"] as const)("shows an accessible %s catalogue, measurement and printable totals on an empty model", scheme => {
  const { viewer, container, pointer, unmount } = run(scheme, true);
  expect(container.querySelector(".furnish")).toHaveAttribute("data-mutiny-scheme", scheme);
  expect(screen.getAllByRole("option")).toHaveLength(42);
  expect(screen.getByRole("img", { name: /modelled preview/ })).toBeVisible();
  expect(document.querySelector(".f-schedule")).toHaveTextContent("0 pieces");
  fireEvent.click(screen.getByRole("button", { name: "Plan view" }));
  expect(viewer.setMode).toHaveBeenCalledWith("plan");
  fireEvent.click(screen.getByRole("button", { name: "Measure" }));
  pointer("pointerdown", 1, 1500, 1200);
  pointer("pointerdown", 1, 1800, 1600);
  expect(screen.getByRole("status")).toHaveTextContent("Modelled · 500 mm · 19 ⅝ in");
  unmount();
  expect(document.querySelector(".f-schedule")).toBeNull();
  expect(viewer.scene.children).toHaveLength(0);
});

it("places from a two-finger drag as one native undo step and releases capture", () => {
  const { house, pointer, select, release } = run("dark");
  fireEvent.change(screen.getByLabelText("Furniture library"), { target: { value: "club-chair" } });
  const before = house.raw;
  pointer("pointerdown", 1, -12, 5, screen.getByRole("button", { name: /Drag or tap/ }));
  pointer("pointermove", 1, 2000, 1300);
  pointer("pointerdown", 2, 2100, 1300);
  pointer("pointermove", 2, 2000, 1200);
  expect(house.raw).toBe(before);
  pointer("pointerup", 2, 2000, 1200);
  expect(house.raw).toBe(before);
  pointer("pointerup", 1, 2000, 1300);
  expect(select).toHaveBeenCalledTimes(1);
  expect(release).toHaveBeenCalledTimes(1);
  expect(inventory(house)).toMatchObject([{ name: "Club chair", turn: 90 }]);
  expect(house.undo()).toBe(true);
  expect(house.raw).toBe(before);
});

it("keeps a cancelled placement out of undo and exits on lost capture", () => {
  const { house, pointer, release } = run("light");
  fireEvent.click(screen.getByRole("button", { name: /Drag or tap/ }));
  pointer("pointerdown", 1, 2000, 1200);
  pointer("pointermove", 1, 2010, 1230);
  pointer("pointercancel", 1, 2020, 1230);
  pointer("pointerup", 1, 2020, 1230);
  expect(house.canUndo()).toBe(false);
  expect(release).toHaveBeenCalledTimes(1);
});

it("only applies scheme previews to a staged house", () => {
  const live = fixture(), staged = new House(live.raw);
  connectFurniture(live);
  function request(house: House) {
    const detail: Request = { action: "place", house, key: "sofa", at: { x: 2, y: 1.6 }, turn: 0 };
    window.dispatchEvent(new CustomEvent("chester:furnish", { detail }));
    return detail.result;
  }
  expect(request(live)).toBeUndefined();
  expect(live.canUndo()).toBe(false);
  expect(request(staged)?.ok).toBe(true);
  expect(inventory(staged)).toHaveLength(1);
});
