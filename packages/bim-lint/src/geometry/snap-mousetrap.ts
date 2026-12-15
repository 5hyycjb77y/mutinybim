// SPDX-License-Identifier: Apache-2.0
/**
 * The certified bistable mousetrap (round 19 capstone; the chaos review's §3). The spring is a pin-ended SHALLOW ARCH
 * LEAF (snap.ts, part 2): stress-free rise h·sin(πx/L), cocked by pressing it through into its inverted detent. The
 * trigger is a pad on the leaf's first mode pushing it back (a dead load, assumes snap-sine-pad). Its two detents are
 * the cocked (inverted) and fired (natural) states; with H = h/r in (4, 4.69) the leaf is bistable and loses stability
 * by a true symmetric fold (above 4.69 the mode-2 bifurcation comes first, and is bracketed the same way).
 *
 * The run, proven:
 *   1. cocked: the rest census proves exactly two stable states; the cocked one sits in a uniqueness box (stability);
 *   2. the trigger drives the cocked branch (a linked, stable chain) to the fold bracket [λA, λB] (fires);
 *   3. past the fold the only stable state is the far one, linked back to the fired detent (snap.ts's proof).
 *
 * The rows, in order:
 *   stability          the cocked detent (snap.ts).
 *   fires              the fold is reached within the trigger's declared force AND travel. The fold force lies in
 *                      [λA·Fu, λB·Fu]; the pad's travel to it in r·[A.lo − cocked.hi, wall.lo − cocked.lo] (the root
 *                      at λA is in box A; the stable branch never enters the wall). Met if the trigger's force and
 *                      travel both reach the bracket's top; short if either falls below its bottom (the branch is
 *                      certified stable up to there: it never fires); otherwise not proven.
 *   released-energy    ΔU = Eu·[U(cocked) − U(fired)], U = ½(ξ − H)² + S²/16: bending ½∫EI(κ − κ0)² ds plus the
 *                      membrane energy, both detents in their uniqueness boxes. ≥ E_req: met / short / not proven.
 *                      The bending part alone is reported in the row's reason.
 *   model-validity, design-margin-yield, first-cycle-yield, fatigue
 *                      via elastic-rows' materialRows, from STRAIN (E factored out, applied once after the cycle
 *                      reduction). The graded path is every symmetric equilibrium shape from the cocked detent through
 *                      the fired detent and the far branch's landing under the trigger (the quasi-static envelope of a
 *                      cock–fire–recock cycle; the snap transient is not graded, assumes snap-settles). Two fixed
 *                      material points, the midspan's top and bottom fibres, signed: ε = εu·(±√3(ξ − H) + S/4)
 *                      (bending (t/2)κ plus the uniform stretch). The peak is εu·(√3|ξ − H| + |S|/4)·E. One cycle per
 *                      cock; the life claim counts cocks.
 *   clearance          the leaf's top surface against a stop box above it (x0..x1, height z), by c_req. An ENERGY
 *                      bound on the snap's overshoot over every mode, with the trigger force held through the snap:
 *                      Π(ξ; λ) + kinetic = Π(fold; λ) ≤ E0, so ½Σ_{n≥2} n⁴ξn² ≤ E0 + λξ1 − ½(ξ1 − H)² and
 *                      |Σ_{n≥2} ξn sin(nπx/L)| ≤ √(2B·(π⁴/90 − 1)); and S ≥ ξ1² − R², so where that is positive
 *                      (ξ1² − R²)²/16 also comes off B (a ξ1 with B < 0 is unreachable). The leaf's height is ≤ r·(ξ1·sin(πx/L) + that)
 *                      + t/2 for every reachable state (no damping assumed: conservative). Met if the bound clears by
 *                      c_req; short if the fired detent at rest already sits within c_req of the stop (it must come
 *                      to rest there); otherwise not proven.
 *   Validity first (the paperclip): when model-validity is not met on the graded path, every row that reads the
 *   elastic model (stability, fires, released-energy, clearance) is not proven as well. With no detents there is no
 *   graded path, and the snap rows (stability short: not bistable) stand on their own.
 */
import { add, mul, pt, recip, scale, sinI, sqr, sqrtI, sub, PI_I, type I } from "./interval";
import type { Band, ElasticMaterial, SafetyFactors } from "./elastic-types";
import { materialRows, reduceStrainHistory, type LifeClaim, type StressCycle } from "./elastic-rows";
import type { Assumption } from "./moves-answer";
import { bendingEnergy, sealSnap, snapCore, strainEnergy, SNAP_ASSUMES, SNAP_SCHEMA, type SnapClaims, type SnapOptions, type SnapProof, type SnapRow, type SnapStrip } from "./snap";

const { max, min } = Math;
const div = (a: I, b: I): I => mul(a, recip(b));
const b2 = (x: I): Band => [x[0], x[1]];
const SQRT3 = sqrtI(pt(3));
/** 2·(π⁴/90 − 1) rounded up: Σ_{n≥2} n⁻⁴ = π⁴/90 − 1 = 0.0823232337… */
export const TAIL_MODES = 0.16465;
/** Cells per leg of the graded path (stress histories) and of the clearance sweep. */
export const PATH_CELLS = 32, REACH_CELLS = 256;

export interface MousetrapFixture {
  readonly kind: "mousetrap";
  readonly id: string;
  /** The leaf: pin-ended shallow arch (snap.ts). */
  readonly strip: SnapStrip;
  /** The trigger: its largest force (N) and its pad's travel (mm), both declared. */
  readonly trigger: { readonly force: number; readonly travel: number };
  /** Declared material record (bands with sources; the toy's are synthetic and say so). Its E band must contain the
   *  leaf's (one specimen throughout). */
  readonly material: ElasticMaterial;
  readonly factors: SafetyFactors | undefined;
  /** The fatigue claim, in cocks (one cycle each). */
  readonly life: LifeClaim | undefined;
  /** Required released energy, mJ. */
  readonly energyReq: number;
  /** The release stop: a box over x ∈ [x0, x1] (mm from the left pin) whose underside is z mm above the chord line;
   *  the leaf must clear it by `clearance` mm. */
  readonly stop: { readonly x0: number; readonly x1: number; readonly z: number; readonly clearance: number };
  readonly options?: SnapOptions;
}
export const MOUSETRAP_ASSUMES: readonly Assumption[] = [
  ...SNAP_ASSUMES,
  { id: "mousetrap-quasi-static-path", statement: "Stresses are graded over the symmetric equilibrium shapes from the cocked detent through the fired detent and the landing under the trigger load (cock, fire, recock by hand in displacement control). The snap transient's dynamic stresses are not graded." },
  { id: "mousetrap-trigger-held", statement: "Through the snap the trigger's force stays at its value at the fold (a dead load); damping is ignored in the clearance bound (it only lowers the reach)." },
  { id: "mousetrap-stress-from-strain", statement: "Surface strain ε = (t/2)·κ plus the uniform stretch, at the midspan fibres; stress = E·ε, E applied once after the cycle reduction. Uniaxial: |σ| is the equivalent stress." },
];
export interface MousetrapClaims {
  readonly snap: SnapClaims;
  /** ΔU and its bending part, mJ. */
  readonly energy: { readonly released: Band; readonly bending: Band } | null;
  /** The graded ξ1 range (cocked … landing) and the strain peak over it. */
  readonly path: Band | null;
  readonly peakStrain: Band | null;
  /** Clearance: the reach bound (mm, top surface) and the fired leaf's height at rest (lower bound), over the stop box. */
  readonly clearance: { readonly reach: Band; readonly rest: Band } | null;
  readonly rows: readonly SnapRow[];
}
export interface MousetrapWitness {
  readonly schema: typeof SNAP_SCHEMA;
  readonly kind: "mousetrap";
  readonly problem: MousetrapFixture;
  readonly assumes: readonly Assumption[];
  readonly claims: MousetrapClaims;
  readonly proof: SnapProof;
  readonly digest: string;
  readonly storedDigest: string;
}
export interface MousetrapAnswer { readonly witness: MousetrapWitness; readonly ms: number }

const rowOf = (id: SnapRow["id"], status: SnapRow["status"], value: I, limit: number, unit: SnapRow["unit"], why: string): SnapRow =>
  ({ id, status, value: b2(value), limit, unit, why });
const np = (id: SnapRow["id"], unit: SnapRow["unit"], why: string): SnapRow => rowOf(id, "not_proven", [0, 0], 0, unit, why);
const MAT_IDS = ["model-validity", "design-margin-yield", "first-cycle-yield", "fatigue"] as const;

/** Signed strain at the midspan top (+) or bottom (−) fibre over a ξ1 cell, and the peak |ε| over the strip. */
export function fibreStrain(x: I, sign: 1 | -1, H: I, R2: I, epsU: I): I {
  const bend = mul(SQRT3, sub(x, H));
  return mul(epsU, add(sign === 1 ? bend : [-bend[1], -bend[0]], scale(0.25, sub(sqr(x), R2))));
}
export function peakStrainOf(x: I, H: I, R2: I, epsU: I): I {
  const b = mul(SQRT3, sub(x, H)), s = scale(0.25, sub(sqr(x), R2));
  const ab = (v: I): I => (v[0] >= 0 ? v : v[1] <= 0 ? [-v[1], -v[0]] : [0, max(-v[0], v[1])]);
  return mul(epsU, add(ab(b), ab(s)));
}
/** Cells of [a, b], n of them; the last ends exactly at b. */
export const cellsOf = (a: number, b: number, n: number): I[] =>
  Array.from({ length: n }, (_, i) => [a + ((b - a) * i) / n, i === n - 1 ? b : a + ((b - a) * (i + 1)) / n] as I);

/** sin(πx/L) over the stop box and at its point nearest midspan. */
function sines(f: MousetrapFixture): { box: I; near: I } {
  const L = f.strip.L, s = (a: number, b: number) => sinI(div(mul(PI_I, [a, b]), pt(L)));
  const xs = min(max(L / 2, f.stop.x0), f.stop.x1);
  return { box: s(f.stop.x0, f.stop.x1), near: s(xs, xs) };
}
function fixtureWhy(f: MousetrapFixture): string | null {
  if (!f || f.kind !== "mousetrap") return "not a mousetrap fixture";
  const ok = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  if (!(ok(f.trigger?.force) && f.trigger.force >= 0 && ok(f.trigger.travel) && f.trigger.travel >= 0)) return "the trigger's force and travel must be declared (≥ 0)";
  if (!(ok(f.energyReq) && f.energyReq >= 0)) return "the required energy must be declared (≥ 0 mJ)";
  const s = f.stop;
  if (!(s && ok(s.x0) && ok(s.x1) && ok(s.z) && ok(s.clearance) && 0 <= s.x0 && s.x0 < s.x1 && s.x1 <= f.strip?.L && s.z > 0 && s.clearance >= 0)) return "the stop box must lie over the span, above the chord line, with a clearance ≥ 0";
  return null;
}

/** Prove the mousetrap's run and grade its rows. */
export function solveMousetrap(f: MousetrapFixture): MousetrapAnswer {
  const t0 = performance.now();
  const core = snapCore({ kind: "snap", strip: f.strip, ends: "pinned", load: { kind: "sine-pad" }, ...(f.options ? { options: f.options } : {}) });
  const claims = mousetrapClaims(f, core.claims, core.proof);
  const body = { schema: SNAP_SCHEMA, kind: "mousetrap" as const, problem: f, assumes: MOUSETRAP_ASSUMES, claims, proof: core.proof };
  return { witness: { ...body, ...sealSnap(body) }, ms: performance.now() - t0 };
}

/** The mousetrap's claims from a snap proof (exported so pages can regrade a declared change of factor). */
export function mousetrapClaims(f: MousetrapFixture, sc: SnapClaims, proof: SnapProof): MousetrapClaims {
  const bad = fixtureWhy(f);
  const stab = sc.rows.find((r) => r.id === "stability")!;
  if (bad) return { snap: sc, energy: null, path: null, peakStrain: null, clearance: null, rows: [stab, np("fires", "N", bad), np("released-energy", "mJ", bad), ...MAT_IDS.map((id) => np(id, id === "fatigue" ? "ratio" : "MPa", bad)), np("clearance", "mm", bad)] };
  const P = sc.params, par = { H: P.H as I, R2: P.R2 as I };
  const certified = sc.status === "certified" && !!sc.fold && !!proof.wall;
  // ---- fires
  let fires: SnapRow;
  let foldTravel: I | null = null;
  if (certified && sc.cocked) {
    const up = proof.up, A = up.length ? up[up.length - 1]!.X : sc.cocked;
    foldTravel = mul(P.r, [sub([A[0], A[0]], [sc.cocked[1], sc.cocked[1]])[0], sub([proof.wall![0], proof.wall![0]], [sc.cocked[0], sc.cocked[0]])[1]]);
    const F = sc.fold!.force, T = foldTravel, tr = f.trigger;
    const met = tr.force >= F[1] && tr.travel >= T[1], short = tr.force < F[0] || tr.travel < T[0];
    fires = short ? rowOf("fires", "short", F, tr.force, "N", tr.force < F[0] ? `the trigger's ${tr.force} N is below the fold's ${F[0].toFixed(4)} N: the cocked branch is certified stable up to there, it never fires` : `the trigger's ${tr.travel} mm travel is short of the ${T[0].toFixed(4)} mm the pad must move to the fold`)
      : met ? rowOf("fires", "met", F, tr.force, "N", `the fold lies in [${F[0].toFixed(4)}, ${F[1].toFixed(4)}] N and [${T[0].toFixed(4)}, ${T[1].toFixed(4)}] mm of pad travel: within the trigger's ${tr.force} N and ${tr.travel} mm`)
      : rowOf("fires", "not_proven", F, tr.force, "N", `the trigger's ${tr.force} N / ${tr.travel} mm falls inside the fold bracket [${F[0].toFixed(4)}, ${F[1].toFixed(4)}] N, [${T[0].toFixed(4)}, ${T[1].toFixed(4)}] mm`);
  } else if (sc.status === "no-fold") fires = rowOf("fires", "short", [0, 0], f.trigger.force, "N", sc.why);
  else fires = np("fires", "N", `no fold bracket: ${sc.why || sc.status}`);
  // ---- energy
  let energy: MousetrapClaims["energy"] = null, energyRow: SnapRow;
  if (sc.cocked && sc.fired) {
    const released = mul(P.Eu, sub(strainEnergy(sc.cocked, par), strainEnergy(sc.fired, par)));
    const bending = mul(P.Eu, sub(bendingEnergy(sc.cocked, par), bendingEnergy(sc.fired, par)));
    energy = { released: b2(released), bending: b2(bending) };
    const st = released[0] >= f.energyReq ? "met" : released[1] < f.energyReq ? "short" : "not_proven";
    energyRow = rowOf("released-energy", st, released, f.energyReq, "mJ", `ΔU = U(cocked) − U(fired) ∈ [${released[0].toFixed(4)}, ${released[1].toFixed(4)}] mJ against ${f.energyReq} mJ (bending ½∫EI(κ − κ0)² ds alone: [${bending[0].toFixed(4)}, ${bending[1].toFixed(4)}] mJ)`);
  } else energyRow = np("released-energy", "mJ", `no proven detents: ${sc.why || sc.status}`);
  // ---- material rows over the graded path
  let path: I | null = null, peakStrain: I | null = null, mat: SnapRow[];
  const mE = f.material?.E?.band, sE = f.strip.E;
  if (!sc.cocked || !sc.fired) mat = MAT_IDS.map((id) => np(id, id === "fatigue" ? "ratio" : "MPa", `no proven detents: ${sc.why || sc.status}`));
  else if (!(mE && mE[0] <= sE[0] && sE[1] <= mE[1])) mat = MAT_IDS.map((id) => np(id, id === "fatigue" ? "ratio" : "MPa", "the material's E band does not contain the leaf's: not the same specimen"));
  else {
    let top = sc.fired[1];
    for (const c of proof.down) top = max(top, c.X[1]);
    path = [sc.cocked[0], top];
    const cells = cellsOf(path[0], path[1], PATH_CELLS), H = P.H as I, R2 = P.R2 as I, eU = P.epsU as I;
    peakStrain = cells.map((x) => peakStrainOf(x, H, R2, eU)).reduce((a, b) => [max(a[0], b[0]), max(a[1], b[1])] as I);
    const leg = (sign: 1 | -1) => { const s = cells.map((x) => b2(fibreStrain(x, sign, H, R2, eU))); return [...s, ...s.slice().reverse()]; };
    const cycles: StressCycle[] = [];
    let why = "";
    for (const [sign, point] of [[1, "midspan top fibre"], [-1, "midspan bottom fibre"]] as const) {
      const r = reduceStrainHistory({ point, convention: "tension +, one cock–fire–recock cycle from the cocked detent", samples: leg(sign), cyclesPerUnit: 1 }, sE);
      if (!r.ok) why = r.why; else cycles.push(r.cycle);
    }
    mat = why ? MAT_IDS.map((id) => np(id, id === "fatigue" ? "ratio" : "MPa", why))
      : materialRows({ material: f.material, factors: f.factors, peak: mul(sE, peakStrain), cycles, life: f.life }).map((r) => ({ ...r }));
  }
  // ---- clearance
  let clearance: MousetrapClaims["clearance"] = null, clearRow: SnapRow;
  if (sc.fired) {
    const sn = sines(f), t = f.strip.t as I;
    const halfT = scale(0.5, t);
    const rest = add(mul(mul(P.r, sc.fired), sn.near), halfT);
    let reach: I = [-Infinity, -Infinity];
    if (certified) {
      const up = proof.up, A = up.length ? up[up.length - 1]!.X : sc.cocked!;
      const lam: I = sc.fold!.lam, xf: I = [A[0], proof.wall![0]];
      const E0 = sub(strainEnergy(xf, par), mul(lam, xf))[1];
      const D = add(add(scale(2, mul(par.H, lam)), sqr(lam)), scale(2, [E0, E0]))[1];
      const sd = sqrtI([D, D])[1], qlo = sub(add(par.H, lam), [sd, sd])[0], qhi = add(add(par.H, lam), [sd, sd])[1];
      let hi = -Infinity;
      for (const x of cellsOf(qlo, qhi, REACH_CELLS)) {
        // S ≥ ξ1² − R² (the other modes only add stretch), so when that is positive S²/16 ≥ (ξ1² − R²)²/16 comes off too.
        const s1 = max(0, sub(sqr(x), par.R2)[0]), q = scale(1 / 16, sqr([s1, s1]))[0];
        const B = sub(sub(add([E0, E0], mul(lam, x)), scale(0.5, sqr(sub(x, par.H)))), [q, q])[1];
        if (B < 0) continue; // no reachable state has this ξ1
        const tail = sqrtI(mul(pt(TAIL_MODES), [B, B]))[1];
        hi = max(hi, add(mul(x, sn.box), [tail, tail])[1]);
      }
      reach = add(mul(P.r, [hi, hi]), halfT);
    }
    clearance = { reach: b2(reach), rest: b2(rest) };
    const z = f.stop.z, c = f.stop.clearance;
    const gap: I = [z - reach[1], z - rest[0]];
    clearRow = z - rest[0] < c ? rowOf("clearance", "short", gap, c, "mm", `the fired leaf at rest is already within ${c} mm of the stop (its top at ≥ ${rest[0].toFixed(4)} mm, the stop at ${z} mm)`)
      : certified && z - reach[1] >= c ? rowOf("clearance", "met", gap, c, "mm", `the energy bound over every mode keeps the leaf's top under ${reach[1].toFixed(4)} mm through the snap: clear of the stop at ${z} mm by ≥ ${(z - reach[1]).toFixed(4)} mm`)
      : rowOf("clearance", "not_proven", gap, c, "mm", certified ? `the overshoot bound reaches ${reach[1].toFixed(4)} mm: within ${c} mm of the stop at ${z} mm, but contact is not proven` : `no fold bracket, so no overshoot bound: ${sc.why || sc.status}`);
  } else clearRow = np("clearance", "mm", `no proven fired detent: ${sc.why || sc.status}`);
  // ---- validity first
  // Only a graded path can vouch for (or condemn) the model; with no detents there is none, and the rows stand alone.
  const validity = mat[0]!;
  const gated = (r: SnapRow): SnapRow => !path || validity.status === "met" || r.status === "not_proven" ? r
    : { ...r, status: "not_proven", why: `model-validity is ${validity.status}: the elastic model is not vouched for past the reversible limit (${r.status} on its own numbers: ${r.why})` };
  return {
    snap: sc, energy, path: path ? b2(path) : null, peakStrain: peakStrain ? b2(peakStrain) : null, clearance,
    rows: [gated(stab), gated(fires), gated(energyRow), ...mat, gated(clearRow)],
  };
}

// ---------------------------------------------------------------- the toy's fixtures (synthetic numbers, labelled)
/** A SYNTHETIC spring-steel record: round numbers in the range of hardened carbon spring steel, for the toy and the
 *  tests. Not a datasheet; every source says so. */
export const MOUSETRAP_MATERIAL: ElasticMaterial = {
  id: "synthetic spring steel (toy record)",
  E: { band: [196000, 204000], source: "synthetic: 200 GPa ± 2 %" },
  nu: { band: [0.28, 0.3], source: "synthetic" },
  Sy: { band: [1150, 1250], source: "synthetic: hardened spring steel range" },
  Sut: { band: [1600, 1700], source: "synthetic" },
  density: { band: [7.8e-6, 7.9e-6], source: "synthetic" },
  endurance: { kind: "knee", Se: { band: [700, 760], source: "synthetic: about 0.45·Sut, rotating beam" } },
  derating: {
    kind: "marin", ka: { band: [0.62, 0.68], source: "synthetic: ground/cold-rolled surface" }, kb: { band: [1, 1], source: "synthetic: thin strip" },
    kc: { band: [1, 1], source: "bending" }, kd: { band: [1, 1], source: "room temperature" }, ke: { band: [0.814, 0.814], source: "Shigley table 6-5: 99 % reliability" },
    Kf: { band: [1, 1], source: "no notch at the midspan" },
  },
  reversibleLimit: { band: [1000, 1000], source: "synthetic: declared retraceable limit, below the 0.2 % offset yield" },
};
/** The toy's sliders. Span 80 mm and width 10 mm are fixed; t carries ±tTol and the leaf's E ±0.1 % (this coil's
 *  synthetic test value, inside the record's ±2 %). */
export interface MousetrapKnobs {
  readonly t: number; readonly H: number; readonly triggerForce: number; readonly triggerTravel: number;
  readonly ny: number; readonly nf: number; readonly cocks: number; readonly energyReq: number; readonly stopZ: number; readonly resolution: number;
  /** Relative thickness tolerance (± of t). */
  readonly tTol: number;
}
export function mousetrapFixture(k: MousetrapKnobs): MousetrapFixture {
  const r = k.t / Math.sqrt(12), tol = k.tTol;
  return {
    kind: "mousetrap", id: "bistable mousetrap (toy)",
    strip: { L: 80, b: [10, 10], t: [k.t * (1 - tol), k.t * (1 + tol)], E: [199800, 200200], rise: [k.H * r, k.H * r], preShorten: [0, 0] },
    trigger: { force: k.triggerForce, travel: k.triggerTravel }, material: MOUSETRAP_MATERIAL, factors: { ny: k.ny, nf: k.nf },
    life: { kind: "units", units: k.cocks }, energyReq: k.energyReq, stop: { x0: 30, x1: 50, z: k.stopZ, clearance: 0.5 },
    options: { resolution: k.resolution },
  };
}
export const MOUSETRAP_BASE: MousetrapKnobs = { t: 0.8, H: 4.4, triggerForce: 5, triggerTravel: 0.5, ny: 1.5, nf: 1.5, cocks: 10000, energyReq: 10, stopZ: 3, resolution: 1e-10, tTol: 5e-4 };
export const MOUSETRAP_PRESETS = {
  healthy: { ...MOUSETRAP_BASE },
  edge: { ...MOUSETRAP_BASE, t: 1.45, triggerForce: 50, stopZ: 5.5, energyReq: 200, ny: 1.01, nf: 1.01 },
  stiff: { ...MOUSETRAP_BASE, triggerForce: 2 },
  resolution: { ...MOUSETRAP_BASE, triggerForce: 3.33, resolution: 0.03, tTol: 0 },
  overstressed: { ...MOUSETRAP_BASE, t: 2, triggerForce: 150, stopZ: 7.5, energyReq: 200 },
} as const satisfies Record<string, MousetrapKnobs>;
