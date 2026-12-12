// House-local metres, X/Y in plan. This is a camera envelope, not an egress or body-fit check.
export type XY = { x: number; y: number };
export type WallRun = { id: string; from: XY; to: XY; thickness: number; height: number };
export type Passage = { wallId: string; kind: string; at: XY; width: number; height: number; sill: number };
export const eyeHeight = 1.6;
const radius = 0.19;
const finite = (p: XY) => Number.isFinite(p.x) && Number.isFinite(p.y);
export const distance = (a: XY, b: XY) => Math.hypot(b.x - a.x, b.y - a.y);
export function edgeDistance(p: XY, a: XY, b: XY) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const u = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - u * dx, p.y - a.y - u * dy);
}
const side = (p: XY, a: XY, b: XY) => (p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x);

type Barrier = { from: XY; to: XY; margin: number };
function crosses(a: XY, b: XY, wall: Barrier) {
  const { from: p, to: q, margin } = wall;
  // Segment distance, including true crossings and grazing a jamb while moving diagonally.
  return (side(a, p, q) * side(b, p, q) < 0 && side(p, a, b) * side(q, a, b) < 0) ||
    edgeDistance(a, p, q) < margin || edgeDistance(b, p, q) < margin ||
    edgeDistance(p, a, b) < margin || edgeDistance(q, a, b) < margin;
}

/** Clip only full-height floor-level doors out of their own host. Adjacent walls and slit
 * returns stay solid. Rebuild on edits, never on a movement tick. */
export function barriers(walls: WallRun[], openings: Passage[]): Barrier[] {
  const cuts = new Map<string, Passage[]>(), result: Barrier[] = [];
  for (const o of openings) {
    if (o.kind !== "door" || !(o.sill >= 0 && o.sill <= 0.04 && o.height >= eyeHeight + 0.15) ||
        !finite(o.at) || !(o.width > 0 && Number.isFinite(o.width))) continue;
    const list = cuts.get(o.wallId) ?? [];
    list.push(o);
    cuts.set(o.wallId, list);
  }
  for (const w of walls) {
    const length = distance(w.from, w.to);
    if (!(length > 0 && Number.isFinite(length)) || w.height < 0.04) continue;
    const ux = (w.to.x - w.from.x) / length, uy = (w.to.y - w.from.y) / length;
    const point = (t: number) => ({ x: w.from.x + ux * t, y: w.from.y + uy * t });
    const margin = Math.max(0, w.thickness / 2) + radius;
    const gaps = (cuts.get(w.id) ?? []).filter(o => edgeDistance(o.at, w.from, w.to) <= margin - radius + 0.001).map(o => {
      const offset = ux * (o.at.x - w.from.x) + uy * (o.at.y - w.from.y);
      return [Math.max(0, offset - o.width / 2), Math.min(length, offset + o.width / 2)];
    }).sort((a, b) => a[0] - b[0]);
    let start = 0;
    for (const [a, b] of gaps) {
      if (a > start) result.push({ from: point(start), to: point(a), margin });
      start = Math.max(start, b);
    }
    if (start < length) result.push({ from: point(start), to: w.to, margin });
  }
  return result;
}

const cell = (m: number) => Math.floor(m / 2);
export function walkMap(walls: WallRun[], openings: Passage[], ground: (point: XY) => number | undefined) {
  const cells = new Map<string, Barrier[]>();
  for (const wall of barriers(walls, openings)) {
    const { from: a, to: b, margin: m } = wall;
    for (let i = cell(Math.min(a.x, b.x) - m); i <= cell(Math.max(a.x, b.x) + m); i++) {
      for (let j = cell(Math.min(a.y, b.y) - m); j <= cell(Math.max(a.y, b.y) + m); j++) {
        const key = i + "/" + j, list = cells.get(key) ?? [];
        list.push(wall);
        cells.set(key, list);
      }
    }
  }

  function open(a: XY, b: XY = a) {
    if (!finite(a) || !finite(b)) return false;
    let previous = ground(a);
    if (previous == null || !Number.isFinite(previous)) return false;
    for (let i = cell(Math.min(a.x, b.x)); i <= cell(Math.max(a.x, b.x)); i++) {
      for (let j = cell(Math.min(a.y, b.y)); j <= cell(Math.max(a.y, b.y)); j++) {
        if (cells.get(i + "/" + j)?.some(w => crosses(a, b, w))) return false;
      }
    }
    // Continuous wall test above. Sample floor support separately, including both endpoints.
    const steps = Math.ceil(distance(a, b) / 0.08);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, height = ground({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
      if (height == null || !Number.isFinite(height) || Math.abs(height - previous) > 0.21) return false;
      previous = height;
    }
    return true;
  }
  function move(p: XY, delta: XY) {
    const x = p.x + delta.x, y = p.y + delta.y;
    if (open(p, { x, y })) return { x, y };
    if (open(p, { x, y: p.y })) return { x, y: p.y };
    if (open(p, { x: p.x, y })) return { x: p.x, y };
    return p;
  }
  return { open, move, ground };
}
export type WalkMap = ReturnType<typeof walkMap>;
