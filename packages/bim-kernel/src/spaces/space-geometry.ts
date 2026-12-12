import { pointInOutline, signedArea } from "../propose/perimeter";
import type { BimElement, Room, Vec2 } from "../types";
import type { DrawingUnderlay, Space, UnderlayCalibration } from "./types";

/**
 * Plan geometry for spaces and underlays: outline area, containment, and the
 * mapping between an underlay's own units (PDF points, pixels, CAD units) and
 * model millimetres. Pure functions; the index and the commands read these.
 */

type Elements = Readonly<Record<string, BimElement>>;

export const MM2_PER_M2 = 1_000_000;
/** Smallest outline a person can mean: a 300 mm square. Anything smaller is a stray double-click. */
export const MIN_SPACE_AREA_MM2 = 90_000;
/** Corners closer than this are the same corner (a double-click). */
export const SAME_CORNER_MM = 1;

export interface Box {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

export function boxOf(points: readonly Vec2[]): Box {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function inBox(p: Vec2, b: Box): boolean {
  return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY;
}

export function outlineAreaMm2(outline: readonly Vec2[]): number {
  return Math.abs(signedArea(outline));
}

/** Drops repeated corners and the closing point a click-to-close leaves behind. */
export function cleanOutline(outline: readonly Vec2[]): Vec2[] {
  const out: Vec2[] = [];
  for (const p of outline) {
    const last = out[out.length - 1];
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < SAME_CORNER_MM) continue;
    out.push({ x: p.x, y: p.y });
  }
  const first = out[0];
  const last = out[out.length - 1];
  if (out.length > 1 && first && last && Math.hypot(first.x - last.x, first.y - last.y) < SAME_CORNER_MM) out.pop();
  return out;
}

/**
 * Polygonizes a closed outline walk, dropping zero-width slits and repeated
 * edges. The even-odd fill rule defines the represented area. Returns null
 * when the walk cannot be represented by one outer ring and its holes.
 */
export function normalizeOutline(walk: readonly Vec2[], eps: number): { outer: Vec2[]; holes: Vec2[][] } | null {
  if (!(eps > 0) || !Number.isFinite(eps) || walk.length < 3 || walk.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
  const points = cleanWithin(walk, eps);
  if (points.length < 3) return null;
  if (isSimpleWalk(points, eps)) {
    const outer = simplifyRing(points, eps);
    if (isValidRing(outer, eps)) return { outer: signedArea(outer) > 0 ? outer : [...outer].reverse(), holes: [] };
  }
  if (points.length > 256) return null;

  const splits = points.map(() => [0, 1]);
  const criticalYs = points.map((point) => point.y);
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    for (let j = i + 1; j < points.length; j++) {
      if (j === i + 1 || (i === 0 && j === points.length - 1)) continue;
      const c = points[j]!;
      const d = points[(j + 1) % points.length]!;
      addIntersections(a, b, c, d, splits[i]!, splits[j]!, eps, criticalYs);
    }
  }

  const nodes: Vec2[] = [];
  const edges = new Map<string, { a: number; b: number }>();
  const nodeId = (p: Vec2): number => {
    const found = nodes.findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) <= eps);
    if (found >= 0) return found;
    nodes.push(p);
    return nodes.length - 1;
  };
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    const ts = uniqueSorted(splits[i]!);
    for (let j = 0; j + 1 < ts.length; j++) {
      const t0 = ts[j]!;
      const t1 = ts[j + 1]!;
      const p0 = lerp(a, b, t0);
      const p1 = lerp(a, b, t1);
      if (Math.hypot(p1.x - p0.x, p1.y - p0.y) <= eps) continue;
      const u = nodeId(p0);
      const v = nodeId(p1);
      if (u === v) continue;
      const key = u < v ? `${u}:${v}` : `${v}:${u}`;
      edges.set(key, { a: Math.min(u, v), b: Math.max(u, v) });
    }
  }

  const boundary: Array<{ from: number; to: number }> = [];
  const offset = Math.max(eps * 0.25, 1e-7);
  for (const { a: ia, b: ib } of edges.values()) {
    const a = nodes[ia]!;
    const b = nodes[ib]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const left = insideWalk({ x: mid.x - (dy / len) * offset, y: mid.y + (dx / len) * offset }, points);
    const right = insideWalk({ x: mid.x + (dy / len) * offset, y: mid.y - (dx / len) * offset }, points);
    if (left !== right) boundary.push(left ? { from: ia, to: ib } : { from: ib, to: ia });
  }

  const rings = traceBoundary(boundary, nodes);
  if (!rings || rings.length === 0) return null;
  const outerRings = rings.filter((ring) => signedArea(ring) > eps * eps).sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)));
  if (outerRings.length !== 1) return null;
  const outer = outerRings[0]!;
  const holes = rings.filter((ring) => signedArea(ring) < -eps * eps);
  if (holes.some((hole) => !insideWalk(hole[0]!, outer) || ringTouches(hole, outer, eps))) return null;
  const tracedArea = signedArea(outer) + holes.reduce((sum, hole) => sum + signedArea(hole), 0);
  const normalized = { outer: simplifyRing(outer, eps), holes: holes.map((hole) => simplifyRing(hole, eps)) };
  if (!isValidRing(normalized.outer, eps) || normalized.holes.some((hole) => !isValidRing(hole, eps))) return null;
  for (let i = 0; i < normalized.holes.length; i++) {
    const hole = normalized.holes[i]!;
    for (let j = i + 1; j < normalized.holes.length; j++) {
      const other = normalized.holes[j]!;
      if (ringTouches(hole, other, eps) || insideWalk(hole[0]!, other) || insideWalk(other[0]!, hole)) return null;
    }
  }
  const normalizedArea = signedArea(normalized.outer) + normalized.holes.reduce((sum, hole) => sum + signedArea(hole), 0);
  const tracedPerimeter = [outer, ...holes].reduce((sum, ring) => sum + ring.reduce((length, point, index) => {
    const next = ring[(index + 1) % ring.length]!;
    return length + Math.hypot(next.x - point.x, next.y - point.y);
  }, 0), 0);
  if (Math.abs(tracedArea - normalizedArea) > eps * tracedPerimeter) return null;
  const expectedArea = evenOddArea(points, criticalYs);
  const actualArea = signedArea(normalized.outer) + normalized.holes.reduce((sum, hole) => sum + signedArea(hole), 0);
  const perimeter = points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length]!;
    return sum + Math.hypot(next.x - point.x, next.y - point.y);
  }, 0);
  if (expectedArea === null || Math.abs(expectedArea - actualArea) > eps * perimeter) return null;
  return normalized;
}

/** Normalize a bounded room walk when it has one outer ring and no holes. */
export function normalizeBoundedOutline(walk: readonly Vec2[]): { outline: Vec2[]; warning?: string } {
  const normalized = normalizeOutline(walk, 0.5);
  if (normalized && normalized.holes.length === 0 && outlineProblem(normalized.outer) === null) {
    return { outline: normalized.outer };
  }
  return {
    outline: walk.map((point) => ({ ...point })),
    warning: "The room boundary was retained as drawn because it could not be normalized to one ring. Review it before deriving geometry.",
  };
}

function isSimpleWalk(ring: readonly Vec2[], eps: number): boolean {
  const edges = ring.map((a, index) => {
    const b = ring[(index + 1) % ring.length]!;
    return { a, b, index, minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
  }).sort((a, b) => a.minX - b.minX);
  for (let i = 0; i < edges.length; i++) {
    const first = edges[i]!;
    for (let j = i + 1; j < edges.length; j++) {
      const second = edges[j]!;
      if (second.minX > first.maxX + eps) break;
      const separation = Math.abs(first.index - second.index);
      if (separation === 1 || separation === edges.length - 1) continue;
      if (second.minY > first.maxY + eps || first.minY > second.maxY + eps) continue;
      if (segmentsTouchOrCross(first.a, first.b, second.a, second.b, eps)) return false;
    }
  }
  return Math.abs(signedArea(ring)) > eps * eps;
}

function segmentsTouchOrCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2, eps: number): boolean {
  const orient = (p: Vec2, q: Vec2, r: Vec2): number => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const within = (value: number, aValue: number, bValue: number): boolean => value >= Math.min(aValue, bValue) - eps && value <= Math.max(aValue, bValue) + eps;
  const onSegment = (p: Vec2, q: Vec2, r: Vec2): boolean => Math.abs(orient(p, q, r)) <= eps * Math.max(Math.hypot(q.x - p.x, q.y - p.y), 1) && within(r.x, p.x, q.x) && within(r.y, p.y, q.y);
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return (o1 * o2 < 0 && o3 * o4 < 0) || onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b);
}

function isValidRing(ring: readonly Vec2[], eps: number): boolean {
  return ring.length >= 3 && ring.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)) &&
    Math.abs(signedArea(ring)) > eps * eps && ring.every((point, index) => {
      const next = ring[(index + 1) % ring.length]!;
      return Math.hypot(next.x - point.x, next.y - point.y) > eps;
    }) && isSimpleWalk(ring, eps);
}

function ringTouches(first: readonly Vec2[], second: readonly Vec2[], eps: number): boolean {
  for (let i = 0; i < first.length; i++) {
    const a = first[i]!;
    const b = first[(i + 1) % first.length]!;
    for (let j = 0; j < second.length; j++) {
      if (segmentsTouchOrCross(a, b, second[j]!, second[(j + 1) % second.length]!, eps)) return true;
    }
  }
  return false;
}

function cleanWithin(points: readonly Vec2[], eps: number): Vec2[] {
  const out: Vec2[] = [];
  for (const point of points) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(point.x - last.x, point.y - last.y) > eps) out.push(point);
  }
  if (out.length > 1 && Math.hypot(out[0]!.x - out[out.length - 1]!.x, out[0]!.y - out[out.length - 1]!.y) <= eps) out.pop();
  return out;
}

function lerp(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function addIntersections(a: Vec2, b: Vec2, c: Vec2, d: Vec2, first: number[], second: number[], eps: number, criticalYs: number[]): void {
  const rx = b.x - a.x;
  const ry = b.y - a.y;
  const sx = d.x - c.x;
  const sy = d.y - c.y;
  const denom = rx * sy - ry * sx;
  const qx = c.x - a.x;
  const qy = c.y - a.y;
  const firstLength = Math.hypot(rx, ry);
  const secondLength = Math.hypot(sx, sy);
  if (Math.abs(denom) > Number.EPSILON * 32 * firstLength * secondLength) {
    const t = (qx * sy - qy * sx) / denom;
    const u = (qx * ry - qy * rx) / denom;
    if (t >= -eps / firstLength && t <= 1 + eps / firstLength && u >= -eps / secondLength && u <= 1 + eps / secondLength) {
      const boundedT = Math.max(0, Math.min(1, t));
      first.push(boundedT);
      second.push(Math.max(0, Math.min(1, u)));
      criticalYs.push(a.y + boundedT * ry);
    }
    return;
  }
  if (Math.abs(qx * ry - qy * rx) > eps * Math.max(Math.hypot(rx, ry), 1)) return;
  addProjected(a, b, c, first, eps);
  addProjected(a, b, d, first, eps);
  addProjected(c, d, a, second, eps);
  addProjected(c, d, b, second, eps);
}

function evenOddArea(walk: readonly Vec2[], criticalYs: readonly number[]): number | null {
  const levels = uniqueSorted(criticalYs);
  let area = 0;
  for (let index = 0; index + 1 < levels.length; index++) {
    const low = levels[index]!;
    const high = levels[index + 1]!;
    if (high - low <= 1e-9) continue;
    const middle = (low + high) / 2;
    const crossings = walk.flatMap((a, i) => {
      const b = walk[(i + 1) % walk.length]!;
      if ((a.y > middle) === (b.y > middle)) return [];
      return [{ a, b, x: xAtY(a, b, middle) }];
    }).sort((a, b) => a.x - b.x);
    if (crossings.length % 2 !== 0) return null;
    for (let crossing = 0; crossing < crossings.length; crossing += 2) {
      const left = crossings[crossing]!;
      const right = crossings[crossing + 1]!;
      const widthLow = xAtY(right.a, right.b, low) - xAtY(left.a, left.b, low);
      const widthHigh = xAtY(right.a, right.b, high) - xAtY(left.a, left.b, high);
      area += ((widthLow + widthHigh) / 2) * (high - low);
    }
  }
  return Math.abs(area);
}

function xAtY(a: Vec2, b: Vec2, y: number): number {
  if (a.y === b.y) return Math.min(a.x, b.x);
  return a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y);
}

function addProjected(a: Vec2, b: Vec2, point: Vec2, out: number[], eps: number): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length2 = dx * dx + dy * dy;
  if (length2 === 0) return;
  const t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / length2;
  const tolerance = eps / Math.sqrt(length2);
  if (t >= -tolerance && t <= 1 + tolerance && Math.hypot(a.x + t * dx - point.x, a.y + t * dy - point.y) <= eps) out.push(Math.max(0, Math.min(1, t)));
}

function uniqueSorted(values: readonly number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.filter((value, index) => index === 0 || value - sorted[index - 1]! > 1e-9);
}

function insideWalk(point: Vec2, ring: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if ((a.y > point.y) !== (b.y > point.y) && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function traceBoundary(edges: readonly { from: number; to: number }[], nodes: readonly Vec2[]): Vec2[][] | null {
  const outgoing = new Map<number, number[]>();
  edges.forEach((edge, index) => outgoing.set(edge.from, [...(outgoing.get(edge.from) ?? []), index]));
  const used = new Set<number>();
  const rings: Vec2[][] = [];
  for (let start = 0; start < edges.length; start++) {
    if (used.has(start)) continue;
    const ring: Vec2[] = [];
    let edgeIndex = start;
    let closed = false;
    for (let steps = 0; steps <= edges.length; steps++) {
      const edge = edges[edgeIndex];
      if (!edge || used.has(edgeIndex)) break;
      used.add(edgeIndex);
      ring.push(nodes[edge.from]!);
      if (edge.to === edges[start]!.from) {
        if (ring.length >= 3) rings.push(ring);
        closed = true;
        break;
      }
      const candidates = (outgoing.get(edge.to) ?? []).filter((index) => !used.has(index));
      if (candidates.length === 0) break;
      const at = nodes[edge.to]!;
      const reverse = nodes[edge.from]!;
      const reverseAngle = Math.atan2(reverse.y - at.y, reverse.x - at.x);
      edgeIndex = candidates.sort((ia, ib) => clockwiseDelta(reverseAngle, angle(at, nodes[edges[ia]!.to]!)) - clockwiseDelta(reverseAngle, angle(at, nodes[edges[ib]!.to]!)))[0]!;
    }
    if (!closed) return null;
  }
  return rings;
}

function angle(a: Vec2, b: Vec2): number {
  return Math.atan2(b.y - a.y, b.x - a.x);
}

function clockwiseDelta(from: number, to: number): number {
  return ((from - to) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
}

function simplifyRing(ring: readonly Vec2[], eps: number): Vec2[] {
  let out = cleanWithin(ring, eps);
  let changed = true;
  while (changed && out.length >= 3) {
    changed = false;
    out = out.filter((point, index) => {
      const prev = out[(index - 1 + out.length) % out.length]!;
      const next = out[(index + 1) % out.length]!;
      const cross = (point.x - prev.x) * (next.y - point.y) - (point.y - prev.y) * (next.x - point.x);
      if (Math.abs(cross) <= eps * (Math.hypot(point.x - prev.x, point.y - prev.y) + Math.hypot(next.x - point.x, next.y - point.y)) && (point.x - prev.x) * (next.x - point.x) + (point.y - prev.y) * (next.y - point.y) >= 0) {
        changed = true;
        return false;
      }
      return true;
    });
  }
  return out;
}

function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const o = (p: Vec2, q: Vec2, r: Vec2): number => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

function selfIntersectsDirectly(outline: readonly Vec2[]): boolean {
  const n = outline.length;
  for (let i = 0; i < n; i++) {
    const a = outline[i] as Vec2;
    const b = outline[(i + 1) % n] as Vec2;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsCross(a, b, outline[j] as Vec2, outline[(j + 1) % n] as Vec2)) return true;
    }
  }
  return false;
}

/** True when two non-adjacent edges cross strictly. Large outlines only test pairs with overlapping bounds. */
export function selfIntersects(outline: readonly Vec2[]): boolean {
  const n = outline.length;
  // Avoid allocating and sorting on the usual small room outlines, or sorting without finite bounds.
  if (n <= 32 || outline.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y))) return selfIntersectsDirectly(outline);

  const edges = outline.map((a, index) => {
    const b = outline[(index + 1) % n]!;
    return { a, b, index, minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
  });
  edges.sort((a, b) => a.minX - b.minX);
  for (let i = 0; i < n; i++) {
    const first = edges[i]!;
    for (let j = i + 1; j < n; j++) {
      const second = edges[j]!;
      if (second.minX > first.maxX) break;
      if (second.minY > first.maxY || first.minY > second.maxY) continue;
      const separation = Math.abs(first.index - second.index);
      if (separation === 1 || separation === n - 1) continue;
      if (segmentsCross(first.a, first.b, second.a, second.b)) return true;
    }
  }
  return false;
}

/** What is wrong with an outline, as a word the caller puts its own sentence to. */
export type OutlineFault = "too_few_corners" | "not_a_number" | "crosses_itself" | "too_small";

/** The first thing that stops an outline from enclosing an area, or null when nothing does. */
export function outlineFault(outline: readonly Vec2[]): OutlineFault | null {
  if (outline.length < 3) return "too_few_corners";
  if (outline.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return "not_a_number";
  if (selfIntersects(outline)) return "crosses_itself";
  if (outlineAreaMm2(outline) < MIN_SPACE_AREA_MM2) return "too_small";
  return null;
}

/** Why an outline can't be a space, in words, or null when it can. */
export function outlineProblem(outline: readonly Vec2[]): string | null {
  switch (outlineFault(outline)) {
    case "too_few_corners":
      return `A space needs at least 3 corners; this outline has ${outline.length}`;
    case "not_a_number":
      return "An outline corner is not a number";
    case "crosses_itself":
      return "The outline crosses itself. Click the corners in order around the space";
    case "too_small":
      return "That outline encloses almost no floor (under 1 sq ft). Click at least three corners around the space";
    default:
      return null;
  }
}

export function containsPoint(outline: readonly Vec2[], p: Vec2): boolean {
  return pointInOutline(p, outline);
}

/** The rooms a space follows, skipping any that are gone. */
export function roomsOfSpace(elements: Elements, space: Space): Room[] {
  if (space.bounds.kind !== "rooms") return [];
  const out: Room[] = [];
  for (const id of space.bounds.roomIds) {
    const r = elements[id];
    if (r?.kind === "room") out.push(r);
  }
  return out;
}

/** The outlines that make up a space's floor: its own outline, or each room it follows. */
export function spaceOutlines(elements: Elements, space: Space): Array<readonly Vec2[]> {
  if (space.bounds.kind === "outline" || space.bounds.kind === "bounded") return [space.bounds.outline];
  if (space.bounds.kind === "rooms") return roomsOfSpace(elements, space).map((r) => r.outline);
  return [];
}

/** Floor area in m², always from geometry (the outline, or the rooms' areas). Null when the space isn't drawn yet. */
export function spaceAreaM2(elements: Elements, space: Space): number | null {
  if (space.bounds.kind === "outline" || space.bounds.kind === "bounded") return outlineAreaMm2(space.bounds.outline) / MM2_PER_M2;
  if (space.bounds.kind === "rooms") {
    const rooms = roomsOfSpace(elements, space);
    if (rooms.length === 0) return null;
    return rooms.reduce((sum, r) => sum + (Number.isFinite(r.areaSqM) && r.areaSqM > 0 ? r.areaSqM : outlineAreaMm2(r.outline) / MM2_PER_M2), 0);
  }
  return null;
}

export function spaceLabel(space: Pick<Space, "number" | "name">): string {
  return [space.number, space.name].filter((s) => s.trim() !== "").join(" ") || "Unnamed space";
}

// ---------------------------------------------------------------- underlay calibration

/** Typography points per inch: a PDF page's own unit. */
export const PDF_POINTS_PER_INCH = 72;
const MM_PER_INCH = 25.4;

function rotate(v: Vec2, deg: number): Vec2 {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}

/** A point on the underlay (source units) in model mm. */
export function sourceToModel(cal: UnderlayCalibration, p: Vec2): Vec2 {
  const local = rotate({ x: (p.x - cal.sourceOrigin.x) * cal.mmPerUnit, y: (p.y - cal.sourceOrigin.y) * cal.mmPerUnit }, cal.rotationDeg);
  return { x: cal.modelOrigin.x + local.x, y: cal.modelOrigin.y + local.y };
}

/** A model point (mm) on the underlay, in source units. */
export function modelToSource(cal: UnderlayCalibration, p: Vec2): Vec2 {
  const local = rotate({ x: p.x - cal.modelOrigin.x, y: p.y - cal.modelOrigin.y }, -cal.rotationDeg);
  return { x: cal.sourceOrigin.x + local.x / cal.mmPerUnit, y: cal.sourceOrigin.y + local.y / cal.mmPerUnit };
}

/**
 * Calibration from two points picked on the underlay and the real distance
 * between them. The first point lands at `modelAt` (default: where it already
 * maps, or the model origin), rotation is kept, so a person calibrates scale
 * first and then moves the underlay.
 */
export function calibrateTwoPoints(a: Vec2, b: Vec2, distanceMm: number, opts: { readonly modelAt?: Vec2; readonly rotationDeg?: number } = {}): UnderlayCalibration | string {
  const span = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(span > 1e-9)) return "The two points are on top of each other. Pick two points far apart, such as both ends of a dimension string";
  if (!(distanceMm > 0) || !Number.isFinite(distanceMm)) return "Type the real distance between the two points (for example 24'-0\")";
  return { sourceOrigin: a, modelOrigin: opts.modelAt ?? { x: 0, y: 0 }, mmPerUnit: distanceMm / span, rotationDeg: opts.rotationDeg ?? 0, method: "two_points" };
}

/**
 * A drawing scale written the way sheets print it: `1/8" = 1'-0"`, `1/4"=1'`,
 * `3/16" = 1'-0"`, `1" = 20'`, `1:100`. Returns real millimetres per paper
 * millimetre, or null when it can't be read.
 */
export function parseDrawingScale(text: string): number | null {
  const t = text.trim().replace(/[″”]/g, '"').replace(/[′’]/g, "'");
  const ratio = /^1\s*:\s*(\d+(?:\.\d+)?)$/.exec(t);
  if (ratio) return Number(ratio[1]);
  const m = /^(\d+(?:\s+\d+)?(?:\/\d+)?|\d*\.\d+)\s*"\s*=\s*(\d+(?:\.\d+)?)\s*'(?:\s*-?\s*(\d+(?:\.\d+)?)\s*"?)?$/.exec(t);
  if (!m) return null;
  const paperIn = fractionInches(m[1] ?? "");
  const realIn = Number(m[2]) * 12 + (m[3] ? Number(m[3]) : 0);
  if (!(paperIn > 0) || !(realIn > 0)) return null;
  return realIn / paperIn;
}

function fractionInches(s: string): number {
  const parts = s.trim().split(/\s+/);
  let total = 0;
  for (const p of parts) {
    const [num, den] = p.split("/");
    total += den ? Number(num) / Number(den) : Number(num);
  }
  return total;
}

/**
 * Model mm per source unit for a stated scale. A PDF page is in points (1/72");
 * an image needs its pixels per inch (from the file, or typed); CAD files are
 * drawn full size, so they take their drawing unit instead.
 */
export function statedScaleMmPerUnit(format: DrawingUnderlay["source"]["format"], realPerPaper: number, pixelsPerInch?: number): number | string {
  if (format === "pdf") return (realPerPaper * MM_PER_INCH) / PDF_POINTS_PER_INCH;
  if (format === "image") {
    if (!(pixelsPerInch && pixelsPerInch > 0)) return "This image doesn't say how many pixels make an inch, so a printed scale can't be applied. Calibrate it with two points and a known distance instead";
    return (realPerPaper * MM_PER_INCH) / pixelsPerInch;
  }
  return "A CAD file is drawn full size; set its drawing unit (inches, feet or millimetres) instead of a printed scale";
}

export const CAD_UNIT_MM = { mm: 1, cm: 10, m: 1000, in: MM_PER_INCH, ft: 304.8 } as const;
export type CadUnit = keyof typeof CAD_UNIT_MM;

export function isCalibrated(u: DrawingUnderlay): u is DrawingUnderlay & { readonly calibration: UnderlayCalibration } {
  return u.calibration !== undefined && u.calibration.mmPerUnit > 0;
}

/** Why tracing over this underlay is off, in words, or null when it is on. */
export function tracingRefusal(u: DrawingUnderlay): string | null {
  if (!isCalibrated(u)) return `${u.source.name} isn't calibrated yet, so tracing over it is off. Set its scale first: pick two points and type the distance between them, or enter the printed scale`;
  if (u.hidden) return `${u.source.name} is hidden. Show it to trace over it`;
  return null;
}
