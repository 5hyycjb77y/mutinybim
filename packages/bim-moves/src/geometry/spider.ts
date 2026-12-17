// SPDX-License-Identifier: Apache-2.0
/**
 * The elastomeric spider (jaw) shaft coupling (census row M349: R, FLEX), round 20, on DECLARED DATA (class C).
 * elastic-soft-witness.ts re-derives every row with zero imports.
 *
 * Why declared data. The spider is a moulded elastomer star squeezed between two hubs' jaws. Its torsional stiffness
 * is progressive, rate- and temperature-dependent, hysteretic, and it creeps: no closed form or validated model is
 * honest for it. The answer reads a cited measured torque–wind-up band instead (declared-curve.ts's rules: every field
 * cited, loading and unloading on their own curves, monotone enclosure between points, nothing extrapolated outside
 * the measured domain or temperature range, the defeaters listed), and every row is labelled "covered on declared
 * data", never physics.
 *
 * Inversion on a monotone band. Each curve is torque T(φ) nondecreasing in wind-up φ (degrees), given at points
 * (x_j, [lo_j, hi_j]) from x_0 = 0. For a torque band [T_lo, T_hi]: T(φ) ≤ hi_j for φ ≤ x_j, so hi_j ≤ T_lo gives
 * φ ≥ x_j; T(φ) ≥ lo_j for φ ≥ x_j, so lo_j ≥ T_hi gives φ ≤ x_j. The wind-up is enclosed by the largest such x_j
 * below and the smallest above; when no measured point carries T_hi, the wind-up is beyond the record (no upper end).
 * Over loading and unloading curves the enclosure is their hull (a part may sit on either branch).
 *
 * Rows.
 *  declared-temperature, declared-fluid  the operating band and fluid against the record's (not proven outside).
 *  misalignment     the operating angular, parallel and axial misalignment within the record's tested limits (the low
 *                   end of each cited band); outside them nothing is extrapolated: not proven, never short.
 *  windup-band      the wind-up at the rated torque band ≤ the declared allowance: met on φ_hi ≤ allowance, short on
 *                   φ_lo > allowance (witnessed inside the measured domain), else not proven.
 *  jaws-clear       at the maximum torque the hub jaws keep clear of metal-to-metal contact: clearance = metal angle −
 *                   wind-up > 0 (met on φ_hi < metal_lo); short when φ_lo ≥ metal_hi: the record itself shows the
 *                   spider cannot carry the torque before the jaws meet (witnessed contact); else not proven.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import type { Band, Cited, RowStatus } from "./elastic-types";
import { COVERED_ON_DECLARED_DATA, DECLARED_DEFEATERS, type CitedValue, type DeclaredDefeater } from "./declared-curve";

export const SPIDER_SCHEMA = "mutiny.spider/1" as const;

export interface SpiderCurve {
  readonly direction: "loading" | "unloading";
  /** x: wind-up, degrees; y: torque band, N·m. Nondecreasing in both ends, x strictly increasing from 0. */
  readonly points: readonly { readonly x: number; readonly y: Band }[];
  readonly source: string;
}
export interface SpiderRecord {
  readonly id: string;
  readonly part: string;
  readonly loadingDirection: CitedValue<"loading" | "loading-and-unloading">;
  readonly history: CitedValue<string>;
  readonly dwell: CitedValue<number>;
  /** °C. */
  readonly temperature: Cited;
  readonly fluids: CitedValue<readonly string[]>;
  readonly interpolation: CitedValue<"monotone-enclosure">;
  /** Wind-up the curves were measured over, degrees. */
  readonly domain: Cited;
  readonly curves: readonly SpiderCurve[];
  /** The record's tested misalignment limits: angular (deg), parallel (mm), axial (mm). */
  readonly misalignment: { readonly angularDeg: Cited; readonly parallel: Cited; readonly axial: Cited };
  /** The wind-up at which the hubs' jaws meet metal-to-metal (geometry of the jaw gap), degrees. */
  readonly jaws: { readonly metalDeg: Cited };
}
export interface SpiderUse {
  /** N·m. */
  readonly torque: { readonly rated: Band; readonly max: Band };
  readonly windupAllowDeg: number;
  readonly misalignment: { readonly angularDeg: number; readonly parallel: number; readonly axial: number };
  readonly temperature: Band;
  readonly fluid: string;
}
export type SpiderRowId = "declared-temperature" | "declared-fluid" | "misalignment" | "windup-band" | "jaws-clear";
export interface SpiderRow {
  readonly id: SpiderRowId;
  readonly status: RowStatus;
  readonly value: Band | null;
  readonly limit: number | null;
  /** windup-band: wind-up ≤ allowance; jaws-clear: clearance > 0 (strictly); the declared rows: within. */
  readonly relation: "≤" | ">" | "within";
  readonly unit: "deg" | "°C" | "";
  readonly label: typeof COVERED_ON_DECLARED_DATA;
  readonly why: string;
}
export interface SpiderWitness {
  readonly schema: typeof SPIDER_SCHEMA;
  readonly record: SpiderRecord;
  readonly use: SpiderUse;
  readonly defeaters: readonly DeclaredDefeater[];
  readonly problem: string | null;
  /** The wind-up enclosures (deg) at the rated and maximum torque; hi null beyond the record. */
  readonly windup: { readonly rated: readonly [number, number | null]; readonly max: readonly [number, number | null] } | null;
  readonly rows: readonly SpiderRow[];
  readonly digest: string;
}
export interface SpiderAnswer { readonly kind: "spider"; readonly rows: readonly SpiderRow[]; readonly witness: SpiderWitness }

const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const band = (x: unknown): x is Band => Array.isArray(x) && x.length === 2 && fin(x[0]) && fin(x[1]) && x[0] <= x[1];
const cited = (c: unknown): c is Cited => !!c && typeof c === "object" && band((c as Cited).band) && typeof (c as Cited).source === "string" && (c as Cited).source.length > 0;
const cv = (c: CitedValue<unknown> | undefined) => !!c && typeof c.source === "string" && c.source.length > 0;

/** Why a record or use can't be read, or null. Every field cited; nothing defaulted. */
export function spiderProblem(r: SpiderRecord, u: SpiderUse): string | null {
  if (!r || typeof r.id !== "string") return "no record";
  if (!cv(r.loadingDirection) || !(r.loadingDirection.value === "loading" || r.loadingDirection.value === "loading-and-unloading")) return "loading direction not declared";
  if (!cv(r.history) || !r.history.value) return "conditioning history not declared";
  if (!cv(r.dwell) || !(fin(r.dwell.value) && r.dwell.value >= 0)) return "dwell not declared";
  if (!cited(r.temperature)) return "temperature range not declared";
  if (!cv(r.fluids) || !Array.isArray(r.fluids.value)) return "measured fluids not declared";
  if (r.interpolation?.value !== "monotone-enclosure" || !cv(r.interpolation)) return "interpolation rule must be the declared monotone enclosure";
  if (!cited(r.domain) || r.domain.band[0] !== 0) return "the wind-up domain must be cited and start at 0";
  if (!Array.isArray(r.curves) || !r.curves.some((c) => c?.direction === "loading")) return "no loading curve";
  for (const c of r.curves) {
    if (!c.source) return "a curve has no source";
    if (c.direction === "unloading" && r.loadingDirection.value === "loading") return "an unloading curve in a record declared loading-only";
    const p = c.points;
    if (!Array.isArray(p) || p.length < 2 || p[0]?.x !== 0) return "a curve needs at least two points from zero wind-up";
    for (let i = 0; i < p.length; i++) {
      if (!fin(p[i]!.x) || !band(p[i]!.y) || !(p[i]!.y[0] >= 0)) return "curve points are finite, torque bands ≥ 0";
      if (i > 0 && !(p[i]!.x > p[i - 1]!.x && p[i]!.y[0] >= p[i - 1]!.y[0] && p[i]!.y[1] >= p[i - 1]!.y[1])) return "a curve is not monotone nondecreasing on increasing wind-up";
    }
    if (!(p[p.length - 1]!.x >= r.domain.band[1])) return "a curve does not span the declared domain";
  }
  const m = r.misalignment;
  if (!m || !cited(m.angularDeg) || !cited(m.parallel) || !cited(m.axial)) return "misalignment limits not declared";
  if (!r.jaws || !cited(r.jaws.metalDeg) || !(r.jaws.metalDeg.band[0] > 0)) return "the jaws' metal-contact wind-up not declared";
  if (!u || !band(u.torque?.rated) || !band(u.torque?.max) || !(u.torque.rated[0] >= 0)) return "use: torque bands (N·m, ≥ 0) required";
  if (!(fin(u.windupAllowDeg) && u.windupAllowDeg > 0)) return "use: a wind-up allowance > 0 is required";
  if (!u.misalignment || ![u.misalignment.angularDeg, u.misalignment.parallel, u.misalignment.axial].every((x) => fin(x) && x >= 0)) return "use: misalignment (≥ 0) required";
  if (!band(u.temperature) || typeof u.fluid !== "string") return "use: temperature band and fluid required";
  return null;
}

/** The wind-up enclosure (deg) for a torque band on one curve: [lo, hi], hi null beyond the measured points. */
export function windupOn(c: SpiderCurve, T: Band): [number, number | null] {
  let lo = 0, hi: number | null = null;
  for (const p of c.points) {
    if (p.y[1] <= T[0]) lo = Math.max(lo, p.x);
    if (hi === null && p.y[0] >= T[1]) hi = p.x;
  }
  return [lo, hi];
}
/** The hull over every curve (a part may sit on the loading or the unloading branch). */
export function windup(r: SpiderRecord, T: Band): [number, number | null] {
  let lo = Infinity, hi: number | null = -Infinity;
  for (const c of r.curves) {
    const [a, b] = windupOn(c, T);
    lo = Math.min(lo, a);
    hi = hi === null || b === null ? null : Math.max(hi, b);
  }
  return [lo, hi];
}

const fmt = (x: number) => Number(x.toPrecision(5)).toString();
export const spiderSha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
const row = (id: SpiderRowId, status: RowStatus, value: Band | null, limit: number | null, relation: SpiderRow["relation"], unit: SpiderRow["unit"], why: string): SpiderRow =>
  ({ id, status, value, limit, relation, unit, label: COVERED_ON_DECLARED_DATA, why });

/** The answer on declared data. Never throws: a bad record is a refusal with every row not proven. */
export function checkSpider(r: SpiderRecord, u: SpiderUse): SpiderAnswer {
  const problem = spiderProblem(r, u);
  const ids: [SpiderRowId, SpiderRow["relation"], SpiderRow["unit"]][] = [["declared-temperature", "within", "°C"], ["declared-fluid", "within", ""], ["misalignment", "within", ""], ["windup-band", "≤", "deg"], ["jaws-clear", ">", "deg"]];
  if (problem) {
    const rows = ids.map(([id, rel, unit]) => row(id, "not_proven", null, null, rel, unit, `refused: ${problem}`));
    const body = { schema: SPIDER_SCHEMA, record: r, use: u, defeaters: DECLARED_DEFEATERS, problem, windup: null, rows };
    return { kind: "spider", rows, witness: { ...body, digest: spiderSha(body) } };
  }
  const t = u.temperature, rt = r.temperature.band;
  const tIn = t[0] >= rt[0] && t[1] <= rt[1];
  const fIn = r.fluids.value.includes(u.fluid);
  const m = r.misalignment, um = u.misalignment;
  const over = [["angular", um.angularDeg, m.angularDeg, "°"], ["parallel", um.parallel, m.parallel, " mm"], ["axial", um.axial, m.axial, " mm"]] as const;
  const outside = over.filter(([, x, lim]) => !(x <= lim.band[0]));
  const rated = windup(r, u.torque.rated), max = windup(r, u.torque.max);
  const A = u.windupAllowDeg, metal = r.jaws.metalDeg.band;
  const wStatus: RowStatus = rated[1] !== null && rated[1] <= A ? "met" : rated[0] > A ? "short" : "not_proven";
  const wWhy = rated[1] === null
    ? `the rated torque ${fmt(u.torque.rated[1])} N·m is beyond every measured point's low end: the wind-up there is outside the record (at least ${fmt(rated[0])}°)`
    : `${wStatus === "met" ? "met" : wStatus === "short" ? "short" : "not proven"}: at ${fmt(u.torque.rated[0])}–${fmt(u.torque.rated[1])} N·m the spider winds up ${fmt(rated[0])}–${fmt(rated[1])}° on the measured bands (loading and unloading), against ${A}°`;
  const jStatus: RowStatus = max[1] !== null && max[1] < metal[0] ? "met" : max[0] >= metal[1] ? "short" : "not_proven";
  const clear: Band | null = max[1] === null ? null : [metal[0] - max[1], metal[1] - max[0]];
  const jWhy = jStatus === "met"
    ? `met: at ${fmt(u.torque.max[1])} N·m the wind-up is at most ${fmt(max[1]!)}°, clear of the jaws' metal contact at ${fmt(metal[0])}° (${r.jaws.metalDeg.source})`
    : jStatus === "short"
      ? `short, witnessed contact: on the record the spider carries less than ${fmt(u.torque.max[0])} N·m before ${fmt(max[0])}° of wind-up, at or past the jaws' metal contact (${fmt(metal[1])}°): the jaws meet metal-to-metal (clearance at most ${fmt(metal[1] - max[0])}°)`
      : max[1] === null ? `not proven: ${fmt(u.torque.max[1])} N·m is past what the record measured (wind-up at least ${fmt(max[0])}°, metal contact at ${fmt(metal[0])}–${fmt(metal[1])}°); nothing is extrapolated`
        : `not proven: the wind-up at ${fmt(u.torque.max[1])} N·m lies in ${fmt(max[0])}–${fmt(max[1])}°, straddling the metal contact at ${fmt(metal[0])}–${fmt(metal[1])}°`;
  const rows: SpiderRow[] = [
    row("declared-temperature", tIn ? "met" : "not_proven", [t[0], t[1]], null, "within", "°C", `operating ${t[0]}–${t[1]} °C against the record's ${rt[0]}–${rt[1]} °C (${r.temperature.source})`),
    row("declared-fluid", fIn ? "met" : "not_proven", null, null, "within", "", `the spider sees ${u.fluid}; measured in ${r.fluids.value.join(", ") || "nothing"} (${r.fluids.source})`),
    row("misalignment", outside.length ? "not_proven" : "met", null, null, "within", "", outside.length
      ? `outside the tested misalignment (${outside.map(([n, x, lim]) => `${n} ${x}${over.find((o) => o[0] === n)![3]} past ${lim.band[0]}`).join("; ")}): nothing is extrapolated`
      : `angular ${um.angularDeg}° ≤ ${m.angularDeg.band[0]}°, parallel ${um.parallel} ≤ ${m.parallel.band[0]} mm, axial ${um.axial} ≤ ${m.axial.band[0]} mm (${m.angularDeg.source})`),
    row("windup-band", wStatus, rated[1] === null ? null : [rated[0], rated[1]], A, "≤", "deg", wWhy),
    row("jaws-clear", jStatus, clear, 0, ">", "deg", jWhy),
  ];
  const body = { schema: SPIDER_SCHEMA, record: r, use: u, defeaters: DECLARED_DEFEATERS, problem: null, windup: { rated, max }, rows };
  return { kind: "spider", rows, witness: { ...body, digest: spiderSha(body) } };
}

// ---------------------------------------------------------------- the declared record (SYNTHETIC numbers)
const syn = (lo: number, hi: number, what: string): Cited => ({ band: [lo, hi], source: `SYNTHETIC (${what}); not a product's data` });
const synV = <T>(value: T, what: string): CitedValue<T> => ({ value, source: `SYNTHETIC (${what})` });
/** A progressive spider, T ≈ 0.9·φ^1.6 N·m: loading points every 0.5° with a ±6 % band, unloading 8 % lower. */
function curve(direction: "loading" | "unloading", k: number): SpiderCurve {
  const points = [];
  for (let i = 0; i <= 16; i++) {
    const x = i / 2, T = k * 0.9 * x ** 1.6;
    points.push({ x, y: [Math.floor(T * 0.94 * 100) / 100, Math.ceil(T * 1.06 * 100) / 100] as Band });
  }
  return { direction, points, source: `SYNTHETIC ${direction} curve, 3rd cycle at 1°/s, 23 °C` };
}
export const SPIDER_RECORD: SpiderRecord = {
  id: "m349-spider", part: "98 Shore A polyurethane spider, size 24 jaw coupling (SYNTHETIC)",
  loadingDirection: synV("loading-and-unloading", "both directions measured"),
  history: synV("two conditioning cycles to 8° before the measured third", "Mullins softening removed"),
  dwell: synV(1, "1 s hold per point"),
  temperature: syn(-20, 80, "measured at −20, 23 and 80 °C; band covers all three"),
  fluids: synV(["air", "mineral oil mist"], "soak 168 h"),
  interpolation: synV("monotone-enclosure", "the record's rule"),
  domain: syn(0, 8, "wind-up measured 0–8°"),
  curves: [curve("loading", 1), curve("unloading", 0.92)],
  misalignment: { angularDeg: syn(1, 1, "tested angular misalignment"), parallel: syn(0.2, 0.2, "tested parallel offset"), axial: syn(1.5, 1.5, "tested axial float") },
  jaws: { metalDeg: syn(7.2, 7.6, "jaw gap less the spider leg's solid height, over the hub radius") },
};
export const SPIDER_USE: SpiderUse = {
  torque: { rated: [5, 6], max: [11, 12] }, windupAllowDeg: 5,
  misalignment: { angularDeg: 0.5, parallel: 0.1, axial: 1 }, temperature: [10, 40], fluid: "air",
};
