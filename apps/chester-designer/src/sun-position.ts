// Solar geometry takes only a discrete latitude band and true north, in solar time.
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
