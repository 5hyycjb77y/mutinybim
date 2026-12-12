import type { SunSite } from "./sun-position";
import { positionAt, sunDirection, validBand } from "./light-time";

export const DAYLIGHT_DATES = [
  { month: 12, day: 21, label: "21 Dec" },
  { month: 3, day: 21, label: "21 Mar" },
  { month: 6, day: 21, label: "21 Jun" },
] as const;
export type PlanPoint = { x: number; y: number };
type Point3 = PlanPoint & { z: number };
export interface SunWindow {
  hostId: string;
  centre: Point3;
  along: PlanPoint;
  outward: PlanPoint;
  width: number;
  height: number;
}
export interface SunWall {
  id: string;
  a: PlanPoint;
  b: PlanPoint;
  spanAt: (fraction: number) => [bottom: number, top: number];
}
export interface SunEave {
  outline: readonly PlanPoint[];

  thickness: number;
  undersideAt: (point: PlanPoint) => number;
}
export interface LightRoom {
  id: string;
  name: string;
  windows: SunWindow[];
}
export interface DaylightContext {
  rooms: LightRoom[];
  walls: SunWall[];
  eaves: SunEave[];
  incomplete: boolean;
}
export interface SunHours {
  total: number; morning: number; evening: number;
}
export interface RoomSunEstimate {
  id: string;
  name: string;
  hasWindows: boolean;
  dates: readonly SunHours[] | null;
}

const cross = (a: PlanPoint, b: PlanPoint) => a.x * b.y - a.y * b.x;
const minus = (a: PlanPoint, b: PlanPoint) => ({ x: a.x - b.x, y: a.y - b.y });
const pointAt = (start: Point3, dir: Point3, t: number) => ({
  x: start.x + dir.x * t, y: start.y + dir.y * t, z: start.z + dir.z * t,
});
const STEP_H = 0.25;
const SAMPLE = [-0.3, 0, 0.3];

export function roomContains(point: PlanPoint, ring: readonly PlanPoint[]) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.y > point.y) !== (b.y > point.y)
      && point.x < a.x + (point.y - a.y) * (b.x - a.x) / (b.y - a.y)) inside = !inside;
  }
  return inside;
}

function edgeHit(start: Point3, dir: Point3, a: PlanPoint, b: PlanPoint) {
  const edge = minus(b, a), q = minus(a, start), d = cross(dir, edge);
  if (Math.abs(d) < 1e-8) return undefined;
  const t = cross(q, edge) / d, u = cross(q, dir) / d;
  return t > 0 && u >= 0 && u <= 1 ? { t, u } : undefined;
}

function wallBlocks(start: Point3, dir: Point3, wall: SunWall, until = Infinity) {
  const hit = edgeHit(start, dir, wall.a, wall.b);
  if (!hit || hit.t >= until) return false;
  const z = start.z + hit.t * dir.z, [low, high] = wall.spanAt(hit.u);
  return z >= low && z <= high;
}

function eaveBlocks(start: Point3, dir: Point3, roof: SunEave) {
  // Test near the two sides of each roof interval and between them. This catches
  // an overhang from beneath without treating the entire roof bounding box as opaque.
  const ts = [0];
  for (let i = 0; i < roof.outline.length; i++) {
    const hit = edgeHit(start, dir, roof.outline[i], roof.outline[(i + 1) % roof.outline.length]);
    if (hit) ts.push(hit.t);
  }
  ts.sort((a, b) => a - b);
  for (let i = 1; i < ts.length; i++) {
    const from = ts[i - 1], to = ts[i], mid = pointAt(start, dir, (from + to) / 2);
    if (to - from < 0.001 || !roomContains(mid, roof.outline)) continue;
    let lastGap: number | undefined;
    for (let j = 0; j <= 8; j++) {
      const p = pointAt(start, dir, from + (to - from) * j / 8), gap = p.z - roof.undersideAt(p);
      if (gap >= 0 && gap <= roof.thickness) return true;
      if (lastGap !== undefined && ((lastGap < 0 && gap > roof.thickness) || (lastGap > roof.thickness && gap < 0))) return true;
      lastGap = gap;
    }
  }
  return false;
}

function admits(w: SunWindow, dir: Point3, context: DaylightContext, start: Point3) {
  return !context.walls.some(wall => wall.id !== w.hostId && wallBlocks(start, dir, wall))
    && !context.eaves.some(roof => eaveBlocks(start, dir, roof));
}

function onGlass(w: SunWindow, x: number, z: number) {
  return {
    x: w.centre.x + w.along.x * w.width * x,
    y: w.centre.y + w.along.y * w.width * x,
    z: w.centre.z + z * w.height,
  };
}

function windowGetsSun(w: SunWindow, dir: Point3, context: DaylightContext) {
  if (dir.x * w.outward.x + dir.y * w.outward.y <= 1e-6) return false;
  return SAMPLE.some(x => SAMPLE.some(z => admits(w, dir, context, onGlass(w, x, z))));
}

/** Project small panes onto a finished floor, retaining only samples with a
 * path to the sun and back to the floor. The renderer clips to the room ring.
 * An estimate, with the same opaque walls and sampled eaves as the card. */
export function sunPatches(room: LightRoom, context: DaylightContext, dir: Point3, floor: number, compact = false) {
  const panes: PlanPoint[][] = [];
  if (context.incomplete || !(dir.z > 1e-4) || !Number.isFinite(floor)) return panes;
  const down = { x: -dir.x, y: -dir.y, z: -dir.z };
  const steps = compact ? 3 : 5;
  for (const w of room.windows) {
    if (dir.x * w.outward.x + dir.y * w.outward.y <= 1e-6) continue;
    const atFloor = (x: number, z: number) => {
      const p = onGlass(w, x, z);
      return pointAt(p, down, Math.max(0, (p.z - floor) / dir.z));
    };
    for (let i = 0; i < steps; i++) {
      const left = i / steps - 0.5, right = (i + 1) / steps - 0.5;
      for (let j = 0; j < steps; j++) {
        const low = j / steps - 0.5, high = (j + 1) / steps - 0.5;
        const start = onGlass(w, (left + right) / 2, (low + high) / 2);
        const t = (start.z - floor) / dir.z;
        if (t <= 0 || context.walls.some(wall => wall.id !== w.hostId && wallBlocks(start, down, wall, t))
          || !admits(w, dir, context, start)) continue;
        panes.push([atFloor(left, low), atFloor(right, low), atFloor(right, high), atFloor(left, high)]);
      }
    }
  }
  return panes;
}

export function estimateRoomSun(site: SunSite, context: DaylightContext): RoomSunEstimate[] {
  // Reject, rather than store or forward finer latitudes. The calculation is local.
  if (!validBand(site) || context.incomplete) {
    return context.rooms.map(room => ({ id: room.id, name: room.name, hasWindows: room.windows.length > 0, dates: null }));
  }
  const directions = DAYLIGHT_DATES.map(({ month, day }) => Array.from({ length: 24 / STEP_H }, (_, i) => {
    const hour = (i + 0.5) * STEP_H, sun = positionAt(site, { month, day, hour });
    if (sun?.up) return { hour, dir: sunDirection(site, sun).plan };
    return undefined;
  }));
  return context.rooms.map(room => ({
    id: room.id, name: room.name, hasWindows: room.windows.length > 0,
    dates: directions.map(samples => {
      const result: SunHours = { total: 0, morning: 0, evening: 0 };
      for (const s of samples) {
        if (!s || !room.windows.some(w => windowGetsSun(w, s.dir, context))) continue;
        result.total += STEP_H; // one room/time interval, even if several windows admit light
        if (s.hour < 12) result.morning += STEP_H;
        if (s.hour >= 16) result.evening += STEP_H;
      }
      return result;
    }),
  }));
}

export function bestSunRooms(rows: readonly RoomSunEstimate[], date: number, period: "morning" | "evening"): string[] {
  const best = Math.max(0, ...rows.map(r => r.dates?.[date]?.[period] ?? 0));
  return best > 0 ? rows.filter(r => r.dates?.[date]?.[period] === best).map(r => r.name) : [];
}
