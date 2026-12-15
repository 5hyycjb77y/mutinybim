// SPDX-License-Identifier: Apache-2.0
/**
 * The strain-wave flexspline (census row M356): the FREE shape of the rim on its wave generator, with unilateral
 * contact, in first-order ring theory (round 20). elastic-soft-witness.ts re-derives every number with zero imports.
 *
 * Round 18's prescribed-shape study (flexspline.ts) held the ring to the ellipse and found that doing so needs a pull
 * on |θ| ∈ (45°, 135°), so the imposed ellipse is not the free shape. This file solves the free shape instead: the ring
 * sits on the cam, touching where it is pushed and lifting off where it is not, and proves where it touches.
 *
 * The model (each line in `assumes`). A thin ring, neutral radius R0, bending stiffness EI = E′·b·t³/12, hoop
 * stiffness EA = E′·b·t, on a rigid frictionless 2-lobe cam whose radial profile, measured from the ring's neutral
 * circle, is g(θ) = δ + w0·cos 2θ to first order. δ is the declared FIT: the cam's perimeter-equivalent mean radius
 * less the ring's (interference > 0). The ring is centred (double symmetry) and its displacement w is first order:
 * inextensible in its n ≥ 2 modes, uniform hoop stretch w̄/R0 in its mean mode. With W = w/w0, Δ = δ/w0, k = EA·R0²/EI
 * = 12R0²/t², the energy (EI/2R0³)∫(L(W − W̄))² + (EA/2R0)·2π·W̄² (L = 1 + d²/dθ²) has the Euler–Lagrange equation
 *     L²W + (k − 1)·W̄ = p̂,     p̂ = p·R0⁴/(EI·w0) ≥ 0 the cam's pressure,
 * with W ≥ g/w0, p̂ ≥ 0 and p̂·(W − g/w0) = 0. The energy is strictly convex on doubly symmetric shapes and the
 * constraint set is convex, so a point meeting these conditions (with edge line forces ≥ 0) is THE equilibrium: the
 * minimiser, unique. No stability or uniqueness search is needed beyond proving the conditions.
 *
 * Regimes. Full contact (W = g/w0 everywhere) needs p̂ = kΔ + 9·cos 2θ ≥ 0: kΔ ≥ 9, an interference of at least
 * δ* = 9·w0/k = (3/4)·w0·t²/R0² (fractions of a micrometre). Below it the ring lifts off round the minor axis. On a
 * quarter, contact on [0, φ], free on [φ, π/2]: there p̂ = 0, so W = C0 + C1·cos ψ + C2·ψ·sin ψ (ψ = θ − π/2, even
 * about the minor axis) with C0 = −(k − 1)·W̄. W, W′ and W″ continue across θ = φ (the moment is continuous; W‴ jumps by
 * the edge line force F̂ ≥ 0), which fixes C1, C2 (a 2×2 system with determinant ψ − sin ψ·cos ψ ≠ 0) and C0; the mean
 * W̄ over the quarter closes the system in one scalar equation f(φ) = C0 + (k − 1)·W̄ = 0.
 *
 * The proof (no search in the checker; the solver stores a bracket and an edge-zone width):
 *  1. Root: f(φa) and f(φb) of strictly opposite signs in interval arithmetic: a root φ ∈ [φa, φb] (intermediate value).
 *     C0, C1, C2, W̄ are then enclosed over Φ = [φa, φb]; they hold the true root's values.
 *  2. Contact pressure: p̂(θ) = Δ + 9·cos 2θ − C0 falls on [0, π/2], so p̂ ≥ 0 on [0, φ] follows from p̂(Φ) > 0.
 *  3. Edge force: F̂ = W‴(φ⁺) − W‴(φ⁻) > 0.
 *  4. Lift-off: gap(θ) = W − Δ − cos 2θ > 0 on (φ, π/2]. Near the edge gap, gap′, gap″ vanish at φ and gap‴(φ⁺) = F̂, so
 *     gap(φ + h) ≥ h³·(F̂/6 − G4·h1/24) > 0 for 0 < h ≤ h1, G4 ≥ |gap⁗| over [φa, φb + h1] (h1 > φb − φa). Past φa + h1
 *     the stored cells, each by the mean-value form gap(m) + gap′(cell)·[−w/2, w/2] > 0, reach π/2.
 * Then the free shape's stresses: Δκ = −w0·(W + W″)/R0² (W + W″ = Δ − 3·cos 2θ on contact, C0 + 2·C2·cos ψ free), the
 * outer tooth-root fibre's strain (t_r/2 + t²/12R0)·Δκ − (t²/12R0)·mean Δκ + w0·W̄/R0 (bending, the bending-mode hoop
 * force N = M/R0 + const, and the mean stretch), σ = K_f·E′·ε, over cells round one stress cycle (half a relative turn);
 * the steady torque shear as round 18. These feed elastic-rows' material rows: a fatigue verdict ON THE FREE SHAPE.
 *
 * What it does not do. First order means the O(ε²) geometric terms (ε = w0/R0) are not enclosed for the free shape:
 * round 18 enclosed them for the prescribed ellipse (about 3–4 % of curvature at ε = 0.02); here they are listed. At
 * an exact fit the minor-axis lift-off is about 1 µm, below the cam's own second-order shape terms (≈ w0²/R0), so the
 * contact SET near the threshold is a first-order statement only. Every result is labelled "first-order free shape".
 * Point contact (the arc shrinking to the major-axis vertices, large clearance) is not built: not proven.
 */
import { canonicalJson, sha256HexOf } from "@permitzip/bim-kernel";
import type { Band, Cited, ElasticRow, RowStatus, StressHistory } from "./elastic-types";
import { materialRows, reduceHistory } from "./elastic-rows";
import { add, mul, neg, pt, recip, scale, sqr, sub, type I } from "./interval";
import { sinCosI } from "./elastica";
import { flexsplineFixtureProblem, sqrtOut, FLEXSPLINE_BASE, type FlexGate, type FlexsplineFixture } from "./flexspline";
import type { LifeClaim } from "./elastic-rows";
import type { SafetyFactors } from "./elastic-types";
import type { Assumption } from "./moves-answer";

export const FREE_SCHEMA = "mutiny.flexspline-free/1" as const;
export const FIRST_ORDER_FREE = "first-order free shape" as const;

export interface FlexsplineFreeFixture extends FlexsplineFixture {
  /** The cam's perimeter-equivalent mean radius less the ring's neutral radius, mm (interference > 0), cited. */
  readonly fit: { readonly delta: number; readonly source: string };
  readonly factors?: SafetyFactors;
  readonly life?: LifeClaim;
}
export type FreeRegime = "full-contact" | "lift-off";
export type FreeStop = "solved" | "refused" | "model-out-of-range" | "not-proven";
export interface FreeClaims {
  readonly k: Band;
  readonly Delta: Band;
  /** The contact half-angle bracket (rad) on the quarter; [π/2, π/2] for full contact. */
  readonly phi: Band;
  readonly C: readonly [Band, Band, Band];
  readonly Wbar: Band;
  /** Contact pressure at the arc's edge p̂(φ) (its least on the arc), and the edge line force F̂ (both ×EI·w0/R0⁴). */
  readonly pEdge: Band;
  readonly edgeForce: Band | null;
  /** Edge zone width (rad) and the bound G4 on |gap⁗| there; the far cells' breakpoints (rad), first at φa + h1. */
  readonly h1: number | null;
  readonly G4: Band | null;
  readonly cells: readonly number[] | null;
  /** The least proven gap over the far cells (×w0), and the lift-off at the minor axis in mm. */
  readonly gapMin: number | null;
  readonly liftoff: Band;
}
export type FreeRowId = "contact-set" | "minor-axis-clearance";
export interface FreeRow {
  readonly id: FreeRowId;
  readonly status: RowStatus;
  readonly value: Band | null;
  readonly limit: number | null;
  readonly relation: "proven" | "≥";
  readonly unit: "deg" | "mm";
  readonly basis: typeof FIRST_ORDER_FREE;
  readonly why: string;
}
export interface FreeWitness {
  readonly schema: typeof FREE_SCHEMA;
  readonly label: typeof FIRST_ORDER_FREE;
  readonly fixture: FlexsplineFreeFixture;
  readonly assumes: readonly Assumption[];
  readonly stop: FreeStop;
  readonly problem: string | null;
  readonly gates: readonly FlexGate[];
  readonly regime: FreeRegime | null;
  readonly modulus: Band | null;
  readonly claims: FreeClaims | null;
  readonly history: StressHistory | null;
  readonly peak: Band | null;
  readonly shear: Band | null;
  readonly rows: readonly FreeRow[];
  readonly material: readonly ElasticRow[];
  readonly digest: string;
}
export interface FreeAnswer { readonly kind: "flexspline-free"; readonly stop: FreeStop; readonly rows: readonly FreeRow[]; readonly material: readonly ElasticRow[]; readonly witness: FreeWitness }

export const FREE_ASSUMES: readonly Assumption[] = [
  { id: "flex-first-order-free", statement: "FIRST-ORDER free shape: linear thin-ring theory, inextensible in the n ≥ 2 modes with a uniform hoop stretch w̄/R0 in the mean mode (Timoshenko & Gere, Theory of Elastic Stability, 2nd ed., §7.1 for the curvature change). The O(ε²) geometric terms, ε = w0/R0, are NOT enclosed for the free shape; near the full-contact threshold the minor-axis lift-off is smaller than them." },
  { id: "flex-cam-first-order", statement: "The wave generator is a rigid, frictionless cam (its thin bearing included) with radial profile δ + w0·cos 2θ from the ring's neutral circle, δ the declared perimeter-equivalent fit; the ring is centred on it (double symmetry: the cup and output flange hold it)." },
  { id: "flex-unilateral", statement: "Unilateral contact: the cam pushes (p ≥ 0, edge line forces ≥ 0) and never pulls; off the contact arcs the gap is proven > 0. The energy is strictly convex on doubly symmetric shapes, so the proven complementarity point is the unique equilibrium." },
  { id: "flex-2d-ring", statement: "2D-ring rim bending of a thin ring of declared section; cup effects (coning, the rear diaphragm), tooth contact forces, centrifugal and thermal loads are out of scope." },
  { id: "flex-linear-elastic", statement: "Linear elastic within the material's reversible limit; plane strain E/(1 − ν²) when b/t is at or above the declared wide-rim ratio, else between E and it; quasi-static." },
  { id: "flex-tooth-root", statement: "The declared K_f multiplies the root fibre stress and the torque shear (τ = K_f·T/(2π·R0²·t_r), steady); the material record's derating must not apply K_f again (component derating)." },
];

// ---------------------------------------------------------------- arithmetic
const PI_ENC: I = [3.141592653589793, 3.1415926535897936];
const HALF_PI: I = [PI_ENC[0] / 2, PI_ENC[1] / 2];
const div = (a: I, b: I): I => mul(a, recip(b));
const hull = (a: I, b: I): I => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
const fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const sc = sinCosI;

/** The free-arc solution over a contact half-angle enclosure Φ (header, step 1). */
export function freeArc(Phi: I, Delta: I, k: I) {
  const psi = sub(Phi, HALF_PI);
  const [s, c] = sc(psi), [s2, c2] = sc(scale(2, Phi));
  const a11 = neg(s), a12 = add(s, mul(psi, c)), a21 = neg(c), a22 = sub(scale(2, c), mul(psi, s));
  const b1 = scale(-2, s2), b2 = scale(-4, c2);
  const det = sub(psi, mul(s, c));
  const C1 = div(sub(mul(b1, a22), mul(a12, b2)), det), C2 = div(sub(mul(a11, b2), mul(a21, b1)), det);
  const C0 = sub(sub(add(Delta, c2), mul(C1, c)), mul(C2, mul(psi, s)));
  const integ = add(add(add(add(mul(Delta, Phi), scale(0.5, s2)), mul(C0, neg(psi))), mul(C1, neg(s))), mul(C2, neg(sub(s, mul(psi, c)))));
  const Wbar = div(integ, HALF_PI);
  const f = add(C0, mul(sub(k, pt(1)), Wbar));
  return { psi, s, c, s2, c2, C0, C1, C2, Wbar, f };
}
/** gap, gap′ and gap⁗ on the free arc at θ (an interval), for the enclosed C's. */
export function gapParts(th: I, Delta: I, C0: I, C1: I, C2: I) {
  const psi = sub(th, HALF_PI), [s, c] = sc(psi), [s2, c2] = sc(scale(2, th));
  const W = add(add(C0, mul(C1, c)), mul(C2, mul(psi, s)));
  const gap = sub(sub(W, Delta), c2);
  const d1 = add(add(mul(neg(C1), s), mul(C2, add(s, mul(psi, c)))), scale(2, s2));
  const d4 = sub(add(mul(C1, c), mul(C2, add(scale(-4, c), mul(psi, s)))), scale(16, c2));
  return { gap, d1, d4 };
}
/** The float twin of f for the root search (solver only; never trusted). */
function fFloat(phi: number, D: number, k: number): number {
  const p = phi - Math.PI / 2, s = Math.sin(p), c = Math.cos(p);
  const a11 = -s, a12 = s + p * c, a21 = -c, a22 = 2 * c - p * s, b1 = -2 * Math.sin(2 * phi), b2 = -4 * Math.cos(2 * phi);
  const det = a11 * a22 - a12 * a21, C1 = (b1 * a22 - a12 * b2) / det, C2 = (a11 * b2 - a21 * b1) / det;
  const C0 = D + Math.cos(2 * phi) - C1 * c - C2 * p * s;
  const I0 = D * phi + Math.sin(2 * phi) / 2 - C0 * p - C1 * s - C2 * (s - p * c);
  return C0 + (k - 1) * I0 / (Math.PI / 2);
}
const strictSigns = (a: I, b: I) => (a[1] < 0 && b[0] > 0) || (a[0] > 0 && b[1] < 0);

// ---------------------------------------------------------------- the solve
const fmt = (x: number) => Number(x.toPrecision(5)).toString();
const DEG = (r: number) => (r * 180) / Math.PI;
export const freeSha = (v: unknown) => `sha256:${sha256HexOf(canonicalJson(v))}`;
const gateOf = (id: FlexGate["id"], value: I, limit: I): FlexGate => ({ id, value, limit, status: value[1] <= limit[0] ? "in" : value[0] > limit[1] ? "out" : "edge" });

export function solveFlexsplineFree(f: FlexsplineFreeFixture): FreeAnswer {
  const base = { schema: FREE_SCHEMA, label: FIRST_ORDER_FREE, fixture: f, assumes: FREE_ASSUMES } as const;
  const npRows = (why: string): FreeRow[] => [
    { id: "contact-set", status: "not_proven", value: null, limit: null, relation: "proven", unit: "deg", basis: FIRST_ORDER_FREE, why },
    { id: "minor-axis-clearance", status: "not_proven", value: null, limit: f?.teeth?.clearance ?? null, relation: "≥", unit: "mm", basis: FIRST_ORDER_FREE, why },
  ];
  const npMat = (why: string): ElasticRow[] => (["model-validity", "design-margin-yield", "first-cycle-yield", "fatigue"] as const).map((id) => ({ id, status: "not_proven" as const, value: [0, 0] as const, limit: 0, unit: id === "fatigue" ? "ratio" as const : "MPa" as const, why, refused: true as const }));
  const stopWith = (stop: FreeStop, why: string, more: Partial<FreeWitness> = {}): FreeAnswer => {
    const rows = npRows(why), material = npMat(why);
    const body = { ...base, stop, problem: null, gates: [], regime: null, modulus: null, claims: null, history: null, peak: null, shear: null, rows, material, ...more };
    return { kind: "flexspline-free", stop, rows, material, witness: { ...body, digest: freeSha(body) } };
  };
  const problem = flexsplineFixtureProblem(f) ?? (!f.fit || !fin(f.fit.delta) || typeof f.fit.source !== "string" || !f.fit.source ? "fit: a cited perimeter-equivalent fit δ (mm) is required" : null);
  if (problem) return stopWith("refused", `refused: ${problem}`, { problem });
  if (f.material.derating.kind !== "component") return stopWith("refused", "refused: K_f is applied to the stress here; the material must use component derating", { problem: "derating must be component" });
  const { R0, t, tr, b } = f.ring, w0 = f.waveGenerator.w0, z = f.teeth, m = f.material;
  const E = m.E.band as I, Estrain = div(E, sub(pt(1), sqr(m.nu.band as I)));
  const Ep: I = div(pt(b), pt(t))[0] >= f.rules.wideRim ? Estrain : hull(E, Estrain);
  const k = div(scale(12, sqr(pt(R0))), sqr(pt(t))), Delta = div(pt(f.fit.delta), pt(w0));
  const geomGates = [gateOf("thin-ring", div(pt(Math.max(t, tr)), pt(R0)), pt(f.rules.thinRing)), gateOf("small-w0", div(pt(w0), pt(R0)), pt(f.rules.smallW0))];
  const badG = geomGates.filter((g) => g.status !== "in");
  if (badG.length) return stopWith("model-out-of-range", `model-out-of-range: ${badG.map((g) => g.id).join(", ")}`, { gates: geomGates });

  // Regime and the contact set.
  const kD = mul(k, Delta);
  let regime: FreeRegime, claims: FreeClaims, phiI: I, C0: I, C2: I, Wbar: I, Wminor: I;
  if (kD[0] >= 9) {
    regime = "full-contact";
    phiI = HALF_PI; C0 = mul(neg(sub(k, pt(1))), Delta); C2 = [0, 0]; Wbar = Delta; Wminor = sub(Delta, pt(1));
    claims = { k, Delta, phi: HALF_PI, C: [C0, [0, 0], [0, 0]], Wbar, pEdge: sub(kD, pt(9)), edgeForce: null, h1: null, G4: null, cells: null, gapMin: null, liftoff: [0, 0] };
  } else if (kD[1] < 9) {
    regime = "lift-off";
    const D = Delta[0], kk = k[0];
    let a = NaN, bq = NaN, prev = fFloat(1e-3, D, kk);
    for (let i = 1; i <= 4000; i++) {
      const x = 1e-3 + ((Math.PI / 2 - 2e-3) * i) / 4000, v = fFloat(x, D, kk);
      if (Math.sign(v) !== Math.sign(prev)) { a = 1e-3 + ((Math.PI / 2 - 2e-3) * (i - 1)) / 4000; bq = x; break; }
      prev = v;
    }
    if (!fin(a)) return stopWith("not-proven", "not proven: no contact arc found; with this much clearance the contact shrinks toward point contact at the major-axis vertices, a regime not built", { gates: geomGates, regime: "lift-off" });
    for (let i = 0; i < 200 && bq - a > 1e-15; i++) { const mm = (a + bq) / 2; if (Math.sign(fFloat(mm, D, kk)) === Math.sign(fFloat(a, D, kk))) a = mm; else bq = mm; }
    let w = 1e-13, pa = a - w, pb = bq + w;
    for (let i = 0; i < 30 && !strictSigns(freeArc(pt(pa), Delta, k).f, freeArc(pt(pb), Delta, k).f); i++) { w *= 4; pa = a - w; pb = bq + w; }
    if (!strictSigns(freeArc(pt(pa), Delta, k).f, freeArc(pt(pb), Delta, k).f)) return stopWith("not-proven", "not proven: the contact edge's root could not be bracketed in interval arithmetic", { gates: geomGates, regime });
    phiI = [pa, pb];
    const fa = freeArc(phiI, Delta, k);
    C0 = fa.C0; C2 = fa.C2; Wbar = fa.Wbar; Wminor = add(fa.C0, fa.C1);
    const pEdge = sub(add(Delta, scale(9, fa.c2)), fa.C0);
    const W3p = add(mul(fa.C1, fa.s), mul(fa.C2, sub(scale(-3, fa.s), mul(fa.psi, fa.c))));
    const edgeForce = sub(W3p, scale(8, fa.s2));
    // Edge zone: the largest h1 (halving from 1/8) with F̂/6 − G4·h1/24 > 0, wider than the bracket.
    let h1 = 0.125, G4: I = [0, 0], ok = false;
    for (let i = 0; i < 40 && h1 > 4 * (pb - pa); i++, h1 /= 2) {
      const d4 = gapParts([pa, pb + h1], Delta, fa.C0, fa.C1, fa.C2).d4;
      G4 = [0, Math.max(Math.abs(d4[0]), Math.abs(d4[1]))];
      if (sub(div(edgeForce, pt(6)), div(mul(G4, pt(h1)), pt(24)))[0] > 0) { ok = true; break; }
    }
    // Far cells: from φa + h1 to π/2 (the enclosure's top), split until the mean-value form proves gap > 0.
    const cells: number[] = [], top = HALF_PI[1];
    let gapMin = Infinity;
    if (ok && pEdge[0] > 0 && edgeForce[0] > 0) {
      const stack: [number, number][] = [[(pa + h1) * (1 - 2 ** -50), top]];
      while (stack.length && cells.length < 20000) {
        const [u, v] = stack.pop()!, mmid = (u + v) / 2;
        const gm = gapParts(pt(mmid), Delta, fa.C0, fa.C1, fa.C2).gap, d1 = gapParts([u, v], Delta, fa.C0, fa.C1, fa.C2).d1;
        const g = add(gm, mul(d1, [-(v - u) / 2, (v - u) / 2]));
        if (g[0] > 0) { cells.push(u); gapMin = Math.min(gapMin, g[0]); }
        else if (v - u > 1e-9) stack.push([mmid, v], [u, mmid]);
        else { cells.length = 20001; break; }
      }
      cells.push(top);
    }
    const proven = ok && pEdge[0] > 0 && edgeForce[0] > 0 && cells.length > 1 && cells.length <= 20001;
    const liftoff = scale(w0, sub(Wminor, sub(Delta, pt(1))));
    claims = { k, Delta, phi: phiI, C: [fa.C0, fa.C1, fa.C2], Wbar, pEdge, edgeForce, h1: ok ? h1 : null, G4: ok ? G4 : null, cells: proven ? cells : null, gapMin: proven ? gapMin : null, liftoff };
    if (!proven) {
      const why = `not proven: complementarity not shown (edge pressure ${fmt(pEdge[0])}, edge force ${fmt(edgeForce[0])}, edge zone ${ok ? "ok" : "failed"}, far gap ${cells.length > 1 && cells.length <= 20001 ? "ok" : "failed"})`;
      return stopWith("not-proven", why, { gates: geomGates, regime, claims });
    }
  } else return stopWith("not-proven", `not proven: the fit δ = ${f.fit.delta} mm sits on the full-contact threshold (kΔ ∋ 9)`, { gates: geomGates });

  // Stresses round one cycle (header): cells over [0, π/2], mirrored.
  const N = f.resolution.samples, Kf = f.Kf.band as I, R0i = pt(R0);
  const fib = add(pt(tr / 2), div(pt(t * t), pt(12 * R0)));
  const hoop = add(div(mul(pt(t * t / (12 * R0)), mul(pt(w0), Wbar)), sqr(R0i)), div(mul(pt(w0), Wbar), R0i));
  const sigmaOf = (WW: I): I => mul(mul(Kf, Ep), add(mul(fib, mul(scale(-w0, WW), recip(sqr(R0i)))), hoop));
  const contactWW = (th: I) => sub(Delta, scale(3, sc(scale(2, th))[1]));
  const freeWW = (th: I) => add(C0, scale(2, mul(C2, sc(sub(th, HALF_PI))[1])));
  const quarter: Band[] = [];
  for (let j = 0; j < N; j++) {
    const u = (HALF_PI[0] * j) / N, v = j + 1 === N ? HALF_PI[1] : (HALF_PI[1] * (j + 1)) / N;
    let s: I;
    if (regime === "full-contact" || v <= phiI[0]) s = sigmaOf(contactWW([u, v]));
    else if (u >= phiI[1]) s = sigmaOf(freeWW([u, v]));
    else s = hull(sigmaOf(contactWW([u, Math.min(v, phiI[1])])), sigmaOf(freeWW([Math.max(u, phiI[0]), v])));
    quarter.push([s[0], s[1]]);
  }
  const samples = [...quarter, ...[...quarter].reverse()];
  const tau = mul(Kf, div(f.torque as I, mul(scale(2, PI_ENC), mul(sqr(R0i), pt(tr)))));
  let smax: I = samples[0]! as I, smin: I = samples[0]! as I;
  for (const x of samples) { smax = [Math.max(smax[0], x[0]), Math.max(smax[1], x[1])]; smin = [Math.min(smin[0], x[0]), Math.min(smin[1], x[1])]; }
  const absMax: I = [Math.max(0, smax[0], -smin[1]), Math.max(Math.abs(smax[1]), Math.abs(smin[0]))];
  const peak = sqrtOut(add(sqr(absMax), scale(3, sqr(tau))));
  const gates = [...geomGates, gateOf("linear-elastic", peak, m.reversibleLimit.band as I)];
  const cyclesPerUnit = z.fixed === "circular-spline" ? (2 * z.zc) / z.zf : 2;
  const history: StressHistory = {
    point: `${f.point.id}: outer tooth root on the flexspline`,
    convention: `signed circumferential stress, MPa, tension +, K_f applied, on the ${FIRST_ORDER_FREE}; one stress cycle = half a relative turn, ${2 * N} cell enclosures from the major axis passing the point; ${cyclesPerUnit} cycles per input turn (${z.fixed} fixed); steady torque shear in the peak`,
    samples, cyclesPerUnit,
  };
  const r = reduceHistory(history);
  const material = r.ok ? materialRows({ material: m, factors: f.factors, peak, cycles: [r.cycle], life: f.life }).map((x) => ({ ...x, why: `${FIRST_ORDER_FREE}: ${x.why}` })) : npMat(r.why);

  // Rows.
  const phiDeg: Band = [DEG(phiI[0]) * (1 - 1e-15), DEG(phiI[1]) * (1 + 1e-15)];
  const tipOff = sub(z.flexTipRadius as I, R0i);
  const minorGap = sub(sub(z.circularTipRadius as I, R0i), add(tipOff, scale(w0, Wminor)));
  const cStatus: RowStatus = minorGap[0] >= z.clearance ? "met" : minorGap[1] < z.clearance ? "short" : "not_proven";
  const lo = claims.liftoff;
  const contactWhy = regime === "full-contact"
    ? `met: full contact. The fit δ = ${f.fit.delta} mm is at least the threshold 9·w0/k = ${fmt(9 * w0 / k[0])} mm, so the hoop tension keeps the ring on the cam all round (least pressure kΔ − 9 = ${fmt(claims.pEdge[0])} ×EI·w0/R0⁴)`
    : `met: the ring touches the cam on |θ| ≤ ${fmt(phiDeg[0])}–${fmt(phiDeg[1])}° about each end of the major axis and lifts off between; contact pressure ≥ ${fmt(claims.pEdge[0])} and edge line forces ≥ ${fmt(claims.edgeForce![0])} (×EI·w0/R0⁴), gap > 0 off the arcs (edge zone ${fmt(claims.h1!)} rad by Taylor, then ${claims.cells!.length - 1} cells), lift-off at the minor axis ${fmt(lo[0] * 1000)}–${fmt(lo[1] * 1000)} µm`;
  const rows: FreeRow[] = [
    { id: "contact-set", status: "met", value: regime === "full-contact" ? [90, 90] : phiDeg, limit: null, relation: "proven", unit: "deg", basis: FIRST_ORDER_FREE, why: contactWhy },
    { id: "minor-axis-clearance", status: cStatus, value: [minorGap[0], minorGap[1]], limit: z.clearance, relation: "≥", unit: "mm", basis: FIRST_ORDER_FREE, why: `${cStatus === "met" ? "met" : cStatus === "short" ? "short" : "not proven"}: minor-axis tip gap ${fmt(minorGap[0])}–${fmt(minorGap[1])} mm on the free shape (lift-off included) against ${z.clearance} mm` },
  ];
  const body = { ...base, stop: "solved" as const, problem: null, gates, regime, modulus: [Ep[0], Ep[1]] as Band, claims, history, peak: [peak[0], peak[1]] as Band, shear: [tau[0], tau[1]] as Band, rows, material };
  return { kind: "flexspline-free", stop: "solved", rows, material, witness: { ...body, digest: freeSha(body) } };
}

// ---------------------------------------------------------------- the declared base
const decl = (lo: number, hi: number, what: string): Cited => ({ band: [lo, hi], source: `declared for the study (${what})` });
/** Round 18's base flexspline with a declared fit and life: an exact perimeter fit (δ = 0). */
export const FREE_BASE: FlexsplineFreeFixture = {
  ...FLEXSPLINE_BASE,
  id: "m356-free",
  fit: { delta: 0, source: "declared for the study: an exact perimeter fit of the wave generator in the bore" },
  material: { ...FLEXSPLINE_BASE.material, reversibleLimit: decl(800, 850, "as round 18") },
  factors: { ny: 1.5, nf: 1.5 },
  life: { kind: "infinite" },
};
