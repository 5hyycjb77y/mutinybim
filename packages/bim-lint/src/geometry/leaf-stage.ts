// SPDX-License-Identifier: Apache-2.0
/**
 * The large-stroke parallel-leaf flexure stage (M359's leaf variant): Ethel's pen on a stage carried by two
 * identical parallel leaves, each a clamped–guided elastica solved by elastica.ts's validated multiple shooting.
 *
 * Geometry, in the stage frame at home: each leaf runs along +x from a clamped root to the stage (length L); the
 * leaves sit at y = ∓separation/2; the stage is rigid and its reference is the midpoint of the leaf tips. The stroke
 * is along y. A declared force F·dir acts at `loadAt` (stage frame) and ramps 0 → F → 0; the pen sits at `pen`.
 * The two leaves, the stage rotation φ (= each leaf's tip angle), the rigid tip spacing, force balance and moment
 * balance are one Krawczyk system (elastica.ts, kind "leaf-stage"); every leaf's own tip loads are unknowns.
 *
 * One path for every specimen: the pose depends on the loads only through q = F·L²/(E·I) (lengths over L), so the
 * proof certifies the path q ∈ [0, cHi] once, where [cLo, cHi] holds every admissible specimen's full load. A
 * specimen with c traverses the prefix [0, c]. Rows are judged over that path:
 *   trace-reach         met: some piece with q ≤ cLo (every specimen passes it) has stroke ≥ requested;
 *                       short: the whole path is certified and every piece falls short (the declared force is the
 *                       drive limit: even the specimen pushed farthest is not pushed far enough);
 *                       otherwise not_proven (an inconclusive solve never reads short).
 *   trace-straightness  the pen's sideways distance from the ruler (a line through home along `ruler`) over the WHOLE
 *                       path, interior included (each band is read on `sub` pieces through its own Krawczyk operator
 *                       K(X; piece), which holds the root for every load in the piece). short: a piece every
 *                       specimen traverses (q ≤ cLo) is wholly out of tolerance; met: the path is certified to cHi
 *                       and every piece is within it; otherwise not_proven (some admissible specimens pass, some do
 *                       not, or the path stops first).
 *   return-home         one connected certified path from home through the reversal: consecutive bands are linked
 *                       (one root on the shared load), the first band's box holds the straight state, where its root
 *                       is unique (one uniqueness box for both endpoint roots); the model is elastic and stays
 *                       below the declared reversible limit, and every band is stable, so unloading retraces the
 *                       certified path. Then the return error is exactly 0 under the model: met against any declared
 *                       tolerance. Never short: a reversible model cannot witness a miss. Otherwise not_proven.
 *   stability           the second variation Q = Σℓ ∫ ηℓ′² + qℓ ηℓ² + G ψ² on ηℓ(0) = 0, ηℓ(1) = ψ (the stage turn),
 *                       G = f_app·R(φ)a − Σ fℓ·R(φ)b̃ℓ. Sufficient test: each leaf's Jacobi field v > 0 on (0, 1]
 *                       and Σ v′(1)/v(1) + G > 0 (Q ≥ ψ²(Σ v′/v + G) + Σ ∫ v²w′², the tip-position constraints
 *                       only shrink the space). met when it holds on every band; otherwise not_proven (never short:
 *                       the test is sufficient only).
 * The path stops (not_proven past it) where Krawczyk fails or where the model leaves its range: peak root stress over
 * the declared reversible limit (no factor), axial strain over 10⁻³ or a load ratio over 100.
 * Material rows (yield margin, Langer, Goodman) are elastic-core's: leafRootStress exports each leaf root's signed
 * stress history from strain (σ = −E·(t/2)·κ), never via stiffness, and the peak |σ| enclosure.
 */
import { add, mid, mul, neg, pt, recip, scale, sqr, sqrtI, sub, type I } from "./interval";
import type { Band, ElasticRow, StressHistory } from "./elastic-types";
import type { Assumption } from "./moves-answer";
import {
  ELASTICA_ASSUMES, ELASTICA_SCHEMA, EXT_MAX, SAFE, MAX_LOAD_RATIO, SLENDER_MIN, alCol, beCol, certifyBand, faceImage, jacobi, kAt, kaCol, layoutOf, linked,
  peakHigh, peakLow, sealElastica, sinCosI, slack, thCol, tipPos, type BandCert, type Layout, type PeakNode, type StoredBand,
} from "./elastica";

export interface LeafStageProblem {
  readonly kind: "leaf-stage";
  /** Each leaf: length L (mm, exact), thickness t, width b (mm), modulus E (MPa). */
  readonly leaf: { readonly L: number; readonly t: Band; readonly b: Band; readonly E: Band };
  /** Leaf spacing (mm), across the stroke. */
  readonly separation: number;
  /** Where the force acts and where the pen is, mm in the stage frame from the stage reference. */
  readonly loadAt: readonly [number, number];
  readonly pen: readonly [number, number];
  /** The drive: F (N) along dir (used as given), ramped 0 → F → 0. */
  readonly force: { readonly F: Band; readonly dir: readonly [number, number] };
  /** The ruler through home, its direction. */
  readonly ruler: readonly [number, number];
  /** Requested stroke along the ruler (mm), straightness and return tolerances (µm). */
  readonly stroke: number;
  readonly straightTol: number;
  readonly returnTol: number;
  /** The declared reversible stress limit (MPa) of the leaf material: the model-validity gate, no factor. */
  readonly reversibleLimit: Band;
}
export interface StageSub {
  readonly q: I;
  /** Pen travel along the ruler (mm), signed sideways distance from it (µm), stage parasitic x and |pen move| (µm),
   *  stage rotation (rad), each leaf's root curvature κ(0)·L. */
  readonly stroke: I; readonly e: I; readonly ux: I; readonly d: I; readonly phi: I;
  readonly k0: readonly [I, I];
}
export interface StageBandClaims {
  readonly subs: readonly StageSub[];
  readonly kLo: readonly [PeakNode, PeakNode];
  readonly kHi: readonly [number, number];
  /** max |β|, |α| over both leaves (load-ratio and extensibility gates). */
  readonly ratio: number; readonly beta: number;
  readonly stab: { readonly verdict: "stable" | "open"; readonly margin: I };
  /** This band starts at q = 0 and its box holds the straight state. */
  readonly home: boolean;
}
export interface LeafStageClaims {
  /** The path is certified on [0, certifiedTo]; `stop` says why it ends earlier than the root, "" if it does not. */
  readonly certifiedTo: number;
  readonly stop: string;
  readonly rows: readonly ElasticRow[];
  /** Hulls over the certified path: pen stroke (mm), stage parasitic x (µm) and rotation (rad). */
  readonly pose: { readonly stroke: I; readonly ux: I; readonly phi: I };
}
export interface LeafStageWitness {
  readonly schema: typeof ELASTICA_SCHEMA;
  readonly kind: "leaf-stage";
  readonly problem: LeafStageProblem;
  readonly assumes: readonly Assumption[];
  readonly proof: {
    readonly M: number; readonly order: number; readonly sub: number;
    /** Every specimen's full load c = 12·F·L²/(E·b·t³): at least [cLo, cHi]; the path tiles [0, cHi[1]]. */
    readonly cLo: I; readonly cHi: I;
    readonly bands: readonly (StoredBand & { readonly claims: StageBandClaims })[];
  };
  readonly claims: LeafStageClaims;
  readonly digest: string;
  readonly storedDigest: string;
}
export interface LeafStageAnswer extends LeafStageClaims {
  readonly kind: "leaf-stage";
  readonly witness: LeafStageWitness;
  readonly ms: number;
  readonly bandCount: number;
}
export const LEAF_STAGE_ASSUMES: readonly Assumption[] = [
  ...ELASTICA_ASSUMES.filter((a) => a.id !== "elastica-one-branch"),
  { id: "stage-rigid-identical", statement: "The stage is rigid and the two leaves are identical (one admissible specimen for both, held through the whole cycle); roots are perfectly clamped." },
  { id: "stage-one-path", statement: "Pose depends on the loads only through q = F·L²/EI; one certified path q ∈ [0, cHi] serves every admissible specimen, each traversing its prefix [0, c]." },
  { id: "stage-reversible-retrace", statement: "Below the declared reversible limit the leaves are elastic and path-independent: unloading retraces the certified loading path (hysteresis out of scope for metal leaves)." },
  { id: "stage-stress-joint", statement: "Exported stresses enclose every admissible specimen jointly (E and t taken over their bands at every load): conservative, never specimen by specimen." },
];

const { abs, max, min } = Math;
const hull = (a: I, b: I): I => [min(a[0], b[0]), max(a[1], b[1])];
const mag = (a: I) => max(abs(a[0]), abs(a[1]));
const mig = (a: I) => max(0, a[0], -a[1]);
const B = (b: Band): I => [b[0], b[1]];
const div = (a: I, b: I): I => mul(a, recip(b));

/** Every specimen's full load as an enclosure of its two extremes: cLo = 12·F_lo·L²/(E_hi·b_hi·t_hi³), cHi likewise. */
export function stageLoads(p: LeafStageProblem): { cLo: I; cHi: I; slender: I } {
  const L2 = sqr(pt(p.leaf.L));
  const c = (F: number, E: number, b: number, t: number): I => div(scale(12, mul(pt(F), L2)), mul(mul(pt(E), pt(b)), mul(pt(t), sqr(pt(t)))));
  return {
    cLo: c(p.force.F[0], p.leaf.E[1], p.leaf.b[1], p.leaf.t[1]),
    cHi: c(p.force.F[1], p.leaf.E[0], p.leaf.b[0], p.leaf.t[0]),
    slender: div(pt(p.leaf.L), B(p.leaf.t)),
  };
}
export function stageGate(p: LeafStageProblem, r: { cHi: I; slender: I }): string | null {
  const ok = (x: number) => Number.isFinite(x);
  if (![p.leaf.L, p.separation, p.stroke, p.straightTol, p.returnTol, ...p.loadAt, ...p.pen, ...p.force.dir, ...p.ruler].every(ok)) return "bad-input: a declared number is not finite";
  if (!(p.leaf.L > 0 && p.separation > 0 && p.leaf.t[0] > 0 && p.leaf.b[0] > 0 && p.leaf.E[0] > 0 && p.force.F[0] >= 0 && p.leaf.t[0] <= p.leaf.t[1] && p.leaf.b[0] <= p.leaf.b[1] && p.leaf.E[0] <= p.leaf.E[1] && p.force.F[0] <= p.force.F[1])) return "bad-input: lengths, section, modulus and force must be positive bands";
  if (!(abs(p.ruler[0]) + abs(p.ruler[1]) > 0)) return "bad-input: the ruler has no direction";
  if (!(r.slender[0] >= SLENDER_MIN)) return `model-out-of-range: slenderness L/t ≥ ${SLENDER_MIN} not shown (shear neglected)`;
  if (!(r.cHi[1] * (abs(p.force.dir[0]) + abs(p.force.dir[1])) <= MAX_LOAD_RATIO)) return `model-out-of-range: the load ratio F·L²/EI ≤ ${MAX_LOAD_RATIO} not shown`;
  return null;
}
const stageLayout = (p: LeafStageProblem, M: number, n: number): Layout =>
  layoutOf("leaf-stage", M, n, { w: p.separation / p.leaf.L, a: [p.loadAt[0] / p.leaf.L, p.loadAt[1] / p.leaf.L], fd: p.force.dir });
/** The sub-piece edges of a band: the same + − × ÷ in solver and checker. */
export function subEdges(lo: number, hi: number, S: number): number[] {
  const e = [lo];
  for (let j = 1; j < S; j++) e.push(min(hi, max(e[j - 1]!, lo + ((hi - lo) * j) / S)));
  e.push(hi);
  return e;
}
function stageBandClaims(p: LeafStageProblem, L: Layout, b: BandCert, S: number): StageBandClaims {
  const Lmm = p.leaf.L, rl = sqrtI(add(sqr(pt(p.ruler[0])), sqr(pt(p.ruler[1]))));
  const rx = div(pt(p.ruler[0]), rl), ry = div(pt(p.ruler[1]), rl);
  const px = p.pen[0] / Lmm, py = p.pen[1] / Lmm, y0 = L.yb[0];
  const edges = subEdges(b.P[0]![0], b.P[0]![1], S);
  const subs: StageSub[] = [];
  for (let j = 0; j < S; j++) {
    const q: I = [edges[j]!, edges[j + 1]!];
    const K = kAt(L, b, [q]);
    const tp = tipPos(L, K, [q], b.roughBox, 0);
    const phi = K[thCol(L, 0, L.M)]!, [sp, cp] = sinCosI(phi), omc = sub([1, 1], cp);
    const ux = add(sub(tp.X, [1, 1]), scale(y0, sp)), uy = add(tp.Y, scale(y0, omc));
    const dx = sub(sub(ux, scale(px, omc)), scale(py, sp)), dy = sub(add(uy, scale(px, sp)), scale(py, omc));
    const st = add(mul(dx, rx), mul(dy, ry)), e = sub(mul(dx, ry), mul(dy, rx));
    const dd = sqrtI(add(sqr(dx), sqr(dy)));
    subs.push({
      q, stroke: slack(scale(Lmm, st), Lmm), e: slack(scale(1000 * Lmm, e), 1000 * Lmm), ux: slack(scale(1000 * Lmm, ux), 1000 * Lmm), d: slack(scale(1000 * Lmm, dd), 1000 * Lmm), phi: slack(phi),
      k0: [slack(K[kaCol(L, 0, 0)]!), slack(K[kaCol(L, 1, 0)]!)],
    });
  }
  const j0 = jacobi(L, b, 0), j1 = jacobi(L, b, 1);
  const phi = b.X[thCol(L, 0, L.M)]!, [sp, cp] = sinCosI(phi), q = b.P[0]!;
  const rax = sub(scale(L.a[0], cp), scale(L.a[1], sp)), ray = add(scale(L.a[0], sp), scale(L.a[1], cp));
  let G = mul(q, add(scale(L.fd[0], rax), scale(L.fd[1], ray)));
  for (let l = 0; l < 2; l++) G = sub(G, scale(L.yb[l]!, add(mul(b.X[beCol(L, l)]!, sp), mul(b.X[alCol(L, l)]!, cp))));
  const ok = j0.pos && j1.pos && j0.v1[0] > SAFE && j1.v1[0] > SAFE;
  const margin = ok ? add(add(div(j0.vp1, j0.v1), div(j1.vp1, j1.v1)), G) : ([-Infinity, Infinity] as I);
  const stab = { verdict: (ok && margin[0] > SAFE ? "stable" : "open") as "stable" | "open", margin: ok ? slack(margin) : ([-1e300, 1e300] as I) };
  let ratio = 0, beta = 0;
  for (let l = 0; l < 2; l++) { const a = mag(b.X[alCol(L, l)]!), be = mag(b.X[beCol(L, l)]!); ratio = max(ratio, a, be); beta = max(beta, be); }
  const home = b.P[0]![0] === 0 && b.X.every((x) => x[0] <= 0 && 0 <= x[1]);
  return { subs, kLo: [peakLow(L, b.X, 0), peakLow(L, b.X, 1)], kHi: [slack([0, peakHigh(L, b, 0)])[1], slack([0, peakHigh(L, b, 1)])[1]], ratio, beta, stab, home };
}
/** Peak root stress coefficient E·t/(2L) over the bands: [lo, hi] MPa per unit normalized curvature. */
export function stressCoef(p: LeafStageProblem): I {
  return div(mul(B(p.leaf.E), B(p.leaf.t)), pt(2 * p.leaf.L));
}
/** Whether a band stays in the model's range: peak stress ≤ the reversible limit (no factor), axial strain, ratios. */
export function bandValid(p: LeafStageProblem, c: StageBandClaims, slender: I): string | null {
  const sig = mul(stressCoef(p), [0, max(c.kHi[0], c.kHi[1])]);
  if (!(sig[1] <= p.reversibleLimit[0])) return "model-out-of-range: peak leaf stress may pass the declared reversible limit";
  if (!(c.ratio <= MAX_LOAD_RATIO)) return `model-out-of-range: a leaf load ratio passes ${MAX_LOAD_RATIO}`;
  const ext = div(pt(c.beta), scale(12, sqr(slender)));
  if (!(ext[1] <= EXT_MAX)) return "model-out-of-range: axial strain passes 10⁻³ (extensibility neglected)";
  return null;
}
/** The four rows, from stored band claims only (the checker re-derives the same bytes). */
export function stageRowsFrom(p: LeafStageProblem, cLo: I, cHi: I, certifiedTo: number, stop: string, bands: readonly StageBandClaims[]): ElasticRow[] {
  const subs = bands.flatMap((b) => b.subs);
  const whole = certifiedTo === cHi[1] && bands.length > 0;
  const tail = stop ? `; the path stops at q = ${certifiedTo}: ${stop}` : "";
  // reach
  let sLo = 0, sHi = 0;
  for (const s of subs) { sLo = max(sLo, s.stroke[0]); sHi = max(sHi, s.stroke[1]); }
  const reachAt = subs.find((s) => s.q[1] <= cLo[0] && s.stroke[0] >= p.stroke);
  const reachShort = whole && subs.every((s) => s.stroke[1] < p.stroke);
  const reach: ElasticRow = reachAt
    ? { id: "trace-reach", status: "met", value: [sLo, sHi], limit: p.stroke, unit: "mm", why: `every specimen passes ${p.stroke} mm by q = ${reachAt.q[1]} (≤ cLo)` }
    : reachShort
      ? { id: "trace-reach", status: "short", value: [sLo, sHi], limit: p.stroke, unit: "mm", why: "the declared force is the drive limit: the whole path is certified and even the specimen pushed farthest stops short" }
      : { id: "trace-reach", status: "not_proven", value: [sLo, sHi], limit: p.stroke, unit: "mm", why: `the requested stroke is not shown for every specimen${tail}` };
  // straightness
  let eLo = 0, eHi = 0;
  for (const s of subs) { eLo = max(eLo, mig(s.e)); eHi = max(eHi, mag(s.e)); }
  const out = subs.find((s) => s.q[1] <= cLo[0] && mig(s.e) > p.straightTol);
  const inTol = whole && subs.every((s) => mag(s.e) <= p.straightTol);
  const straight: ElasticRow = out
    ? { id: "trace-straightness", status: "short", value: [eLo, eHi], limit: p.straightTol, unit: "um", why: `every specimen leaves the ruler by more than ${p.straightTol} µm at stroke ${out.stroke[0].toFixed(3)}–${out.stroke[1].toFixed(3)} mm (q ∈ [${out.q[0]}, ${out.q[1]}])` }
    : inTol
      ? { id: "trace-straightness", status: "met", value: [eLo, eHi], limit: p.straightTol, unit: "um", why: "the pen stays within tolerance over the whole path, interior included, for every specimen" }
      : { id: "trace-straightness", status: "not_proven", value: [eLo, eHi], limit: p.straightTol, unit: "um", why: whole ? "some admissible specimens stay within tolerance and some may not: the model cannot settle which this pen is" : `no excursion every specimen makes, and the path is not wholly certified${tail}` };
  // stability
  const stable = whole && bands.every((b) => b.stab.verdict === "stable");
  let mLo = Infinity, mHi = Infinity;
  for (const b of bands) { mLo = min(mLo, b.stab.margin[0]); mHi = min(mHi, b.stab.margin[1]); }
  if (!bands.length) { mLo = 0; mHi = 0; }
  const stab: ElasticRow = { id: "stability", status: stable ? "met" : "not_proven", value: [mLo, mHi], limit: 0, unit: "ratio",
    why: stable ? "each leaf's Jacobi field stays positive and Σ v′(1)/v(1) + G > 0 on every band: a strict minimum all the way" : `the sufficient second-variation test does not hold on the whole path${tail}` };
  // return home
  const home = bands.length > 0 && bands[0]!.home;
  let dHi = 0;
  for (const s of subs) dHi = max(dHi, s.d[1]);
  const back = whole && stable && home && p.returnTol >= 0;
  const ret: ElasticRow = back
    ? { id: "return-home", status: "met", value: [0, 0], limit: p.returnTol, unit: "um", why: "one linked, stable, elastic path from home through the reversal; home's root is unique in the first band's box, so the pen returns to its mark" }
    : { id: "return-home", status: "not_proven", value: [0, dHi], limit: p.returnTol, unit: "um", why: !whole ? `the path is not certified through the full load${tail}` : !stable ? "stability is not shown along the path" : "home is not shown to be the first band's root" };
  return [reach, straight, ret, stab];
}
function poseFrom(bands: readonly StageBandClaims[]): LeafStageClaims["pose"] {
  const subs = bands.flatMap((b) => b.subs);
  if (!subs.length) return { stroke: [0, 0], ux: [0, 0], phi: [0, 0] };
  let st = subs[0]!.stroke, ux = subs[0]!.ux, phi = subs[0]!.phi;
  for (const s of subs) { st = hull(st, s.stroke); ux = hull(ux, s.ux); phi = hull(phi, s.phi); }
  return { stroke: st, ux, phi };
}
export function stageClaims(p: LeafStageProblem, cLo: I, cHi: I, certifiedTo: number, stop: string, bands: readonly StageBandClaims[]): LeafStageClaims {
  return { certifiedTo, stop, rows: stageRowsFrom(p, cLo, cHi, certifiedTo, stop, bands), pose: poseFrom(bands) };
}
export interface StageOptions { readonly M?: number; readonly order?: number; readonly sub?: number; readonly bands0?: number; readonly maxBands?: number }

/** Certify the stage's load path, band by band in q, linking each to the last; refine where a row is undecided. */
export function solveLeafStage(p: LeafStageProblem, opts: StageOptions = {}): LeafStageAnswer {
  const t0 = performance.now();
  const M = opts.M ?? 8, n = opts.order ?? 10, S = opts.sub ?? 8, maxBands = opts.maxBands ?? 96;
  const L = stageLayout(p, M, n);
  const r0 = stageLoads(p);
  const r = { cLo: slack(r0.cLo), cHi: slack(r0.cHi), slender: r0.slender };
  const gate = stageGate(p, r);
  const certs: BandCert[] = [], claimsOf: StageBandClaims[] = [];
  let certifiedTo = 0, stop = gate ?? "";
  if (!gate) {
    const end = r.cHi[1], minW = end / 512;
    const breaks = new Set<number>([0, end, r.cLo[0], r.cLo[1], r.cHi[0]]);
    const n0 = opts.bands0 ?? 8;
    for (let j = 1; j < n0; j++) breaks.add((end * j) / n0);
    const edges = [...breaks].filter((x) => x >= 0 && x <= end).sort((a, b) => a - b);
    const queue: [number, number][] = [];
    for (let j = 0; j + 1 < edges.length; j++) queue.push([edges[j]!, edges[j + 1]!]);
    let tries = 0;
    while (queue.length && !stop) {
      if (++tries > 6 * maxBands || certs.length >= maxBands) { stop = "not-certified: band budget spent"; break; }
      const [lo, hi] = queue.shift()!;
      const prev = certs[certs.length - 1];
      const P: I[] = [[lo, hi]];
      const guess = prev ? prev.m : new Array<number>(L.dim).fill(0);
      const b = certifyBand(L, P, guess, prev ? faceImage(L, prev, P) : undefined, 0.5);
      const okLink = b && (!prev || linked(L, prev, b));
      const c = b && okLink ? stageBandClaims(p, L, b, S) : null;
      const bad = !b ? "not-certified: Krawczyk did not contract (a fold, a bifurcation or a load past the mesh)" : !okLink ? "branch-link: the band does not hold the previous band's root" : bandValid(p, c!, r.slender);
      const split = () => { const m = mid([lo, hi]); if (m > lo && m < hi) { queue.unshift([lo, m], [m, hi]); return true; } return false; };
      if (bad) {
        if (hi - lo > minW && split()) continue;
        stop = bad;
        break;
      }
      const undecided = c!.stab.verdict !== "stable" || c!.subs.some((s) => (mig(s.e) <= p.straightTol && mag(s.e) > p.straightTol) || (s.stroke[0] < p.stroke && s.stroke[1] >= p.stroke));
      if (undecided && hi - lo > minW && split()) continue;
      certs.push(b!); claimsOf.push(c!); certifiedTo = hi;
    }
  }
  const bands = certs.map((b, i) => ({ P: b.P, m: b.m, X: b.X, Y: b.Y, roughMid: b.roughMid, roughBox: b.roughBox, roughVar: b.roughVar, claims: claimsOf[i]! }));
  const claims = stageClaims(p, r.cLo, r.cHi, certifiedTo, stop, claimsOf);
  const body = { schema: ELASTICA_SCHEMA, kind: "leaf-stage" as const, problem: p, assumes: LEAF_STAGE_ASSUMES, proof: { M, order: n, sub: S, cLo: r.cLo, cHi: r.cHi, bands }, claims };
  const witness: LeafStageWitness = { ...body, ...sealElastica(body) };
  return { kind: "leaf-stage", ...claims, witness, ms: performance.now() - t0, bandCount: bands.length };
}

/**
 * Each leaf root's signed stress history and peak |σ| (MPa), for elastic-core's material rows after merge.
 * σ = −E·(t/2)·κ(0)/L at the root's +y face (the left of the leaf's tangent at s = 0): strain from curvature, never
 * via stiffness. One cycle per stroke: the certified pieces in load order, then the same in reverse (unloading
 * retraces the path). E and t are taken over their bands at every sample (joint over specimens, conservative).
 */
export function leafRootStress(w: LeafStageWitness): { readonly histories: readonly [StressHistory, StressHistory]; readonly peak: readonly [I, I]; readonly over: I } {
  const p = w.problem, coef = stressCoef(p), bands = w.proof.bands;
  const hist = (l: 0 | 1): StressHistory => {
    const up = bands.flatMap((b) => b.claims.subs.map((s) => neg(mul(coef, s.k0[l])) as Band));
    return {
      point: `leaf ${l} root, +y face (s = 0)`,
      convention: "signed bending stress σ = −E·(t/2)·κ(0) (MPa), tension positive; one cycle = load 0 → F → 0 along the certified path (pieces ascending, then descending); every admissible specimen enclosed jointly",
      samples: [...up, ...up.slice(0, -1).reverse()],
      cyclesPerUnit: 1,
    };
  };
  const peak = (l: 0 | 1): I => {
    let lo = 0, hi = 0;
    for (const b of bands) { lo = max(lo, b.claims.kLo[l].v); hi = max(hi, b.claims.kHi[l]); }
    return [mul(coef, [lo, lo])[0], mul(coef, [hi, hi])[1]];
  };
  return { histories: [hist(0), hist(1)], peak: [peak(0), peak(1)], over: [0, w.claims.certifiedTo] };
}
