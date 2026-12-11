export const MM_PER_INCH = 25.4;
export const TAPE_TOLERANCE_MM = MM_PER_INCH / 2;
const STORAGE_KEY = "519-chester-tape-v1";
const fractions: Record<string, string> = {
  "¼": "1/4", "½": "1/2", "¾": "3/4", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8",
  "⅓": "1/3", "⅔": "2/3", "⅙": "1/6", "⅚": "5/6",
};
const positive = (n: number) => Number.isFinite(n) && n > 0;
const number = "(?:[0-9]+(?:\\.[0-9]+)?|\\.[0-9]+)";

function inches(text: string): number | null {
  const value = text.replace(/(?:inches|inch|in|")$/, "").trim();
  if (new RegExp(`^${number}$`).test(value)) return Number(value);
  const f = /^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/.exec(value);
  if (!f) return null;
  const whole = Number(f[1] ?? 0), numerator = Number(f[2]), denominator = Number(f[3]);
  return [whole, numerator, denominator].every(Number.isSafeInteger) && denominator > 0 && numerator < denominator
    ? whole + numerator / denominator : null;
}

/** Bare lengths are inches. Feet use a prime or ft, and metric needs an explicit mm. */
export function parseTapeMm(text: string): number | null {
  if (text.length > 80) return null;
  const value = text.toLowerCase().replace(/[′’‘]/g, "'").replace(/[″“”]/g, '"')
    .replace(/[¼½¾⅛⅜⅝⅞⅓⅔⅙⅚]/g, f => " " + fractions[f]).trim();
  const metric = new RegExp(`^(${number})\\s*mm$`).exec(value);
  if (metric) {
    const n = Number(metric[1]);
    return positive(n) ? n : null;
  }
  const feet = /^(\d+)\s*(?:feet|foot|ft|')\s*(?:[-–—]\s*)?(.*)$/.exec(value);
  let total: number | null;
  if (feet) {
    const rest = feet[2]!.trim(), tail = rest ? inches(rest) : 0;
    if (tail === null || tail >= 12) return null;
    total = Number(feet[1]) * 12 + tail;
  } else total = inches(value);
  const mm = (total ?? 0) * MM_PER_INCH;
  return positive(mm) ? mm : null;
}

export function formatTapeMm(mm: number): string {
  const ticks = Math.round(mm / MM_PER_INCH * 16), ft = Math.floor(ticks / 192);
  const whole = Math.floor(ticks % 192 / 16), remainder = ticks % 16;
  const divisor = [16, 8, 4, 2, 1].find(n => remainder % n === 0)!;
  const fraction = remainder ? ` ${remainder / divisor}/${16 / divisor}` : "";
  return `${ft}′ ${whole}${fraction}″ (${Number(mm.toFixed(2))} mm)`;
}

export function tapeDifference(measuredMm: number, modelMm: number | null) {
  if (modelMm === null || !positive(modelMm) || !positive(measuredMm)) return null;
  const deltaMm = measuredMm - modelMm;
  // A mathematically exact half-inch can subtract a few floating-point ulps above the threshold.
  const roundoff = 2 * Number.EPSILON * Math.max(measuredMm, modelMm);
  return { deltaMm, flag: Math.abs(deltaMm) - TAPE_TOLERANCE_MM > roundoff };
}

export interface TapeObservation {
  measurementId: string;
  observedAt: string;
  measuredMm: number;
  modelMmAtCapture: number | null;
  modelRevision: number;
}

export interface TapeExport {
  kind: "519-chester-tape-observations";
  version: 1;
  modelId: string;
  observations: readonly TapeObservation[];
}

type StorageRead = Pick<Storage, "getItem">;
type StorageWrite = Pick<Storage, "setItem">;
const key = (modelId: string) => `${STORAGE_KEY}:${modelId}`;
export function tapeExport(modelId: string, observations: readonly TapeObservation[]): TapeExport {
  return { kind: "519-chester-tape-observations", version: 1, modelId, observations };
}

export function loadTape(modelId: string, storage: StorageRead): TapeObservation[] {
  try {
    const doc: unknown = JSON.parse(storage.getItem(key(modelId)) ?? "null");
    if (!doc || typeof doc !== "object") return [];
    const d = doc as Partial<TapeExport>;
    if (d.kind !== "519-chester-tape-observations" || d.version !== 1 || d.modelId !== modelId || !Array.isArray(d.observations)) return [];
    return d.observations.filter((row: unknown): row is TapeObservation => {
      if (!row || typeof row !== "object") return false;
      const r = row as Partial<TapeObservation>;
      return typeof r.measurementId === "string" && r.measurementId.length > 0 &&
        typeof r.observedAt === "string" && /^\d{4}-\d{2}-\d{2}T/.test(r.observedAt) && Number.isFinite(Date.parse(r.observedAt)) &&
        typeof r.measuredMm === "number" && positive(r.measuredMm) &&
        (r.modelMmAtCapture === null || (typeof r.modelMmAtCapture === "number" && positive(r.modelMmAtCapture))) &&
        typeof r.modelRevision === "number" && Number.isSafeInteger(r.modelRevision) && r.modelRevision >= 0;
    });
  } catch { return []; }
}

export function saveTape(modelId: string, observations: readonly TapeObservation[], storage: StorageWrite): boolean {
  try { storage.setItem(key(modelId), JSON.stringify(tapeExport(modelId, observations))); return true; }
  catch { return false; }
}
