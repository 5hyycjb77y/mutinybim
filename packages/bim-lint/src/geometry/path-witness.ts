// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for vehicle swept-path witnesses (checks.move kind "vehicle", witness kind
 * "path"; the solver is swept-path.ts). It imports nothing, and it does not retrace the solver's
 * method. The solver finds each pair's least clearance in closed form, from candidate points on
 * each corner's trace; this checker bisects the motion instead and bounds the distance over each
 * piece from interval poses, in its own arithmetic (each result rounded to nearest, then one float
 * outward; cos and sin widened by 8 ulps, since ECMA-262 bounds neither).
 *
 * The witness carries params { vehicle, start, segments, obstacles } (layer heights already on the
 * floor) and, per path segment, { index, from, to, pairs }, each pair { layer, obstacle, lower,
 * upper, upperAt, contactAt } as the solver found them. Re-derived here:
 *
 *  1. The path: the tandem rule, each segment finite, each arc's radius against the steering lock
 *     (wheelbase / tan lock, in intervals: exceeded or unresolved halts it), the poses in closed form
 *     (rear-axle midpoint on a circle about the ICR at (0, ±R) in the body frame), and the 1 µm drift
 *     halt. The witness must list exactly the segments the path runs (with the solver's route-length
 *     bookkeeping, in floats) and, in each, exactly one pair for every layer and obstacle whose height
 *     bands meet (a box whose turn is not finite is never cleared: it has no pair, as in the solver).
 *  2. A claimed lower > 0: over the whole segment the distance is > 0, at least lower − TOL_MM, and
 *     at least the obstacle's required clearance when the claim meets it. Proved by bisecting the
 *     segment: over a piece the pose is an interval box; if a separating axis (the obstacle's own two,
 *     the body's two) parts the shapes for every pose in it, the distance is the least of the vertex
 *     distances both ways (true for disjoint convex polygons), each bounded below. A post is a disc:
 *     its centre's distance to the layer, less its radius. A piece that can't be bounded well enough
 *     is halved, to depth 48 and 200,000 pieces a pair; past that it refuses (fail closed: a true
 *     least clearance exactly at a threshold is refused).
 *  3. A claimed upper: at the pose at upperAt the distance is at most upper (+ a hair for the
 *     reported route length): the reached value a short requirement row rests on.
 *  4. A claimed contactAt: at that pose the contact is witnessed: a vertex of one surely inside the
 *     other (a post: its centre surely nearer than its radius).
 * Turned boxes (rotDeg) are turned here directly: their corners turned about their plan centre into
 * the world, and the layer's corners turned back into the box's frame.
 * Steering ramps (segment kind "clothoid": the rear-axle path's curvature linear from k0 to k1 over
 * its length) are re-derived here by another rule: the heading is the quadratic h(φ) = h0 + L·(k0·φ +
 * (k1 − k0)·φ²/2) in the fraction φ, and the position is the Fresnel integral L·∫(cos h, sin h) dφ,
 * enclosed by two-point Gauss–Legendre on a power-of-two grid with its remainder |Δ|⁵/4320 · max|g⁗|,
 * bounded here by 3(a² + b)² (a = max|h'|, b = |h''|). Over a fraction box the pose is the grid pose
 * plus L·[0, Δ]·(cos, sin) of the heading's range (mean value theorem). Their least radius is checked
 * against the steering lock like an arc's (1/max|k|).
 * A trailer (vehicle.trailer) is re-derived too: its hitch angle by followerFences (below; the comparison
 * principle, not the solver's mean-value step), its pose from the tractor's box and that angle's box over
 * each fraction box, its layers' pairs like the tractor's. A segment whose hitch-angle range is not
 * strictly inside ±maxHitchDeg, or whose end angle's enclosure is wider than 1e-4 rad, ends the path there.
 * With trailer.againstTractor each segment also carries coupling pairs (trailer layer against tractor
 * layer, every pair whose height bands meet), checked like obstacle pairs with the tractor's layer as a
 * fixed box in the tractor's frame and the trailer posed there by the fenced hitch angle alone: axle
 * (−e − L_t·cos ψ, L_t·sin ψ), heading −ψ (the solver traces the turn about the pin in closed form).
 * A tiller (trailer.tiller.gain = g: the axle steered δ = −gψ) changes only the hitch ODE, to
 * ψ' = Ls·(κ − (sin mψ − eκ cos mψ)/(L_t·cos gψ)), m = 1 + g; the fences take it as given. A scheduled
 * tiller (trailer.tiller.schedule: δt piecewise linear in route length, held strictly within ±maxSteerDeg
 * over each segment, else the path ends there) gives ψ' = Ls·(κ − (sin(ψ − δt) − eκ cos(ψ − δt))/(L_t·cos δt)).
 * A front-axle clothoid (clothoid with axle "front") lays the ramp on the front axle's path: those
 * poses by the same Gauss–Legendre rule, from the front axle at the wheelbase ahead of the rear, turned
 * by the starting steering angle (startSteerDeg, else the angle the previous segment left: 0 after a
 * straight or at the start, atan(wheelbase/R) after an arc, atan(wheelbase·k1) after a rear clothoid,
 * the fenced end angle after a front one). The steering angle δ is the body's follower angle (pin on the
 * front axle, e = 0, length the wheelbase), fenced like a trailer's; the body is posed from the front
 * pose and δ, and the whole fenced range must lie strictly within ±maxSteerDeg, else the path ends there.
 * A partial segment (a fold into the cab witnessed before the jackknife limit, in a segment that passes it
 * later) carries every obstacle pair too, proved over [at, sought]: sought is at least its first fold
 * contact and at most its end.
 * A trailer behind a front-axle clothoid is a cascade: its hitch angle is fenced by drivenFences, driven by the
 * fenced steering angle (the tractor rolls at cos δ and turns at sin δ / wheelbase per unit of front path).
 * A second trailer (trailer.trailer: doubles) is fenced by chainedFences, its leader the first trailer's axle,
 * whose speed and turn rate are re-derived from the tractor's and the first hitch angle's fences (the first
 * trailer untillered or tillered by a gain, whose steered axle also moves sideways: tillerAxleLead; the second has no tiller and no trailer of its own). Its pose rides the first
 * trailer's: pin e₂ behind that axle. Each hitch's fenced range must lie strictly within its own limit, else the
 * path ends there (no partial segment with doubles); a reversing segment ends it unless trailer.trailer.reverse
 * is declared. Its coupling pairs (opted in by trailer.againstTractor, trailer.trailer.againstTrailer and
 * trailer.trailer.againstTractor) sit in the one coupling list: the first trailer against the tractor, the
 * second against the first (posed by ψ₂ alone in the first trailer's frame), the second against the tractor
 * (posed by ψ₁ and ψ₂ in the tractor's frame).
 * A converter dolly (trailer.trailer.dolly) puts one more follower between them: its drawbar (pin e₂ behind the first's
 * axle, length drawbar) fenced by chainedFences behind the first's axle, its own limit; then the second fenced behind the
 * dolly's axle (axleLead of the dolly), its kingpin `fifthWheel` behind that axle. Poses ride the chain unit by unit.
 * Not re-derived: offtracking (reported, not certified), and a claimed lower ≤ 0 (it claims nothing).
 */

type Iv = readonly [number, number];
type P2 = readonly [number, number];
export interface PathWitnessLayer { readonly id: string; readonly x: P2; readonly y: P2; readonly z: P2 }
export interface PathWitnessParams {
  readonly vehicle: { readonly wheelbase: number; readonly maxSteerDeg: number; readonly tandem?: { readonly spread: number }; readonly layers: readonly PathWitnessLayer[];
    readonly trailer?: { readonly hitch: number; readonly wheelbase: number; readonly maxHitchDeg: number; readonly startHitchDeg?: number; readonly againstTractor?: boolean; readonly tiller?: { readonly gain?: number; readonly schedule?: readonly { readonly at: number; readonly deg: number }[]; readonly maxSteerDeg?: number }; readonly layers: readonly PathWitnessLayer[];
      readonly trailer?: { readonly hitch: number; readonly wheelbase: number; readonly maxHitchDeg: number; readonly startHitchDeg?: number; readonly againstTractor?: boolean; readonly againstTrailer?: boolean; readonly reverse?: boolean; readonly layers: readonly PathWitnessLayer[];
        readonly dolly?: { readonly drawbar: number; readonly fifthWheel?: number; readonly maxHitchDeg: number; readonly startHitchDeg?: number } } } };
  readonly start: { readonly x: number; readonly y: number; readonly headingDeg: number };
  readonly segments: readonly ({ readonly kind: "straight"; readonly length: number } | { readonly kind: "arc"; readonly radius: number; readonly side: "left" | "right"; readonly deg: number }
    | { readonly kind: "clothoid"; readonly length: number; readonly k0: number; readonly k1: number; readonly axle?: "rear" | "front"; readonly startSteerDeg?: number })[];
  readonly obstacles: readonly (
    | { readonly id: string; readonly kind: "box"; readonly x: P2; readonly y: P2; readonly z: P2; readonly rotDeg?: number; readonly clearance?: number }
    | { readonly id: string; readonly kind: "post"; readonly at: P2; readonly radius: number; readonly z: P2; readonly clearance?: number })[];
}
export interface PathWitnessPair { readonly layer: string; readonly obstacle: string; readonly lower: number; readonly upper: number; readonly upperAt: number; readonly contactAt: number | null }
export interface PathWitnessSegment { readonly index: number; readonly from: number; readonly to: number; readonly pairs: readonly PathWitnessPair[]; readonly coupling?: readonly PathWitnessPair[]; readonly partial?: boolean; readonly sought?: number }
export type PathFault = "bad-input" | "length" | "segments" | "route" | "pairs" | "lower" | "upper" | "contact";
export type PathVerdict = { ok: true; to: number } | { ok: false; segment: number; reason: PathFault };

/** How far below a claimed lower the checker still accepts it, mm. Thresholds (0, the required
 * clearance) are proved exactly; this only bounds how far a claim may overstate the rest. */
export const TOL_MM = 1;
const DRIFT = 1e-3, MAX_DEPTH = 48, MAX_PIECES = 200_000;

// ---------------------------------------------------------------- own interval arithmetic
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const nextDown = (x: number) => -nextUp(-x);
const iv = (lo: number, hi: number): Iv => [nextDown(lo), nextUp(hi)];
const pt = (x: number): Iv => [x, x];
const add = (a: Iv, b: Iv) => iv(a[0] + b[0], a[1] + b[1]);
const sub = (a: Iv, b: Iv) => iv(a[0] - b[1], a[1] - b[0]);
function mul(a: Iv, b: Iv): Iv {
  const p = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]];
  return iv(Math.min(...p), Math.max(...p));
}
const sq = (a: Iv): Iv => (a[0] >= 0 ? iv(a[0] * a[0], a[1] * a[1]) : a[1] <= 0 ? iv(a[1] * a[1], a[0] * a[0]) : [0, nextUp(Math.max(a[0] * a[0], a[1] * a[1]))]);
const sqrtI = (a: Iv): Iv => [Math.max(0, nextDown(Math.sqrt(Math.max(0, a[0])))), nextUp(Math.sqrt(Math.max(0, a[1])))];
function widen(v: number, n = 8): Iv {
  let lo = v, hi = v;
  for (let i = 0; i < n; i++) { lo = nextDown(lo); hi = nextUp(hi); }
  return [lo, hi];
}
function trig(f: (x: number) => number, peak: number, t: Iv): Iv {
  if (!(t[1] - t[0] < 6)) return [-1, 1];
  const a = widen(f(t[0])), b = widen(f(t[1]));
  let lo = Math.min(a[0], b[0]), hi = Math.max(a[1], b[1]);
  const slack = 1e-9 * Math.max(1, Math.abs(t[0]), Math.abs(t[1]));
  const hits = (off: number) => { const k = Math.ceil((t[0] - slack - off) / (2 * Math.PI)); return off + 2 * k * Math.PI <= t[1] + slack; };
  if (hits(peak)) hi = 1;
  if (hits(peak + Math.PI)) lo = -1;
  return [Math.max(-1, lo), Math.min(1, hi)];
}
const cosI = (t: Iv) => trig(Math.cos, 0, t);
const sinI = (t: Iv) => trig(Math.sin, Math.PI / 2, t);
/** The checker's own cos and sin, for tests. The slack is relative (1e-9·|t|), far past π's and k's rounding at any finite t. */
export const checkerTrig = { cos: cosI, sin: sinI };
const RAD: Iv = [nextDown(Math.PI / 180), nextUp(Math.PI / 180)];
/** Distance from every point of the box (x, y) to the rectangle, enclosed (0 inside). */
function distRect(x: Iv, y: Iv, r: { x: P2; y: P2 }): Iv {
  const gap = (v: Iv, lo: number, hi: number): Iv => {
    const below = sub(pt(lo), v), above = sub(v, pt(hi));
    return [Math.max(0, below[0], above[0]), Math.max(0, below[1], above[1])];
  };
  return sqrtI(add(sq(gap(x, r.x[0], r.x[1])), sq(gap(y, r.y[0], r.y[1]))));
}

// ---------------------------------------------------------------- poses
interface Pose { readonly x: Iv; readonly y: Iv; readonly h: Iv }
type Seg = PathWitnessParams["segments"][number];
/** The pose over the fraction F ⊆ [0, 1] of a segment started at p (a clothoid: see clothoidPoses). */
function poseAt(p: Pose, g: Exclude<Seg, { kind: "clothoid" }>, F: Iv): Pose {
  if (g.kind === "straight") {
    const L = mul(pt(g.length), F);
    return { x: add(p.x, mul(L, cosI(p.h))), y: add(p.y, mul(L, sinI(p.h))), h: p.h };
  }
  const side = g.side === "left" ? 1 : -1, dir = side * Math.sign(g.deg);
  const turn = mul(mul(pt(dir * Math.abs(g.deg)), RAD), F), h = add(p.h, turn), sR = pt(side * g.radius);
  // About the ICR c = p + side·R·(−sin h0, cos h0): p(h) = p + side·R·(sin h − sin h0, cos h0 − cos h).
  return { x: add(p.x, mul(sR, sub(sinI(h), sinI(p.h)))), y: add(p.y, mul(sR, sub(cosI(p.h), cosI(h)))), h };
}
const lengthOf = (g: Seg) => (g.kind === "arc" ? g.radius * Math.abs(g.deg) * Math.PI / 180 : Math.abs(g.length));

const SQRT3: Iv = [nextDown(Math.sqrt(3)), nextUp(Math.sqrt(3))];
/** Poses along a clothoid started at p, over fraction boxes: grid poses by two-point Gauss–Legendre. */
function clothoidPoses(p: Pose, g: Extract<Seg, { kind: "clothoid" }>): (F: Iv) => Pose {
  const L = pt(g.length), k0 = pt(g.k0), dk = sub(pt(g.k1), k0), half = pt(0.5);
  const hOf = (F: Iv): Iv => add(p.h, mul(L, add(mul(k0, F), mul(mul(dk, sq(F)), half))));
  const absL = Math.abs(g.length), a = mul(pt(absL), pt(Math.max(Math.abs(g.k0), Math.abs(g.k1))))[1], b = mul(pt(absL), pt(Math.max(Math.abs(dk[0]), Math.abs(dk[1]))))[1];
  const s = add(sq(pt(a)), pt(b)), g4 = mul(pt(3), sq(s))[1], rem = mul(pt(g4), iv(1 / 4320, 1 / 4320))[1];
  let N = 16;
  while (N < 65536 && absL * rem / N ** 4 > 1e-7) N *= 2;
  const off = iv(0.5 / SQRT3[1], 0.5 / SQRT3[0]);
  const gauss = (fa: Iv, fb: Iv) => {
    const d = sub(fb, fa), m = mul(add(fa, fb), half), o = mul(d, off), t1 = hOf(sub(m, o)), t2 = hOf(add(m, o)), w = mul(d, half);
    const e = mul(mul(sq(sq(d)), d), pt(rem))[1], E: Iv = [-e, e];
    return { c: add(mul(w, add(cosI(t1), cosI(t2))), E), s: add(mul(w, add(sinI(t1), sinI(t2))), E) };
  };
  const xs: Iv[] = [p.x], ys: Iv[] = [p.y];
  for (let j = 0; j < N; j++) { const q = gauss(pt(j / N), pt((j + 1) / N)); xs.push(add(xs[j]!, mul(L, q.c))); ys.push(add(ys[j]!, mul(L, q.s))); }
  const at = (f: number): Pose => {
    const j = Math.min(N, Math.max(0, Math.floor(f * N)));
    if (f === j / N) return { x: xs[j]!, y: ys[j]!, h: hOf(pt(f)) };
    const q = gauss(pt(j / N), pt(f));
    return { x: add(xs[j]!, mul(L, q.c)), y: add(ys[j]!, mul(L, q.s)), h: hOf(pt(f)) };
  };
  return (F) => {
    const p0 = at(F[0]);
    if (F[0] === F[1]) return p0;
    const H = hOf(F), D = mul(L, [0, sub(pt(F[1]), pt(F[0]))[1]]);
    return { x: add(p0.x, mul(D, cosI(H))), y: add(p0.y, mul(D, sinI(H))), h: H };
  };
}

// ---------------------------------------------------------------- the follower (trailer hitch angle)
/**
 * The hitch angle ψ of a follower (a trailer axle L_t behind a hitch pin e behind the leader's rear
 * axle) over one leader segment: ψ' = Ls·(κ − (sin ψ − eκ cos ψ)/L_t) in the fraction φ. The solver
 * (follower.ts) encloses it by a mean-value Taylor step with an exp Jacobian; this checker uses the
 * comparison principle instead: a scalar ODE's solutions never cross, so every solution from [lo, hi]
 * lies between the solutions from lo and from hi. Each fence is a point started anew every step, so
 * nothing wraps: from a point u, ψ(h) ∈ u + h·F(u) + h²/2·F'(B) (Lagrange remainder over the step's
 * a priori box B, Picard: u + [0, h]·F(B) ⊆ B), and the next fence is that interval's lower (upper)
 * end. Its own grid: N = ⌈|Ls| / stepMm⌉ steps (4 mm; a front-axle clothoid's steering angle, whose
 * width the body's pose carries on, 1 mm), at least 4. Null: no a priori box (fail closed).
 */
export interface FollowerFences { readonly at: (f: number) => Iv; readonly over: (F: Iv) => Iv; readonly rate: (F: Iv, Y: Iv) => Iv; readonly kappa: (F: Iv) => Iv; readonly end: Iv; readonly range: Iv }
export function followerFences(Lt: number, e: number, L: Iv, K0: Iv, K1: Iv, Y0: Iv, g = 0, stepMm = 4): FollowerFences | null {
  if (!(Lt > 0) || !Number.isFinite(Lt) || !Number.isFinite(e) || ![...L, ...K0, ...K1, ...Y0].every(Number.isFinite) || !(Y0[0] <= Y0[1]) || !(g >= 0 && Number.isFinite(g))) return null;
  const E = pt(e), DK = sub(K1, K0), inv = iv(1 / Lt, 1 / Lt);
  const kOf = (F: Iv): Iv => add(K0, mul(DK, F));
  let F = (Y: Iv, K: Iv): Iv => mul(L, sub(K, mul(sub(sinI(Y), mul(mul(E, K), cosI(Y))), inv)));
  let dF = (Y: Iv, K: Iv): Iv => add(mul(mul(mul(L, pt(-1)), mul(add(cosI(Y), mul(mul(E, K), sinI(Y))), inv)), F(Y, K)), mul(mul(L, add(pt(1), mul(mul(E, inv), cosI(Y)))), DK));
  if (g > 0) {
    // Tillered: with c = cos gψ > 0 (else unbounded: null), F = Ls·(κ − (sin mψ − eκ cos mψ)/(L_t·c)) and
    // F' = F_ψ·F + F_κ·κ', F_ψ = −Ls·(m·(cos mψ + eκ sin mψ)·c + g·(sin mψ − eκ cos mψ)·sin gψ)/(L_t·c²).
    const m = 1 + g, inC = (Y: Iv): Iv => { const c = cosI(mul(pt(g), Y)); return c[0] > 0 ? iv(1 / c[1], 1 / c[0]) : [-Infinity, Infinity]; };
    const S = (Y: Iv, K: Iv): Iv => { const mY = mul(pt(m), Y); return sub(sinI(mY), mul(mul(E, K), cosI(mY))); };
    F = (Y, K) => mul(L, sub(K, mul(mul(S(Y, K), inv), inC(Y))));
    dF = (Y, K) => {
      const mY = mul(pt(m), Y), gY = mul(pt(g), Y), ic = inC(Y);
      const Fpsi = mul(mul(L, pt(-1)), mul(mul(add(mul(mul(pt(m), add(cosI(mY), mul(mul(E, K), sinI(mY)))), cosI(gY)), mul(mul(pt(g), S(Y, K)), sinI(gY))), inv), sq(ic)));
      return add(mul(Fpsi, F(Y, K)), mul(mul(L, add(pt(1), mul(mul(mul(E, inv), cosI(mY)), ic))), DK));
    };
  }
  return fencesCore(L, F, dF, (a, b) => kOf([a[0], b[1]]), kOf, kOf, Y0, stepMm, kOf);
}

/**
 * Fences for a follower whose leader is itself a follower: a trailer behind a front-axle clothoid, whose
 * tractor rolls at v = Ls·cos δ and turns at ω = Ls·sin δ / W per unit fraction, δ fenced by `steer` (the
 * body's own fences over the same front path). Then ψ' = ω − (v sin mψ − eω cos mψ)/(L_t·cos gψ), and
 * F' = F_ψ·F + F_φ with v' = −Ls·sin δ·δ', ω' = Ls·cos δ·δ'/W, δ' the steering fences' own rate. The same
 * comparison principle: the leader is one true (unknown) function inside the fenced δ, so the fences
 * from lo and hi still hold every solution. Null: no a priori box.
 */
export function drivenFences(Lt: number, e: number, Ls: number, steer: FollowerFences, W: number, Y0: Iv, g = 0, stepMm = 4, sk?: Sched): FollowerFences | null {
  if (!(Lt > 0) || !Number.isFinite(Lt) || !Number.isFinite(e) || !(W > 0) || !Number.isFinite(W) || ![Ls, ...Y0].every(Number.isFinite) || !(Y0[0] <= Y0[1]) || !(g >= 0 && Number.isFinite(g))) return null;
  const L = pt(Ls), E = pt(e), inv = iv(1 / Lt, 1 / Lt), iW = iv(1 / W, 1 / W), m = 1 + g;
  type Lead = { v: Iv; w: Iv; dv: Iv; dw: Iv };
  const lead = (D: Iv, dD: Iv): Lead => { const c = cosI(D), s = sinI(D); return { v: mul(L, c), w: mul(mul(L, s), iW), dv: mul(mul(mul(L, s), dD), pt(-1)), dw: mul(mul(mul(L, c), dD), iW) }; };
  const inC = (Y: Iv): Iv => { if (!(g > 0)) return pt(1); const c = cosI(mul(pt(g), Y)); return c[0] > 0 ? iv(1 / c[1], 1 / c[0]) : [-Infinity, Infinity]; };
  const S = (Y: Iv, v: Iv, w: Iv): Iv => { const mY = mul(pt(m), Y); return sub(mul(v, sinI(mY)), mul(mul(E, w), cosI(mY))); };
  const F = (Y: Iv, C: Lead): Iv => sub(C.w, mul(mul(S(Y, C.v, C.w), inv), inC(Y)));
  const dF = (Y: Iv, C: Lead): Iv => {
    const mY = mul(pt(m), Y), gY = mul(pt(g), Y), ic = inC(Y);
    const Fpsi = mul(pt(-1), mul(mul(add(mul(mul(pt(m), add(mul(C.v, cosI(mY)), mul(mul(E, C.w), sinI(mY)))), cosI(gY)), mul(mul(pt(g), S(Y, C.v, C.w)), sinI(gY))), inv), sq(ic)));
    return add(mul(Fpsi, F(Y, C)), sub(C.dw, mul(mul(S(Y, C.dv, C.dw), inv), ic)));
  };
  const over = (Fr: Iv): Lead => { const D = steer.over(Fr); return lead(D, steer.rate(Fr, D)); };
  if (sk) {
    // A scheduled tiller δt (u = ψ − δt): F = ω − (v sin u − eω cos u)/(L_t cos δt), F_ψ = −(v cos u + eω sin u)/(L_t cos δt),
    // F_φ = ω' − (v' sin u − eω' cos u)/(L_t cos δt) + δt'·(v cos ψ + eω sin ψ)/(L_t cos² δt).
    type SL = Lead & { d: Iv; dd: Iv };
    const icS = (d: Iv): Iv => { const c = cosI(d); return c[0] > 0 ? iv(1 / c[1], 1 / c[0]) : [-Infinity, Infinity]; };
    const Fs = (Y: Iv, C: SL): Iv => { const u = sub(Y, C.d); return sub(C.w, mul(mul(sub(mul(C.v, sinI(u)), mul(mul(E, C.w), cosI(u))), inv), icS(C.d))); };
    const dFs = (Y: Iv, C: SL): Iv => {
      const u = sub(Y, C.d), ic = icS(C.d);
      const Fpsi = mul(pt(-1), mul(mul(add(mul(C.v, cosI(u)), mul(mul(E, C.w), sinI(u))), inv), ic));
      const Fphi = add(sub(C.dw, mul(mul(sub(mul(C.dv, sinI(u)), mul(mul(E, C.dw), cosI(u))), inv), ic)), mul(mul(mul(C.dd, add(mul(C.v, cosI(Y)), mul(mul(E, C.w), sinI(Y)))), inv), sq(ic)));
      return add(mul(Fpsi, Fs(Y, C)), Fphi);
    };
    const overS = (Fr: Iv): SL => ({ ...over(Fr), d: sk.over(Fr), dd: sk.rate(Fr) });
    return fencesCore(L, Fs, dFs, (a, b) => overS([a[0], b[1]]), (Fr) => ({ ...lead(steer.over(Fr), pt(0)), d: sk.over(Fr), dd: pt(0) }), overS, Y0, stepMm, (Fr) => { const D = steer.over(Fr), c = cosI(D); return c[0] > 0 ? mul(mul(sinI(D), iv(1 / c[1], 1 / c[0])), iW) : [-Infinity, Infinity]; });
  }
  return fencesCore(L, F, dF, (a, b) => over([a[0], b[1]]), (Fr) => lead(steer.over(Fr), pt(0)), over, Y0, stepMm, (Fr) => { const D = steer.over(Fr), c = cosI(D); return c[0] > 0 ? mul(mul(sinI(D), iv(1 / c[1], 1 / c[0])), iW) : [-Infinity, Infinity]; });
}

/** A tiller schedule over one segment: δt (radians, + left) and its rate per unit fraction over a fraction box. */
interface Sched { over(F: Iv): Iv; rate(F: Iv): Iv }
/** δt(s) piecewise linear in route length s = at + len·φ between knots (constant outside them): over a
 * fraction box, the hull over the pieces its span meets of each piece's line on the clipped span; the
 * rate, the hull of those pieces' slopes times len (both one-sided slopes at a knot: ψ' stays continuous
 * there and the Lagrange remainder holds with ψ'' between them). */
function schedOf(knots: readonly { readonly at: number; readonly deg: number }[], at: number, len: number): Sched {
  const n = knots.length, D = knots.map((k) => mul(pt(k.deg), RAD));
  const slope = (k: number): Iv => { const ds = sub(pt(knots[k + 1]!.at), pt(knots[k]!.at)); return mul(sub(D[k + 1]!, D[k]!), iv(1 / ds[1], 1 / ds[0])); };
  const span = (F: Iv): Iv => add(pt(at), mul(pt(len), F));
  const hullN = (r: Iv | null, x: Iv): Iv => (r ? [Math.min(r[0], x[0]), Math.max(r[1], x[1])] : x);
  return {
    over: (F) => {
      const s = span(F);
      let r: Iv | null = null;
      if (s[0] <= knots[0]!.at) r = hullN(r, D[0]!);
      if (s[1] >= knots[n - 1]!.at) r = hullN(r, D[n - 1]!);
      for (let k = 0; k < n - 1; k++) {
        const lo = Math.max(s[0], knots[k]!.at), hi = Math.min(s[1], knots[k + 1]!.at);
        if (lo <= hi) r = hullN(r, add(D[k]!, mul(sub([lo, hi], pt(knots[k]!.at)), slope(k))));
      }
      return r!;
    },
    rate: (F) => {
      const s = span(F);
      let r: Iv | null = null;
      if (s[0] <= knots[0]!.at || s[1] >= knots[n - 1]!.at) r = pt(0);
      for (let k = 0; k < n - 1; k++) if (Math.max(s[0], knots[k]!.at) <= Math.min(s[1], knots[k + 1]!.at)) r = hullN(r, mul(slope(k), pt(len)));
      return r!;
    },
  };
}
/** Fences for a follower whose axle is steered by a schedule δt (u = ψ − δt): ψ' = Ls·(κ − (sin u − eκ cos u)
 * /(L_t·cos δt)); F_ψ = −Ls·(cos u + eκ sin u)/(L_t cos δt), F_φ = Ls·(κ'·(1 + e cos u/(L_t cos δt)) +
 * δt'·(cos ψ + eκ sin ψ)/(L_t cos² δt)). The caller holds |δt| < 90°. Null: no a priori box. */
function scheduledFences(Lt: number, e: number, L: Iv, K0: Iv, K1: Iv, Y0: Iv, sk: Sched, stepMm = 4): FollowerFences | null {
  if (!(Lt > 0) || !Number.isFinite(Lt) || !Number.isFinite(e) || ![...L, ...K0, ...K1, ...Y0].every(Number.isFinite) || !(Y0[0] <= Y0[1])) return null;
  const E = pt(e), DK = sub(K1, K0), inv = iv(1 / Lt, 1 / Lt), kOf = (F: Iv): Iv => add(K0, mul(DK, F));
  type C = { K: Iv; d: Iv; dd: Iv };
  const ic = (d: Iv): Iv => { const c = cosI(d); return c[0] > 0 ? iv(1 / c[1], 1 / c[0]) : [-Infinity, Infinity]; };
  const F = (Y: Iv, c: C): Iv => { const u = sub(Y, c.d); return mul(L, sub(c.K, mul(mul(sub(sinI(u), mul(mul(E, c.K), cosI(u))), inv), ic(c.d)))); };
  const dF = (Y: Iv, c: C): Iv => {
    const u = sub(Y, c.d), q = ic(c.d);
    const Fpsi = mul(mul(L, pt(-1)), mul(mul(add(cosI(u), mul(mul(E, c.K), sinI(u))), inv), q));
    const Fphi = mul(L, add(mul(DK, add(pt(1), mul(mul(mul(E, cosI(u)), inv), q))), mul(mul(mul(c.dd, add(cosI(Y), mul(mul(E, c.K), sinI(Y)))), inv), sq(q))));
    return add(mul(Fpsi, F(Y, c)), Fphi);
  };
  const range = (Fr: Iv): C => ({ K: kOf(Fr), d: sk.over(Fr), dd: sk.rate(Fr) });
  return fencesCore(L, F, dF, (a, b) => range([a[0], b[1]]), (Fr) => ({ K: kOf(Fr), d: sk.over(Fr), dd: pt(0) }), range, Y0, stepMm, kOf);
}

/** What a leader does per unit fraction over a fraction box: speed v along its heading, turn rate ω, their rates. */
interface Lead { readonly v: Iv; readonly w: Iv; readonly dv: Iv; readonly dw: Iv; readonly u?: Iv; readonly du?: Iv }
/** An untillered trailer's axle as a leader, from its tractor's lead and its hitch angle Y (rate dY): v₁ = v cos ψ +
 * eω sin ψ, ω₁ = (v sin ψ − eω cos ψ)/L, and their φ-derivatives by the chain rule. */
function axleLead(Lt: number, e: number, T: Lead, Y: Iv, dY: Iv, g = 0): Lead {
  if (g > 0) return tillerAxleLead(Lt, e, T, Y, dY, g);
  const E = pt(e), inv = iv(1 / Lt, 1 / Lt), c = cosI(Y), s = sinI(Y);
  const plain: Lead = {
    v: add(mul(T.v, c), mul(mul(E, T.w), s)), w: mul(sub(mul(T.v, s), mul(mul(E, T.w), c)), inv),
    dv: add(sub(mul(T.dv, c), mul(mul(T.v, s), dY)), mul(E, add(mul(T.dw, s), mul(mul(T.w, c), dY)))),
    dw: mul(sub(add(mul(T.dv, s), mul(mul(T.v, c), dY)), mul(E, sub(mul(T.dw, c), mul(mul(T.w, s), dY)))), inv),
  };
  if (!T.u) return plain;
  // Its own leader moving sideways at u (a tillered trailer's axle, leading a dolly): the pin moves (v, u − eω) in the
  // leader's frame, so v₁ gains −u sin ψ and ω₁ gains u cos ψ / L, with their rates by the chain rule.
  const u = T.u, du = T.du ?? pt(0);
  return { v: sub(plain.v, mul(u, s)), w: add(plain.w, mul(mul(u, c), inv)), dv: sub(plain.dv, add(mul(du, s), mul(mul(u, c), dY))), dw: add(plain.dw, mul(sub(mul(du, c), mul(mul(u, s), dY)), inv)) };
}
/** A tillered trailer's axle as a leader (δ = −gψ, m = 1 + g): the pin and the axle share σ = v cos ψ + eω sin ψ along the
 * trailer, and the axle also moves sideways at u = σ·tan δ = −σ·tan gψ; the trailer turns at ω₁ = ω − ψ' = (v sin mψ − eω cos mψ)
 * /(L cos gψ). Their φ-derivatives through ψ (rate dY) and the tractor's v', ω', worked here on their own: σ' as an untillered
 * axle's v', u' = −(σ' sin gψ·cos gψ + σ·g·ψ')/cos² gψ, ω₁' = (S' cos gψ + S·g·sin gψ·ψ')/(L cos² gψ) with S = v sin mψ − eω cos mψ,
 * S' = v' sin mψ + v·m cos mψ·ψ' − e(ω' cos mψ − ω·m sin mψ·ψ'). cos gψ must be > 0 (else the whole line). */
function tillerAxleLead(Lt: number, e: number, T: Lead, Y: Iv, dY: Iv, g: number): Lead {
  const E = pt(e), inv = iv(1 / Lt, 1 / Lt), c = cosI(Y), s = sinI(Y), m = pt(1 + g), G = pt(g), mY = mul(m, Y), gY = mul(G, Y);
  const cm = cosI(mY), sm = sinI(mY), cg = cosI(gY), sg = sinI(gY), all: Iv = [-Infinity, Infinity];
  const ic2: Iv = cg[0] > 0 ? sq(iv(1 / cg[1], 1 / cg[0])) : all;
  const sig = add(mul(T.v, c), mul(mul(E, T.w), s)), dsig = add(sub(mul(T.dv, c), mul(mul(T.v, s), dY)), mul(E, add(mul(T.dw, s), mul(mul(T.w, c), dY))));
  const S = sub(mul(T.v, sm), mul(mul(E, T.w), cm)), dS = sub(add(mul(T.dv, sm), mul(mul(mul(T.v, m), cm), dY)), mul(E, sub(mul(T.dw, cm), mul(mul(mul(T.w, m), sm), dY))));
  return {
    v: sig, dv: dsig,
    w: mul(mul(mul(S, cg), inv), ic2), dw: mul(mul(add(mul(dS, cg), mul(mul(mul(S, G), sg), dY)), inv), ic2),
    u: mul(pt(-1), mul(mul(mul(sig, sg), cg), ic2)), du: mul(pt(-1), mul(add(mul(mul(dsig, sg), cg), mul(mul(sig, G), dY)), ic2)),
  };
}
/** Fences for a follower behind a leader given by its lead over fraction boxes (the second trailer of a double):
 * ψ' = ω − (v sin ψ − eω cos ψ)/L_t, F' = F_ψ·F + ω' − (v' sin ψ − eω' cos ψ)/L_t. Ls sets the grid. */
function chainedFences(Lt: number, e: number, Ls: Iv, lead: (F: Iv) => Lead, Y0: Iv, stepMm = 4): FollowerFences | null {
  if (!(Lt > 0) || !Number.isFinite(Lt) || !Number.isFinite(e) || ![...Ls, ...Y0].every(Number.isFinite) || !(Y0[0] <= Y0[1])) return null;
  const E = pt(e), inv = iv(1 / Lt, 1 / Lt);
  // A leader moving sideways at u (a tillered trailer's axle): the pin's sideways speed gains u cos ψ.
  const S = (Y: Iv, v: Iv, w: Iv, u?: Iv): Iv => (u ? add(sub(mul(v, sinI(Y)), mul(mul(E, w), cosI(Y))), mul(u, cosI(Y))) : sub(mul(v, sinI(Y)), mul(mul(E, w), cosI(Y))));
  const F = (Y: Iv, C: Lead): Iv => sub(C.w, mul(S(Y, C.v, C.w, C.u), inv));
  const Fpsi = (Y: Iv, C: Lead): Iv => { const a = add(mul(C.v, cosI(Y)), mul(mul(E, C.w), sinI(Y))); return mul(pt(-1), mul(C.u ? sub(a, mul(C.u, sinI(Y))) : a, inv)); };
  const dF = (Y: Iv, C: Lead): Iv => add(mul(Fpsi(Y, C), F(Y, C)), sub(C.dw, mul(S(Y, C.dv, C.dw, C.du), inv)));
  return fencesCore(Ls, F, dF, (a, b) => lead([a[0], b[1]]), lead, lead, Y0, stepMm, (Fr) => { const C = lead(Fr); return C.v[0] > 0 ? mul(C.w, iv(1 / C.v[1], 1 / C.v[0])) : [-Infinity, Infinity]; });
}

/** The fences' integrator, shared: ψ' = F(ψ, C) with C what the leader does (its curvature, or a driven
 * leader's speed and turn rate) over a step [a, b], at a fraction box, or over one; dF = F_ψ·F + F_φ. */
function fencesCore<C>(L: Iv, F: (Y: Iv, C: C) => Iv, dF: (Y: Iv, C: C) => Iv, stepCtx: (a: Iv, b: Iv) => C, pointCtx: (F: Iv) => C, rangeCtx: (F: Iv) => C, Y0: Iv, stepMm: number, kappa: (F: Iv) => Iv): FollowerFences | null {
  const N = Math.max(4, Math.ceil(Math.max(Math.abs(L[0]), Math.abs(L[1])) / stepMm));
  const node = (j: number): Iv => (j === 0 ? pt(0) : j === N ? pt(1) : iv(j / N, j / N));
  const box = (Y: Iv, w: number, K: C): Iv | null => {
    let B: Iv = Y;
    for (let it = 0; it < 40; it++) {
      const T = add(Y, mul([0, w], F(B, K)));
      if (T[0] >= B[0] && T[1] <= B[1]) return T;
      const g = (T[1] - T[0]) * 0.25 + 1e-11;
      B = [Math.min(B[0], T[0]) - g, Math.max(B[1], T[1]) + g];
    }
    return null;
  };
  const taylor = (u: number, phi: Iv, h: Iv, B: Iv, K: C): Iv => add(add(pt(u), mul(h, F(pt(u), pointCtx(phi)))), mul(mul(sq(h), pt(0.5)), dF(B, K)));
  const lo: number[] = [Y0[0]], hi: number[] = [Y0[1]], Bs: Iv[] = [], Ks: C[] = [];
  for (let j = 0; j < N; j++) {
    const a = node(j), b = node(j + 1), K = stepCtx(a, b), w = sub(b, a);
    const B = box([lo[j]!, hi[j]!], w[1], K);
    if (!B) return null;
    Bs.push(B); Ks.push(K);
    lo.push(Math.max(B[0], taylor(lo[j]!, a, w, B, K)[0]));
    hi.push(Math.min(B[1], taylor(hi[j]!, a, w, B, K)[1]));
  }
  const cell = (f: number) => Math.min(N - 1, Math.max(0, Math.floor(f * N)));
  /** ψ at f, stepped from node j (f at or past it: the step's width is clipped at 0). */
  const atIn = (j: number, f: number): Iv => {
    const a = node(j), h = sub(pt(f), a), hh: Iv = [Math.max(0, h[0]), Math.max(0, h[1])];
    return [Math.max(Bs[j]![0], taylor(lo[j]!, a, hh, Bs[j]!, Ks[j]!)[0]), Math.min(Bs[j]![1], taylor(hi[j]!, a, hh, Bs[j]!, Ks[j]!)[1])];
  };
  const at = (f: number): Iv => (f >= 1 ? [lo[N]!, hi[N]!] : atIn(cell(f), f));
  /** ψ over [a, b] inside step j: from the start, plus [0, b − a] times F over the step's box. */
  const inStep = (j: number, a: number, b: number): Iv => {
    const T = add(atIn(j, a), mul([0, Math.max(0, sub(pt(b), pt(a))[1])], F(Bs[j]!, Ks[j]!)));
    return [Math.max(T[0], Bs[j]![0]), Math.min(T[1], Bs[j]![1])];
  };
  const over = (Fr: Iv): Iv => {
    const ja = cell(Fr[0]), jb = cell(Fr[1]);
    if (Fr[0] === Fr[1]) return at(Fr[0]);
    if (ja === jb) return inStep(ja, Fr[0], Fr[1]);
    let r = inStep(ja, Fr[0], node(ja + 1)[1]);
    for (let j = ja + 1; j < jb; j++) r = [Math.min(r[0], Bs[j]![0]), Math.max(r[1], Bs[j]![1])];
    const t = inStep(jb, node(jb)[0], Fr[1]);
    return [Math.min(r[0], t[0]), Math.max(r[1], t[1])];
  };
  let range: Iv = Bs[0]!;
  for (const B of Bs) range = [Math.min(range[0], B[0]), Math.max(range[1], B[1])];
  return { at, over, rate: (Fr, Y) => F(Y, rangeCtx(Fr)), kappa, end: [lo[N]!, hi[N]!], range };
}

// ---------------------------------------------------------------- distance over a pose box
type Obs = PathWitnessParams["obstacles"][number];
interface Frame { readonly c: Iv; readonly s: Iv; readonly kx: number; readonly ky: number }
const cornersOf = (r: { x: P2; y: P2 }): P2[] => [[r.x[0], r.y[0]], [r.x[1], r.y[0]], [r.x[1], r.y[1]], [r.x[0], r.y[1]]];

/** The layer's corners in the box's own frame and the box's corners in the body frame, over a pose box.
 * World → own is a turn by −rot about the box's plan centre (identity when unturned). */
function cornersBoth(p: Pose, l: PathWitnessLayer, o: { x: P2; y: P2 }, fr: Frame | null) {
  const ch = cosI(p.h), sh = sinI(p.h);
  const toBody = (wx: Iv, wy: Iv): [Iv, Iv] => { const dx = sub(wx, p.x), dy = sub(wy, p.y); return [add(mul(ch, dx), mul(sh, dy)), sub(mul(ch, dy), mul(sh, dx))]; };
  const toOwn = (wx: Iv, wy: Iv): [Iv, Iv] => {
    if (!fr) return [wx, wy];
    const dx = sub(wx, pt(fr.kx)), dy = sub(wy, pt(fr.ky));
    return [add(pt(fr.kx), add(mul(fr.c, dx), mul(fr.s, dy))), add(pt(fr.ky), sub(mul(fr.c, dy), mul(fr.s, dx)))];
  };
  const fromOwn = (q: P2): [Iv, Iv] => {
    if (!fr) return [pt(q[0]), pt(q[1])];
    const ex = sub(pt(q[0]), pt(fr.kx)), ey = sub(pt(q[1]), pt(fr.ky));
    return [add(pt(fr.kx), sub(mul(fr.c, ex), mul(fr.s, ey))), add(pt(fr.ky), add(mul(fr.s, ex), mul(fr.c, ey)))];
  };
  const layerOwn = cornersOf(l).map((b) => toOwn(add(p.x, sub(mul(ch, pt(b[0])), mul(sh, pt(b[1])))), add(p.y, add(mul(sh, pt(b[0])), mul(ch, pt(b[1]))))));
  const obsBody = cornersOf(o).map((q) => { const [wx, wy] = fromOwn(q); return toBody(wx, wy); });
  return { layerOwn, obsBody, toBody, fromOwn };
}

/** Lower bound on the distance between the layer and the obstacle for every pose in the box, or null
 * when no separating axis parts them over the whole box (posts: always a bound, maybe ≤ 0). */
function lowerOver(p: Pose, l: PathWitnessLayer, o: Obs, fr: Frame | null): number | null {
  if (o.kind === "post") {
    const [bx, by] = cornersBoth(p, l, { x: [0, 0], y: [0, 0] }, null).toBody(pt(o.at[0]), pt(o.at[1]));
    return sub(distRect(bx, by, l), pt(o.radius))[0];
  }
  const { layerOwn, obsBody } = cornersBoth(p, l, o, fr);
  const parts = (vs: Iv[], lo: number, hi: number) => vs.every((v) => v[1] < lo) || vs.every((v) => v[0] > hi);
  const apart = parts(layerOwn.map((q) => q[0]), o.x[0], o.x[1]) || parts(layerOwn.map((q) => q[1]), o.y[0], o.y[1])
    || parts(obsBody.map((q) => q[0]), l.x[0], l.x[1]) || parts(obsBody.map((q) => q[1]), l.y[0], l.y[1]);
  if (!apart) return null;
  let lb = Infinity;
  for (const [x, y] of layerOwn) lb = Math.min(lb, distRect(x, y, o)[0]);
  for (const [x, y] of obsBody) lb = Math.min(lb, distRect(x, y, l)[0]);
  return lb;
}

/** At one pose: an upper bound on the distance, and whether contact is witnessed. */
function atPose(p: Pose, l: PathWitnessLayer, o: Obs, fr: Frame | null): { upper: number; contact: boolean } {
  const surelyIn = (x: Iv, y: Iv, r: { x: P2; y: P2 }) => x[0] > r.x[0] && x[1] < r.x[1] && y[0] > r.y[0] && y[1] < r.y[1];
  if (o.kind === "post") {
    const [bx, by] = cornersBoth(p, l, { x: [0, 0], y: [0, 0] }, null).toBody(pt(o.at[0]), pt(o.at[1])), d = distRect(bx, by, l);
    return { upper: sub(d, pt(o.radius))[1], contact: o.radius > 0 ? d[1] < o.radius : surelyIn(bx, by, l) };
  }
  const { layerOwn, obsBody, toBody, fromOwn } = cornersBoth(p, l, o, fr);
  // Disjoint: the distance is the least vertex distance. Overlapping: it is 0, below any of them.
  let upper = Infinity;
  for (const [x, y] of layerOwn) upper = Math.min(upper, distRect(x, y, o)[1]);
  for (const [x, y] of obsBody) upper = Math.min(upper, distRect(x, y, l)[1]);
  // A vertex of one surely inside the other; or, two bars crossing with no vertex inside, a point
  // surely inside both: the centre of the overlap of the layer's box (own frame) with the obstacle, or
  // the mean of the overlap polygon's corners (both found in floats: candidates, tested in intervals).
  const inBoth = (c: P2) => {
    if (!(c[0] > o.x[0] && c[0] < o.x[1] && c[1] > o.y[0] && c[1] < o.y[1])) return false;
    const [wx, wy] = fromOwn(c), [bx, by] = toBody(wx, wy);
    return surelyIn(bx, by, l);
  };
  const quad = layerOwn.map(([x, y]) => [x[0] / 2 + x[1] / 2, y[0] / 2 + y[1] / 2] as P2);
  const bx0 = Math.max(o.x[0], Math.min(...quad.map((q) => q[0]))), bx1 = Math.min(o.x[1], Math.max(...quad.map((q) => q[0])));
  const by0 = Math.max(o.y[0], Math.min(...quad.map((q) => q[1]))), by1 = Math.min(o.y[1], Math.max(...quad.map((q) => q[1])));
  const mean = clipMean(quad, o);
  const contact = layerOwn.some(([x, y]) => surelyIn(x, y, o)) || obsBody.some(([x, y]) => surelyIn(x, y, l))
    || (bx0 < bx1 && by0 < by1 && inBoth([bx0 / 2 + bx1 / 2, by0 / 2 + by1 / 2])) || (mean !== null && inBoth(mean));
  return { upper: contact ? Math.min(upper, 0) : upper, contact };
}

/** The mean corner of a convex polygon clipped to a rectangle (Sutherland–Hodgman), or null if empty. */
function clipMean(poly: readonly P2[], r: { x: P2; y: P2 }): P2 | null {
  let ps = [...poly];
  for (const [axis, bound, below] of [[0, r.x[0], false], [0, r.x[1], true], [1, r.y[0], false], [1, r.y[1], true]] as const) {
    const keep = (p: P2) => (below ? p[axis] <= bound : p[axis] >= bound), next: P2[] = [];
    ps.forEach((p, i) => {
      const q = ps[(i + 1) % ps.length]!;
      if (keep(p)) next.push(p);
      if (keep(p) !== keep(q)) { const t = (bound - p[axis]) / (q[axis] - p[axis]); next.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
    });
    ps = next;
    if (!ps.length) return null;
  }
  return [ps.reduce((a, p) => a + p[0], 0) / ps.length, ps.reduce((a, p) => a + p[1], 0) / ps.length];
}

/** Prove the distance over the whole segment is > 0 and ≥ target, by halving where needed. */
function proveLower(poses: (F: Iv) => Pose, l: PathWitnessLayer, o: Obs, fr: Frame | null, target: number): boolean {
  const stack: [number, number, number][] = [[0, 1, 0]];
  let pieces = 0;
  while (stack.length) {
    const [f0, f1, depth] = stack.pop()!;
    if (++pieces > MAX_PIECES) return false;
    const lb = lowerOver(poses([f0, f1]), l, o, fr);
    if (lb !== null && lb > 0 && lb >= target) continue;
    if (depth >= MAX_DEPTH) return false;
    const m = f0 / 2 + f1 / 2;
    if (!(m > f0 && m < f1)) return false;
    stack.push([f0, m, depth + 1], [m, f1, depth + 1]);
  }
  return true;
}

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const span = (x: unknown): x is P2 => Array.isArray(x) && x.length === 2 && num(x[0]) && num(x[1]) && x[0] <= x[1];

/** Re-verify a path witness; `to` is the route length up to which the path itself is valid. */
export function checkPathWitness(params: PathWitnessParams, driver: { readonly from: number; readonly to: number }, segments: readonly PathWitnessSegment[]): PathVerdict {
  const bad = (segment = -1, reason: PathFault = "bad-input"): PathVerdict => ({ ok: false, segment, reason });
  const v = params?.vehicle;
  if (!v || !num(v.wheelbase) || !num(v.maxSteerDeg) || !Array.isArray(v.layers) || !v.layers.every((l) => l && typeof l.id === "string" && span(l.x) && span(l.y) && span(l.z))) return bad();
  if (!params.start || !num(params.start.x) || !num(params.start.y) || !num(params.start.headingDeg) || !Array.isArray(params.segments) || !Array.isArray(params.obstacles)) return bad();
  for (const o of params.obstacles) {
    if (!o || typeof o.id !== "string" || !span(o.z) || (o.clearance !== undefined && !num(o.clearance))) return bad();
    const fine = o.kind === "box" ? span(o.x) && span(o.y) && (o.rotDeg === undefined || typeof o.rotDeg === "number")
      : o.kind === "post" && Array.isArray(o.at) && num(o.at[0]) && num(o.at[1]) && num(o.radius) && o.radius >= 0;
    if (!fine) return bad();
  }
  if (!Array.isArray(segments) || driver.from !== 0) return bad();
  const total = params.segments.reduce((s, g) => s + (g?.kind === "arc" ? g.radius * Math.abs(g.deg) * Math.PI / 180 : g?.kind === "straight" || g?.kind === "clothoid" ? Math.abs(g.length) : NaN), 0);
  if (driver.to !== total && !(Number.isNaN(total) && Number.isNaN(driver.to))) return bad(-1, "length");
  // The steering lock: R ≥ wheelbase · cos(lock) / sin(lock).
  const lock = mul(pt(v.maxSteerDeg), RAD), sl = sinI(lock);
  const rmin = sl[0] > 0 ? mul(mul(pt(v.wheelbase), cosI(lock)), iv(1 / sl[1], 1 / sl[0])) : null;
  const zMeets = (a: P2, b: P2) => a[0] <= b[1] && b[0] <= a[1];
  const frames = new Map<string, Frame | null>();
  for (const o of params.obstacles) if (o.kind === "box" && o.rotDeg !== undefined && o.rotDeg !== 0) {
    if (!Number.isFinite(o.rotDeg)) continue;
    const t = mul(pt(o.rotDeg), RAD);
    frames.set(o.id, { c: cosI(t), s: sinI(t), kx: (o.x[0] + o.x[1]) / 2, ky: (o.y[0] + o.y[1]) / 2 });
  } else frames.set(o.id, null);
  // A trailer: its own layers ride the trailer pose (hitch angle by followerFences); a malformed one halts at 0.
  const tr = v.trailer;
  const layerOk = (l: PathWitnessLayer) => l && typeof l.id === "string" && span(l.x) && span(l.y) && span(l.z);
  if (tr !== undefined && (!tr || !Array.isArray(tr.layers) || !tr.layers.every(layerOk))) return bad();
  const trailerBad = tr !== undefined && !(num(tr.wheelbase) && tr.wheelbase > 0 && num(tr.hitch) && num(tr.maxHitchDeg) && tr.maxHitchDeg > 0 && tr.maxHitchDeg < 180
    && (tr.startHitchDeg === undefined || num(tr.startHitchDeg)) && (tr.againstTractor === undefined || typeof tr.againstTractor === "boolean")
    && (tr.tiller === undefined || (!!tr.tiller && (tr.tiller.schedule === undefined ? num(tr.tiller.gain) && tr.tiller.gain > 0 && tr.tiller.gain <= 1 && tr.tiller.gain * tr.maxHitchDeg < 90
      : tr.tiller.gain === undefined && num(tr.tiller.maxSteerDeg) && tr.tiller.maxSteerDeg > 0 && tr.tiller.maxSteerDeg < 90 && Array.isArray(tr.tiller.schedule) && tr.tiller.schedule.length > 0
        && tr.tiller.schedule.every((k, j, ks) => !!k && num(k.at) && num(k.deg) && (j === 0 || k.at > ks[j - 1]!.at))))) && tr.layers.every((l) => !v.layers.some((m) => m.id === l.id)));
  // A second trailer (doubles): the first untillered or tillered by a gain; its own numbers sound; ids distinct from both.
  const t2r = tr && !trailerBad ? tr.trailer : undefined;
  if (t2r !== undefined && (!t2r || !Array.isArray(t2r.layers) || !t2r.layers.every(layerOk))) return bad();
  const secondBad = t2r !== undefined && !((tr!.tiller === undefined || tr!.tiller.schedule === undefined) && num(t2r.wheelbase) && t2r.wheelbase > 0 && num(t2r.hitch) && num(t2r.maxHitchDeg) && t2r.maxHitchDeg > 0 && t2r.maxHitchDeg < 180
    && (t2r.startHitchDeg === undefined || num(t2r.startHitchDeg)) && [t2r.againstTractor, t2r.againstTrailer, t2r.reverse].every((b) => b === undefined || typeof b === "boolean")
    && (t2r as { tiller?: unknown }).tiller === undefined && (t2r as { trailer?: unknown }).trailer === undefined && t2r.layers.every((l) => !v.layers.some((m) => m.id === l.id) && !tr!.layers.some((m) => m.id === l.id))
    && (t2r.dolly === undefined || (!!t2r.dolly && num(t2r.dolly.drawbar) && t2r.dolly.drawbar > 0 && (t2r.dolly.fifthWheel === undefined || num(t2r.dolly.fifthWheel))
      && num(t2r.dolly.maxHitchDeg) && t2r.dolly.maxHitchDeg > 0 && t2r.dolly.maxHitchDeg < 180 && (t2r.dolly.startHitchDeg === undefined || num(t2r.dolly.startHitchDeg)))));
  const t2 = secondBad ? undefined : t2r;
  const towedLayers = tr && !trailerBad ? tr.layers : [], towed2Layers = t2 ? t2.layers : [];
  const towed = new Set(towedLayers), towed2 = new Set(towed2Layers);
  const wanted = (seg: number) => params.obstacles.flatMap((o) => (frames.has(o.id) ? [...v.layers, ...towedLayers, ...towed2Layers].filter((l) => zMeets(l.z, o.z)).map((l) => ({ o, l })) : [])).map((x) => ({ ...x, seg }));
  let psi: Iv = tr && !trailerBad ? mul(pt(tr.startHitchDeg ?? 0), RAD) : pt(0);
  const hitchLim = tr && !trailerBad ? mul(pt(tr.maxHitchDeg), RAD) : pt(0);
  let psi2: Iv = t2 ? mul(pt(t2.startHitchDeg ?? 0), RAD) : pt(0);
  const hitchLim2 = t2 ? mul(pt(t2.maxHitchDeg), RAD) : pt(0);
  // A converter dolly: its drawbar (pin e₂ behind the first's axle, length d) is a follower between them, and the
  // second's kingpin sits `fifthWheel` behind the dolly's axle.
  const dol = t2?.dolly;
  let psiD: Iv = dol ? mul(pt(dol.startHitchDeg ?? 0), RAD) : pt(0);
  const hitchLimD = dol ? mul(pt(dol.maxHitchDeg), RAD) : pt(0);
  /** A unit's pose from its leader's: its axle e behind the leader's reference point, then L back along (h − ψ). */
  const unitPose = (p: Pose, Y: Iv, e: number, L: number): Pose => {
    const h = sub(p.h, Y);
    return { x: sub(sub(p.x, mul(pt(e), cosI(p.h))), mul(pt(L), cosI(h))), y: sub(sub(p.y, mul(pt(e), sinI(p.h))), mul(pt(L), sinI(h))), h };
  };
  /** The second trailer's pose from the first's and ψ₂: its axle e₂ behind the first's, then L₂ along (h₁ − ψ₂). */
  const towPose2Plain = (p: Pose, Y: Iv): Pose => {
    const t = t2!, h = sub(p.h, Y);
    return { x: sub(sub(p.x, mul(pt(t.hitch), cosI(p.h))), mul(pt(t.wheelbase), cosI(h))), y: sub(sub(p.y, mul(pt(t.hitch), sinI(p.h))), mul(pt(t.wheelbase), sinI(h))), h };
  };
  /** Through a dolly (its drawbar angle YD over the same fraction box): the dolly's pose, then the second's on its fifth wheel. */
  const towPose2 = (p: Pose, Y: Iv, YD?: Iv): Pose => (dol && YD ? unitPose(unitPose(p, YD, t2!.hitch, dol.drawbar), Y, dol.fifthWheel ?? 0, t2!.wheelbase) : towPose2Plain(p, Y));
  /** The trailer's pose from the tractor's and the hitch angle: axle = tractor − e·(cos h, sin h) − L_t·(cos, sin)(h − ψ). */
  const towPose = (p: Pose, Y: Iv): Pose => {
    const t = tr!, h = sub(p.h, Y);
    return { x: sub(sub(p.x, mul(pt(t.hitch), cosI(p.h))), mul(pt(t.wheelbase), cosI(h))), y: sub(sub(p.y, mul(pt(t.hitch), sinI(p.h))), mul(pt(t.wheelbase), sinI(h))), h };
  };

  /** One stored pair against its re-derivation: null when it holds. */
  const checkPairOn = (at: number, len: number, q: PathWitnessPair, o: Obs, l: PathWitnessLayer, pz: (F: Iv) => Pose, fr: Frame | null): PathFault | null => {
    if (!num(q.lower) || !num(q.upper) || !num(q.upperAt) || !(q.contactAt === null || num(q.contactAt))) return "bad-input";
    if (q.lower > 0) {
      const req = o.clearance ?? 0, target = Math.max(q.lower - TOL_MM, q.lower >= req ? req : -Infinity);
      if (!proveLower(pz, l, o, fr, target)) return "lower";
    }
    const frac = (r: number) => (len > 0 ? Math.min(1, Math.max(0, (r - at) / len)) : 0);
    if (q.upperAt < at - 1e-9 * Math.max(1, at) || q.upperAt > at + len + 1e-9 * Math.max(1, at + len)) return "upper";
    const fu = frac(q.upperAt), hair = 1e-6 * Math.max(1, Math.abs(params.start.x), Math.abs(params.start.y), at + len, ...v.layers.flatMap((x) => [...x.x, ...x.y].map(Math.abs)));
    if (atPose(pz([fu, fu]), l, o, fr).upper > q.upper + hair) return "upper";
    if (q.contactAt !== null) {
      const fc = frac(q.contactAt);
      if (q.contactAt < at - hair || q.contactAt > at + len + hair || !atPose(pz([fc, fc]), l, o, fr).contact) return "contact";
    }
    return null;
  };
  /** The trailer in the tractor's frame over fraction boxes: axle (−e − L_t·cos ψ, L_t·sin ψ), heading −ψ. */
  const relOf = (fz: FollowerFences) => (F: Iv): Pose => { const t = tr!, Y = fz.over(F); return { x: sub(pt(-t.hitch), mul(pt(t.wheelbase), cosI(Y))), y: mul(pt(t.wheelbase), sinI(Y)), h: sub(pt(0), Y) }; };
  const couplingWanted = () => towedLayers.flatMap((l) => v.layers.filter((c) => zMeets(l.z, c.z)).map((c) => ({ l, c })));

  let pose: Pose = { x: pt(params.start.x), y: pt(params.start.y), h: mul(pt(params.start.headingDeg), RAD) };
  let steer: Iv = pt(0); // the front wheels' angle, carried into a front-axle clothoid
  let frontEnd: Pose | null = null; // the front axle's pose after a front-axle clothoid (carried on with its wheels)
  const atanW = (x: Iv): Iv => [widen(Math.atan(x[0]))[0], widen(Math.atan(x[1]))[1]];
  let at = 0, validTo = total, ran = 0;
  const tandemBad = v.tandem !== undefined && !(num(v.tandem?.spread) && v.tandem.spread > 0 && v.tandem.spread < v.wheelbase);
  if (tandemBad || trailerBad || secondBad) validTo = 0;
  else for (const [i, g] of params.segments.entries()) {
    const invalid = !g || (g.kind === "straight" ? !num(g.length) : g.kind === "clothoid" ? !(num(g.length) && num(g.k0) && num(g.k1) && (g.axle === undefined || g.axle === "rear" || g.axle === "front")
      && (g.startSteerDeg === undefined || (g.axle === "front" && num(g.startSteerDeg))))
      : !(g.kind === "arc" && num(g.radius) && g.radius > 0 && num(g.deg) && (g.side === "left" || g.side === "right")));
    if (invalid) { validTo = at; break; }
    if (g.kind === "arc") {
      if (!rmin || g.radius < rmin[1]) { validTo = at; break; } // exceeded or unresolved
    }
    const isFront = g.kind === "clothoid" && g.axle === "front";
    if (g.kind === "clothoid" && !isFront) {
      const kmax = Math.max(Math.abs(g.k0), Math.abs(g.k1)); // 1/kmax ≥ the least radius, i.e. kmax·rmin ≤ 1
      if (kmax > 0 && !(rmin && mul(pt(kmax), pt(rmin[1]))[1] <= 1)) { validTo = at; break; }
    }
    let poses = g.kind === "clothoid" ? clothoidPoses(pose, g) : (F: Iv) => poseAt(pose, g, F);
    let steerFence: FollowerFences | null = null, nextFront: Pose | null = null;
    if (g.kind === "clothoid" && isFront) {
      // The front axle drives the clothoid; the body follows it, its follower angle the steering angle.
      const W = pt(v.wheelbase), d0 = g.startSteerDeg !== undefined ? mul(pt(g.startSteerDeg), RAD) : steer;
      const fp = clothoidPoses(g.startSteerDeg === undefined && frontEnd ? frontEnd : { x: add(pose.x, mul(W, cosI(pose.h))), y: add(pose.y, mul(W, sinI(pose.h))), h: add(pose.h, d0) }, g);
      nextFront = fp([1, 1]);
      const sf = followerFences(v.wheelbase, 0, pt(g.length), pt(g.k0), pt(g.k1), d0, 0, 1);
      if (!sf || !(sf.range[0] > -lock[0] && sf.range[1] < lock[0])) { validTo = at; break; }
      steerFence = sf;
      poses = (F: Iv): Pose => { const q = fp(F), h = sub(q.h, sf.over(F)); return { x: sub(q.x, mul(W, cosI(h))), y: sub(q.y, mul(W, sinI(h))), h }; };
    }
    let fence: FollowerFences | null = null, fence2: FollowerFences | null = null, fenceD: FollowerFences | null = null;
    if (tr && !trailerBad) {
      // A double does not reverse unless declared.
      if (t2 && t2.reverse !== true && (g.kind === "arc" ? g.deg < 0 : g.length < 0)) { validTo = at; break; }
      // The leader in its own terms: signed length and curvature, an arc's as intervals.
      const arcLen = g.kind === "arc" ? mul(pt(g.radius), mul(pt(Math.abs(g.deg)), RAD)) : null;
      const Ls: Iv = arcLen ? (g.deg < 0 ? [-arcLen[1], -arcLen[0]] : arcLen) : pt((g as { length: number }).length);
      const kr = g.kind === "arc" ? iv(1 / g.radius, 1 / g.radius) : null;
      const K0: Iv = kr ? (g.kind === "arc" && g.side === "right" ? [-kr[1], -kr[0]] : kr) : pt(g.kind === "clothoid" ? g.k0 : 0);
      const K1: Iv = kr ? K0 : pt(g.kind === "clothoid" ? g.k1 : 0);
      // Behind a front-axle clothoid the tractor is itself a follower: the trailer's fences are driven by the steering's.
      // A scheduled tiller: its angle over the whole segment strictly within its lock, or the path stops here.
      const sk = tr.tiller?.schedule ? schedOf(tr.tiller.schedule, at, lengthOf(g)) : undefined;
      if (sk) { const tl = mul(pt(tr.tiller!.maxSteerDeg!), RAD), d = sk.over([0, 1]); if (!(d[0] > -tl[0] && d[1] < tl[0])) { validTo = at; break; } }
      fence = steerFence ? drivenFences(tr.wheelbase, tr.hitch, Ls[0], steerFence, v.wheelbase, psi, tr.tiller?.gain ?? 0, 4, sk)
        : sk ? scheduledFences(tr.wheelbase, tr.hitch, Ls, K0, K1, psi, sk) : followerFences(tr.wheelbase, tr.hitch, Ls, K0, K1, psi, tr.tiller?.gain ?? 0);
      // The jackknife limit: the whole range strictly within ±maxHitchDeg, or the path stops here.
      if (!fence || !(fence.range[0] > -hitchLim[0] && fence.range[1] < hitchLim[0])) {
        validTo = at;
        // A partial segment: the trailer witnessed folded into the cab before the limit. Its claimed end
        // must keep the fenced range strictly within the limit, and every coupling pair it lists must be a
        // contact there; its obstacle pairs (every one wanted) hold over [at, sought], sought at least the
        // first fold contact and at most its end. Else the path simply ends at `at`.
        const sp = segments[i], len = lengthOf(g);
        if (fence && tr.againstTractor === true && sp && sp.partial === true && !t2) {
          if (sp.index !== i || sp.from !== at || !num(sp.to) || !(sp.to >= at && sp.to < at + len) || !Array.isArray(sp.pairs) || !num(sp.sought) || !(sp.sought >= at && sp.sought <= sp.to)) return bad(i, "route");
          const fv = (sp.to - at) / len, Y = fence.over([0, fv]);
          if (!(fv >= 0 && fv < 1 && Y[0] > -hitchLim[0] && Y[1] < hitchLim[0])) return bad(i, "route");
          const wantC = couplingWanted(), rel = relOf(fence);
          if (!Array.isArray(sp.coupling) || !sp.coupling.length) return bad(i, "pairs");
          const seen = new Set<string>();
          for (const q of sp.coupling) {
            const w = q && wantC.find((x) => x.l.id === q.layer && x.c.id === q.obstacle), key = q ? `${q.layer}\u0000${q.obstacle}` : "";
            if (!w || seen.has(key)) return bad(i, "pairs");
            seen.add(key);
            if (q.contactAt === null || !num(q.contactAt) || q.contactAt > sp.to || !(q.lower <= 0)) return bad(i, "contact");
            const fault = checkPairOn(at, len, q, { id: w.c.id, kind: "box", x: w.c.x, y: w.c.y, z: w.c.z }, w.l, rel, null);
            if (fault) return bad(i, fault);
          }
          if (!(sp.sought >= Math.min(...sp.coupling.map((q: PathWitnessPair) => q.contactAt!)))) return bad(i, "route");
          // The obstacles over [0, fs] ⊇ [at, sought] (fs rounded up), every pose by bisection as elsewhere.
          const fs = Math.min(1, nextUp(nextUp((sp.sought - at) / len))), fz0 = fence, ls = sp.sought - at;
          const cut = (pz: (F: Iv) => Pose) => (F: Iv): Pose => pz([F[0] * fs, F[1] * fs]);
          const bodyCut = cut(poses), towCut = cut((F: Iv): Pose => towPose(poses(F), fz0.over(F))), wantP = wanted(i);
          if (sp.pairs.length !== wantP.length) return bad(i, "pairs");
          for (const { o, l } of wantP) {
            const found = sp.pairs.filter((q: PathWitnessPair | null) => q && q.obstacle === o.id && q.layer === l.id);
            if (found.length !== 1) return bad(i, "pairs");
            const fault = checkPairOn(at, ls, found[0]!, o, l, towed.has(l) ? towCut : bodyCut, frames.get(o.id) ?? null);
            if (fault) return bad(i, fault);
          }
          validTo = sp.to; ran = i + 1;
        }
        break;
      }
      if (t2) {
        // The second hitch: its leader is the first trailer's axle, from the tractor's lead and the first fences.
        const f1 = fence, sf = steerFence, Lf = pt((g as { length: number }).length), iW = iv(1 / v.wheelbase, 1 / v.wheelbase), DK = sub(K1, K0);
        const tractor = (Fr: Iv): Lead => {
          if (sf) { const D = sf.over(Fr), dD = sf.rate(Fr, D), c = cosI(D), s = sinI(D); return { v: mul(Lf, c), w: mul(mul(Lf, s), iW), dv: mul(mul(mul(Lf, s), dD), pt(-1)), dw: mul(mul(mul(Lf, c), dD), iW) }; }
          return { v: Ls, w: mul(Ls, add(K0, mul(DK, Fr))), dv: pt(0), dw: mul(Ls, DK) };
        };
        const lead = (Fr: Iv): Lead => { const Y = f1.over(Fr); return axleLead(tr.wheelbase, tr.hitch, tractor(Fr), Y, f1.rate(Fr, Y), tr.tiller?.gain ?? 0); };
        if (dol) {
          // The dolly's drawbar first (its own limit), then the second on the dolly's axle.
          const fd = chainedFences(dol.drawbar, t2.hitch, sf ? Lf : Ls, lead, psiD);
          if (!fd || !(fd.range[0] > -hitchLimD[0] && fd.range[1] < hitchLimD[0])) { validTo = at; break; }
          fenceD = fd;
          const leadD = (Fr: Iv): Lead => { const Y = fd.over(Fr); return axleLead(dol.drawbar, t2.hitch, lead(Fr), Y, fd.rate(Fr, Y)); };
          fence2 = chainedFences(t2.wheelbase, dol.fifthWheel ?? 0, sf ? Lf : Ls, leadD, psi2);
        } else
        fence2 = chainedFences(t2.wheelbase, t2.hitch, sf ? Lf : Ls, lead, psi2);
        if (!fence2 || !(fence2.range[0] > -hitchLim2[0] && fence2.range[1] < hitchLim2[0])) { validTo = at; break; }
      }
    }
    const fz = fence, fz2 = fence2, fzD = fenceD;
    const towPoses = (F: Iv): Pose => towPose(poses(F), fz!.over(F));
    const tow2Poses = (F: Iv): Pose => towPose2(towPose(poses(F), fz!.over(F)), fz2!.over(F), fzD?.over(F));
    const end = poses([1, 1]), len = lengthOf(g), seg = segments[i];
    if (!seg) return bad(i, "segments");
    if (seg.index !== i || seg.from !== at || seg.to !== at + len || !Array.isArray(seg.pairs) || seg.partial !== undefined || seg.sought !== undefined) return bad(i, "route");
    const want = wanted(i);
    if (seg.pairs.length !== want.length) return bad(i, "pairs");
    const checkPair = (q: PathWitnessPair, o: Obs, l: PathWitnessLayer, pz: (F: Iv) => Pose, fr: Frame | null) => checkPairOn(at, len, q, o, l, pz, fr);
    for (const { o, l } of want) {
      const found = seg.pairs.filter((q: PathWitnessPair | null) => q && q.obstacle === o.id && q.layer === l.id);
      if (found.length !== 1) return bad(i, "pairs");
      const fault = checkPair(found[0]!, o, l, towed2.has(l) ? tow2Poses : towed.has(l) ? towPoses : poses, frames.get(o.id) ?? null);
      if (fault) return bad(i, fault);
    }
    if (fz && fz2 && t2) {
      // Doubles: one coupling list, each pair posed in its leader's frame (the tractor's, or the first trailer's).
      const rel2 = (F: Iv): Pose => { const Y = fz2.over(F); return fzD ? towPose2({ x: pt(0), y: pt(0), h: pt(0) }, Y, fzD.over(F)) : { x: sub(pt(-t2.hitch), mul(pt(t2.wheelbase), cosI(Y))), y: mul(pt(t2.wheelbase), sinI(Y)), h: sub(pt(0), Y) }; };
      const rel12 = (F: Iv): Pose => towPose2(relOf(fz)(F), fz2.over(F), fzD?.over(F));
      const want2 = [...(tr!.againstTractor === true ? couplingWanted().map(({ l, c }) => ({ l, c, pz: relOf(fz) })) : []),
        ...(t2.againstTrailer === true ? towed2Layers.flatMap((l) => towedLayers.filter((c) => zMeets(l.z, c.z)).map((c) => ({ l, c, pz: rel2 }))) : []),
        ...(t2.againstTractor === true ? towed2Layers.flatMap((l) => v.layers.filter((c) => zMeets(l.z, c.z)).map((c) => ({ l, c, pz: rel12 }))) : [])];
      if (tr!.againstTractor === true || t2.againstTrailer === true || t2.againstTractor === true) {
        if (!Array.isArray(seg.coupling) || seg.coupling.length !== want2.length) return bad(i, "pairs");
        for (const { l, c, pz } of want2) {
          const found = seg.coupling.filter((q: PathWitnessPair | null) => q && q.obstacle === c.id && q.layer === l.id);
          if (found.length !== 1) return bad(i, "pairs");
          const fault = checkPair(found[0]!, { id: c.id, kind: "box", x: c.x, y: c.y, z: c.z }, l, pz, null);
          if (fault) return bad(i, fault);
        }
      } else if (seg.coupling !== undefined) return bad(i, "pairs");
    }
    // The trailer against the tractor: in the tractor's frame its pose is a function of ψ alone.
    else if (fz && tr!.againstTractor === true) {
      const rel = relOf(fz), wantC = couplingWanted();
      if (!Array.isArray(seg.coupling) || seg.coupling.length !== wantC.length) return bad(i, "pairs");
      for (const { l, c } of wantC) {
        const found = seg.coupling.filter((q: PathWitnessPair | null) => q && q.obstacle === c.id && q.layer === l.id);
        if (found.length !== 1) return bad(i, "pairs");
        const fault = checkPair(found[0]!, { id: c.id, kind: "box", x: c.x, y: c.y, z: c.z }, l, rel, null);
        if (fault) return bad(i, fault);
      }
    } else if (seg.coupling !== undefined) return bad(i, "pairs");
    pose = end; at += len; ran = i + 1;
    if (fz) psi = fz.end;
    if (fz2) psi2 = fz2.end;
    if (fzD) psiD = fzD.end;
    steer = steerFence ? steerFence.end : g.kind === "straight" ? pt(0) : g.kind === "clothoid" ? atanW(mul(pt(v.wheelbase), pt(g.k1)))
      : ((d: Iv): Iv => (g.side === "left" ? d : [-d[1], -d[0]]))(atanW(mul(pt(v.wheelbase), iv(1 / g.radius, 1 / g.radius))));
    frontEnd = nextFront;
    const sw = steerFence ? steerFence.end[1] - steerFence.end[0] : 0;
    if (Math.max(pose.x[1] - pose.x[0], pose.y[1] - pose.y[0], (fz && fz.end[1] - fz.end[0] > 1e-4) || (fz2 && fz2.end[1] - fz2.end[0] > 1e-4) || (fzD && fzD.end[1] - fzD.end[0] > 1e-4) || sw > 1e-4 ? Infinity : 0) > DRIFT) { validTo = at; break; }
  }
  if (segments.length !== ran) return bad(ran, "segments");
  return { ok: true, to: validTo };
}
