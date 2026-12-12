// SPDX-License-Identifier: Apache-2.0
import { elementsOfKind, extractModelAnalyticalBoundaries, spaceAt, type ModelState, type SpaceAnalyticalBoundaries } from "@permitzip/bim-kernel";
import { convert } from "@permitzip/bim-units";

/** Scenario placeholders, not climate records, measured values or code minima. */
export const assumed = { indoor: 20, outdoor: -10, wall: 2.5, window: 0.4, door: 0.8, ceiling: 5, ach: 0.5, air: 1200 };
export type Inputs = typeof assumed;
export type InputKey = keyof Inputs;
export const inputKeys = Object.keys(assumed) as InputKey[];
export const labels: Record<InputKey, string> = {
  indoor: "Indoor setpoint", outdoor: "Outdoor design", ach: "Air changes", air: "Air heat capacity",
  wall: "Wall", window: "Window", door: "Door", ceiling: "Ceiling",
};

const temperature = (key: InputKey) => key === "outdoor" || key === "indoor";
export function unit(key: InputKey, imperial: boolean) {
  if (temperature(key)) return imperial ? "°F" : "°C";
  if (key === "air") return imperial ? "BTU/(ft³·°F)" : "J/(m³·K)";
  if (key === "ach") return "ACH";
  return imperial ? "R · h·ft²·°F/BTU" : "RSI · m²·K/W";
}

// Convert only for editing/display. SI values never round trip through a
// formatted string on a unit switch. Temperature *differences* have no offset.
const airFactor = convert(1, "W", "Btu/h") / 3600 / convert(1, "m3", "ft3") / 1.8;
export function toDisplay(k: InputKey, n: number, imperial: boolean) {
  if (!imperial || k === "ach") return n;
  if (k === "air") return n * airFactor;
  return temperature(k) ? convert(n, "degC", "degF") : convert(n, "m2.K/W", "h.ft2.degF/Btu");
}
export function fromDisplay(k: InputKey, n: number, imperial: boolean) {
  if (!imperial || k === "ach") return n;
  if (k === "air") return n / airFactor;
  return temperature(k) ? convert(n, "degF", "degC") : convert(n, "h.ft2.degF/Btu", "m2.K/W");
}

export function invalidInput(input: Inputs): string | undefined {
  for (const k of inputKeys) {
    const n = input[k];
    if (!Number.isFinite(n)) return labels[k] + ": enter a number.";
    if (temperature(k) && n <= -273.15) return labels[k] + ": below the physical range.";
    if (k === "ach" && n < 0) return "Air changes cannot be negative.";
    if (k !== "ach" && !temperature(k) && n <= 0) return labels[k] + ": use a positive value.";
  }
  if (input.indoor <= input.outdoor) return "The outdoor design temperature must be below the indoor setpoint.";
  return undefined;
}

type Skin = "wall" | "window" | "door" | "ceiling";
type Loss = { id: string; kind: Skin; area: number; watts: number };
export interface HeatRoom {
  id: string; name: string; volume: number; heightBasis: string; groups: Record<Skin | "air", number>;
  watts: number; largest?: Loss; pieces: Loss[]; perimeter: boolean;
}
export interface Estimate {
  rooms: HeatRoom[]; gaps: string[]; totalW: number | null; subtotalW: number;
}

function roomLoss(room: SpaceAnalyticalBoundaries, input: Inputs): HeatRoom {
  const delta = input.indoor - input.outdoor;
  const air = room.volumeM3 * input.ach / 3600 * input.air * delta;
  const groups = { air, wall: 0, window: 0, door: 0, ceiling: 0 };
  const pieces: Loss[] = [];
  const add = (id: string, kind: Skin, area: number) => {
    const watts = area * delta / input[kind];
    groups[kind] += watts;
    pieces.push({ id, kind, area, watts });
  };
  const perimeter = room.exteriorWallGrossAreaM2 > 0;
  for (const face of room.surfaces) {
    if (face.adjacency.kind !== "outside") continue;
    if (face.category === "exterior_wall") {
      // The kernel already subtracted the hosted areas from netAreaM2.
      add(face.sourceElementId!, "wall", face.netAreaM2);
      for (const sub of face.subSurfaces) {
        add(sub.elementId, sub.openingType === "window" ? "window" : "door", sub.grossAreaM2);
      }
    }
    // Planning convention: core rooms are infiltration-only, even on top.
    if (face.category === "roof" && perimeter) add(face.id, "ceiling", face.netAreaM2);
  }
  pieces.sort((a, b) => b.watts - a.watts || a.id.localeCompare(b.id));
  const largest = pieces.find(p => (p.kind === "wall" || p.kind === "window") && p.watts > 0);
  const watts = groups.wall + groups.window + groups.door + groups.ceiling + air;
  return { id: room.spaceId, name: room.spaceName || room.spaceId, volume: room.volumeM3, heightBasis: room.verticalBounds.source,
    groups, watts, largest, pieces, perimeter };
}

type Face = SpaceAnalyticalBoundaries["surfaces"][number];

function faceBounds({ verticesMm }: Face) {
  const x = verticesMm.map(v => v[0]), y = verticesMm.map(v => v[1]);
  return { x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) };
}

// Native floor and ceiling loops have opposite outward winding. Require the
// same edges, not merely equal areas, boxes, or agreement at a few points.
function sameInterface(top: Face, floor: Face): boolean {
  const a = top.verticesMm, b = floor.verticesMm;
  return a.length >= 3 && a.length === b.length && b.some((_, start) =>
    a.every(([x, y, z], i) => {
      const p = b[(start - i + b.length) % b.length];
      return x === p[0] && y === p[1] && z === p[2];
    }));
}

function indexedFloors(rooms: Iterable<SpaceAnalyticalBoundaries>) {
  return Array.from(rooms).flatMap(r => r.surfaces
    .filter(f => f.category.startsWith("floor_"))
    .map(face => ({ id: r.spaceId, base: r.verticalBounds.baseElevationMm, face, ...faceBounds(face) })));
}

// The kernel assigns an entire top facet from one interior probe. For this
// scenario, accept only a disjoint exposed roof or one reciprocal whole
// interface. Bounds reject clear separation; they never prove coverage.
function ceilingKnown(room: SpaceAnalyticalBoundaries, floors: ReturnType<typeof indexedFloors>): boolean {
  const tops = room.surfaces.filter(f => f.category === "roof" || f.category === "ceiling");
  return tops.length > 0 && tops.every(top => {
    const b = faceBounds(top);
    const highest = Math.max(...top.verticesMm.map(v => v[2]));
    const candidates = floors.filter(f =>
      f.base > room.verticalBounds.baseElevationMm && f.base <= highest &&
      f.x0 < b.x1 && b.x0 < f.x1 && f.y0 < b.y1 && b.y0 < f.y1);
    if (top.category === "roof") return top.adjacency.kind === "outside" && !candidates.length;
    if (top.adjacency.kind !== "surface" || candidates.length !== 1) return false;
    const { id, face } = candidates[0];
    return id === top.adjacency.adjacentSpaceId && face.adjacency.kind === "surface" &&
      face.adjacency.adjacentSpaceId === room.spaceId && sameInterface(top, face);
  });
}

export function estimateHeatLoss(model: ModelState, input: Inputs): Estimate {
  const rooms: HeatRoom[] = [], gaps: string[] = [];
  const blocked = (why: string) => ({ rooms, gaps: [...gaps, why], totalW: null, subtotalW: 0 });
  const invalid = invalidInput(input);
  if (invalid) return blocked(invalid);
  const els = model.elements;
  const spaces = elementsOfKind(els, "space");
  if (!spaces.length) return blocked("No modeled spaces with thermal boundaries.");
  if (elementsOfKind(els, "room").length) gaps.push("Legacy room outlines are not thermal spaces.");
  const counts = new Map<string, number>();
  const hosted = new Set<string>();
  try {
    const shell = extractModelAnalyticalBoundaries(model);
    const floors = indexedFloors(shell.bySpaceId.values());
    for (const space of spaces) {
      const room = shell.bySpaceId.get(space.id);
      const reject = (reason: string) => gaps.push((space.name || space.id) + ": " + reason);
      if (!room || !room.watertight || !Number.isFinite(room.volumeM3) || room.verticalBounds.isAmbiguousDefault
          || !room.levelId || els[room.levelId]?.kind !== "level" || space.parentId
          || (space.bounds.kind === "bounded" && (space.bounds.open || space.bounds.levelId !== room.levelId))) {
        reject("Check level, height and a closed, non-nested room outline.");
        continue;
      }
      // Two saved records can point to the same room. A bounded seed
      // must still resolve to its own space in the kernel level index.
      if (space.bounds.kind === "bounded" && spaceAt(els, room.levelId, space.bounds.seed)?.id !== space.id) {
        reject("Ambiguous or stale room seed. Check for duplicate spaces.");
        continue;
      }
      let problem: string | undefined;
      for (const face of room.surfaces) {
        const host = face.sourceElementId && els[face.sourceElementId];
        if (face.category === "air_wall" && face.adjacency.kind !== "surface") problem = "Unresolved outside air wall.";
        if (face.category !== "exterior_wall" && face.category !== "interior_wall") continue;
        if (!host || host.kind !== "wall" || !(host.height > 0) || (host.placement && host.placement.levelId !== room.levelId)) {
          problem = "Missing or mismatched wall.";
          continue;
        }
        for (const s of face.subSurfaces) hosted.add(s.elementId);
        if (face.category === "interior_wall") continue;
        let covered = face.netAreaM2;
        for (const s of face.subSurfaces) {
          if (!s.withinHostBounds || s.overlapsSiblingIds.length || !["window", "door"].includes(s.openingType)) {
            problem = "Check the extent, overlap or fill of " + s.elementId + ".";
          }
          counts.set(s.elementId, (counts.get(s.elementId) ?? 0) + 1);
          covered += s.grossAreaM2;
        }
        if (Math.abs(covered - face.grossAreaM2) > 1e-6) problem = "Opening areas do not balance.";
      }
      if (problem) { reject(problem); continue; }
      if (room.exteriorWallGrossAreaM2 > 0 && !ceilingKnown(room, floors)) {
        reject("Ceiling coverage unclear. Check the upper floor against the whole room.");
        continue;
      }
      const row = roomLoss(room, input);
      if (!Number.isFinite(row.watts)) { reject("Heat loss is out of range."); continue; }
      rooms.push(row);
    }
  } catch {
    return { rooms: [], gaps: ["Room boundaries could not be read. Check the model."], totalW: null, subtotalW: 0 };
  }
  for (const opening of elementsOfKind(els, "opening")) {
    if (!hosted.has(opening.id)) gaps.push(opening.id + ": opening not matched to a room.");
  }
  for (const [id, count] of counts) if (count > 1) return {
    rooms: [], gaps: [id + ": assigned to more than one exterior face."], totalW: null, subtotalW: 0,
  };
  rooms.sort((a, b) => b.watts - a.watts || a.id.localeCompare(b.id));
  const subtotalW = rooms.reduce((n, r) => n + r.watts, 0);
  if (!Number.isFinite(subtotalW)) return blocked("Sum outside range.");
  return { rooms, gaps, subtotalW, totalW: gaps.length || !rooms.length ? null : subtotalW };
}
