// @mutinybim-bare-kernel: the helper owns no model or GL context.
import * as THREE from "three";
import { measure, previewLayer } from "../furnish-scene";
import { sized } from "../furnish-catalogue";

it("measures between surface hits in kernel millimetres including the vertical component", () => {
  const a = { x: 0, y: 0, z: 0 };
  expect(measure(a, { x: 300, y: 400, z: 1200 })).toBe("Modelled · 1300 mm · 51 ⅛ in");
  expect(measure(a, { x: 56.5 * 25.4, y: 0, z: 0 })).toBe("Modelled · 1435 mm · 56 ½ in");
  expect(measure(a, { x: 0, y: NaN, z: 0 })).toContain("not proven");
});

it.each(["light", "dark"] as const)("reuses preview meshes and removes only its own layer in %s", mode => {
  const scene = new THREE.Scene(), keeper = new THREE.Group();
  scene.add(keeper);
  const invalidate = jest.fn(), layer = previewLayer(scene, mode, invalidate);
  const root = scene.children[1];
  expect(root.userData.nonPickable).toBe(true);
  const p = { at: { x: 1, y: 1 }, turn: 0, width: .78, depth: .83 };
  layer.show(p, [], .84, true, sized("club-chair"));
  const ghost = root.children[0], first = ghost.children[0] as THREE.Mesh;
  const dispose = jest.spyOn(first.geometry, "dispose");
  expect(ghost.children.length).toBeGreaterThan(1);
  layer.show({ ...p, turn: 90 }, [{ verdict: "fail", reason: "Blocked", name: "Door", rings: [] }], .84, true, sized("club-chair"));
  expect(ghost.children[0]).toBe(first);
  expect(ghost.rotation.y).toBeCloseTo(Math.PI / 2);
  layer.ruler([{ x: 0, y: 0, z: 0 }, { x: 1, y: 2, z: 3 }]);
  expect(ghost.visible).toBe(false);
  layer.dispose();
  expect(invalidate).toHaveBeenCalled();
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(scene.children).toEqual([keeper]);
});
