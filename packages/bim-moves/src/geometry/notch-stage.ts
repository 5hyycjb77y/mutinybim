// SPDX-License-Identifier: Apache-2.0
/**
 * M359: a four-notch-hinge flexure stage under load (round 18, the elastic core's proof case). Ethel's drawing-table
 * pen rides on the stage: a parallelogram of two rigid legs, a rigid coupler and the ground, joined by four circular
 * notch hinges A (ground–left leg), B (left leg–coupler), C (coupler–right leg), D (right leg–ground). A force at the
 * pen tip, of declared direction, rises from 0 to Fmax and falls back (one stroke). The answer is rows (met / short /
 * not proven, elastic-types.ts), each with its enclosure; notch-stage-witness.ts re-derives every one, importing
 * nothing.
 *
 * Units: mm, N, MPa (N/mm²), radians. Every number is an outward-rounded interval (interval.ts).
 *
 * The hinge (Paros & Weisbord 1965, "How to design flexure hinges", Machine Design 37(27):151–156). A right-circular
 * notch of radius R cut from both sides leaves a neck t thick; over x ∈ [−R, R] the section is
 * h(x) = t + 2R − 2√(R² − x²) deep and b wide. Bending (Euler–Bernoulli) gives the angular compliance
 *   C = Δ/M = (12/(E·b)) ∫_{−R}^{R} dx / h(x)³,
 * whose exact closed form is Paros and Weisbord's "full" equation (reproduced in the benchmark test, never used
 * here). We enclose the integral itself. With x = R·2s/(1 + s²) (s = tan(u/2), x = R sin u) it is rational:
 *   ∫_{−R}^{R} dx/h³ = (2R/t³)·Ĵ(ρ),  Ĵ(ρ) = ∫_0^1 2(1 − s⁴) / (1 + (1 + 4ρ)s²)³ ds,  ρ = R/t,
 * so C = 24·H(ρ)/(E·b·t²) and k = 1/C = E·b·t²/(24·H(ρ)) with H(ρ) = ρ·Ĵ(ρ) (dimensionless).
 * H is enclosed rigorously: at a point ρm by the midpoint rule on a graded mesh plus its remainder w³/24·g''(cell)
 * (g'' enclosed over each whole cell in intervals), and over the band of ρ by the mean-value form
 * H(ρm) + H'(band)·(ρ − ρm), H' = ∫ ∂g/∂ρ enclosed cell by cell. No thin-hinge (t ≪ R) approximation is used.
 * The strain at the neck surface comes from the rotation, never through the stiffness:
 *   ε = κ·t/2 = 12·M/(E·b·t³)·t/2 = Δ/(4·H(ρ)),
 * so stress is σ = Kt·E·ε (the t³/t² trap never arises: t enters only through ρ).
 * Notch Kt: declared per hinge with its source (e.g. Smith, "Flexures" (2000): Kt = (1 + t/(2R))^(9/20) for bending;
 * notchKtSmith below evaluates it in intervals as a helper). Axial stress N/(b·t) takes the hinge's declared axial Kt.
 *
 * Statics (a KKT system). Unknowns z = (φ1, φ2, ψ, λx, λy): the legs' angles from the vertical (clockwise), the
 * coupler's angle and the loop's two multipliers. With hinge rotations Δ = S·q (A: −φ1, B: φ1 + ψ, C: −φ2 − ψ,
 * D: φ2), the stage's potential Π = Σ ½·k_i·Δ_i² − F·d·P(q), P the pen tip, and the loop closure
 *   g(q) = B + W·(cos ψ, sin ψ) − C = 0,  B = L(sin φ1, cos φ1),  C = (W, 0) + L(sin φ2, cos φ2),
 * equilibrium is ∇Π + Jgᵀλ = 0, g = 0. λ is the force the right leg's top takes from the coupler (+λ on the leg),
 * so the right leg's axial force (tension +) is N2 = λ·e2 and the left leg's is N1 = (F·d − λ)·e1, e = (sin φ, cos φ).
 * Krawczyk (as chain.ts) certifies, over every load cell [Fa, Fb] and every admissible specimen at once, a box X with
 * K(X) ⊂ int X: one root in X for each load and specimen, unique there, the KKT Jacobian nonsingular.
 * Stability: on the constraint's tangent space (one-dimensional: z_t = ∇g_x × ∇g_y), the reduced Hessian
 * z_tᵀ·(∇²Π + Σλ_j∇²g_j)·z_t > 0 over the cell is a strict local minimum: stable. Stationary is not stable: a cell
 * proven ≤ 0 is "unstable" and stops the path.
 *
 * The path: cells tile [0, Fmax] (64 equal cells, halved on trouble down to depth 6). Consecutive cells join: the
 * root at a cell's end load, enclosed by Krawczyk at that point within the cell's box, lies strictly inside the next
 * cell's box, so the boxes hold ONE connected branch (the same root carried from cell to cell). Unloading retraces
 * it: the model is reversible and quasi-static, every cell is stable and its root unique in its box, so the branch
 * through q(Fmax) can leave no box on the way down. Start and end of the stroke are then the same root in the
 * common uniqueness box of cell 0: return home is exact for the one specimen ([0, 0] µm), whatever the bands.
 *
 * Validity gates (model-out-of-range, not proven past them). Each is a cited figure or a declared input; none is
 * this module's own choice, and none is defaulted.
 *   t/R ∈ [0.05, 0.15) per hinge, CITED: Yong, Lu & Handley, "Review of circular flexure hinge design equations and
 *     derivation of empirical formulations", Precision Engineering 32 (2008) 63–70, §3.1: against 2-D FEA (7075-T6,
 *     ν = 0.33), the full Paros–Weisbord rotational compliance αz/Mz is in error by less than 5 % for
 *     0.05 ≤ t/R < 0.15 (5–10 % up to 0.3, 10–19.2 % to 0.65; their Table 2 recommends it for 0.05–0.1). Below 0.05
 *     no comparison was made, so the model is not vouched for there either.
 *   The model error inside that range, CITED (same source and section): the true compliance is C_PW/(1 + e),
 *     |e| < 0.05, so every hinge's H (C = 24H/(E·b·t²)) is carried as H_PW·[1/1.05, 1/0.95] (NOTCH_PW_MODEL_ERROR).
 *     The stiffness and the neck strain both read this H, so the error moves path and stress together.
 *   |Δ| ≤ rotationMax per hinge, DECLARED by the caller with its source (fixture.gates.rotationMax): no source we
 *     found states a rotation up to which the linear (constant-compliance) notch model holds, so the figure is the
 *     caller's, and it is listed in `assumes`.
 *   Compressive force through a hinge ≤ axialRatioMax·k/(2R), DECLARED with its source (fixture.gates.axialRatioMax):
 *     k/(2R) is the load at which a rigid bar the notch's length long, pivoting on the hinge's own spring, loses its
 *     stiffness, a lower bound on the notch's own buckling load (any column of the same total bending compliance
 *     buckles at no less). The rigid-link model neglects that softening; how far under it to stay is the caller's
 *     declared figure, listed in `assumes`.
 * Then model-validity (peak stress ≤ the reversible limit, no factor) stops the path where it fails.
 *
 * Rows (elastic-types.ts ids):
 *   trace-reach         along-stroke travel at Fmax ≥ the requested reach (mm). Short only on the whole certified
 *                       path to Fmax (the declared drive limit); an early stop leaves it not proven.
 *   trace-straightness  |sideways error| over EVERY cell of the stroke (µm), interior included: met only on the
 *                       whole path; short on a certified, in-range, valid cell whose enclosure lies past the
 *                       tolerance (the witnessed excursion); else not proven.
 *   return-home         met with [0, 0] µm on the whole certified, stable, valid path (above); never short here
 *                       (a miss would need a certified second branch); not proven otherwise.
 *   model-validity, design-margin-yield, first-cycle-yield, fatigue   elastic-rows.ts on the stress histories:
 *                       per hinge face (A+, A−, …: the '+' face stretched by a positive, ccw, hinge rotation),
 *                       σ = Kt_b·E·ε ± … + Kt_a·N/(b·t), one sample per cell going up, then the same cells coming
 *                       down. Signed, never rectified. On a path that stops early no material row is met.
 *   stability           every cell's reduced Hessian > 0 on the whole path; short on a cell proven ≤ 0.
 *
 * Digests (as spatial-schema.ts, declared vs stored): any value under a key named `stored` is stored (engine trig,
 * enclosures, preconditioners, free text); everything else is declared. travelDigest and equilibriumDigest hash the
 * declared views of the travel and the equilibrium; neither holds the safety factors, so changing a factor regrades
 * the rows and leaves both unchanged. rowsDigest hashes the rows' declared view; digest the envelope's declared
 * parts (schema, kind, fixture, factors, assumes and the three digests); storedDigest the whole as written.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import type { Band, Cited, ElasticMaterial, ElasticRow, ElasticRowId, RowStatus, SafetyFactors, StressHistory } from "./elastic-types";
import { materialRows, reduceHistory, type LifeClaim, type StressCycle } from "./elastic-rows";
import { add, cosI, inside, mul, neg, powI, pt, recip, scale, sinI, sqr, sub, type I } from "./interval";
import type { Assumption } from "./moves-answer";

export const NOTCH_STAGE_SCHEMA = "mutiny.elastic-notch-stage/2" as const;
/** The cited validity gate on t/R (see the header): Yong, Lu & Handley, Precision Engineering 32 (2008) 63–70, §3.1.
 *  The range is half-open: t/R ≥ tOverRMin and t/R < tOverRMax. */
export const NOTCH_GATES = { tOverRMin: 0.05, tOverRMax: 0.15 } as const;
/** The cited model error of the full Paros–Weisbord compliance in that range (same source): |e| < 0.05. */
export const NOTCH_PW_MODEL_ERROR = 0.05;
export const NOTCH_GATE_SOURCE = "Yong, Lu & Handley, Precision Engineering 32 (2008) 63–70, §3.1: the full Paros–Weisbord αz/Mz is within 5 % of 2-D FEA for 0.05 ≤ t/R < 0.15";
/** Load cells: equal cells to start, halved on trouble down to this depth. */
export const NOTCH_CELLS = 64;
export const NOTCH_MAX_DEPTH = 6;
/** The Paros–Weisbord quadrature: graded mesh step h (cells grow as h·(s + s0)). */
export const PW_STEP = 1 / 512;

export const NOTCH_STAGE_ASSUMES: readonly Assumption[] = [
  { id: "notch-linear-hinge", statement: "Each notch hinge is a linear torsional spring of the Paros–Weisbord bending compliance (Euler–Bernoulli over the circular profile), widened by its cited model error (within 5 % of 2-D FEA for 0.05 ≤ t/R < 0.15, gated: Yong, Lu & Handley, Precision Engineering 32 (2008) §3.1); the notch's axial, shear and out-of-plane compliance and its centre shift are neglected; rotations stay within the caller's declared limit (see notch-declared-gates)." },
  { id: "notch-rigid-links", statement: "The legs, the coupler and the ground are rigid; lengths and the pen's offset are exact as declared (only the notch bands, E and the factors vary)." },
  { id: "notch-quasi-static", statement: "The load is applied and removed slowly: no inertia, damping, hysteresis, creep or thermal drift; below the reversible limit the hinges retrace their loading path." },
  { id: "notch-same-specimen", statement: "One specimen: every band is one value for the whole stroke; each certified box holds for every admissible specimen, and the stroke's start and end are compared for the same specimen." },
  { id: "notch-dead-load", statement: "The pen load is a dead load of fixed direction at the pen tip, not a follower load." },
  { id: "notch-kt-at-neck", statement: "Stress is the declared Kt times the nominal stress at the neck (bending from the rotation, axial from the leg force), at the neck's two faces; Kt is used in place of Kf (Kt ≥ Kf: conservative), so the derating's Kf must not count the notch again." },
  { id: "notch-one-cycle", statement: "One stroke, 0 → Fmax → 0, is one stress cycle at every face; each sample encloses the stress over its whole load cell." },
];

// ---------------------------------------------------------------- the question
export interface NotchHinge {
  readonly id: "A" | "B" | "C" | "D";
  /** Neck thickness t, notch radius R and width b (out of plane), mm. */
  readonly t: Cited;
  readonly R: Cited;
  readonly b: Cited;
  /** Notch factors for bending and for axial load at the neck, with their sources. */
  readonly KtBend: Cited;
  readonly KtAxial: Cited;
}
export interface NotchStageFixture {
  readonly id: string;
  /** Leg length L (hinge centre to hinge centre) and width W (ground and coupler), mm. */
  readonly legLength: number;
  readonly width: number;
  /** The pen tip in the coupler's frame from hinge B (x along the coupler, y up), mm. */
  readonly pen: readonly [number, number];
  readonly hinges: readonly [NotchHinge, NotchHinge, NotchHinge, NotchHinge];
  readonly material: ElasticMaterial;
  /** The pen load: a unit direction and the peak force Fmax, N. The stroke is 0 → Fmax → 0. */
  readonly load: { readonly dir: readonly [number, number]; readonly max: number };
  /** What Ethel asks: travel along the load direction at least `reach` mm, sideways error within `straightness` µm
   *  over the whole stroke, and the pen back on its mark within `returnTol` µm. */
  readonly request: { readonly reach: number; readonly straightness: number; readonly returnTol: number };
  readonly life: LifeClaim;
  /** The validity gates no source fixes, declared by the caller with their sources (never defaulted; header). */
  readonly gates: NotchDeclaredGates;
}
/** A declared figure and where it came from. */
export interface DeclaredFigure { readonly value: number; readonly source: string }
export interface NotchDeclaredGates {
  /** The largest hinge rotation (rad) for which the caller takes the linear notch model as valid. */
  readonly rotationMax: DeclaredFigure;
  /** The fraction of k/(2R), the notch's softening load, that compressive force through a hinge may reach. */
  readonly axialRatioMax: DeclaredFigure;
}

export type NotchCellStatus = "certified" | "unresolved" | "out-of-range" | "model-validity" | "unstable" | "stability-unresolved";
export type NotchStop = "complete" | Exclude<NotchCellStatus, "certified">;
export interface NotchCellStored {
  readonly X: readonly Band[]; readonly Y: readonly (readonly number[])[]; readonly K: readonly Band[]; readonly end: readonly Band[];
  /** Pen tip (mm); along-stroke travel over the cell and at its end (mm); signed sideways error over the cell (µm). */
  readonly tip: readonly [Band, Band]; readonly along: Band; readonly alongEnd: Band; readonly error: Band;
  /** Reduced Hessian z_tᵀ·H·z_t and its ratio to the springs' alone. */
  readonly hess: Band; readonly ratio: Band;
  /** Hinge rotations A–D (rad), leg axial forces N1, N2 (N), stress at A+, A−, B+, B−, C+, C−, D+, D− (MPa). */
  readonly rot: readonly Band[]; readonly axial: readonly Band[]; readonly stress: readonly Band[];
}
export interface NotchCell { readonly from: number; readonly to: number; readonly status: NotchCellStatus; readonly stored?: NotchCellStored }
export interface NotchHingeStored { readonly id: string; readonly stored: { readonly rho: Band; readonly H: Band; readonly k: Band; readonly cap: Band } }
export interface NotchRowW { readonly id: ElasticRowId; readonly status: RowStatus; readonly limit: number; readonly unit: ElasticRow["unit"]; readonly stored: { readonly value: Band; readonly why: string } }
export interface NotchStageWitness {
  readonly schema: typeof NOTCH_STAGE_SCHEMA;
  readonly kind: "notch-stage";
  readonly fixture: NotchStageFixture;
  readonly factors: SafetyFactors;
  readonly assumes: readonly Assumption[];
  readonly travel: { readonly cells: readonly { readonly from: number; readonly to: number; readonly status: NotchCellStatus }[]; readonly stop: NotchStop;
    readonly returnRoute: { readonly start: { readonly cell: number; readonly load: number }; readonly end: { readonly cell: number; readonly load: number }; readonly via: "retrace" } };
  readonly equilibrium: { readonly hinges: readonly NotchHingeStored[]; readonly cells: readonly NotchCell[] };
  readonly stress: { readonly stored: { readonly histories: readonly StressHistory[] } };
  readonly rows: readonly NotchRowW[];
  readonly travelDigest: string;
  readonly equilibriumDigest: string;
  readonly rowsDigest: string;
  readonly digest: string;
  readonly storedDigest: string;
}
export interface NotchStageAnswer {
  readonly rows: readonly ElasticRow[];
  readonly stop: NotchStop;
  /** The load range certified from 0 (the solid line Ethel sees), N. */
  readonly certifiedTo: number;
  readonly cells: readonly NotchCell[];
  readonly histories: readonly StressHistory[];
  readonly witness: NotchStageWitness;
  readonly assumes: readonly Assumption[];
}

// ---------------------------------------------------------------- small helpers
const sha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
/** The declared view: every key named `stored` left out, at any depth. */
export function declaredView(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(declaredView);
  if (v !== null && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => k !== "stored").map(([k, x]) => [k, declaredView(x)]));
  return v;
}
const isBand = (x: unknown): x is Band => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === "number" && Number.isFinite(v)) && x[0] <= x[1];
const div = (a: I, b: I): I => mul(a, recip(b));
const hull = (a: I, b: I): I => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
const iabs = (a: I): I => (a[0] >= 0 ? a : a[1] <= 0 ? neg(a) : [0, Math.max(-a[0], a[1])]);
const midI = (x: I) => x[0] / 2 + x[1] / 2;
/** Stored enclosures are widened by 2^-36 relative (at least 2^-36 absolute) past the solver's own, so the checker's
 *  own arithmetic (a few ulps apart) lands inside. Krawczyk boxes X and preconditioners Y are stored exactly as used:
 *  they are hints, and the checker re-derives everything from them. */
const SW = 2 ** -36;
const store = (x: I): Band => [x[0] - SW * Math.max(1, Math.abs(x[0])), x[1] + SW * Math.max(1, Math.abs(x[1]))];
/**
 * The hair-edge rule. The checker confirms each stored enclosure only up to its SLACK (own ⊆ loose(stored), 2^-40),
 * so the truth is known to lie in loose(stored), not in stored. Every status (the cell gates, validity, stability,
 * reach, straightness) is therefore decided on loose(stored) on BOTH sides: the same floats through the same
 * comparisons, so a status at a hair edge re-derives the same, and the decision is sound for the checker's own
 * arithmetic. (Before: the solver judged its raw enclosures and some rows the stored ones, the checker its own;
 * a tolerance or limit set between them flipped a status and the checker refused an honest witness.)
 */
const SLACK = 2 ** -40;
export const loose = (y: Band | I): I => [y[0] - SLACK * Math.max(1, Math.abs(y[0])), y[1] + SLACK * Math.max(1, Math.abs(y[1]))];
/** The rows the checker grades in its own arithmetic (an allowable from Sy/ny, Goodman's sums): the solver only
 *  claims met or short past this hair; the checker accepts not_proven within its wider hair (notch-stage-witness). */
export const ROW_HAIR = 2 ** -34;

// ---------------------------------------------------------------- Paros–Weisbord, enclosed
/** g(s; ρ) = 2ρ(1 − s⁴)/(1 + (1 + 4ρ)s²)³ and its second s-derivative, over boxes. */
function pwG(s: I, rho: I): I {
  const s2 = sqr(s), D = add(pt(1), mul(add(pt(1), scale(4, rho)), s2));
  return div(mul(scale(2, rho), sub(pt(1), sqr(s2))), mul(sqr(D), D));
}
function pwG2(s: I, rho: I): I {
  const c = add(pt(1), scale(4, rho)), s2 = sqr(s), D = add(pt(1), mul(c, s2));
  const N = mul(scale(2, rho), sub(pt(1), sqr(s2))), N1 = scale(-8, mul(rho, mul(s2, s))), N2 = scale(-24, mul(rho, s2));
  const D1 = scale(2, mul(c, s)), D2 = scale(2, c);
  const iD = recip(D), iD3 = mul(sqr(iD), iD), iD4 = mul(iD3, iD), iD5 = mul(iD4, iD);
  const P1 = scale(-3, mul(iD4, D1)), P2 = sub(scale(12, mul(iD5, sqr(D1))), scale(3, mul(iD4, D2)));
  return add(add(mul(N2, iD3), scale(2, mul(N1, P1))), mul(N, P2));
}
/** ∂g/∂ρ = 2(1 − s⁴)(1 + s² − 8ρs²)/(1 + (1 + 4ρ)s²)⁴. */
function pwGr(s: I, rho: I): I {
  const s2 = sqr(s), D = add(pt(1), mul(add(pt(1), scale(4, rho)), s2)), D2 = sqr(D);
  return div(mul(scale(2, sub(pt(1), sqr(s2))), sub(add(pt(1), s2), scale(8, mul(rho, s2)))), sqr(D2));
}
/** The graded mesh on [0, 1]: s0 = 1/√(1 + 4ρ0), each cell h·(s + s0) wide. Any tiling of [0, 1] is sound. */
export function pwMesh(rho0: number, h = PW_STEP): number[] {
  const s0 = 1 / Math.sqrt(1 + 4 * rho0), nodes = [0];
  while (nodes[nodes.length - 1]! < 1) { const s = nodes[nodes.length - 1]!; nodes.push(Math.min(1, s + h * (s + s0))); }
  return nodes;
}
/** H(ρ) = ρ·Ĵ(ρ) over a band of ρ, enclosed (header). */
export function notchH(rho: I): I {
  const nodes = pwMesh(rho[0]), rm = midI(rho), r = pt(rm);
  let at: I = [0, 0], slope: I = [0, 0];
  for (let i = 0; i + 1 < nodes.length; i++) {
    const a = nodes[i]!, b = nodes[i + 1]!, w = sub(pt(b), pt(a)), cell: I = [a, b], m = scale(0.5, add(pt(a), pt(b)));
    at = add(at, add(mul(w, pwG(m, r)), mul(div(mul(sqr(w), w), pt(24)), pwG2(cell, r))));
    slope = add(slope, mul(w, pwGr(cell, rho)));
  }
  return add(at, mul(slope, sub(rho, r)));
}
/** The Paros–Weisbord compliance enclosure, rad per N·mm: C = 24·H(ρ)/(E·b·t²). */
export const notchCompliance = (E: I, b: I, t: I, R: I): I => div(scale(24, notchH(div(R, t))), mul(mul(E, b), sqr(t)));
/** Smith's bending Kt for a circular notch hinge, (1 + t/(2R))^(9/20) (Smith, "Flexures", 2000; reviewed in Yong, Lu
 *  & Handley, Rev. Sci. Instrum. 79, 2008), in intervals: a helper for building a cited band. */
export const notchKtSmith = (t: I, R: I): I => powI(add(pt(1), div(t, scale(2, R))), pt(0.45));
/** Neck surface strain from a hinge rotation: ε = Δ/(4H). Never through the stiffness. */
export const neckStrain = (rot: I, H: I): I => div(rot, scale(4, H));

// ---------------------------------------------------------------- fixture checks
export function notchFixtureProblem(f: NotchStageFixture): string | null {
  const fin = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  const cited = (c: Cited | undefined) => !!c && isBand(c.band) && c.band[0] > 0 && typeof c.source === "string" && c.source.length > 0;
  if (!f || typeof f !== "object") return "no fixture";
  if (!(fin(f.legLength) && f.legLength > 0 && fin(f.width) && f.width > 0)) return "leg length and width must be above 0";
  if (!(Array.isArray(f.pen) && f.pen.length === 2 && f.pen.every(fin))) return "the pen offset is two finite numbers";
  if (!(Array.isArray(f.hinges) && f.hinges.length === 4 && f.hinges.every((h, i) => h && h.id === "ABCD"[i]))) return "four hinges, A, B, C, D in order";
  for (const h of f.hinges) {
    if (![h.t, h.R, h.b, h.KtBend, h.KtAxial].every(cited)) return `hinge ${h.id}: t, R, b and both Kt must be cited bands above 0`;
    if (!(h.KtBend.band[0] >= 1 && h.KtAxial.band[0] >= 1)) return `hinge ${h.id}: a notch factor is at least 1`;
  }
  const m = f.material;
  if (!m || !cited(m.E)) return "the material's E must be a cited band above 0";
  const d = f.load?.dir;
  if (!(Array.isArray(d) && d.length === 2 && d.every(fin) && Math.abs(d[0] * d[0] + d[1] * d[1] - 1) < 1e-12)) return "the load direction is a unit vector";
  if (!(fin(f.load.max) && f.load.max > 0)) return "the peak load must be above 0";
  const q = f.request;
  if (!q || !(fin(q.reach) && q.reach > 0 && fin(q.straightness) && q.straightness >= 0 && fin(q.returnTol) && q.returnTol >= 0)) return "the request: reach above 0, tolerances at least 0";
  const g = f.gates, decl = (x: DeclaredFigure | undefined) => !!x && fin(x.value) && x.value > 0 && typeof x.source === "string" && x.source.length > 0;
  if (!g || !decl(g.rotationMax)) return "gates.rotationMax: the linear hinge's rotation limit (rad) must be declared with its source (no default)";
  if (!decl(g.axialRatioMax) || !(g.axialRatioMax.value <= 1)) return "gates.axialRatioMax: the compressive-load fraction of k/(2R), in (0, 1], must be declared with its source (no default)";
  return null;
}
/** Hinges whose t/R band leaves the cited range of the Paros–Weisbord model (header). */
export function notchOutOfRange(f: NotchStageFixture): string | null {
  for (const h of f.hinges) {
    const tr = div(h.t.band, h.R.band);
    if (!(tr[0] >= NOTCH_GATES.tOverRMin && tr[1] < NOTCH_GATES.tOverRMax)) return `hinge ${h.id}: t/R in [${tr[0].toPrecision(4)}, ${tr[1].toPrecision(4)}] leaves [${NOTCH_GATES.tOverRMin}, ${NOTCH_GATES.tOverRMax}), where the Paros–Weisbord compliance is within 5 % of FEA (${NOTCH_GATE_SOURCE})`;
  }
  return null;
}
/** The stage's assumptions: the fixed list plus the caller's declared gates, with their sources. */
export function notchAssumes(f: NotchStageFixture): Assumption[] {
  return [...NOTCH_STAGE_ASSUMES, { id: "notch-declared-gates", statement: `Declared by the caller, not cited here: the linear notch model holds for |Δ| ≤ ${f.gates.rotationMax.value} rad per hinge (${f.gates.rotationMax.source}); compressive force through a hinge stays ≤ ${f.gates.axialRatioMax.value}·k/(2R) (${f.gates.axialRatioMax.source}).` }];
}

// ---------------------------------------------------------------- the model
interface HingeP { readonly rho: I; readonly H: I; readonly k: I; readonly t: I; readonly b: I; readonly KtB: I; readonly KtA: I; readonly cap: Band }
interface Model { readonly L: number; readonly W: number; readonly px: number; readonly py: number; readonly d: readonly [number, number]; readonly E: I; readonly h: readonly HingeP[] }
function hingeParams(f: NotchStageFixture): HingeP[] {
  const E = f.material.E.band as I;
  return f.hinges.map((h) => {
    const t = h.t.band as I, R = h.R.band as I, b = h.b.band as I, rho = div(R, t);
    // The cited model error: H_PW·[1/1.05, 1/0.95] (header).
    const H = store(mul(notchH(rho), PW_ERROR_FACTOR)) as I;
    const k = div(mul(mul(E, b), sqr(t)), scale(24, H));
    // The notch's own buckling load, bounded below by a rigid bar the notch's length (2R) long pivoting on the
    // hinge's spring: k/(2R). (Any column of the same total bending compliance buckles at no less.)
    // The axial gate's cap, axialRatioMax·k/(2R), stored: the gate is judged on loose(stored) by solver and checker alike.
    const cap = store(scale(f.gates.axialRatioMax.value, div(k, scale(2, R))));
    return { rho, H, k, t, b, KtB: h.KtBend.band as I, KtA: h.KtAxial.band as I, cap };
  });
}
/** [1/(1 + e), 1/(1 − e)] for the cited |e| < NOTCH_PW_MODEL_ERROR, outward. */
const PW_ERROR_FACTOR: I = [recip(pt(1 + NOTCH_PW_MODEL_ERROR))[0], recip(pt(1 - NOTCH_PW_MODEL_ERROR))[1]];
const modelOf = (f: NotchStageFixture): Model => ({ L: f.legLength, W: f.width, px: f.pen[0], py: f.pen[1], d: f.load.dir, E: f.material.E.band as I, h: hingeParams(f) });

/** Hinge rotations from (φ1, φ2, ψ). */
const rotations = (z: readonly I[]): I[] => [neg(z[0]!), add(z[0]!, z[2]!), neg(add(z[1]!, z[2]!)), z[1]!];
/** KKT residual over a box z at loads F. */
function residual(m: Model, z: readonly I[], F: I): I[] {
  const [p1, p2, ps, lx, ly] = z as [I, I, I, I, I];
  const [kA, kB, kC, kD] = m.h.map((h) => h.k) as [I, I, I, I];
  const [dA, dB, dC, dD] = rotations(z) as [I, I, I, I];
  const c1 = cosI(p1), s1 = sinI(p1), c2 = cosI(p2), s2 = sinI(p2), cp = cosI(ps), sp = sinI(ps);
  const L = pt(m.L), W = pt(m.W);
  // ∂P/∂φ1 = L(cos φ1, −sin φ1); ∂P/∂ψ = (−px sin ψ − py cos ψ, px cos ψ − py sin ψ).
  const Pps: [I, I] = [sub(scale(-m.px, sp), scale(m.py, cp)), sub(scale(m.px, cp), scale(m.py, sp))];
  const work1 = mul(F, mul(L, sub(scale(m.d[0], c1), scale(m.d[1], s1))));
  const workS = mul(F, add(scale(m.d[0], Pps[0]), scale(m.d[1], Pps[1])));
  // Jg: g_x row (L cos φ1, −L cos φ2, −W sin ψ); g_y row (−L sin φ1, L sin φ2, W cos ψ).
  const r1 = add(sub(add(neg(mul(kA, dA)), mul(kB, dB)), work1), sub(mul(lx, mul(L, c1)), mul(ly, mul(L, s1))));
  const r2 = add(add(neg(mul(kC, dC)), mul(kD, dD)), add(neg(mul(lx, mul(L, c2))), mul(ly, mul(L, s2))));
  const r3 = add(sub(sub(mul(kB, dB), mul(kC, dC)), workS), add(neg(mul(lx, mul(W, sp))), mul(ly, mul(W, cp))));
  const g1 = sub(add(mul(L, s1), mul(W, sub(cp, pt(1)))), mul(L, s2));
  const g2 = sub(add(mul(L, c1), mul(W, sp)), mul(L, c2));
  return [r1, r2, r3, g1, g2];
}
/** The Hessian of the Lagrangian (3×3) and Jg (2×3) over a box. */
function lagrangian(m: Model, z: readonly I[], F: I): { H: I[][]; Jg: I[][]; springs: I[][] } {
  const [p1, p2, ps, lx, ly] = z as [I, I, I, I, I];
  const [kA, kB, kC, kD] = m.h.map((h) => h.k) as [I, I, I, I];
  const c1 = cosI(p1), s1 = sinI(p1), c2 = cosI(p2), s2 = sinI(p2), cp = cosI(ps), sp = sinI(ps);
  const L = pt(m.L), W = pt(m.W);
  const springs: I[][] = [[add(kA, kB), [0, 0], kB], [[0, 0], add(kC, kD), kC], [kB, kC, add(kB, kC)]];
  // −F·d·∇²P: ∇²P_x = diag(−L sin φ1, 0, −px cos ψ + py sin ψ), ∇²P_y = diag(−L cos φ1, 0, −px sin ψ − py cos ψ).
  const w11 = mul(F, mul(L, add(scale(m.d[0], s1), scale(m.d[1], c1))));
  const w33 = mul(F, add(scale(m.d[0], sub(scale(m.px, cp), scale(m.py, sp))), scale(m.d[1], add(scale(m.px, sp), scale(m.py, cp)))));
  // λ·∇²g: ∇²g_x = diag(−L sin φ1, L sin φ2, −W cos ψ), ∇²g_y = diag(−L cos φ1, L cos φ2, −W sin ψ).
  const l11 = neg(mul(L, add(mul(lx, s1), mul(ly, c1)))), l22 = mul(L, add(mul(lx, s2), mul(ly, c2))), l33 = neg(mul(W, add(mul(lx, cp), mul(ly, sp))));
  const H = springs.map((row) => row.slice());
  H[0]![0] = add(add(H[0]![0]!, w11), l11); H[1]![1] = add(H[1]![1]!, l22); H[2]![2] = add(add(H[2]![2]!, w33), l33);
  const Jg = [[mul(L, c1), neg(mul(L, c2)), neg(mul(W, sp))], [neg(mul(L, s1)), mul(L, s2), mul(W, cp)]];
  return { H, Jg, springs };
}
function jacobian(m: Model, z: readonly I[], F: I): I[][] {
  const { H, Jg } = lagrangian(m, z, F);
  const Z: I = [0, 0];
  return [
    [H[0]![0]!, H[0]![1]!, H[0]![2]!, Jg[0]![0]!, Jg[1]![0]!],
    [H[1]![0]!, H[1]![1]!, H[1]![2]!, Jg[0]![1]!, Jg[1]![1]!],
    [H[2]![0]!, H[2]![1]!, H[2]![2]!, Jg[0]![2]!, Jg[1]![2]!],
    [Jg[0]![0]!, Jg[0]![1]!, Jg[0]![2]!, Z, Z],
    [Jg[1]![0]!, Jg[1]![1]!, Jg[1]![2]!, Z, Z],
  ];
}
/** Quadratic form vᵀAv over intervals. */
const quad = (A: I[][], v: readonly I[]): I => {
  let s: I = [0, 0];
  for (let i = 0; i < v.length; i++) for (let j = 0; j < v.length; j++) s = add(s, mul(mul(v[i]!, A[i]![j]!), v[j]!));
  return s;
};
/** Reduced Hessian on the tangent space z_t = ∇g_x × ∇g_y, and its ratio to the springs' alone. */
function reducedHessian(m: Model, z: readonly I[], F: I): { hess: I; ratio: I } {
  const { H, Jg, springs } = lagrangian(m, z, F);
  const a = Jg[0]!, b = Jg[1]!;
  const t = [sub(mul(a[1]!, b[2]!), mul(a[2]!, b[1]!)), sub(mul(a[2]!, b[0]!), mul(a[0]!, b[2]!)), sub(mul(a[0]!, b[1]!), mul(a[1]!, b[0]!))];
  const hess = quad(H, t), sp = quad(springs, t);
  return { hess, ratio: div(hess, sp) };
}

// ---------------------------------------------------------------- Krawczyk (generic)
/** A square system over boxes, for the stage and for small test systems (the double well). */
export interface KktSystem { readonly n: number; residual(z: readonly I[], F: I): I[]; jacobian(z: readonly I[], F: I): I[][] }
function invert(A: number[][]): number[][] | null {
  const n = A.length, M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    if (!(Math.abs(M[p]![c]!) > 0)) return null;
    [M[c], M[p]] = [M[p]!, M[c]!];
    const piv = M[c]![c]!;
    for (let j = 0; j < 2 * n; j++) M[c]![j]! /= piv;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r]![c]!; if (f !== 0) for (let j = 0; j < 2 * n; j++) M[r]![j]! -= f * M[c]![j]!; }
  }
  return M.map((r) => r.slice(n));
}
const ptv = (x: readonly number[]): I[] => x.map((v) => pt(v));
/** The Krawczyk image K(X) = m − Y·r(m) + (I − Y·J(X))·(X − m), m the box's midpoint, loads F. */
export function krawczyk(sys: KktSystem, X: readonly I[], Y: readonly (readonly number[])[], F: I): I[] {
  const n = sys.n, m = X.map(midI), r = sys.residual(ptv(m), F), J = sys.jacobian(X, F), K: I[] = [];
  for (let i = 0; i < n; i++) {
    let v: I = pt(m[i]!);
    for (let j = 0; j < n; j++) v = sub(v, scale(Y[i]![j]!, r[j]!));
    for (let k = 0; k < n; k++) {
      let c: I = pt(i === k ? 1 : 0);
      for (let j = 0; j < n; j++) c = sub(c, scale(Y[i]![j]!, J[j]![k]!));
      v = add(v, mul(c, sub(X[k]!, pt(m[k]!))));
    }
    K.push(v);
  }
  return K;
}
const insideAll = (K: readonly I[], X: readonly I[]) => K.every((k, i) => inside(k, X[i]!));
/** Newton on the midpoint system at a point load, from a guess. */
function newton(sys: KktSystem, z0: readonly number[], F: number): number[] | null {
  let z = z0.slice();
  for (let it = 0; it < 40; it++) {
    const r = sys.residual(ptv(z), pt(F)).map(midI), Jm = sys.jacobian(ptv(z), pt(F)).map((row) => row.map(midI)), Y = invert(Jm);
    if (!Y) return null;
    const dz = Y.map((row) => row.reduce((s, y, j) => s + y * r[j]!, 0));
    z = z.map((v, i) => v - dz[i]!);
    if (!z.every(Number.isFinite)) return null;
    if (dz.every((d, i) => Math.abs(d) <= 1e-15 * Math.max(1, Math.abs(z[i]!)))) break;
  }
  return z;
}
export interface Certified { readonly X: I[]; readonly Y: number[][]; readonly K: I[] }
/**
 * Certify a box for loads F around a guess: Newton at mid F, Y the inverse Jacobian there, then ε-inflation until
 * K(X) ⊂ int X. `seed` (a box that must fit inside, e.g. the last cell's end enclosure) joins the result to the path.
 */
export function certifyBox(sys: KktSystem, guess: readonly number[], F: I, seed?: readonly I[]): Certified | null {
  const zm = newton(sys, guess, midI(F));
  if (!zm) return null;
  const Y = invert(sys.jacobian(ptv(zm), pt(midI(F))).map((row) => row.map(midI)));
  if (!Y) return null;
  let X: I[] = zm.map((v) => [v, v] as I);
  if (seed) X = X.map((x, i) => hull(x, seed[i]!));
  // ε-inflation: the next box is the last image (joined to the seed), widened 10 % and a hair.
  const grow = (x: I): I => { const r = (x[1] - x[0]) / 2, c = midI(x), w = 1.1 * r + 1e-12 * Math.max(1, Math.abs(c)); return [c - w, c + w]; };
  X = X.map(grow);
  for (let it = 0; it < 30; it++) {
    const K = krawczyk(sys, X, Y, F);
    if (!K.every((k) => k[0] <= k[1] && Number.isFinite(k[0]) && Number.isFinite(k[1]))) return null;
    if (insideAll(K, X)) return { X, Y, K };
    X = K.map((k, i) => grow(seed ? hull(k, seed[i]!) : hull(k, [zm[i]!, zm[i]!])));
  }
  return null;
}
/** Whether two certified roots are one root: both enclosures inside one box certified (K ⊂ int X) at their common
 *  load. Overlapping boxes alone prove nothing; two stable roots at one load are two roots. */
export function sameRoot(sys: KktSystem, a: readonly I[], b: readonly I[], F: number): boolean {
  const both = a.map((x, i) => hull(x, b[i]!));
  const grow = (x: I): I => { const r = (x[1] - x[0]) / 2, c = midI(x), w = 1.1 * r + 1e-12 * Math.max(1, Math.abs(c)); return [c - w, c + w]; };
  let X = both.map(grow);
  for (let it = 0; it < 30; it++) {
    const Y = invert(sys.jacobian(ptv(X.map(midI)), pt(F)).map((row) => row.map(midI)));
    if (!Y) return false;
    const K = krawczyk(sys, X, Y, pt(F));
    if (!K.every((k) => k[0] <= k[1] && Number.isFinite(k[0]) && Number.isFinite(k[1]))) return false;
    if (insideAll(K, X)) return true;
    X = K.map((k, i) => grow(hull(k, both[i]!)));
  }
  return false;
}

// ---------------------------------------------------------------- the path
interface CellOut { from: number; to: number; status: NotchCellStatus; stored?: NotchCellStored; endMid?: number[] }
const stageSystem = (m: Model): KktSystem => ({ n: 5, residual: (z, F) => residual(m, z, F), jacobian: (z, F) => jacobian(m, z, F) });
/** Everything a cell's rows read, from its root enclosure K, end enclosure and loads. */
function cellValues(m: Model, home: readonly [I, I], K: readonly I[], end: readonly I[], F: I) {
  const tipOf = (z: readonly I[]): [I, I] => {
    const c1 = cosI(z[0]!), s1 = sinI(z[0]!), cp = cosI(z[2]!), sp = sinI(z[2]!);
    return [add(scale(m.L, s1), sub(scale(m.px, cp), scale(m.py, sp))), add(scale(m.L, c1), add(scale(m.px, sp), scale(m.py, cp)))];
  };
  const tip = tipOf(K), tipEnd = tipOf(end);
  const rel = (p: [I, I]): [I, I] => [sub(p[0], home[0]), sub(p[1], home[1])];
  const [ux, uy] = m.d;
  const along = (p: [I, I]) => { const q = rel(p); return add(scale(ux, q[0]), scale(uy, q[1])); };
  const sideways = (p: [I, I]) => { const q = rel(p); return add(scale(-uy, q[0]), scale(ux, q[1])); };
  const rot = rotations(K);
  const e1: [I, I] = [sinI(K[0]!), cosI(K[0]!)], e2: [I, I] = [sinI(K[1]!), cosI(K[1]!)];
  const lam: [I, I] = [K[3]!, K[4]!];
  const N2 = add(mul(lam[0], e2[0]), mul(lam[1], e2[1]));
  const N1 = add(mul(sub(scale(ux, F), lam[0]), e1[0]), mul(sub(scale(uy, F), lam[1]), e1[1]));
  const axialOf = [N1, N1, N2, N2];
  const stress: I[] = [];
  m.h.forEach((h, i) => {
    const bend = mul(mul(h.KtB, m.E), neckStrain(rot[i]!, h.H));
    const ax = mul(h.KtA, div(axialOf[i]!, mul(h.b, h.t)));
    stress.push(add(bend, ax), add(neg(bend), ax));
  });
  return { tip, along: along(tip), alongEnd: along(tipEnd), error: scale(1000, sideways(tip)), rot, axial: [N1, N2], stress };
}
/** The gates and validity on a cell: "ok", or a status with "definite" when the whole cell is past the gate. */
function judgeCell(m: Model, f: NotchStageFixture, v: { rot: readonly I[]; axial: readonly I[]; stress: readonly I[] }): { status: NotchCellStatus; definite: boolean } {
  for (const r of v.rot) {
    const a = iabs(r);
    const rmax = f.gates.rotationMax.value;
    if (a[1] > rmax) return { status: "out-of-range", definite: a[0] > rmax };
  }
  for (let i = 0; i < 4; i++) {
    const N = v.axial[i < 2 ? 0 : 1]!, comp: I = [Math.max(0, -N[1]), Math.max(0, -N[0])], cap = loose(m.h[i]!.cap);
    if (comp[1] > cap[0]) return { status: "out-of-range", definite: comp[0] > cap[1] };
  }
  const rl = f.material.reversibleLimit, lim = rl && isBand(rl.band) && rl.band[0] > 0 && typeof rl.source === "string" && rl.source.length > 0 ? rl.band : null;
  if (lim) {
    let peak: I = [0, 0];
    for (const s of v.stress) peak = [Math.max(peak[0], iabs(s)[0]), Math.max(peak[1], iabs(s)[1])];
    if (peak[1] > lim[0]) return { status: "model-validity", definite: peak[0] > lim[1] };
  }
  return { status: "certified", definite: false };
}

function tracePath(f: NotchStageFixture, m: Model): CellOut[] {
  const sys = stageSystem(m), Fmax = f.load.max, home: [I, I] = [pt(m.px), add(pt(m.L), pt(m.py))];
  const cells: CellOut[] = [];
  let guess = [0, 0, 0, 0, 0], seed: I[] | undefined = [pt(0), pt(0), pt(0), pt(0), pt(0)];
  const queue: [number, number, number][] = [];
  for (let i = NOTCH_CELLS - 1; i >= 0; i--) queue.push([(Fmax * i) / NOTCH_CELLS, (Fmax * (i + 1)) / NOTCH_CELLS, 0]);
  while (queue.length) {
    const [a, b, depth] = queue.pop()!;
    const F: I = [a, b];
    const split = () => { const c = (a + b) / 2; queue.push([c, b, depth + 1], [a, c, depth + 1]); };
    const cert = certifyBox(sys, guess, F, seed);
    let endK: I[] | null = null;
    if (cert) { const e = krawczyk(sys, cert.X, cert.Y, pt(b)); if (insideAll(e, cert.X)) endK = e; }
    if (!cert || !endK) {
      if (depth < NOTCH_MAX_DEPTH) { split(); continue; }
      cells.push({ from: a, to: b, status: "unresolved" });
      break;
    }
    const v = cellValues(m, home, cert.K, endK, F);
    const { hess, ratio } = reducedHessian(m, cert.K, F);
    // Judged on loose(stored) (the hair-edge rule above), exactly as the checker judges.
    const L = (x: I) => loose(store(x));
    let status = judgeCell(m, f, { rot: v.rot.map(L), axial: v.axial.map(L), stress: v.stress.map(L) });
    const hj = L(hess);
    if (status.status === "certified" && !(hj[0] > 0)) status = { status: hj[1] < 0 ? "unstable" : "stability-unresolved", definite: hj[1] < 0 };
    if (status.status !== "certified" && !status.definite && depth < NOTCH_MAX_DEPTH) { split(); continue; }
    cells.push({
      from: a, to: b, status: status.status, endMid: endK.map(midI),
      stored: {
        X: cert.X.map((x) => [x[0], x[1]] as Band), Y: cert.Y, K: cert.K.map(store), end: endK.map(store),
        tip: [store(v.tip[0]), store(v.tip[1])], along: store(v.along), alongEnd: store(v.alongEnd), error: store(v.error),
        hess: store(hess), ratio: store(ratio), rot: v.rot.map(store), axial: v.axial.map(store), stress: v.stress.map(store),
      },
    });
    if (status.status !== "certified") break;
    guess = endK.map(midI); seed = endK;
  }
  return cells;
}

// ---------------------------------------------------------------- rows
const POINTS = ["A+", "A-", "B+", "B-", "C+", "C-", "D+", "D-"];
/** The histories: per face, one sample per evidence cell going up, then the same cells coming down. */
export function notchHistories(cells: readonly NotchCell[]): StressHistory[] {
  const ev = cells.filter((c) => c.stored && (c.status === "certified" || c.status === "model-validity"));
  return POINTS.map((p, j) => {
    const up = ev.map((c) => c.stored!.stress[j]!);
    return { point: p, convention: "tension +; the '+' face is stretched by a positive (ccw) hinge rotation", samples: [...up, ...up.slice().reverse()], cyclesPerUnit: 1 };
  });
}
/** A material row graded in arithmetic the checker does not share (Sy/ny, Langer's allowable, Goodman's sums) claims
 *  met or short only past ROW_HAIR: within it the status is not settled, and says so. */
function hairRow(r: ElasticRow, f: NotchStageFixture, factors: SafetyFactors): ElasticRow {
  if (r.status === "not_proven" || !(r.id === "design-margin-yield" || r.id === "first-cycle-yield" || r.id === "fatigue")) return r;
  const allow: I = r.id === "fatigue" ? [1, 1] : div(f.material.Sy.band as I, pt(factors.ny!));
  const w = (x: I): I => [x[0] - ROW_HAIR * Math.max(1, Math.abs(x[0])), x[1] + ROW_HAIR * Math.max(1, Math.abs(x[1]))];
  const v = w(r.value as I), a = w(allow);
  const ok = r.status === "met" ? v[1] <= a[0] : v[0] > a[1];
  return ok ? r : { ...r, status: "not_proven", why: `${r.why}; within a hair (2^-34 relative) of the allowable: not settled` };
}
/** The rows, from the cells and histories alone (the checker restates this). */
export function notchRows(f: NotchStageFixture, factors: SafetyFactors, cells: readonly NotchCell[], stop: NotchStop, histories: readonly StressHistory[]): ElasticRow[] {
  const q = f.request, complete = stop === "complete";
  const good = cells.filter((c) => c.status === "certified");
  const lastTo = good.length ? good[good.length - 1]!.to : 0;
  const rows: ElasticRow[] = [];
  // trace-reach
  {
    const ae = (c: NotchCell): Band => loose(c.stored!.alongEnd) as Band;
    const last = good.length ? ae(good[good.length - 1]!) : undefined;
    const hit = good.find((c) => ae(c)[0] >= q.reach);
    if (complete && last && last[0] >= q.reach) rows.push({ id: "trace-reach", status: "met", value: last, limit: q.reach, unit: "mm", why: `travel at Fmax = ${f.load.max} N` });
    else if (complete && last && last[1] < q.reach) rows.push({ id: "trace-reach", status: "short", value: last, limit: q.reach, unit: "mm", why: `the whole stroke to the drive limit Fmax = ${f.load.max} N travels less than the reach` });
    else if (hit) rows.push({ id: "trace-reach", status: "met", value: ae(hit), limit: q.reach, unit: "mm", why: `reach passed at F = ${hit.to} N, before the proof stopped (${stop})` });
    else rows.push({ id: "trace-reach", status: "not_proven", value: last ?? [0, 0], limit: q.reach, unit: "mm", why: complete ? "the travel at Fmax straddles the reach" : `the proof stopped at F = ${lastTo} N (${stop}) short of the reach` });
  }
  // trace-straightness
  {
    let worst: Band = [0, 0];
    const err = (c: NotchCell): I => iabs(loose(c.stored!.error));
    for (const c of good) { const e = err(c); worst = [Math.max(worst[0], e[0]), Math.max(worst[1], e[1])]; }
    const witness = good.find((c) => err(c)[0] > q.straightness);
    if (witness) rows.push({ id: "trace-straightness", status: "short", value: err(witness) as Band, limit: q.straightness, unit: "um", why: `witnessed excursion over F ∈ [${witness.from}, ${witness.to}] N` });
    else if (complete && worst[1] <= q.straightness) rows.push({ id: "trace-straightness", status: "met", value: worst, limit: q.straightness, unit: "um", why: `every one of ${good.length} cells of the stroke, interior included` });
    else rows.push({ id: "trace-straightness", status: "not_proven", value: worst, limit: q.straightness, unit: "um", why: complete ? "some cell's sideways error straddles the tolerance" : `the proof stopped at F = ${lastTo} N (${stop}): the rest of the line is unresolved` });
  }
  // material rows (validity first), stability
  // Graded on loose(stored samples), as the checker grades (the hair-edge rule).
  const graded = histories.map((h) => ({ ...h, samples: h.samples.map((x) => loose(x) as Band) }));
  const cycles: StressCycle[] = [];
  for (const h of graded) { const r = reduceHistory(h); if (r.ok) cycles.push(r.cycle); }
  let peak: I = [0, 0];
  for (const h of graded) for (const s of h.samples) { const a = iabs(s as I); peak = [Math.max(peak[0], a[0]), Math.max(peak[1], a[1])]; }
  let mat = materialRows({ material: f.material, factors, peak, cycles, life: f.life }).map((r) => hairRow(r, f, factors));
  if (!complete) mat = mat.map((r) => (r.status === "met" ? { ...r, status: "not_proven" as const, why: `${r.why}; but the stroke is certified only to F = ${lastTo} N (${stop})` } : r));
  // return-home
  {
    const validity = mat[0]!;
    if (complete && validity.status === "met") rows.push({ id: "return-home", status: q.returnTol >= 0 ? "met" : "not_proven", value: [0, 0], limit: q.returnTol, unit: "um", why: "one connected, stable, certified branch from cell 0 to Fmax, retraced on unloading: start and end are the same root in cell 0's uniqueness box, for the same specimen" });
    else rows.push({ id: "return-home", status: "not_proven", value: [0, 0], limit: q.returnTol, unit: "um", why: !complete ? `the stroke is certified only to F = ${lastTo} N (${stop}): the way home is unresolved` : `model-validity is ${validity.status}: past the reversible limit the return is not proven` });
  }
  rows.push(...mat);
  // stability
  {
    let r: Band = [Infinity, Infinity];
    for (const c of cells) if (c.stored && (c.status === "certified" || c.status === "unstable" || c.status === "stability-unresolved")) r = [Math.min(r[0], c.stored.ratio[0]), Math.min(r[1], c.stored.ratio[1])];
    if (!Number.isFinite(r[0])) r = [0, 0];
    const bad = cells.find((c) => c.status === "unstable");
    if (bad) rows.push({ id: "stability", status: "short", value: bad.stored!.ratio, limit: 0, unit: "ratio", why: `reduced Hessian proven ≤ 0 over F ∈ [${bad.from}, ${bad.to}] N: stationary, not stable` });
    else if (complete) rows.push({ id: "stability", status: "met", value: r, limit: 0, unit: "ratio", why: "reduced Hessian (ratio to the springs' alone) above 0 in every cell: a strict local minimum all the way" });
    else rows.push({ id: "stability", status: "not_proven", value: r, limit: 0, unit: "ratio", why: `the stroke is certified only to F = ${lastTo} N (${stop})` });
  }
  // Reach and the stability margin read "≥" (elastic-types `sense`); every other row reads "≤".
  return rows.map((r) => (r.id === "trace-reach" || r.id === "stability" ? { ...r, sense: "ge" as const } : r));
}

// ---------------------------------------------------------------- the answer
export const notchDigests = (w: Omit<NotchStageWitness, "travelDigest" | "equilibriumDigest" | "rowsDigest" | "digest" | "storedDigest">) => {
  const travelDigest = sha(declaredView(w.travel)), equilibriumDigest = sha(declaredView(w.equilibrium)), rowsDigest = sha(declaredView({ rows: w.rows, stress: w.stress }));
  const digest = sha({ schema: w.schema, kind: w.kind, fixture: w.fixture, factors: w.factors, assumes: w.assumes, travelDigest, equilibriumDigest, rowsDigest });
  const storedDigest = sha({ ...w, travelDigest, equilibriumDigest, rowsDigest });
  return { travelDigest, equilibriumDigest, rowsDigest, digest, storedDigest };
};

const refusalRows = (why: string): ElasticRow[] =>
  (["trace-reach", "trace-straightness", "return-home", "model-validity", "design-margin-yield", "first-cycle-yield", "fatigue", "stability"] as const).map((id) => ({
    id, status: "not_proven", value: [0, 0], limit: 0, unit: id === "trace-reach" ? "mm" : id.startsWith("trace") || id === "return-home" ? "um" : id === "fatigue" || id === "stability" ? "ratio" : "MPa", why,
    refused: true, ...(id === "trace-reach" || id === "stability" ? { sense: "ge" } : {}),
  }));

/** Prove the stage's rows for one stroke under the declared load. `factors` are decision inputs (never defaulted). */
export function checkNotchStage(f: NotchStageFixture, factors: SafetyFactors): NotchStageAnswer {
  const bad = notchFixtureProblem(f);
  if (bad) throw new Error(`notch stage: ${bad}`);
  const assumes = notchAssumes(f);
  const range = notchOutOfRange(f);
  let cells: NotchCell[], stop: NotchStop, rows: ElasticRow[], histories: StressHistory[];
  let hinges: NotchHingeStored[];
  if (range) {
    cells = []; stop = "out-of-range"; histories = []; hinges = f.hinges.map((h) => ({ id: h.id, stored: { rho: [0, 0], H: [0, 0], k: [0, 0], cap: [0, 0] } }));
    rows = refusalRows(`model-out-of-range: ${range}`);
  } else {
    const m = modelOf(f);
    hinges = m.h.map((h, i) => ({ id: f.hinges[i]!.id, stored: { rho: store(h.rho), H: h.H as Band, k: store(h.k), cap: h.cap } }));
    const traced = tracePath(f, m);
    cells = traced.map((c) => (c.stored ? { from: c.from, to: c.to, status: c.status, stored: c.stored } : { from: c.from, to: c.to, status: c.status }));
    const last = cells[cells.length - 1];
    stop = last && last.status !== "certified" ? last.status : last && last.to === f.load.max ? "complete" : "unresolved";
    histories = notchHistories(cells);
    rows = notchRows(f, factors, cells, stop, histories);
  }
  const body = {
    schema: NOTCH_STAGE_SCHEMA as typeof NOTCH_STAGE_SCHEMA, kind: "notch-stage" as const, fixture: f, factors, assumes,
    travel: { cells: cells.map((c) => ({ from: c.from, to: c.to, status: c.status })), stop, returnRoute: { start: { cell: 0, load: 0 }, end: { cell: 0, load: 0 }, via: "retrace" as const } },
    equilibrium: { hinges, cells },
    stress: { stored: { histories } },
    rows: rows.map((r) => ({ id: r.id, status: r.status, limit: r.limit, unit: r.unit, stored: { value: r.value, why: r.why } })),
  };
  const witness: NotchStageWitness = { ...body, ...notchDigests(body) };
  const certifiedTo = cells.filter((c) => c.status === "certified").reduce((x, c) => Math.max(x, c.to), 0);
  return { rows, stop, certifiedTo, cells, histories, witness, assumes };
}
/** Whether a stored witness answers this exact fixture and these factors. */
export const notchStageCurrent = (w: NotchStageWitness, f: NotchStageFixture, factors: SafetyFactors) => canonicalJson(w.fixture) === canonicalJson(f) && canonicalJson(w.factors) === canonicalJson(factors);
/** Test access to the stage's system (a single cell's certificate and reduced Hessian, e.g. past a bifurcation). */
export function stageCell(f: NotchStageFixture, F: I, guess: readonly number[]): { cert: Certified | null; hess: I | null } {
  const m = modelOf(f), sys = stageSystem(m), cert = certifyBox(sys, guess, F);
  return { cert, hess: cert ? reducedHessian(m, cert.K, F).hess : null };
}
