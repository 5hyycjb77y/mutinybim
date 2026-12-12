// Where the sun is, for the light scrub. The hosted house carries no coordinates: only a 5° latitude band (baked at
// build time) and the model's true north, so this works in local sun time (noon = the sun due south). That is plenty
// for where a patch of light falls, and it says nothing about where the house is.
// Sun position: Spencer's declination series (NOAA's general solar position), hour angle from sun time.
import type { Sun } from "./sun-position";
export { sunAt, daylight, type Sun, type SunSite } from "./sun-position";

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
export const says = (s: Sun) => s.up ? `${s.elevationDeg > 45 ? "high " : s.elevationDeg < 15 ? "low " : ""}in the ${COMPASS[Math.round(s.azimuthDeg / 45) % 8]}, ${Math.round(s.elevationDeg)}° above the horizon` : "below the horizon";
export const clock = (h: number) => { const hh = Math.floor(h), mm = Math.round((h % 1) * 60); const H = mm === 60 ? hh + 1 : hh, Mm = mm === 60 ? 0 : mm; return `${((H + 11) % 12) + 1}:${String(Mm).padStart(2, "0")} ${H < 12 ? "am" : "pm"}`; };
