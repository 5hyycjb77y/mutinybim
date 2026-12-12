// SPDX-License-Identifier: Apache-2.0
import { measure, type Measure } from "@permitzip/bim-units";

export type SheetGrain = "width" | "height" | "none";

/** Unlimited identical sheets per id. Give different materials or thicknesses distinct ids. */
export interface NestStock {
  readonly id: string;
  readonly width: Measure;
  readonly height: Measure;
}

export interface NestPart extends NestStock {
  readonly stock: string;
  /** Required direction in the unrotated part. "none" permits either direction. */
  readonly grain: SheetGrain;
  /** Allow a quarter-turn to fit or align grain (default true). */
  readonly allowRotation?: boolean;
}

export interface NestOptions {
  readonly kerf: Measure;
  /** Direction on all stock. Ungrained stock cannot satisfy a directional part. */
  readonly grain: SheetGrain;
}

export interface NestPlacement extends NestStock {
  /** Top left from sheet origin, positive right/down; width and height after rotation. */
  readonly x: Measure;
  readonly y: Measure;
  readonly rotated: boolean;
}

export interface NestedSheet {
  readonly stock: string;
  readonly placements: readonly NestPlacement[];
  readonly usedArea: Measure;
  readonly kerfArea: Measure;
  readonly offcutArea: Measure;
  readonly yieldPct: number;
}

export interface SheetNest {
  readonly sheets: readonly NestedSheet[];
  /** Net part area / opened stock area, as a percentage (zero for no parts). */
  readonly yieldPct: number;
}

// A quarter-micron tick represents both 1/32 inch and metric microns.
// Accept only floating-point noise at the grid; never round a cut to fit.
const ticksPerMetre = 4_000_000;
function ticks(m: Measure, label: string, zero = false): number {
  if (m?.kind !== "length" || !Number.isFinite(m.value)) throw new Error(`${label} must be a finite length`);
  const scaled = m.value * ticksPerMetre;
  const n = Math.round(scaled);
  if (n < (zero ? 0 : 1) || n > 50 * ticksPerMetre || (n === 0 && scaled !== 0) ||
      Math.abs(n - scaled) > 4 * Number.EPSILON * Math.abs(scaled)) {
    throw new Error(`${label} must be ${zero ? "nonnegative" : "positive"}, at most 50 m, on the 0.00025 mm grid`);
  }
  return n;
}

// Dimensions fit in safe integers, but 50 m squared exceeds 2^53 ticks².
// Keep products, ordering, and totals exact until returning SI measures and percentages.
const product = (w: number, h: number) => BigInt(w) * BigInt(h);
const length = (n: number) => measure("length", n / ticksPerMetre, "m");
const area = (n: bigint) => measure("area", Number(n) / ticksPerMetre ** 2, "m2");
const percentage = (used: bigint, total: bigint) => total === 0n ? 0 : Number(used) / Number(total) * 100;
const validGrain = (axis: SheetGrain) => axis === "width" || axis === "height" || axis === "none";

interface Rect { x: number; y: number; w: number; h: number }
interface Blank { stock: string; total: bigint; free: Rect[]; placements: NestPlacement[]; used: bigint; kerf: bigint }
interface Size { w: number; h: number; rotated: boolean }

function dimensions(row: NestStock, kind: string, seen: Set<string>) {
  const id = row?.id;
  if (typeof id !== "string" || !id.trim()) throw new Error(`Missing ${kind} id`);
  if (seen.has(id)) throw new Error(`Duplicate ${kind} id: ${id}`);
  seen.add(id);
  return { w: ticks(row.width, `${id} width`), h: ticks(row.height, `${id} height`) };
}

function orientations(part: NestPart, w: number, h: number, grain: SheetGrain, sheet: Rect): Size[] {
  if (!validGrain(part.grain)) throw new Error(`${part.id}: invalid grain`);
  if (part.allowRotation !== undefined && typeof part.allowRotation !== "boolean") throw new Error(`${part.id}: invalid allowRotation`);
  const choices = [{ w, h, rotated: false }, { w: h, h: w, rotated: true }]
    .filter(s => s.w <= sheet.w && s.h <= sheet.h);
  if (!choices.length) throw new Error(`${part.id} is too large for stock ${part.stock}`);
  const allowed = choices.filter(s =>
    (!s.rotated || part.allowRotation !== false) &&
    (part.grain === "none" || (grain !== "none" && s.rotated === (part.grain !== grain))));
  if (!allowed.length) throw new Error(`${part.id} cannot fit ${part.stock} under grain and rotation constraints`);
  return allowed;
}

/** Cut a full row from the free rectangle, then cut off the left end.
 * Only the two disjoint remainders survive. Edge trims narrower than the
 * blade consume the whole trim; no kerf is charged beyond the stock. */
function place(sheet: Blank, slot: number, id: string, size: Size, kerf: number) {
  const { x, y, w, h } = sheet.free.splice(slot, 1)[0]!;
  const dy = Math.min(h - size.h, kerf);
  const dx = Math.min(w - size.w, kerf);
  const below = h - size.h - dy, right = w - size.w - dx;
  if (right) sheet.free.push({ x: x + size.w + dx, y, w: right, h: size.h });
  if (below) sheet.free.push({ x, y: y + size.h + dy, w, h: below });
  sheet.kerf += product(w, dy) + product(size.h, dx);
  sheet.used += product(size.w, size.h);
  sheet.placements.push({ id, x: length(x), y: length(y), width: length(size.w), height: length(size.h), rotated: size.rotated });
}

/**
 * Planning estimate, not an optimal layout or machine instructions. Largest
 * area first, then id; first fitting sheet and free rectangle, unturned first.
 * No model reads. O(n²) time, O(n) space, bounded for interactive scripts.
 */
export function nestSheets(parts: readonly NestPart[], stock: readonly NestStock[], options: NestOptions): SheetNest {
  if (!Array.isArray(parts) || !Array.isArray(stock) || !stock.length || parts.length > 1000 || stock.length > 1000) {
    throw new Error("Expected up to 1000 parts and 1–1000 stock definitions");
  }
  const kerf = ticks(options?.kerf, "kerf", true);
  if (!validGrain(options.grain)) throw new Error("Expected grain: width, height or none");
  const catalog = new Map<string, Rect>();
  const seen = new Set<string>();
  for (const row of stock) {
    const size = dimensions(row, "stock", seen);
    catalog.set(row.id, { x: 0, y: 0, ...size });
  }
  seen.clear();
  const jobs = Array.from(parts, part => {
    const { w, h } = dimensions(part, "part", seen);
    const sheet = catalog.get(part.stock);
    if (!sheet) throw new Error(`${part.id}: unknown stock ${part.stock}`);
    return { part, sheet, area: product(w, h), sizes: orientations(part, w, h, options.grain, sheet) };
  });
  jobs.sort((a, b) => {
    if (a.area !== b.area) return a.area > b.area ? -1 : 1;
    return a.part.id === b.part.id ? 0 : a.part.id < b.part.id ? -1 : 1;
  });
  const blanks: Blank[] = [];
  for (const { part, sheet, sizes } of jobs) {
    const placed = blanks.some(blank => {
      if (blank.stock !== part.stock) return false;
      for (const [slot, rect] of blank.free.entries()) {
        const size = sizes.find(s => s.w <= rect.w && s.h <= rect.h);
        if (size) {
          place(blank, slot, part.id, size, kerf);
          return true;
        }
      }
      return false;
    });
    if (!placed) {
      const blank: Blank = { stock: part.stock, total: product(sheet.w, sheet.h), free: [sheet], placements: [], used: 0n, kerf: 0n };
      place(blank, 0, part.id, sizes[0]!, kerf);
      blanks.push(blank);
    }
  }
  let used = 0n, total = 0n;
  const sheets = blanks.map(b => {
    used += b.used;
    total += b.total;
    return {
      stock: b.stock, placements: b.placements, usedArea: area(b.used), kerfArea: area(b.kerf),
      offcutArea: area(b.free.reduce((sum, r) => sum + product(r.w, r.h), 0n)), yieldPct: percentage(b.used, b.total),
    };
  });
  return { sheets, yieldPct: percentage(used, total) };
}
