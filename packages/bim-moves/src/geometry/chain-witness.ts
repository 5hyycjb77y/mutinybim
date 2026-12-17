// SPDX-License-Identifier: Apache-2.0
/**
 * Independent checker for planar chain proofs, the chain counterpart of fold-witness.ts.
 * It imports nothing: the loop equations are restated here from the joint list alone,
 * and the interval arithmetic is its own (each result rounded to nearest, then stepped
 * one float outward; cos and sin widened by 8 ulps, since ECMA-262 bounds neither).
 *
 * Unknowns: the pose (x, y, φ) of every link but the ground. Per joint, two equations:
 *   R, point pa on a and pb on b:   Wa(pa) − Wb(pb) = 0
 *   P, line (q, d) on a, point p on b:   d̂a × (Wb(p) − Wa(q)) = 0,   φb − φa = α
 *   C, path Γ on a (line and arc pieces), point p on b, one more unknown s:   Wa(Γ(s)) − Wb(p) = 0
 *   H, a screw: P's two, and with one more unknown ψ (degrees of the screw) a third:
 *      360·(d̂a · (Wb(p) − Wa(q)) − e) − lead·ψ = 0,  e in the lash band, lead as declared
 * and one for the driver:  R  φb − φa = θ;   P  d̂a · (Wb(p) − Wa(q)) = s;   C  s = θ;   H  ψ = θ (degrees).
 * With `drivers` (several joints on a straight path in driver space), one such row per driven
 * joint k with θ_k = from_k + t·(to_k − from_k) (degrees to radians for R), the segments' from and
 * to being t, within [0, 1]; drivers[0] must be the driver. A proof made for another path fails
 * Krawczyk here, since the rows are restated from the declared path, not read from the proof.
 * Unknowns run: poses, then each path's s, then each screw's ψ, in joint order.
 * Per coupling, one:  Σ ratioₖ · value(jointₖ) − offset = 0, value in degrees (R) or length (P),
 * or a leg's length |Wb(to) − Wa(at)| (a rope). A rope must name a hanging body on a slide
 * with a stop; the stops are checked like any other. A path must be form-closed and tangent at
 * every joint; an open path's s must stay on it, and a declared pressure limit must hold.
 *
 * A leg may pass over a sheave (centre C on a link, radius r, turning σ = +1 ccw, −1 cw from A to B):
 * its length is then tA + tB + r·β, tA = √(|CA|² − r²), β = γ − atan(tA/r) − atan(tB/r), and
 * γ = π + 2·atan(−σ·(CA × CB) / (|CA|·|CB| − CA·CB)). Over the checker's own enclosure both ends
 * must lie outside the sheave, |CA|·|CB| − CA·CB > 0 and β > 0, or the fault is "wrap".
 * A list of sheaves in a row: each run between neighbours P → Q (a point has r = σ = 0) is a tangent
 * of length T = √(|D|² − e²), D = Q − P, e = σP·rP − σQ·rQ; sheave i wraps γi − 2·atan(Tin/(|Din| − σi·ein))
 * − 2·atan(Tout/(|Dout| + σi·eout)), γi the half-angle form on (−Din, Dout), or where those lie within 90°
 * and σi·cross keeps one sign, 2·atan(σi·cross/(|Din||Dout| − Din·Dout)) (+2π if σi·cross < 0). Every T², each of those
 * denominators, each γ denominator and each wrap must be > 0 over the enclosure, or the fault is "wrap".
 * Each run P → Q must keep out of every other sheave Sj of its list: with u = (T·D + e·D⊥)/|D|², G = Cj − CP,
 * along = (T·(G·D) + e·(D × G))/|D|², across = (T·(D × G) − e·(G·D))/|D|² + σP·rP (the run leaves P at
 * CP − σP·rP·u⊥), across² + max(0, −along, along − T)² − rj² > 0 over the enclosure, or the fault is "cross".
 * Across the chain: every two sheaves not on one axle (the same link and centre) keep |Ci − Cj|² − (ri + rj)² > 0, or
 * the fault is "clash"; every run of every leg (a plain leg is one run) passes the same distance test against every
 * sheave of the other legs, skipping a sheave on the link of a run's point end whose disc holds that point (a becket),
 * or the fault is "cross".
 * A coupling's force may be stated: "both" needs no witness; "pull" or "push" names `on`, an undriven
 * slide on the ground with a stop whose body only this coupling's legs hold along it, and maxAccelG
 * below the slide's vertical share. With G = d(row)/ds over the enclosure (s along the slide), a pull
 * needs sign(dy)·G < 0 and a push sign(dy)·G > 0 throughout, or the fault is "sign".
 * A hinged body names `on` an undriven ground hinge at H with a stop, a centre c on the body, a radius of
 * gyration k and maxAngAccel α (mm, rad/s², g ≥ 9780 mm/s²): with Gφ = −∂x·(y − Hy) + ∂y·(x − Hx) + ∂φ of
 * the row and M = cx − Hx ± k²α/9780 over the enclosure, a pull needs M and Gφ of opposite signs and a
 * push of the same sign throughout, or the fault is "sign".
 * A sheave may declare an efficiency η in (0, 1]. On a slide-loaded coupling (one leg term, ratio 1) with any, each run k
 * of the leg carries a share c_k = [p_k, 1/p_k] of the hauling end's tension (`line`, a or b, default a; p_k the product
 * of the least η of the sheaves between run k and that end) and pulls the body along its unit slide direction d̂ by
 * w_k = ±u_k·d̂ (u_k = (T·D + e·D⊥)/|D|², + leaving the body, − arriving); with S = Σ c_k·w_k a pull needs
 * sign(dy)·S > 0 and a push < 0 throughout, or the fault is "sign". A traction's end tensions reach the drive sheave
 * through its idlers: Ta·[pa, 1/pa], Tb·[pb, 1/pb]. Efficiencies, a line or a mass on a hinged body: bad input.
 * A coupling's traction (a friction drive) names one leg, a drive sheave on it, μ, maxAccelG and the two
 * end bodies (undriven ground slides with a stop carrying the leg's ends, a mass each, held along their
 * slides by this rope alone; the coupling named as its drive may name their slides). Each end's tension
 * T = −m·(d̂y + [−A, A])/(∂L/∂s) must be > 0 (fault "sign"), and with β the drive sheave's wrap over the
 * enclosure, min(e^{μβ}·Tb/Ta, e^{μβ}·Ta/Tb) ≥ 1, or the fault is "traction".
 * A force-closed path joint (closure "force") needs a hold: its follower b on an undriven ground hinge or
 * slide carrying nothing else, no play, a spring (preload + rate·(q − from) along dir on b) and/or a weight
 * (mass·g along −y at centre). With n the path's normal away from the cam's solid and w(p) the velocity
 * of p per unit of the follower's value, D = n·w(roller) and Q = F·(ŝ·w(at)) − mass·g·w(centre)_y must
 * have strictly opposite signs over the checker's own enclosure (N = −Q/D > 0), or the fault is "closure".
 * A hold with a speed (ω, α, mass; a slide follower on the hinge driver's cam) also needs m·q̈ − Q and D of
 * one strict sign, q̈ = q″ω² + q′α with q′ = n·Jρ/n·e and q″ = (κ·s′² + s′ + (n·J·e)·q′)/n·e from the
 * path's point, tangent and curvature over the enclosure, or the fault is "jump".
 * A coupling term on a hinge may name a drum (barrel diameter D, rope d, N turns per layer, layers, wound
 * turns at 0): its value is then the rope wound on, L(n) = 2π·(N·(k·(D + d)/2 + d·k(k − 1)/2) + (n − k·N)·ρk),
 * ρk = (D + d)/2 + k·d, k = ⌊n/N⌋, n = wound + θ°/360. L is the max of its pieces' lines, so here the
 * lower end is any one piece at the low corner (n low, N high, D and d low) and the upper end the most of
 * the three pieces round ⌊n/N⌋ at the high corner; the slope 2π·ρk/360 spans every layer the box may
 * reach. Over the enclosure 0 ≤ n ≤ layers·N, or the fault is "drum".
 *
 * For each stored segment, over its whole driver interval Θ:
 *  1. Krawczyk with the checker's own m = mid X and Y = J(m, mid Θ)⁻¹: K(X) ⊂ int X.
 *     One closed pose in X for every θ ∈ Θ, and J nonsingular there: no bind.
 *  2. Its own enclosure Z (contracting from X) must lie inside the stored u, and the
 *     joint values it implies inside the stored joints and each joint's stops: what a
 *     consumer reads from the proof is then backed by the checker, not the solver.
 *     Stored link boxes must hold the checker's corner boxes for the declared corners.
 *     The solver pins some coordinates almost exactly (a driver angle, a pivot on the
 *     ground), and its rounding can sit a few ulps inside this checker's, so the stored
 *     u, joints and boxes are confirmed within SLACK (2^-40 relative, at least 2^-40
 *     absolute: about a picometre at metre scale). Existence, uniqueness, the joins and
 *     the stops are checked exactly, with no slack. Link boxes and slide travel derive
 *     from the poses, so they get the poses' slack carried through the link's reach:
 *     after several turns φ is large, and its slack moves a long arm's tip further.
 *  3. Its own root enclosure at the segment's end, which must lie inside the stored end
 *     (within SLACK) and strictly inside the next segment's X, where the root is unique:
 *     the proof is one branch, and the pose it reports at each join is backed.
 * The first segment starts at the claimed `from`; each starts where the last stopped;
 * every segment moves toward `to` and none passes it.
 */

export type CIv = readonly [number, number];
type P2 = readonly [number, number];
type CPiece = { readonly kind: "line"; readonly from: P2; readonly to: P2 }
  | { readonly kind: "arc"; readonly center: P2; readonly radius: number; readonly startDeg: number; readonly sweepDeg: number };
type Stops = { readonly min?: number; readonly max?: number };
export interface CheckerChain {
  readonly ground: string;
  readonly links: readonly { readonly id: string; readonly corners?: readonly P2[] }[];
  readonly joints: readonly (
    | { readonly id: string; readonly kind: "R"; readonly a: string; readonly b: string; readonly at: { readonly a: P2; readonly b: P2 }; readonly stops?: { readonly min?: number; readonly max?: number } }
    | { readonly id: string; readonly kind: "P"; readonly a: string; readonly b: string; readonly line: { readonly at: P2; readonly dir: P2 }; readonly point: P2; readonly angleDeg?: number; readonly stops?: Stops }
    | { readonly id: string; readonly kind: "C"; readonly a: string; readonly b: string; readonly path: readonly CPiece[]; readonly point: P2; readonly closed?: boolean;
      readonly closure: "form" | "force"; readonly pressure?: { readonly maxDeg: number; readonly along: P2 }; readonly play?: CRatio; readonly stops?: Stops; readonly hold?: CHold }
    | { readonly id: string; readonly kind: "H"; readonly a: string; readonly b: string; readonly line: { readonly at: P2; readonly dir: P2 }; readonly point: P2; readonly angleDeg?: number;
      readonly lead: CRatio; readonly lash?: CRatio; readonly stops?: Stops; readonly thread?: unknown }
  )[];
  readonly driver: string;
  readonly drivers?: readonly { readonly joint: string; readonly from: number; readonly to: number }[];
  readonly couplings?: readonly { readonly id: string; readonly terms: readonly { readonly joint: string; readonly ratio: CRatio; readonly drum?: CDrum }[]; readonly offset?: CRatio; readonly taut?: { readonly hangsOn: string };
    readonly force?: { readonly carries: "pull" | "push" | "both"; readonly on?: string; readonly maxAccelG?: number; readonly centre?: P2; readonly gyration?: number; readonly maxAngAccel?: number;
      readonly line?: "a" | "b"; readonly mass?: CRatio; readonly maxPull?: number };
    readonly traction?: { readonly sheave?: number; readonly mu: CRatio; readonly a: { readonly on: string; readonly mass: CRatio }; readonly b: { readonly on: string; readonly mass: CRatio }; readonly maxAccelG: number; readonly drive?: string } }[];
  readonly legs?: readonly { readonly id: string; readonly a: string; readonly at: P2; readonly b: string; readonly to: P2;
    readonly over?: CSheave | readonly CSheave[] }[];
}
/** A force-closed roller's hold, as chain.ts's CamHold (restated here, not imported). */
type CHold = { readonly cam: "left" | "right"; readonly on: string; readonly spring?: { readonly rate: CRatio; readonly preload: CRatio; readonly from?: number; readonly at: P2; readonly dir: P2 };
  readonly weight?: { readonly mass: CRatio; readonly centre: P2 }; readonly g?: number; readonly maxSpeed?: number;
  readonly speed?: { readonly omega: CRatio; readonly alpha?: CRatio; readonly mass?: CRatio } };
type CDrum = { readonly diameter: CRatio; readonly rope: CRatio; readonly turnsPerLayer: CRatio; readonly layers: number; readonly wound?: CRatio;
  readonly fleet?: { readonly at: P2; readonly radius?: number; readonly axial: number; readonly limit: number } };
type CSheave = { readonly link: string; readonly center: P2; readonly radius: CRatio; readonly turn: "cw" | "ccw"; readonly efficiency?: CRatio };
const listOf = (o: CSheave | readonly CSheave[] | undefined): readonly CSheave[] => (o === undefined ? [] : Array.isArray(o) ? o : [o as CSheave]);
export interface CheckerSegment {
  readonly from: number;
  readonly to: number;
  readonly u: readonly CIv[];
  readonly poses: Readonly<Record<string, { readonly box: { readonly x: CIv; readonly y: CIv } }>>;
  readonly joints: Readonly<Record<string, CIv>>;
  readonly box: readonly CIv[];
  readonly end: readonly CIv[];
}
export type ChainFault = "bad-input" | "start" | "gap" | "direction" | "krawczyk" | "enclosure" | "joint" | "stop" | "pose" | "end" | "join" | "track" | "pressure" | "wrap" | "sign" | "traction" | "drum" | "cross" | "clash" | "closure" | "jump";
export type ChainVerdict = { ok: true; to: number; segments: number } | { ok: false; segment: number; reason: ChainFault };

// Local bindings: under Jest's vm context every Math.x / Number.x is a global-interceptor lookup.
const { isNaN: isNaNNum, MIN_VALUE } = Number;
const { min, max, sqrt } = Math;
const f64 = new Float64Array(1), u64 = new BigUint64Array(f64.buffer);
function nextUp(x: number): number {
  if (isNaNNum(x) || x === Infinity) return x;
  if (x === 0) return MIN_VALUE;
  f64[0] = x;
  u64[0] = u64[0]! + (x > 0 ? 1n : -1n);
  return f64[0]!;
}
const nextDown = (x: number) => -nextUp(-x);
const iv = (lo: number, hi: number): CIv => [nextDown(lo), nextUp(hi)];
const pt = (x: number): CIv => [x, x];
const Z0: CIv = [0, 0];
const ONE: CIv = [1, 1];
const add = (x: CIv, y: CIv): CIv => iv(x[0] + y[0], x[1] + y[1]);
const sub = (x: CIv, y: CIv): CIv => iv(x[0] - y[1], x[1] - y[0]);
function mul(x: CIv, y: CIv): CIv {
  const x0 = x[0], x1 = x[1], y0 = y[0], y1 = y[1];
  const p0 = x0 * y0, p1 = x0 * y1, p2 = x1 * y0, p3 = x1 * y1;
  return iv(min(p0, p1, p2, p3), max(p0, p1, p2, p3));
}
/** Strictly inside; an inverted (empty) x is never inside anything. */
const inside = (x: CIv, y: CIv) => x[0] <= x[1] && x[0] > y[0] && x[1] < y[1];
/** √ and 1/y are correctly rounded in IEEE 754, so one float outward each way holds them. */
const sqrtC = (x: CIv): CIv => iv(sqrt(max(0, x[0])), sqrt(max(0, x[1])));
const recipC = (y: CIv): CIv => (y[0] > 0 || y[1] < 0 ? iv(1 / y[1], 1 / y[0]) : [-Infinity, Infinity]);
export const SLACK = 2 ** -40;
const loose = (y: CIv): CIv => [y[0] - SLACK * Math.max(1, Math.abs(y[0])), y[1] + SLACK * Math.max(1, Math.abs(y[1]))];
/** x ⊆ y up to SLACK: for stored enclosures only. */
const held = (x: CIv, y: CIv) => within(x, loose(y));
/** x ⊆ y up to SLACK plus `extra`: a value derived from stored poses, whose own SLACK it carries. */
const heldBy = (x: CIv, y: CIv, extra: number) => { const l = loose(y); return within(x, [l[0] - extra, l[1] + extra]); };
const mag = (x: CIv) => Math.max(1, Math.abs(x[0]), Math.abs(x[1]));
/** How far SLACK on the stored poses can move a point `reach` from a link's origin. After
 * several turns φ is large, and its slack swings a long arm further than the point's own. */
function poseSlack(s: Shape, u: readonly CIv[], reach: number): number {
  let pos = 0, phi = 0;
  for (const k of s.index.values()) {
    pos = Math.max(pos, mag(u[3 * k]!), mag(u[3 * k + 1]!));
    phi = Math.max(phi, mag(u[3 * k + 2]!));
  }
  return 2 * SLACK * (pos + reach * phi);
}
/** x ⊆ y; an inverted (empty) x is never held: it would only mean the arithmetic broke down. */
const within = (x: CIv, y: CIv) => x[0] <= x[1] && x[0] >= y[0] && x[1] <= y[1];
const meet = (x: CIv, y: CIv): CIv => [Math.max(x[0], y[0]), Math.min(x[1], y[1])];
const midOf = (x: CIv) => x[0] / 2 + x[1] / 2;
function widen(v: number, n = 8): CIv {
  let lo = v, hi = v;
  for (let i = 0; i < n; i++) { lo = nextDown(lo); hi = nextUp(hi); }
  return [lo, hi];
}
/** cos over an interval: endpoints widened, extrema added when a peak may lie inside. */
function trig(f: (x: number) => number, peak: number, t: CIv): CIv {
  if (!(t[1] - t[0] < 6)) return [-1, 1];
  const a = widen(f(t[0])), b = widen(f(t[1]));
  let lo = Math.min(a[0], b[0]), hi = Math.max(a[1], b[1]);
  const slack = 1e-9 * Math.max(1, Math.abs(t[0]), Math.abs(t[1]));
  const hits = (off: number) => { // a point off + 2kπ in [t0 − slack, t1 + slack]?
    const k = Math.ceil((t[0] - slack - off) / (2 * Math.PI));
    return off + 2 * k * Math.PI <= t[1] + slack;
  };
  if (hits(peak)) hi = 1;
  if (hits(peak + Math.PI)) lo = -1;
  return [Math.max(-1, lo), Math.min(1, hi)];
}
const cosI = (t: CIv) => trig(Math.cos, 0, t);
const sinI = (t: CIv) => trig(Math.sin, Math.PI / 2, t);
/** The checker's own cos and sin, for tests. The slack is relative (1e-9·|t|), far past π's and k's rounding at any finite t. */
export const checkerTrig = { cos: cosI, sin: sinI };
/** π/180 and 180/π to within one ulp each way: Math.PI is within 4e-17 of π relative, and one
 * division rounds within 1.2e-16; one ulp at these magnitudes is at least 1.4e-16 relative. */
const RAD: CIv = [nextDown(Math.PI / 180), nextUp(Math.PI / 180)];
/** π: Math.PI is the nearest double, so one float each way holds it. */
const PIC: CIv = [nextDown(Math.PI), nextUp(Math.PI)];
/** atan is increasing; Math.atan is not correctly rounded, so each end is widened by 8 floats. */
/** e^x: increasing; Math.exp is not correctly rounded, so each end is widened by 8 floats. */
const expC = (t: CIv): CIv => [widen(Math.exp(t[0]))[0], widen(Math.exp(t[1]))[1]];
const atanC = (t: CIv): CIv => [widen(Math.atan(t[0]))[0], widen(Math.atan(t[1]))[1]];
const DEG: CIv = [nextDown(180 / Math.PI), nextUp(180 / Math.PI)];

/** A path in the checker's own arithmetic: piece starts are cumulative intervals, each piece's
 * formula is hulled over S ∩ [start, next start] (ends extended), and a closed path repeats. */
interface CPath { readonly total: CIv; at(S: CIv): [CIv, CIv]; tangent(S: CIv): [CIv, CIv]; curvature(S: CIv): CIv }
function cPath(pieces: readonly CPiece[], closed: boolean): CPath | null {
  if (!Array.isArray(pieces) || !pieces.length) return null;
  const ends: { a: P2; b: P2; ta: P2; tb: P2 }[] = [];
  const forms: { len: CIv; kappa: CIv; at(t: CIv): [CIv, CIv]; tangent(t: CIv): [CIv, CIv] }[] = [];
  for (const q of pieces) {
    if (q.kind === "line") {
      if (![...q.from, ...q.to].every(Number.isFinite)) return null;
      const l = Math.hypot(q.to[0] - q.from[0], q.to[1] - q.from[1]);
      if (!(l > 0)) return null;
      const t: P2 = [(q.to[0] - q.from[0]) / l, (q.to[1] - q.from[1]) / l];
      ends.push({ a: q.from, b: q.to, ta: t, tb: t });
      const dx = sub(pt(q.to[0]), pt(q.from[0])), dy = sub(pt(q.to[1]), pt(q.from[1]));
      const len = sqrtC(add(mul(dx, dx), mul(dy, dy))), inv = recipC(len), ux = mul(dx, inv), uy = mul(dy, inv);
      forms.push({ len, kappa: pt(0), at: (t) => [add(pt(q.from[0]), mul(t, ux)), add(pt(q.from[1]), mul(t, uy))], tangent: () => [ux, uy] });
      continue;
    }
    if (q.kind !== "arc" || ![...q.center, q.radius, q.startDeg, q.sweepDeg].every(Number.isFinite) || !(q.radius > 0) || q.sweepDeg === 0) return null;
    const sg = Math.sign(q.sweepDeg), f0 = q.startDeg * Math.PI / 180, f1 = (q.startDeg + q.sweepDeg) * Math.PI / 180;
    const P = (f: number): P2 => [q.center[0] + q.radius * Math.cos(f), q.center[1] + q.radius * Math.sin(f)];
    const T = (f: number): P2 => [-sg * Math.sin(f), sg * Math.cos(f)];
    ends.push({ a: P(f0), b: P(f1), ta: T(f0), tb: T(f1) });
    const phi0 = mul(pt(q.startDeg), RAD), invR = recipC(pt(q.radius));
    const phi = (t: CIv) => add(phi0, mul(pt(sg), mul(t, invR)));
    forms.push({
      len: mul(pt(q.radius), mul(pt(Math.abs(q.sweepDeg)), RAD)),
      kappa: mul(pt(sg), invR),
      at: (t) => { const f = phi(t); return [add(pt(q.center[0]), mul(pt(q.radius), cosI(f))), add(pt(q.center[1]), mul(pt(q.radius), sinI(f)))]; },
      tangent: (t) => { const f = phi(t); return [mul(pt(-sg), sinI(f)), mul(pt(sg), cosI(f))]; },
    });
  }
  // Tangent at every joint (and round the loop when closed): a kink is a change of contact.
  for (let k = 0; k + 1 < ends.length + (closed ? 1 : 0); k++) {
    const e = ends[k]!, n = ends[(k + 1) % ends.length]!, sc = Math.max(1, Math.abs(e.b[0]), Math.abs(e.b[1]));
    if (Math.hypot(e.b[0] - n.a[0], e.b[1] - n.a[1]) > 1e-9 * sc || Math.hypot(e.tb[0] - n.ta[0], e.tb[1] - n.ta[1]) > 1e-9) return null;
  }
  const starts: CIv[] = [pt(0)];
  for (const f of forms) starts.push(add(starts.at(-1)!, f.len));
  const total = starts.at(-1)!, all: [CIv, CIv] = [[-Infinity, Infinity], [-Infinity, Infinity]];
  const hullOf = (a: CIv | null, b: CIv): CIv => (a ? [Math.min(a[0], b[0]), Math.max(a[1], b[1])] : b);
  const open = (S: CIv, pick: (k: number, t: CIv) => [CIv, CIv]): [CIv, CIv] => {
    let x: CIv | null = null, y: CIv | null = null;
    for (let k = 0; k < forms.length; k++) {
      const lo = k === 0 ? -Infinity : starts[k]![0], hi = k === forms.length - 1 ? Infinity : starts[k + 1]![1];
      const part = meet(S, [lo, hi]);
      if (!(part[0] <= part[1])) continue;
      const [px, py] = pick(k, sub(part, starts[k]!));
      x = hullOf(x, px); y = hullOf(y, py);
    }
    return x && y ? [x, y] : all;
  };
  const over = (S: CIv, pick: (k: number, t: CIv) => [CIv, CIv]): [CIv, CIv] => {
    if (!closed) return open(S, pick);
    if (!(S[1] - S[0] < 1e6 * total[1])) return all;
    let x: CIv | null = null, y: CIv | null = null;
    for (let k = Math.floor(S[0] / total[1]); k <= Math.floor(S[1] / total[0]); k++) {
      const part = meet(sub(S, mul(pt(k), total)), [0, total[1]]);
      if (!(part[0] <= part[1])) continue;
      const [px, py] = open(part, pick);
      x = hullOf(x, px); y = hullOf(y, py);
    }
    return x && y ? [x, y] : all;
  };
  return { total, at: (S) => over(S, (k, t) => forms[k]!.at(t)), tangent: (S) => over(S, (k, t) => forms[k]!.tangent(t)), curvature: (S) => over(S, (k) => [forms[k]!.kappa, forms[k]!.kappa])[0] };
}

/** Interval forward mode: value and gradient over the unknowns. */
interface Dv { readonly v: CIv; readonly d: readonly CIv[] }

interface Shape {
  readonly n: number; readonly index: ReadonlyMap<string, number>; readonly rDriver: boolean; readonly corners: ReadonlyMap<string, readonly P2[]>;
  /** Several drivers: joint id → its path in driver space and whether it is a hinge. Null for one driver. */
  readonly drives: ReadonlyMap<string, { readonly from: number; readonly to: number; readonly r: boolean; readonly k: number }> | null;
  readonly paths: ReadonlyMap<string, { readonly path: CPath; readonly slot: number; readonly e: CIv }>;
  readonly screws: ReadonlyMap<string, { readonly slot: number; readonly lead: CIv; readonly lash: CIv }>;
  /** Stated force signs: the coupling's row counted from the end, the body's x slot, the slide direction, −1 pull or +1 push. */
  readonly signs: readonly { readonly back: number; readonly sx: number; readonly dir: P2; readonly want: number; readonly eta?: { readonly leg: string; readonly line: "a" | "b"; readonly link: string; readonly ux: CIv; readonly uy: CIv } }[];
  /** Friction drives: the leg, the drive sheave's index, μ, A, and per end the x slot, unit slide direction and mass. */
  /** Hinged force signs: the row counted from the end, the body's x slot, the hinge, the centre on the body, k²α/g, −1 pull or +1 push. */
  readonly hinges: readonly { readonly back: number; readonly sx: number; readonly H: P2; readonly c: P2; readonly B: number; readonly want: number }[];
  readonly tractions: readonly { readonly leg: string; readonly sheave: number; readonly mu: CIv; readonly A: number; readonly ends: readonly { readonly sx: number; readonly ux: CIv; readonly uy: CIv; readonly m: CIv }[] }[];
}

/** A ratio or offset: a number, or an interval [lo, hi] (tolerance, stretch). */
export type CRatio = number | readonly [number, number];
const ivOf = (x: CRatio): CIv => (typeof x === "number" ? [x, x] : [x[0], x[1]]);
const ratioFine = (x: CRatio, nonzero: boolean) => {
  if (!(typeof x === "number" || (Array.isArray(x) && x.length === 2))) return false;
  const [lo, hi] = ivOf(x);
  return Number.isFinite(lo) && Number.isFinite(hi) && lo <= hi && (!nonzero || lo > 0 || hi < 0);
};

const TAU: CIv = mul(pt(2), PIC);
/** A drum's numbers, restated from the declaration, or null when malformed. */
function drumFrom(dm: CDrum | undefined): { D: CIv; d: CIv; N: CIv; layers: number; w: CIv } | null {
  if (!dm || typeof dm !== "object" || ![dm.diameter, dm.rope, dm.turnsPerLayer].every((x) => ratioFine(x, true) && ivOf(x)[0] > 0)) return null;
  const w = dm.wound ?? 0;
  if (!ratioFine(w, false) || !(ivOf(w)[0] >= 0) || !(Number.isInteger(dm.layers) && dm.layers >= 1)) return null;
  return { D: ivOf(dm.diameter), d: ivOf(dm.rope), N: ivOf(dm.turnsPerLayer), layers: dm.layers, w: ivOf(w) };
}
/** Rope wound over n turns and dL/dn, enclosed (see the header). */
function woundOn(m: { D: CIv; d: CIv; N: CIv }, n: CIv): { len: CIv; slope: CIv } {
  const rho = (k: number, D: CIv, d: CIv): CIv => add(mul(add(D, d), pt(0.5)), mul(pt(k), d));
  const line = (k: number, x: number, N: number, D: number, d: number): CIv =>
    mul(TAU, add(mul(pt(N), add(mul(pt(k), mul(add(pt(D), pt(d)), pt(0.5))), mul(pt(d), pt((k * (k - 1)) / 2)))), mul(sub(pt(x), mul(pt(k), pt(N))), rho(k, pt(D), pt(d)))));
  let lo = Infinity, hi = -Infinity, k0 = 0, k1 = 0;
  if (n[0] < 0) { const a = mul(TAU, mul([n[0], Math.min(n[1], 0)], rho(0, m.D, m.d))); lo = a[0]; hi = a[1]; }
  if (n[1] >= 0) {
    const a = Math.max(n[0], 0), b = n[1];
    if (n[0] >= 0) { k0 = Math.floor(a / m.N[1]); while (k0 > 0 && mul(pt(k0), pt(m.N[1]))[1] > a) k0--; }
    k1 = Math.floor(b / m.N[0]);
    while (mul(pt(k1 + 1), pt(m.N[0]))[0] <= b) k1++;
    lo = Math.min(lo, line(Math.floor(a / m.N[1]), a, m.N[1], m.D[0], m.d[0])[0]);
    for (let k = Math.max(0, k1 - 2); k <= k1; k++) hi = Math.max(hi, line(k, b, m.N[0], m.D[1], m.d[1])[1]);
  }
  return { len: [lo, hi], slope: mul(TAU, [rho(k0, m.D, m.d)[0], rho(k1, m.D, m.d)[1]]) };
}

function shape(ch: CheckerChain): Shape | null {
  const moving = ch.links.map((l) => l.id).filter((id) => id !== ch.ground);
  const index = new Map(moving.map((id, k) => [id, k]));
  const driver = ch.joints.find((j) => j.id === ch.driver);
  const known = (id: string) => id === ch.ground || index.has(id);
  const couplings = ch.couplings ?? [], legs = ch.legs ?? [];
  const pathJoints = ch.joints.filter((j) => j.kind === "C"), screwJoints = ch.joints.filter((j) => j.kind === "H");
  const s0drives = (id: string) => (ch.drivers ?? []).some((d) => d?.joint === id);
  const n = 3 * moving.length + pathJoints.length + screwJoints.length;
  let drives: Map<string, { from: number; to: number; r: boolean; k: number }> | null = null;
  if (ch.drivers !== undefined) {
    const ds = ch.drivers;
    if (!Array.isArray(ds) || !ds.length || ds[0]?.joint !== ch.driver) return null;
    drives = new Map();
    for (const d of ds) {
      const j = ch.joints.find((x) => x.id === d?.joint);
      if (!j || drives.has(j.id) || !Number.isFinite(d.from) || !Number.isFinite(d.to)) return null;
      drives.set(j.id, { from: d.from, to: d.to, r: j.kind === "R", k: drives.size });
    }
  }
  if (!driver || index.size !== moving.length || 2 * ch.joints.length + screwJoints.length + (drives?.size ?? 1) + couplings.length !== n) return null;
  if (!ch.joints.every((j) => j.kind === "R" || j.kind === "P" || j.kind === "C" || j.kind === "H")) return null;
  const paths = new Map<string, { path: CPath; slot: number; e: CIv }>();
  for (const [k, j] of pathJoints.entries()) {
    // A captured roller or a grooved cam is a joint; a spring or gravity can let go, so a force-closed
    // roller needs a hold the checker can read, and its contact force is checked per box ("closure").
    if (j.kind !== "C" || (j.closure !== "form" && !holdFine(ch, j)) || (j.closure === "form" && j.hold !== undefined) || ![...j.point].every(Number.isFinite)) return null;
    if (j.pressure && !(j.pressure.maxDeg > 0 && j.pressure.maxDeg < 90 && Math.hypot(j.pressure.along[0], j.pressure.along[1]) > 0)) return null;
    const path = cPath(j.path, j.closed === true);
    if (!path) return null;
    // Play: a number p is the band [−p, p] (p ≥ 0), a pair [lo, hi] needs lo ≤ hi. Every offset must
    // stay inside every arc: |e|·|κ| < 1 keeps (1 − e·κ) > 0 and the offset curve smooth.
    const pl = j.play, e: CIv | null = pl === undefined ? Z0 : typeof pl === "number" ? (Number.isFinite(pl) && pl >= 0 ? [-pl, pl] : null)
      : Array.isArray(pl) && pl.length === 2 && Number.isFinite(pl[0]) && Number.isFinite(pl[1]) && pl[0] <= pl[1] ? [pl[0], pl[1]] : null;
    const kap = path.curvature([0, path.total[1]]);
    if (!e || !(Math.max(Math.abs(e[0]), Math.abs(e[1])) * Math.max(Math.abs(kap[0]), Math.abs(kap[1])) < 1)) return null;
    paths.set(j.id, { path, slot: 3 * moving.length + k, e });
  }
  // A screw: a nonzero lead (an interval allowed); lash b ≥ 0 is the band [−b/2, b/2], a pair is the band.
  const screws = new Map<string, { slot: number; lead: CIv; lash: CIv }>();
  for (const [k, j] of screwJoints.entries()) {
    if (j.kind !== "H" || !ratioFine(j.lead, true)) return null;
    const b = j.lash, lash: CIv | null = b === undefined ? Z0 : typeof b === "number" ? (Number.isFinite(b) && b >= 0 ? [-b / 2, b / 2] : null)
      : Array.isArray(b) && b.length === 2 && Number.isFinite(b[0]) && Number.isFinite(b[1]) && b[0] <= b[1] ? [b[0], b[1]] : null;
    if (!lash || ![...j.line.at, ...j.point].every(Number.isFinite)) return null;
    screws.set(j.id, { slot: 3 * moving.length + pathJoints.length + k, lead: ivOf(j.lead), lash });
  }
  const isLeg = (id: string) => legs.some((l) => l.id === id);
  for (const l of legs) if (!known(l.a) || !known(l.b) || ch.joints.some((j) => j.id === l.id) || ![...l.at, ...l.to].every(Number.isFinite)) return null;
  // A sheave: a known link, a finite centre, a radius above zero (an interval allowed), a sense.
  for (const l of legs) {
    if (l.over !== undefined && (Array.isArray(l.over) ? !l.over.length : !l.over)) return null;
    if (!listOf(l.over).every((o) => o && known(o.link) && Array.isArray(o.center) && [...o.center].every(Number.isFinite) && ratioFine(o.radius, true) && ivOf(o.radius)[0] > 0 && (o.turn === "cw" || o.turn === "ccw"))) return null;
    if (!listOf(l.over).every((o) => o.efficiency === undefined || (ratioFine(o.efficiency, false) && ivOf(o.efficiency)[0] > 0 && ivOf(o.efficiency)[1] <= 1))) return null;
  }
  const signs: Shape["signs"][number][] = [];
  const lossy = (f: NonNullable<NonNullable<CheckerChain["couplings"]>[number]["force"]>, mine: ReadonlySet<string>) =>
    f.line !== undefined || f.mass !== undefined || f.maxPull !== undefined || legs.some((l) => mine.has(l.id) && listOf(l.over).some((o) => o.efficiency !== undefined));
  const tractions: Shape["tractions"][number][] = [];
  const hinges: Shape["hinges"][number][] = [];
  for (const [k, c] of couplings.entries()) {
    if (!Array.isArray(c.terms) || !c.terms.length || !ratioFine(c.offset ?? 0, false) || new Set(c.terms.map((t) => t.joint)).size !== c.terms.length ||
      !c.terms.every((t) => ratioFine(t.ratio, true) && (ch.joints.some((j) => j.id === t.joint) || isLeg(t.joint)))) return null;
    if (!c.terms.every((t) => t.drum === undefined || (ch.joints.find((j) => j.id === t.joint)?.kind === "R" && drumFrom(t.drum)))) return null;
    const tr = c.traction;
    if (tr !== undefined) {
      // One leg term with a positive ratio between two bodies; no taut or force beside it.
      const leg = c.terms.length === 1 ? legs.find((l) => l.id === c.terms[0]!.joint) : undefined;
      if (!tr || !leg || !(ivOf(c.terms[0]!.ratio)[0] > 0) || c.force !== undefined || c.taut !== undefined || leg.a === leg.b) return null;
      const list = listOf(leg.over), at = tr.sheave ?? 0;
      if (!Number.isInteger(at) || at < 0 || at >= list.length || !ratioFine(tr.mu, false) || !(ivOf(tr.mu)[0] >= 0)) return null;
      if (!(typeof tr.maxAccelG === "number" && tr.maxAccelG >= 0 && tr.maxAccelG < 1)) return null;
      const drive = tr.drive === undefined ? undefined : couplings.find((o) => o.id === tr.drive);
      if (tr.drive !== undefined && (!drive || drive === c)) return null;
      const ends: Shape["tractions"][number]["ends"][number][] = [];
      for (const [side, link] of [[tr.a, leg.a], [tr.b, leg.b]] as const) {
        const body = ch.joints.find((j) => j.id === side?.on);
        if (!side || !body || body.kind !== "P" || body.a !== ch.ground || body.b !== link || body.id === ch.driver || s0drives(body.id)
          || (body.stops?.min === undefined && body.stops?.max === undefined) || !ratioFine(side.mass, true) || !(ivOf(side.mass)[0] > 0)) return null;
        if (!ch.joints.every((j) => j === body || (j.a !== link && j.b !== link))) return null;
        if (!legs.every((l) => (l === leg ? !list.some((o) => o.link === link) : l.a !== link && l.b !== link && !listOf(l.over).some((o) => o.link === link)))) return null;
        if (!couplings.every((o) => o === c || o === drive || o.terms.every((q) => q.joint !== body.id && q.joint !== leg.id))) return null;
        const len = sqrtC(add(mul(pt(body.line.dir[0]), pt(body.line.dir[0])), mul(pt(body.line.dir[1]), pt(body.line.dir[1])))), inv = recipC(len);
        ends.push({ sx: 3 * index.get(link)!, ux: mul(pt(body.line.dir[0]), inv), uy: mul(pt(body.line.dir[1]), inv), m: ivOf(side.mass) });
      }
      tractions.push({ leg: leg.id, sheave: at, mu: ivOf(tr.mu), A: tr.maxAccelG, ends });
      continue;
    }
    const f = c.force;
    if (f !== undefined) {
      if (f.carries === "both" && f.on === undefined && f.maxAccelG === undefined && !c.taut) continue;
      if (f.carries !== "pull" && f.carries !== "push") return null;
      // The body: on an undriven slide on the ground, with a stop, held along it by this coupling's legs alone.
      const body = ch.joints.find((j) => j.id === f.on);
      if (body?.kind === "R" && f.centre !== undefined) {
        // A hinged body: an undriven ground hinge with a stop, held about it by this coupling's legs alone.
        const link = body.b, mine = new Set(c.terms.filter((t) => isLeg(t.joint)).map((t) => t.joint));
        if (body.a !== ch.ground || body.id === ch.driver || s0drives(body.id) || (body.stops?.min === undefined && body.stops?.max === undefined) || c.taut) return null;
        if (!mine.size || !c.terms.every((t) => !mine.has(t.joint) || ivOf(t.ratio)[0] > 0)) return null;
        if (!ch.joints.every((j) => j === body || (j.a !== link && j.b !== link))) return null;
        if (!legs.every((l) => mine.has(l.id) || (l.a !== link && l.b !== link && !listOf(l.over).some((o) => o.link === link)))) return null;
        if (!couplings.every((o, m) => m === k || o.terms.every((t) => t.joint !== body.id && !mine.has(t.joint)))) return null;
        if (lossy(f, mine)) return null;
        const kk = f.gyration, al = f.maxAngAccel;
        if (!(Array.isArray(f.centre) && f.centre.length === 2 && f.centre.every(Number.isFinite)) || !(typeof kk === "number" && Number.isFinite(kk) && kk >= 0)
          || !(typeof al === "number" && Number.isFinite(al) && al >= 0) || f.maxAccelG !== undefined) return null;
        hinges.push({ back: couplings.length - k, sx: 3 * index.get(link)!, H: [body.at.a[0], body.at.a[1]], c: [f.centre[0], f.centre[1]],
          B: mul(mul(mul(pt(kk), pt(kk)), pt(al)), recipC(pt(9780)))[1], want: f.carries === "pull" ? -1 : 1 });
        continue;
      }
      if (!body || body.kind !== "P" || body.a !== ch.ground || body.id === ch.driver || s0drives(body.id) || (body.stops?.min === undefined && body.stops?.max === undefined)) return null;
      if (c.taut && c.taut.hangsOn !== body.id) return null;
      const mine = new Set(c.terms.filter((t) => isLeg(t.joint)).map((t) => t.joint));
      if (!mine.size || !c.terms.every((t) => !mine.has(t.joint) || ivOf(t.ratio)[0] > 0)) return null;
      if (!ch.joints.every((j) => j === body || (j.a !== body.b && j.b !== body.b))) return null;
      if (!legs.every((l) => mine.has(l.id) || (l.a !== body.b && l.b !== body.b && !listOf(l.over).some((o) => o.link === body.b)))) return null;
      if (!couplings.every((o, m) => m === k || o.terms.every((t) => t.joint !== body.id && !mine.has(t.joint)))) return null;
      const g = f.maxAccelG, len = Math.hypot(body.line.dir[0], body.line.dir[1]);
      if (!(typeof g === "number" && g >= 0 && g < 1 && g * len * (1 + 1e-12) < Math.abs(body.line.dir[1]))) return null;
      let eta: Shape["signs"][number]["eta"];
      if (lossy(f, mine)) {
        const t = c.terms.find((q) => mine.has(q.joint))!, r = ivOf(t.ratio);
        if (mine.size !== 1 || r[0] !== 1 || r[1] !== 1 || (f.line !== undefined && f.line !== "a" && f.line !== "b")
          || (f.mass !== undefined && (!ratioFine(f.mass, true) || !(ivOf(f.mass)[0] > 0))) || (f.maxPull !== undefined && !(Number.isFinite(f.maxPull) && f.maxPull > 0 && f.mass !== undefined))) return null;
        const inv = recipC(sqrtC(add(mul(pt(body.line.dir[0]), pt(body.line.dir[0])), mul(pt(body.line.dir[1]), pt(body.line.dir[1])))));
        eta = { leg: t.joint, line: f.line ?? "a", link: body.b, ux: mul(pt(body.line.dir[0]), inv), uy: mul(pt(body.line.dir[1]), inv) };
      }
      signs.push({ back: couplings.length - k, sx: 3 * index.get(body.b)!, dir: [body.line.dir[0], body.line.dir[1]], want: f.carries === "pull" ? -1 : 1, ...(eta ? { eta } : {}) });
      continue;
    }
    if (!c.terms.some((t) => isLeg(t.joint)) && !c.taut) continue;
    // A rope holds only while taut: it must name a hanging body on a slide with a stop.
    const hang = ch.joints.find((j) => j.id === c.taut?.hangsOn);
    if (!hang || hang.kind !== "P" || (hang.stops?.min === undefined && hang.stops?.max === undefined)) return null;
  }
  const corners = new Map<string, P2[]>();
  for (const j of ch.joints) {
    if (!known(j.a) || !known(j.b) || j.a === j.b) return null;
    const pts: [string, P2][] = j.kind === "R" ? [[j.a, j.at.a], [j.b, j.at.b]] : j.kind === "P" || j.kind === "H" ? [[j.a, j.line.at], [j.b, j.point]] : [[j.b, j.point]];
    for (const [id, p] of pts) if (id !== ch.ground) corners.set(id, [...(corners.get(id) ?? []), p]);
    if ((j.kind === "P" || j.kind === "H") && !(Math.hypot(j.line.dir[0], j.line.dir[1]) > 0)) return null;
  }
  for (const l of ch.links) if (l.corners?.length && l.id !== ch.ground) corners.set(l.id, [...l.corners]);
  return { n, index, rDriver: !drives && driver.kind === "R", drives, corners, paths, screws, signs, tractions, hinges };
}

function equations(ch: CheckerChain, s: Shape, u: readonly CIv[], theta: CIv, ts?: readonly CIv[]): Dv[] {
  return system(ch, s, u, theta, ts).rows;
}

/** The loop equations, the joint values as functions of the unknowns, and the driver's row. With
 * several drivers, ts (when given) is each driver's own t in drivers order, in place of θ: a paving cell. */
function system(ch: CheckerChain, s: Shape, u: readonly CIv[], theta: CIv, ts?: readonly CIv[], cuts = false): { rows: Dv[]; values: Map<string, Dv>; driverRow: number; wraps: Map<string, readonly CIv[]>; betas: Map<string, readonly CIv[]>; clear: CIv[]; clash: CIv[]; far: CIv[] } {
  const n = s.n, zero = (): CIv[] => Array<CIv>(n).fill(Z0);
  const k0 = (x: CIv): Dv => ({ v: x, d: zero() });
  const dA = (a: Dv, b: Dv): Dv => ({ v: add(a.v, b.v), d: a.d.map((x, i) => add(x, b.d[i]!)) });
  const dS = (a: Dv, b: Dv): Dv => ({ v: sub(a.v, b.v), d: a.d.map((x, i) => sub(x, b.d[i]!)) });
  const dM = (a: Dv, b: Dv): Dv => ({ v: mul(a.v, b.v), d: a.d.map((x, i) => add(mul(a.v, b.d[i]!), mul(b.v, x))) });
  const dK = (a: Dv, c: number): Dv => ({ v: mul(pt(c), a.v), d: a.d.map((x) => mul(pt(c), x)) });
  const dKI = (a: Dv, c: CIv): Dv => ({ v: mul(c, a.v), d: a.d.map((x) => mul(c, x)) });
  const unit = (i: number): Dv => ({ v: u[i]!, d: Array.from({ length: n }, (_, k) => (k === i ? ONE : Z0)) });
  const makeFrame = (id: string) => {
    const k = s.index.get(id);
    if (k === undefined) return null;
    const phi = unit(3 * k + 2), sn = sinI(phi.v), cs = cosI(phi.v);
    return { x: unit(3 * k), y: unit(3 * k + 1), phi, c: { v: cs, d: phi.d.map((x) => mul(sub(Z0, sn), x)) }, s: { v: sn, d: phi.d.map((x) => mul(cs, x)) } };
  };
  // A link's frame is the same for every joint and leg that names it: build it once per call.
  const frames = new Map<string, ReturnType<typeof makeFrame>>();
  const frame = (id: string) => {
    let f = frames.get(id);
    if (f === undefined) { f = makeFrame(id); frames.set(id, f); }
    return f;
  };
  const rot = (f: NonNullable<ReturnType<typeof frame>>, p: P2): [Dv, Dv] =>
    [dS(dK(f.c, p[0]), dK(f.s, p[1])), dA(dK(f.s, p[0]), dK(f.c, p[1]))];
  const world = (id: string, p: P2): [Dv, Dv] => {
    const f = frame(id);
    if (!f) return [k0(pt(p[0])), k0(pt(p[1]))];
    const [rx, ry] = rot(f, p);
    return [dA(f.x, rx), dA(f.y, ry)];
  };
  const angle = (id: string) => frame(id)?.phi ?? k0(Z0);
  const worldD = (id: string, gx: Dv, gy: Dv): [Dv, Dv] => {
    const f = frame(id);
    if (!f) return [gx, gy];
    return [dA(f.x, dS(dM(f.c, gx), dM(f.s, gy))), dA(f.y, dA(dM(f.s, gx), dM(f.c, gy)))];
  };
  const out: Dv[] = [];
  const values = new Map<string, Dv>();
  let driverRow = -1;
  for (const j of ch.joints) {
    const rel = dS(angle(j.b), angle(j.a)), dv = s.drives?.get(j.id);
    // One driver: θ. Several: from + t·(to − from), radians for a hinge; θ is then t.
    const along = dv ? add(pt(dv.from), mul(ts ? ts[dv.k]! : theta, sub(pt(dv.to), pt(dv.from)))) : null;
    const goal: CIv | null = s.drives ? (along && dv!.r ? mul(along, RAD) : along) : j.id === ch.driver ? theta : null;
    const drives = goal !== null;
    if (j.kind === "C") {
      const { path, slot, e } = s.paths.get(j.id)!, sv = unit(slot), [px, py] = path.at(sv.v), [tx, ty] = path.tangent(sv.v);
      // Play e ∈ [lo, hi] along the normal (−t_y, t_x); the s-derivative scales by 1 − e·κ.
      // No play: the plain path (0 × an unbounded curvature hull would be NaN on a wide S).
      const banded = e[0] !== 0 || e[1] !== 0, f = banded ? sub(pt(1), mul(e, path.curvature(sv.v))) : pt(1);
      const gx = banded ? sub(px, mul(e, ty)) : px, gy = banded ? add(py, mul(e, tx)) : py, fx = mul(tx, f), fy = mul(ty, f);
      const [ax, ay] = worldD(j.a, { v: gx, d: sv.d.map((x) => mul(x, fx)) }, { v: gy, d: sv.d.map((x) => mul(x, fy)) }), [bx, by] = world(j.b, j.point);
      out.push(dS(ax, bx), dS(ay, by));
      if (drives) { driverRow = out.length; out.push(dS(sv, k0(goal!))); }
      values.set(j.id, sv);
      continue;
    }
    if (j.kind === "R") {
      const [ax, ay] = world(j.a, j.at.a), [bx, by] = world(j.b, j.at.b);
      out.push(dS(ax, bx), dS(ay, by));
      if (drives) { driverRow = out.length; out.push(dS(rel, k0(goal!))); }
      values.set(j.id, { v: mul(DEG, rel.v), d: rel.d.map((x) => mul(DEG, x)) });
      continue;
    }
    const len = Math.hypot(j.line.dir[0], j.line.dir[1]), d: P2 = [j.line.dir[0] / len, j.line.dir[1] / len];
    const fa = frame(j.a);
    const [dx, dy] = fa ? rot(fa, d) : [k0(pt(d[0])), k0(pt(d[1]))];
    const [qx, qy] = world(j.a, j.line.at), [px, py] = world(j.b, j.point);
    const vx = dS(px, qx), vy = dS(py, qy);
    out.push(dS(dM(dx, vy), dM(dy, vx)));
    out.push(dS(rel, k0(mul(pt(j.angleDeg ?? 0), RAD))));
    const travel = dA(dM(dx, vx), dM(dy, vy));
    if (j.kind === "H") {
      // 360·(travel − e) − lead·ψ: the declared lead and lash, restated.
      const { slot, lead, lash } = s.screws.get(j.id)!, psi = unit(slot);
      out.push(dS(dS(dK(travel, 360), dKI(psi, lead)), k0(mul(pt(360), lash))));
      if (drives) { driverRow = out.length; out.push(dS(psi, k0(goal!))); }
      values.set(j.id, psi);
      continue;
    }
    if (drives) { driverRow = out.length; out.push(dS(travel, k0(goal!))); }
    values.set(j.id, travel);
  }
  const sqrtD = (a: Dv): Dv => { const v = sqrtC(a.v), h = mul(pt(0.5), recipC(v)); return { v, d: a.d.map((x) => mul(h, x)) }; };
  const recipD = (a: Dv): Dv => { const v = recipC(a.v), k = sub(Z0, mul(v, v)); return { v, d: a.d.map((x) => mul(k, x)) }; };
  const atanD = (a: Dv): Dv => { const k = recipC(add(pt(1), mul(a.v, a.v))); return { v: atanC(a.v), d: a.d.map((x) => mul(k, x)) }; };
  const wraps = new Map<string, readonly CIv[]>(), betas = new Map<string, CIv[]>(), clear: CIv[] = [];
  for (const l of ch.legs ?? []) {
    if (Array.isArray(l.over)) {
      // Sheaves in a row: see the header. Kept: every T², each denominator and each wrap.
      const nodes = [{ C: world(l.a, l.at), r: Z0, sg: 0 }, ...listOf(l.over).map((o) => ({ C: world(o.link, o.center), r: ivOf(o.radius), sg: o.turn === "ccw" ? 1 : -1 })), { C: world(l.b, l.to), r: Z0, sg: 0 }];
      const runs: { x: Dv; y: Dv; d: Dv; T: Dv; e: CIv }[] = [], keep: CIv[] = [];
      let len = k0(Z0);
      for (let k = 0; k + 1 < nodes.length; k++) {
        const P = nodes[k]!, Q = nodes[k + 1]!, x = dS(Q.C[0], P.C[0]), y = dS(Q.C[1], P.C[1]), d2 = dA(dM(x, x), dM(y, y));
        const e = sub(mul(pt(P.sg), P.r), mul(pt(Q.sg), Q.r)), T2 = dS(d2, k0(mul(e, e)));
        keep.push(T2.v);
        const T = sqrtD(T2);
        runs.push({ x, y, d: sqrtD(d2), T, e });
        len = dA(len, T);
      }
      for (let i = 1; i + 1 < nodes.length; i++) {
        const { r, sg } = nodes[i]!, a = runs[i - 1]!, b = runs[i]!;
        // σ·cross and (−a)·b = −dot: where they lie within 90° and σ·cross keeps its sign, γ = 2·atan(σ·cross/(|a||b| − dot)) (+2π if < 0).
        const sc = dK(dS(dM(a.y, b.x), dM(a.x, b.y)), sg), dot = dA(dM(a.x, b.x), dM(a.y, b.y)), ab = dM(a.d, b.d);
        const near = dot.v[1] < 0 && (sc.v[0] > 0 || sc.v[1] < 0), den = near ? dS(ab, dot) : dA(ab, dot);
        const dIn = dS(a.d, k0(mul(pt(sg), a.e))), dOut = dA(b.d, k0(mul(pt(sg), b.e)));
        const gamma = near ? dA(k0(sc.v[1] < 0 ? mul(pt(2), PIC) : Z0), dK(atanD(dM(sc, recipD(den))), 2)) : dA(k0(PIC), dK(atanD(dM(dK(sc, -1), recipD(den))), 2));
        const beta = dS(dS(gamma, dK(atanD(dM(a.T, recipD(dIn))), 2)), dK(atanD(dM(b.T, recipD(dOut))), 2));
        keep.push(den.v, dIn.v, dOut.v, beta.v);
        betas.set(l.id, [...(betas.get(l.id) ?? []), beta.v]);
        len = dA(len, dKI(beta, r));
      }
      values.set(l.id, len);
      wraps.set(l.id, keep);
      // Every run against every sheave of the list but its own two ends.
      for (let k = 0; cuts && k < runs.length; k++) {
        const { x, y, T, e } = runs[k]!, P = nodes[k]!, inv = recipC(add(mul(x.v, x.v), mul(y.v, y.v)));
        for (let j = 1; j + 1 < nodes.length; j++) {
          if (j === k || j === k + 1) continue;
          const gx = sub(nodes[j]!.C[0].v, P.C[0].v), gy = sub(nodes[j]!.C[1].v, P.C[1].v);
          const dot = add(mul(gx, x.v), mul(gy, y.v)), cr = sub(mul(x.v, gy), mul(y.v, gx));
          const along = mul(add(mul(T.v, dot), mul(e, cr)), inv), across = add(mul(sub(mul(T.v, cr), mul(e, dot)), inv), mul(pt(P.sg), P.r));
          const past = Math.max(0, -along[1], along[0] - T.v[1]), rj = nodes[j]!.r, sq = (a: CIv): CIv => (a[0] > 0 || a[1] < 0 ? mul(a, a) : [0, mul(a, a)[1]]);
          clear.push(sub(add(sq(across), mul(pt(past), pt(past))), mul(rj, rj)));
        }
      }
      continue;
    }
    if (l.over) {
      // Two tangents and the arc between: see the header. Kept: tA², tB², the γ denominator and β.
      const o = l.over as CSheave, [Ax, Ay] = world(l.a, l.at), [Bx, By] = world(l.b, l.to), [Cx, Cy] = world(o.link, o.center);
      const r = ivOf(o.radius), sg = o.turn === "ccw" ? 1 : -1;
      const ax = dS(Ax, Cx), ay = dS(Ay, Cy), bx = dS(Bx, Cx), by = dS(By, Cy);
      const a2 = dA(dM(ax, ax), dM(ay, ay)), b2 = dA(dM(bx, bx), dM(by, by)), r2 = k0(mul(r, r));
      const ta2 = dS(a2, r2), tb2 = dS(b2, r2), tA = sqrtD(ta2), tB = sqrtD(tb2), ri = recipC(r);
      const den = dS(dM(sqrtD(a2), sqrtD(b2)), dA(dM(ax, bx), dM(ay, by)));
      const gamma = dA(k0(PIC), dK(atanD(dM(dK(dS(dM(ax, by), dM(ay, bx)), -sg), recipD(den))), 2));
      const beta = dS(dS(gamma, atanD(dKI(tA, ri))), atanD(dKI(tB, ri)));
      values.set(l.id, dA(dA(tA, tB), dKI(beta, r)));
      wraps.set(l.id, [ta2.v, tb2.v, den.v, beta.v]);
      betas.set(l.id, [beta.v]);
      continue;
    }
    const [ax, ay] = world(l.a, l.at), [bx, by] = world(l.b, l.to);
    const dx = dS(bx, ax), dy = dS(by, ay), sq = dA(dM(dx, dx), dM(dy, dy));
    const len = sqrtC(sq.v), half = mul(pt(0.5), recipC(len));
    values.set(l.id, { v: len, d: sq.d.map((x) => mul(half, x)) });
  }
  // Across the chain (cuts only): sheave discs pairwise, and each leg's runs against the other legs' sheaves.
  const clash: CIv[] = [], far: CIv[] = [];
  const axle = (a: CSheave, b: CSheave) => a.link === b.link && a.center[0] === b.center[0] && a.center[1] === b.center[1];
  const every: { o: CSheave; C: [CIv, CIv]; r: CIv }[] = [];
  for (const l of cuts ? ch.legs ?? [] : []) for (const o of listOf(l.over)) if (!every.some((q) => axle(q.o, o))) {
    const [x, y] = world(o.link, o.center);
    every.push({ o, C: [x.v, y.v], r: ivOf(o.radius) });
  }
  const sq = (a: CIv): CIv => (a[0] > 0 || a[1] < 0 ? mul(a, a) : [0, mul(a, a)[1]]);
  for (let i = 0; i < every.length; i++) for (let j = i + 1; j < every.length; j++) {
    const p = every[i]!, q = every[j]!, rr = add(p.r, q.r);
    clash.push(sub(add(sq(sub(q.C[0], p.C[0])), sq(sub(q.C[1], p.C[1]))), mul(rr, rr)));
  }
  for (const l of every.length ? ch.legs ?? [] : []) {
    const own = listOf(l.over), rest = every.filter((q) => !own.some((o) => axle(o, q.o)));
    const at = (id: string, p: P2): [CIv, CIv] => { const [x, y] = world(id, p); return [x.v, y.v]; };
    const nodes = [{ link: l.a, p: l.at, C: at(l.a, l.at), r: Z0, sg: 0 }, ...own.map((o) => ({ link: o.link, p: o.center, C: at(o.link, o.center), r: ivOf(o.radius), sg: o.turn === "ccw" ? 1 : -1 })),
      { link: l.b, p: l.to, C: at(l.b, l.to), r: Z0, sg: 0 }];
    for (let k = 0; rest.length && k + 1 < nodes.length; k++) {
      const P = nodes[k]!, Q = nodes[k + 1]!, x = sub(Q.C[0], P.C[0]), y = sub(Q.C[1], P.C[1]), d2 = add(mul(x, x), mul(y, y));
      const e = sub(mul(pt(P.sg), P.r), mul(pt(Q.sg), Q.r)), T = sqrtC(sub(d2, mul(e, e))), inv = recipC(d2);
      const becket = (n: typeof P, q: (typeof rest)[number]) => n.sg === 0 && q.o.link === n.link && Math.hypot(n.p[0] - q.o.center[0], n.p[1] - q.o.center[1]) <= q.r[1];
      for (const q of rest) {
        if (becket(P, q) || becket(Q, q)) continue;
        const gx = sub(q.C[0], P.C[0]), gy = sub(q.C[1], P.C[1]), dot = add(mul(gx, x), mul(gy, y)), cr = sub(mul(x, gy), mul(y, gx));
        const along = mul(add(mul(T, dot), mul(e, cr)), inv), across = add(mul(sub(mul(T, cr), mul(e, dot)), inv), mul(pt(P.sg), P.r));
        const past = Math.max(0, -along[1], along[0] - T[1]);
        far.push(sub(add(sq(across), mul(pt(past), pt(past))), mul(q.r, q.r)));
      }
    }
  }
  for (const c of ch.couplings ?? []) {
    const off = ivOf(c.offset ?? 0);
    let row = k0([-off[1], -off[0]]);
    for (const t of c.terms) {
      const v = values.get(t.joint)!, m = t.drum ? drumFrom(t.drum) : null;
      if (!m) { row = dA(row, dKI(v, ivOf(t.ratio))); continue; }
      const per = recipC(pt(360)), w = woundOn(m, add(m.w, mul(v.v, per))), k = mul(w.slope, per);
      row = dA(row, dKI({ v: w.len, d: v.d.map((x) => mul(x, k)) }, ivOf(t.ratio)));
    }
    out.push(row);
  }
  // Several driver rows: no one row is the driver's, so no rate (chainRateOver declines).
  return { rows: out, values, driverRow: s.drives ? -1 : driverRow, wraps, betas, clear, clash, far };
}

function invert(A: readonly (readonly number[])[]): number[][] | null {
  const n = A.length, M = A.map((r, i) => [...r, ...Array.from({ length: n }, (_, k) => (k === i ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r]![c]!) > Math.abs(M[p]![c]!)) p = r;
    if (!(Math.abs(M[p]![c]!) > 1e-300)) return null;
    [M[c], M[p]] = [M[p]!, M[c]!];
    const piv = M[c]![c]!;
    for (let k = 0; k < 2 * n; k++) M[c]![k]! /= piv;
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r]![c]!;
      for (let k = 0; k < 2 * n; k++) M[r]![k]! -= f * M[c]![k]!;
    }
  }
  const Y = M.map((r) => r.slice(n));
  return Y.every((r) => r.every(Number.isFinite)) ? Y : null;
}

/**
 * K(X) over Θ with m = mid X and Y = J(m)⁻¹; null if Y is unusable. A paving cell: over ts.
 * θ (or ts) enters the rows only as a target subtracted as a constant, whose gradient in u is
 * zero, so J(m) is the same at any θ: one evaluation at (m, Θ) gives both F(m, Θ) and J(m).
 */
function krawczyk(ch: CheckerChain, s: Shape, X: readonly CIv[], theta: CIv, ts?: readonly CIv[]): CIv[] | null {
  const m = X.map(midOf);
  const atMid = equations(ch, s, m.map(pt), theta, ts);
  const Y = invert(atMid.map((e) => e.d.map(midOf)));
  if (!Y) return null;
  const Fm = atMid.map((e) => e.v);
  const JX = equations(ch, s, X, theta, ts).map((e) => e.d);
  const delta = X.map((x, j) => sub(x, pt(m[j]!)));
  return X.map((_, i) => {
    const yi = Y[i]!;
    let acc = pt(m[i]!);
    for (let k = 0; k < s.n; k++) acc = sub(acc, mul(pt(yi[k]!), Fm[k]!));
    for (let j = 0; j < s.n; j++) {
      let c = i === j ? ONE : Z0;
      for (let k = 0; k < s.n; k++) c = sub(c, mul(pt(yi[k]!), JX[k]![j]!));
      acc = add(acc, mul(c, delta[j]!));
    }
    return acc;
  });
}

function contract(ch: CheckerChain, s: Shape, X: readonly CIv[], theta: CIv, steps: number, ts?: readonly CIv[]): CIv[] {
  let z = [...X];
  for (let i = 0; i < steps; i++) {
    const K = krawczyk(ch, s, z, theta, ts);
    if (!K) break;
    const next = z.map((x, k) => meet(K[k]!, x));
    // Empty or broken (NaN) stays so under further meets: stop, the callers reject it.
    if (!next.every(finiteIv)) return next;
    // A pass that changes nothing would repeat itself exactly.
    if (next.every((x, k) => Object.is(x[0], z[k]![0]) && Object.is(x[1], z[k]![1]))) break;
    z = next;
  }
  return z;
}

function jointValues(ch: CheckerChain, s: Shape, z: readonly CIv[]): Map<string, CIv> {
  const pose = (id: string) => {
    const k = s.index.get(id);
    return k === undefined ? { x: Z0, y: Z0, phi: Z0 } : { x: z[3 * k]!, y: z[3 * k + 1]!, phi: z[3 * k + 2]! };
  };
  const w = (p: ReturnType<typeof pose>, q: P2): [CIv, CIv] => {
    const c = cosI(p.phi), sn = sinI(p.phi);
    return [add(p.x, sub(mul(c, pt(q[0])), mul(sn, pt(q[1])))), add(p.y, add(mul(sn, pt(q[0])), mul(c, pt(q[1]))))];
  };
  const out = new Map<string, CIv>();
  for (const j of ch.joints) {
    const a = pose(j.a), b = pose(j.b);
    if (j.kind === "C") { out.set(j.id, z[s.paths.get(j.id)!.slot]!); continue; }
    if (j.kind === "H") { out.set(j.id, z[s.screws.get(j.id)!.slot]!); continue; }
    if (j.kind === "R") { out.set(j.id, mul(sub(b.phi, a.phi), DEG)); continue; }
    const len = Math.hypot(j.line.dir[0], j.line.dir[1]), d: P2 = [j.line.dir[0] / len, j.line.dir[1] / len];
    const c = cosI(a.phi), sn = sinI(a.phi);
    const dx = sub(mul(c, pt(d[0])), mul(sn, pt(d[1]))), dy = add(mul(sn, pt(d[0])), mul(c, pt(d[1])));
    const [px, py] = w(b, j.point), [qx, qy] = w(a, j.line.at);
    out.set(j.id, add(mul(dx, sub(px, qx)), mul(dy, sub(py, qy))));
  }
  return out;
}

function poseBoxesHold(s: Shape, z: readonly CIv[], seg: Pick<CheckerSegment, "u" | "poses">): boolean {
  for (const [id, k] of s.index) {
    const extra = poseSlack(s, seg.u, Math.max(0, ...(s.corners.get(id) ?? [[0, 0] as P2]).map((q) => Math.hypot(q[0], q[1]))));
    const stored = seg.poses[id]?.box;
    if (!stored) return false;
    const x = z[3 * k]!, y = z[3 * k + 1]!, phi = z[3 * k + 2]!, c = cosI(phi), sn = sinI(phi);
    for (const q of s.corners.get(id) ?? [[0, 0] as P2]) {
      const wx = add(x, sub(mul(c, pt(q[0])), mul(sn, pt(q[1]))));
      const wy = add(y, add(mul(sn, pt(q[0])), mul(c, pt(q[1]))));
      if (!heldBy(wx, stored.x, extra) || !heldBy(wy, stored.y, extra)) return false;
    }
  }
  return true;
}

/** cos(pressure angle) = |t × d| ≥ cos(max) over the box: t the path's world tangent, d b's sliding direction. */
function pressureHolds(s: Shape, z: readonly CIv[], j: Extract<CheckerChain["joints"][number], { kind: "C" }>, path: CPath, v: CIv): boolean {
  const phi = (id: string): CIv => { const k = s.index.get(id); return k === undefined ? Z0 : z[3 * k + 2]!; };
  const [tx, ty] = path.tangent(v), fa = phi(j.a), fb = phi(j.b), ca = cosI(fa), sa = sinI(fa), cb = cosI(fb), sb = sinI(fb);
  const len = Math.hypot(j.pressure!.along[0], j.pressure!.along[1]), ax = pt(j.pressure!.along[0] / len), ay = pt(j.pressure!.along[1] / len);
  const wtx = sub(mul(ca, tx), mul(sa, ty)), wty = add(mul(sa, tx), mul(ca, ty));
  const wdx = sub(mul(cb, ax), mul(sb, ay)), wdy = add(mul(sb, ax), mul(cb, ay));
  const cross = sub(mul(wtx, wdy), mul(wty, wdx)), least = cross[0] > 0 ? cross[0] : cross[1] < 0 ? -cross[1] : 0;
  return least >= Math.cos(j.pressure!.maxDeg * Math.PI / 180) * (1 + 1e-12);
}

/** A hold the checker can read: the follower on an undriven ground R or P carrying nothing else, no play, a spring or weight. */
function holdFine(ch: CheckerChain, j: Extract<CheckerChain["joints"][number], { kind: "C" }>): boolean {
  const h = j.hold, on = ch.joints.find((x) => x.id === h?.on);
  const fin = (p: unknown) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  if (!h || (h.cam !== "left" && h.cam !== "right") || !on || (on.kind !== "R" && on.kind !== "P") || on.a !== ch.ground || on.b !== j.b || on.id === ch.driver || (ch.drivers ?? []).some((d) => d.joint === on.id)) return false;
  if (!ch.joints.every((x) => x === j || x === on || (x.a !== j.b && x.b !== j.b))) return false;
  if ((ch.couplings ?? []).some((c) => c.terms.some((t) => t.joint === on.id || t.joint === j.id))) return false;
  if ((ch.legs ?? []).some((l) => l.a === j.b || l.b === j.b || listOf(l.over).some((o) => o.link === j.b))) return false;
  if (j.play !== undefined && !(j.play === 0 || (Array.isArray(j.play) && j.play[0] === 0 && j.play[1] === 0))) return false;
  const sp = h.spring, w = h.weight;
  if (!sp && !w) return false;
  if (sp && !(ratioFine(sp.rate, false) && ratioFine(sp.preload, false) && (sp.from === undefined || Number.isFinite(sp.from)) && fin(sp.at) && fin(sp.dir) && Math.hypot(sp.dir[0], sp.dir[1]) > 0)) return false;
  if (w && !(ratioFine(w.mass, false) && ivOf(w.mass)[0] > 0 && fin(w.centre) && typeof h.g === "number" && Number.isFinite(h.g) && h.g > 0)) return false;
  const sd = h.speed;
  if (!sd) return typeof h.maxSpeed === "number" && Number.isFinite(h.maxSpeed) && h.maxSpeed > 0;
  const drv = ch.joints.find((x) => x.id === ch.driver), m = sd.mass ?? w?.mass;
  return on.kind === "P" && ch.drivers === undefined && drv?.kind === "R" && drv.a === ch.ground && drv.b === j.a && ratioFine(sd.omega, false)
    && (sd.alpha === undefined || ratioFine(sd.alpha, false)) && m !== undefined && ratioFine(m, false) && ivOf(m)[0] > 0;
}
/** Over z the cam pushes the roller: N·(n·w(r)) = −Q with Q and n·w(r) of strictly opposite signs, else "closure"; with a
 * speed, N·(n·w(r)) = m·q̈ − Q likewise, else "jump" (see chain.ts, CamHold and camJump). */
function holdFault(ch: CheckerChain, s: Shape, z: readonly CIv[], j: Extract<CheckerChain["joints"][number], { kind: "C" }>, path: CPath, v: CIv, q: CIv): ChainFault | null {
  const h = j.hold!, on = ch.joints.find((x) => x.id === h.on)!;
  const phi = (id: string): CIv => { const k = s.index.get(id); return k === undefined ? Z0 : z[3 * k + 2]!; };
  const world = (id: string, p: P2): [CIv, CIv] => {
    const k = s.index.get(id);
    if (k === undefined) return [pt(p[0]), pt(p[1])];
    const c = cosI(z[3 * k + 2]!), sn = sinI(z[3 * k + 2]!);
    return [add(z[3 * k]!, sub(mul(c, pt(p[0])), mul(sn, pt(p[1])))), add(z[3 * k + 1]!, add(mul(sn, pt(p[0])), mul(c, pt(p[1]))))];
  };
  const unit = (d: P2): [CIv, CIv] => { const inv = recipC(sqrtC(add(mul(pt(d[0]), pt(d[0])), mul(pt(d[1]), pt(d[1]))))); return [mul(pt(d[0]), inv), mul(pt(d[1]), inv)]; };
  const w = (p: [CIv, CIv]): [CIv, CIv] => (on.kind === "P" ? unit(on.line.dir) : on.kind === "R" ? [sub(pt(on.at.a[1]), p[1]), sub(p[0], pt(on.at.a[0]))] : [Z0, Z0]);
  const [tx, ty] = path.tangent(v), ca = cosI(phi(j.a)), sa = sinI(phi(j.a));
  const wx = sub(mul(ca, tx), mul(sa, ty)), wy = add(mul(sa, tx), mul(ca, ty));
  // The normal away from the cam's solid: right of the path when the cam is on its left.
  const n: [CIv, CIv] = h.cam === "left" ? [wy, sub(Z0, wx)] : [sub(Z0, wy), wx];
  const wr = w(world(j.b, j.point)), D = add(mul(n[0], wr[0]), mul(n[1], wr[1]));
  let Q: CIv = Z0;
  if (h.spring) {
    const sp = h.spring, [dx, dy] = unit(sp.dir), cb = cosI(phi(j.b)), sb = sinI(phi(j.b));
    const sx = sub(mul(cb, dx), mul(sb, dy)), sy = add(mul(sb, dx), mul(cb, dy)), wa = w(world(j.b, sp.at));
    Q = add(Q, mul(add(ivOf(sp.preload), mul(ivOf(sp.rate), sub(q, pt(sp.from ?? 0)))), add(mul(sx, wa[0]), mul(sy, wa[1]))));
  }
  if (h.weight) Q = sub(Q, mul(mul(ivOf(h.weight.mass), pt(h.g!)), w(world(j.b, h.weight.centre))[1]));
  const push = (X: CIv) => (X[1] < 0 && D[0] > 0) || (X[0] > 0 && D[1] < 0);
  if (!push(Q)) return "closure";
  if (!h.speed || on.kind !== "P") return null;
  // With inertia: N·D = m·q̈ − Q, q̈ = q″ω² + q′α, q′ and q″ from the cam's geometry (chain.ts, camJump).
  const drv = ch.joints.find((x) => x.id === ch.driver)!;
  if (drv.kind !== "R") return "jump";
  const [gx, gy] = path.at(v), kap = path.curvature(v), th = phi(j.a), c = cosI(th), sn = sinI(th);
  const rx = sub(gx, pt(drv.at.b[0])), ry = sub(gy, pt(drv.at.b[1])), [dx, dy] = unit(on.line.dir);
  const ex = add(mul(c, dx), mul(sn, dy)), ey = sub(mul(c, dy), mul(sn, dx)), nx = sub(Z0, ty), ny = tx;
  const ine = recipC(add(mul(nx, ex), mul(ny, ey)));
  const q1 = mul(sub(mul(ny, rx), mul(nx, ry)), ine);
  const s1 = add(sub(mul(tx, ry), mul(ty, rx)), mul(add(mul(tx, ex), mul(ty, ey)), q1));
  const q2 = mul(add(add(mul(kap, mul(s1, s1)), s1), mul(sub(mul(ny, ex), mul(nx, ey)), q1)), ine);
  const om = mul(ivOf(h.speed.omega), RAD), al = mul(ivOf(h.speed.alpha ?? 0), RAD);
  const acc = add(mul(q2, mul(om, om)), mul(q1, al));
  return push(sub(Q, mul(ivOf(h.speed.mass ?? h.weight!.mass), acc))) ? null : "jump";
}

/**
 * Steps 1 and 2 for one box (a segment's, or a paving cell's over ts): Krawczyk with the checker's own
 * m and Y, its own contracted enclosure z inside the stored u, the joint values, stops and link boxes.
 * Returns z, or the fault.
 */
function proveBox(ch: CheckerChain, s: Shape, seg: Pick<CheckerSegment, "u" | "poses" | "joints" | "box">, theta: CIv, ts?: readonly CIv[]): ChainFault | CIv[] {
  const K = krawczyk(ch, s, seg.box, theta, ts);
  if (!K || !K.every((k, i) => inside(k, seg.box[i]!))) return "krawczyk";
  // More passes than the solver's three, so the checker's own z is at least as tight as what it stored.
  const z = contract(ch, s, K.map((k, i) => meet(k, seg.box[i]!)), theta, 8, ts);
  if (!z.every((x, i) => held(x, seg.u[i]!))) return "enclosure";
  const values = jointValues(ch, s, z);
  for (const [id, v] of values) {
    const stored = seg.joints[id], j = ch.joints.find((x) => x.id === id)!;
    const extra = j.kind === "P" ? poseSlack(s, seg.u, Math.hypot(...j.point) + Math.hypot(...j.line.at)) : 0;
    if (!stored || !heldBy(v, stored, extra)) return "joint";
    if (j.kind === "C") {
      const { path } = s.paths.get(j.id)!;
      if (!j.closed && !(v[0] >= 0 && v[1] <= path.total[0])) return "track";
      if (j.pressure && !pressureHolds(s, z, j, path, v)) return "pressure";
      const hold = j.closure === "force" ? holdFault(ch, s, z, j, path, v, values.get(j.hold!.on)!) : null;
      if (hold) return hold;
    }
    if ((j.stops?.min !== undefined && !(v[0] >= j.stops.min)) || (j.stops?.max !== undefined && !(v[1] <= j.stops.max))) return "stop";
  }
  if (!poseBoxesHold(s, z, seg)) return "pose";
  const rope = ropeFault(ch, s, z, theta, ts);
  return rope ?? z;
}

/** Over z: every sheave leg wraps its sheave, and every stated force sign holds. */
function ropeFault(ch: CheckerChain, s: Shape, z: readonly CIv[], theta: CIv, ts?: readonly CIv[]): ChainFault | null {
  const drums = (ch.couplings ?? []).flatMap((c) => c.terms.filter((t) => t.drum));
  if (!(ch.legs ?? []).some((l) => l.over) && !s.signs.length && !s.hinges.length && !s.tractions.length && !drums.length) return null;
  const sys = system(ch, s, z, theta, ts, true);
  for (const t of drums) {
    const m = drumFrom(t.drum)!, n = add(m.w, mul(sys.values.get(t.joint)!.v, recipC(pt(360))));
    if (!(n[0] >= 0 && n[1] <= mul(pt(m.layers), pt(m.N[0]))[0])) return "drum";
  }
  for (const w of sys.wraps.values()) if (!w.every((x) => x[0] > 0)) return "wrap";
  if (!sys.clear.every((x) => x[0] > 0)) return "cross";
  if (!sys.clash.every((x) => x[0] > 0)) return "clash";
  if (!sys.far.every((x) => x[0] > 0)) return "cross";
  // [p, 1/p], p the product of the least η over list[from..to).
  const share = (list: readonly CSheave[], from: number, to: number): CIv => {
    let p: CIv = pt(1);
    for (let i = from; i < to; i++) if (list[i]!.efficiency !== undefined) p = mul(p, pt(ivOf(list[i]!.efficiency!)[0]));
    return [p[0], recipC(p)[1]];
  };
  const at = (id: string, p: P2): [CIv, CIv] => {
    const k = s.index.get(id);
    if (k === undefined) return [pt(p[0]), pt(p[1])];
    const cs = cosI(z[3 * k + 2]!), sn = sinI(z[3 * k + 2]!);
    return [add(z[3 * k]!, sub(mul(cs, pt(p[0])), mul(sn, pt(p[1])))), add(z[3 * k + 1]!, add(mul(sn, pt(p[0])), mul(cs, pt(p[1]))))];
  };
  for (const q of s.signs) {
    if (q.eta) {
      const e = q.eta, leg = (ch.legs ?? []).find((l) => l.id === e.leg)!, list = listOf(leg.over), m = list.length;
      const nodes = [{ link: leg.a, C: at(leg.a, leg.at), r: Z0, sg: 0 }, ...list.map((o) => ({ link: o.link, C: at(o.link, o.center), r: ivOf(o.radius), sg: o.turn === "ccw" ? 1 : -1 })), { link: leg.b, C: at(leg.b, leg.to), r: Z0, sg: 0 }];
      let S: CIv = Z0;
      for (let k = 0; k <= m; k++) {
        const P = nodes[k]!, Q = nodes[k + 1]!, side = (P.link === e.link ? 1 : 0) - (Q.link === e.link ? 1 : 0);
        if (!side) continue;
        const x = sub(Q.C[0], P.C[0]), y = sub(Q.C[1], P.C[1]), d2 = add(mul(x, x), mul(y, y)), ee = sub(mul(pt(P.sg), P.r), mul(pt(Q.sg), Q.r));
        const T = sqrtC(sub(d2, mul(ee, ee))), inv = recipC(d2), ux0 = mul(sub(mul(T, x), mul(ee, y)), inv), uy0 = mul(add(mul(T, y), mul(ee, x)), inv);
        // |u| = 1: a component of one sign is also ±√(1 − other²).
        const unit = (a: CIv, b: CIv): CIv => {
          if (!(a[0] > 0 || a[1] < 0)) return a;
          const r = sqrtC(sub(pt(1), b[0] > 0 || b[1] < 0 ? mul(b, b) : [0, mul(b, b)[1]]));
          return a[0] > 0 ? [Math.max(a[0], r[0]), Math.min(a[1], r[1])] : [Math.max(a[0], -r[1]), Math.min(a[1], -r[0])];
        };
        const ux = unit(ux0, uy0), uy = unit(uy0, ux0);
        S = add(S, mul(mul(pt(side), add(mul(ux, e.ux), mul(uy, e.uy))), e.line === "a" ? share(list, 0, k) : share(list, k, m)));
      }
      const G = mul(S, pt(Math.sign(q.dir[1])));
      if (!(q.want < 0 ? G[0] > 0 : G[1] < 0)) return "sign";
      continue;
    }
    const row = sys.rows[sys.rows.length - q.back]!;
    const G = mul(add(mul(row.d[q.sx]!, pt(q.dir[0])), mul(row.d[q.sx + 1]!, pt(q.dir[1]))), pt(Math.sign(q.dir[1])));
    if (!(q.want < 0 ? G[1] < 0 : G[0] > 0)) return "sign";
  }
  for (const q of s.hinges) {
    const row = sys.rows[sys.rows.length - q.back]!, x = z[q.sx]!, y = z[q.sx + 1]!, cs = cosI(z[q.sx + 2]!), sn = sinI(z[q.sx + 2]!);
    const G = add(add(mul(row.d[q.sx]!, sub(pt(q.H[1]), y)), mul(row.d[q.sx + 1]!, sub(x, pt(q.H[0])))), row.d[q.sx + 2]!);
    const M = add(sub(add(x, sub(mul(cs, pt(q.c[0])), mul(sn, pt(q.c[1])))), pt(q.H[0])), [-q.B, q.B]);
    if (!(q.want < 0 ? (M[0] > 0 && G[1] < 0) || (M[1] < 0 && G[0] > 0) : (M[0] > 0 && G[0] > 0) || (M[1] < 0 && G[1] < 0))) return "sign";
  }
  for (const q of s.tractions) {
    const L = sys.values.get(q.leg)!, beta = sys.betas.get(q.leg)![q.sheave]!;
    const T = q.ends.map((e) => mul(sub(Z0, mul(e.m, add(e.uy, [-q.A, q.A]))), recipC(add(mul(L.d[e.sx]!, e.ux), mul(L.d[e.sx + 1]!, e.uy)))));
    const [Ta0, Tb0] = T as [CIv, CIv];
    if (!(Ta0[0] > 0 && Tb0[0] > 0)) return "sign";
    const list = listOf((ch.legs ?? []).find((l) => l.id === q.leg)!.over), lossy = list.some((o) => o.efficiency !== undefined);
    const Ta = lossy ? mul(Ta0, share(list, 0, q.sheave)) : Ta0, Tb = lossy ? mul(Tb0, share(list, q.sheave + 1, list.length)) : Tb0;
    const E = expC(mul(q.mu, beta));
    if (!(mul(E, mul(Tb, recipC(Ta)))[0] >= 1 && mul(E, mul(Ta, recipC(Tb)))[0] >= 1)) return "traction";
  }
  return null;
}

function checkSegment(ch: CheckerChain, s: Shape, seg: CheckerSegment): ChainFault | CIv[] {
  const lo = Math.min(seg.from, seg.to), hi = Math.max(seg.from, seg.to);
  const toSolver = (a: number, b: number): CIv => (s.rDriver ? mul([a, b], RAD) : [a, b]);
  const theta = toSolver(lo, hi);
  const z = proveBox(ch, s, seg, theta);
  if (typeof z === "string") return z;
  // The stored end root is what the next segment joins on and what a consumer reads as
  // the pose at `to`: the checker's own end root must lie inside it.
  const te = toSolver(seg.to, seg.to);
  let end = contract(ch, s, seg.box, te, 40);
  if (end.every((x, i) => held(x, seg.end[i]!))) return end;
  // Near a fold, shrinking from the whole box converges too slowly to reach a thin stored end.
  // So also prove the stored end directly: grown by its own width (at least SLACK) and kept in the
  // box, if Krawczyk maps it into its interior the root at `to` is in it, and it is the branch root
  // (unique in the box). Both results hold that root, so their intersection does.
  const g = seg.end.map((e, i) => {
    const w = Math.max(e[1] - e[0], SLACK * Math.max(1, Math.abs(e[0]), Math.abs(e[1])));
    return meet([e[0] - w, e[1] + w], seg.box[i]!);
  });
  const Kg = g.every((x) => x[0] <= x[1]) ? krawczyk(ch, s, g, te) : null;
  if (Kg && Kg.every((k, i) => inside(k, g[i]!))) {
    const viaEnd = contract(ch, s, Kg.map((k, i) => meet(k, g[i]!)), te, 40);
    end = end.map((x, i) => meet(x, viaEnd[i]!));
  }
  return end.every((x, i) => held(x, seg.end[i]!)) ? end : "end";
}

const finiteIv = (x: unknown): x is CIv => Array.isArray(x) && x.length === 2 && x.every(Number.isFinite) && x[0] <= x[1];

/** Re-verify a chain proof: one unbinding branch from `from` toward `to`, within its stops. */
export function checkChainWitness(ch: CheckerChain, run: { readonly from: number; readonly to: number }, segments: readonly CheckerSegment[]): ChainVerdict {
  const s = shape(ch);
  if (!s || !Number.isFinite(run.from) || !Number.isFinite(run.to)) return { ok: false, segment: -1, reason: "bad-input" };
  // Several drivers: t runs on the declared path, which ends at 0 and 1.
  if (s.drives && !(run.from >= 0 && run.from <= 1 && run.to >= 0 && run.to <= 1)) return { ok: false, segment: -1, reason: "bad-input" };
  const dir = Math.sign(run.to - run.from);
  let prevEnd: CIv[] | null = null;
  for (const [i, seg] of segments.entries()) {
    const ok = [seg.u, seg.box, seg.end].every((v) => Array.isArray(v) && v.length === s.n && v.every(finiteIv))
      && Number.isFinite(seg.from) && Number.isFinite(seg.to) && Object.values(seg.joints ?? {}).every(finiteIv);
    if (!ok) return { ok: false, segment: i, reason: "bad-input" };
    if (i === 0 && seg.from !== run.from) return { ok: false, segment: i, reason: "start" };
    if (i > 0 && seg.from !== segments[i - 1]!.to) return { ok: false, segment: i, reason: "gap" };
    if (dir === 0 || Math.sign(seg.to - seg.from) !== dir || (seg.to - run.to) * dir > 0) return { ok: false, segment: i, reason: "direction" };
    const end = checkSegment(ch, s, seg);
    if (typeof end === "string") return { ok: false, segment: i, reason: end };
    if (prevEnd && !prevEnd.every((e, k) => inside(e, seg.box[k]!))) return { ok: false, segment: i, reason: "join" };
    prevEnd = end;
  }
  return { ok: true, to: segments.at(-1)?.to ?? run.from, segments: segments.length };
}

/**
 * A drum's fleet-angle rows (chain.ts fleetAngles, a move's fleet-<coupling> rows), restated. After checkChainWitness accepts
 * the segments, each drum term with a lead sheave (its hinge on the ground; centre C, sheave S and radius rs, groove at `axial`)
 * is re-derived from the stored joint values, which that check showed hold the branch: n = wound + θ°/360 turns; on layer k
 * (f = n − k·N kept in [0, N]) the rope's centre is z = f·d on even layers and (N − f)·d on odd ones, widened by d/2 and kept
 * in [d/2, N·d − d/2]; the run to the sheave lies in [|S − C| − ρmax − rs, |S − C|], ρmax = (D + d)/2 + (layers − 1)·d; the
 * largest angle over the run is enclosed by atan(nearest |z − axial| / longest run) and atan(farthest / shortest run).
 * A row stands when its limit is the declared one and its angle holds this enclosure ([lo, hi] with lo ≤ own lo and hi ≥ own
 * hi): a row that claims less fleet than the geometry allows (a false 'met'), or a lower bound above it (a false 'short'), is
 * forged ("fleet"). Every declared fleet needs its row.
 */
export function checkFleetRows(ch: CheckerChain, run: { readonly from: number; readonly to: number }, segments: readonly CheckerSegment[],
  rows: readonly { readonly id: string; readonly joint: string; readonly limit: number; readonly angle: CIv }[]): { ok: true; rows: { id: string; joint: string; limit: number; angle: CIv }[] } | { ok: false; reason: ChainFault | "fleet"; row?: string } {
  const v = checkChainWitness(ch, run, segments);
  if (!v.ok) return { ok: false, reason: v.reason };
  const own: { id: string; joint: string; limit: number; angle: CIv }[] = [];
  for (const c of ch.couplings ?? []) for (const t of c.terms) {
    const f = t.drum?.fleet, m = t.drum ? drumFrom(t.drum) : null;
    if (!f) continue;
    const j = ch.joints.find((q) => q.id === t.joint), r = f.radius ?? 0, fin = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
    if (!m || !j || j.kind !== "R" || (j.a !== ch.ground && j.b !== ch.ground) || !(Array.isArray(f.at) && f.at.length === 2 && f.at.every(fin)) || !fin(r) || r < 0
      || !fin(f.axial) || !fin(f.limit) || !(f.limit > 0 && f.limit < 90)) return { ok: false, reason: "bad-input" };
    const C = j.a === ch.ground ? j.at.a : j.at.b, dx = sub(pt(f.at[0]), pt(C[0])), dy = sub(pt(f.at[1]), pt(C[1]));
    const span = sqrtC(add(mul(dx, dx), mul(dy, dy))), rho = add(mul(add(m.D, m.d), pt(0.5)), mul(pt(m.layers - 1), m.d));
    const runLo = sub(sub(span, rho), pt(r))[0], runHi = span[1], cap = mul(pt(m.layers), m.N)[1];
    let lo = 0, hi = 0;
    for (const seg of segments) {
      const n = add(m.w, mul(seg.joints[t.joint]!, recipC(pt(360))));
      // Where the rope's centre may be along the barrel (see above), over every layer the box may reach.
      const hull: CIv = [m.d[0] / 2, sub(mul(m.N, m.d), pt(m.d[0] / 2))[1]], a = Math.max(n[0], 0), b = Math.min(n[1], cap);
      let zl = Infinity, zh = -Infinity;
      const k0 = Math.max(0, Math.floor(a / m.N[1]) - 1), k1 = Math.min(Math.floor(b / m.N[0]) + 1, m.layers - 1);
      if (a <= b && k1 - k0 <= 64) for (let k = k0; k <= k1; k++) {
        const fr: CIv = [Math.max(0, sub(pt(a), mul(pt(k), m.N))[0]), Math.min(m.N[1], sub(pt(b), mul(pt(k), m.N))[1])];
        if (!(fr[0] <= fr[1])) continue;
        const z = k % 2 === 0 ? mul(fr, m.d) : mul(sub(m.N, fr), m.d);
        zl = Math.min(zl, z[0]); zh = Math.max(zh, z[1]);
      }
      const z: CIv = zl <= zh ? [Math.max(hull[0], sub(pt(zl), pt(m.d[1] / 2))[0]), Math.min(hull[1], add(pt(zh), pt(m.d[1] / 2))[1])] : hull;
      const far = Math.max(Math.abs(z[0] - f.axial), Math.abs(z[1] - f.axial)) * (1 + 2 ** -50);
      const near = z[0] <= f.axial && f.axial <= z[1] ? 0 : Math.min(Math.abs(z[0] - f.axial), Math.abs(z[1] - f.axial)) * (1 - 2 ** -50);
      lo = Math.max(lo, mul(atanC(mul(pt(near), recipC(pt(runHi)))), DEG)[0]);
      hi = Math.max(hi, runLo > 0 ? mul(atanC(mul(pt(far), recipC(pt(runLo)))), DEG)[1] : 90);
    }
    own.push({ id: c.id, joint: t.joint, limit: f.limit, angle: [lo, Math.min(90, hi)] });
  }
  if (rows.length !== own.length) return { ok: false, reason: "fleet" };
  for (const o of own) {
    const r = rows.find((x) => x.id === o.id && x.joint === o.joint);
    if (!r || r.limit !== o.limit || !finiteIv(r.angle) || !(r.angle[0] <= o.angle[0] && r.angle[1] >= o.angle[1])) return { ok: false, reason: "fleet", row: o.id };
  }
  return { ok: true, rows: own };
}

/**
 * For the latch checker (latch-witness.ts): the output joint's value and its rate d(output)/d(driver)
 * over [a, b] (a = b for one driver value), inside a stored segment that checkChainWitness has
 * accepted. That acceptance put one root in the segment's box for every driver value in it, so
 * contracting the box over the sub-interval (Z ← K(Z) ∩ Z keeps every root in Z, whatever the
 * preconditioner) encloses the branch there. The rate solves J·v = e_driver (v = du/dθ) for every
 * J in the interval Jacobian over Z: with the checker's own Y = (mid J)⁻¹ and E = I − Y·J, a weighted
 * ∞-norm ‖E‖ = ρ < 1 bounds v by ‖Y·e‖ / (1 − ρ), then v ← (Y·e + E·v) ∩ v tightens it. Output units
 * per driver unit (degrees for an R joint, per degree of an R driver). Null when it can't be enclosed.
 */
export function chainRateOver(ch: CheckerChain, seg: { readonly from: number; readonly to: number; readonly box: readonly CIv[] }, a: number, b: number, output: string): { out: CIv; rate: CIv | null } | null {
  const s = shape(ch);
  const lo = Math.min(a, b), hi = Math.max(a, b);
  if (!s || !Number.isFinite(lo) || !Number.isFinite(hi) || lo < Math.min(seg.from, seg.to) || hi > Math.max(seg.from, seg.to)) return null;
  if (!Array.isArray(seg.box) || seg.box.length !== s.n || !seg.box.every(finiteIv)) return null;
  if (!ch.joints.some((j) => j.id === output)) return null;
  const theta: CIv = s.rDriver ? mul([lo, hi], RAD) : [lo, hi];
  const z = contract(ch, s, seg.box, theta, 40);
  if (!z.every(finiteIv)) return null;
  const out = jointValues(ch, s, z).get(output);
  if (!out) return null;
  const sys = system(ch, s, z, theta), n = s.n, dr = sys.driverRow, outD = sys.values.get(output);
  if (dr < 0 || !outD || sys.rows.length !== n) return { out, rate: null };
  const J = sys.rows.map((r) => r.d), Y = invert(J.map((r) => r.map(midOf)));
  if (!Y) return { out, rate: null };
  const k: CIv = s.rDriver ? RAD : pt(1);
  const z0 = Y.map((row) => mul(pt(row[dr]!), k));
  const E = Y.map((row, i) => Array.from({ length: n }, (_, j) => {
    let acc = pt(i === j ? 1 : 0);
    for (let l = 0; l < n; l++) acc = sub(acc, mul(pt(row[l]!), J[l]![j]!));
    return acc;
  }));
  // Weights: the chain's own scale for positions and path lengths, 1 for angles. Any positive weights are sound.
  let L = 1;
  for (const k2 of s.index.values()) L = Math.max(L, mag(z[3 * k2]!), mag(z[3 * k2 + 1]!));
  const w = Array.from({ length: n }, (_, i) => (i < 3 * s.index.size && i % 3 === 2 ? 1 : L));
  const up = (x: number) => nextUp(x);
  let rho = 0;
  for (let i = 0; i < n; i++) {
    let t = 0;
    for (let j = 0; j < n; j++) t = up(t + up(up(Math.max(Math.abs(E[i]![j]![0]), Math.abs(E[i]![j]![1])) * w[j]!) / w[i]!));
    rho = Math.max(rho, t);
  }
  if (!(rho < 1)) return { out, rate: null };
  let R = 0;
  for (let i = 0; i < n; i++) R = Math.max(R, up(Math.max(Math.abs(z0[i]![0]), Math.abs(z0[i]![1])) / w[i]!));
  R = up(R / nextDown(1 - rho));
  let V: CIv[] = w.map((wi) => [-up(R * wi), up(R * wi)]);
  for (let pass = 0; pass < 8; pass++) {
    V = V.map((v, i) => {
      let acc = z0[i]!;
      for (let j = 0; j < n; j++) acc = add(acc, mul(E[i]![j]!, V[j]!));
      return meet(acc, v);
    });
    if (V.some((v) => !(v[0] <= v[1]))) return { out, rate: null };
  }
  let rate: CIv = pt(0);
  for (let j = 0; j < n; j++) rate = add(rate, mul(outD.d[j]!, V[j]!));
  return { out, rate };
}

/*
 * A paving of the drivers' box (chain.ts paveChain). Each driver k has its own t_k ∈ [0, 1] and row
 * value_k = from_k + t_k·(to_k − from_k), restated here from the declared drivers. The checker:
 *  1. Tiling: the cells' t boxes lie in [0, 1]^k, their interiors are pairwise disjoint and their
 *     volumes sum to exactly 1 (cell edges must be multiples of 2^-40, summed as integers), so the
 *     certified and Not proven cells together are the whole box and nothing is left out.
 *  2. Every certified cell, over its whole t box: steps 1 and 2 above (Krawczyk with its own m and
 *     Y = J(m, mid T)⁻¹, its own enclosure inside the stored u, joints, stops, link boxes).
 *  3. Every pair of certified cells that shares a face (found here from the t boxes, not read from the
 *     proof) joins: one's own enclosure contracted over the face lies strictly inside the other's box,
 *     where that root is unique. And the certified cells are connected through shared faces. So they
 *     carry one continuous branch over their union.
 *  4. Contact claims, when a scene is given: a clear cell names, per body piece and obstacle, an axis
 *     on which the piece's swept vertex boxes (from the checker's own z) and the obstacle project apart;
 *     a blocked cell names a body point (λ between two vertices of a piece) that lies strictly inside
 *     the obstacle for every pose in z. A cell with no claim, or "unresolved", claims nothing.
 */
export interface CheckerScene {
  /** Convex pieces of each link's body, in the link's frame. */
  readonly bodies: readonly { readonly link: string; readonly pieces: readonly (readonly P2[])[] }[];
  readonly obstacles: readonly ({ readonly id: string; readonly kind: "polygon"; readonly points: readonly P2[] } | { readonly id: string; readonly kind: "circle"; readonly center: P2; readonly radius: number })[];
}
export type CheckerContact =
  | { readonly verdict: "clear"; readonly axes: readonly { readonly body: number; readonly piece: number; readonly obstacle: number; readonly axis: P2 }[] }
  | { readonly verdict: "blocked"; readonly at: { readonly body: number; readonly piece: number; readonly i: number; readonly j: number; readonly lambda: number; readonly obstacle: number } }
  | { readonly verdict: "unresolved" };
export type CheckerCell =
  | ({ readonly state: "certified"; readonly t: readonly CIv[]; readonly contact?: CheckerContact } & Pick<CheckerSegment, "u" | "poses" | "joints" | "box">)
  | { readonly state: "not-proven"; readonly t: readonly CIv[] };
export type PaveFault = ChainFault | "tiling" | "unjoined" | "contact";
export type PaveVerdict = { ok: true; certified: number; joins: number; clear: number; blocked: number } | { ok: false; cell: number; reason: PaveFault };

/** The face two t boxes share (one axis pinned), or null. */
function faceOf(a: readonly CIv[], b: readonly CIv[]): CIv[] | null {
  let pinned = false;
  const face: CIv[] = [];
  for (let d = 0; d < a.length; d++) {
    const A = a[d]!, B = b[d]!;
    if (A[1] === B[0] || B[1] === A[0]) {
      if (pinned) return null;
      pinned = true;
      face.push(A[1] === B[0] ? [A[1], A[1]] : [A[0], A[0]]);
      continue;
    }
    const lo = Math.max(A[0], B[0]), hi = Math.min(A[1], B[1]);
    if (!(lo < hi)) return null;
    face.push([lo, hi]);
  }
  return pinned ? face : null;
}

/** World boxes of a link-frame point under the pose enclosure z of link slot k. */
function worldBox(z: readonly CIv[], k: number, q: readonly [CIv, CIv]): [CIv, CIv] {
  const x = z[3 * k]!, y = z[3 * k + 1]!, phi = z[3 * k + 2]!, c = cosI(phi), sn = sinI(phi);
  return [add(x, sub(mul(c, q[0]), mul(sn, q[1]))), add(y, add(mul(sn, q[0]), mul(c, q[1])))];
}
/** Projections onto n of a set of point boxes, hulled. */
function project(n: P2, pts: readonly (readonly [CIv, CIv])[]): CIv {
  let lo = Infinity, hi = -Infinity;
  for (const [x, y] of pts) { const p = add(mul(pt(n[0]), x), mul(pt(n[1]), y)); lo = Math.min(lo, p[0]); hi = Math.max(hi, p[1]); }
  return [lo, hi];
}
/** p strictly inside the obstacle for every point of its box. A polygon must be convex (checked by the caller). */
function strictlyIn(o: CheckerScene["obstacles"][number], p: readonly [CIv, CIv]): boolean {
  if (o.kind === "circle") {
    const dx = sub(p[0], pt(o.center[0])), dy = sub(p[1], pt(o.center[1])), d2 = add(mul(dx, dx), mul(dy, dy));
    return d2[1] < mul(pt(o.radius), pt(o.radius))[0];
  }
  let sign = 0;
  for (let i = 0; i < o.points.length; i++) {
    const a = o.points[i]!, b = o.points[(i + 1) % o.points.length]!;
    const ex = sub(pt(b[0]), pt(a[0])), ey = sub(pt(b[1]), pt(a[1]));
    const c = sub(mul(ex, sub(p[1], pt(a[1]))), mul(ey, sub(p[0], pt(a[0]))));
    const sg = c[0] > 0 ? 1 : c[1] < 0 ? -1 : 0;
    if (sg === 0 || (sign !== 0 && sg !== sign)) return false;
    sign = sg;
  }
  return sign !== 0;
}
/** A convex polygon: every turn the same strict sign (exact for the declared floats, in intervals). */
function convexPoly(ps: readonly P2[]): boolean {
  if (ps.length < 3 || !ps.every((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]))) return false;
  let sign = 0;
  for (let i = 0; i < ps.length; i++) {
    const a = ps[i]!, b = ps[(i + 1) % ps.length]!, c = ps[(i + 2) % ps.length]!;
    const t = sub(mul(sub(pt(b[0]), pt(a[0])), sub(pt(c[1]), pt(b[1]))), mul(sub(pt(b[1]), pt(a[1])), sub(pt(c[0]), pt(b[0]))));
    const sg = t[0] > 0 ? 1 : t[1] < 0 ? -1 : 0;
    if (sg === 0 || (sign !== 0 && sg !== sign)) return false;
    sign = sg;
  }
  return true;
}

function contactHolds(s: Shape, scene: CheckerScene, z: readonly CIv[], claim: CheckerContact): boolean {
  if (claim.verdict === "unresolved") return true;
  const slot = (b: number) => s.index.get(scene.bodies[b]?.link ?? "");
  if (claim.verdict === "blocked") {
    const a = claim.at, piece = scene.bodies[a.body]?.pieces[a.piece], o = scene.obstacles[a.obstacle], k = slot(a.body);
    const vi = piece?.[a.i], vj = piece?.[a.j];
    if (!vi || !vj || !o || k === undefined || !(a.lambda >= 0 && a.lambda <= 1)) return false;
    // The body point vi + λ(vj − vi), enclosed: in the piece for an exact λ, whatever the rounding.
    const L = pt(a.lambda), q: [CIv, CIv] = [add(pt(vi[0]), mul(L, sub(pt(vj[0]), pt(vi[0])))), add(pt(vi[1]), mul(L, sub(pt(vj[1]), pt(vi[1]))))];
    return strictlyIn(o, worldBox(z, k, q));
  }
  // Clear: every (body piece, obstacle) pair has a separating axis among the claimed ones.
  for (const [b, body] of scene.bodies.entries()) {
    const k = slot(b);
    if (k === undefined) return false;
    for (const [pi, piece] of body.pieces.entries()) {
      const swept = piece.map((v) => worldBox(z, k, [pt(v[0]), pt(v[1])]));
      for (const [oi, o] of scene.obstacles.entries()) {
        const apart = claim.axes.some((ax) => {
          if (ax.body !== b || ax.piece !== pi || ax.obstacle !== oi || !Number.isFinite(ax.axis[0]) || !Number.isFinite(ax.axis[1])) return false;
          const A = project(ax.axis, swept);
          let B: CIv;
          if (o.kind === "circle") {
            const c = add(mul(pt(ax.axis[0]), pt(o.center[0])), mul(pt(ax.axis[1]), pt(o.center[1])));
            const r = mul(pt(o.radius), sqrtC(add(mul(pt(ax.axis[0]), pt(ax.axis[0])), mul(pt(ax.axis[1]), pt(ax.axis[1])))));
            B = [sub(c, r)[0], add(c, r)[1]];
          } else B = project(ax.axis, o.points.map((q) => [pt(q[0]), pt(q[1])] as const));
          return A[1] < B[0] || B[1] < A[0];
        });
        if (!apart) return false;
      }
    }
  }
  return true;
}

/** Re-verify a paving: the cells tile the box, every certified cell is proven, and all of them are one branch. */
export function checkChainPaving(ch: CheckerChain, cells: readonly CheckerCell[], scene?: CheckerScene): PaveVerdict {
  const s = shape(ch);
  if (!s || !s.drives) return { ok: false, cell: -1, reason: "bad-input" };
  if (scene && !scene.obstacles.every((o) => o.kind === "circle" ? o.radius > 0 && o.center.every(Number.isFinite) : convexPoly(o.points))) return { ok: false, cell: -1, reason: "bad-input" };
  // A blocked witness is a point between two vertices of a piece: on the body only if the piece is convex.
  if (scene && !scene.bodies.every((b) => s.index.has(b.link) && b.pieces.every((p) => (p.length === 1 || p.length === 2 || convexPoly(p)) && p.every((q) => Number.isFinite(q[0]) && Number.isFinite(q[1]))))) return { ok: false, cell: -1, reason: "bad-input" };
  const k = s.drives.size, ONE = 2 ** 40;
  // 1. Tiling, in integers of 2^-40.
  let volume = 0n;
  for (const [i, c] of cells.entries()) {
    if (!Array.isArray(c.t) || c.t.length !== k || !c.t.every((x) => finiteIv(x) && x[0] >= 0 && x[1] <= 1 && x[0] < x[1] && Number.isInteger(x[0] * ONE) && Number.isInteger(x[1] * ONE)))
      return { ok: false, cell: i, reason: "tiling" };
    volume += c.t.reduce((v, x) => v * BigInt(x[1] * ONE - x[0] * ONE), 1n);
  }
  if (volume !== BigInt(ONE) ** BigInt(k)) return { ok: false, cell: -1, reason: "tiling" };
  for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) {
    if (cells[i]!.t.every((x, d) => x[0] < cells[j]!.t[d]![1] && cells[j]!.t[d]![0] < x[1])) return { ok: false, cell: j, reason: "tiling" };
  }
  // 2. Each certified cell over its whole t box.
  const zs = new Map<number, CIv[]>();
  let clear = 0, blocked = 0;
  for (const [i, c] of cells.entries()) {
    if (c.state !== "certified") continue;
    const ok = [c.u, c.box].every((v) => Array.isArray(v) && v.length === s.n && v.every(finiteIv)) && Object.values(c.joints ?? {}).every(finiteIv);
    if (!ok) return { ok: false, cell: i, reason: "bad-input" };
    const z = proveBox(ch, s, c, Z0, c.t);
    if (typeof z === "string") return { ok: false, cell: i, reason: z };
    zs.set(i, z);
    if (c.contact) {
      if (!scene || !contactHolds(s, scene, z, c.contact)) return { ok: false, cell: i, reason: "contact" };
      if (c.contact.verdict === "clear") clear++;
      if (c.contact.verdict === "blocked") blocked++;
    }
  }
  // 3. Every shared face joins; the certified cells are connected.
  const cert = [...zs.keys()], nbrs = new Map<number, number[]>(cert.map((i) => [i, []]));
  let joins = 0;
  // Whole turns: links tied by a slide or screw, a driven hinge, a hinge with stops or one in a
  // coupling turn together (those rows read φ linearly); the ground's class never turns. Any other
  // shift by 2π per class maps a root to a root with the same read values: the same poses.
  const up = new Map<string, string>(ch.links.map((l) => [l.id, l.id]));
  const find = (x: string): string => { let r = x; while (up.get(r) !== r) r = up.get(r)!; return r; };
  const coupled = new Set((ch.couplings ?? []).flatMap((c) => c.terms.map((t) => t.joint))), driven = new Set([ch.driver, ...s.drives.keys()]);
  for (const j of ch.joints) {
    if (!up.has(j.a) || !up.has(j.b) || !(j.kind !== "R" || driven.has(j.id) || coupled.has(j.id) || j.stops)) continue;
    const ra = find(j.a), rb = find(j.b);
    if (ra !== rb) { if (ra === find(ch.ground)) up.set(rb, ra); else up.set(ra, rb); }
  }
  const TURN = mul(pt(2), [nextDown(Math.PI), nextUp(Math.PI)]);
  const turned = (z: readonly CIv[], box: readonly CIv[]): CIv[] | null => {
    const shift = new Map<string, number>([[find(ch.ground), 0]]);
    for (const [id, k] of s.index) {
      const want = Math.round((midOf(box[3 * k + 2]!) - midOf(z[3 * k + 2]!)) / (2 * Math.PI)), cls = find(id);
      if ((shift.get(cls) ?? want) !== want) return null;
      shift.set(cls, want);
    }
    const out = [...z];
    for (const [id, k] of s.index) { const n = shift.get(find(id))!; if (n) out[3 * k + 2] = add(z[3 * k + 2]!, mul(pt(n), TURN)); }
    return out;
  };
  const over = (a: number, b: number, face: readonly CIv[]) => {
    const box = (cells[b] as Extract<CheckerCell, { state: "certified" }>).box;
    const fits = (z: readonly CIv[]) => { const w = turned(z, box); return !!w && w.every((x, n) => x[0] <= x[1] && inside(x, box[n]!)); };
    // The whole cell's enclosure holds the roots on the face; failing that, contract it over the face, step by step.
    let z = zs.get(a)!;
    if (fits(z)) return true;
    for (let i = 0; i < 8; i++) { z = contract(ch, s, z, Z0, 1, face); if (!z.every(finiteIv)) return false; if (fits(z)) return true; }
    return false;
  };
  // The face in 1, 2, 4, 8 or 16 pieces per free axis (the last ending exactly at the face's end):
  // on every piece one cell's roots lie in the other's box.
  const pieces = (face: readonly CIv[], m: number): CIv[][] => {
    let out: CIv[][] = [[]];
    for (const iv of face) {
      const parts: CIv[] = iv[0] === iv[1] ? [iv] : Array.from({ length: m }, (_, i) => [i === 0 ? iv[0] : iv[0] + ((iv[1] - iv[0]) * i) / m, i === m - 1 ? iv[1] : iv[0] + ((iv[1] - iv[0]) * (i + 1)) / m] as CIv);
      out = out.flatMap((head) => parts.map((q) => [...head, q]));
    }
    return out;
  };
  for (let p = 0; p < cert.length; p++) for (let q = p + 1; q < cert.length; q++) {
    const a = cert[p]!, b = cert[q]!, face = faceOf(cells[a]!.t, cells[b]!.t);
    if (!face) continue;
    if (![1, 2, 4, 8, 16].some((m) => pieces(face, m).every((f) => over(a, b, f) || over(b, a, f)))) return { ok: false, cell: b, reason: "unjoined" };
    nbrs.get(a)!.push(b); nbrs.get(b)!.push(a); joins++;
  }
  if (cert.length) {
    const seen = new Set([cert[0]!]), order = [cert[0]!];
    for (let q = 0; q < order.length; q++) for (const nb of nbrs.get(order[q]!)!) if (!seen.has(nb)) { seen.add(nb); order.push(nb); }
    const lost = cert.find((i) => !seen.has(i));
    if (lost !== undefined) return { ok: false, cell: lost, reason: "unjoined" };
  }
  return { ok: true, certified: cert.length, joins, clear, blocked };
}
