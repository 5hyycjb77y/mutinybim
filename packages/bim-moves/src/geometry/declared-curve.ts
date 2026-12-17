// SPDX-License-Identifier: Apache-2.0
/**
 * Declared curves (class C): an elastomer part whose behaviour is a measured force–deflection band, not physics.
 *
 * A rubber diaphragm, seal or bumper is viscoelastic, history-dependent and swells in some fluids, so no closed-form or
 * validated model answers for it. What can be answered honestly: given a cited measured band (loading direction,
 * conditioning history, dwell, temperature range, valid stroke domain), does the motion stay inside what was measured,
 * and what does the band say between its points? The interpolation rule is monotone enclosure: between two declared
 * points the value lies in the hull of their bands (the record must be monotone in its declared direction), so an
 * answer never reads a value the data does not bound. Outside the domain or the temperature range: refused, never
 * extrapolated. Results are labelled "covered on declared data", never as physics, and every answer lists the
 * defeaters (as flex.ts does): what can make the measured band stop describing the part without the kernel noticing.
 *
 * A loading-only curve says nothing about unloading, so return-home is not_proven on it whatever the numbers.
 */
import type { Band, Cited, RowStatus } from "./elastic-types";
import { curveOver } from "./diaphragm-witness";

export const COVERED_ON_DECLARED_DATA = "covered on declared data" as const;

/** A declared value with its source. */
export interface CitedValue<T> { readonly value: T; readonly source: string }
export interface DeclaredPoint { readonly x: number; readonly y: Band }
export interface DeclaredCurve {
  /** "force": the part's own force against the stroke (N, positive resists the stroke); "effective-area": mm². */
  readonly quantity: "force" | "effective-area";
  readonly direction: "loading" | "unloading";
  readonly monotone: "nondecreasing" | "nonincreasing";
  readonly points: readonly DeclaredPoint[];
  readonly source: string;
}
export interface DeclaredCurveRecord {
  readonly id: string;
  readonly part: string;
  /** Which way the measured curves were run: loading only, or loading and unloading. */
  readonly loadingDirection: CitedValue<"loading" | "loading-and-unloading">;
  /** Conditioning before the measured cycle (Mullins softening removed or not). */
  readonly history: CitedValue<string>;
  /** Hold time per point, s (creep and relaxation run on longer holds). */
  readonly dwell: CitedValue<number>;
  /** Temperature range the curves hold over, °C. */
  readonly temperature: Cited;
  /** Fluids the part was soaked in before measuring (swell). */
  readonly fluids: CitedValue<readonly string[]>;
  readonly interpolation: CitedValue<"monotone-enclosure">;
  /** Stroke domain the curves cover, mm. */
  readonly domain: Cited;
  readonly curves: readonly DeclaredCurve[];
}

/** A defeater, in flex.ts's form: a declared limit that may stop holding in a way the kernel can't detect. */
export interface DeclaredDefeater { readonly id: string; readonly statement: string }
const def = (id: string, statement: string): DeclaredDefeater => ({ id, statement });
export const DECLARED_DEFEATERS: readonly DeclaredDefeater[] = [
  def("hysteresis-mullins", "the part has had the conditioning the record declares (first-cycle Mullins softening removed), and loading and unloading are read on their own curves"),
  def("creep-relaxation", "no load is held longer than the record's dwell: an elastomer creeps under held force and relaxes under held stroke"),
  def("fluid-swell", "the part sees only the fluids it was measured in: swell changes thickness, stiffness and effective area"),
  def("temperature", "the part stays inside the record's temperature range: stiffness and damping change steeply across it"),
  def("age", "the part is within the age and storage the record holds for: ozone, heat and set stiffen or crack an elastomer"),
];

/** Why a record can't be used, or null. Every field is required and cited; no defaults. */
export function recordProblem(r: DeclaredCurveRecord | undefined): string | null {
  if (!r) return "no declared-curve record";
  const band = (b: unknown) => Array.isArray(b) && b.length === 2 && Number.isFinite(b[0]) && Number.isFinite(b[1]) && b[0] <= b[1];
  if (!r.loadingDirection?.source || !(r.loadingDirection.value === "loading" || r.loadingDirection.value === "loading-and-unloading")) return "loading direction not declared";
  if (!r.history?.source || !r.history.value) return "conditioning history not declared";
  if (!r.dwell?.source || !(Number.isFinite(r.dwell.value) && r.dwell.value >= 0)) return "dwell not declared";
  if (!r.temperature?.source || !band(r.temperature.band)) return "temperature range not declared";
  if (!r.fluids?.source || !Array.isArray(r.fluids.value)) return "measured fluids not declared";
  if (r.interpolation?.value !== "monotone-enclosure" || !r.interpolation.source) return "interpolation rule must be the declared monotone enclosure";
  if (!r.domain?.source || !band(r.domain.band)) return "valid domain not declared";
  if (!Array.isArray(r.curves) || r.curves.length === 0) return "no curves";
  for (const c of r.curves) {
    if (!c.source) return `a ${c.quantity} curve has no source`;
    if (c.direction === "unloading" && r.loadingDirection.value === "loading") return "an unloading curve in a record declared loading-only";
    if (!curveOver(c.points, c.monotone, [c.points[0]?.x ?? NaN, c.points[0]?.x ?? NaN])) return `a ${c.quantity} curve is not monotone ${c.monotone} on increasing stroke`;
    if (!(c.points[0]!.x <= r.domain.band[0] && c.points[c.points.length - 1]!.x >= r.domain.band[1])) return `a ${c.quantity} curve does not span the declared domain`;
  }
  return null;
}

/** The enclosure of every curve of a quantity (both directions unless one is asked for) over a stroke cell; null when
 *  any would extrapolate. */
export function curveEnclosure(r: DeclaredCurveRecord, quantity: DeclaredCurve["quantity"], s: Band, direction?: DeclaredCurve["direction"]): Band | null {
  if (!(s[0] >= r.domain.band[0] && s[1] <= r.domain.band[1])) return null;
  let y: [number, number] | null = null;
  for (const c of r.curves) {
    if (c.quantity !== quantity || (direction && c.direction !== direction)) continue;
    const e = curveOver(c.points, c.monotone, s);
    if (!e) return null;
    y = y ? [Math.min(y[0], e[0]), Math.max(y[1], e[1])] : [e[0], e[1]];
  }
  return y;
}

export type DeclaredRowId = "declared-domain" | "declared-temperature" | "declared-fluid" | "return-home";
export interface DeclaredRow { readonly id: DeclaredRowId; readonly status: RowStatus; readonly label: typeof COVERED_ON_DECLARED_DATA; readonly why: string }
export interface DeclaredUse {
  /** The stroke the answer needs, mm. */
  readonly travel: Band;
  /** The operating temperature band, °C. */
  readonly temperature: Band;
  readonly fluid: string;
  /** When asked: the return force at rest (spring preload band, N) must beat the part's own unloading force. */
  readonly returnHome?: { readonly restForce: Band; readonly cells: readonly Band[] };
}
/** The declared rows: domain, temperature, fluid, and (when asked) return-home. Outside the record: not_proven, never
 *  short (the record cannot witness a failure it did not measure). */
export function declaredRows(r: DeclaredCurveRecord, use: DeclaredUse): DeclaredRow[] {
  const row = (id: DeclaredRowId, ok: boolean, why: string): DeclaredRow => ({ id, status: ok ? "met" : "not_proven", label: COVERED_ON_DECLARED_DATA, why });
  const out: DeclaredRow[] = [
    row("declared-domain", use.travel[0] >= r.domain.band[0] && use.travel[1] <= r.domain.band[1], `travel ${use.travel[0]}–${use.travel[1]} mm against the measured domain ${r.domain.band[0]}–${r.domain.band[1]} mm (${r.domain.source}); outside it nothing is extrapolated`),
    row("declared-temperature", use.temperature[0] >= r.temperature.band[0] && use.temperature[1] <= r.temperature.band[1], `operating ${use.temperature[0]}–${use.temperature[1]} °C against the record's ${r.temperature.band[0]}–${r.temperature.band[1]} °C (${r.temperature.source})`),
    row("declared-fluid", r.fluids.value.includes(use.fluid), `the part sees ${use.fluid}; measured in ${r.fluids.value.join(", ") || "nothing"} (${r.fluids.source})`),
  ];
  if (use.returnHome) {
    if (r.loadingDirection.value === "loading") out.push(row("return-home", false, "the record is loading-only: unloading was never measured, so return home is not covered"));
    else {
      let ok = true, why = "the spring's rest force beats the part's measured unloading force at every cell";
      for (const s of use.returnHome.cells) {
        const f = curveEnclosure(r, "force", s, "unloading");
        if (!f) { ok = false; why = `no unloading curve covers ${s[0]}–${s[1]} mm`; break; }
        if (!(use.returnHome.restForce[0] + f[0] > 0)) { ok = false; why = `at ${s[0]}–${s[1]} mm the unloading force may hold the stem against the spring`; break; }
      }
      out.push(row("return-home", ok, why));
    }
  }
  return out;
}
