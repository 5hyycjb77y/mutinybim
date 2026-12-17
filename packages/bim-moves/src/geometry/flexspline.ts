// SPDX-License-Identifier: Apache-2.0
/**
 * The strain-wave flexspline (census row M356) as a PRESCRIBED-SHAPE study of 2D-ring rim bending (round 18).
 * flexspline-witness.ts re-derives every number with zero imports.
 *
 * The study. A thin elastic ring (mean radius R0, rim thickness t, face width b, root thickness t_r under the
 * teeth, z_f external teeth) is held to a 2-lobe wave generator's ellipse: major semi-axis a = R0 + w0, radial
 * displacement w(θ) = w0·cos 2θ to first order. It is a prescribed shape, not a solved one: where holding the ring
 * to it would need a pull, the real ring lifts off and this study says so instead of pretending.
 *
 * Adversarial review §B, the five traps:
 *  1. Cycles. A 2-lobe wave generator passes each material point twice per relative turn, so each point sees two
 *     stress cycles per relative turn. With the circular spline fixed the flexspline turns −(z_c − z_f)/z_f per input
 *     turn (opposite hand), so the wave generator turns 1 + 2/z_f = z_c/z_f relative to it: 2·z_c/z_f cycles per input
 *     turn, exactly (the review's ≈ 2(1 − 2/z_f) has the sign of the flexspline's turn reversed). With the flexspline
 *     fixed the relative turn is the input turn: exactly 2.
 *  2. Contact holds. Holding the n = 2 shape needs the radial line load q(θ) = 9·EI·w0·cos 2θ / R0⁴ (energy:
 *     U = (EI/2)∫Δκ² ds = 9π·EI·w0²/(2R0³), and ∂U/∂w0 = q0·π·R0). It is negative, a pull, on |θ| ∈ (45°, 135°). A
 *     bearing cannot pull, so "contact-holds" is short there, witnessed per cell; the imposed ellipse is then not the
 *     free shape, and the stress history is labelled "prescribed-shape study only" (Astra's pre-round review §6).
 *  3. Inextensible neutral axis. The perimeter is conserved: the minor semi-axis b solves P(a, b) = 2π·R0
 *     (Gauss–Kummer series, enclosed with its tail), pulling in about w0²/(2R0) past the naive R0 − w0. The
 *     minor-axis tooth clearance is given both ways, with the difference.
 *  4. Plane strain and the tooth root. For b/t at or above the declared wide-rim ratio the modulus is E/(1 − ν²);
 *     below it the modulus is enclosed between E and E/(1 − ν²). The declared, cited K_f multiplies the root stress
 *     on root thickness t_r, and the declared transmitted torque's shear; they combine by von Mises.
 *  5. Cup effects (the open end's coning, the rear diaphragm) are out of scope, in `assumes`.
 *
 * Stress, from strain (never via stiffness): Δκ = 3·w0·cos 2θ / R0² (Timoshenko & Gere, Theory of Elastic
 * Stability, 2nd ed. 1961, §7.1: 1/ρ − 1/R = (w + d²w/dθ²)/R² for inward w), the outer root fibre's strain is
 * (t_r/2)·Δκ, and σ = K_f·E′·(t_r/2)·Δκ, signed, tension positive. At a fixed material point (the outer tooth root
 * at a declared angle) the history starts as the major axis passes it and runs one stress cycle, half a relative
 * turn: σ_k = A·cos(2πk/N) ± A_rem, k = 0..N, A = K_f·E′·3·w0·t_r/(2R0²). Never rectified.
 *
 * The linear term's remainder, enclosed (round 18 close-out). With ε = w0/R0 the exact curvature differs from
 * (1 + 3ε·cos 2θ)/R0 by O(ε²): about +4 % at the major vertex and −3 % at the minor at ε = 0.02. Over the declared
 * gate's whole range ε ∈ [0, smallW0] it is bounded, for two exact shapes at once:
 *   - the perimeter-conserving ellipse, a = R0(1 + ε), b = R0(1 − ε − βε²), β ∈ [0, 1] (the bracket's own bound,
 *     checked), κ(t) = ab/(a²sin²t + b²cos²t)^{3/2} in its parameter t;
 *   - the polar curve r = R0(1 + ε·cos 2θ), κ = (r² + 2r′² − r·r″)/(r² + r′²)^{3/2}.
 * Each f = R0·κ − 1 − 3ε·cos 2t has f(0) = f′(0) = 0 in ε, so |f| ≤ C·ε², C ≥ sup |f″|/2 over ε ∈ [0, smallW0] and
 * every angle: enclosed by second-order Taylor arithmetic in intervals (value, first and second ε-derivative) over a
 * grid of ε and angle cells. A material point is not at its reference angle θ0 on the ellipse: the vertices are
 * fixed (symmetry and an inextensible rim), each quarter's arc is conserved, so |t − θ0| ≤ (π/4)·ε′/(1 − ε′),
 * ε′ = ε + ε², and the linear term moves by at most 3ε·2|t − θ0|. Together
 *   |Δκ_true − 3ε·cos 2θ0/R0| ≤ rem = (C·ε² + (3π/2)·ε·ε′/(1 − ε′)) / R0,
 * and every sample, the peaks and the von Mises gate are widened by A_rem = K_f·E′·(t_r/2)·rem (stored in the
 * witness as `remainder`, re-derived by the checker).
 *
 * Gates (each a declared limit, never defaulted): thin ring max(t, t_r)/R0, small w0/R0 (the linear curvature
 * change), and linear elastic (peak von Mises within the material's reversible limit, no factor). Outside any one:
 * stop "model-out-of-range", every row not proven, no stress history.
 *
 * Arithmetic: outward-rounded intervals (interval.ts's + − × ÷ only); cos by its Taylor series with the remainder
 * enclosed, √ by Newton from + − × ÷ then checked by squaring. No engine trig anywhere, so every stored number is
 * the same bytes on every engine and the digest hashes the witness whole.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import type { Band, Cited, ElasticMaterial, RowStatus, StressHistory } from "./elastic-types";
import { add, mul, pt, recip, scale, sqr, sub, type I } from "./interval";
import type { Assumption } from "./moves-answer";

export const FLEXSPLINE_SCHEMA = "mutiny.flexspline/2";
export const FLEXSPLINE_STUDY = "PRESCRIBED-SHAPE study";
export const FLEXSPLINE_SCOPE = "2D-ring rim bending";
export const PRESCRIBED_ONLY = "prescribed-shape study only";
export const FREE_SHAPE = "free shape: contact holds";

export interface FlexsplineFixture {
  readonly id: string;
  /** mm. R0 the neutral axis's mean radius, t the rim, tr the root thickness under the teeth, b the face width. */
  readonly ring: { readonly R0: number; readonly t: number; readonly tr: number; readonly b: number };
  /** z_c − z_f must be 2 (two lobes). Tip radii in mm, undeformed, as tolerance bands. `clearance` is the least
   *  radial gap (mm) at which the teeth count as disengaged at the minor axis. */
  readonly teeth: {
    readonly zf: number; readonly zc: number; readonly fixed: "circular-spline" | "flexspline";
    readonly flexTipRadius: Band; readonly circularTipRadius: Band; readonly clearance: number;
  };
  /** The radial amplitude w0 (mm) at the major axis, > 0. */
  readonly waveGenerator: { readonly w0: number };
  readonly material: ElasticMaterial;
  /** The fatigue notch factor at the tooth root, declared and cited. */
  readonly Kf: Cited;
  /** Transmitted torque, N·mm, steady over the cycle. */
  readonly torque: Band;
  /** The material point: the outer tooth root at this angle (degrees) on the flexspline. */
  readonly point: { readonly id: string; readonly angleDeg: number };
  /** Declared rules: b/t at or above `wideRim` takes plane strain; max(t, t_r)/R0 ≤ `thinRing`; w0/R0 ≤ `smallW0`. */
  readonly rules: { readonly wideRim: number; readonly thinRing: number; readonly smallW0: number };
  /** Contact cells round the ring and stress samples over one cycle: each a power of two, at least 8. */
  readonly resolution: { readonly contactCells: number; readonly samples: number };
}

export type GateStatus = "in" | "out" | "edge";
export interface FlexGate { readonly id: "thin-ring" | "small-w0" | "linear-elastic"; readonly value: Band; readonly limit: Band; readonly status: GateStatus }
export type FlexRowId = "contact-holds" | "minor-axis-clearance";
export interface FlexRow {
  readonly id: FlexRowId;
  readonly status: RowStatus;
  readonly value: Band | null;
  readonly limit: number;
  readonly unit: "N/mm" | "mm";
  /** Every row here is judged on the prescribed shape. */
  readonly basis: "prescribed-shape";
  readonly why: string;
}
export interface FlexPeaks {
  /** Signed extremes of σ over the cycle (MPa): max = A ± A_rem, min = −(A ± A_rem): cos 2θ sweeps [−1, 1], and the
   *  exact curvature lies within the remainder of the linear one. */
  readonly max: Band;
  readonly min: Band;
  /** The steady torque shear K_f·T/(2π·R0²·t_r), MPa. */
  readonly shear: Band;
  /** max over the cycle of √(σ² + 3τ²). */
  readonly vonMises: Band;
  /** Shigley's split (Mechanical Engineering Design, §6-14): σa = (max − min)/2, σm = (max + min)/2, and the
   *  von Mises mean √(σm² + 3τ²), the shear being steady. One specimen throughout (max and min share A), so σm lies
   *  in ±A_rem (0 for the linear term alone) and σa in A ± A_rem. */
  readonly alternating: Band;
  readonly mean: Band;
  readonly meanEquivalent: Band;
}
export interface FlexHistory {
  readonly label: typeof PRESCRIBED_ONLY | typeof FREE_SHAPE;
  readonly history: StressHistory;
  readonly peaks: FlexPeaks;
}
export interface FlexContact {
  readonly cells: number;
  /** The required radial line load (N/mm, outward positive) over each cell [360j/M, 360(j+1)/M] degrees. */
  readonly q: readonly Band[];
  /** Arcs (degrees) made of cells where q is proven negative: the bearing would have to pull. */
  readonly pullArcs: readonly Band[];
  /** Arcs (degrees) made of cells where q is proven ≥ 0: the bearing pushes. */
  readonly pushArcs: readonly Band[];
}
export interface FlexClearance {
  /** The minor semi-axis of the neutral axis: naive R0 − w0, and the perimeter-conserving bracket. */
  readonly bNaive: Band;
  readonly bInextensible: Band;
  /** The ring's perimeter: on the naive ellipse, on the bracket's two ends, and the target 2π·R0. */
  readonly perimeterNaive: Band;
  readonly perimeterAtBracket: readonly [Band, Band];
  readonly perimeterTarget: Band;
  /** Radial gap between the circular spline's tooth tips and the flexspline's at the minor axis, mm. */
  readonly naive: Band;
  readonly inextensible: Band;
  readonly difference: Band;
  /** Tooth overlap at the major axis (flexspline tip past the circular spline's tip), mm: information. */
  readonly engagementMajor: Band;
}
export interface FlexCycles {
  readonly fixed: "circular-spline" | "flexspline";
  /** Wave-generator turns relative to the flexspline per input turn, and stress cycles per input turn: "p/q". */
  readonly relativePerInput: string;
  readonly cyclesPerInput: string;
  /** cyclesPerInput as the nearest double. */
  readonly cyclesPerUnit: number;
}
export type FlexStop = "studied" | "model-out-of-range" | "refused";
/** The enclosed remainder of the linear curvature term (header). */
export interface FlexRemainder {
  /** The gate's range of ε = w0/R0 the bound holds over, and the fixture's own ε. */
  readonly epsilonMax: number;
  readonly epsilon: Band;
  /** C ≥ sup |f″|/2 over the range, for the ellipse and the polar curve (dimensionless). */
  readonly C: Band;
  /** rem (1/mm): the bound on |Δκ_true − Δκ_linear| at a material point; and A_rem (MPa). */
  readonly kappa: Band;
  readonly stress: Band;
}
export interface FlexsplineWitness {
  readonly schema: typeof FLEXSPLINE_SCHEMA;
  readonly study: typeof FLEXSPLINE_STUDY;
  readonly scope: typeof FLEXSPLINE_SCOPE;
  readonly fixture: FlexsplineFixture;
  readonly assumes: readonly Assumption[];
  readonly stop: FlexStop;
  readonly problem: string | null;
  readonly gates: readonly FlexGate[];
  readonly modulus: { readonly rule: "plane-strain" | "between"; readonly E: Band } | null;
  readonly cycles: FlexCycles | null;
  readonly contact: FlexContact | null;
  readonly clearance: FlexClearance | null;
  readonly history: FlexHistory | null;
  readonly remainder: FlexRemainder | null;
  readonly rows: readonly FlexRow[];
  readonly fixtureDigest: string;
  readonly digest: string;
}
export interface FlexsplineAnswer {
  readonly kind: "flexspline";
  readonly stop: FlexStop;
  readonly rows: readonly FlexRow[];
  readonly history: FlexHistory | null;
  readonly witness: FlexsplineWitness;
}

export const FLEXSPLINE_ASSUMES: readonly Assumption[] = [
  { id: "flex-prescribed-shape", statement: "PRESCRIBED-SHAPE study: the neutral axis is held to the wave generator's ellipse, major semi-axis R0 + w0, radial displacement w0·cos 2θ to first order. Where that needs a pull (contact-holds short) the imposed ellipse is not the free shape, and the stress history is labelled \"prescribed-shape study only\"; the free (lift-off) arc's shape is not solved." },
  { id: "flex-2d-ring", statement: "2D-ring rim bending of a thin ring of declared section; not a whole flexspline assembly." },
  { id: "flex-cup-out-of-scope", statement: "Cup effects are out of scope: the coning (conical tilt) of the open end along the axis, the rear diaphragm's bending, and the cup wall's axial variation of w0." },
  { id: "flex-inextensible", statement: "The neutral axis is inextensible: its perimeter is 2π·R0 on the ellipse (Gauss–Kummer series; Almkvist & Berndt, Amer. Math. Monthly 95 (1988) 585–608). The ellipse's perimeter grows with each semi-axis (nested convex curves)." },
  { id: "flex-linear-curvature", statement: "Linear curvature change Δκ = 3·w0·cos 2θ / R0² (Timoshenko & Gere, Theory of Elastic Stability, 2nd ed., §7.1) within the declared w0/R0 gate, its remainder enclosed: the exact curvature of the perimeter-conserving ellipse (and of the polar curve R0 + w0·cos 2θ), at the material point's own place on it, lies within ±rem of it; stress from strain at the outer root fibre, the root section's neutral axis at t_r/2." },
  { id: "flex-ring-load", statement: "The radial line load holding the n = 2 shape is q = 9·EI·w0·cos 2θ / R0⁴, EI = E′·b·t³/12 (the (n² − 1)² ring operator, n = 2)." },
  { id: "flex-linear-elastic", statement: "Linear elastic, isotropic and homogeneous within the material's reversible limit; plane strain E/(1 − ν²) when b/t is at or above the declared wide-rim ratio, else enclosed between E and E/(1 − ν²); quasi-static, no dynamics." },
  { id: "flex-tooth-root", statement: "The declared K_f multiplies the root bending stress and the torque shear (taken as no larger than the bending notch factor). The material record's derating must not apply K_f again." },
  { id: "flex-torque-shear", statement: "The torque's shear is uniform thin-tube torsion τ = K_f·T/(2π·R0²·t_r), steady over the cycle; tooth contact forces, tooth bending, the wave-generator bearing's ball pitch, centrifugal and thermal loads are out of scope." },
  { id: "flex-rigid-mates", statement: "The circular spline is rigid and concentric; the teeth are rigid with the rim, so a tooth tip keeps its offset along the normal (radial at the minor axis)." },
];

// --- arithmetic --------------------------------------------------------------------------------------------------
const PI_ENC: I = [3.141592653589793, 3.1415926535897936];
const ONE: I = [1, 1];
const div = (x: I, y: I): I => mul(x, recip(y));
const hull = (x: I, y: I): I => [Math.min(x[0], y[0]), Math.max(x[1], y[1])];
const COS_TERMS = 11;
/** cos(π·r) for a float r, by its Taylor series on [0, π/2] with the remainder enclosed. */
export function cosPi(r: number): I {
  let s = r - 2 * Math.floor(r / 2);
  if (s > 1) s = 2 - s;
  let sign = 1;
  if (s > 0.5) { s = 1 - s; sign = -1; }
  if (s === 0) return sign > 0 ? [1, 1] : [-1, -1];
  if (s === 0.5) return [0, 0];
  const x2 = sqr(scale(s, PI_ENC));
  let c: I = ONE;
  for (let k = COS_TERMS; k >= 1; k--) c = sub(ONE, div(mul(x2, c), pt((2 * k - 1) * (2 * k))));
  let p: I = ONE, f: I = ONE;
  for (let k = 1; k <= COS_TERMS + 1; k++) { p = mul(p, x2); f = mul(f, pt((2 * k - 1) * (2 * k))); }
  const rem = div(p, f)[1];
  const w = add(c, [-rem, rem]);
  return sign > 0 ? [Math.max(-1, w[0]), Math.min(1, w[1])] : [Math.max(-1, -w[1]), Math.min(1, -w[0])];
}
/** cos(π·r) over r ∈ [r0, r1]: the ends, plus ±1 where an integer falls inside (cos πr is monotone between them). */
export function cosPiCell(r0: number, r1: number): I {
  const a = cosPi(r0), b = cosPi(r1);
  let lo = Math.min(a[0], b[0]), hi = Math.max(a[1], b[1]);
  for (let k = Math.ceil(r0); k <= r1; k++) { if (k % 2 === 0) hi = 1; else lo = -1; }
  return [lo, hi];
}
function newtonSqrt(v: number): number {
  if (!(v > 0)) return 0;
  let y = v > 1 ? v : 1;
  for (let i = 0; i < 2000; i++) { const z = (y + v / y) / 2; if (z >= y) break; y = z; }
  return y;
}
/** √ over x ∩ [0, ∞), from + − × ÷ only: Newton, then stepped (by growing steps) until squaring proves each bound.
 *  Below 2^-900 the bounds are 0 and 2^-450. */
export function sqrtOut(x: I): I {
  const TINY = 2 ** -900;
  let lo = x[0] < TINY ? 0 : newtonSqrt(x[0]), hi = x[1] < TINY ? 2 ** -450 : newtonSqrt(x[1]);
  for (let e = 2 ** -52; lo > 0 && sqr(pt(lo))[1] > x[0]; e *= 2) lo = Math.max(0, lo - lo * e);
  for (let e = 2 ** -52; sqr(pt(hi))[0] < x[1]; e *= 2) hi += hi * e;
  return [lo, hi];
}
const PERIM_TERMS = 8;
/** The ellipse's perimeter π(a + b)·Σ C_n hⁿ, h = ((a − b)/(a + b))², C_n = binom(1/2, n)², tail enclosed. */
export function ellipsePerimeter(a: I, b: I): I {
  const s = add(a, b), h = sqr(div(sub(a, b), s));
  let C: I = ONE, hp: I = ONE, sum: I = ONE;
  for (let n = 1; n <= PERIM_TERMS; n++) {
    C = mul(C, sqr(div(pt(2 * n - 3), pt(2 * n))));
    hp = mul(hp, h);
    sum = add(sum, mul(C, hp));
  }
  const n1 = PERIM_TERMS + 1;
  const tail = div(mul(mul(C, sqr(div(pt(2 * n1 - 3), pt(2 * n1)))), mul(hp, h)), sub(ONE, h));
  sum = add(sum, [0, tail[1]]);
  return mul(mul(PI_ENC, s), sum);
}
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const rat = (n: number, d: number) => { const g = gcd(Math.abs(n), Math.abs(d)); return d / g === 1 ? `${n / g}` : `${n / g}/${d / g}`; };
const isPow2 = (n: number) => Number.isInteger(n) && n >= 8 && n <= 4096 && (n & (n - 1)) === 0;
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const band = (x: unknown): x is Band => Array.isArray(x) && x.length === 2 && fin(x[0]) && fin(x[1]) && x[0] <= x[1];
const cited = (c: unknown): c is Cited => !!c && typeof c === "object" && band((c as Cited).band) && typeof (c as Cited).source === "string" && (c as Cited).source.length > 0;

/** What is wrong with a fixture, or null. Nothing is defaulted. */
export function flexsplineFixtureProblem(f: FlexsplineFixture): string | null {
  const r = f?.ring, z = f?.teeth, m = f?.material;
  if (!r || ![r.R0, r.t, r.tr, r.b].every((x) => fin(x) && x > 0)) return "ring: R0, t, tr and b must be finite and > 0";
  if (!z || !Number.isInteger(z.zf) || !Number.isInteger(z.zc) || z.zf < 4) return "teeth: zf and zc must be integers, zf ≥ 4";
  if (z.zc - z.zf !== 2) return "teeth: a two-lobe wave generator needs zc − zf = 2";
  if (z.fixed !== "circular-spline" && z.fixed !== "flexspline") return "teeth: fixed must be circular-spline or flexspline";
  if (!band(z.flexTipRadius) || !band(z.circularTipRadius) || !(fin(z.clearance) && z.clearance >= 0)) return "teeth: tip radii must be bands and the clearance ≥ 0";
  if (!f.waveGenerator || !(fin(f.waveGenerator.w0) && f.waveGenerator.w0 > 0 && f.waveGenerator.w0 < r.R0)) return "waveGenerator: 0 < w0 < R0";
  if (!m || !cited(m.E) || !cited(m.nu) || !cited(m.reversibleLimit)) return "material: E, nu and reversibleLimit must be cited bands";
  if (!(m.E.band[0] > 0) || !(m.nu.band[0] >= 0 && m.nu.band[1] < 0.5) || !(m.reversibleLimit.band[0] > 0)) return "material: E > 0, 0 ≤ ν < 0.5, reversibleLimit > 0";
  if (!cited(f.Kf) || !(f.Kf.band[0] >= 1)) return "Kf: a cited band ≥ 1 is required";
  if (!band(f.torque)) return "torque: a band in N·mm is required";
  if (!f.point || typeof f.point.id !== "string" || !fin(f.point.angleDeg)) return "point: an id and an angle are required";
  const u = f.rules;
  if (!u || ![u.wideRim, u.thinRing, u.smallW0].every((x) => fin(x) && x > 0)) return "rules: wideRim, thinRing and smallW0 must be declared, > 0";
  if (!f.resolution || !isPow2(f.resolution.contactCells) || !isPow2(f.resolution.samples)) return "resolution: contactCells and samples must be powers of two from 8 to 4096";
  return null;
}

const gateOf = (id: FlexGate["id"], value: I, limit: I): FlexGate =>
  ({ id, value, limit, status: value[1] <= limit[0] ? "in" : value[0] > limit[1] ? "out" : "edge" });
const statusOf = (v: I, req: number): RowStatus => (v[0] >= req ? "met" : v[1] < req ? "short" : "not_proven");
const fmt = (x: number) => Number(x.toPrecision(6)).toString();
const fmtBand = (x: I) => `[${fmt(x[0])}, ${fmt(x[1])}]`;
/** Runs of consecutive cells meeting `p`, as degree arcs. */
function arcs(q: readonly I[], p: (x: I) => boolean): Band[] {
  const M = q.length, outArcs: Band[] = [];
  let j = 0;
  while (j < M) {
    if (!p(q[j]!)) { j++; continue; }
    const j0 = j;
    while (j < M && p(q[j]!)) j++;
    outArcs.push([(360 * j0) / M, (360 * j) / M]);
  }
  return outArcs;
}

// --- the linear term's remainder (header) ------------------------------------------------------------------------
/** Second-order Taylor arithmetic in ε over intervals: [value, d/dε, d²/dε²]. */
type T2 = readonly [I, I, I];
const tC = (c: I): T2 => [c, [0, 0], [0, 0]];
const tAdd = (x: T2, y: T2): T2 => [add(x[0], y[0]), add(x[1], y[1]), add(x[2], y[2])];
const tMul = (x: T2, y: T2): T2 => [mul(x[0], y[0]), add(mul(x[1], y[0]), mul(x[0], y[1])), add(add(mul(x[2], y[0]), scale(2, mul(x[1], y[1]))), mul(x[0], y[2]))];
/** q^(-3/2) for q > 0, with its two derivatives (√ from + − × ÷ only). */
function tPow32(q: T2): T2 {
  if (!(q[0][0] > 0)) return [[-Infinity, Infinity], [-Infinity, Infinity], [-Infinity, Infinity]];
  const r = recip(sqrtOut(q[0])), r2 = sqr(r), r3 = mul(r2, r), r5 = mul(r3, r2), r7 = mul(r5, r2);
  return [r3, scale(-1.5, mul(r5, q[1])), add(scale(3.75, mul(r7, sqr(q[1]))), scale(-1.5, mul(r5, q[2])))];
}
/** Cells for the bound: ε in REM_EPS slices of [0, εg], the angle in REM_ANGLE slices of a quadrant. */
const REM_EPS = 8, REM_ANGLE = 64;
/** C ≥ sup |f″|/2 over ε ∈ [0, εg] and every angle, for the perimeter-conserving ellipse and the polar curve. */
export function curvatureRemainderC(epsMax: number): I {
  let worst = 0;
  for (let i = 0; i < REM_EPS; i++) {
    const X: I = [(epsMax * i) / REM_EPS, (epsMax * (i + 1)) / REM_EPS], x: T2 = [X, [1, 1], [0, 0]];
    for (let j = 0; j < REM_ANGLE; j++) {
      const c2 = cosPiCell(j / REM_ANGLE, (j + 1) / REM_ANGLE); // cos 2t over the cell, t ∈ [0, π/2]
      const S = scale(0.5, sub(ONE, c2)), Cc = scale(0.5, add(ONE, c2));
      // Ellipse: a = 1 + ε, b = 1 − ε − βε², β ∈ [0, 1]; κ = ab·(a²S + b²C)^(-3/2).
      const beta: I = [0, 1];
      const a: T2 = tAdd(tC(ONE), x), b: T2 = [sub(sub(ONE, X), mul(beta, sqr(X))), sub([-1, -1], scale(2, mul(beta, X))), scale(-2, beta)];
      const q = tAdd(tMul(tMul(a, a), tC(S)), tMul(tMul(b, b), tC(Cc)));
      const kE = tMul(tMul(a, b), tPow32(q));
      // Polar: N = 1 + 6cε + (5c² + 8s²)ε², D = 1 + 2cε + (c² + 4s²)ε², s² = 1 − c²; κ = N·D^(-3/2).
      const c = c2, s2 = sub(ONE, sqr(c2));
      const n2 = add(scale(5, sqr(c)), scale(8, s2)), d2 = add(sqr(c), scale(4, s2));
      const N: T2 = [add(add(ONE, scale(6, mul(c, X))), mul(n2, sqr(X))), add(scale(6, c), scale(2, mul(n2, X))), scale(2, n2)];
      const D: T2 = [add(add(ONE, scale(2, mul(c, X))), mul(d2, sqr(X))), add(scale(2, c), scale(2, mul(d2, X))), scale(2, d2)];
      const kP = tMul(N, tPow32(D));
      for (const k of [kE, kP]) worst = Math.max(worst, Math.abs(k[2][0]), Math.abs(k[2][1]));
    }
  }
  return scale(0.5, [worst, worst]);
}
/** rem (1/mm) at the fixture's ε from C over the gate's range: (C·ε² + (3π/2)·ε·ε′/(1 − ε′))/R0, ε′ = ε + ε². */
export function curvatureRemainder(R0: number, w0: number, epsMax: number): { eps: I; C: I; kappa: I } {
  const eps = div(pt(w0), pt(R0)), C = curvatureRemainderC(epsMax);
  const e1 = add(eps, sqr(eps)), drift = div(mul(scale(1.5, PI_ENC), mul(eps, e1)), sub(ONE, e1));
  const kappa = div(add(mul([0, C[1]], sqr(eps)), drift), pt(R0));
  return { eps, C, kappa: [0, kappa[1]] };
}

export const flexSha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
function seal(body: Omit<FlexsplineWitness, "fixtureDigest" | "digest">): FlexsplineWitness {
  const withFixture = { ...body, fixtureDigest: flexSha(body.fixture) };
  return { ...withFixture, digest: flexSha(withFixture) };
}
const notProvenRows = (why: string, f: FlexsplineFixture): FlexRow[] => [
  { id: "contact-holds", status: "not_proven", value: null, limit: 0, unit: "N/mm", basis: "prescribed-shape", why },
  { id: "minor-axis-clearance", status: "not_proven", value: null, limit: f?.teeth?.clearance ?? 0, unit: "mm", basis: "prescribed-shape", why },
];

/** The study. Never throws on a bad fixture: it refuses, with the problem. */
export function checkFlexspline(f: FlexsplineFixture): FlexsplineAnswer {
  const problem = flexsplineFixtureProblem(f);
  const base = { schema: FLEXSPLINE_SCHEMA, study: FLEXSPLINE_STUDY, scope: FLEXSPLINE_SCOPE, fixture: f, assumes: FLEXSPLINE_ASSUMES } as const;
  if (problem) {
    const rows = notProvenRows(`refused: ${problem}`, f);
    const witness = seal({ ...base, stop: "refused", problem, gates: [], modulus: null, cycles: null, contact: null, clearance: null, history: null, remainder: null, rows });
    return { kind: "flexspline", stop: "refused", rows, history: null, witness };
  }
  const { R0, t, tr, b } = f.ring, { w0 } = f.waveGenerator, z = f.teeth, m = f.material;
  const R0i = pt(R0), w0i = pt(w0);

  // Trap 4: the modulus, by the declared width rule.
  const E = m.E.band as I, nu2 = sqr(m.nu.band as I);
  const Estrain = div(E, sub(ONE, nu2));
  const wide = div(pt(b), pt(t))[0] >= f.rules.wideRim;
  const Ep: I = wide ? Estrain : hull(E, Estrain);
  const modulus = { rule: wide ? "plane-strain" as const : "between" as const, E: Ep };

  // Trap 1: the cycles, exact on the tooth counts.
  const relN = z.fixed === "circular-spline" ? z.zc : 1, relD = z.fixed === "circular-spline" ? z.zf : 1;
  const cycles: FlexCycles = { fixed: z.fixed, relativePerInput: rat(relN, relD), cyclesPerInput: rat(2 * relN, relD), cyclesPerUnit: (2 * relN) / relD };

  // Stress at the outer tooth root: A = K_f·E′·3·w0·t_r/(2R0²); shear τ = K_f·T/(2π·R0²·t_r).
  const Kf = f.Kf.band as I, R02 = sqr(R0i);
  const A = mul(Kf, mul(Ep, div(scale(3, mul(w0i, pt(tr))), scale(2, R02))));
  const tau = mul(Kf, div(f.torque as I, mul(scale(2, PI_ENC), mul(R02, pt(tr)))));
  const tau3 = scale(3, sqr(tau));
  // The linear term's remainder over the declared gate's range (header): A_rem = K_f·E′·(t_r/2)·rem.
  const rr = curvatureRemainder(R0, w0, Math.max(f.rules.smallW0, w0 / R0));
  const Arem0 = mul(Kf, mul(Ep, scale(tr / 2, rr.kappa))), Arem: I = [0, Arem0[1]];
  const pm: I = [-Arem[1], Arem[1]], Aw = add(A, pm);
  const remainder: FlexRemainder = { epsilonMax: Math.max(f.rules.smallW0, w0 / R0), epsilon: rr.eps, C: rr.C, kappa: rr.kappa, stress: Arem };
  const vonMises = sqrtOut(add(sqr(Aw), tau3));

  const gates: FlexGate[] = [
    gateOf("thin-ring", div(pt(Math.max(t, tr)), R0i), pt(f.rules.thinRing)),
    gateOf("small-w0", div(w0i, R0i), pt(f.rules.smallW0)),
    gateOf("linear-elastic", vonMises, m.reversibleLimit.band as I),
  ];
  const bad = gates.filter((g) => g.status !== "in");
  if (bad.length) {
    const why = `model-out-of-range: ${bad.map((g) => `${g.id} ${fmtBand(g.value)} ${g.status === "out" ? "past" : "at the edge of"} ${fmtBand(g.limit)}`).join("; ")}`;
    const rows = notProvenRows(why, f);
    const witness = seal({ ...base, stop: "model-out-of-range", problem: null, gates, modulus, cycles, contact: null, clearance: null, history: null, remainder, rows });
    return { kind: "flexspline", stop: "model-out-of-range", rows, history: null, witness };
  }

  // Trap 2: the radial line load per cell, q = 9·EI·w0·cos 2θ / R0⁴.
  const EI = mul(Ep, div(scale(b, mul(pt(t), sqr(pt(t)))), pt(12)));
  const Q = div(scale(9, mul(EI, w0i)), sqr(R02));
  const M = f.resolution.contactCells;
  const q: I[] = [];
  for (let j = 0; j < M; j++) {
    // Q > 0, so q has cos's sign exactly: a cos bound of exactly 0 stays 0 rather than rounding past it.
    const c = cosPiCell((4 * j) / M, (4 * (j + 1)) / M), v = mul(Q, c);
    q.push(!(Q[0] > 0) ? v : [c[0] >= 0 ? Math.max(0, v[0]) : v[0], c[1] <= 0 ? Math.min(0, v[1]) : v[1]]);
  }
  const pullArcs = arcs(q, (x) => x[1] < 0), pushArcs = arcs(q, (x) => x[0] >= 0);
  const qAll = q.reduce((h, x) => hull(h, x));
  const contactStatus: RowStatus = q.every((x) => x[0] >= 0) ? "met" : pullArcs.length ? "short" : "not_proven";
  const contact: FlexContact = { cells: M, q, pullArcs, pushArcs };
  const contactWhy = contactStatus === "short"
    ? `short: holding the n = 2 shape needs the ring pulled inward (q < 0, down to ${fmt(qAll[0])} N/mm) on ${pullArcs.map((a) => `[${a[0]}°, ${a[1]}°]`).join(" and ")}, proven per cell (exactly where 45° < |θ| < 135°); a wave-generator bearing cannot pull, so there the imposed ellipse is not the free shape`
    : contactStatus === "met" ? "met: the required radial load is a push everywhere" : "not proven: no cell is proven to need a pull";

  // Trap 3: the minor axis, naive and perimeter-conserving; the tooth clearance there.
  const a = add(R0i, w0i), bNaive = sub(R0i, w0i), target = mul(PI_ENC, pt(2 * R0));
  let lo = R0 - w0 - (w0 * w0) / R0, hi = bNaive[1];
  for (let i = 0; i < 60 && ellipsePerimeter(a, pt(lo))[1] >= target[0]; i++) lo -= (w0 * w0) / R0;
  for (let i = 0; i < 200 && hi - lo > 1e-11 * R0; i++) {
    const mid = (lo + hi) / 2, P = ellipsePerimeter(a, pt(mid));
    if (P[1] < target[0]) lo = mid; else if (P[0] > target[1]) hi = mid; else break;
  }
  const bIn: I = [lo, hi];
  const tipOffset = sub(z.flexTipRadius as I, R0i);
  const gapAt = (bMinor: I) => sub(z.circularTipRadius as I, add(bMinor, tipOffset));
  const cNaive = gapAt(bNaive), cIn = gapAt(bIn);
  const clearance: FlexClearance = {
    bNaive, bInextensible: bIn, perimeterNaive: ellipsePerimeter(a, bNaive),
    perimeterAtBracket: [ellipsePerimeter(a, pt(lo)), ellipsePerimeter(a, pt(hi))], perimeterTarget: target,
    naive: cNaive, inextensible: cIn, difference: sub(bNaive, bIn),
    engagementMajor: sub(add(a, tipOffset), z.circularTipRadius as I),
  };
  const cStatus = statusOf(cIn, z.clearance);
  const cWhy = `${cStatus === "met" ? "met" : cStatus === "short" ? "short" : "not proven"}: minor-axis tip gap ${fmtBand(cIn)} mm on the perimeter-conserving ellipse against ${z.clearance} mm (naive R0 − w0 gives ${fmtBand(cNaive)}; the inextensible pull-in adds ${fmtBand(clearance.difference)}), on the prescribed shape`;
  const rows: FlexRow[] = [
    { id: "contact-holds", status: contactStatus, value: qAll, limit: 0, unit: "N/mm", basis: "prescribed-shape", why: contactWhy },
    { id: "minor-axis-clearance", status: cStatus, value: cIn, limit: z.clearance, unit: "mm", basis: "prescribed-shape", why: cWhy },
  ];

  // The signed history at the fixed point: one stress cycle, from the instant the major axis passes it.
  const N = f.resolution.samples;
  const samples: Band[] = [];
  for (let k = 0; k <= N; k++) samples.push(add(mul(A, cosPi((2 * k) / N)), pm));
  const history: StressHistory = {
    point: `${f.point.id}: outer tooth root at ${f.point.angleDeg}° on the flexspline`,
    convention: `signed circumferential stress, MPa, tension +, K_f applied, ${modulus.rule} modulus, linear term's remainder ±A_rem included; one stress cycle = half a relative turn of the wave generator, sampled at ${N + 1} equal steps from the major axis passing the point; ${cycles.cyclesPerInput} cycles per input turn (${z.fixed} fixed); steady torque shear in peaks`,
    samples,
    cyclesPerUnit: cycles.cyclesPerUnit,
  };
  const peaks: FlexPeaks = {
    max: Aw, min: [-Aw[1], -Aw[0]], shear: tau, vonMises,
    alternating: Aw, mean: pm,
    meanEquivalent: sqrtOut(add(sqr(pm), tau3)),
  };
  const hist: FlexHistory = { label: contactStatus === "met" ? FREE_SHAPE : PRESCRIBED_ONLY, history, peaks };
  const witness = seal({ ...base, stop: "studied", problem: null, gates, modulus, cycles, contact, clearance, history: hist, remainder, rows });
  return { kind: "flexspline", stop: "studied", rows, history: hist, witness };
}

export type FlexsplineStress =
  | { readonly kind: "history"; readonly label: FlexHistory["label"]; readonly history: StressHistory; readonly peaks: FlexPeaks }
  | { readonly kind: "none"; readonly stop: FlexStop; readonly why: string };
/** For the integrator: the signed stress history at the tooth root and its peak enclosures, to hand to
 *  elastic-rows (validity, margin, Langer, Goodman). A history is always labelled; read the label. */
export function flexsplineStress(f: FlexsplineFixture): FlexsplineStress {
  const a = checkFlexspline(f);
  return a.history ? { kind: "history", label: a.history.label, history: a.history.history, peaks: a.history.peaks } : { kind: "none", stop: a.stop, why: a.rows[0]!.why };
}

// --- the declared base and its runs ------------------------------------------------------------------------------
/** A 160-tooth cup flexspline (module 0.5, R0 = 40 mm), 17-4PH-like steel numbers, declared for the study. */
export const FLEXSPLINE_BASE: FlexsplineFixture = {
  id: "m356-rim",
  ring: { R0: 40, t: 0.8, tr: 0.7, b: 12 },
  teeth: { zf: 160, zc: 162, fixed: "circular-spline", flexTipRadius: [40.7, 40.7], circularTipRadius: [40.295, 40.3], clearance: 0.05 },
  waveGenerator: { w0: 0.5 },
  material: {
    id: "steel-declared",
    E: { band: [195000, 205000], source: "declared for the study (structural steel, E 195–205 GPa)" },
    nu: { band: [0.28, 0.3], source: "declared for the study" },
    Sy: { band: [1000, 1100], source: "declared for the study" },
    Sut: { band: [1100, 1200], source: "declared for the study" },
    density: { band: [7.75e-6, 7.85e-6], source: "declared for the study" },
    endurance: { kind: "knee", Se: { band: [450, 500], source: "declared for the study" } },
    derating: { kind: "component", source: "declared for the study; K_f is applied to the stress by the flexspline study, not here" },
    reversibleLimit: { band: [800, 850], source: "declared for the study" },
  },
  Kf: { band: [1.6, 1.8], source: "declared for the study (tooth-root K_t ≈ 1.4–2.2, adversarial review §B.4)" },
  torque: [0, 40000],
  point: { id: "root-0", angleDeg: 0 },
  rules: { wideRim: 5, thinRing: 0.05, smallW0: 0.02 },
  resolution: { contactCells: 64, samples: 64 },
};
/** Each run changes one input of the base. */
export const FLEXSPLINE_RUNS: Readonly<Record<"typical" | "too-large" | "clearance-edge", FlexsplineFixture>> = {
  typical: FLEXSPLINE_BASE,
  "too-large": { ...FLEXSPLINE_BASE, waveGenerator: { w0: 1.2 } },
  "clearance-edge": { ...FLEXSPLINE_BASE, teeth: { ...FLEXSPLINE_BASE.teeth, clearance: 0.1 } },
};
