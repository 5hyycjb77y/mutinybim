// SPDX-License-Identifier: Apache-2.0
/**
 * Buckling, snap-through and folds (round 19), with rigorous enclosures and a zero-import second reader
 * (snap-witness.ts). Three proofs:
 *
 * 1. PROVEN BUCKLING LOADS of a straight elastic strip (clamped–free, pinned–pinned, clamped–clamped). Linearize the
 *    strip under an axial dead load P: EI·w'''' + P·w'' = 0 with the end conditions. With μ = L·√(P/EI) the smallest
 *    positive root of the characteristic function is the critical load P_cr = μ²·EI/L² (Timoshenko & Gere, Theory of
 *    Elastic Stability, 2nd ed., 1961, §2.1–2.3; Bažant & Cedolin, Stability of Structures, §1.4):
 *        clamped–free     cos μ                              (root π/2: P_cr = π²EI/(2L)²)
 *        pinned–pinned    sin μ / μ                          (root π:   P_cr = π²EI/L²)
 *        clamped–clamped  (2 − 2cos μ − μ sin μ) / μ⁴        (root 2π:  P_cr = π²EI/(0.5L)²)
 *    each written as a power series in x = μ² (every one entire, alternating, with a stated tail bound), so no engine
 *    libm is trusted. The proof is a sign change on a narrow bracket [μa, μb] and an exclusion cover of [0, μa]: the
 *    function's enclosure on each cell misses zero. So the SMALLEST root lies in [μa, μb] (no root below μa, at least
 *    one inside). The closed forms π²EI/(kL)² are the benchmark, never an input. The row "stays below buckling with
 *    factor nb" grades nb·P against P_cr: met / short / not proven, with nb declared and never defaulted. Euler holds
 *    only while the critical stress P_cr/(b·t) stays under the declared elastic limit: past it (Johnson's inelastic
 *    range) met is not proven, but short stays short (the inelastic load is lower still). Follower loads are refused:
 *    a static enclosure cannot see flutter (Beck's column flutters at PL²/EI ≈ 20.05 while statics finds no buckling).
 *
 * 2. SNAP-THROUGH OF A SHALLOW ARCH OR A PRE-BUCKLED STRIP, in load control. Pin-ended strip, span L, section b × t,
 *    stress-free shape h·sin(πx/L) (h = 0: a straight strip), ends pre-shortened by Δ ≥ 0 at assembly and then held.
 *    Shallow-arch (Marguerre) theory with a uniform axial force (Fung & Kaplan, NACA TN 2840, 1952; Simitses, Elastic
 *    Stability of Structures, 1976, ch. 6). The trigger pad's load is p(x) = p0·sin(πx/L), a dead load. In the sine
 *    basis w = r·Σ ξn sin(nπx/L) (r = t/√12, the radius of gyration) the energy over (EI·L/2)(π/L)⁴r² is EXACTLY
 *        Π(ξ; λ) = ½(ξ1 − H)² + ½ Σ_{n≥2} n⁴ξn² + (1/16)(Σ n²ξn² − R²)² − λ·ξ1,
 *    H = h/r, R² = H² + 4ΔL/(π²r²), λ = p0·L⁴/(π⁴·EI·r) (= F·L³/(2π³·EI·r) for the pad's total force F). Every
 *    equilibrium of the full (infinite-mode) theory is one of two kinds, in closed form:
 *      symmetric:  ξn = 0 for n ≥ 2 and g(ξ1; λ) = ξ1 − H + ξ1(ξ1² − R²)/4 − λ = 0;
 *      one-mode:   exactly one n ≥ 2 active, S = Σn²ξn² − R² = −4n².
 *    On the symmetric set the Hessian is diagonal: h11 = g' = 1 + (3ξ1² − R²)/4 and hnn = n⁴ + n²S/4, so the state is
 *    STABLE iff h11 > 0 and S > −16 (n = 2 is the tightest), UNSTABLE if h11 < 0 or S < −16. Every one-mode
 *    equilibrium is a saddle: its (ξ1, ξn) minor has determinant n⁴ξn²(1 − n²)/2 < 0 (the lemma; the reader restates
 *    it). So the stable equilibria are exactly the stable symmetric roots, and a census of g's roots is a census of
 *    every stable state.
 *
 *    The proof (all parametric in the parameter box (H, R²), so it holds for every specimen in the declared bands):
 *      rest    a census at λ = 0: the line is covered by cells, each either an exclusion cell (g's enclosure misses
 *              0) or a Krawczyk cell (K(X) ⊂ int X: exactly one root), with analytic tails; bistable means exactly two
 *              stable roots and no undecided one. The lower is the cocked detent, the upper the fired one, each in a
 *              uniqueness box.
 *      up      load-controlled continuation of the cocked branch from λ = 0: cells [λk, λk+1] × Xk, Krawczyk on each
 *              for every λ in the band, every cell certified stable. Cells LINK: the root at each shared face lies in
 *              K(Xk; face) ⊆ Xk+1, where its root is unique, so it is one branch (the rest cell joins cell 0 the
 *              same way). The chain stops where Krawczyk or stability can no longer be certified: the last cell A.
 *      wall    an interval W of ξ1 where every symmetric state is proven unstable (h11 < 0 or S < −16), above every
 *              chain box. It depends on ξ1 alone, never on λ.
 *      past    a census at λB > λA (the fold bracket's top): every root is classified, exactly one is stable and it
 *              lies above the wall.
 *      down    the far branch from λB back to λ = 0, linked the same way, every cell stable; its last cell joins the
 *              rest census's fired cell.
 *    Why the fold lies in [λA, λB] and a branch jump is impossible: the stable branch from the cocked detent is a
 *    continuous family of stable symmetric states (one-mode states are saddles). It exists through λA (the linked
 *    chain). If it still existed at λB it would sit at a stable root, and the only one lies above the wall; it started
 *    below. A continuous path from below to above crosses W, where nothing is stable. So stability is lost (a fold, or
 *    the mode-2 bifurcation of a deeper arch) at some λ* ∈ [λA, λB], and past it the only stable state is the far one.
 *    A cell that "continues" the pre-snap branch past λA would need a Krawczyk certificate there and a link from the
 *    chain: both fail across the gap (the chaos review's teleporting arch), and the past census leaves it no root.
 *      trace   displacement control: ξ1 held cell by cell from the cocked to the fired detent; the reaction λ(ξ1) is
 *              explicit, and the load-control stability row is short on the unstable branch (h11 < 0), the held-
 *              stability row (modes n ≥ 2, with ξ1 held) met while S > −16.
 *
 * 3. CONSTANT FORCE (zero stiffness): a preloaded positive leaf in parallel with the pre-buckled strip's negative
 *    stiffness. In load control the equilibrium Jacobian K(u) encloses 0 across the stroke, so Krawczyk on the load
 *    cannot certify a position (and must not report a bind). The sound formulation is displacement-parameterised with
 *    the force as the unknown: the shuttle position u is the parameter, the force F(u) = F0 + k·u + Fu·λ(u/r) is an
 *    explicit enclosure per cell, and the strip's other modes are proven stable with ξ1 held (S > −16). The rows:
 *    constant-force (F within the declared band over the whole stroke), held-stability, and load-control (met only if
 *    K > 0 everywhere; otherwise not proven, "zero stiffness", or short where K < 0 is proven).
 *
 * Units: mm, N, MPa, mJ (N·mm). Every number in a proof is an outward-rounded interval (interval.ts).
 */
import { add, mul, neg, pt, recip, scale, sinI, sqr, sqrtI, sub, PI_I, type I } from "./interval";
import type { Band, Cited, ElasticRow, RowStatus, SafetyFactors } from "./elastic-types";
import { factorProblem } from "./elastic-rows";
import type { Assumption } from "./moves-answer";
import { snapSha } from "./snap-witness";

export const SNAP_SCHEMA = "mutiny.snap/1" as const;
/** Slenderness gate (shear neglected), as the elastica's. */
export const SNAP_SLENDER_MIN = 20;
/** Shallow-arch gate: the largest slope π·r·|ξ|max/L of any graded state, in radians (w'²/2 ≤ 1.1 %). A design
 *  choice for Marguerre's theory, stated, not cited. */
export const SNAP_SLOPE_MAX = 0.15;
/** The largest load ratio λ the continuation will drive to. */
export const SNAP_LAMBDA_CAP = 200;

const { abs, max, min, sqrt } = Math;
const div = (a: I, b: I): I => mul(a, recip(b));
const hull = (a: I, b: I): I => [min(a[0], b[0]), max(a[1], b[1])];
const midOf = (x: I) => x[0] / 2 + x[1] / 2;
const within = (a: I, b: I) => a[0] >= b[0] && a[1] <= b[1];
const strictlyIn = (a: I, b: I) => a[0] > b[0] && a[1] < b[1];
const isBand = (x: unknown): x is Band =>
  Array.isArray(x) && x.length === 2 && typeof x[0] === "number" && typeof x[1] === "number" && Number.isFinite(x[0]) && Number.isFinite(x[1]) && x[0] <= x[1];
const SQRT12 = sqrtI(pt(12));
const PI2 = sqr(PI_I), PI3 = mul(PI2, PI_I), PI4 = sqr(PI2);
const b2 = (x: I): Band => [x[0], x[1]];

/** A requirement row of a snap proof: the elastic rows' shape, with the snap row ids and units. */
export type SnapRowId = "buckling" | "stability" | "snap-through" | "fires" | "released-energy" | "clearance" | "constant-force" | "held-stability" | "load-control";
export interface SnapRow {
  readonly id: SnapRowId | ElasticRow["id"];
  readonly status: RowStatus;
  readonly value: Band;
  readonly limit: number;
  readonly unit: "N" | "mJ" | "mm" | "MPa" | "ratio" | "um" | "cycles";
  readonly why: string;
}
const rowOf = (id: SnapRow["id"], status: RowStatus, value: I, limit: number, unit: SnapRow["unit"], why: string): SnapRow =>
  ({ id, status, value: b2(value), limit, unit, why });

export const SNAP_ASSUMES: readonly Assumption[] = [
  { id: "snap-shallow-arch", statement: "Shallow-arch (Marguerre) theory: Euler–Bernoulli bending plus a uniform axial force from the average stretch, pin-ended, ends held after the declared pre-shortening; slopes gated at 0.15 rad, L/t ≥ 20.", source: "Fung & Kaplan, NACA TN 2840 (1952); Simitses, Elastic Stability of Structures (1976), ch. 6" },
  { id: "snap-sine-pad", statement: "The trigger (or shuttle) loads the strip through its first sine mode: a pad whose pressure is p0·sin(πx/L). A point contact also drives modes 3, 5, … and is outside this model." },
  { id: "snap-all-modes", statement: "Equilibria are enumerated over the whole sine basis: the symmetric roots by the census, and every one-mode (n ≥ 2) equilibrium is a saddle by the closed-form lemma det = n⁴ξn²(1 − n²)/2 < 0." },
  { id: "snap-dead-load", statement: "The trigger force is a dead load (conservative). Follower loads are refused." },
  { id: "quasi-static-no-flutter", statement: "Equilibrium and stability are energy statements, complete for conservative loads. Non-conservative (follower) loads can lose stability by flutter, which statics cannot see; they are refused, never graded." },
  { id: "snap-settles", statement: "Past the fold, dissipation brings the strip to a stable equilibrium (arrival at a saddle is non-generic). The snap transient's stresses are not graded; its reach is bounded only by the energy bound (clearance)." },
];
export const BUCKLING_ASSUMES: readonly Assumption[] = [
  { id: "buckling-linear-euler", statement: "Linear (Euler) buckling of a straight, prismatic strip under an axial dead load: the critical load is the smallest eigenvalue; imperfections and post-buckling are outside it.", source: "Timoshenko & Gere, Theory of Elastic Stability, 2nd ed. (1961), §2.1–2.3" },
  { id: "buckling-elastic-range", statement: "Euler holds while P_cr/(b·t) stays under the declared elastic limit; past it (inelastic, Johnson) met is not proven." },
  { id: "quasi-static-no-flutter", statement: "Static stability only. A follower load (Beck's column) flutters at PL²/EI ≈ 20.05 while statics finds no buckling: follower loads are refused." },
];

// =====================================================================================================================
// 1. Buckling
// =====================================================================================================================
export type BucklingEnds = "clamped-free" | "pinned-pinned" | "clamped-clamped";
/** Effective-length factor k of the closed form π²EI/(kL)²: the benchmark, not an input. */
export const EFFECTIVE_LENGTH: Readonly<Record<BucklingEnds, number>> = { "clamped-free": 2, "pinned-pinned": 1, "clamped-clamped": 0.5 };
export interface BucklingProblem {
  readonly kind: "buckling";
  readonly ends: BucklingEnds;
  /** mm, mm, mm, MPa. I = b·t³/12 (t the thin side: buckling about the weak axis). */
  readonly strip: { readonly L: number; readonly b: Band; readonly t: Band; readonly E: Band };
  /** The applied axial compression, N. */
  readonly load: { readonly P: Band; readonly follower?: boolean };
  /** The stress up to which the strip stays elastic (the material's reversible limit), MPa. */
  readonly elasticLimit: Cited;
  readonly factors: SafetyFactors | undefined;
}
/** Terms of the characteristic series; the tail bound needs x ≤ SERIES_X_MAX. */
export const SERIES_N = 40;
export const SERIES_X_MAX = 144;
const coefCache = new Map<BucklingEnds, I[]>();
/** c_m, m = 0 … N+1, of f(μ) = Σ c_m x^m, x = μ²: (−1)^m/(2m)!, (−1)^m/(2m+1)!, (−1)^m(2m+2)/(2m+4)!. */
export function seriesCoefs(ends: BucklingEnds): I[] {
  const hit = coefCache.get(ends);
  if (hit) return hit;
  const cs: I[] = [];
  for (let m = 0; m <= SERIES_N + 1; m++) {
    const top = ends === "clamped-free" ? 2 * m : ends === "pinned-pinned" ? 2 * m + 1 : 2 * m + 4;
    let c: I = pt(ends === "clamped-clamped" ? 2 * m + 2 : 1);
    for (let j = 2; j <= top; j++) c = div(c, pt(j));
    cs.push(m % 2 ? neg(c) : c);
  }
  coefCache.set(ends, cs);
  return cs;
}
/** The characteristic function over μ ⊂ [0, 12]: Horner over the first N+1 terms, plus the tail [−T, T] with
 *  T = 2·|c_{N+1}|·x^{N+1} (the terms alternate and shrink by at least half from there: |c_{m+1}/c_m|·x ≤ 1/2). */
export function charValue(ends: BucklingEnds, mu: I): I {
  if (!(mu[0] >= 0 && mu[1] <= 12)) return [-Infinity, Infinity];
  const cs = seriesCoefs(ends), x = sqr(mu);
  let acc = cs[SERIES_N]!;
  for (let m = SERIES_N - 1; m >= 0; m--) acc = add(mul(acc, x), cs[m]!);
  let xp: I = [1, 1];
  for (let m = 0; m <= SERIES_N; m++) xp = mul(xp, [x[1], x[1]]);
  const c = cs[SERIES_N + 1]!, T = scale(2, mul([max(abs(c[0]), abs(c[1])), max(abs(c[0]), abs(c[1]))], xp))[1];
  return add(acc, [-T, T]);
}
const fMid = (ends: BucklingEnds, m: number) => midOf(charValue(ends, [m, m]));

export interface BucklingClaims {
  readonly status: "certified" | "refused";
  readonly why: string;
  /** The smallest root's bracket, μ = L√(P/EI). */
  readonly mu: Band;
  /** π/μ: the effective-length factor the proof implies (the benchmark's k lies inside). */
  readonly k: Band;
  readonly Pcr: Band;
  readonly sigmaCr: Band;
  readonly rows: readonly SnapRow[];
}
export interface BucklingWitness {
  readonly schema: typeof SNAP_SCHEMA;
  readonly kind: "buckling";
  readonly problem: BucklingProblem;
  readonly assumes: readonly Assumption[];
  readonly claims: BucklingClaims;
  /** The exclusion cover of [0, μa] (cell boundaries, from 0 up to μa) and the bracket [μa, μb]. */
  readonly proof: { readonly cover: readonly number[]; readonly bracket: Band };
  readonly digest: string;
  readonly storedDigest: string;
}
function bucklingProblemWhy(p: BucklingProblem): string | null {
  if (!p || p.kind !== "buckling" || !(p.ends in EFFECTIVE_LENGTH)) return "not a buckling problem";
  const s = p.strip;
  if (!(s && Number.isFinite(s.L) && s.L > 0 && isBand(s.b) && s.b[0] > 0 && isBand(s.t) && s.t[0] > 0 && isBand(s.E) && s.E[0] > 0)) return "strip L, b, t, E must be positive (bands)";
  if (!(isBand(p.load?.P) && p.load.P[0] >= 0)) return "the axial load P must be a band ≥ 0 (compression)";
  if (!(p.elasticLimit && isBand(p.elasticLimit.band) && p.elasticLimit.band[0] > 0 && typeof p.elasticLimit.source === "string" && p.elasticLimit.source.length > 0)) return "elasticLimit must be a cited band above 0 (no default)";
  return null;
}
/** The buckling row's grade: met if nb·P ≤ P_cr's low end (and Euler is vouched for), short if nb·P > P_cr's high end. */
export function bucklingRow(p: BucklingProblem, Pcr: I, sigmaCr: I): SnapRow {
  const fp = factorProblem("nb", p.factors);
  if (fp) return rowOf("buckling", "not_proven", p.load.P, 0, "N", fp);
  const nb = p.factors!.nb!, v = mul(pt(nb), p.load.P);
  const elastic = sigmaCr[1] <= p.elasticLimit.band[0];
  if (v[1] <= Pcr[0]) return elastic
    ? rowOf("buckling", "met", v, Pcr[0], "N", `nb·P ≤ P_cr (nb = ${nb}); Euler holds: σ_cr ≤ the elastic limit`)
    : rowOf("buckling", "not_proven", v, Pcr[0], "N", `nb·P is under the Euler load, but σ_cr may pass the elastic limit (${p.elasticLimit.source}): inelastic (Johnson) buckling is lower and is not modelled`);
  if (v[0] > Pcr[1]) return rowOf("buckling", "short", v, Pcr[0], "N", `nb·P > P_cr (nb = ${nb}): buckles (an inelastic load would be lower still)`);
  return rowOf("buckling", "not_proven", v, Pcr[0], "N", `nb·P overlaps the P_cr enclosure (nb = ${nb})`);
}
/** Prove the critical load of a straight strip and grade "stays below buckling with factor nb". */
export function solveBuckling(p: BucklingProblem): BucklingWitness {
  const body = (claims: BucklingClaims, cover: number[], bracket: Band) => {
    const b = { schema: SNAP_SCHEMA, kind: "buckling" as const, problem: p, assumes: BUCKLING_ASSUMES, claims, proof: { cover, bracket } };
    return { ...b, ...sealSnap(b) };
  };
  const refuse = (why: string) => body({ status: "refused", why, mu: [0, 0], k: [0, 0], Pcr: [0, 0], sigmaCr: [0, 0], rows: [rowOf("buckling", "not_proven", [0, 0], 0, "N", why)] }, [], [0, 0]);
  const bad = bucklingProblemWhy(p);
  if (bad) return refuse(bad);
  if (p.load.follower) return refuse("follower load refused: a static enclosure cannot see flutter (Beck's column flutters at PL²/EI ≈ 20.05); assumes quasi-static-no-flutter");
  if (!(p.strip.L / p.strip.t[1] >= SNAP_SLENDER_MIN)) return refuse(`L/t below ${SNAP_SLENDER_MIN}: shear and thick-beam effects are not modelled`);
  const ends = p.ends;
  // The solver's own search: the first float sign change of the series from μ = 0.05, then bisection.
  let a = 0.05, fa = fMid(ends, a), bnd = NaN;
  for (let m = 0.1; m <= 11.5; m += 0.05) { const fm = fMid(ends, m); if (fa * fm < 0) { bnd = m; break; } a = m; fa = fm; }
  if (!Number.isFinite(bnd)) return refuse("no sign change of the characteristic function below μ = 11.5");
  let lo = a, hi = bnd;
  for (let i = 0; i < 200 && hi - lo > 4e-15 * hi; i++) { const m = (lo + hi) / 2; if (fMid(ends, m) * fMid(ends, lo) > 0) lo = m; else hi = m; }
  const root = (lo + hi) / 2;
  let mua = root * (1 - 1e-12), mub = root * (1 + 1e-12);
  for (let k = 0; k < 6; k++) {
    const A = charValue(ends, [mua, mua]), B = charValue(ends, [mub, mub]);
    if ((A[1] < 0 && B[0] > 0) || (A[0] > 0 && B[1] < 0)) break;
    mua = root - (root - mua) * 8; mub = root + (mub - root) * 8;
  }
  // The exclusion cover of [0, μa], by bisection.
  const cover: number[] = [0];
  const stack: [number, number][] = [[0, mua]];
  while (stack.length) {
    const [l, h] = stack.pop()!;
    const f = charValue(ends, [l, h]);
    if (f[0] > 0 || f[1] < 0) { cover.push(h); continue; }
    if (h - l < 1e-15 * (1 + h) || cover.length > 5000) return refuse("the exclusion cover below the root did not close");
    const m = (l + h) / 2;
    stack.push([m, h], [l, m]);
  }
  const s = p.strip, mu: I = [mua, mub];
  const EI = div(mul(mul(s.E, s.b), mul(s.t, sqr(s.t))), pt(12));
  const Pcr = div(mul(sqr(mu), EI), sqr(pt(s.L)));
  const sigmaCr = div(Pcr, mul(s.b, s.t));
  const k = div(PI_I, mu);
  const row = bucklingRow(p, Pcr, sigmaCr);
  return body({ status: "certified", why: "", mu: b2(mu), k: b2(k), Pcr: b2(Pcr), sigmaCr: b2(sigmaCr), rows: [row] }, cover, b2(mu));
}

// =====================================================================================================================
// 2. Snap-through: the shallow arch / pre-buckled strip
// =====================================================================================================================
export interface SnapStrip {
  /** Span between the pins, mm (exact). */
  readonly L: number;
  readonly b: Band;
  readonly t: Band;
  readonly E: Band;
  /** Stress-free rise h of the sine shape, mm (0 for a straight strip). */
  readonly rise: Band;
  /** End pre-shortening Δ at assembly, mm (≥ 0). */
  readonly preShorten: Band;
}
export interface SnapOptions {
  /** Stop refining the fold when a load step falls below resolution × the fold estimate (default 1e-10). */
  readonly resolution?: number;
  /** Cells of the displacement trace (default 48). */
  readonly traceCells?: number;
}
export interface SnapProblem {
  readonly kind: "snap";
  readonly strip: SnapStrip;
  readonly ends: "pinned";
  readonly load: { readonly kind: "sine-pad"; readonly follower?: boolean };
  readonly options?: SnapOptions;
}
/** The nondimensional parameters, as enclosures over the declared bands. */
export interface SnapParams { readonly H: I; readonly R2: I; readonly r: I; readonly Fu: I; readonly Eu: I; readonly epsU: I }
/** H = h/r, R² = H² + 4ΔL/(π²r²), r = t/√12; force per λ Fu = 2π³EIr/L³ (N); energy unit Eu = EIπ⁴r²/(2L³) (mJ);
 *  strain unit εu = (πr/L)². */
export function snapParams(s: SnapStrip): SnapParams {
  const r = div(s.t, SQRT12), L = pt(s.L), L3 = mul(L, sqr(L));
  const H = div(s.rise, r);
  const R2 = add(sqr(H), div(scale(4, mul(s.preShorten, L)), mul(PI2, sqr(r))));
  const EI = div(mul(mul(s.E, s.b), mul(s.t, sqr(s.t))), pt(12));
  const Fu = div(scale(2, mul(mul(PI3, EI), r)), L3);
  const Eu = div(mul(mul(EI, PI4), sqr(r)), scale(2, L3));
  const epsU = div(mul(PI2, sqr(r)), sqr(L));
  return { H, R2, r, Fu, Eu, epsU };
}
interface Par { readonly H: I; readonly R2: I }
/** g(ξ; λ) = ∂Π/∂ξ1 on the symmetric set. */
export const gSnap = (x: I, lam: I, p: Par): I => sub(sub(add(x, scale(0.25, mul(x, sub(sqr(x), p.R2)))), p.H), lam);
/** h11 = g'(ξ) = 1 + (3ξ² − R²)/4. */
export const h11Snap = (x: I, p: Par): I => add(pt(1), scale(0.25, sub(scale(3, sqr(x)), p.R2)));
/** S = ξ² − R² (the stretch measure; mode n is stable iff S > −4n²). */
export const sSnap = (x: I, p: Par): I => sub(sqr(x), p.R2);
/** g over a cell, natural form met with the mean-value form g(m) + g'(X)(X − m) (tight where g' is small: the fold). */
export function gCell(X: I, lam: I, p: Par): I {
  const m = midOf(X), nat = gSnap(X, lam, p), mv = add(gSnap([m, m], lam, p), mul(h11Snap(X, p), sub(X, [m, m])));
  return [max(nat[0], mv[0]), min(nat[1], mv[1])];
}
export type Stab = "stable" | "unstable" | "open";
export function stabOf(X: I, p: Par): Stab {
  const h = h11Snap(X, p), S = sSnap(X, p);
  if (h[0] > 0 && S[0] > -16) return "stable";
  if (h[1] < 0 || S[1] < -16) return "unstable";
  return "open";
}
/** The 1-D Krawczyk operator with float preconditioner y, parametric in λ and the parameter box. */
export function krawSnap(X: I, lam: I, p: Par, y: number): I {
  const m = midOf(X), mI: I = [m, m];
  return add(sub(mI, mul(pt(y), gSnap(mI, lam, p))), mul(sub(pt(1), mul(pt(y), h11Snap(X, p))), sub(X, mI)));
}
const gF = (x: number, lam: number, H: number, R2: number) => x - H + (x * (x * x - R2)) / 4 - lam;
const gpF = (x: number, R2: number) => 1 + (3 * x * x - R2) / 4;
/** Real roots of g(·; λ) at float parameters, ascending (the cubic's monotone pieces, bisected). */
export function cubicRoots(lam: number, H: number, R2: number): number[] {
  const big = 2 * sqrt(abs(R2)) + abs(H) + abs(lam) + 10;
  const cuts = R2 > 4 ? [-big, -sqrt((R2 - 4) / 3), sqrt((R2 - 4) / 3), big] : [-big, big];
  const roots: number[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    let lo = cuts[i]!, hi = cuts[i + 1]!;
    const flo = gF(lo, lam, H, R2), fhi = gF(hi, lam, H, R2);
    if (flo === 0) { roots.push(lo); continue; }
    if (flo * fhi > 0) continue;
    for (let k = 0; k < 200 && hi - lo > 1e-15 * (1 + abs(lo)); k++) { const m = (lo + hi) / 2; if (gF(m, lam, H, R2) * flo > 0) lo = m; else hi = m; }
    roots.push((lo + hi) / 2);
  }
  return roots.filter((r, i) => i === 0 || abs(r - roots[i - 1]!) > 1e-12 * (1 + abs(r)));
}
/** Epsilon-inflation: grow X until K(X) ⊂ int X, or give up. */
function certify(X0: I, lam: I, p: Par, R2m: number): { X: I; y: number } | null {
  let X = X0;
  for (let it = 0; it < 14; it++) {
    const g1 = gpF(midOf(X), R2m);
    if (!(abs(g1) > 1e-300)) return null;
    const y = 1 / g1, K = krawSnap(X, lam, p, y);
    if (!(K[0] <= K[1]) || !Number.isFinite(K[0]) || !Number.isFinite(K[1])) return null;
    if (strictlyIn(K, X)) return { X, y };
    const H = hull(X, K), w = H[1] - H[0];
    X = [H[0] - 0.1 * w - 1e-13 * (1 + abs(H[0])), H[1] + 0.1 * w + 1e-13 * (1 + abs(H[1]))];
  }
  return null;
}

/** One census cell: an exclusion cell (no root) or a Krawczyk cell (exactly one root; y its preconditioner). */
export interface CensusCell { readonly X: Band; readonly kind: "none" | "root"; readonly y?: number }
export interface Census { readonly lam: Band; readonly lo: number; readonly hi: number; readonly cells: readonly CensusCell[] }
export interface CensusRoot { readonly X: I; readonly y: number; readonly stab: Stab }
export const censusRoots = (c: Census, p: Par): CensusRoot[] =>
  c.cells.filter((x) => x.kind === "root").map((x) => ({ X: x.X, y: x.y!, stab: stabOf(x.X, p) }));
/** Every symmetric root at the load band `lam`: the cover of [lo, hi] plus the analytic tails. Below lo (lo < 0,
 *  lo² ≥ R²): ξ(1 + (ξ² − R²)/4) ≤ ξ ≤ lo, so g ≤ lo − H − λ, which must be < 0. Above hi (hi ≥ 0): g' grows with ξ,
 *  so g' > 0 and g > 0 at hi keep g > 0 beyond. */
export function census(lam: I, p: Par, Hm: number, R2m: number): Census | null {
  const roots = cubicRoots(midOf(lam), Hm, R2m);
  const boxes: { X: I; y: number }[] = [];
  for (const r of roots) {
    const spread = (p.H[1] - p.H[0] + (abs(r) * (p.R2[1] - p.R2[0])) / 4) / max(1e-3, abs(gpF(r, R2m)));
    const rho = 1e-7 * (1 + abs(r)) + 2 * spread;
    const c = certify([r - rho, r + rho], lam, p, R2m);
    if (!c) return null;
    boxes.push(c);
  }
  for (let i = 0; i + 1 < boxes.length; i++) if (!(boxes[i]!.X[1] < boxes[i + 1]!.X[0])) return null;
  let lo = -sqrt(p.R2[1]) - 1;
  if (boxes.length && boxes[0]!.X[0] <= lo) lo = boxes[0]!.X[0] - 1;
  let hi = max(1, boxes.length ? boxes[boxes.length - 1]!.X[1] + 1 : 1);
  for (let k = 0; k < 60; k++) {
    if (h11Snap([hi, hi], p)[0] > 0 && gSnap([hi, hi], lam, p)[0] > 0) break;
    hi = hi * 1.5 + 1;
  }
  if (!(h11Snap([hi, hi], p)[0] > 0 && gSnap([hi, hi], lam, p)[0] > 0)) return null;
  const cells: CensusCell[] = [];
  const fill = (a: number, b: number): boolean => {
    const stack: [number, number][] = [[a, b]];
    while (stack.length) {
      const [l, h] = stack.pop()!;
      const g = gCell([l, h], lam, p);
      if (g[0] > 0 || g[1] < 0) { cells.push({ X: [l, h], kind: "none" }); continue; }
      if (h - l < 1e-14 * (1 + abs(l)) || cells.length > 20000) return false;
      const m = (l + h) / 2;
      stack.push([m, h], [l, m]);
    }
    return true;
  };
  let at = lo;
  for (const bx of boxes) {
    if (!fill(at, bx.X[0])) return null;
    cells.push({ X: b2(bx.X), kind: "root", y: bx.y });
    at = bx.X[1];
  }
  if (!fill(at, hi)) return null;
  return { lam: b2(lam), lo, hi, cells };
}

/** One load-controlled continuation cell: Krawczyk on X for every λ in lam; y its preconditioner. */
export interface ChainCell { readonly lam: Band; readonly X: Band; readonly y: number }
export interface TraceCell { readonly xi: Band; readonly lam: Band; readonly h11: Band; readonly S: Band; readonly load: RowStatus; readonly held: RowStatus }
/** certified; not-bistable (the rest census proves fewer than two stable states); no-fold (the cocked branch is certified
 *  stable up to SNAP_LAMBDA_CAP); unresolved (a search did not close: not proven); out-of-range (a gate); refused. */
export type SnapStatus = "certified" | "not-bistable" | "no-fold" | "unresolved" | "out-of-range" | "refused";
export interface SnapProof {
  readonly rest: Census | null;
  readonly up: readonly ChainCell[];
  readonly wall: Band | null;
  readonly past: Census | null;
  readonly down: readonly ChainCell[];
  readonly trace: readonly TraceCell[];
}
export interface SnapClaims {
  readonly status: SnapStatus;
  readonly why: string;
  readonly params: { readonly H: Band; readonly R2: Band; readonly r: Band; readonly Fu: Band; readonly Eu: Band; readonly epsU: Band };
  /** The cocked and fired detents at rest (λ = 0), each a uniqueness box: K(X; 0) of the rest census cell. */
  readonly cocked: Band | null;
  readonly fired: Band | null;
  /** The fold bracket: stability is lost at some λ* in [λA, λB] (nondimensional), and in newtons. */
  readonly fold: { readonly lam: Band; readonly force: Band; readonly xi: Band } | null;
  /** The largest slope π·r·|ξ|max/L of the graded states, rad, as [0, bound]. */
  readonly slope: Band;
  readonly rows: readonly SnapRow[];
}
export interface SnapWitness {
  readonly schema: typeof SNAP_SCHEMA;
  readonly kind: "snap";
  readonly problem: SnapProblem;
  readonly assumes: readonly Assumption[];
  readonly claims: SnapClaims;
  readonly proof: SnapProof;
  readonly digest: string;
  readonly storedDigest: string;
}
export interface SnapCore { readonly params: SnapParams; readonly claims: SnapClaims; readonly proof: SnapProof }

function snapProblemWhy(p: SnapProblem): string | null {
  if (!p || p.ends !== "pinned") return "only pin-ended strips are modelled";
  const s = p.strip;
  if (!(s && Number.isFinite(s.L) && s.L > 0 && isBand(s.b) && s.b[0] > 0 && isBand(s.t) && s.t[0] > 0 && isBand(s.E) && s.E[0] > 0)) return "strip L, b, t, E must be positive (bands)";
  if (!(isBand(s.rise) && s.rise[0] >= 0 && isBand(s.preShorten) && s.preShorten[0] >= 0)) return "rise and pre-shortening must be bands ≥ 0";
  if (!p.load || p.load.kind !== "sine-pad") return "the load must be the sine pad";
  return null;
}
/** Displacement control: ξ1 held cell by cell over [a, b]; the reaction λ(ξ1) is explicit. */
export function traceCells(a: number, b: number, n: number, p: Par): TraceCell[] {
  const cells: TraceCell[] = [];
  for (let i = 0; i < n; i++) {
    const x: I = [a + ((b - a) * i) / n, i === n - 1 ? b : a + ((b - a) * (i + 1)) / n];
    const lam = gSnap(x, [0, 0], p), h = h11Snap(x, p), S = sSnap(x, p), st = stabOf(x, p);
    const held: RowStatus = S[0] > -16 ? "met" : S[1] < -16 ? "short" : "not_proven";
    cells.push({ xi: b2(x), lam: b2(lam), h11: b2(h), S: b2(S), load: st === "stable" ? "met" : st === "unstable" ? "short" : "not_proven", held });
  }
  return cells;
}
/** The two rows of a snap proof: the cocked detent's stability and the snap-through itself. */
export function snapRows(st: SnapStatus, why: string, cockedH11: I | null, fold: SnapClaims["fold"]): SnapRow[] {
  const stab: SnapRow = cockedH11
    ? rowOf("stability", "met", cockedH11, 0, "ratio", "the cocked detent: a unique root in its box, h11 > 0 and S > −16 there (a strict minimum of Π over every mode)")
    : st === "not-bistable" ? rowOf("stability", "short", [0, 0], 0, "ratio", why)
    : rowOf("stability", "not_proven", [0, 0], 0, "ratio", why);
  const snap: SnapRow = st === "certified" && fold
    ? rowOf("snap-through", "met", fold.lam, fold.lam[1], "ratio", "stable branch linked to λA, unstable wall, past census with one stable state above the wall, far branch linked back to the fired detent")
    : st === "no-fold" ? rowOf("snap-through", "short", [0, 0], 0, "ratio", why)
    : rowOf("snap-through", "not_proven", [0, 0], 0, "ratio", why);
  return [stab, snap];
}

/** Solve the load-controlled snap: rest census, linked chain up, wall, past census, linked chain down, trace. */
export function snapCore(p: SnapProblem): SnapCore {
  const bad = snapProblemWhy(p);
  const params = bad ? null : snapParams(p.strip);
  const P0: SnapParams = params ?? { H: [0, 0], R2: [0, 0], r: [0, 0], Fu: [0, 0], Eu: [0, 0], epsU: [0, 0] };
  const pc = { H: b2(P0.H), R2: b2(P0.R2), r: b2(P0.r), Fu: b2(P0.Fu), Eu: b2(P0.Eu), epsU: b2(P0.epsU) };
  const empty: SnapProof = { rest: null, up: [], wall: null, past: null, down: [], trace: [] };
  let cockedH11: I | null = null;
  const stop = (status: SnapStatus, why: string, proof: SnapProof = empty, extra: Partial<SnapClaims> = {}): SnapCore => ({
    params: P0, proof,
    claims: { status, why, params: pc, cocked: null, fired: null, fold: null, slope: [0, 0], ...extra, rows: snapRows(status, why, cockedH11, null) },
  });
  if (bad) return stop("refused", bad);
  if (p.load.follower) return stop("refused", "follower load refused: assumes quasi-static-no-flutter (statics cannot see flutter)");
  if (!(p.strip.L / p.strip.t[1] >= SNAP_SLENDER_MIN)) return stop("out-of-range", `L/t below ${SNAP_SLENDER_MIN}`);
  const P = params!, par: Par = { H: P.H, R2: P.R2 }, Hm = midOf(P.H), R2m = midOf(P.R2);
  const res = p.options?.resolution ?? 1e-10, nTrace = p.options?.traceCells ?? 48;
  // --- rest: bistable?
  const rest = census([0, 0], par, Hm, R2m);
  if (!rest) return stop("unresolved", "the rest census did not close (a detent at the edge of stability?)");
  const rr = censusRoots(rest, par);
  const stable = rr.filter((x) => x.stab === "stable");
  if (rr.some((x) => x.stab === "open")) return stop("unresolved", "a rest root's stability is undecided", { ...empty, rest });
  if (stable.length < 2) return stop("not-bistable", `the rest census proves ${stable.length} stable state${stable.length === 1 ? "" : "s"}: no cocked detent to hold`, { ...empty, rest });
  const ck = stable[0]!, fr = stable[stable.length - 1]!;
  const cocked = krawSnap(ck.X, [0, 0], par, ck.y), fired = krawSnap(fr.X, [0, 0], par, fr.y);
  cockedH11 = h11Snap(ck.X, par);
  const base = { cocked: b2(cocked), fired: b2(fired) };
  // --- wall
  const s1 = P.R2[0] > 4 ? sqrt((P.R2[0] - 4) / 3) : 0, s2 = P.R2[0] > 16 ? sqrt(P.R2[0] - 16) : 0;
  let wall: I | null = null;
  for (const f of [1 - 1e-9, 1 - 1e-6, 1 - 1e-3]) {
    const s = max(s1, s2) * f;
    if (s > 0) { const W: I = [-s, 0], h = h11Snap(W, par), S = sSnap(W, par); if (h[1] < 0 || S[1] < -16) { wall = W; break; } }
  }
  // --- up: the cocked branch, linked, every cell stable
  // The float estimate of where the cocked branch loses stability (the fold, or the mode-2 bifurcation if that comes
  // first): the load λ(ξ*) = g(ξ*; 0) at ξ* = −max(√((R² − 4)/3), √(R² − 16)). It only scales the steps.
  const xs = R2m > 4 ? -max(sqrt((R2m - 4) / 3), R2m > 16 ? sqrt(R2m - 16) : 0) : 0;
  const lamFold = R2m > 4 && gF(xs, 0, Hm, R2m) > 0 ? gF(xs, 0, Hm, R2m) : SNAP_LAMBDA_CAP;
  const scaleL = max(1e-3, min(lamFold, SNAP_LAMBDA_CAP));
  const up: ChainCell[] = [];
  let lam = 0, step = scaleL / 16, prev = { X: ck.X as I, y: ck.y }, xiPrev = cubicRoots(0, Hm, R2m)[0]!;
  while (lam < SNAP_LAMBDA_CAP && step >= res * scaleL && up.length < 4000) {
    const lam1 = min(lam + step, SNAP_LAMBDA_CAP);
    const r1 = cubicRoots(lam1, Hm, R2m)[0]!;
    const face = krawSnap(prev.X, [lam, lam], par, prev.y);
    if (!(r1 < (wall ? wall[0] : Infinity))) { step /= 2; continue; }
    const c = certify(hull(hull([xiPrev, xiPrev], [r1, r1]), face), [lam, lam1], par, R2m);
    if (!c || stabOf(c.X, par) !== "stable" || !within(face, c.X) || (wall && !(c.X[1] < wall[0]))) { step /= 2; continue; }
    up.push({ lam: [lam, lam1], X: b2(c.X), y: c.y });
    lam = lam1; xiPrev = r1; prev = c; step *= 2;
  }
  const lamA = lam;
  if (lamA >= SNAP_LAMBDA_CAP) return stop("no-fold", `the cocked branch is certified stable all the way to λ = ${SNAP_LAMBDA_CAP}: it never snaps in the model's range`, { ...empty, rest, up }, base);
  if (!wall) return stop("unresolved", "no wall of proven instability between the detents", { ...empty, rest, up }, base);
  // --- past: a census just beyond λA with exactly one stable root, above the wall
  let past: Census | null = null, gap = max(4 * step, res * scaleL, 1e-12 * (1 + lamA));
  for (let k = 0; k < 40 && !past; k++, gap *= 2) {
    const lb = lamA + gap, c = census([lb, lb], par, Hm, R2m);
    if (!c) continue;
    const roots = censusRoots(c, par), st = roots.filter((x) => x.stab === "stable");
    if (roots.some((x) => x.stab === "open") || st.length !== 1 || !(st[0]!.X[0] > wall[1])) continue;
    past = c;
  }
  if (!past) return stop("unresolved", "no census past the chain's end proved a single stable state above the wall", { ...empty, rest, up, wall: b2(wall) }, base);
  const lamB = past.lam[0];
  // --- down: the far branch from λB back to rest, linked into the fired cell
  const far = censusRoots(past, par).find((x) => x.stab === "stable")!;
  const down: ChainCell[] = [];
  let at = lamB, dstep = lamB / 4, prevD = { X: far.X, y: far.y };
  let xiD = cubicRoots(lamB, Hm, R2m).slice(-1)[0]!;
  while (at > 0 && down.length < 4000) {
    if (dstep < 1e-12 * (1 + lamB)) return stop("unresolved", "the far branch could not be continued back to rest", { ...empty, rest, up, wall: b2(wall), past }, base);
    const lam0 = at - dstep < dstep * 1e-3 ? 0 : at - dstep;
    const r0 = cubicRoots(lam0, Hm, R2m).slice(-1)[0]!;
    const face = krawSnap(prevD.X, [at, at], par, prevD.y);
    const c = certify(hull(hull([xiD, xiD], [r0, r0]), face), [lam0, at], par, R2m);
    const last = lam0 === 0 ? krawSnap(c?.X ?? [0, 0], [0, 0], par, c?.y ?? 0) : null;
    if (!c || stabOf(c.X, par) !== "stable" || !within(face, c.X) || (last && !within(last, fr.X))) { dstep /= 2; continue; }
    down.push({ lam: [lam0, at], X: b2(c.X), y: c.y });
    at = lam0; xiD = r0; prevD = c; dstep *= 2;
  }
  // --- the fold bracket, the trace, the slope gate
  const A = up.length ? up[up.length - 1]! : { lam: [0, 0] as Band, X: b2(ck.X) };
  const fold = { lam: [lamA, lamB] as Band, force: [mul(pt(lamA), P.Fu)[0], mul(pt(lamB), P.Fu)[1]] as Band, xi: [A.X[0], wall[0]] as Band };
  const trace = traceCells(cocked[0], fired[1], nTrace, par);
  const proof: SnapProof = { rest, up, wall: b2(wall), past, down, trace };
  const slope = slopeOf(P, proof, p.strip.L);
  if (slope[1] > SNAP_SLOPE_MAX) cockedH11 = null;
  if (slope[1] > SNAP_SLOPE_MAX) return stop("out-of-range", `slope up to ${slope[1].toFixed(3)} rad passes the shallow-arch gate ${SNAP_SLOPE_MAX}`, proof, { ...base, slope: b2(slope) });
  return { params: P, proof, claims: { status: "certified", why: "", params: pc, ...base, fold, slope: b2(slope), rows: snapRows("certified", "", cockedH11, fold) } };
}
/** The slope π·r·|ξ|max/L over every graded state (the rest detents and both chains), as [0, its upper bound]. */
export function slopeOf(P: SnapParams, proof: SnapProof, L: number): I {
  let m = 0;
  for (const c of [...proof.up, ...proof.down]) m = max(m, abs(c.X[0]), abs(c.X[1]));
  if (proof.rest) for (const c of censusRoots(proof.rest, P)) m = max(m, abs(c.X[0]), abs(c.X[1]));
  return [0, div(mul(mul(PI_I, P.r), pt(m)), pt(L))[1]];
}

/** Solve and seal a snap-through problem. */
export function solveSnap(p: SnapProblem): SnapWitness {
  const core = snapCore(p);
  const body = { schema: SNAP_SCHEMA, kind: "snap" as const, problem: p, assumes: SNAP_ASSUMES, claims: core.claims, proof: core.proof };
  return { ...body, ...sealSnap(body) };
}

// =====================================================================================================================
// 3. Constant force
// =====================================================================================================================
export interface ConstantForceProblem {
  readonly kind: "constant-force";
  /** The negative-stiffness element: a pre-buckled strip (rise usually 0, R² > 4), driven at its first mode. */
  readonly strip: SnapStrip;
  /** The positive leaf in parallel: its stiffness k (N/mm) with a source (for a fixed–guided leaf 12EI/L³; Howell,
   *  Compliant Mechanisms, 2001, §5) and its preload F0 (N) at u = 0. */
  readonly leaf: { readonly k: Cited; readonly preload: Band };
  /** The shuttle stroke, mm of first-mode deflection u = r·ξ1 measured from the chord line. */
  readonly stroke: Band;
  /** The declared constant force and its tolerance, N. */
  readonly target: { readonly force: number; readonly tol: number };
  readonly cells?: number;
}
export interface ForceCell { readonly u: Band; readonly F: Band; readonly K: Band; readonly S: Band }
export interface ConstantForceWitness {
  readonly schema: typeof SNAP_SCHEMA;
  readonly kind: "constant-force";
  readonly problem: ConstantForceProblem;
  readonly assumes: readonly Assumption[];
  readonly claims: { readonly status: "certified" | "refused"; readonly why: string; readonly force: Band; readonly stiffness: Band; readonly rows: readonly SnapRow[] };
  readonly proof: { readonly cells: readonly ForceCell[] };
  readonly digest: string;
  readonly storedDigest: string;
}
/** Force and stiffness at shuttle cell u (mm): F = F0 + k·u + Fu·λ(u/r), K = dF/du = k + Fu·h11(u/r)/r; S for the
 *  held modes. */
export function forceCell(p: ConstantForceProblem, P: SnapParams, u: I): ForceCell {
  const par: Par = { H: P.H, R2: P.R2 }, xi = div(u, P.r);
  const Fat = (v: I) => add(add(p.leaf.preload, mul(p.leaf.k.band, v)), mul(P.Fu, gSnap(div(v, P.r), [0, 0], par)));
  const K = add(p.leaf.k.band, div(mul(P.Fu, h11Snap(xi, par)), P.r));
  // The natural form met with the mean-value form F(m) + K(U)(U − m): near zero stiffness the second is tight.
  const m = midOf(u), nat = Fat(u), mv = add(Fat([m, m]), mul(K, sub(u, [m, m])));
  return { u: b2(u), F: [max(nat[0], mv[0]), min(nat[1], mv[1])], K: b2(K), S: b2(sSnap(xi, par)) };
}
export function constantForceRows(p: ConstantForceProblem, cells: readonly ForceCell[]): SnapRow[] {
  const lo = p.target.force - p.target.tol, hi = p.target.force + p.target.tol;
  let F: I = cells[0]!.F, K: I = cells[0]!.K, S: I = cells[0]!.S;
  for (const c of cells) { F = hull(F, c.F); K = hull(K, c.K); S = hull(S, c.S); }
  const outside = cells.find((c) => c.F[0] > hi || c.F[1] < lo);
  const cf: SnapRow = F[0] >= lo && F[1] <= hi ? rowOf("constant-force", "met", F, p.target.tol, "N", `F stays within ${p.target.force} ± ${p.target.tol} N over the whole stroke (displacement-parameterised: the force is the unknown)`)
    : outside ? rowOf("constant-force", "short", outside.F, p.target.tol, "N", `at u ∈ [${outside.u[0].toFixed(4)}, ${outside.u[1].toFixed(4)}] mm the force is proven outside the band`)
    : rowOf("constant-force", "not_proven", F, p.target.tol, "N", "the force enclosure overlaps the band's edge");
  const neg = cells.find((c) => c.S[1] < -16);
  const held: SnapRow = S[0] > -16 ? rowOf("held-stability", "met", S, -16, "ratio", "with the shuttle held, every other mode is stable (S > −16)")
    : neg ? rowOf("held-stability", "short", neg.S, -16, "ratio", `at u ∈ [${neg.u[0].toFixed(4)}, ${neg.u[1].toFixed(4)}] mm the strip buckles into mode 2 even with the shuttle held (S < −16)`)
    : rowOf("held-stability", "not_proven", S, -16, "ratio", "S may reach −16 (mode 2)");
  const kn = cells.find((c) => c.K[1] < 0);
  const lc: SnapRow = K[0] > 0 ? rowOf("load-control", "met", K, 0, "ratio", "K > 0 over the stroke: each force gives one position")
    : kn ? rowOf("load-control", "short", kn.K, 0, "ratio", "K < 0 is proven on part of the stroke: under load control it snaps")
    : rowOf("load-control", "not_proven", K, 0, "ratio", "zero stiffness: K encloses 0, so the load does not determine the position (Krawczyk on the load cannot certify, and this is no bind); certified in displacement control instead");
  return [cf, held, lc];
}
export function solveConstantForce(p: ConstantForceProblem): ConstantForceWitness {
  const seal = (claims: ConstantForceWitness["claims"], cells: ForceCell[]) => {
    const body = { schema: SNAP_SCHEMA, kind: "constant-force" as const, problem: p, assumes: SNAP_ASSUMES, claims, proof: { cells } };
    return { ...body, ...sealSnap(body) };
  };
  const refuse = (why: string) => seal({ status: "refused", why, force: [0, 0], stiffness: [0, 0], rows: (["constant-force", "held-stability", "load-control"] as const).map((id) => rowOf(id, "not_proven", [0, 0], 0, id === "constant-force" ? "N" : "ratio", why)) }, []);
  const bad = snapProblemWhy({ kind: "snap", strip: p.strip, ends: "pinned", load: { kind: "sine-pad" } });
  if (bad) return refuse(bad);
  if (!(p.leaf && p.leaf.k && isBand(p.leaf.k.band) && p.leaf.k.band[0] >= 0 && typeof p.leaf.k.source === "string" && p.leaf.k.source.length > 0 && isBand(p.leaf.preload))) return refuse("the leaf's stiffness must be a cited band ≥ 0 and its preload a band");
  if (!(isBand(p.stroke) && p.stroke[0] < p.stroke[1] && Number.isFinite(p.target?.force) && Number.isFinite(p.target?.tol) && p.target.tol > 0)) return refuse("stroke must be a band with lo < hi; target force and tol > 0 declared");
  if (!(p.strip.L / p.strip.t[1] >= SNAP_SLENDER_MIN)) return refuse(`L/t below ${SNAP_SLENDER_MIN}`);
  const P = snapParams(p.strip), n = p.cells ?? 64, [a, b] = p.stroke;
  const slope = div(mul(PI_I, pt(max(abs(a), abs(b)))), pt(p.strip.L));
  if (slope[1] > SNAP_SLOPE_MAX) return refuse(`slope up to ${slope[1].toFixed(3)} rad passes the shallow-arch gate`);
  const cells: ForceCell[] = [];
  for (let i = 0; i < n; i++) cells.push(forceCell(p, P, [a + ((b - a) * i) / n, i === n - 1 ? b : a + ((b - a) * (i + 1)) / n]));
  let F: I = cells[0]!.F, K: I = cells[0]!.K;
  for (const c of cells) { F = hull(F, c.F); K = hull(K, c.K); }
  return seal({ status: "certified", why: "", force: b2(F), stiffness: b2(K), rows: constantForceRows(p, cells) }, cells);
}
/** The naive formulation, for the record: Krawczyk on the load (find u with F(u) = F_target) over the stroke. With
 *  zero stiffness its derivative encloses 0 and it cannot certify; it reports that and never a bind. */
export function loadControlKrawczyk(p: ConstantForceProblem, force: number): { readonly ok: boolean; readonly why: string } {
  const P = snapParams(p.strip), X: I = [p.stroke[0], p.stroke[1]], m = midOf(X);
  const c = forceCell(p, P, X), Fm = forceCell(p, P, [m, m]);
  const k = midOf(c.K);
  if (c.K[0] <= 0 && c.K[1] >= 0) return { ok: false, why: `the stiffness enclosure [${c.K[0].toFixed(3)}, ${c.K[1].toFixed(3)}] N/mm holds 0: no preconditioner contracts, not proven (zero stiffness, not a bind)` };
  const K = add(sub(pt(m), mul(pt(1 / k), sub(Fm.F, pt(force)))), mul(sub(pt(1), mul(pt(1 / k), c.K)), sub(X, pt(m))));
  return strictlyIn(K, X) ? { ok: true, why: "Krawczyk contracts: one position for this force" } : { ok: false, why: "Krawczyk does not contract on the stroke" };
}

// =====================================================================================================================
// Sealing and the energy landscape (for pages)
// =====================================================================================================================
/** digest: the declared view (schema, kind, problem, assumes, claims); storedDigest: everything as written. */
export function sealSnap(body: { readonly proof: unknown } & Record<string, unknown>): { digest: string; storedDigest: string } {
  const { proof, ...declared } = body;
  void proof;
  return { digest: snapSha(declared), storedDigest: snapSha(body) };
}
/** Π(ξ1; λ) on the symmetric set at float midpoints (for drawing the landscape; not a proof). */
export function landscape(H: number, R2: number, lam: number, xi: number): number {
  return 0.5 * (xi - H) ** 2 + (xi * xi - R2) ** 2 / 16 - lam * xi;
}
/** The strip's internal strain energy over the unit Eu at ξ1 (symmetric set): ½(ξ − H)² + S²/16. */
export const strainEnergy = (x: I, p: Par): I => add(scale(0.5, sqr(sub(x, p.H))), scale(1 / 16, sqr(sSnap(x, p))));
/** The bending part alone, ½∫EI(κ − κ0)² ds over Eu: ½(ξ − H)². */
export const bendingEnergy = (x: I, p: Par): I => scale(0.5, sqr(sub(x, p.H)));
/** sin(πx/L) over [x0, x1] ⊂ [0, L]. */
export const sineOver = (x0: number, x1: number, L: number): I => sinI(div(mul(PI_I, [x0, x1]), pt(L)));
