import * as THREE from "three";
import { mutinyDarkTheme, mutinyDefaultTheme } from "@permitzip/bim-ui";
import type { Point } from "./house";
import { solids, type Design } from "./furnish-catalogue";
import { rectangle, offset, type Pose } from "./furnish-geometry";
import type { Halo } from "./furnish-halos";
import { inch } from "./words";

export interface Hit extends Point { z: number }
export function measure(a: Hit, b: Hit): string {
  const distance = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  return Number.isFinite(distance) ? "Modelled · " + Math.round(distance) + " mm · " + inch(distance / 25.4) : "Distance not proven";
}

// Reuse geometry and materials while dragging. Rebuild only the small dynamic overlay,
// never the authored model or its mesh cache. Positions are scene metres, Y up.
export function previewLayer(scene: THREE.Scene, scheme: "light" | "dark", invalidate: () => void) {
  const theme = scheme === "dark" ? mutinyDarkTheme : mutinyDefaultTheme;
  const root = new THREE.Group(), ghost = new THREE.Group();
  root.name = "Furniture guidance";
  root.userData.nonPickable = true;
  scene.add(root);
  root.add(ghost);
  const box = new THREE.BoxGeometry(), tube = new THREE.CylinderGeometry(.5, .5, 1, 16);
  const paint = new THREE.MeshBasicMaterial({ color: theme.viewer.hover, transparent: true, opacity: .55,
    toneMapped: false, depthWrite: false, depthTest: false });
  const meshes: THREE.Mesh[] = [];
  function strokes(color: string) {
    const geometry = new THREE.BufferGeometry();
    const material = new THREE.LineBasicMaterial({ color, transparent: true, toneMapped: false, depthWrite: false, depthTest: false });
    const line = new THREE.LineSegments(geometry, material);
    line.frustumCulled = false; // Only the active screen annotation.
    line.renderOrder = 20;
    root.add(line);
    let coords = new THREE.BufferAttribute(new Float32Array(768), 3).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute("position", coords);
    return {
      draw(data: number[]) {
        if (data.length > coords.array.length) {
          geometry.dispose();
          coords = new THREE.BufferAttribute(new Float32Array(data.length * 2), 3).setUsage(THREE.DynamicDrawUsage);
          geometry.setAttribute("position", coords);
        }
        coords.array.set(data);
        coords.needsUpdate = true;
        geometry.setDrawRange(0, data.length / 3);
        line.visible = !!data.length;
      },
      dispose() { geometry.dispose(); material.dispose(); },
    };
  }
  const guides = strokes(theme.viewer.hover), problems = strokes(theme.colors.danger);
  const tint = new THREE.MeshBasicMaterial({ color: theme.colors.warning, transparent: true,
    opacity: .34, depthWrite: false, depthTest: false, side: THREE.DoubleSide, toneMapped: false });
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(), tint);
  shade.rotation.x = -Math.PI / 2;
  shade.renderOrder = 18;
  root.add(shade);
  root.visible = false;
  function show(p: Pose, results: Halo[], height: number, dragging: boolean, d?: Design) {
    root.visible = true;
    ghost.visible = dragging;
    const failed = results.some(h => h.verdict === "fail");
    const fine: number[] = [], warn: number[] = [];
    const ring = (outline: Point[], warning: boolean) => {
      const lines = warning ? warn : fine;
      outline.forEach((a, i) => {
        const b = outline[(i + 1) % outline.length];
        lines.push(a.x, .04, -a.y, b.x, .04, -b.y);
      });
    };
    ring(rectangle(p), failed);
    const front = p.depth / 2;
    ring([offset(p.at, front, -.09, p.turn), offset(p.at, front + .13, 0, p.turn),
      offset(p.at, front, .09, p.turn)], failed);
    for (const h of results) for (const r of h.rings) ring(r, h.verdict === "fail");
    guides.draw(fine); problems.draw(warn);
    shade.visible = failed;
    shade.position.set(p.at.x, .04, -p.at.y);
    shade.rotation.order = "YXZ";
    shade.rotation.y = p.turn * Math.PI / 180;
    shade.scale.set(p.depth, p.width, 1);
    if (dragging) {
      ghost.position.copy(shade.position);
      ghost.rotation.y = shade.rotation.y;
      paint.color.set(failed ? theme.colors.warning : theme.viewer.hover);
      const bodies = d ? solids(d) : [{ shape: "box", depth: p.depth * 1000, width: p.width * 1000, height: height * 1000, x: 0, y: 0, base: 0 }];
      for (const m of meshes) m.visible = false;
      bodies.forEach((s, i) => {
        const geom = s.shape === "box" ? box : tube;
        if (!meshes[i]) {
          const mesh = new THREE.Mesh(geom, paint);
          mesh.renderOrder = 17;
          ghost.add(mesh);
          meshes.push(mesh);
        }
        const mesh = meshes[i];
        mesh.geometry = geom;
        mesh.visible = true;
        mesh.scale.set(s.depth / 1000, s.height / 1000, s.width / 1000);
        mesh.position.set(s.x / 1000, (s.base + s.height / 2) / 1000, -s.y / 1000);
      });
    }
    invalidate();
  }
  function ruler(points: Hit[]) {
    root.visible = true;
    ghost.visible = shade.visible = false;
    const data: number[] = [];
    for (const { x, y, z } of points) for (const axis of [0, 1, 2]) {
      const p = [x / 1000, z / 1000, -y / 1000];
      const a = [...p], b = [...p];
      a[axis] -= .08; b[axis] += .08;
      data.push(...a, ...b);
    }
    if (points.length === 2) for (const p of points) data.push(p.x / 1000, p.z / 1000, -p.y / 1000);
    guides.draw(data); problems.draw([]);
    invalidate();
  }
  return {
    show, ruler,
    hide() { root.visible = false; invalidate(); },
    dispose() {
      root.removeFromParent();
      guides.dispose(); problems.dispose(); box.dispose(); tube.dispose(); paint.dispose();
      shade.geometry.dispose(); tint.dispose();
      invalidate();
    },
  };
}
