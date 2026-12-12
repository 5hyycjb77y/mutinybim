import * as THREE from "three";
import { SCENE_LIGHTING_PRESETS } from "@permitzip/bim-viewer-3d";
import { emitters, lensBounds } from "../light-fixtures";
import { presetFor, setSolarKey } from "../light-scene";
import { sunDirection, positionAt, SEASONS } from "../light-time";

it("turns on at dusk and keeps exact low sun without rewriting the shared presets", () => {
  const key = new THREE.DirectionalLight(), before = JSON.stringify(SCENE_LIGHTING_PRESETS);
  const site = { latBandDeg: 0, trueNorthDeg: 90 }, time = { ...SEASONS[0], hour: 17.8 };
  const sun = positionAt(site, time)!;
  const preset = presetFor(sun, time.hour);
  expect(preset).toBe("evening");
  const ray = sunDirection(site, sun);
  setSolarKey(key, ray.scene, preset, true);
  expect(key.position.clone().normalize().y).toBeCloseTo(ray.plan.z, 9);
  expect(key.castShadow).toBe(true);
  setSolarKey(key, ray.scene, preset, false);
  expect(key.castShadow).toBe(false);
  setSolarKey(key, [0, -1, 0], "night", true);
  expect(key.intensity).toBe(0);
  expect(key.castShadow).toBe(false);
  expect(JSON.stringify(SCENE_LIGHTING_PRESETS)).toEqual(before);
});

it("uses real diffuser bodies, keeps the tint local and does not populate empty houses", () => {
  const panel = { id: "panel", floorMm: 0, body: { center: [2, 2.5, -3] as const, size: [1, 0.1, 1.5] as const, yaw: 0 } };
  const lamp = { ...panel, id: "lamp", body: { ...panel.body, size: [0.1, 0.3, 0.2] as const } };
  const [warm, outside] = emitters([panel, lamp], "warm");
  expect(warm.positionMm).toEqual([2000, 3000, 2448]);
  expect(outside.diffuserPlane).toBe("vertical_double_face");
  expect(warm.colorHex).not.toBe(emitters([panel], "cool")[0].colorHex);
  expect(emitters([], "warm")).toEqual([]);
});

it("resolves an offset diffuser above the insertion plane, rotated into world axes", () => {
  const body = lensBounds({
    shape: "mesh", group: "electrical", elementId: "fixture" as never, version: 1,
    yaw: Math.PI / 2, center: [1, 0.4, -3], size: [0.2, 0.1, 1],
    mesh: { positions: new Float32Array([0.2, 2, 0, 0.4, 2.1, 1]), indices: new Uint32Array() },
  });
  expect(body.center[0]).toBeCloseTo(1.5);
  expect(body.center[1]).toBeCloseTo(2.45);
  expect(body.center[2]).toBeCloseTo(-3.3);
});
