import type { Camera, Mesh, Scene } from "three";
import type { ModelViewer3D } from "@permitzip/bim-viewer-3d";

export const waiting = "Frame rate not proven · Keep moving";

/** A three-second moving window. Only actual scene draws count. A stationary camera,
 * missing renders, a suspended tab or a long pause invalidate the previous sample. */
export function frameWindow() {
  const frames: number[] = [];
  return (now: number, moving: boolean, visible: boolean) => {
    const previous = frames.at(-1);
    if (!moving || !visible || (previous !== undefined && (now - previous > 500 || now <= previous))) {
      frames.length = 0;
      return null;
    }
    frames.push(now);
    while (frames.length > 1 && frames[1] <= now - 3000) frames.shift();
    if (now - frames[0] < 3000) return null;
    const fps = 1000 * (frames.length - 1) / (now - frames[0]);
    return { fps, result: fps >= 30 ? "pass" : "fail" };
  };
}

/** Collapse multiple render passes into one displayed camera sample per animation frame.
 * This measures scene render cadence, not GPU timer queries or a device classification. */
export function watchFrames(scene: Scene, report: (text: string) => void) {
  const measure = frameWindow();
  const previous = scene.onAfterRender;
  let drawn: Camera | null = null, lastText = "";
  let previousMatrix: number[] | null = null;
  const observe: Scene["onAfterRender"] = function (...args) {
    previous.apply(scene, args);
    drawn = args[2];
  };
  scene.onAfterRender = observe;
  const emit = (text: string) => {
    if (lastText !== text) { report(text); lastText = text; }
  };
  function reset() {
    drawn = null;
    previousMatrix = null;
    measure(0, false, false);
    emit(waiting);
  }
  reset();
  document.addEventListener("visibilitychange", reset);
  return {
    tick(now: number) {
      const matrix = drawn?.matrixWorld.elements;
      const moving = !!matrix && previousMatrix !== null && matrix.some((value, i) => Math.abs(value - previousMatrix![i]) > 1e-6);
      previousMatrix = matrix ? [...matrix] : null;
      drawn = null;
      const sample = measure(now, moving, !document.hidden);
      emit(sample ? `Measured here · ${sample.fps.toFixed(1)} fps · ${sample.result}` : waiting);
    },
    dispose() {
      if (scene.onAfterRender === observe) scene.onAfterRender = previous;
      document.removeEventListener("visibilitychange", reset);
    },
  };
}

export function walkQuality(viewer: Pick<ModelViewer3D, "scene" | "getRenderQuality" | "setRenderQuality">) {
  const quality = viewer.getRenderQuality();
  const compact = window.matchMedia("(max-width: 600px), (max-height: 500px) and (pointer: coarse)").matches;
  if (compact && quality !== "draft") viewer.setRenderQuality("draft");
  const changed = new Set<Mesh>();
  function cull() {
    viewer.scene.traverse(node => {
      const mesh = node as Mesh;
      // Keep sky, helpers and animated skinned meshes under their own culling policies.
      if (!mesh.isMesh || !mesh.userData.elementId || "isSkinnedMesh" in mesh) return;
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      if (!mesh.frustumCulled) { changed.add(mesh); mesh.frustumCulled = true; }
    });
  }
  return {
    cull,
    dispose() {
      changed.forEach(mesh => { mesh.frustumCulled = false; });
      if (compact && quality !== "draft" && viewer.getRenderQuality() === "draft") viewer.setRenderQuality(quality);
    },
  };
}
