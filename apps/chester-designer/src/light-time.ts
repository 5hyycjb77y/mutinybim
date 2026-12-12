import { sunAt, type Sun, type SunSite } from "./sun-position";

export interface SolarTime { month: number; day: number; hour: number }
export type Tint = "warm" | "cool";

export const SEASONS = [
  { label: "March equinox", month: 3, day: 20, hour: 9 },
  { label: "June solstice", month: 6, day: 21, hour: 9 },
  { label: "Sept equinox", month: 9, day: 22, hour: 17.5 },
  { label: "Dec solstice", month: 12, day: 21, hour: 12 },
] as const;

// sunAt uses a fixed, non-leap 365-day year. Keep dates in solar time, with
// no Date parsing, timezone offset, leap day or device location in the path.
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const daysIn = (month: number) => DAYS[month - 1] ?? 0;

export function validBand(site: SunSite) {
  return Number.isFinite(site.latBandDeg) && Math.abs(site.latBandDeg) <= 90
    && site.latBandDeg % 5 === 0 && Number.isFinite(site.trueNorthDeg);
}

export function positionAt(site: SunSite, time: SolarTime): Sun | undefined {
  const { month, day, hour } = time;
  if (!validBand(site) || !Number.isInteger(month) || !Number.isInteger(day) || day < 1
    || day > daysIn(month) || !Number.isFinite(hour) || hour < 0 || hour >= 24) return;
  const sun = sunAt(site, month, day, hour);
  if (Number.isFinite(sun.elevationDeg) && Number.isFinite(sun.azimuthDeg)) return sun;
  return undefined;
}

/** Unit vector pointing *to* the sun. In plan, y is north. Three uses -z for north. */
export function sunDirection(site: SunSite, sun: Sun) {
  const az = (sun.azimuthDeg - site.trueNorthDeg) * Math.PI / 180, el = sun.elevationDeg * Math.PI / 180;
  const x = Math.sin(az) * Math.cos(el), y = Math.cos(az) * Math.cos(el), z = Math.sin(el);
  return { plan: { x, y, z }, scene: [x, z, -y] as const };
}
