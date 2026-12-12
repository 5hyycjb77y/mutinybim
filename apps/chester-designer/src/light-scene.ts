import * as THREE from "three";
import { SCENE_LIGHTING_PRESETS, type ModelViewer3D, type SceneLightingPreset } from "@permitzip/bim-viewer-3d";
import type { House } from "./house";
import { daylightModel } from "./daylight-model";
import { lightFloors } from "./light-floors";
import { modelLamps, emitters } from "./light-fixtures";
import { sunDirection, positionAt, type SolarTime, type Tint } from "./light-time";
import type { Sun, SunSite } from "./sun-position";

export function presetFor(sun: Sun, hour: number): SceneLightingPreset {
  if (!sun.up) return "night";
  if (hour > 12 && sun.elevationDeg < 6) return "evening";
  return hour < 10.5 ? "morning" : hour < 14.5 ? "noon" : "afternoon";
}

/** Use one cached directional shadow map in both orbit and walk. The viewer's
 * default cascades use fixed preset angles and regenerate on camera movement.
 * Never modify its shared presets or bake a new environment per slider tick. */
export function setSolarKey(key: THREE.DirectionalLight, scene: readonly [number, number, number], preset: SceneLightingPreset, shadows: boolean) {
  key.position.set(...scene).multiplyScalar(120).add(key.target.position);
  key.intensity = scene[1] > 0 ? SCENE_LIGHTING_PRESETS[preset].sunIntensity : 0;
  key.castShadow = shadows && key.intensity > 0;
}

export function mountLightScene(viewer: ModelViewer3D, house: House, site: SunSite) {
  const phone = matchMedia("(max-width: 600px), (pointer: coarse) and (max-height: 500px)");
  const quality = viewer.getRenderQuality();
  // The public setSun clamps elevation and doesn't distinguish the fill lamp.
  // Keep the adapter local so low sun and sunset use the solver's exact angle.
  const key = (viewer as unknown as { sunLight: THREE.DirectionalLight }).sunLight;
  let compact = false, lastPreset: SceneLightingPreset | undefined;
  let source: House["raw"] | undefined, floor: ReturnType<typeof lightFloors> | undefined;
  let lamps: ReturnType<typeof modelLamps> = [], lastTint: Tint | "off" | undefined;
  let context = daylightModel(house);
  let time: SolarTime, color: Tint;
  function budget() {
    compact = phone.matches || quality === "draft";
    viewer.setRenderStyle({
      id: "chester.sunlight", label: "Window light", shading: "realistic", hideEdges: true, physicalMaterials: true,
      environment: compact ? "none" : "room", sky: { kind: "solid" },
      shadows: { csm: false, maxSpotShadows: 0, iesProjection: false },
      postProcess: { ao: false, bloom: !compact, bloomStrength: 0.12, bloomThreshold: 1.3, antialias: "none" },
    });
    if (viewer.getRenderQuality() !== (compact ? "draft" : quality)) viewer.setRenderQuality(compact ? "draft" : quality);
    source = lastPreset = undefined;
  }
  function update(now: SolarTime, tint: Tint) {
    time = now;
    color = tint;
    if (source !== house.raw) {
      if (floor) context = daylightModel(house);
      floor?.dispose();
      floor = lightFloors(house, context, compact);
      viewer.scene.add(floor.group);
      lamps = modelLamps(house.raw);
      lastTint = undefined;
      source = house.raw;
    }
    const sun = positionAt(site, time);
    const preset = sun ? presetFor(sun, time.hour) : "no_shadows";
    const angle = sun && sunDirection(site, sun);
    const shadows = !compact && !!sun?.up;
    if (preset !== lastPreset) {
      viewer.setLightingPreset(preset);
      viewer.setShadows(shadows);
      lastPreset = preset;
    }
    setSolarKey(key, angle?.scene ?? [0, -1, 0], preset, shadows);
    const nextTint = preset === "evening" || preset === "night" ? tint : "off";
    if (lastTint !== nextTint) {
      viewer.setLightEmitters(nextTint === "off" ? [] : emitters(lamps, nextTint));
      lastTint = nextTint;
    }
    floor?.update(angle?.plan ?? { x: 0, y: 0, z: -1 });
    viewer.renderer.shadowMap.needsUpdate = shadows;
    Object.assign(viewer, { renderDirty: true });
  }
  budget();
  const resize = () => { budget(); update(time, color); };
  phone.addEventListener("change", resize);
  return {
    update, context: () => context, compact: () => compact, count: () => lamps.length,
    dispose() { phone.removeEventListener("change", resize); floor?.dispose(); viewer.setLightEmitters([]); },
  };
}
