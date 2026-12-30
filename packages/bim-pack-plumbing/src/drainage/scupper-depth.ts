// SPDX-License-Identifier: Apache-2.0
import { add, elementsOfKind, elementTypeValue, hostLineOf, openingBottomOffsetMm, OPENING_SHAPE_KEY, openingRunsPastTop, partBaseMm, scale, sub, unit, wallSpan, type ModelState, type Opening, type PartInstance, type Vec2, type Wall } from "@permitzip/bim-kernel";
import { round } from "@permitzip/bim-calc";
import { measure, type Measure } from "@permitzip/bim-units";

/**
 * How deep water stands when every drain is blocked and the scuppers take the whole roof.
 *
 * FM Property Loss Prevention Data Sheet 1-54, Roof Loads and Drainage (April 2021, interim revision October 2024),
 * Table 2.4.4.1-2, in gpm and inches, with H the water above the scupper's sill:
 * - 2.9 b H^1.5 while the water is no deeper than the opening (a weir);
 * - 4.3 b h (H - h / 2)^0.5 once it is (an orifice).
 * Its smallest scupper is 6 × 4 in. (150 × 100 mm).
 */
const IN = 25.4;
const MIN_WIDTH_MM = 150;
const MIN_HEIGHT_MM = 100;
/** Water, 1,000 kg/m³: 9.81 Pa for each millimetre, or 5.2 psf for each inch. */
const PA_PER_MM = 9.80665;

export interface ScupperStand {
  readonly id: string;
  /** What gave its clear size: the scupper part that lines the opening, or the opening itself. */
  readonly sizedBy: string;
  /** Water above its sill, or above the roof there when that is higher. Zero when the water is below it. */
  readonly aboveSill: Measure;
  /** weir: the water is no deeper than the opening. orifice: it covers the opening. dry: it doesn't reach it. */
  readonly runs: "weir" | "orifice" | "dry";
}

/** Water on the roof with every drain blocked. A null depth is unknown, and `unknown` says why. */
export interface StandingWater {
  /** The rain on the whole roof and the added area. */
  readonly flow: Measure | null;
  readonly rainfallInPerHr: number | null;
  /** At the roof's lowest point. */
  readonly depth: Measure | null;
  /** The weight of that depth of water. It leaves out the extra water a roof holds as it bends. */
  readonly load: Measure | null;
  readonly heldBy: "scuppers" | "parapet" | null;
  readonly scuppers: readonly ScupperStand[];
  readonly unknown: string | null;
}

export interface ScupperOpening {
  readonly id: string;
  readonly mark: string;
  readonly sizedBy: string;
  readonly sillMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  /** The roof's surface at the scupper. */
  readonly roofMm: number;
  /** The top of the wall it is cut through. Water any higher goes over the wall. */
  readonly wallTopMm: number;
  /** A plain rectangular hole. A round one, a door or a window isn't one, so these formulas don't fit it. */
  readonly plain: boolean;
}

/** The scupper part that lines this opening: it is on the same wall, stands inside the cut and gives a clear size. */
function liningOf(model: ModelState, opening: Opening, wall: Wall, sillMm: number, sizeOf: (part: PartInstance, key: string) => unknown): { id: string; sillMm: number; widthMm: number; heightMm: number } | null {
  const line = hostLineOf(wall, model.elements);
  if (!line) return null;
  const along = unit(sub(line.end, line.start));
  const middle = add(line.start, scale(along, opening.offset));
  for (const part of elementsOfKind(model.elements, "part")) {
    if (part.host?.kind !== "wall_face" || part.host.elementId !== wall.id) continue;
    const [widthMm, heightMm] = [sizeOf(part, "opening_width"), sizeOf(part, "opening_height")];
    if (typeof widthMm !== "number" || typeof heightMm !== "number") continue;
    const away = sub(part.position, middle);
    const base = partBaseMm(model, part);
    if (Math.abs(away.x * along.x + away.y * along.y) + widthMm / 2 > opening.width / 2 + 1) continue;
    if (base < sillMm - 1 || base + heightMm > sillMm + opening.height + 1) continue;
    return { id: part.id, sillMm: base, widthMm, heightMm };
  }
  return null;
}

/** A named scupper's clear opening. The cut is a little larger than the part that lines it, so the part's own size wins. */
export function scupperOpening(model: ModelState, opening: Opening, wall: Wall, at: Vec2, levelMm: number, roofMm: number, mark: string, sizeOf: (part: PartInstance, key: string) => unknown): ScupperOpening {
  const { elements } = model;
  const sillMm = levelMm + openingBottomOffsetMm(opening, elements);
  const lining = liningOf(model, opening, wall, sillMm, sizeOf);
  return {
    id: opening.id, mark, roofMm, sizedBy: lining?.id ?? opening.id, sillMm: lining?.sillMm ?? sillMm, widthMm: lining?.widthMm ?? opening.width,
    // A notch cut through the top of the wall never fills, so it stays a weir.
    heightMm: lining?.heightMm ?? (openingRunsPastTop(opening) ? Infinity : opening.height),
    wallTopMm: levelMm + wallSpan(wall, at).top,
    plain: opening.openingType === "opening" && elementTypeValue(elements, opening, OPENING_SHAPE_KEY) !== "round",
  };
}

/** Flow in gpm through one opening with the water `headMm` above its sill. */
function scupperGpm(widthMm: number, heightMm: number, headMm: number): number {
  const [b, h, head] = [widthMm / IN, heightMm / IN, headMm / IN];
  if (head <= 0 || h <= 0) return 0;
  return head <= h ? 2.9 * b * head ** 1.5 : 4.3 * b * h * Math.sqrt(head - h / 2);
}

export function standingWater(input: {
  readonly gpm: number | null;
  readonly rainfallInPerHr: number | null;
  readonly scuppers: readonly ScupperOpening[];
  readonly overflowDrains: number;
  /** The roof's lowest point, or null when its planes aren't known. */
  readonly lowMm: number | null;
  /** The top of the parapet above that point. */
  readonly parapetMm: number | null;
}): StandingWater & { readonly overParapet: number | null } {
  const { gpm, scuppers, lowMm, parapetMm } = input;
  const mm = (value: number): Measure => measure("length", round(value, 1), "mm");
  const base = { flow: gpm === null ? null : measure("flow_liquid", round(gpm, 2), "gpm"), rainfallInPerHr: input.rainfallInPerHr, overParapet: null };
  const unknown = (why: string, stands: readonly ScupperStand[] = []) => ({ ...base, depth: null, load: null, heldBy: null, scuppers: stands, unknown: why });
  const known = (depthMm: number, heldBy: "scuppers" | "parapet", stands: readonly ScupperStand[], overParapet: number | null = null) =>
    ({ ...base, depth: mm(depthMm), load: measure("area_load", round(depthMm * PA_PER_MM, 0), "Pa"), heldBy, scuppers: stands, unknown: null, overParapet });

  if (scuppers.length === 0) {
    if (input.overflowDrains > 0) return unknown("The overflow is by drain. The depth over a drain comes from its maker's rating.");
    return parapetMm === null ? unknown("There is no overflow, and no parapet height is given.") : known(parapetMm, "parapet", []);
  }
  if (gpm === null) return unknown("No design rainfall is set.");
  const odd = scuppers.filter((s) => !s.plain);
  if (odd.length > 0) return unknown(`${odd.map((s) => s.mark).join(", ")}: only a plain rectangular opening can be worked out.`);
  const small = scuppers.filter((s) => s.widthMm < MIN_WIDTH_MM || s.heightMm < MIN_HEIGHT_MM);
  if (small.length > 0) return unknown(`${small.map((s) => s.mark).join(", ")}: the opening is smaller than 6 × 4 in. (150 × 100 mm), the least FM 1-54 covers.`);
  // Where the roof stands above the sill, water has to clear the roof first.
  const open = scuppers.map((s) => ({ ...s, from: Math.max(s.sillMm, s.roofMm), clear: s.heightMm - Math.max(0, s.roofMm - s.sillMm) }));
  const buried = open.filter((s) => s.clear <= 0);
  if (buried.length > 0) return unknown(`${buried.map((s) => s.mark).join(", ")}: the roof covers the opening.`);

  // One level pool: find the water level at which the scuppers together take the rain.
  const takes = (levelMm: number): number => open.reduce((t, s) => t + scupperGpm(s.widthMm, s.clear, levelMm - s.from), 0);
  let below = Math.min(...open.map((s) => s.from)), above = below + 1;
  while (takes(above) < gpm) above = below + (above - below) * 2;
  for (let i = 0; i < 60; i++) {
    const half = (below + above) / 2;
    if (takes(half) < gpm) below = half;
    else above = half;
  }
  // The wall behind a scupper, or the parapet the caller gives, holds no more than its own height.
  const rimMm = Math.min(...open.map((s) => s.wallTopMm), lowMm === null || parapetMm === null ? Infinity : lowMm + parapetMm);
  const levelMm = Math.min(above, rimMm);
  const stands = open.map((s): ScupperStand => {
    const head = Math.max(0, levelMm - s.from);
    return { id: s.id, sizedBy: s.sizedBy, aboveSill: mm(head), runs: head === 0 ? "dry" : head <= s.clear + 1e-6 ? "weir" : "orifice" };
  });
  if (lowMm === null) return unknown("The roof's lowest point isn't known.", stands);
  return above > rimMm ? known(rimMm - lowMm, "parapet", stands, above - lowMm) : known(above - lowMm, "scuppers", stands);
}
