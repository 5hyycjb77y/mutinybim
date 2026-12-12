// @mutinybim-bare-kernel: synthetic render signals, no hardware timing claim.
import * as THREE from "three";
import { frameWindow, walkQuality, watchFrames } from "../walk-performance";

it.each([[20, "fail"], [30, "pass"], [60, "pass"]] as const)("scores only after sustained rendered motion at %i fps", (fps, result) => {
  const measure = frameWindow();
  for (let i = 0; i < 3 * fps; i++) expect(measure(i * 1000 / fps, true, true)).toBeNull();
  expect(measure(3000, true, true)).toEqual({ fps, result });
  expect(measure(3100, false, true)).toBeNull();
  expect(measure(3110, true, false)).toBeNull();
  expect(measure(8000, true, true)).toBeNull();
});
it("counts a moving camera once per frame even with multiple passes and stops on a stale frame", () => {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
  const previous = scene.onAfterRender;
  const report = jest.fn();
  const meter = watchFrames(scene, report);
  try {
    for (let i = 0; i < 185; i++) {
      camera.position.x += 0.02;
      camera.updateMatrixWorld();
      for (let pass = 0; pass < 3; pass++) scene.onAfterRender({} as never, scene, camera, {} as never, {} as never, {} as never);
      meter.tick(i * 1000 / 60);
    }
    expect(report).toHaveBeenLastCalledWith("Measured here · 60.0 fps · pass");
    meter.tick(3100);
    expect(report).toHaveBeenLastCalledWith(expect.stringMatching(/not proven/));
  } finally { meter.dispose(); }
  expect(scene.onAfterRender).toBe(previous);
});
it("switches a compact viewport to draft and restores rendering and culling on exit", () => {
  const original = window.matchMedia;
  window.matchMedia = jest.fn(() => ({ matches: true }) as MediaQueryList);
  const scene = new THREE.Scene(), mesh = new THREE.Mesh(new THREE.BoxGeometry());
  mesh.userData.elementId = "wall";
  mesh.frustumCulled = false;
  scene.add(mesh);
  let quality: "standard" | "draft" | "high" = "standard";
  try {
    const budget = walkQuality({ scene, getRenderQuality: () => quality, setRenderQuality: value => { quality = value; } });
    budget.cull();
    expect(quality).toBe("draft");
    expect(mesh.frustumCulled).toBe(true);
    expect(mesh.geometry.boundingSphere).not.toBeNull();
    budget.dispose();
    expect(mesh.frustumCulled).toBe(false);
    expect(quality).toBe("standard");
  } finally { window.matchMedia = original; }
});
