// SPDX-License-Identifier: Apache-2.0
import * as THREE from "three";
import { ShowerWorkshopSpray, SHOWER_VISUAL_BUDGET, type ShowerVisualBinding, type ShowerVisualReceipt,
  type ShowerVisualPath } from "../src/shower-workshop-spray";

const binding: ShowerVisualBinding = {
  modelId: "synthetic-test", revisionId: "r1", geometryRevision: "g1", configurationId: "c1",
  modeId: "rain", outletIds: ["rain-head"],
};
const paths: ShowerVisualPath[] = Array.from({ length: 121 }, (_, i) => ({
  outletId: "rain-head", sampleId: "rain/" + String(i).padStart(3, "0"),
  originMm: [250 + i, 200, 2100], hitMm: [100 + i * 3, 200, 0],
}));
const receipt: ShowerVisualReceipt = { binding, geometryComplete: true, paths };

function meshes(root: THREE.Object3D) {
  return root.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>[];
}
function geometryBytes(root: THREE.Object3D) {
  return meshes(root).map(m => Array.from(m.geometry.getAttribute("position").array));
}

test("one native material-backed draw, bounded buffers, existing scene untouched", () => {
  const scene = new THREE.Scene();
  const other = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  scene.add(other);
  const spray = new ShowerWorkshopSpray(scene);
  expect(scene.children).toEqual([other]);
  expect(spray.start(binding, receipt, 91)).toMatchObject({
    status: "partial", omittedPaths: 57, draws: 1, streaks: 128, triangles: 512,
  });
  const mesh = meshes(scene)[1]!;
  expect(mesh.material).toBeInstanceOf(THREE.MeshPhysicalMaterial);
  expect(mesh.material.depthWrite).toBe(false);
  expect(mesh.material.forceSinglePass).toBe(true);
  expect(mesh.frustumCulled).toBe(true);
  expect(mesh.castShadow).toBe(false);
  expect(mesh.geometry.index!.count).toBe(512 * 3);
  const attr = mesh.geometry.getAttribute("position");
  const before = attr.array.slice();
  spray.step(0.025, binding);
  expect(attr.array).not.toEqual(before);
  expect(mesh.geometry.getAttribute("position")).toBe(attr);
  for (let i = 0; i < attr.count; i++) {
    const p = new THREE.Vector3().fromBufferAttribute(attr, i);
    expect(mesh.geometry.boundingBox!.containsPoint(p)).toBe(true);
  }
  expect(new THREE.Raycaster(new THREE.Vector3(0.3, 1, 0), new THREE.Vector3(0, 0, -1)).intersectObject(mesh)).toHaveLength(0);
  let geoDispose = 0, matDispose = 0;
  mesh.geometry.addEventListener("dispose", () => geoDispose++);
  mesh.material.addEventListener("dispose", () => matDispose++);
  spray.dispose(); spray.stop();
  expect([geoDispose, matDispose]).toEqual([1, 1]);
  expect(scene.children).toEqual([other]);
});

test("seed and absolute age are deterministic; reversed inputs and different frame subdivision", () => {
  const a = new THREE.Scene(), b = new THREE.Scene();
  const x = new ShowerWorkshopSpray(a), y = new ShowerWorkshopSpray(b);
  x.start(binding, receipt, 189);
  y.start(binding, { ...receipt, paths: [...paths].reverse() }, 189);
  for (let i = 0; i < 30; i++) x.step(i / 60, binding);
  x.step(0.8, binding); y.step(0.8, binding);
  expect(geometryBytes(a)).toEqual(geometryBytes(b));
  y.start(binding, receipt, 191); y.step(0.8, binding);
  expect(geometryBytes(a)).not.toEqual(geometryBytes(b));
  x.stop(); y.stop();
});

test("kernel mm/Z-up mapping, linear confirmed path only", () => {
  const scene = new THREE.Scene();
  const spray = new ShowerWorkshopSpray(scene);
  spray.start(binding, { ...receipt, paths: [
    { outletId: "rain-head", sampleId: "one", originMm: [101, 302, 2100], hitMm: [101, 302, 0] },
  ] }, 0);
  const pos = meshes(scene)[0]!.geometry.getAttribute("position");
  for (let i = 0; i < 20; i++) {
    spray.step(i * 0.07, binding);
    for (let j = 0; j < pos.count; j++) {
      expect(pos.getX(j)).toBeCloseTo(0.101, 2);
      expect(pos.getZ(j)).toBeCloseTo(-0.302, 2);
      expect(pos.getY(j)).toBeGreaterThanOrEqual(0);
      expect(pos.getY(j)).toBeLessThanOrEqual(2.100001);
    }
  }
  spray.stop();
});

test("stale binding or unknown clock immediately removes resources; no stale revive", () => {
  for (const changed of [
    { ...binding, modelId: "other" }, { ...binding, revisionId: "r2" },
    { ...binding, geometryRevision: "g2" }, { ...binding, configurationId: "c2" },
    { ...binding, modeId: "off" }, { ...binding, outletIds: ["other"] },
  ]) {
    const scene = new THREE.Scene(); const spray = new ShowerWorkshopSpray(scene);
    spray.start(binding, receipt, 1);
    expect(spray.step(1, changed).status).toBe("refused");
    expect(scene.children).toHaveLength(0);
    expect(spray.step(2, binding).status).toBe("refused");
  }
  const scene = new THREE.Scene(); const spray = new ShowerWorkshopSpray(scene);
  spray.start(binding, receipt, 1);
  expect(spray.step(NaN, binding).status).toBe("refused");
  expect(scene.children).toHaveLength(0);
});

test("unsupported and malformed input never creates phantom geometry", () => {
  const scene = new THREE.Scene(), spray = new ShowerWorkshopSpray(scene);
  const p = paths[0]!;
  for (const bad of [
    { ...receipt, geometryComplete: false },
    { ...receipt, binding: { ...binding, revisionId: "stale" } },
    { ...receipt, paths: [p, p] },
    { ...receipt, paths: [{ ...p, outletId: "unselected" }] },
    { ...receipt, paths: Array.from({ length: 4097 }, (_, i) => ({ ...p, sampleId: String(i) })) },
    { ...receipt, paths: [{ ...p, hitMm: [NaN, 0, 0] as const }] },
    { ...receipt, paths: [{ ...p, hitMm: null }] },
    { ...receipt, paths: [{ ...p, hitMm: p.originMm }] },
  ]) {
    spray.start(binding, receipt, 1);
    expect(spray.start(binding, bad, 1).status).toBe("refused");
    expect(scene.children).toHaveLength(0);
  }
  expect(spray.start(binding, receipt, -1).status).toBe("refused");
});

test("five outlets cap draw/triangles; unknown paths omitted, six rejected", () => {
  const outlets = ["rain", "body1", "body2", "body3", "body4"];
  const current = { ...binding, outletIds: outlets };
  const all = outlets.flatMap(outletId => paths.map(p => ({ ...p, outletId, sampleId: outletId + p.sampleId })));
  const scene = new THREE.Scene(), spray = new ShowerWorkshopSpray(scene);
  expect(spray.start(current, { binding: current, geometryComplete: true, paths: all }, 5)).toMatchObject({
    draws: SHOWER_VISUAL_BUDGET.draws, streaks: SHOWER_VISUAL_BUDGET.streaks, triangles: SHOWER_VISUAL_BUDGET.triangles,
  });
  const six = { ...binding, outletIds: [...outlets, "six"] };
  expect(spray.start(six, { binding: six, geometryComplete: true, paths: all }, 5).status).toBe("refused");
  expect(scene.children).toHaveLength(0);
  expect(spray.start(binding, { ...receipt, paths: [paths[0]!, { ...paths[1]!, hitMm: null }] }, 3)).toMatchObject({
    status: "partial", omittedPaths: 1, streaks: 2, triangles: 8,
  });
  spray.stop();
});

test("50 start stop cycles dispose exactly once; no geometry retained", () => {
  const scene = new THREE.Scene(), spray = new ShowerWorkshopSpray(scene);
  let disposed = 0;
  for (let i = 0; i < 50; i++) {
    spray.start(binding, receipt, i);
    const mesh = meshes(scene)[0]!;
    mesh.material.addEventListener("dispose", () => disposed++);
    mesh.geometry.addEventListener("dispose", () => disposed++);
    spray.stop(); spray.stop();
    expect(scene.children).toHaveLength(0);
  }
  expect(disposed).toBe(100);
});
