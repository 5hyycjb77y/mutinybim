// SPDX-License-Identifier: Apache-2.0
/**
 * Elastic pumps (round 20): three pumps whose moving seal is a squeezed elastomer. Each answer says whether the seal
 * (or the occlusion) holds, the volume per cycle, the material and fatigue rows, and whether the pump keeps running.
 *
 *  - M218, the rotating-roller peristaltic hose pump: rollers squeeze a hose shut against a track.
 *  - M219, the air-operated double-diaphragm (AODD) pump: two diaphragms on one shaft, an air spool shifting at the ends.
 *  - M222, the progressing-cavity pump: a rigid single-lobe helical rotor in a two-lobe elastomer stator, interference fit.
 *
 * Honesty first. Every elastomer here is viscoelastic and history-dependent, so its behaviour is a DECLARED record
 * (declared-curve.ts's class C: cited bands, monotone enclosure between points, never extrapolated, defeaters listed),
 * and every answer is labelled "covered on declared data", never physics. What is physics here is geometry: the gap a
 * roller leaves, the fold a flattened hose must make, the stadium a progressing-cavity rotor sweeps, the stroke an AODD
 * shaft travels. A hose wall offered as a thin elastic ring is refused: a ring flattened to occlusion folds to a radius
 * of half its wall, so its fold strain is at least 1 − w/(bore + w), orders past any linear-elastic limit
 * (model-out-of-range, with the figure). That refusal is the physics answer, and it is why hoses are rubber.
 *
 * Bands mean two different things, and the rows keep them apart:
 *  - ADMISSIBLE (every value occurs): the as-made hose wall, the as-made rotor and stator sizes. A row that must hold
 *    "for every admissible part" is met only at the worst one, and its witness for a failure is ONE named specimen.
 *  - UNCERTAIN (one true value, unknown): gaps, wear, over-compression needs, compression set, pressures, ratings.
 *    Met needs the worst end; short needs the best end.
 *
 * Relations are exact and shown as such: occlusion closed gap ≤ 0; squeeze ≤ its rating; roller load ≤ its rating;
 * volume ≥ the demand; Miner's damage < the declared critical sum (failure is predicted AT the sum); the AODD net drive
 * > 0 in every stroke cell; the stator's residual interference > the declared minimum; strain ≤ its rating.
 * Each row also carries `scope`, the population an extreme was taken over ("every admissible wall", "one specimen").
 *
 * Fatigue is a declared strain-life (or stroke-life) point measured to failure, with Miner's sum declared. Histories are
 * signed and rainflow-counted (elastic-rows' ASTM E1049 counting on interval samples): a hose point is squeezed once per
 * roller pass, n_r cycles per turn; a stator point on a flat is passed twice per rotor turn; a diaphragm flexes once per
 * pump cycle. A cycle within the rated range costs at most 1/N (a monotone strain-life curve); a cycle proven past it
 * costs at least 1/N. Elastomer cracks grow in tension, so a hose is charged its TENSILE strain range; a stator lining
 * is rated in compression by its own record. Where a proof stops, the rows past it are not proven, with value null:
 * unknown, never a placeholder number.
 *
 * Every answer carries a witness; elastic-pumps-witness.ts, which imports nothing, re-derives every number and status.
 * Arithmetic: outward-rounded intervals (interval.ts). Units: mm, N, MPa, mL (= 1000 mm³), hours, revolutions.
 */
import { COVERED_ON_DECLARED_DATA, DECLARED_DEFEATERS, curveEnclosure, recordProblem, type DeclaredCurveRecord } from "./declared-curve";
import { materialProblem, maxTurns, provenTurns } from "./elastic-rows";
import type { Band, Cited, ElasticMaterial, RowStatus } from "./elastic-types";
import { add, mul, pt, recip, scale, sqr, sub, PI_I, ONE, type I } from "./interval";
import { curveOver } from "./diaphragm-witness";
import { pumpSha } from "./elastic-pumps-witness";

export const PUMP_SCHEMA = "mutiny.elastic-pumps/1" as const;
export type PumpKind = "peristaltic" | "aodd" | "progressing-cavity";

/** A declared number with its source (no defaults: undeclared is a refusal). */
export interface DeclaredNumber { readonly value: number; readonly source: string }
/** A strain-life (or stroke-life) point measured to failure, and Miner's critical sum, both declared. */
export interface DeclaredLife {
  readonly measure: "tensile-strain-range" | "compressive-strain-range" | "stroke-range";
  /** The range the specimens were cycled through: strain (dimensionless) or stroke (mm). */
  readonly range: Cited;
  /** Cycles to failure at that range. */
  readonly cycles: number;
  /** How it was measured (specimens, R ratio, frequency, temperature). */
  readonly basis: string;
  readonly miner: DeclaredNumber;
}
export type Relation = "le" | "lt" | "ge" | "gt" | "within";
export type PumpRowId =
  | "occlusion" | "squeeze-within-rating" | "roller-load" | "fold-fatigue"
  | "stroke-completes" | "diaphragm-life"
  | "seal-holds" | "stator-strain" | "stage-pressure" | "stator-life"
  | "displacement" | "declared-domain" | "declared-temperature" | "declared-fluid" | "keeps-running";
export interface PumpRow {
  readonly id: PumpRowId;
  readonly status: RowStatus;
  /** The enclosure the row was judged on, or null: unknown (refused, or past where the proof stopped). */
  readonly value: Band | null;
  /** True when only the lower end of `value` is proven (the upper end is unbounded): "at least". */
  readonly lowerOnly?: true;
  readonly limit: number | null;
  readonly unit: string;
  readonly relation: Relation;
  /** The population the value's extreme was taken over. */
  readonly scope: string;
  readonly why: string;
}
export type PumpStop = "complete" | "short" | "refused" | "model-out-of-range" | "outside-declared-data" | "life-limit" | "undecided";
export interface PumpAssume { readonly id: string; readonly statement: string }
export interface PumpWitness {
  readonly schema: typeof PUMP_SCHEMA;
  readonly kind: PumpKind;
  readonly fixture: unknown;
  readonly label: typeof COVERED_ON_DECLARED_DATA | "physics";
  readonly defeaters: readonly string[];
  readonly assumes: readonly PumpAssume[];
  readonly problem: string | null;
  readonly claims: Record<string, unknown> | null;
  readonly rows: readonly PumpRow[];
  /** What was asked (turns, stroke mm, or hours) and the prefix of it every row holds over, or null: an EMPTY prefix. */
  readonly requested: Band;
  readonly verified: Band | null;
  readonly verdict: "clear" | "blocked" | "not_proven";
  readonly stop: PumpStop;
  readonly fixtureDigest: string;
  readonly digest: string;
}
export interface PumpAnswer {
  readonly witness: PumpWitness;
  readonly verdict: PumpWitness["verdict"];
  readonly stop: PumpStop;
  readonly requested: Band;
  readonly verified: Band | null;
  readonly rows: readonly PumpRow[];
  readonly ms: number;
}

/** Pump-specific defeaters, beside declared-curve.ts's five. */
export const PUMP_DEFEATERS: readonly { readonly id: string; readonly statement: string }[] = [
  { id: "abrasion-wear", statement: "wear stays inside the declared wear band: abrasive slurries thin a hose and a stator faster than any record says" },
  { id: "slip-at-pressure", statement: "displacement is the geometric sweep: slip past the seal at pressure, and hose refill lag at speed, are not counted" },
  { id: "heat-build-up", statement: "hysteresis heats the elastomer at speed; the records hold only at their declared temperature range, which the pump's own heating may leave" },
];
const DEFEATER_IDS = [...DECLARED_DEFEATERS.map((d) => d.id), ...PUMP_DEFEATERS.map((d) => d.id)];

// ---------------------------------------------------------------- small helpers
const isBand = (x: unknown): x is Band => Array.isArray(x) && x.length === 2 && typeof x[0] === "number" && typeof x[1] === "number" && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[0] <= x[1];
const citedOk = (c: Cited | undefined, positive = false) => !!c && isBand(c.band) && typeof c.source === "string" && c.source.length > 0 && (!positive || c.band[0] > 0);
const numOk = (d: DeclaredNumber | undefined) => !!d && typeof d.value === "number" && Number.isFinite(d.value) && typeof d.source === "string" && d.source.length > 0;
const posBand = (b: unknown): b is Band => isBand(b) && b[0] > 0;
const div = (a: I, b: I): I => mul(a, recip(b));
const ML: I = [1e-3 * (1 - 2 ** -50), 1e-3 * (1 + 2 ** -50)];
const toMl = (v: I): I => mul(v, ML);
const B = (x: I): Band => [x[0], x[1]];
/** Grade by relation: met / short / not_proven. "le": met v ≤ a0, short v > a1. "lt": met v < a0, short v ≥ a1.
 *  "ge": met v ≥ a1, short v < a0. "gt": met v > a1, short v ≤ a0. (a is the limit band; uncertain ends.) */
export function gradeRel(v: I, a: I, rel: Exclude<Relation, "within">): RowStatus {
  if (rel === "le") return v[1] <= a[0] ? "met" : v[0] > a[1] ? "short" : "not_proven";
  if (rel === "lt") return v[1] < a[0] ? "met" : v[0] >= a[1] ? "short" : "not_proven";
  if (rel === "ge") return v[0] >= a[1] ? "met" : v[1] < a[0] ? "short" : "not_proven";
  return v[0] > a[1] ? "met" : v[1] <= a[0] ? "short" : "not_proven";
}
/** The limit a reader can rely on for met: a0 for le/lt, a1 for ge/gt. */
const limitOf = (a: I, rel: Exclude<Relation, "within">) => (rel === "le" || rel === "lt" ? a[0] : a[1]);
const unknownRow = (id: PumpRowId, unit: string, relation: Relation, scope: string, why: string): PumpRow => ({ id, status: "not_proven", value: null, limit: null, unit, relation, scope, why });
const withinRow = (id: PumpRowId, ok: boolean, why: string): PumpRow => ({ id, status: ok ? "met" : "not_proven", value: null, limit: null, unit: "", relation: "within", scope: "the declared record", why });

function lifeProblem(l: DeclaredLife | undefined, measure: DeclaredLife["measure"]): string | null {
  if (!l) return "no declared life record";
  if (l.measure !== measure) return `the life record must be measured as ${measure}`;
  if (!citedOk(l.range, true)) return "the life record's range must be a cited band above 0";
  if (!(Number.isInteger(l.cycles) && l.cycles >= 1)) return "the life record's cycles to failure must be a whole number ≥ 1";
  if (!(typeof l.basis === "string" && l.basis.length > 0)) return "the life record must state how it was measured";
  if (!numOk(l.miner) || !(l.miner.value > 0 && l.miner.value <= 1)) return "Miner's critical sum must be declared with its source, in (0, 1]";
  return null;
}

/** The history count: proven and most turning points of one declared unit's samples, and the cycles charged (most/2). */
export interface HistoryCount { readonly samples: readonly Band[]; readonly provenTurns: number; readonly maxTurns: number; readonly cycles: number; readonly provenCycles: number }
function countHistory(samples: Band[]): HistoryCount {
  const p = provenTurns(samples), m = maxTurns(samples);
  return { samples, provenTurns: p, maxTurns: m, cycles: m / 2, provenCycles: Math.floor(p / 2) };
}
/** n rise-and-fall pulses from 0 to the range (one declared unit), the rest state [0, 0] between. */
const pulses = (n: number, top: I): Band[] => Array.from({ length: 2 * n }, (_, i) => (i % 2 ? B(top) : [0, 0] as Band));

/**
 * The life row (Miner against a declared strain-life point). `range` is the range at the governing point for every
 * admissible part (met), `spec` the same at the witness specimen (short). Units of use and cycles per unit are exact.
 * met: range ≤ the rated range (low end) and units·cycles/N < the sum. short: the specimen's range ≥ the rated range
 * (high end) and units·provenCycles/N ≥ the sum. The verified prefix of units: the most with damage < the sum.
 */
export interface LifeVerdict { readonly row: PumpRow; readonly unitsVerified: number | null }
function lifeRow(id: PumpRowId, life: DeclaredLife, range: I, spec: { readonly range: I; readonly at: string }, count: HistoryCount, units: number, unitName: string, scope: string): LifeVerdict {
  const N = life.cycles, S = life.miner.value, rated = life.range.band;
  const within = range[1] <= rated[0], past = spec.range[0] >= rated[1];
  const what = `${life.measure} ${range[0].toPrecision(4)}–${range[1].toPrecision(4)} per cycle against the rated ${rated[0]}–${rated[1]} at ${N} cycles (${life.range.source}); ${count.cycles} cycles per ${unitName} (rainflow: ${count.maxTurns} turning points at most, ${count.provenTurns} proven)`;
  if (within) {
    const D = mul(pt(units * count.cycles), recip(pt(N)));
    const most = Math.max(0, Math.ceil((S * N) / count.cycles) - 1);
    const v: Band = [0, D[1]];
    const status = gradeRel(v, [S, S], "lt");
    return { row: { id, status, value: v, limit: S, unit: "Miner sum", relation: "lt", scope, why: `${what}; Miner D ≤ ${D[1].toPrecision(4)} for ${units} ${unitName}s against the declared ${S} (${life.miner.source}); the record supports ${most} ${unitName}s` }, unitsVerified: Math.min(units, most) };
  }
  if (past && count.provenCycles > 0) {
    const D = mul(pt(units * count.provenCycles), recip(pt(N)));
    if (D[0] >= S) return { row: { id, status: "short", value: [D[0], D[0]], lowerOnly: true, limit: S, unit: "Miner sum", relation: "lt", scope: `one specimen: ${spec.at}`, why: `${what}; at ${spec.at} the range is ${spec.range[0].toPrecision(4)} or more, past the rated range, so each cycle costs at least 1/${N}: D ≥ ${D[0].toPrecision(4)} for ${units} ${unitName}s, reaching the declared ${S}` }, unitsVerified: null };
  }
  return { row: unknownRow(id, "Miner sum", "lt", scope, `${what}; the range is not proven inside the rating, nor proven past it at enough cycles: life unknown`), unitsVerified: null };
}

function verdictOf(rows: readonly PumpRow[]): PumpWitness["verdict"] {
  return rows.every((r) => r.status === "met") ? "clear" : rows.some((r) => r.status === "short") ? "blocked" : "not_proven";
}
function seal(body: Omit<PumpWitness, "fixtureDigest" | "digest" | "schema">): PumpWitness {
  const withFixture = { schema: PUMP_SCHEMA, ...body, fixtureDigest: pumpSha(body.fixture) };
  return { ...withFixture, digest: pumpSha(withFixture) };
}
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
function answer(w: PumpWitness, t0: number): PumpAnswer {
  return { witness: w, verdict: w.verdict, stop: w.stop, requested: w.requested, verified: w.verified, rows: w.rows, ms: now() - t0 };
}
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
/** A refusal: every row not proven with value null; nothing claimed. */
function refusal(kind: PumpKind, fixture: unknown, label: PumpWitness["label"], assumes: readonly PumpAssume[], ids: readonly PumpRowId[], requested: Band, problem: string, t0: number): PumpAnswer {
  const rows = ids.map((id) => unknownRow(id, "", "within", "nothing: refused", `refused: ${problem}`));
  return answer(seal({ kind, fixture: clone(fixture), label, defeaters: DEFEATER_IDS, assumes, problem, claims: null, rows, requested, verified: null, verdict: "not_proven", stop: "refused" }), t0);
}

// ================================================================ M218 peristaltic hose pump
export const PERISTALTIC_ASSUMES: readonly PumpAssume[] = [
  { id: "peri-rigid-rollers", statement: "Rollers, rotor and track are rigid and position-controlled: the gap a roller leaves is track radius − (orbit radius + roller radius), each a declared band." },
  { id: "peri-occlusion-geometry", statement: "A hose occludes when the gap is at most twice its wall less the declared over-compression the hose needs to close its fold channels: closed gap g − 2w(1 − c) ≤ 0." },
  { id: "peri-wear-outside", statement: "Wear thins the wall from the outside (roller side); the bore is unchanged." },
  { id: "peri-fold-kinematics", statement: "Fold strain is kinematic: plane sections, an inextensible mid-surface, the wall through the fold at its unsqueezed thickness, the fold's inner radius a declared band; the flat flank's inner fibre stretches by w/bore." },
  { id: "peri-tensile-fatigue", statement: "Elastomer fatigue is charged on the tensile strain range (cracks grow in tension); compressive excursions are not charged, as the declared strain-life record was measured in tension." },
  { id: "peri-recovers-round", statement: "The hose recovers round between roller passes, so each pass is one full strain cycle from rest; refill lag at speed is not modelled." },
  { id: "peri-displacement", statement: "Volume per turn is the lumen area times the hose centreline's length per turn, less one declared contact footprint per roller (the rebound as a roller leaves); slip and backflow at pressure are not counted, and nothing is claimed when occlusion is not met." },
  { id: "peri-quasi-static", statement: "Quasi-static: the roller speed does not change the squeeze, the strain or the declared curves." },
];
export interface HoseRubber {
  readonly kind: "rubber";
  /** The hose's own force per roller (N) against squeeze ratio q = 1 − g/(2w), a declared curve (class C). */
  readonly record: DeclaredCurveRecord;
  /** Inner radius of the fold at occlusion, mm. */
  readonly foldRadius: Cited;
  /** Over-compression the hose needs to close its fold channels (min) and may take without damage (max), ratios. */
  readonly overCompression: { readonly min: Cited; readonly max: Cited };
  readonly life: DeclaredLife;
  readonly temperature: Band;
  readonly fluid: string;
}
/** A hose wall offered as a thin elastic ring (physics): refused at the linear-elastic gate, with the figure. */
export interface HoseRing { readonly kind: "ring"; readonly material: ElasticMaterial; readonly thinMax: DeclaredNumber }
export interface PeristalticFixture {
  readonly name: string;
  readonly rollers: number;
  /** Track (shoe) inner radius, roller-centre orbit radius, roller radius, contact footprint length per roller: mm. */
  readonly track: Band;
  readonly orbit: Band;
  readonly roller: Band;
  readonly footprint: Band;
  /** Bore (inner diameter), as-made wall (every value occurs), wear lost from the outside (one unknown value): mm. */
  readonly bore: Band;
  readonly wall: Band;
  readonly wear: Band;
  readonly hose: HoseRubber | HoseRing;
  /** Load rating per roller, N. */
  readonly rollerRating: Cited;
  /** Minimum delivery asked, mL per turn; requested life, turns. */
  readonly demand: number;
  readonly turns: number;
}
export const PERISTALTIC_ROWS: readonly PumpRowId[] = ["occlusion", "squeeze-within-rating", "roller-load", "displacement", "fold-fatigue", "declared-domain", "declared-temperature", "declared-fluid", "keeps-running"];

export function peristalticProblem(f: PeristalticFixture): string | null {
  if (!f || typeof f !== "object") return "no fixture";
  if (!(Number.isInteger(f.rollers) && f.rollers >= 2 && f.rollers <= 12)) return "rollers must be a whole number from 2 to 12";
  for (const k of ["track", "orbit", "roller", "footprint", "bore", "wall"] as const) if (!posBand(f[k])) return `${k} must be a band above 0`;
  if (!(isBand(f.wear) && f.wear[0] >= 0)) return "wear must be a band at or above 0";
  if (!(f.wall[0] - f.wear[1] > 0)) return "the worn wall must stay above 0";
  if (!(f.track[0] - f.orbit[1] - f.roller[1] > 0)) return "the track must clear the rollers: track > orbit + roller";
  if (!citedOk(f.rollerRating, true)) return "the roller load rating must be a cited band above 0";
  if (!(Number.isFinite(f.demand) && f.demand >= 0)) return "demand must be a number ≥ 0 (mL per turn)";
  if (!(Number.isInteger(f.turns) && f.turns >= 1)) return "turns must be a whole number ≥ 1";
  const h = f.hose;
  if (!h || (h.kind !== "rubber" && h.kind !== "ring")) return "the hose wall must be rubber (declared) or a ring (physics)";
  if (h.kind === "ring") {
    const mp = materialProblem(h.material);
    if (mp) return mp;
    if (!citedOk(h.material.reversibleLimit, true)) return "the ring's reversible limit must be declared";
    if (!numOk(h.thinMax) || !(h.thinMax.value > 0)) return "the thin-ring limit w/R must be declared";
    return null;
  }
  const rp = recordProblem(h.record);
  if (rp) return rp;
  if (!h.record.curves.some((c) => c.quantity === "force")) return "the hose record needs a force-per-roller curve";
  if (!(isBand(h.foldRadius?.band) && h.foldRadius.band[0] >= 0 && citedOk(h.foldRadius))) return "the fold's inner radius must be a cited band at or above 0";
  for (const k of ["min", "max"] as const) { const c = h.overCompression?.[k]; if (!citedOk(c) || !(c!.band[0] >= 0 && c!.band[1] < 1)) return `over-compression ${k} must be a cited band in [0, 1)`; }
  if (!isBand(h.temperature) || typeof h.fluid !== "string") return "the hose's operating temperature and fluid must be declared";
  return lifeProblem(h.life, "tensile-strain-range");
}

/** Fold outer-fibre strain: (r_f + w)(B + w/2) / ((r_f + w/2)(B + w)) − 1, written with u = 1/w once per factor. */
export function foldStrain(w: I, bore: I, rf: I): I {
  const u = recip(w), Bh = scale(0.5, bore);
  const a = add(ONE, recip(add(ONE, mul(scale(2, rf), u))));             // (r_f + w)/(r_f + w/2)
  const b = sub(ONE, recip(add(pt(2), mul(scale(2, Bh), u))));          // (B + w/2)/(B + w)
  return sub(mul(a, b), ONE);
}
/** Flank inner-fibre strain when the flank flattens: w/bore. */
export const flankStrain = (w: I, bore: I): I => div(w, bore);

export function provePeristaltic(f: PeristalticFixture): PumpAnswer {
  const t0 = now(), requested: Band = [0, Number.isInteger(f?.turns) ? f.turns : 0];
  const label = f?.hose?.kind === "ring" ? "physics" as const : COVERED_ON_DECLARED_DATA;
  const problem = peristalticProblem(f);
  if (problem) return refusal("peristaltic", f, label, PERISTALTIC_ASSUMES, PERISTALTIC_ROWS, requested, problem, t0);
  const g = sub(f.track, add(f.orbit, f.roller));
  const wAll = sub(f.wall, f.wear);
  const h = f.hose;
  if (h.kind === "ring") {
    // A ring flattened shut folds to a mid-surface radius ≤ w/2: fold strain ≥ (w/2)(2/w − 1/R_m) = 1 − w/(bore + w).
    const thin = div(wAll, scale(0.5, add(f.bore, wAll)));
    const epsLo = sub(ONE, div(wAll, add(f.bore, wAll)));
    const lin = div(h.material.reversibleLimit.band, h.material.E.band);
    const gate = thin[1] > h.thinMax.value ? `not-thin: w/R up to ${thin[1].toPrecision(4)} passes the declared ${h.thinMax.value} (${h.thinMax.source})`
      : epsLo[0] > lin[1] ? `linear-elastic: a ring flattened to occlusion folds to a mid-surface radius of at most w/2, so its fold strain is at least ${epsLo[0].toPrecision(4)}, past the linear-elastic limit ${lin[1].toPrecision(4)} (reversible limit / E)`
      : "ring-model-not-built: the fold strain is not proven past the linear limit, but no ring occlusion model is built";
    const rows = PERISTALTIC_ROWS.map((id) => unknownRow(id, "", "within", "nothing: model out of range", `model-out-of-range (${gate})`));
    const claims = { gap: B(g), wall: B(wAll), thin: B(thin), foldStrainAtLeast: B(epsLo), linearLimit: B(lin), gate: gate.split(":")[0]! };
    return answer(seal({ kind: "peristaltic", fixture: clone(f), label, defeaters: DEFEATER_IDS, assumes: PERISTALTIC_ASSUMES, problem: null, claims, rows, requested, verified: null, verdict: "not_proven", stop: "model-out-of-range" }), t0);
  }
  const c = h.overCompression.min.band, cmax = h.overCompression.max.band, wall0 = f.wall[0], wall1 = f.wall[1];
  // Occlusion: the thinnest as-made wall leaves the largest closed gap (it falls as w grows).
  const wThin = sub(pt(wall0), f.wear), closed = sub(g, scale(2, mul(wThin, sub(ONE, c))));
  const occStatus = gradeRel(closed, [0, 0], "le");
  const occ: PumpRow = { id: "occlusion", status: occStatus, value: B(closed), limit: 0, unit: "mm", relation: "le", scope: `every admissible wall: its worst is the thinnest as-made wall, ${wall0} mm, worn ${f.wear[0]}–${f.wear[1]} mm`,
    why: occStatus === "met" ? `closed gap g − 2w(1 − c) ≤ ${closed[1].toPrecision(4)} mm under every roller: the hose is shut for every admissible wall` : occStatus === "short" ? `leak-back: at the ${wall0} mm wall the gap stays open by at least ${closed[0].toPrecision(4)} mm under the roller (gap ${g[0].toPrecision(4)}–${g[1].toPrecision(4)} mm, over-compression needed ${c[0]}–${c[1]})` : `the closed gap ${closed[0].toPrecision(4)}–${closed[1].toPrecision(4)} mm straddles 0: not decided` };
  // Squeeze: the thickest as-made wall is squeezed most.
  const wThick = sub(pt(wall1), f.wear), q = sub(ONE, div(g, scale(2, wThick)));
  const sqStatus = gradeRel(q, cmax, "le");
  const sq: PumpRow = { id: "squeeze-within-rating", status: sqStatus, value: B(q), limit: limitOf(cmax, "le"), unit: "ratio", relation: "le", scope: `every admissible wall: its worst is the thickest as-made wall, ${wall1} mm`, why: `squeeze 1 − g/(2w) against the declared maximum ${cmax[0]}–${cmax[1]} (${h.overCompression.max.source})` };
  // The squeeze range over every admissible wall: the record's domain and the roller load.
  const qAll = sub(ONE, div(g, scale(2, wAll))), travel: Band = [Math.max(0, qAll[0]), Math.max(0, qAll[1])];
  const dom = travel[0] >= h.record.domain.band[0] && travel[1] <= h.record.domain.band[1];
  const temp = h.temperature[0] >= h.record.temperature.band[0] && h.temperature[1] <= h.record.temperature.band[1];
  const fluid = h.record.fluids.value.includes(h.fluid);
  const declared = [
    withinRow("declared-domain", dom, `squeeze ${travel[0].toPrecision(4)}–${travel[1].toPrecision(4)} over every admissible wall against the measured ${h.record.domain.band[0]}–${h.record.domain.band[1]} (${h.record.domain.source}); nothing extrapolated`),
    withinRow("declared-temperature", temp, `operating ${h.temperature[0]}–${h.temperature[1]} °C against the record's ${h.record.temperature.band[0]}–${h.record.temperature.band[1]} °C`),
    withinRow("declared-fluid", fluid, `pumping ${h.fluid}; measured in ${h.record.fluids.value.join(", ")}`),
  ];
  const F = dom ? curveEnclosure(h.record, "force", travel) : null;
  const load: PumpRow = F ? { id: "roller-load", status: gradeRel(F, f.rollerRating.band, "le"), value: B(F), limit: limitOf(f.rollerRating.band, "le"), unit: "N", relation: "le", scope: "every admissible wall (the hull of the declared curve over their squeeze)", why: `force per roller from the declared curve, both directions, against the rating ${f.rollerRating.band[0]}–${f.rollerRating.band[1]} N (${f.rollerRating.source})` }
    : unknownRow("roller-load", "N", "le", "every admissible wall", "the squeeze leaves the measured domain: the roller load is not read off the curve (never extrapolated)");
  // Fold fatigue: tensile strain range at the fold's outer fibre and the flank's inner fibre.
  const rf = h.foldRadius.band;
  const rangeOf = (w: I): I => { const a = foldStrain(w, f.bore, rf), b = flankStrain(w, f.bore); return [Math.max(a[0], b[0], 0), Math.max(a[1], b[1], 0)]; };
  const range = rangeOf(wAll);
  const specs = [wall0, wall1].map((w) => ({ w, r: rangeOf(sub(pt(w), f.wear)) }));
  const spec = specs[0]!.r[0] >= specs[1]!.r[0] ? specs[0]! : specs[1]!;
  const count = countHistory(pulses(f.rollers, range));
  const life = lifeRow("fold-fatigue", h.life, range, { range: spec.r, at: `the ${spec.w} mm as-made wall` }, count, f.turns, "turn", "every admissible wall and fold radius: the fold's outer fibre and the flank's inner fibre");
  // Displacement, only when the hose is shut.
  const A = mul(PI_I, sqr(scale(0.5, f.bore))), Rc = scale(0.5, add(f.track, add(f.orbit, f.roller)));
  const C = mul(scale(2, PI_I), Rc), L = sub(C, scale(f.rollers, f.footprint));
  const V = toMl(mul(A, [L[0], C[1]]));
  const disp: PumpRow = occStatus === "met" ? { id: "displacement", status: gradeRel(V, [f.demand, f.demand], "ge"), value: B(V), limit: f.demand, unit: "mL/turn", relation: "ge", scope: "the declared bore, track and footprint bands", why: `lumen π(bore/2)² times the centreline length per turn 2π(track + orbit + roller)/2, less ${f.rollers} footprints` }
    : unknownRow("displacement", "mL/turn", "ge", "the declared bands", `unknown: occlusion is ${occStatus.replace("_", " ")}, so delivery depends on pressure and leak-back`);
  const parts = [occ, sq, load, life.row, ...declared];
  const run: PumpRow = parts.every((r) => r.status === "met") ? { id: "keeps-running", status: "met", value: null, limit: null, unit: "", relation: "within", scope: `${f.turns} turns`, why: `it keeps pumping for the ${f.turns} turns asked: shut under every roller, squeeze and load within rating, the hose within its declared life` }
    : parts.some((r) => r.status === "short") ? { id: "keeps-running", status: "short", value: null, limit: null, unit: "", relation: "within", scope: `${f.turns} turns`, why: `it does not keep pumping as asked: ${parts.filter((r) => r.status === "short").map((r) => r.id).join(", ")} short` }
    : unknownRow("keeps-running", "", "within", `${f.turns} turns`, `not proven: ${parts.filter((r) => r.status !== "met").map((r) => r.id).join(", ")} not proven`);
  let rows = [occ, sq, load, disp, life.row, ...declared, run];
  if (!temp || !fluid) {
    // Outside the record's temperature or fluids every elastomer figure is unvouched for: unknown, never a number.
    const why = `outside the declared data (${!temp ? "temperature" : "fluid"}): the hose's curves, over-compression and life were not measured here`;
    rows = rows.map((r) => r.relation === "within" && r.id !== "keeps-running" ? r : unknownRow(r.id, r.unit, r.relation, r.scope, why));
  }
  const base = [occ, sq, load, ...declared].every((r) => r.status === "met") && temp && fluid;
  const verified: Band | null = base && life.unitsVerified !== null && life.unitsVerified >= 1 ? [0, life.unitsVerified] : null;
  const verdict = verdictOf(rows);
  const stop: PumpStop = verdict === "clear" ? "complete" : verdict === "blocked" ? "short" : !declared.every((r) => r.status === "met") ? "outside-declared-data" : verified && verified[1] < f.turns ? "life-limit" : "undecided";
  const claims = { gap: B(g), wall: B(wAll), squeezeAll: B(qAll), occlusionSpecimen: wall0, squeezeSpecimen: wall1, strainRange: B(range), strainSpecimen: { wall: spec.w, range: B(spec.r) }, count, lifeTurns: life.unitsVerified };
  return answer(seal({ kind: "peristaltic", fixture: clone(f), label, defeaters: DEFEATER_IDS, assumes: PERISTALTIC_ASSUMES, problem: null, claims, rows, requested, verified, verdict, stop }), t0);
}

// ================================================================ M219 air-operated double-diaphragm pump
export const AODD_ASSUMES: readonly PumpAssume[] = [
  { id: "aodd-mirror-pair", statement: "The two diaphragms are one declared record, mounted mirror-image on one rigid shaft: at shaft travel x (toward the driven side's liquid chamber) the driven diaphragm is deflected x outward and the other −x." },
  { id: "aodd-force-balance", statement: "Net drive along the stroke: (p_air − p_discharge)·A(x) + (p_suction − p_exhaust)·A(−x) − F(x) + F(−x), with F the diaphragm's own force against outward deflection and A its effective area, both read off the declared curves (hull of both directions)." },
  { id: "aodd-effective-area-volume", statement: "The effective area is also the swept area dV/dx (virtual work, with the diaphragm's stiffness carried by its force curve), so the volume per stroke is the integral of A over the stroke." },
  { id: "aodd-quasi-static", statement: "Quasi-static: shaft and liquid inertia are neglected, so a cell where the net drive is proven ≤ 0 is a stall (the shaft cannot cross it)." },
  { id: "aodd-spool-shifts", statement: "The air spool is a detented pilot that shifts when the shaft reaches ±shift: a completed stroke both ways (the return is the mirror image) keeps the pump running; centre stall of an undetented spool is out of scope." },
  { id: "aodd-check-valves", statement: "The ball check valves seat instantly and leak nothing: the stroke volume is delivered." },
];
export interface AoddFixture {
  readonly name: string;
  /** Force (N) and effective area (mm²) against outward deflection (mm), a declared record (class C). */
  readonly record: DeclaredCurveRecord;
  readonly temperature: Band;
  readonly fluid: string;
  /** The pilot trips at ±shift mm: the stroke runs −shift → +shift. */
  readonly shift: number;
  readonly cells: number;
  /** MPa gauge: air supply, discharge, suction (negative under a suction lift), exhaust back-pressure. */
  readonly air: Band;
  readonly discharge: Band;
  readonly suction: Band;
  readonly exhaust: Band;
  readonly life: DeclaredLife;
  /** Requested pump cycles (two strokes each), and the least volume per stroke asked, mL. */
  readonly cycles: number;
  readonly demand: number;
}
export const AODD_ROWS: readonly PumpRowId[] = ["stroke-completes", "displacement", "diaphragm-life", "declared-domain", "declared-temperature", "declared-fluid", "keeps-running"];
export function aoddProblem(f: AoddFixture): string | null {
  if (!f || typeof f !== "object") return "no fixture";
  const rp = recordProblem(f.record);
  if (rp) return rp;
  if (!f.record.curves.some((c) => c.quantity === "force") || !f.record.curves.some((c) => c.quantity === "effective-area")) return "the diaphragm record needs a force curve and an effective-area curve";
  if (!(Number.isFinite(f.shift) && f.shift > 0)) return "the shift point must be above 0 mm";
  if (!(Number.isInteger(f.cells) && f.cells >= 2 && f.cells <= 400)) return "cells must be a whole number from 2 to 400";
  for (const k of ["air", "discharge", "suction", "exhaust"] as const) if (!isBand(f[k])) return `${k} pressure must be a band`;
  if (!isBand(f.temperature) || typeof f.fluid !== "string") return "the operating temperature and fluid must be declared";
  if (!(Number.isInteger(f.cycles) && f.cycles >= 1)) return "cycles must be a whole number ≥ 1";
  if (!(Number.isFinite(f.demand) && f.demand >= 0)) return "demand must be a number ≥ 0 (mL per stroke)";
  return lifeProblem(f.life, "stroke-range");
}
/** Stroke cells from −shift to +shift, edges exact at the ends. */
export const strokeCells = (S: number, n: number): Band[] => Array.from({ length: n }, (_, i) => [i === 0 ? -S : -S + (2 * S * i) / n, i === n - 1 ? S : -S + (2 * S * (i + 1)) / n] as Band);

export function proveAodd(f: AoddFixture): PumpAnswer {
  const t0 = now(), requested: Band = [-(f?.shift ?? 0), f?.shift ?? 0];
  const problem = aoddProblem(f);
  if (problem) return refusal("aodd", f, COVERED_ON_DECLARED_DATA, AODD_ASSUMES, AODD_ROWS, requested, problem, t0);
  const r = f.record, S = f.shift;
  const dom = -S >= r.domain.band[0] && S <= r.domain.band[1];
  const temp = f.temperature[0] >= r.temperature.band[0] && f.temperature[1] <= r.temperature.band[1];
  const fluid = r.fluids.value.includes(f.fluid);
  const declared = [
    withinRow("declared-domain", dom, `the stroke −${S}…${S} mm against the measured ${r.domain.band[0]}…${r.domain.band[1]} mm (${r.domain.source}); nothing extrapolated`),
    withinRow("declared-temperature", temp, `operating ${f.temperature[0]}–${f.temperature[1]} °C against the record's ${r.temperature.band[0]}–${r.temperature.band[1]} °C`),
    withinRow("declared-fluid", fluid, `pumping ${f.fluid}; measured in ${r.fluids.value.join(", ")}`),
  ];
  const drive = sub(f.air, f.discharge), back = sub(f.suction, f.exhaust);
  const cells: { s: Band; net: Band | null; A: Band | null; status: RowStatus }[] = [];
  for (const s of strokeCells(S, f.cells)) {
    const AL = curveEnclosure(r, "effective-area", s), AR = curveEnclosure(r, "effective-area", [-s[1], -s[0]]);
    const FL = curveEnclosure(r, "force", s), FR = curveEnclosure(r, "force", [-s[1], -s[0]]);
    if (!AL || !AR || !FL || !FR || !temp || !fluid) { cells.push({ s, net: null, A: null, status: "not_proven" }); continue; }
    const net = add(add(mul(drive, AL), mul(back, AR)), sub(FR, FL));
    cells.push({ s, net: B(net), A: B(AL), status: gradeRel(net, [0, 0], "gt") });
  }
  let k = 0;
  while (k < cells.length && cells[k]!.status === "met") k++;
  const firstShort = cells.findIndex((c) => c.status === "short");
  const strokeStatus: RowStatus = k === cells.length ? "met" : firstShort >= 0 ? "short" : "not_proven";
  const known = cells.filter((c) => c.net) as { s: Band; net: Band }[];
  const low: Band | null = known.length ? [Math.min(...known.map((c) => c.net[0])), Math.min(...known.map((c) => c.net[1]))] : null;
  const shortCell = firstShort >= 0 ? cells[firstShort]! : null;
  const stroke: PumpRow = strokeStatus === "short" ? { id: "stroke-completes", status: "short", value: shortCell!.net, limit: 0, unit: "N", relation: "gt", scope: `the stall cell ${shortCell!.s[0].toFixed(2)}…${shortCell!.s[1].toFixed(2)} mm, every value in the declared bands`, why: `stalls: at ${shortCell!.s[0].toFixed(2)}…${shortCell!.s[1].toFixed(2)} mm the net drive is at most ${shortCell!.net![1].toPrecision(4)} N, so the shaft cannot cross it and the spool never shifts` }
    : strokeStatus === "met" ? { id: "stroke-completes", status: "met", value: low, limit: 0, unit: "N", relation: "gt", scope: `the least net drive over all ${f.cells} stroke cells, every value in the declared bands`, why: `the net drive is above 0 N in every cell from −${S} to ${S} mm: the shaft reaches the shift point` }
    : unknownRow("stroke-completes", "N", "gt", `${f.cells} stroke cells`, cells[k]!.net ? `undecided at ${cells[k]!.s[0].toFixed(2)}…${cells[k]!.s[1].toFixed(2)} mm: the net drive ${cells[k]!.net![0].toPrecision(4)}…${cells[k]!.net![1].toPrecision(4)} N straddles 0` : `the declared curves do not cover ${cells[k]!.s[0].toFixed(2)}…${cells[k]!.s[1].toFixed(2)} mm (or the record's temperature or fluid): never extrapolated`);
  // Volume per stroke: the swept area integrated over the stroke, when the stroke completes.
  let V: I = [0, 0];
  for (const c of cells) if (c.A) V = add(V, mul(c.A, sub(pt(c.s[1]), pt(c.s[0]))));
  V = toMl(V);
  const disp: PumpRow = strokeStatus === "met" ? { id: "displacement", status: gradeRel(V, [f.demand, f.demand], "ge"), value: B(V), limit: f.demand, unit: "mL/stroke", relation: "ge", scope: "the declared effective-area band over the whole stroke", why: `∫A dx over −${S}…${S} mm; ${(2 * V[0]).toFixed(1)}–${(2 * V[1]).toFixed(1)} mL per pump cycle (both chambers)` }
    : unknownRow("displacement", "mL/stroke", "ge", "the declared bands", `unknown: the stroke is ${strokeStatus.replace("_", " ")}, so the volume per stroke is not a stroke's`);
  const count = countHistory([[-S, -S], [S, S]]);
  const life = temp && fluid ? lifeRow("diaphragm-life", f.life, [2 * S, 2 * S], { range: [2 * S, 2 * S], at: `the ${2 * S} mm stroke` }, count, f.cycles, "pump cycle", "the declared stroke (exact)")
    : { row: unknownRow("diaphragm-life", "Miner sum", "lt", "the declared stroke", "outside the declared data: the flex life was not measured here"), unitsVerified: null };
  const parts = [stroke, life.row, ...declared];
  const run: PumpRow = parts.every((x) => x.status === "met") ? { id: "keeps-running", status: "met", value: null, limit: null, unit: "", relation: "within", scope: `${f.cycles} cycles`, why: "the shaft reaches the shift point both ways (mirror image) and the diaphragms last the cycles asked" }
    : parts.some((x) => x.status === "short") ? { id: "keeps-running", status: "short", value: null, limit: null, unit: "", relation: "within", scope: `${f.cycles} cycles`, why: `it stops: ${parts.filter((x) => x.status === "short").map((x) => x.id).join(", ")} short` }
    : unknownRow("keeps-running", "", "within", `${f.cycles} cycles`, `not proven: ${parts.filter((x) => x.status !== "met").map((x) => x.id).join(", ")} not proven`);
  const rows = [stroke, disp, life.row, ...declared, run];
  const verified: Band | null = k === 0 ? null : [-S, cells[k - 1]!.s[1]];
  const verdict = verdictOf(rows);
  const stop: PumpStop = verdict === "clear" ? "complete" : verdict === "blocked" ? "short" : !declared.every((x) => x.status === "met") ? "outside-declared-data" : strokeStatus === "met" && life.unitsVerified !== null && life.unitsVerified < f.cycles ? "life-limit" : "undecided";
  const claims = { cells, count, firstShort, lifeCycles: life.unitsVerified };
  return answer(seal({ kind: "aodd", fixture: clone(f), label: COVERED_ON_DECLARED_DATA, defeaters: DEFEATER_IDS, assumes: AODD_ASSUMES, problem: null, claims, rows, requested, verified, verdict, stop }), t0);
}

// ================================================================ M222 progressing-cavity pump
export const PC_ASSUMES: readonly PumpAssume[] = [
  { id: "pc-moineau-section", statement: "Moineau's 1:2 section: a circular rotor section of radius r_r whose centre runs x = 2e·cos φ along the stator's straight segment (length 4e_s) between two end caps of radius r_s; the rotor is rigid, the stator's free shape is that stadium." },
  { id: "pc-interference-all-around", statement: "On the flats the interference is r_r − r_s; around an end cap it falls by the eccentricity mismatch, to r_r − r_s − 2|e_r − e_s|; the seal line holds where the residual interference exceeds the declared minimum." },
  { id: "pc-set-fraction", statement: "Compression set takes the declared fraction (ASTM D395 method B, at the record's temperature and hours) of the initial interference permanently; the residual is (1 − c)·δ. Wear, swell and thermal growth are not modelled beyond the record." },
  { id: "pc-nominal-squeeze", statement: "Stator strain is the nominal squeeze, interference over lining thickness; no contact mechanics, no hysteresis heating." },
  { id: "pc-two-passes", statement: "A lining point on a flat is passed twice per rotor turn (the section centre sweeps the segment there and back), so its history is two compression pulses per turn, rainflow-counted." },
  { id: "pc-displacement", statement: "Volume per turn is Moineau's 4·e·D·P_s, with D anywhere from the stator's minor diameter to the rotor's diameter; slip at pressure is not counted, and nothing is claimed unless every seal line holds." },
];
export interface StatorSetRecord {
  readonly id: string;
  readonly compound: string;
  /** How the compression set was measured (e.g. ASTM D395 method B, 25 % compression). */
  readonly method: { readonly value: string; readonly source: string };
  readonly temperature: Cited;
  readonly fluids: { readonly value: readonly string[]; readonly source: string };
  /** Hours the record covers. */
  readonly hours: Cited;
  /** Compression set fraction against hours, nondecreasing, monotone enclosure between points. */
  readonly points: readonly { readonly x: number; readonly y: Band }[];
  readonly source: string;
}
export interface PcFixture {
  readonly name: string;
  /** As made, every value occurs: rotor section radius, stator minor radius, rotor and stator eccentricity, mm. */
  readonly rotorRadius: Band;
  readonly statorRadius: Band;
  readonly rotorEcc: Band;
  readonly statorEcc: Band;
  /** Stator pitch (mm), stages, and the lining's rubber thickness at the flats (mm). */
  readonly statorPitch: Band;
  readonly stages: number;
  readonly lining: Band;
  readonly set: StatorSetRecord;
  readonly temperature: Band;
  readonly fluid: string;
  /** The residual interference a seal line needs (mm), the rated squeeze strain, the rated pressure per stage (MPa). */
  readonly minInterference: DeclaredNumber;
  readonly maxSqueeze: Cited;
  readonly stageRating: Cited;
  /** The largest differential pressure asked (MPa), the speed band (rpm). */
  readonly pressure: number;
  readonly speed: Band;
  readonly life: DeclaredLife;
  /** Requested running hours, hour cells, and the least volume per turn asked (mL). */
  readonly hours: number;
  readonly cells: number;
  readonly demand: number;
}
export const PC_ROWS: readonly PumpRowId[] = ["seal-holds", "stator-strain", "stage-pressure", "displacement", "stator-life", "declared-domain", "declared-temperature", "declared-fluid", "keeps-running"];
export function pcProblem(f: PcFixture): string | null {
  if (!f || typeof f !== "object") return "no fixture";
  for (const k of ["rotorRadius", "statorRadius", "rotorEcc", "statorEcc", "statorPitch", "lining", "speed"] as const) if (!posBand(f[k])) return `${k} must be a band above 0`;
  if (!(f.statorRadius[1] < f.rotorRadius[1] + 2 * f.rotorEcc[1])) return "the stator section must be a stadium the rotor can sweep";
  if (!(Number.isInteger(f.stages) && f.stages >= 1)) return "stages must be a whole number ≥ 1";
  const s = f.set;
  if (!s || !s.method?.value || !s.method.source || !citedOk(s.temperature) || !citedOk(s.hours) || !(s.fluids?.source && Array.isArray(s.fluids.value)) || !s.source) return "the compression-set record must declare its method, temperature, fluids, hours and source";
  if (!Array.isArray(s.points) || !curveOver(s.points, "nondecreasing", [s.points[0]?.x ?? NaN, s.points[0]?.x ?? NaN])) return "the compression set must be monotone nondecreasing in hours";
  if (!(s.points[0]!.x <= s.hours.band[0] && s.points[s.points.length - 1]!.x >= s.hours.band[1])) return "the compression-set points must span the declared hours";
  if (!s.points.every((p) => p.y[0] >= 0 && p.y[1] <= 1)) return "a compression set is a fraction in [0, 1]";
  if (!isBand(f.temperature) || typeof f.fluid !== "string") return "the operating temperature and fluid must be declared";
  if (!numOk(f.minInterference) || !(f.minInterference.value >= 0)) return "the minimum residual interference must be declared, ≥ 0";
  if (!citedOk(f.maxSqueeze, true) || !citedOk(f.stageRating, true)) return "the rated squeeze and the rated pressure per stage must be cited bands above 0";
  if (!(Number.isFinite(f.pressure) && f.pressure >= 0)) return "pressure must be a number ≥ 0";
  if (!(Number.isFinite(f.hours) && f.hours > 0) || !(Number.isInteger(f.cells) && f.cells >= 1 && f.cells <= 400)) return "hours above 0 and 1–400 hour cells";
  if (!(Number.isFinite(f.demand) && f.demand >= 0)) return "demand must be a number ≥ 0 (mL per turn)";
  return lifeProblem(f.life, "compressive-strain-range");
}
export const hourCells = (H: number, n: number): Band[] => Array.from({ length: n }, (_, i) => [i === 0 ? 0 : (H * i) / n, i === n - 1 ? H : (H * (i + 1)) / n] as Band);

export function provePc(f: PcFixture): PumpAnswer {
  const t0 = now(), requested: Band = [0, Number.isFinite(f?.hours) ? f.hours : 0];
  const problem = pcProblem(f);
  if (problem) return refusal("progressing-cavity", f, COVERED_ON_DECLARED_DATA, PC_ASSUMES, PC_ROWS, requested, problem, t0);
  const s = f.set, H = f.hours, req = f.minInterference.value;
  const dom = H <= s.hours.band[1] && s.hours.band[0] <= 0;
  const temp = f.temperature[0] >= s.temperature.band[0] && f.temperature[1] <= s.temperature.band[1];
  const fluid = s.fluids.value.includes(f.fluid);
  const declared = [
    withinRow("declared-domain", dom, `0–${H} h against the record's ${s.hours.band[0]}–${s.hours.band[1]} h (${s.hours.source}); nothing extrapolated`),
    withinRow("declared-temperature", temp, `operating ${f.temperature[0]}–${f.temperature[1]} °C against the set record's ${s.temperature.band[0]}–${s.temperature.band[1]} °C`),
    withinRow("declared-fluid", fluid, `pumping ${f.fluid}; set measured in ${s.fluids.value.join(", ")}`),
  ];
  // Specimens: the eccentricity pair with the largest mismatch (d1 + d2 ≥ 0, so the larger is the larger magnitude).
  const [er0, er1] = f.rotorEcc, [es0, es1] = f.statorEcc;
  const pair = er1 - es0 >= es1 - er0 ? { rotorEcc: er1, statorEcc: es0 } : { rotorEcc: er0, statorEcc: es1 };
  const mism = pair.rotorEcc >= pair.statorEcc ? sub(pt(pair.rotorEcc), pt(pair.statorEcc)) : sub(pt(pair.statorEcc), pt(pair.rotorEcc));
  const tight = { rotor: f.rotorRadius[0], stator: f.statorRadius[1], ...pair };
  const loose = { rotor: f.rotorRadius[1], stator: f.statorRadius[0], ...pair };
  const dMin = sub(sub(pt(tight.rotor), pt(tight.stator)), scale(2, mism));
  const dMax = add(sub(pt(loose.rotor), pt(loose.stator)), scale(2, mism));
  const cells: { h: Band; set: Band | null; residual: Band | null; status: RowStatus }[] = [];
  for (const h of hourCells(H, f.cells)) {
    const c = temp && fluid && h[1] <= s.hours.band[1] ? curveOver(s.points as { x: number; y: I }[], "nondecreasing", h) : null;
    if (!c) { cells.push({ h, set: null, residual: null, status: "not_proven" }); continue; }
    const res = mul(sub(ONE, c), dMin);
    cells.push({ h, set: B(c), residual: B(res), status: gradeRel(res, [req, req], "gt") });
  }
  let k = 0;
  while (k < cells.length && cells[k]!.status === "met") k++;
  const firstShort = cells.findIndex((c) => c.status === "short");
  const sealStatus: RowStatus = k === cells.length ? "met" : firstShort >= 0 ? "short" : "not_proven";
  const at = `rotor ${tight.rotor} mm in stator ${tight.stator} mm, eccentricities ${tight.rotorEcc}/${tight.statorEcc} mm`;
  const known = cells.filter((c) => c.residual) as { h: Band; residual: Band }[];
  const sc = firstShort >= 0 ? cells[firstShort]! : null;
  const sealRow: PumpRow = sealStatus === "met" ? { id: "seal-holds", status: "met", value: [Math.min(...known.map((c) => c.residual[0])), Math.min(...known.map((c) => c.residual[1]))], limit: req, unit: "mm", relation: "gt", scope: `every admissible rotor and stator: the worst is the smallest rotor in the largest bore with the most eccentricity mismatch (${at})`, why: `residual interference (1 − set)·(r_r − r_s − 2|e_r − e_s|) stays above the declared ${req} mm (${f.minInterference.source}) through ${H} h` }
    : sealStatus === "short" ? { id: "seal-holds", status: "short", value: sc!.residual, limit: req, unit: "mm", relation: "gt", scope: `one specimen: ${at}`, why: `the seal line opens: at ${sc!.h[0]}–${sc!.h[1]} h this specimen keeps at most ${sc!.residual![1].toPrecision(4)} mm of interference after set (${sc!.set![0]}–${sc!.set![1]}), not above the ${req} mm it needs` }
    : unknownRow("seal-holds", "mm", "gt", `every admissible rotor and stator (${at})`, cells[k]!.residual ? `undecided at ${cells[k]!.h[0]}–${cells[k]!.h[1]} h: residual ${cells[k]!.residual![0].toPrecision(4)}–${cells[k]!.residual![1].toPrecision(4)} mm against ${req} mm` : `unknown past ${cells[k]!.h[0]} h: the compression-set record (or its temperature or fluid) does not cover it; never extrapolated`);
  // Stator strain: the largest interference (the largest rotor in the smallest bore, the most mismatch) over the lining.
  const strain = div(dMax, f.lining);
  const atL = `rotor ${loose.rotor} mm in stator ${loose.stator} mm, eccentricities ${loose.rotorEcc}/${loose.statorEcc} mm`;
  const strainRow: PumpRow = temp && fluid ? { id: "stator-strain", status: gradeRel(strain, f.maxSqueeze.band, "le"), value: B(strain), limit: limitOf(f.maxSqueeze.band, "le"), unit: "strain", relation: "le", scope: `every admissible rotor and stator: the worst is ${atL}`, why: `nominal squeeze, interference over the ${f.lining[0]}–${f.lining[1]} mm lining, against the rated ${f.maxSqueeze.band[0]}–${f.maxSqueeze.band[1]} (${f.maxSqueeze.source})` }
    : unknownRow("stator-strain", "strain", "le", "every admissible rotor and stator", "outside the declared data: the lining's rating does not hold here");
  const perStage = div(pt(f.pressure), pt(f.stages));
  const stageRow: PumpRow = { id: "stage-pressure", status: gradeRel(perStage, f.stageRating.band, "le"), value: B(perStage), limit: limitOf(f.stageRating.band, "le"), unit: "MPa/stage", relation: "le", scope: "the largest pressure asked", why: `${f.pressure} MPa over ${f.stages} stages against the rated ${f.stageRating.band[0]}–${f.stageRating.band[1]} MPa per stage (${f.stageRating.source})` };
  // Life: two compression pulses per turn, in hours of running at the declared speed.
  const count = countHistory(pulses(2, strain));
  const perHour = { ...count, cycles: count.cycles * 60 * f.speed[1], provenCycles: count.provenCycles * 60 * f.speed[0] };
  const life = temp && fluid ? lifeRow("stator-life", f.life, strain, { range: strain, at: atL }, perHour, H, "hour", `every admissible rotor and stator: the worst is ${atL}`)
    : { row: unknownRow("stator-life", "Miner sum", "lt", "every admissible rotor and stator", "outside the declared data: the lining's life was not measured here"), unitsVerified: null };
  const Ps = f.statorPitch, D: I = [2 * f.statorRadius[0], 2 * f.rotorRadius[1]];
  const V = toMl(mul(scale(4, f.rotorEcc), mul(D, Ps)));
  const disp: PumpRow = sealStatus === "met" ? { id: "displacement", status: gradeRel(V, [f.demand, f.demand], "ge"), value: B(V), limit: f.demand, unit: "mL/turn", relation: "ge", scope: "every admissible rotor and stator", why: "Moineau's 4·e·D·P_s, D from the stator's minor diameter to the rotor's" }
    : unknownRow("displacement", "mL/turn", "ge", "every admissible rotor and stator", `unknown: the seal lines are ${sealStatus.replace("_", " ")}, so the cavities do not hold their volume`);
  const parts = [sealRow, strainRow, stageRow, life.row, ...declared];
  const run: PumpRow = parts.every((x) => x.status === "met") ? { id: "keeps-running", status: "met", value: null, limit: null, unit: "", relation: "within", scope: `${H} h`, why: `every cavity stays sealed and the lining lasts the ${H} h asked` }
    : parts.some((x) => x.status === "short") ? { id: "keeps-running", status: "short", value: null, limit: null, unit: "", relation: "within", scope: `${H} h`, why: `it does not run as asked: ${parts.filter((x) => x.status === "short").map((x) => x.id).join(", ")} short` }
    : unknownRow("keeps-running", "", "within", `${H} h`, `not proven: ${parts.filter((x) => x.status !== "met").map((x) => x.id).join(", ")} not proven`);
  const rows = [sealRow, strainRow, stageRow, disp, life.row, ...declared, run];
  const sealH = k === 0 ? null : cells[k - 1]!.h[1];
  const base = strainRow.status === "met" && stageRow.status === "met" && temp && fluid;
  const verified: Band | null = base && sealH !== null && life.unitsVerified !== null && Math.min(sealH, life.unitsVerified) > 0 ? [0, Math.min(sealH, life.unitsVerified)] : null;
  const verdict = verdictOf(rows);
  const stop: PumpStop = verdict === "clear" ? "complete" : verdict === "blocked" ? "short" : !declared.every((x) => x.status === "met") ? "outside-declared-data" : sealStatus === "met" && life.unitsVerified !== null && life.unitsVerified < H ? "life-limit" : "undecided";
  const claims = { tight, loose, interference: { min: B(dMin), max: B(dMax) }, cells, firstShort, count, lifeHours: life.unitsVerified };
  return answer(seal({ kind: "progressing-cavity", fixture: clone(f), label: COVERED_ON_DECLARED_DATA, defeaters: DEFEATER_IDS, assumes: PC_ASSUMES, problem: null, claims, rows, requested, verified, verdict, stop }), t0);
}
