// SPDX-License-Identifier: Apache-2.0
/**
 * Metal diaphragms as large-deflection plates (round 19, class A/B): a clamped circular plate with a rigid centre boss,
 * under pressure and a stem force, past where small-deflection theory holds.
 *
 * Why this route. The adversarial review (ELASTIC-REVIEW-2026-12-14 §F) says Roark's small-deflection form breaks near
 * w > 0.3–0.5 t, so bending AND membrane action are both needed: the axisymmetric von Kármán equations (Timoshenko and
 * Woinowsky-Krieger, Theory of Plates and Shells, 2nd ed., §96–97). No closed form exists for them, and the classic
 * approximations (Timoshenko's energy method, Way's series) carry no proven remainder, so the SOUND route is a validated
 * boundary-value solve: interval Taylor integration with Picard-proved Lagrange remainders (as elastica.ts), and a
 * parametric Krawczyk test. The problem is posed in normalized radius ρ ∈ [β, 1], which is regular (the boss keeps
 * ρ ≥ β > 0), and the right-hand side is polynomial once R = 1/ρ is a state (R' = −R²). It is solved in its own scaled
 * variables, so E and h leave the ODE (parameters ν, W0 = s/h and the scaled stem force Fh; unknown r = 2πa²p/F, so
 * p = r·F/(2πa²) with no λ at all). Multiple shooting (4 or 8 segments; the interior states are unknowns too) keeps the
 * sensitivity of each segment small, and inside a segment Lohner-style derivative propagation (z ∈ z_c + C·Δ, C from
 * the step's Jacobian over the node box) gives a true derivative enclosure, so Krawczyk proves uniqueness as well as
 * existence. Naive interval shooting wraps a thousandfold here. Past what the mesh can verify Krawczyk fails, never lies.
 *
 * The solid plate (no boss) is the classic benchmark: near the centre ρ = 0 is a regular singular point, so the state at
 * ρ1 comes from the Frobenius series in t = ρ² (p = Φ/ρ, n = T/ρ; 4(k+1)(k+2)·p_{k+1} = (Q/2)δ_k0 + (np)_k,
 * 4(k+1)(k+2)·n_{k+1} = −6(1 − ν²)(p²)_k) with a majorant tail bound (|p_j|, |n_j| ≤ A·r^-j for j ≤ K and 5·A·r ≤ K + 2
 * make it hold for every j > K), then the same integrator out to the clamp. It is used for the benchmarks only.
 *
 * Gates (outside them: not_proven, model-out-of-range, never a number): thin plate h/a ≤ the declared limit; a flat
 * isotropic plate (corrugated diaphragms are out of scope: their profile is not a plate); the slope |dw/dr| ≤ the
 * declared von Kármán moderate-rotation limit over every segment's rough box; linear elastic: the whole-plate von Mises
 * envelope ≤ the material's reversible limit (elastic-rows' model-validity row, no factor).
 *
 * Effective area. A diaphragm's effective area changes with stroke: per stroke cell, A = (F_spring − F_bare)/p where
 * F_bare is the stem force that holds the unpressurized diaphragm at that stroke (negative: the plate pulls back), the
 * secant of F(p, s) from p = 0, as an enclosure; in scaled form A = 2πa²(1 − Fh_bare/Fh)/r, with no λ.
 * Stresses: radial and hoop at the clamp and the boss edge, both faces, signed, from dimensionless strains times
 * σ* = E(h/a)²/(1 − ν²); combined by von Mises (biaxial) and signed by the trace.
 */
import { DUAL, PLATE_ORDER, lohner, plateDResid, plateIntegrate, plateKrawczyk, plateResid, plateRun, plateThin, metalCellClaims, metalParams, type Dv, type MetalCellClaims, type PlateDeclC, type PlateRun, type SolveKind } from "./diaphragm-witness";
import type { Band, ElasticMaterial } from "./elastic-types";

export const DIAPHRAGM_SCHEMA = "mutiny.diaphragm/1" as const;
/** Shooting meshes tried in order: [segments, Taylor steps per segment]. */
export const SHOOTS: readonly (readonly [number, number])[] = [[4, 6], [8, 4]];

/** A declared limit with its source (no defaults: an undeclared limit is a refusal). */
export interface DeclaredLimit { readonly value: number; readonly source: string }
export interface MetalDiaphragm {
  readonly kind: "metal";
  /** Clamp radius a and rigid boss radius b, mm (drawing dimensions, taken exact). */
  readonly a: number;
  readonly b: number;
  /** Thickness band, mm. */
  readonly h: Band;
  readonly material: ElasticMaterial;
  /** Only "flat" is in the model; "corrugated" is refused (out of scope). */
  readonly form: "flat" | "corrugated";
  readonly isotropic: boolean;
  readonly validity: { readonly thinMax?: DeclaredLimit; readonly slopeMax?: DeclaredLimit };
}
export type PlateGate = "corrugated-out-of-scope" | "not-isotropic" | "thin-limit-undeclared" | "slope-limit-undeclared" | "not-thin" | "slope-past-limit" | "solver-limit" | "bad-plate";

/** The model gates that need no solve; null when the plate may be solved. */
export function plateGate(d: MetalDiaphragm): { gate: PlateGate; why: string } | null {
  if (d.form === "corrugated") return { gate: "corrugated-out-of-scope", why: "a corrugated diaphragm is not a flat plate: out of scope (its profile needs a shell model)" };
  if (d.form !== "flat") return { gate: "bad-plate", why: "form must be flat" };
  if (d.isotropic !== true) return { gate: "not-isotropic", why: "only an isotropic plate is in the model" };
  if (!(Number.isFinite(d.a) && Number.isFinite(d.b) && d.b > 0 && d.b < d.a && Array.isArray(d.h) && d.h[0] > 0 && d.h[0] <= d.h[1])) return { gate: "bad-plate", why: "radii 0 < b < a and a thickness band above 0" };
  const t = d.validity?.thinMax, sl = d.validity?.slopeMax;
  if (!t || !Number.isFinite(t.value) || !t.source) return { gate: "thin-limit-undeclared", why: "the thin-plate limit h/a is not declared (no default)" };
  if (!sl || !Number.isFinite(sl.value) || !sl.source) return { gate: "slope-limit-undeclared", why: "the moderate-rotation slope limit is not declared (no default)" };
  if (d.h[1] / d.a > t.value) return { gate: "not-thin", why: `h/a = ${d.h[1] / d.a} passes the declared thin limit ${t.value} (${t.source})` };
  return null;
}
export const plateDecl = (d: MetalDiaphragm): PlateDeclC => ({ a: d.a, b: d.b, h: d.h, E: d.material.E.band, nu: d.material.nu.band });

// ---------------------------------------------------------------- the float shooting (the solver's search; never trusted)
type F = { v: number; d: number[] };
const fc = (v: number, n: number): F => ({ v, d: new Array<number>(n).fill(0) });
const fadd = (a: F, b: F): F => ({ v: a.v + b.v, d: a.d.map((x, i) => x + b.d[i]!) });
const fsub = (a: F, b: F): F => ({ v: a.v - b.v, d: a.d.map((x, i) => x - b.d[i]!) });
const fmul = (a: F, b: F): F => ({ v: a.v * b.v, d: a.d.map((x, i) => x * b.v + a.v * b.d[i]!) });
const fsc = (k: number, a: F): F => ({ v: k * a.v, d: a.d.map((x) => k * x) });
const frec = (a: F): F => ({ v: 1 / a.v, d: a.d.map((x) => -x / (a.v * a.v)) });
function fjets(y0: F[], Q: F, Fh: F, c: F, n: number): F[][] {
  const N = y0[0]!.d.length, Zf = fc(0, N), Y = y0.map((v) => [v]);
  const [Ph, P, T, Tp, R, X, V] = Y as [F[], F[], F[], F[], F[], F[], F[]];
  const RR: F[] = [], RT: F[] = [], RPh: F[] = [];
  const conv = (A: F[], B: F[], k: number) => { let s = Zf; for (let j = 0; j <= k; j++) s = fadd(s, fmul(A[j]!, B[k - j]!)); return s; };
  const hQ = fsc(0.5, Q);
  for (let k = 0; k < n; k++) {
    RR[k] = conv(R, R, k); RT[k] = conv(R, T, k); RPh[k] = conv(R, Ph, k);
    const K = k + 1;
    Ph[K] = fsc(1 / K, P[k]!);
    P[K] = fsc(1 / K, fadd(fsub(fadd(fsub(conv(RR, Ph, k), conv(R, P, k)), fmul(hQ, X[k]!)), fmul(Fh, R[k]!)), conv(RT, Ph, k)));
    T[K] = fsc(1 / K, Tp[k]!);
    Tp[K] = fsc(1 / K, fsub(fsub(conv(RR, T, k), conv(R, Tp, k)), fmul(c, conv(RPh, Ph, k))));
    R[K] = fsc(-1 / K, RR[k]!);
    X[K] = k === 0 ? fc(1, N) : Zf;
    V[K] = fsc(1 / K, Ph[k]!);
  }
  return Y;
}
function fintegrate(y0: F[], Q: F, Fh: F, c: F, rho0: number, M = 24, n = 12, rho1 = 1): F[] {
  const h = (rho1 - rho0) / M;
  let y = y0;
  for (let i = 0; i < M; i++) {
    const a = fjets(y, Q, Fh, c, n);
    y = a.map((cs) => { let s = cs[n]!; for (let k = n - 1; k >= 0; k--) s = fadd(cs[k]!, fsc(h, s)); return s; });
  }
  return y;
}
/** Float residuals and their derivatives along [unknowns, params] at a point. */
function fresid(kind: SolveKind, g: MetalDiaphragm, u: number[], P: number[], params = true): { G: number[]; J: number[][]; JP: number[][] } {
  const np = P.length, nd = params ? 3 + np : 3, s = (v: number, i: number): F => ({ v, d: Array.from({ length: nd }, (_, j) => (j === i ? 1 : 0)) });
  const U = u.map((v, i) => s(v, i)), Pr = P.map((v, i) => (params ? s(v, 3 + i) : fc(v, nd)));
  if (kind === "nd" || kind === "ndbare") {
    const nu = Pr[0]!, omn = fsub(fc(1, nd), fmul(nu, nu)), beta = g.b / g.a, R0 = g.a / g.b;
    const Q = kind === "nd" ? fmul(U[2]!, Pr[2]!) : fc(0, nd), Fh = kind === "nd" ? Pr[2]! : U[2]!;
    const y0 = [fc(0, nd), U[0]!, U[1]!, fsc(R0, fmul(nu, U[1]!)), fc(R0, nd), fc(beta, nd), fc(0, nd)];
    const e = fintegrate(y0, Q, Fh, fsc(6, omn), beta);
    const Gf = [e[0]!, fsub(e[3]!, fmul(nu, e[2]!)), fadd(e[6]!, Pr[1]!)];
    return { G: Gf.map((x) => x.v), J: Gf.map((x) => x.d.slice(0, 3)), JP: Gf.map((x) => x.d.slice(3)) };
  }
  const [E, h, nu] = Pr as [F, F, F];
  const omn = fsub(fc(1, nd), fmul(nu, nu)), h2 = fmul(h, h);
  const lam = fmul(fsc(12 * g.a ** 4, omn), frec(fmul(E, fmul(h2, h2)))), tpa = 2 * Math.PI * g.a * g.a;
  let Q: F, Fh: F, st: F;
  if (kind === "balance") { st = Pr[5]!; Q = fmul(lam, U[2]!); Fh = fmul(lam, fsc(1 / tpa, fadd(Pr[3]!, fmul(Pr[4]!, Pr[5]!)))); }
  else { st = Pr[3]!; Q = fc(0, nd); Fh = fmul(lam, fsc(1 / tpa, U[2]!)); }
  const beta = g.b / g.a, R0 = g.a / g.b;
  const y0 = [fc(0, nd), U[0]!, U[1]!, fsc(R0, fmul(nu, U[1]!)), fc(R0, nd), fc(beta, nd), fc(0, nd)];
  const e = fintegrate(y0, Q, Fh, fsc(6, omn), beta);
  const Gf = [e[0]!, fsub(e[3]!, fmul(nu, e[2]!)), fadd(e[6]!, fmul(st, frec(h)))];
  return { G: Gf.map((x) => x.v), J: Gf.map((x) => x.d.slice(0, 3)), JP: Gf.map((x) => x.d.slice(3)) };
}
function solve3(A: number[][], b: number[]): number[] | null {
  const M = A.map((r, i) => [...r, b[i]!]);
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let r = i + 1; r < 3; r++) if (Math.abs(M[r]![i]!) > Math.abs(M[p]![i]!)) p = r;
    [M[i], M[p]] = [M[p]!, M[i]!];
    if (!(Math.abs(M[i]![i]!) > 0)) return null;
    for (let r = 0; r < 3; r++) if (r !== i) { const k = M[r]![i]! / M[i]![i]!; for (let c = i; c < 4; c++) M[r]![c]! -= k * M[i]![c]!; }
  }
  return M.map((r, i) => r[3]! / r[i]!);
}
export function inverse3(A: number[][]): number[][] | null {
  const cols = [0, 1, 2].map((j) => solve3(A, [0, 1, 2].map((i) => (i === j ? 1 : 0))));
  if (cols.some((c) => !c || !c.every(Number.isFinite))) return null;
  return [0, 1, 2].map((i) => [0, 1, 2].map((j) => cols[j]![i]!));
}
/** Damped Newton on the float residuals; null when it does not converge. */
export function plateNewton(kind: SolveKind, g: MetalDiaphragm, P: number[], guess: number[]): number[] | null {
  let u = guess.slice();
  const nrm = (x: number[]) => Math.max(...x.map(Math.abs));
  for (let it = 0; it < 30; it++) {
    const r = fresid(kind, g, u, P, false);
    if (!r.G.every(Number.isFinite)) return null;
    const du = solve3(r.J, r.G.map((x) => -x));
    if (!du) return null;
    let t = 1, un = u.map((v, i) => v + du[i]!);
    while (t > 1e-3) { const gn = fresid(kind, g, un, P, false).G; if (gn.every(Number.isFinite) && nrm(gn) <= nrm(r.G) * (1 - 1e-4 * t) + 1e-300) break; t /= 2; un = u.map((v, i) => v + t * du[i]!); }
    u = un;
    if (nrm(du) * t <= 1e-13 * (1 + nrm(u))) return u;
  }
  const last = fresid(kind, g, u, P, false).G;
  return nrm(last) < 1e-9 ? u : null;
}
/** A root at P: Newton from the guess, else a homotopy from the unloaded flat plate (load parameters scaled 0 → 1). */
export function plateSolve(kind: SolveKind, g: MetalDiaphragm, P: number[], guess: number[]): number[] | null {
  const direct = plateNewton(kind, g, P, guess);
  if (direct) return direct;
  const load = kind === "balance" ? [3, 4, 5] : kind === "bare" ? [3] : kind === "nd" ? [1, 2] : [1];
  for (let steps = 8; steps <= 512; steps *= 2) {
    let u: number[] | null = [0, 0, 0];
    for (let i = 1; i <= steps && u; i++) { const Pi = P.map((v, j) => (load.includes(j) ? (v * i) / steps : v)); u = plateNewton(kind, g, Pi, u); }
    if (u) return u;
  }
  return null;
}
/** Continuation in stroke from a known root at s0 to s (the other parameters fixed). */
export function plateContinue(kind: SolveKind, g: MetalDiaphragm, P: number[], sIndex: number, from: { s: number; u: number[] }, s: number): number[] | null {
  let u = from.u, at = from.s;
  for (let steps = 1; steps <= 256; steps *= 2) {
    u = from.u; at = from.s;
    let ok = true;
    for (let i = 1; i <= steps && ok; i++) {
      const si = from.s + ((s - from.s) * i) / steps, Pi = P.slice();
      Pi[sIndex] = si;
      const r = plateNewton(kind, g, Pi, u);
      if (!r) ok = false; else { u = r; at = si; }
    }
    if (ok && at === s) return u;
  }
  return null;
}

// ---------------------------------------------------------------- one verified cell
export interface CellSolve { readonly X: [number, number][]; readonly m: number[]; readonly Y: number[][]; readonly shoots: number; readonly steps: number }
const mid = (x: Band) => (x[0] + x[1]) / 2;
/** Gauss–Jordan inverse with partial pivoting (the preconditioner: any float matrix is sound, a good one contracts). */
export function inverseN(A: number[][]): number[][] | null {
  const n = A.length, M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(M[r]![i]!) > Math.abs(M[p]![i]!)) p = r;
    [M[i], M[p]] = [M[p]!, M[i]!];
    const d = M[i]![i]!;
    if (!(Math.abs(d) > 0)) return null;
    for (let c = 0; c < 2 * n; c++) M[i]![c]! /= d;
    for (let r = 0; r < n; r++) if (r !== i) { const k = M[r]![i]!; if (k) for (let c = 0; c < 2 * n; c++) M[r]![c]! -= k * M[i]![c]!; }
  }
  const out = M.map((r) => r.slice(n));
  return out.every((r) => r.every(Number.isFinite)) ? out : null;
}
/** The float trajectory's states [Φ, P, T, Tp, V] at the interior shooting nodes, appended to the three boss unknowns. */
function msStart(kind: SolveKind, g: MetalDiaphragm, u: number[], P: number[], K: number): number[] {
  const out = u.slice(), nd = 3;
  let nu: number, Q: number, Fh: number;
  if (kind === "nd" || kind === "ndbare") { nu = P[0]!; Q = kind === "nd" ? u[2]! * P[2]! : 0; Fh = kind === "nd" ? P[2]! : u[2]!; }
  else {
    const [E, h] = [P[0]!, P[1]!]; nu = P[2]!;
    const lam = (12 * g.a ** 4 * (1 - nu * nu)) / (E * h ** 4), tpa = 2 * Math.PI * g.a * g.a;
    Q = kind === "balance" ? lam * u[2]! : 0; Fh = kind === "balance" ? (lam * (P[3]! + P[4]! * P[5]!)) / tpa : (lam * u[2]!) / tpa;
  }
  const omn = 1 - nu * nu;
  const beta = g.b / g.a, R0 = g.a / g.b;
  let y = [fc(0, nd), fc(u[0]!, nd), fc(u[1]!, nd), fc(nu * R0 * u[1]!, nd), fc(R0, nd), fc(beta, nd), fc(0, nd)];
  const seg = (1 - beta) / K;
  for (let j = 1; j < K; j++) {
    y = fintegrate(y, fc(Q, nd), fc(Fh, nd), fc(6 * omn, nd), beta + (j - 1) * seg, 16, 12, beta + j * seg);
    out.push(y[0]!.v, y[1]!.v, y[2]!.v, y[3]!.v, y[6]!.v);
  }
  return out;
}
/** Verify a root of the float shooting over the parameter box P: multiple shooting with K segments, X from the
 *  first-order spread, then Krawczyk. */
export function verifyRoot(kind: SolveKind, d: MetalDiaphragm, P: Band[], m3: number[], shoots: readonly (readonly [number, number])[] = SHOOTS): { solve: CellSolve; K: [number, number][]; run: PlateRun } | null {
  const Pc = P.map(mid), g = plateDecl(d);
  for (const [K, M] of shoots) {
    const m = msStart(kind, d, m3, Pc, K), nU = m.length;
    const thin = plateThin(kind, g, m, Pc, K, M);
    if (!thin) continue;
    const pt = plateRun(kind, g, m.map((x) => [x, x] as [number, number]), Pc.map((x) => [x, x] as [number, number]), m, Pc, thin.segs, K, M);
    if (!pt) continue;
    const S = pt.S.map((row) => row.map((x) => (x[0] + x[1]) / 2)), Y = inverseN(S.map((r) => r.slice(0, nU)));
    if (!Y) continue;
    const spread = Y.map((row) => { let s = 0; for (let l = 0; l < P.length; l++) { let c = 0; for (let j = 0; j < nU; j++) c += row[j]! * S[j]![nU + l]!; s += Math.abs(c) * (P[l]![1] - P[l]![0]) / 2; } return s; });
    const off = Y.map((row) => Math.abs(row.reduce((s, y, j) => s + y * mid(thin.G[j]!), 0)));
    let X = m.map((v, i) => [v - 2 * (spread[i]! + off[i]!) - 1e-9 * (1 + Math.abs(v)), v + 2 * (spread[i]! + off[i]!) + 1e-9 * (1 + Math.abs(v))] as [number, number]);
    for (let it = 0; it < 4; it++) {
      const k = plateKrawczyk(kind, g, X, m, Y, P, Pc, K, M);
      if (k.ok) return { solve: { X, m, Y, shoots: K, steps: M }, K: k.K as [number, number][], run: k.run };
      if (!k.K || !k.K.every((x) => Number.isFinite(x[0]) && Number.isFinite(x[1]))) break;
      // ε-inflation: the next box is the image, hulled with the old box's centre and widened by a fifth
      X = k.K.map((x, i) => { const lo = Math.min(x[0], m[i]!), hi = Math.max(x[1], m[i]!), w = 0.2 * (hi - lo) + 1e-9 * (1 + Math.abs(m[i]!)); return [lo - w, hi + w] as [number, number]; });
      if (X.some((x, i) => x[1] - x[0] > 1e3 * (1 + Math.abs(m[i]!)))) break;
    }
  }
  return null;
}

/** One metal stroke cell: the balancing outlet pressure and the bare-diaphragm force, both verified, and the claims. */
export interface MetalCell { readonly s: [number, number]; readonly balance: CellSolve; readonly bare: CellSolve; readonly claims: MetalCellClaims; readonly K: [number, number][]; readonly m3: { balance: number[]; bare: number[] } }
export function metalCell(d: MetalDiaphragm, F0: Band, k: Band, s: Band, guess: { balance: number[]; bare: number[] }, shoots?: readonly (readonly [number, number])[]): MetalCell | null {
  const g = plateDecl(d), mp = metalParams(g, F0, k, s);
  const Pb = mp.bal as Band[], Pd = mp.bare as Band[];
  const mb = plateSolve("nd", d, Pb.map(mid), guess.balance), md = plateSolve("ndbare", d, Pd.map(mid), guess.bare);
  if (!mb || !md) return null;
  const vb = verifyRoot("nd", d, Pb, mb, shoots), vd = verifyRoot("ndbare", d, Pd, md, shoots);
  if (!vb || !vd) return null;
  const claims = metalCellClaims(g, s, F0, k, { K: vb.K, run: vb.run }, { K: vd.K });
  return { s: [s[0], s[1]], balance: vb.solve, bare: vd.solve, claims, K: vb.K, m3: { balance: mb, bare: md } };
}

// ---------------------------------------------------------------- benchmarks: linear theory and the solid plate
/**
 * Small-deflection closed form for the annular plate with a rigid boss (both edges clamped in slope), uniform pressure
 * q and stem force F (holding against q), stroke w0 along q. From D(φ' + φ/r)' = qr/2 − F/(2πr):
 * φ = q r³/(16D) − (F/(2πD))(r ln r/2 − r/4) + C1 r/2 + C2/r, φ(b) = φ(a) = 0, w0 = −∫_b^a φ dr. Returns F(q, w0).
 */
export function linearAnnulusForce(a: number, b: number, D: number, q: number, w0: number): number {
  // φ is linear in (q, F, C1, C2); solve the two slope conditions for C1, C2 at given (q, F), then w0 is linear in F.
  const phiParts = (r: number) => ({ q: r ** 3 / (16 * D), F: -(r * Math.log(r) / 2 - r / 4) / (2 * Math.PI * D), c1: r / 2, c2: 1 / r });
  const intParts = (r: number) => ({ q: r ** 4 / (64 * D), F: -((r * r * Math.log(r)) / 4 - (r * r) / 8 - (r * r) / 8) / (2 * Math.PI * D), c1: (r * r) / 4, c2: Math.log(r) });
  const pa = phiParts(a), pb = phiParts(b), ia = intParts(a), ib = intParts(b);
  // C(q, F) from [pb.c1 pb.c2; pa.c1 pa.c2][C1;C2] = −[pb.q q + pb.F F; pa.q q + pa.F F]
  const det = pb.c1 * pa.c2 - pb.c2 * pa.c1;
  const C = (rq: number, rf: number) => {
    const r1 = -(pb.q * rq + pb.F * rf), r2 = -(pa.q * rq + pa.F * rf);
    return [(r1 * pa.c2 - pb.c2 * r2) / det, (pb.c1 * r2 - r1 * pa.c1) / det] as const;
  };
  const W = (rq: number, rf: number) => { const [c1, c2] = C(rq, rf); return -((ia.q - ib.q) * rq + (ia.F - ib.F) * rf + (ia.c1 - ib.c1) * c1 + (ia.c2 - ib.c2) * c2); };
  const wq = W(q, 0), wF = W(0, 1);
  return (w0 - wq) / wF;
}
/** The solid clamped plate under pressure Q = q·a⁴/(D·h) with an immovable clamped edge: centre deflection w0/h as an
 *  enclosure, proven by a 2-unknown parametric Krawczyk (series start at ρ1 with its majorant tail, then the integrator).
 *  ν is a band; Q a band. Benchmark only (no witness). */
export function solidPlateCentre(Q: Band, nu: Band, opts: { rho1?: number; K?: number; M?: number } = {}): { ok: true; w0: [number, number]; p0n0: [number, number][] } | { ok: false; why: string } {
  const rho1 = opts.rho1 ?? 0.125, Kt = opts.K ?? 28, M = opts.M ?? 32, t1 = rho1 * rho1, r = 4 * t1;
  const D = DUAL;
  // float shooting for the guess (series to K, then the float integrator)
  const fstart = (p0: F, n0: F, Qf: F, cf: F) => {
    const N = p0.d.length; const p: F[] = [p0], n: F[] = [n0];
    for (let k = 0; k < Kt; k++) {
      let np: F = fc(0, N), pp: F = fc(0, N);
      for (let j = 0; j <= k; j++) { np = fadd(np, fmul(n[j]!, p[k - j]!)); pp = fadd(pp, fmul(p[j]!, p[k - j]!)); }
      const den = 4 * (k + 1) * (k + 2);
      p[k + 1] = fsc(1 / den, k === 0 ? fadd(np, fsc(0.5, Qf)) : np);
      n[k + 1] = fsc(-1 / den, fmul(fsc(1 / 6, cf), fsc(6, pp)));
    }
    const ev = (c: F[], f: (k: number) => number) => c.reduce((s, x, k) => fadd(s, fsc(f(k), x)), fc(0, N));
    const pv = ev(p, (k) => t1 ** k), pt = ev(p, (k) => (k ? k * t1 ** (k - 1) : 0)), nv = ev(n, (k) => t1 ** k), nt = ev(n, (k) => (k ? k * t1 ** (k - 1) : 0)), pint = ev(p, (k) => t1 ** (k + 1) / (k + 1));
    return [fsc(rho1, pv), fadd(pv, fsc(2 * t1, pt)), fsc(rho1, nv), fadd(nv, fsc(2 * t1, nt)), fc(1 / rho1, N), fc(rho1, N), fsc(0.5, pint)];
  };
  const fres = (u: number[], Qv: number, nv: number) => {
    const s = (v: number, i: number): F => ({ v, d: [i === 0 ? 1 : 0, i === 1 ? 1 : 0] });
    const c = fc(6 * (1 - nv * nv), 2), Qf = fc(Qv, 2), y0 = fstart(s(u[0]!, 0), s(u[1]!, 1), Qf, c);
    const e = fintegrate(y0, Qf, fc(0, 2), c, rho1, 64, 12);
    const G = [e[0]!, fsub(e[3]!, fsc(nv, e[2]!))];
    return { G: G.map((x) => x.v), J: G.map((x) => x.d), w0: -e[6]!.v };
  };
  // continuation in Q from 0
  let u = [-0.0, 0.0];
  const Qm = mid(Q), num = mid(nu);
  for (let i = 1; i <= 64; i++) {
    const Qi = (Qm * i) / 64;
    for (let it = 0; it < 30; it++) {
      const f = fres(u, Qi, num), det = f.J[0]![0]! * f.J[1]![1]! - f.J[0]![1]! * f.J[1]![0]!;
      const du = [-(f.G[0]! * f.J[1]![1]! - f.J[0]![1]! * f.G[1]!) / det, -(f.J[0]![0]! * f.G[1]! - f.G[0]! * f.J[1]![0]!) / det];
      u = [u[0]! + du[0]!, u[1]! + du[1]!];
      if (Math.max(Math.abs(du[0]!), Math.abs(du[1]!)) < 1e-14 * (1 + Math.abs(u[0]!) + Math.abs(u[1]!))) break;
    }
  }
  const f = fres(u, Qm, num), det = f.J[0]![0]! * f.J[1]![1]! - f.J[0]![1]! * f.J[1]![0]!;
  const Y = [[f.J[1]![1]! / det, -f.J[0]![1]! / det], [-f.J[1]![0]! / det, f.J[0]![0]! / det]];
  // interval: the series start with its majorant tail as duals over Δ = [p0, n0, Q, ν], then the Lohner propagation.
  const start = (U: [number, number][], P: [number, number][], seeds: boolean): Dv[] | null => {
    const nd = seeds ? 4 : 0, v = (x: [number, number], i: number): Dv => (seeds ? D.seed(x, i, nd) : D.dc(x, 0));
    const p: Dv[] = [v(U[0]!, 0)], n: Dv[] = [v(U[1]!, 1)], Qd = v(P[0]!, 2), nud = v(P[1]!, 3);
    const c = D.dsc(6, D.dsub(D.dc(D.ONE, nd), D.dmul(nud, nud)));
    for (let k = 0; k < Kt; k++) {
      let np = D.dc(D.Z, nd), pp = D.dc(D.Z, nd);
      for (let j = 0; j <= k; j++) { np = D.dadd(np, D.dmul(n[j]!, p[k - j]!)); pp = D.dadd(pp, D.dmul(p[j]!, p[k - j]!)); }
      const den = 4 * (k + 1) * (k + 2);
      p[k + 1] = D.ddk(k === 0 ? D.dadd(np, D.dsc(0.5, Qd)) : np, den);
      n[k + 1] = D.ddk(D.dneg(D.dmul(c, pp)), den);
    }
    // majorant: A bounds |coefficient|·r^j over values and every derivative, for j ≤ K
    let A = 0;
    for (let j = 0; j <= Kt; j++) for (const x of [p[j]!, n[j]!]) for (const w of [x.v, ...x.d]) A = Math.max(A, Math.max(Math.abs(w[0]), Math.abs(w[1])) * r ** j);
    if (!(5 * A * r <= Kt + 2)) return null; // the induction for values and for derivatives along p0, n0, Q and ν (|dc/dν| ≤ 6)
    const x = t1 / r, tail = (A * x ** (Kt + 1)) / (1 - x), tailT = (A / r) * ((Kt + 1) * x ** Kt / (1 - x) + x ** (Kt + 1) / (1 - x) ** 2), tailI = t1 * tail;
    const T = (e: number) => D.iv(-e, e);
    const pw = (k: number) => { let s = 1; for (let i = 0; i < k; i++) s *= t1; return s; };
    const ev = (cs: Dv[], f: (k: number) => number, e: number, dv: (k: number) => number = () => 1) => { let s: Dv = { v: T(e), d: new Array(nd).fill(0).map(() => T(e)) }; for (let k = 0; k < cs.length; k++) s = D.dadd(s, D.ddk(D.dmulI(cs[k]!, [f(k), f(k)]), dv(k))); return s; };
    const pv = ev(p, pw, tail), pt = ev(p, (k) => (k ? k * pw(k - 1) : 0), tailT), nv = ev(n, pw, tail), nt = ev(n, (k) => (k ? k * pw(k - 1) : 0), tailT), pint = ev(p, (k) => pw(k + 1), tailI, (k) => k + 1);
    return [D.dsc(rho1, pv), D.dadd(pv, D.dsc(2 * t1, pt)), D.dsc(rho1, nv), D.dadd(nv, D.dsc(2 * t1, nt)), D.dc(D.iv(1 / rho1, 1 / rho1), nd), D.dc([rho1, rho1], nd), D.dsc(0.5, pint),
      Qd, D.dc(D.Z, nd), c, nud, D.dc(D.Z, nd)];
  };
  const P: [number, number][] = [[Q[0], Q[1]], [nu[0], nu[1]]], Pc = [Qm, num], rho: [number, number] = [rho1, rho1];
  const z0c = start(u.map((v) => [v, v] as [number, number]), Pc.map((v) => [v, v] as [number, number]), false);
  if (!z0c) return { ok: false, why: "the series tail bound fails at the centre" };
  const thin = plateIntegrate(z0c, rho, M, PLATE_ORDER);
  if (!thin) return { ok: false, why: "a Picard inclusion failed on the centre run" };
  const nodes = thin.nodes.map((z) => z.map((d) => d.v)), Gm = plateResid(nodes[M]!);
  for (const fct of [1e-6, 1e-4, 1e-2]) {
    const X = u.map((v) => [v - fct * (1 + Math.abs(v)), v + fct * (1 + Math.abs(v))] as [number, number]);
    const z0 = start(X, P, true);
    if (!z0) return { ok: false, why: "the series tail bound fails over the box" };
    const Dl = [...X.map((x, i) => D.sub(x, [u[i]!, u[i]!])), ...P.map((x, l) => D.sub(x, [Pc[l]!, Pc[l]!]))];
    const run = lohner(z0, Dl, nodes, D.dk(D.sub(D.ONE, rho), M), M, PLATE_ORDER);
    if (!run) return { ok: false, why: "a Picard inclusion failed on some segment" };
    const dG = plateDResid(run.end), S = [0, 1].map((i) => [0, 1, 2, 3].map((j) => { let s: [number, number] = [0, 0]; for (let k = 0; k < 12; k++) s = D.add(s, D.mul(dG[i]![k]!, run.C[k]![j]!)) as [number, number]; return s; }));
    const K: [number, number][] = [];
    for (let i = 0; i < 2; i++) {
      let k: [number, number] = [u[i]!, u[i]!];
      for (let j = 0; j < 2; j++) k = D.sub(k, D.sc(Y[i]![j]!, Gm[j]!)) as [number, number];
      for (let l = 0; l < 2; l++) { let yg: [number, number] = [0, 0]; for (let j = 0; j < 2; j++) yg = D.add(yg, D.sc(Y[i]![j]!, S[j]![2 + l]!)) as [number, number]; k = D.sub(k, D.mul(yg, Dl[2 + l]!)) as [number, number]; }
      for (let j = 0; j < 2; j++) { let c: [number, number] = [i === j ? 1 : 0, i === j ? 1 : 0]; for (let q = 0; q < 2; q++) c = D.sub(c, D.sc(Y[i]![q]!, S[q]![j]!)) as [number, number]; k = D.add(k, D.mul(c, Dl[j]!)) as [number, number]; }
      K.push(k);
    }
    if (K.every((k, i) => k[0] > X[i]![0] && k[1] < X[i]![1])) {
      // w0 = −V(1) over every root in X for every parameter in P (the run's end box).
      const V = run.end[6]!;
      return { ok: true, w0: [-V[1], -V[0]], p0n0: K };
    }
  }
  return { ok: false, why: "Krawczyk failed" };
}
/** Timoshenko's energy-method large-deflection law for the clamped solid plate, immovable edge, ν = 0.3:
 *  w0/h + 0.488·(w0/h)³ = q·a⁴/(64·D·h) (Theory of Plates and Shells, 2nd ed., §97). Solved for w0/h by bisection. */
export function timoshenkoCentre(Q: number): number {
  let lo = 0, hi = Q / 64;
  for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (m + 0.488 * m ** 3 > Q / 64) hi = m; else lo = m; }
  return (lo + hi) / 2;
}
