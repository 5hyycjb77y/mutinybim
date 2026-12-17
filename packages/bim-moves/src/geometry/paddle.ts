// SPDX-License-Identifier: Apache-2.0
/**
 * The sprinkler water-flow vane paddle alarm switch (census row M235: R, SPRING, FLEX, FRIC), round 20.
 * elastic-soft-witness.ts re-derives every number with zero imports.
 *
 * The part. A flexible vane (length L from the stem clamp, width b, thickness t; the first s0 sits in the saddle out
 * of the stream) hangs across the pipe from a stem. The stem pivots at the pipe wall against a torsion return spring
 * (rate k, preload Mp), with pivot friction up to Mf either way, and a hard stop. The switch trips when the stem
 * reaches the declared trip angle. Flow pushes the vane: pressure drag normal to the vane's own deformed surface,
 * q(σ) = ½ρv²·C_N(β)·b per unit length, β the local incidence (the vane's total rotation). The load FOLLOWS the vane:
 * it is non-conservative, and the static elastica (elastica.ts) refuses follower loads.
 *
 * The treatment: a bracket that encloses the follower case, proven a priori for EVERY static equilibrium.
 *  Upper bounds (any load direction, any deflection, no material in it). A force of size ≤ q_hi·dσ at σ, whatever its
 *  direction, has a moment about the section at s of at most q_hi·|r(σ) − r(s)|·dσ ≤ q_hi·(σ − s)·dσ (a chord is no
 *  longer than its arc on an inextensible vane). So M(s) ≤ q_hi·∫(σ − s)dσ over the wetted length: the root moment is
 *  at most M_hi = q_hi·(L² − s0²)/2, the same as a dead load across the unbent vane at the largest coefficient. With
 *  κ = M/EI the vane's own bend is at most θb_hi = q_hi·((L − s0)³/6 + s0·L·(L − s0)/2)/EI_lo, and the stem's rotation
 *  at most φ_hi = min(stop, max(0, (M_hi − Mp_lo + Mf_hi)/k_lo)). The total incidence anywhere is β ≤ Θ = φ_hi + θb_hi.
 *  Lower bounds (need Θ inside the declared drag data and below 90°). The follower force at σ is normal to the vane at
 *  σ, so its moment about the root is q(σ)·(r(σ) − r(0))·t(σ) = q(σ)·∫cos(θ(σ) − θ(u))du ≥ q(σ)·σ·cos θb_hi (the stem's
 *  rigid rotation cancels in the difference). With C_N(β) ≥ CN_lo·cos²β ≥ CN_lo·cos²Θ, the root moment is at least
 *  M_lo = cos θb_hi · q_lo·(L² − s0²)/2, q_lo = ½ρv²_lo·CN_lo·cos²Θ·b_lo; a dead load across the pipe obeys the same
 *  bound (its arm is ∫cos θ ≥ σ·cos Θ), so the bracket holds whichever way the drag really points. Then
 *  φ_lo = min(stop, max(0, (M_lo − Mp_hi − Mf_hi)/k_hi)).
 *  Divergence and flutter. The bounds hold for every equilibrium, so a static (divergence) instability cannot carry
 *  the vane outside them; an equilibrium exists (the map θ ↦ ∫M[θ]/EI sends the bounded convex set of rotations
 *  |θ| ≤ the upper bound into itself and is compact: Schauder). Uniqueness is neither claimed nor needed: each row is
 *  judged on bounds every equilibrium obeys. Flutter (Beck's column) and vortex shedding are dynamics: assumed away,
 *  listed as `quasi-static-no-flutter`.
 *
 * The rows. trips-at-alarm: at the declared alarm flow the stem reaches the trip angle (met: φ_lo ≥ trip; short:
 * φ_hi < trip, witnessed "no alarm"). quiet-below-no-alarm: at every flow up to the declared quiet flow the stem stays
 * strictly below the trip angle (met: φ_hi < trip at the quiet flow, and φ_hi grows with the flow, so every lower flow
 * is quieter; short: φ_lo ≥ trip at the quiet flow, witnessed "false alarm"). Past the drag data (Θ beyond the declared
 * incidence) or the vane's reversible limit, the lower bounds are gone and the rows say not proven ("flow beyond the
 * paddle's model"), never short. Material rows (elastic-rows.ts) on the root stress σ = 6M/(b·t²) (load-controlled:
 * stress from the moment, which is the load's, not from a stiffness) at the declared service maximum flow, one rise
 * and fall per flow event.
 *
 * Units: mm, N, MPa, s; density in t/mm³ (so ½ρv² is in MPa); flows in L/min (1 L/min = 10⁶/60 mm³/s); angles in
 * degrees in the fixture and radians inside. Every number is an outward-rounded interval (interval.ts); cos by
 * elastica.ts's series (no engine trig).
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import type { Band, Cited, ElasticMaterial, ElasticRow, RowStatus, SafetyFactors, StressHistory } from "./elastic-types";
import { materialRows, reduceHistory, type LifeClaim } from "./elastic-rows";
import { add, mul, pt, recip, scale, sqr, sub, type I } from "./interval";
import { sinCosI } from "./elastica";
import type { Assumption } from "./moves-answer";

export const PADDLE_SCHEMA = "mutiny.paddle/1" as const;
export const BEYOND_MODEL = "flow beyond the paddle's model" as const;

export interface PaddleFixture {
  readonly id: string;
  /** Pipe bore, mm. */
  readonly pipe: { readonly D: Band };
  /** Water density, t/mm³ (1000 kg/m³ = 1e-9 t/mm³). */
  readonly fluid: { readonly rho: Cited };
  /** Vane: length L from the stem clamp and the dry length s0 in the saddle (mm, points), width b and thickness t (bands). */
  readonly vane: { readonly L: number; readonly s0: number; readonly b: Band; readonly t: Band };
  /** Normal-force coefficient at normal incidence, blockage folded in. CN.hi bounds it at every incidence; the lower
   *  end holds as CN_lo·cos²β for incidence β up to maxIncidenceDeg (the declared data's domain). */
  readonly drag: { readonly CN: Cited; readonly maxIncidenceDeg: Cited };
  /** Stem: spring rate (N·mm/rad), preload (N·mm), pivot friction torque (N·mm, ≥ 0, either way), trip and stop (deg). */
  readonly stem: { readonly k: Cited; readonly preload: Cited; readonly friction: Cited; readonly tripDeg: number; readonly stopDeg: number };
  /** L/min: the no-alarm flow (quiet at and below it), the alarm flow (trips at it), the service maximum (material rows). */
  readonly flows: { readonly quiet: number; readonly alarm: number; readonly max: number };
  readonly material: ElasticMaterial;
  readonly factors?: SafetyFactors;
  readonly life?: LifeClaim;
  /** Declared slenderness L/t ≥ slender (Euler–Bernoulli, shear neglected). */
  readonly rules: { readonly slender: number };
}

/** The bounds at one flow. Lower bounds are null when the incidence or the reversible limit puts them out of reach. */
export interface PaddleAt {
  readonly Q: number;
  /** Mean velocity mm/s, dynamic pressure ½ρv² MPa. */
  readonly v: Band;
  readonly pd: Band;
  /** Line load bounds N/mm (q_lo with cos²Θ), root moment N·mm, the vane's own bend (rad, upper), stem angle (rad). */
  readonly qHi: number;
  readonly bendHi: number;
  readonly stemHi: number;
  readonly theta: number;
  readonly incidence: "in" | "out-of-data" | "past-reversible";
  readonly qLo: number | null;
  readonly MLo: number | null;
  readonly MHi: number;
  readonly stemLo: number | null;
  /** Root stress MPa: [lower (0 when unknown), upper]. */
  readonly stress: Band;
}
export type PaddleRowId = "trips-at-alarm" | "quiet-below-no-alarm";
export interface PaddleRow {
  readonly id: PaddleRowId;
  readonly status: RowStatus;
  /** The stem angle enclosure (deg) the row was judged on; null where a bound is missing. */
  readonly value: Band | null;
  readonly limit: number;
  /** trips: stem ≥ trip; quiet: stem < trip (strictly). */
  readonly relation: "≥" | "<";
  readonly unit: "deg";
  readonly why: string;
}
export type PaddleStop = "checked" | "refused" | "model-out-of-range";
export interface PaddleWitness {
  readonly schema: typeof PADDLE_SCHEMA;
  readonly fixture: PaddleFixture;
  readonly assumes: readonly Assumption[];
  readonly stop: PaddleStop;
  readonly problem: string | null;
  readonly at: { readonly quiet: PaddleAt; readonly alarm: PaddleAt; readonly max: PaddleAt } | null;
  readonly history: StressHistory | null;
  readonly rows: readonly PaddleRow[];
  readonly material: readonly ElasticRow[];
  readonly fixtureDigest: string;
  readonly digest: string;
}
export interface PaddleAnswer {
  readonly kind: "paddle";
  readonly stop: PaddleStop;
  readonly rows: readonly PaddleRow[];
  readonly material: readonly ElasticRow[];
  readonly witness: PaddleWitness;
}

export const PADDLE_ASSUMES: readonly Assumption[] = [
  { id: "quasi-static-no-flutter", statement: "Steady flow, quasi-static: flutter under the follower drag (Beck's column), vortex shedding, surge and water hammer are dynamics and out of scope. The static rows hold for every equilibrium; one exists (Schauder fixed point on the a-priori bounded set)." },
  { id: "paddle-follower-bracket", statement: "The follower drag is bracketed, not solved: the root moment lies between cos θb_hi·q_lo·(L² − s0²)/2 and q_hi·(L² − s0²)/2 for every equilibrium (chord ≤ arc for the upper bound; arm ≥ σ·cos θb_hi for the lower), whether the drag follows the vane or stays across the pipe." },
  { id: "paddle-drag-law", statement: "Pressure drag normal to the vane, q = ½ρv²·C_N(β)·b with v = Q/A the mean velocity over the wetted length; C_N ≤ CN_hi at every incidence and ≥ CN_lo·cos²β up to the declared incidence (adversarial review §C); blockage is folded into the declared C_N band; skin friction (tangential drag) is neglected." },
  { id: "paddle-euler-bernoulli", statement: "The vane is a slender inextensible beam (L/t at or above the declared ratio), κ = M/EI, linear elastic within the material's reversible limit at the short-term modulus; creep under held flow is out of scope." },
  { id: "paddle-stem", statement: "Rigid stem on a pivot at the pipe wall; linear torsion spring (rate and preload bands), pivot friction torque up to the declared band either way (so a flow history can hold the stem higher), a hard stop; the switch trips at the declared stem angle; the pneumatic retard (time delay) is out of scope." },
];

// ---------------------------------------------------------------- arithmetic
const PI_ENC: I = [3.141592653589793, 3.1415926535897936];
const div = (a: I, b: I): I => mul(a, recip(b));
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const band = (x: unknown): x is Band => Array.isArray(x) && x.length === 2 && fin(x[0]) && fin(x[1]) && x[0] <= x[1];
const cited = (c: unknown, pos = true): c is Cited => !!c && typeof c === "object" && band((c as Cited).band) && typeof (c as Cited).source === "string" && (c as Cited).source.length > 0 && (!pos || (c as Cited).band[0] > 0);
const lo = (x: I) => x[0], hi = (x: I) => x[1];
const deg = (x: number): I => div(mul(pt(x), PI_ENC), pt(180));
const toDeg = (r: I): I => div(mul(r, pt(180)), PI_ENC);
/** cos over [0, x] for 0 ≤ x < π/2: its lower end (cos falls on [0, π/2]). */
const cosLow = (x: number): number => sinCosI([x, x])[1][0];

/** What is wrong with a fixture, or null. Nothing is defaulted. */
export function paddleProblem(f: PaddleFixture): string | null {
  if (!f || typeof f.id !== "string") return "no fixture";
  if (!f.pipe || !band(f.pipe.D) || !(f.pipe.D[0] > 0)) return "pipe: D must be a band above 0 (mm)";
  if (!f.fluid || !cited(f.fluid.rho)) return "fluid: rho must be a cited band above 0 (t/mm³)";
  const v = f.vane;
  if (!v || !fin(v.L) || !fin(v.s0) || !(v.L > 0) || !(v.s0 >= 0 && v.s0 < v.L)) return "vane: 0 ≤ s0 < L required (mm)";
  if (!band(v.b) || !band(v.t) || !(v.b[0] > 0) || !(v.t[0] > 0)) return "vane: b and t must be bands above 0 (mm)";
  if (!f.drag || !cited(f.drag.CN) || !cited(f.drag.maxIncidenceDeg) || !(f.drag.maxIncidenceDeg.band[1] < 90)) return "drag: CN and maxIncidenceDeg (below 90°) must be cited bands above 0";
  const s = f.stem;
  if (!s || !cited(s.k) || !cited(s.preload, false) || !cited(s.friction, false) || !(s.preload.band[0] >= 0) || !(s.friction.band[0] >= 0)) return "stem: k (> 0), preload and friction (≥ 0) must be cited bands";
  if (!fin(s.tripDeg) || !fin(s.stopDeg) || !(s.tripDeg > 0 && s.tripDeg < s.stopDeg && s.stopDeg < 90)) return "stem: 0 < tripDeg < stopDeg < 90 required";
  const q = f.flows;
  if (!q || ![q.quiet, q.alarm, q.max].every((x) => fin(x) && x >= 0) || !(q.quiet < q.alarm)) return "flows: quiet < alarm, all ≥ 0 (L/min)";
  if (!f.material || !cited(f.material.E) || !cited(f.material.reversibleLimit)) return "material: E and reversibleLimit must be cited bands";
  if (!f.rules || !(fin(f.rules.slender) && f.rules.slender > 0)) return "rules: slender must be declared, > 0";
  return null;
}

/** The bracket at one flow (header). */
export function paddleAt(f: PaddleFixture, Q: number): PaddleAt {
  const { L, s0 } = f.vane, b = f.vane.b as I, t = f.vane.t as I, D = f.pipe.D as I;
  const A = scale(0.25, mul(PI_ENC, sqr(D)));
  const v = div(div(mul(pt(Q), pt(1e6)), pt(60)), A);
  const pd = scale(0.5, mul(f.fluid.rho.band as I, sqr(v)));
  const CN = f.drag.CN.band as I;
  const lever = scale(0.5, sub(sqr(pt(L)), sqr(pt(s0))));
  const bendInt = add(div(mul(sqr(pt(L - s0)), pt(L - s0)), pt(6)), scale(0.5, mul(pt(s0), mul(pt(L), pt(L - s0)))));
  const qHi = hi(mul(mul(pd, CN), b));
  const MHi = hi(mul(pt(qHi), lever));
  const EIlo = lo(div(mul(mul(pt(f.material.E.band[0]), pt(b[0])), mul(sqr(pt(t[0])), pt(t[0]))), pt(12)));
  const bendHi = hi(div(mul(pt(qHi), bendInt), pt(EIlo)));
  const k = f.stem.k.band, Mp = f.stem.preload.band, Mf = f.stem.friction.band, stop = deg(f.stem.stopDeg);
  const stemHi = Math.min(hi(stop), Math.max(0, hi(div(add(sub(pt(MHi), pt(Mp[0])), pt(Mf[1])), pt(k[0])))));
  const theta = hi(add(pt(stemHi), pt(bendHi)));
  const sHi = hi(div(scale(6, pt(MHi)), mul(pt(b[0]), sqr(pt(t[0])))));
  const maxInc = lo(deg(f.drag.maxIncidenceDeg.band[0]));
  const incidence: PaddleAt["incidence"] = !(sHi <= f.material.reversibleLimit.band[0]) ? "past-reversible" : !(theta <= maxInc) ? "out-of-data" : "in";
  if (incidence !== "in") return { Q, v, pd, qHi, bendHi, stemHi, theta, incidence, qLo: null, MLo: null, MHi, stemLo: null, stress: [0, sHi] };
  const cT = cosLow(theta), cB = cosLow(bendHi);
  const qLo = Math.max(0, lo(mul(mul(mul(pd, CN), b), sqr(pt(cT)))));
  const MLo = Math.max(0, lo(mul(mul(pt(qLo), lever), pt(cB))));
  const stemLo = Math.min(lo(stop), Math.max(0, lo(div(sub(sub(pt(MLo), pt(Mp[1])), pt(Mf[1])), pt(k[1])))));
  const sLo = Math.max(0, lo(div(scale(6, pt(MLo)), mul(pt(b[1]), sqr(pt(t[1]))))));
  return { Q, v, pd, qHi, bendHi, stemHi, theta, incidence, qLo, MLo, MHi, stemLo, stress: [sLo, sHi] };
}

const fmt = (x: number) => Number(x.toPrecision(5)).toString();
const fmtDeg = (r: number) => (r === 0 ? "0" : fmt(hi(toDeg(pt(r)))));
const why0 = (a: PaddleAt) => a.incidence === "out-of-data"
  ? `${BEYOND_MODEL}: the vane may turn up to ${fmtDeg(a.theta)}° (stem ≤ ${fmtDeg(a.stemHi)}°, own bend ≤ ${fmtDeg(a.bendHi)}°), past the declared drag data, so no lower bound on the drag`
  : `${BEYOND_MODEL}: the root stress may reach ${fmt(a.stress[1])} MPa, past the reversible limit, so κ = M/EI is not vouched for`;

/** The two switch rows from the bounds at the quiet and alarm flows. */
export function paddleRows(f: PaddleFixture, quiet: PaddleAt, alarm: PaddleAt): PaddleRow[] {
  const trip = deg(f.stem.tripDeg), T = f.stem.tripDeg;
  const dLo = (r: number) => Math.max(0, lo(toDeg(pt(r)))), dHi = (r: number) => (r === 0 ? 0 : hi(toDeg(pt(r))));
  const vband = (a: PaddleAt): Band => [a.stemLo === null ? 0 : dLo(a.stemLo), dHi(a.stemHi)];
  let tStatus: RowStatus, tWhy: string;
  if (alarm.stemLo === null) { tStatus = "not_proven"; tWhy = `at the alarm flow ${f.flows.alarm} L/min: ${why0(alarm)}`; }
  else if (alarm.stemLo >= hi(trip)) { tStatus = "met"; tWhy = `at the alarm flow ${f.flows.alarm} L/min the stem turns at least ${fmtDeg(alarm.stemLo)}° (root moment ≥ ${fmt(alarm.MLo!)} N·mm against preload and friction), reaching the trip angle ${T}°`; }
  else if (alarm.stemHi < lo(trip)) { tStatus = "short"; tWhy = `no alarm: at ${f.flows.alarm} L/min the stem turns at most ${fmtDeg(alarm.stemHi)}° (root moment ≤ ${fmt(alarm.MHi)} N·mm, whatever way the drag points), below the trip angle ${T}°`; }
  else { tStatus = "not_proven"; tWhy = `the stem angle at ${f.flows.alarm} L/min lies in [${fmtDeg(alarm.stemLo)}°, ${fmtDeg(alarm.stemHi)}°], straddling the trip angle ${T}°`; }
  let qStatus: RowStatus, qWhy: string;
  if (quiet.stemHi < lo(trip)) { qStatus = "met"; qWhy = `at ${f.flows.quiet} L/min the stem turns at most ${fmtDeg(quiet.stemHi)}°, below the trip angle ${T}°; the bound grows with the flow, so every lower flow is quieter`; }
  else if (quiet.stemLo !== null && quiet.stemLo >= hi(trip)) { qStatus = "short"; qWhy = `false alarm: at only ${f.flows.quiet} L/min the stem already turns at least ${fmtDeg(quiet.stemLo)}°, reaching the trip angle ${T}°`; }
  else { qStatus = "not_proven"; qWhy = quiet.stemLo === null ? `at ${f.flows.quiet} L/min: the upper bound ${fmtDeg(quiet.stemHi)}° reaches the trip angle ${T}°, and ${why0(quiet)}` : `the stem angle at ${f.flows.quiet} L/min lies in [${fmtDeg(quiet.stemLo)}°, ${fmtDeg(quiet.stemHi)}°], straddling the trip angle ${T}°`; }
  return [
    { id: "trips-at-alarm", status: tStatus, value: vband(alarm), limit: T, relation: "≥", unit: "deg", why: tWhy },
    { id: "quiet-below-no-alarm", status: qStatus, value: vband(quiet), limit: T, relation: "<", unit: "deg", why: qWhy },
  ];
}

export const paddleSha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
function seal(body: Omit<PaddleWitness, "fixtureDigest" | "digest">): PaddleWitness {
  const w = { ...body, fixtureDigest: paddleSha(body.fixture) };
  return { ...w, digest: paddleSha(w) };
}
const npRow = (id: PaddleRowId, f: PaddleFixture, why: string): PaddleRow => ({ id, status: "not_proven", value: null, limit: f?.stem?.tripDeg ?? 0, relation: id === "trips-at-alarm" ? "≥" : "<", unit: "deg", why });
const npMat = (why: string): ElasticRow[] => (["model-validity", "design-margin-yield", "first-cycle-yield", "fatigue"] as const).map((id) => ({ id, status: "not_proven" as const, value: [0, 0] as const, limit: 0, unit: id === "fatigue" ? "ratio" as const : "MPa" as const, why, refused: true as const }));

/** The check. Never throws on a bad fixture: it refuses, with the problem. */
export function checkPaddle(f: PaddleFixture): PaddleAnswer {
  const problem = paddleProblem(f);
  const base = { schema: PADDLE_SCHEMA, fixture: f, assumes: PADDLE_ASSUMES } as const;
  const out = (stop: PaddleStop, why: string, p: string | null): PaddleAnswer => {
    const rows = [npRow("trips-at-alarm", f, why), npRow("quiet-below-no-alarm", f, why)], material = npMat(why);
    return { kind: "paddle", stop, rows, material, witness: seal({ ...base, stop, problem: p, at: null, history: null, rows, material }) };
  };
  if (problem) return out("refused", `refused: ${problem}`, problem);
  const slender = f.vane.L / f.vane.t[1];
  if (!(slender >= f.rules.slender)) return out("model-out-of-range", `model-out-of-range: L/t = ${fmt(slender)} below the declared ${f.rules.slender} (shear not negligible)`, null);
  const at = { quiet: paddleAt(f, f.flows.quiet), alarm: paddleAt(f, f.flows.alarm), max: paddleAt(f, f.flows.max) };
  const rows = paddleRows(f, at.quiet, at.alarm);
  const s = at.max.stress;
  const history: StressHistory = {
    point: "vane root, upstream face",
    convention: `signed bending stress σ = 6M/(b·t²), MPa, tension +; one flow event 0 → ${f.flows.max} L/min (the declared service maximum) → 0; the root moment bracketed as in the header`,
    samples: [[0, 0], s, [0, 0]],
    cyclesPerUnit: 1,
  };
  const r = reduceHistory(history);
  const material = r.ok ? materialRows({ material: f.material, factors: f.factors, peak: s as I, cycles: [r.cycle], life: f.life }) : npMat(r.why);
  return { kind: "paddle", stop: "checked", rows, material, witness: seal({ ...base, stop: "checked", problem: null, at, history, rows, material }) };
}

// ---------------------------------------------------------------- the declared base (SYNTHETIC numbers)
const syn = (lo0: number, hi0: number, what: string): Cited => ({ band: [lo0, hi0], source: `SYNTHETIC (${what}); not a product's data` });
/** A 4-inch steel main (bore ≈ 102 mm), a polymer vane, 10 US gpm alarm (37.85 L/min) and 4 gpm quiet (15.14 L/min),
 *  the NFPA 13/72-style flow switch figures; everything else SYNTHETIC. */
export const PADDLE_BASE: PaddleFixture = {
  id: "m235-vane",
  pipe: { D: [102, 102.5] },
  fluid: { rho: { band: [0.997e-9, 1.0e-9], source: "water 4–25 °C, 997–1000 kg/m³" } },
  vane: { L: 80, s0: 20, b: [69.5, 70.5], t: [1.45, 1.55] },
  drag: { CN: syn(8, 12, "normal-force coefficient with the vane's blockage of the bore"), maxIncidenceDeg: syn(45, 45, "incidence the C_N·cos² band was measured to") },
  stem: { k: syn(4, 5, "return spring rate, N·mm/rad"), preload: syn(1.4, 1.6, "spring preload, N·mm"), friction: syn(0, 0.15, "pivot friction torque, N·mm"), tripDeg: 5, stopDeg: 20 },
  flows: { quiet: 15.14, alarm: 37.85, max: 120 },
  material: {
    id: "polymer vane (SYNTHETIC numbers, short-term modulus; not a material recommendation)",
    E: syn(900, 1300, "short-term flexural modulus"), nu: syn(0.4, 0.45, "Poisson's ratio"),
    Sy: syn(22, 26, "yield"), Sut: syn(28, 34, "ultimate"), density: syn(9.4e-7, 9.6e-7, "density, kg/mm³"),
    endurance: { kind: "finite", Sf: syn(8, 10, "fatigue strength at 10⁶ cycles"), cycles: 1e6 },
    derating: { kind: "component", source: "SYNTHETIC component-level fatigue strength" },
    reversibleLimit: syn(10, 10, "linear-viscoelastic limit taken as reversible"),
  },
  factors: { ny: 1.5, nf: 1.5 },
  life: { kind: "units", units: 1e4 },
  rules: { slender: 20 },
};
