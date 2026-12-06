import { partClearances, partSweep, placeClearance, type ModelState, type PartInstance, type PlacedClearance } from "@permitzip/bim-kernel";
import type { Aabb } from "./geometry/convex";

/**
 * Where a part's clearance zones reach, for finding the owners an edit can
 * touch far from their parked body (a deep service zone, a travel's sweep).
 * The clearance rule and the index both read the swept enclosure from here,
 * so the zone the rule tests and the box the index files never drift apart.
 */

/** Zone heights follow the owner's level, host and floor, which can change without the part: the index leaves height open. */
const OPEN_Z = 1e12;

type SweepRun = ReturnType<typeof partSweep>;

/** True when the sweep bounds its travel: a certified sweep, or an uncertified one with a proven reach. */
export function sweepHasReach(result: SweepRun): boolean {
  return !("refusedAt" in result) && (!result.uncertified || result.reach !== undefined);
}

/** The space a travel's clearance check covers: the proven reach when the sampled box is uncertified, else the box. */
export function sweptEnclosure(zone: PlacedClearance | undefined, part: PartInstance, baseMm: number): PlacedClearance | undefined {
  return zone?.reach ? placeClearance({ ...zone, ...zone.reach }, part, baseMm, baseMm) : zone;
}

/**
 * The element rules that test a part's clearance zones (rules/packs/spatial.ts): the engine reruns them on every
 * owner whose filed reach meets an edited obstacle. dedicated-space-intrusion reads the zones that
 * clearance-intrusion skips (`excludes: "foreign_systems"`); both come from partClearances, so one box covers both.
 */
export const REACH_ZONE_RULES: ReadonlySet<string> = new Set(["clearance-intrusion", "dedicated-space-intrusion"]);

export interface ClearanceReach {
  /** Plan box holding every zone the clearance rule tests for the part, with height left open. Null: none to file. */
  readonly box: Aabb | null;
  /** A travel with no proven reach or no usable enclosure. The rule warns about it on every run, so every obstacle edit reruns it. */
  readonly unbounded: boolean;
}

function planBox(z: PlacedClearance, growX = 0, growY = 0): Aabb {
  const xs = z.corners.map((c) => c.x);
  const ys = z.corners.map((c) => c.y);
  return {
    min: { x: Math.min(...xs) - growX, y: Math.min(...ys) - growY, z: -OPEN_Z },
    max: { x: Math.max(...xs) + growX, y: Math.max(...ys) + growY, z: OPEN_Z },
  };
}

function union(a: Aabb | null, b: Aabb): Aabb {
  if (!a) return b;
  return {
    min: { x: Math.min(a.min.x, b.min.x), y: Math.min(a.min.y, b.min.y), z: Math.min(a.min.z, b.min.z) },
    max: { x: Math.max(a.max.x, b.max.x), y: Math.max(a.max.y, b.max.y), z: Math.max(a.max.z, b.max.z) },
  };
}

/**
 * A side zone without a set offset slides along the face to clear nearby walls
 * (kernel `autoShiftClearanceForWalls`), by less than its own width. Widen its
 * box by that width along the face, so a wall edit that doesn't re-file the
 * part can't move the zone out of its box.
 */
function wallShiftGrowth(z: PlacedClearance, part: PartInstance): { x: number; y: number } {
  if (part.clearances?.[z.id]?.offset !== undefined) return { x: 0, y: 0 };
  const [c0, c1, , c3] = z.corners;
  const along = z.face === "left" || z.face === "right" ? c1 : z.face === "front" || z.face === "back" ? c3 : null;
  if (!along) return { x: 0, y: 0 };
  return { x: Math.abs(along.x - c0.x), y: Math.abs(along.y - c0.y) };
}

/** What zoneSolid (rules/packs/spatial.ts) turns down at zero tolerance: the rule then warns instead of testing. */
function degenerate(z: PlacedClearance): boolean {
  const [c0, c1, , c3] = z.corners;
  return Math.hypot(c1.x - c0.x, c1.y - c0.y) <= 0 || Math.hypot(c3.x - c0.x, c3.y - c0.y) <= 0 || z.topMm <= z.bottomMm;
}

/** Null when the part has no clearance zone and no travel (most parts): the rule has nothing to test far from its body. */
export function clearanceReach(elements: ModelState["elements"], part: PartInstance): ClearanceReach | null {
  if (part.planned !== undefined) return null;
  // Zones and sweeps read only the records; the units only word a sweep's refusal (kernel partSweep).
  const model = { elements } as ModelState;
  const type = elements[part.typeId];
  if (type?.kind !== "part_type") return null;
  const def = type.definition;
  const positions = def.positions ?? [];
  const travels = positions.filter((p) => p.role === "travel" && p.sweep);
  if (!def.clearances?.length && !part.clearances && travels.length === 0 && !positions.some((p) => p.envelopes?.length)) return null;
  let zones: PlacedClearance[];
  try {
    zones = partClearances(model, part);
  } catch {
    // A part whose zones can't be worked out here is rechecked on every obstacle edit, as the rule decides.
    return { box: null, unbounded: true };
  }
  let box: Aabb | null = null;
  let unbounded = false;
  const swept = new Set<string>();
  for (const position of travels) {
    if (!position.sweep) continue;
    const id = `${position.id}.swept`;
    swept.add(id);
    const enclosure = sweptEnclosure(zones.find((z) => z.id === id), part, 0);
    if (!sweepHasReach(partSweep(def, part.values, position.sweep, "fine")) || !enclosure || degenerate(enclosure)) unbounded = true;
    if (enclosure) box = union(box, planBox(enclosure));
  }
  for (const zone of zones) {
    if (swept.has(zone.id)) continue;
    const grow = wallShiftGrowth(zone, part);
    box = union(box, planBox(zone, grow.x, grow.y));
  }
  return box || unbounded ? { box, unbounded } : null;
}
