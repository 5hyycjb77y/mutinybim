import { openingSillMm, type BimElement, type ModelState } from "@permitzip/bim-kernel";
import { asRoof, roofFaceAt, ROOF_KIND } from "@permitzip/bim-pack-architecture";
import type { House } from "./house";
import { roomContains, type DaylightContext, type LightRoom, type PlanPoint, type SunWall } from "./room-daylight";

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const finitePoint = (p: PlanPoint | undefined) => !!p && finite(p.x) && finite(p.y);

export function daylightModel(house: Pick<House, "raw" | "rooms">): DaylightContext {
  const elements = house.raw.elements;
  const stored = Object.values(elements);
  const levels = stored.filter(e => e.kind === "level");
  const metre = (p: PlanPoint): PlanPoint => ({ x: p.x / 1000, y: p.y / 1000 });
  const levelZ = (e: BimElement) => {
    const named = e.partition?.level;
    const placement = "placement" in e ? e.placement : undefined;
    const levelId = placement && "levelId" in placement ? placement.levelId
      : "levelId" in e && typeof e.levelId === "string" ? e.levelId : undefined;
    const level = levelId ? levels.find(l => l.id === levelId)
      : named ? levels.find(l => l.name.toLowerCase() === named.toLowerCase()) : undefined;
    if (level) return finite(level.elevationMm) ? level.elevationMm / 1000 : undefined;
    return levelId || named ? undefined : 0; // legacy untied single-storey records are relative to project zero
  };
  const context: DaylightContext = { rooms: [], walls: [], eaves: [], incomplete: false };
  const rooms = house.rooms().map(r => ({ ...r, z: elements[r.id] ? levelZ(elements[r.id]) : undefined,
    estimate: { id: r.id, name: r.name, windows: [] } as LightRoom }));
  context.rooms = rooms.map(r => r.estimate);
  if (rooms.some(r => r.z === undefined || r.outline.length < 3 || !r.outline.every(finitePoint))) context.incomplete = true;

  const wallRecords = new Map<string, { wall: SunWall; thickness: number; level: number }>();
  for (const e of stored) {
    if (e.kind === "wall") {
      const level = levelZ(e);
      const placement = e.placement;
      const startOffset = placement && "startOffsetMm" in placement ? placement.startOffsetMm / 1000 : 0;
      const endOffset = placement && "endOffsetMm" in placement ? placement.endOffsetMm / 1000 : startOffset;
      if (level === undefined || !finitePoint(e.start) || !finitePoint(e.end) || !finite(e.thickness)
        || !finite(e.height) || !finite(startOffset) || !finite(endOffset) || e.thickness <= 0 || e.height <= 0) {
        context.incomplete = true;
        continue;
      }
      const a = metre(e.start), b = metre(e.end), length = Math.hypot(b.x - a.x, b.y - a.y);
      if (length === 0) continue;
      const profile = e.bodyProfile;
      if (profile?.some(p => !finite(p.atMm) || !finite(p.baseMm) || !finite(p.topMm))) {
        context.incomplete = true;
        continue;
      }
      const wall: SunWall = { id: e.id, a, b, spanAt(u) {
        if (profile?.length) {
          const distance = length * 1000 * u, i = profile.findIndex(p => p.atMm >= distance);
          const q = profile[i < 0 ? profile.length - 1 : i], p = i > 0 ? profile[i - 1] : q;
          const f = p.atMm === q.atMm ? 0 : (distance - p.atMm) / (q.atMm - p.atMm);
          return [level + (p.baseMm + f * (q.baseMm - p.baseMm)) / 1000,
            level + (p.topMm + f * (q.topMm - p.topMm)) / 1000];
        }
        const base = level + startOffset + (endOffset - startOffset) * u;
        return [base, base + e.height / 1000];
      } };
      context.walls.push(wall);
      wallRecords.set(e.id, { wall, thickness: e.thickness / 1000, level });
    } else if (e.kind === ROOF_KIND || (e.kind as string) === "roof") {
      const roof = asRoof(e);
      if (!roof || roof.outline.length < 3 || !roof.outline.every(finitePoint) || !(roof.thicknessMm > 0)
        || roofFaceAt(roof, elements, roof.outline[0]) === null) {
        context.incomplete = true;
        continue;
      }
      context.eaves.push({
        outline: roof.outline.map(metre), thickness: roof.thicknessMm / 1000,
        undersideAt: point => (roofFaceAt(roof, elements, { x: point.x * 1000, y: point.y * 1000 })?.underside ?? NaN) / 1000,
      });
    }
  }
  for (const e of stored) {
    if (e.kind !== "opening" || e.openingType !== "window") continue;
    const host = wallRecords.get(e.hostId);
    if (!host || !finitePoint(e.position) || !finite(e.height) || !finite(e.width) || e.width <= 0 || e.height <= 0) {
      context.incomplete = true;
      continue;
    }
    const { a, b } = host.wall;
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    const centre = metre(e.position), along = { x: dx / length, y: dy / length }, normal = { x: -along.y, y: along.x };
    const matching = (sign: number) => {
      const t = sign * (host.thickness / 2 + 0.05);
      const p = { x: centre.x + normal.x * t, y: centre.y + normal.y * t };
      return rooms.filter(r => r.z === host.level && roomContains(p, r.outline));
    };
    const plus = matching(1), minus = matching(-1);
    if (plus.length && minus.length) continue; // no exterior room side
    if (plus.length > 1 || minus.length > 1) { context.incomplete = true; continue; }
    const room = plus[0] ?? minus[0];
    if (!room) continue; // window does not serve a modeled room
    const sign = plus.length ? -1 : 1;
    const sill = openingSillMm(e, elements) / 1000;
    const fraction = Math.max(0, Math.min(1, ((centre.x - a.x) * along.x + (centre.y - a.y) * along.y) / length));
    const [bottom, top] = host.wall.spanAt(fraction);
    const head = bottom + sill + e.height / 1000;
    if (head > top + 0.001) { context.incomplete = true; continue; }
    room.estimate.windows.push({
      hostId: host.wall.id, along, outward: { x: normal.x * sign, y: normal.y * sign },
      centre: { ...centre, z: bottom + sill + e.height / 2000 },
      width: e.width / 1000, height: e.height / 1000,
    });
  }
  return context;
}
