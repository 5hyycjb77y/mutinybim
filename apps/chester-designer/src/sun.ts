// Where the sun is, for the light scrub. The hosted house carries no coordinates: only a 5° latitude band (baked at
// build time) and the model's true north, so this works in local sun time (noon = the sun due south). That is plenty
// for where a patch of light falls, and it says nothing about where the house is.
// Sun position: Spencer's declination series (NOAA's general solar position), hour angle from sun time.
import { SCENE_LIGHTING_PRESETS, type SceneLightingPreset } from "@permitzip/bim-viewer-3d";

export interface SunSite { latBandDeg: number; trueNorthDeg: number }
export interface Sun { azimuthDeg: number; elevationDeg: number; up: boolean }
const rad = Math.PI / 180;
const DAYS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];

/** Compass azimuth (clockwise from north) and elevation, at a day of the year and an hour of sun time. */
export function sunAt(site: SunSite, month: number, day: number, hour: number): Sun {
  const n = DAYS[month - 1] + day, g = (2 * Math.PI / 365) * (n - 1 + (hour - 12) / 24);
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = (hour - 12) * 15 * rad, phi = site.latBandDeg * rad;
  const el = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) / rad + 180;
  return { azimuthDeg: ((az % 360) + 360) % 360, elevationDeg: el / rad, up: el > 0 };
}

/** Sunrise and sunset, sun time, for the scrub's ends. */
export function daylight(site: SunSite, month: number, day: number): [number, number] {
  let rise = 12, set = 12;
  for (let h = 12; h > 0; h -= 0.05) { if (!sunAt(site, month, day, h).up) break; rise = h; }
  for (let h = 12; h < 24; h += 0.05) { if (!sunAt(site, month, day, h).up) break; set = h; }
  return [rise, set];
}

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
export const says = (s: Sun) => s.up ? `${s.elevationDeg > 45 ? "high " : s.elevationDeg < 15 ? "low " : ""}in the ${COMPASS[Math.round(s.azimuthDeg / 45) % 8]}, ${Math.round(s.elevationDeg)}° above the horizon` : "below the horizon";
export const clock = (h: number) => { const hh = Math.floor(h), mm = Math.round((h % 1) * 60); const H = mm === 60 ? hh + 1 : hh, Mm = mm === 60 ? 0 : mm; return `${((H + 11) % 12) + 1}:${String(Mm).padStart(2, "0")} ${H < 12 ? "am" : "pm"}`; };

/**
 * The viewer's realistic mode takes its sun from a named time-of-day preset (#882 has no free sun angle there yet), so
 * the scrub picks the preset whose mood fits the hour and sets its sun to the real angle. Viewer convention: azimuth 0
 * is scene +x (east), 90 is scene +z (south); compass azimuth A is A - 90, turned by the model's true north.
 */
export function applySun(viewer: { setLightingPreset(p: SceneLightingPreset): void }, site: SunSite, sun: Sun, hour: number) {
  const preset: SceneLightingPreset = !sun.up ? "night" : sun.elevationDeg < 2.5 && hour > 12 ? "evening" : hour < 10.5 ? "morning" : hour < 14.5 ? "noon" : "afternoon";
  const cfg = SCENE_LIGHTING_PRESETS[preset] as { -readonly [K in keyof typeof SCENE_LIGHTING_PRESETS[SceneLightingPreset]]: any };
  cfg.sunAzimuthDeg = sun.azimuthDeg - site.trueNorthDeg - 90;
  cfg.sunElevationDeg = Math.max(2, sun.elevationDeg);
  viewer.setLightingPreset(preset);
}
