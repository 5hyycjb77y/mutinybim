// SPDX-License-Identifier: Apache-2.0
/**
 * A planar closed chain of hinges (R) and slides (P), certified over a driver range.
 *
 * Unknowns are the poses (x, y, φ) of every link but the ground: maximal coordinates.
 * Each joint adds two loop-closure equations and the driver one more, so F(u; θ) = 0
 * is square for a one-input mechanism with any number of loops, and no spanning tree
 * or cut joint has to be chosen. Joint values (φb − φa for R, travel for P) are read
 * back from the pose enclosure.
 *
 *   R joint, point pa on a and pb on b:   Wa(pa) − Wb(pb) = 0                (2)
 *   P joint, line (q, d) on a, point p on b:  d̂a × (Wb(p) − Wa(q)) = 0,  φb − φa = α  (2)
 *   driver R:  φb − φa = θ        driver P:  d̂a · (Wb(p) − Wa(q)) = s       (1)
 *   coupling:  Σ ratioₖ · value(jointₖ) = offset                             (1)
 *   H joint (screw), as P plus a screw angle ψ (degrees, one more unknown):
 *              360·(travel − e) − lead·ψ = 0,  e ∈ the lash band             (1)
 *   driver H:  ψ = θ, in degrees of the screw                                (1)
 *
 * Two or more drivers (`drivers`): each driven joint k runs along a declared straight path in
 * driver space, value_k = from_k + t·(to_k − from_k), and the run's parameter is t ∈ [0, 1].
 * Each adds its own driver row (as above, with θ_k = from_k + t·(to_k − from_k), in radians for
 * R), so a chain with that many degrees of freedom is square again and every segment is still a
 * one-parameter family: Krawczyk is unchanged in kind. An excavator's boom and stick cylinders
 * moved together, a two-cylinder tipper. certifyChain covers only the declared line through
 * the box; paveChain (below) paves the whole box with two-parameter cells.
 *
 * A lead screw's axis lies in the plane and it turns about that axis, out of the plane: its
 * turning is not a planar pose. So H is a slide (the nut on b runs along the axis, a line on
 * a) whose travel is tied to ψ, a scalar unknown of its own, by the lead. No phantom link
 * spins in the plane to stand for the screw, as the older coupling [{nut, 1}, {screw, −L/360}]
 * needs; the driver, the stops and couplings read ψ in degrees of the screw (3600 = ten turns).
 * The lead may be an interval (a pitch tolerance) and the lash a band: every enclosure holds
 * the pose for every admissible value. Self-locking is never proven: screwSelfLocking() states
 * it from a declared friction and thread as an assumption.
 *
 * A coupling ties joint values with fixed ratios: a gear pair, a rack and pinion, a
 * screw. value is in degrees for R and length units for P, as stops are. Those rows are
 * affine, so their Jacobian rows are constant. Each coupling needs one more unknown (link).
 *
 * A leg is a measured length |Wb(to) − Wa(at)|, a straight run of rope. A coupling over
 * legs is a rope of fixed length, Σ legs = length, which holds only while it is taut: a
 * rope only pulls. So a rope must name its tension witness, a body hanging on it that
 * slides on a P joint between stops. While that body is clear of its stops it hangs, and
 * (with acceleration below g, a declared assumption) the rope is taut. Where it may reach
 * a stop the rope may go slack: the run halts there with wrap-slack-at-stop, never past.
 *
 * A leg may pass `over` a sheave of radius r (centre C on any link, turning cw or ccw from
 * `at` to `to`): its length is then the two tangents and the arc wrapped between them,
 *   tA + tB + r·β,  tA = √(|A − C|² − r²),  β = γ − atan(tA/r) − atan(tB/r),
 *   γ = π + 2·atan(−σ·(CA × CB) / (|CA|·|CB| − CA·CB))   (σ = +1 ccw, −1 cw),
 * γ being the angle from CA to CB turned in the sheave's sense, in (0, 2π). Each certified
 * segment must show over its whole enclosure that both ends lie outside the sheave, that
 * γ < 2π and that β > 0 (the rope touches the sheave): else wrap-off-sheave, never past.
 * `over` may list several sheaves in a row, A → S1 → … → Sn → B. Each run between neighbours is
 * one tangent: with D the centre-to-centre vector (a point has r = 0, σ = 0) and
 * e = σp·rp − σq·rq (outer tangent for the same turn, crossed for opposite turns), its length is
 * T = √(|D|² − e²). Sheave i wraps βi = γi − αin − αout, γi the angle from (previous − Ci) to
 * (next − Ci) in its sense (the half-angle form above), αout = 2·atan(T/(|D| + σi·e)) on the run
 * leaving it, αin = 2·atan(T/(|D| − σi·e)) on the run arriving (one sheave between two points:
 * the same β). Where the two neighbours lie within 90° of each other as seen from Ci, that form
 * cancels badly, so when σi·(prev × next) keeps one sign over the box γi = 2·atan(σi·cross/(|p||n| + p·n))
 * (+2π where σi·cross < 0), the same angle. Length ΣT + Σ ri·βi; every T² > 0, each half-angle
 * denominator > 0, each γ in (0, 2π) and each βi > 0 over the enclosure, else wrap-off-sheave. Each straight
 * run P → Q must also stay outside every other sheave Sj of the list: with D = CQ − CP, u = (T·D + e·D⊥)/|D|²
 * its direction, n = u⊥ (D⊥ = (−Dy, Dx)) and G = Cj − CP, the run leaves P at CP − σP·rP·n, and Sj's centre
 * lies s = (T·(G·D) + e·(D × G))/|D|² along it and h = (T·(D × G) − e·(G·D))/|D|² + σP·rP across, so its
 * distance² to the run is h² + max(0, −s, s − T)²; that must exceed rj² over the enclosure, else
 * wrap-run-crosses-sheave (the rope would cut through Sj).
 * Across the whole chain: every two sheave discs (of any legs, on any links) stay apart, |Ci − Cj|² > (ri + rj)²
 * over the enclosure, else wrap-sheave-clash (a trolley's sheave running into a jib-tip sheave, a hook block
 * two-blocking). Sheaves declared on one link at one centre are one axle (grooves side by side) and are not
 * paired. And every straight run of every leg (a plain leg is one run) keeps out of every sheave of the other
 * legs by the same distance test, else wrap-run-crosses-sheave; a sheave on the link a run's end is fixed to,
 * whose disc holds that end point, is that end's becket (the rope is dead-ended beside it, out of plane) and is skipped.
 *
 * A coupling may state the sign of its force (`force`): carries "both" (a rack, or a chain in a
 * guide that pushes and pulls) needs no tension witness; "pull" (a rope) or "push" (a push
 * chain) is proven from statics on a gravity-loaded body: the body on a slide fixed to the
 * ground, held along it only by this coupling's legs, with gravity −y and its acceleration
 * along the slide under maxAccelG·g (declared). With G = ∂(row)/∂s, the row's derivative as
 * that body slides, the force multiplier is λ = −m·(a + g·d̂y)/G, so the rope is in tension
 * (λ > 0) where d̂y·G < 0 over the whole enclosure, and the chain in compression where d̂y·G > 0.
 * Where the sign is not shown: wrap-sign-unproven. Reaching the body's stops is wrap-slack-at-stop.
 * A hinged body (a skylight leaf, a bascule, a drawbridge) names instead `on` an undriven hinge to the
 * ground at H, with a stop, and declares its centre of gravity c (on the body), its radius of gyration k
 * about H and a bound α on its angular acceleration (rad/s²; lengths in mm, gravity taken ≥ 9.78 m/s²).
 * Moments about H: λ·Gφ = −m·g·(cx − Hx + k²·φ̈/g), Gφ = ∂(row)/∂φ as the body turns about H
 * (= −∂x·(y − Hy) + ∂y·(x − Hx) + ∂φ from the interval Jacobian), so with M = cx − Hx ± k²α/g the rope
 * pulls where M and Gφ have opposite signs over the whole enclosure and a chain pushes where they
 * agree; where the leaf's weight may pass over the hinge (M spans 0) the sign is not shown.
 *
 * A sheave may declare its efficiency η (an interval in (0, 1]): turning over it under load the rope's tension
 * changes by η, falling away from the end that hauls. With efficiencies on a slide-loaded coupling of one leg
 * (ratio 1), the sign and the line pull come from the run tensions: run k carries t_k = F·c_k, F the tension at
 * the hauling end `line` (a or b, default a) and c_k ∈ [p_k, 1/p_k], p_k the product of the least η of the sheaves
 * between run k and that end (hoisting, lowering and every static share between). Each run pulls its body along
 * the slide by w_k = ±u_k·d̂ (u_k the run's unit direction, + where it leaves the body, − where it arrives; 0 off
 * it), so F = m·(d̂y + [−A, A])/S with S = Σ c_k·w_k (units of the declared mass times g). A pull needs
 * sign(d̂y)·S > 0 over the enclosure, a push < 0, else wrap-sign-unproven. linePulls reports F while hoisting (the
 * line hauling in: c_k = p_k, each η over its whole interval) over a run (with η = 1, S = −∂L/∂s and F is λ above).
 * Closed form: n vertical parts with the line over one more sheave, F = W·(1 − η)/(η·(1 − ηⁿ)) hoisting. A traction drive's end tensions reach its drive sheave
 * through the idlers between: Ta·[pa, 1/pa] and Tb·[pb, 1/pb]. Efficiencies are declared, never proven.
 * A rope driven by friction on a sheave (a traction elevator, a capstan) states `traction`: the
 * drive sheave (an index into its one leg's sheaves), a declared μ (an interval), the two end
 * bodies (each on an undriven ground slide with a stop, held along it by this rope alone, with a
 * declared mass) and maxAccelG. The rope may turn the drive joint through a no-slip coupling named
 * `drive`, which alone besides the rope may name an end's slide. Each end's tension, from statics
 * along its slide as for a force sign, is T = −m·(d̂y + [−A, A])/G with G = ∂L/∂s (in units of g),
 * and must be > 0 at both ends (else wrap-sign-unproven). Euler–Eytelwein: the rope does not slip
 * while T_tight/T_slack ≤ e^{μβ}, β the drive sheave's wrap proven from the geometry over the
 * same enclosure. The margin min(e^{μβ}·Tb/Ta, e^{μβ}·Ta/Tb) must be ≥ 1 over every segment, else
 * wrap-traction-slip (the halt carries the margin: entirely under 1 is a proven slip). Idler
 * sheaves are frictionless, the rope massless (declared assumptions).
 *
 * A coupling term on a hinge may wind rope on a drum (`drum`): its value is then the rope wound on,
 * in length units, not the hinge's degrees. With barrel diameter D, rope diameter d, N turns per layer
 * between the flanges (each an interval allowed) and n = wound + θ/360 turns on the drum, layer k winds
 * at the rope's centre radius ρk = (D + d)/2 + k·d, so the rope wound is piecewise linear in θ, one arc
 * per layer, and steps faster as the layers stack:
 *   L(n) = 2π·(N·(k·(D + d)/2 + d·k(k − 1)/2) + (n − k·N)·ρk),  k = ⌊n/N⌋.
 * L is convex in n (the max of its pieces' lines), rises with D, d and n and falls with N, so its
 * enclosure is read at the box's corners; its slope 2π·ρk/360 per degree spans the layers the box may
 * reach (a slope enclosure, so Krawczyk's uniqueness holds across a layer change). Turns count from the
 * rope's departure point, which stays put for a rope leaving the drum in a fixed direction (straight
 * down to a guided hook); neat layering is a declared assumption. Over each segment's enclosure the
 * drum must hold the rope: n ≤ layers·N (else wrap-drum-overfull) and n ≥ 0 (else wrap-drum-empty).
 * A drum hinged on the ground may declare its lead sheave (`fleet`: centre S and radius rs in the plane,
 * its groove `axial` along the barrel from the flange layer 0 starts at, and a limit in degrees). The
 * rope's centre crosses the barrel as a helix of pitch d, reversing at the flanges: z = f·d on even layers
 * and (N − f)·d on odd ones (f = n − k·N), within d/2 of the rope's true centre, which also lies in
 * [d/2, N·d − d/2]. The run to the sheave is at least |S − C| − ρmax − rs and at most |S − C|, so the
 * fleet angle atan(|z − axial| / run) is enclosed per segment; fleetAngles reports its largest over a run
 * (a requirement row in a move, never a halt).
 *
 * Over each driver interval Θ the n-dimensional parametric Krawczyk test
 *
 *   K = m − Y·F(m, Θ) + (I − Y·J(X, Θ))(X − m) ⊂ int X
 *
 * proves for every θ in Θ that the chain closes at exactly one pose in X and that J is
 * nonsingular there, so it does not bind (Martin et al. 2013; fold.ts in one unknown).
 * m and Y = J(m, θm)⁻¹ come from untrusted float Newton; only the interval test is
 * trusted. J(X, Θ) comes from interval forward-mode differentiation of the same
 * equations. Segments join as in fold.ts: the root at the shared driver value is
 * re-certified in a tiny box inside X, and the next X must hold that box. At a bind, a
 * stop, a budget limit or a branch that won't join, the run halts as not-proven and
 * never steps past.
 */
import { DEG_TO_RAD, ONE, PI_I, RAD_TO_DEG, ZERO, add, atanI, cosI, inside, mid, mul, neg, pt, recip, sinI, sqr, sqrtI, sub, type I } from "./interval";
import { compilePath, nearestS, pathKink, type CompiledPath, type PathPiece } from "./path";

const { abs, max, min } = Math;
const isFin = Number.isFinite;

export type P2 = readonly [number, number];
export interface ChainLink {
  readonly id: string;
  /** Outline points in the link's own frame, for pose boxes. Default: its joint points. */
  readonly corners?: readonly P2[];
}
/** Inclusive limits on a joint's value: degrees for R and for H (the screw's angle), length units for P and C. */
export interface JointStops { readonly min?: number; readonly max?: number }
export type ChainJoint =
  | { readonly id: string; readonly kind: "R"; readonly a: string; readonly b: string; readonly at: { readonly a: P2; readonly b: P2 }; readonly stops?: JointStops }
  | {
    readonly id: string; readonly kind: "P"; readonly a: string; readonly b: string;
    /** The slide line, fixed on a. Its value is the travel of `point` (on b) along `dir` from `at`. */
    readonly line: { readonly at: P2; readonly dir: P2 }; readonly point: P2;
    /** φb − φa, held by the slide. Default 0. */
    readonly angleDeg?: number; readonly stops?: JointStops;
  }
  | {
    /** A roller on a track or a cam's pitch curve (geometry/path.ts): `point` (on b, the roller
     * centre) runs on `path`, fixed on a. One more unknown, its arc length s, which is the value. */
    readonly id: string; readonly kind: "C"; readonly a: string; readonly b: string;
    readonly path: readonly PathPiece[]; readonly point: P2;
    /** A closed path repeats (a cam); an open one has ends (off-track past them). */
    readonly closed?: boolean;
    /** "form": captured in a channel or a groove. "force" (a spring, gravity, one rail) is certified
     * only with a `hold`: the contact force is then proven > 0 over every enclosure (see CamHold). */
    readonly closure: "form" | "force";
    readonly hold?: CamHold;
    /** Largest pressure angle: between the path's normal and `along`, b's sliding direction in its own frame. */
    readonly pressure?: { readonly maxDeg: number; readonly along: P2 };
    /**
     * Clearance of the roller in its track (length units): the roller's centre may sit anywhere
     * within ±play of the path, along its normal. The joint becomes a band; every enclosure holds
     * every admissible position, so a Blocked needs contact wherever the roller sits.
     * An interval [lo, hi] (lo ≤ hi) is an asymmetric band: the centre sits at e ∈ [lo, hi] along
     * the path's left normal (−t_y, t_x). A number p means [−p, p]. Splitting a band into pieces
     * and proving each (geometry/chain-split.ts) tightens what a box proof can claim.
     */
    readonly play?: Ratio;
    readonly stops?: JointStops;
  }
  | {
    /**
     * A lead screw (H). The nut, `point` on b, slides along the screw's axis, the line (at, dir)
     * fixed on a, held at φb − φa = angleDeg like a P joint. One more unknown, ψ, the screw's angle
     * in degrees, which is the joint's value (driver, stops and couplings read it):
     *   travel = lead·ψ/360 + e,  e ∈ lash band.
     */
    readonly id: string; readonly kind: "H"; readonly a: string; readonly b: string;
    readonly line: { readonly at: P2; readonly dir: P2 }; readonly point: P2;
    readonly angleDeg?: number;
    /** Travel along dir per turn (length units per 360° of ψ). Signed, nonzero; an interval is a
     * pitch tolerance. A left-hand thread, or a screw turned the other way, is a negative lead. */
    readonly lead: Ratio;
    /** Axial lash between nut and screw (length units). A number b ≥ 0 is the total lash, the nut
     * anywhere in [−b/2, b/2] of its nominal; a pair [lo, hi] (lo ≤ hi) is the band itself. */
    readonly lash?: Ratio;
    /** Limits on ψ in degrees of the screw (3600 = ten turns), as for R. */
    readonly stops?: JointStops;
    /** Declared, never proven: the thread's mean diameter, the friction coefficient (an interval
     * allowed) and the flank half-angle (0 square, 14.5 Acme, 30 ISO metric). Read by screwSelfLocking. */
    readonly thread?: { readonly meanDia: number; readonly mu: Ratio; readonly flankDeg?: number };
  };
/**
 * What holds a force-closed roller (closure "force") on its path, quasi-statically. b, the body
 * carrying the roller, is the follower: it turns or slides on `on`, an undriven R or P joint to the
 * ground, and is held about it only by the cam contact, the joint and this load. Forces in any one
 * unit, lengths in the chain's; no friction at the contact or in `on`.
 *   spring: a force (preload + rate·(q − from)) along `dir` (b's frame, the way it pushes b) at `at`
 *     on b, q the value of `on` (degrees for R, travel for P). Interval rate and preload allowed.
 *   weight: mass at `centre` on b, loaded by gravity g along −y of the chain (−v of its plane).
 * Virtual work about q: N·(n·w(r)) + Q = 0, where n is the path's normal pointing away from the cam's
 * solid (side `cam` of the path, seen along increasing s), w(p) the velocity of point p per unit q
 * (d̂ on a slide; (Hy − py, px − Hx) about a hinge at H), r the roller centre, and
 * Q = F·(ŝ·w(at)) − mass·g·w(centre)_y. The contact pushes (N > 0) where Q and D = n·w(r) have strictly
 * opposite signs over the enclosure, else cam-lift-off. Inertia is neglected below maxSpeed (driver
 * units per second), a declared assumption (cam-quasi-static), never a proof.
 */
export interface CamHold {
  readonly cam: "left" | "right";
  readonly on: string;
  readonly spring?: { readonly rate: Ratio; readonly preload: Ratio; readonly from?: number; readonly at: P2; readonly dir: P2 };
  readonly weight?: { readonly mass: Ratio; readonly centre: P2 };
  /** Gravity's acceleration in chain length units per s² (9810 in mm): needed with a weight. */
  readonly g?: number;
  /** Quasi-static: the driver's largest speed (its units per second) under which inertia is neglected. */
  readonly maxSpeed?: number;
  /**
   * Instead of maxSpeed, the follower's inertia at a declared cam speed (see camJump): ω in degrees per
   * second and α in degrees per second² of the driver (intervals allowed), and the follower's mass
   * (default the weight's). Forces are then in mass·length/s² (mN for g and mm). Slide followers on a
   * cam turned by the chain's one hinge driver only.
   */
  readonly speed?: { readonly omega: Ratio; readonly alpha?: Ratio; readonly mass?: Ratio };
}
type PathJoint = Extract<ChainJoint, { kind: "C" }>;
type ScrewJoint = Extract<ChainJoint, { kind: "H" }>;
/** A screw's lash as the band [lo, hi] of axial offsets; [0, 0] without lash; null if malformed. */
export function lashBand(lash: Ratio | undefined): I | null {
  if (lash === undefined) return [0, 0];
  if (typeof lash === "number") return Number.isFinite(lash) && lash >= 0 ? [-lash / 2, lash / 2] : null;
  if (!Array.isArray(lash) || lash.length !== 2) return null;
  const [lo, hi] = lash;
  return Number.isFinite(lo) && Number.isFinite(hi) && lo <= hi ? [lo, hi] : null;
}
/**
 * Whether a screw holds its load without a brake: a declared assumption, never a proof. With lead
 * angle λ (tan λ = |lead| / (π·meanDia)), friction μ and flank half-angle α, the nut cannot drive
 * the screw back when μ > tan λ · cos α (Shigley, power screws: lowering torque stays positive).
 * "locks" needs the least μ over the worst lead; "backdrives" the largest μ under the least lead;
 * otherwise "depends". Dynamic friction, vibration and lubrication can each undo a lock: a real
 * load-holding screw still wants a brake or a declared check.
 */
export function screwSelfLocking(j: ScrewJoint): { readonly verdict: "locks" | "backdrives" | "depends"; readonly leadAngleDeg: readonly [number, number]; readonly muNeeded: readonly [number, number]; readonly assumption: string } | null {
  const t = j.thread, lead = asI(j.lead);
  if (!t || !(t.meanDia > 0) || !ratioOk(j.lead, true) || !ratioOk(t.mu, false)) return null;
  const alpha = ((t.flankDeg ?? 0) * Math.PI) / 180, mu = asI(t.mu);
  if (!(Math.abs(alpha) < Math.PI / 2) || mu[0] < 0) return null;
  const lo = Math.min(Math.abs(lead[0]), Math.abs(lead[1])), hi = Math.max(Math.abs(lead[0]), Math.abs(lead[1]));
  const tan = [lo / (Math.PI * t.meanDia), hi / (Math.PI * t.meanDia)] as const;
  const need = [tan[0] * Math.cos(alpha), tan[1] * Math.cos(alpha)] as const;
  const verdict = mu[0] > need[1] ? "locks" : mu[1] < need[0] ? "backdrives" : "depends";
  return {
    verdict, leadAngleDeg: [Math.atan(tan[0]) * 180 / Math.PI, Math.atan(tan[1]) * 180 / Math.PI], muNeeded: need,
    assumption: `${j.id}: declared μ ${mu[0] === mu[1] ? mu[0] : `[${mu[0]}, ${mu[1]}]`} on a ${t.meanDia} mean-diameter thread, flank ${t.flankDeg ?? 0}°; ` +
      `self-locking when μ > tan λ·cos α (static friction, no vibration): ${verdict}`,
  };
}
/** A path joint's play as the band [lo, hi] of normal offsets; [0, 0] without play; null if malformed. */
export function playBand(play: Ratio | undefined): I | null {
  if (play === undefined) return [0, 0];
  if (typeof play === "number") return Number.isFinite(play) && play >= 0 ? [-play, play] : null;
  if (!Array.isArray(play) || play.length !== 2) return null;
  const [lo, hi] = play;
  return Number.isFinite(lo) && Number.isFinite(hi) && lo <= hi ? [lo, hi] : null;
}
/**
 * Σ ratioₖ · value(jointₖ) = offset, values in degrees (R, and H: the screw's angle ψ) or length units (P).
 * External spur pair z1, z2 on hinges g1, g2: [{g1, z1}, {g2, z2}]; rack x and pinion θ of
 * pitch radius r: [{rack, 1}, {pinion, −r·π/180}]; screw of lead L: [{nut, 1}, {screw, −L/360}], or an H joint, which needs no spinning link.
 * A ratio or the offset may be an interval [lo, hi]: a tolerance (sheave or pitch radius) or a
 * band (rope stretch, backlash as a band on the offset). Every enclosure then holds the pose for
 * every admissible value, so a Blocked needs contact at all of them.
 * A coupling that is a rope (a term is a leg, or it is a reeving row between slides) names `taut`:
 * the hanging body that keeps it taut, on a slide with a stop. Reaching that stop means slack.
 */
export type Ratio = number | readonly [number, number];
const asI = (x: Ratio): I => (typeof x === "number" ? pt(x) : [x[0], x[1]]);
const ratioOk = (x: Ratio, nonzero: boolean) => {
  const [lo, hi] = asI(x);
  return Number.isFinite(lo) && Number.isFinite(hi) && lo <= hi && (!nonzero || lo > 0 || hi < 0);
};
export interface ChainCoupling {
  readonly id: string;
  /** Each term names a joint or a leg. */
  readonly terms: readonly { readonly joint: string; readonly ratio: Ratio; readonly drum?: ChainDrum }[];
  readonly offset?: Ratio;
  /** Required when a term is a leg, optional otherwise (then the row is a rope): the P joint a hanging body slides on, with a stop. */
  readonly taut?: { readonly hangsOn: string };
  /** The force's sign: "both" needs no witness; "pull" or "push" is proven on the body sliding on `on`. */
  readonly force?: ChainForce;
  /** A friction drive: its two end bodies' statics are the rope's tension witness (see ChainTraction). */
  readonly traction?: ChainTraction;
}
/** A measured length between a point on a and a point on b: one straight leg of a rope, or two
 * tangents and an arc when it passes `over` a sheave. */
export interface ChainLeg { readonly id: string; readonly a: string; readonly at: P2; readonly b: string; readonly to: P2; readonly over?: ChainSheave | readonly ChainSheave[] }
/** A leg's sheaves in rope order: none, one, or the list. */
export const sheavesOf = (l: ChainLeg): readonly ChainSheave[] => (l.over === undefined ? [] : Array.isArray(l.over) ? l.over : [l.over as ChainSheave]);
/** A sheave of radius r (an interval for a tolerance) centred at `center` on `link`; the rope turns
 * round it clockwise or counter-clockwise going from the leg's `at` to its `to`. */
export interface ChainSheave { readonly link: string; readonly center: P2; readonly radius: Ratio; readonly turn: "cw" | "ccw";
  /** Declared efficiency η in (0, 1] (an interval allowed): the tension ratio across it under load. Default 1 (frictionless). */
  readonly efficiency?: Ratio }
/** The least declared efficiency of a sheave: 1 when none. */
const etaLo = (o: ChainSheave): number => (o.efficiency === undefined ? 1 : asI(o.efficiency)[0]);
const etaOk = (o: ChainSheave): boolean => o.efficiency === undefined || (ratioOk(o.efficiency, false) && asI(o.efficiency)[0] > 0 && asI(o.efficiency)[1] <= 1);
/** [p, 1/p] for the sheaves list[from..to): the share of the hauling end's tension a run sees, every way the rope may run. */
function etaShare(list: readonly ChainSheave[], from: number, to: number, hoist = false): I {
  let p: I = pt(1);
  for (let i = from; i < to; i++) if (list[i]!.efficiency !== undefined) p = mul(p, hoist ? asI(list[i]!.efficiency!) : pt(etaLo(list[i]!)));
  return hoist ? p : [p[0], recip(p)[1]];
}
/** A rope drum on a coupling term's hinge (see the header): the term's value is the rope wound on it. */
export interface ChainDrum {
  /** Barrel diameter under the first layer (an interval for a tolerance). */
  readonly diameter: Ratio;
  /** Rope diameter: each layer winds one rope diameter further out. */
  readonly rope: Ratio;
  /** Turns that fit between the flanges in one layer (an interval allowed). */
  readonly turnsPerLayer: Ratio;
  /** Layers the flanges hold, a whole number ≥ 1: more is wrap-drum-overfull. */
  readonly layers: number;
  /** Turns on the drum when its hinge reads 0 (default 0); the hinge turning + winds rope on. */
  readonly wound?: Ratio;
  /** The lead sheave the rope runs to, for its fleet angle (see the header). */
  readonly fleet?: ChainFleet;
}
/** A drum's lead sheave: centre and radius in the chain's plane (on the ground), its groove's distance
 * along the barrel from the flange where layer 0 starts, and the most fleet angle allowed (degrees;
 * typically 1.5 for a grooved drum, 0.5–2 plain). */
export interface ChainFleet { readonly at: P2; readonly radius?: number; readonly axial: number; readonly limit: number }
const TAU_I = mul(pt(2), PI_I);
/** A drum's declared numbers, or null when malformed. */
function drumOf(dm: ChainDrum | undefined): { D: I; d: I; N: I; layers: number; w: I } | null {
  if (!dm || typeof dm !== "object" || ![dm.diameter, dm.rope, dm.turnsPerLayer].every((x) => ratioOk(x, true) && asI(x)[0] > 0) || !ratioOk(dm.wound ?? 0, false) || !(asI(dm.wound ?? 0)[0] >= 0)
    || !(Number.isInteger(dm.layers) && dm.layers >= 1)) return null;
  return { D: asI(dm.diameter), d: asI(dm.rope), N: asI(dm.turnsPerLayer), layers: dm.layers, w: asI(dm.wound ?? 0) };
}
/** A fleet declaration with the drum's centre on the ground, or null when malformed. */
function fleetOf(chain: PlanarChain, joint: string, f: ChainFleet): { C: P2; S: P2; r: number; z: number; limit: number } | null {
  const j = chain.joints.find((q) => q.id === joint);
  if (!j || j.kind !== "R" || !f || typeof f !== "object" || (j.a !== chain.ground && j.b !== chain.ground)) return null;
  const r = f.radius ?? 0, ok = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
  if (!(Array.isArray(f.at) && f.at.length === 2 && f.at.every(ok) && ok(r) && r >= 0 && ok(f.axial) && ok(f.limit) && f.limit > 0 && f.limit < 90)) return null;
  const C = j.a === chain.ground ? j.at.a : j.at.b;
  return { C: [C[0], C[1]], S: [f.at[0], f.at[1]], r, z: f.axial, limit: f.limit };
}
/** Where the rope's centre may be along the barrel with n turns on (an interval), enclosed (see the header). */
export function fleetZ(dm: { D: I; d: I; N: I; layers: number }, n: I): I {
  const { d, N } = dm, hull: I = [d[0] / 2, mul(N, d)[1] - d[0] / 2];
  const a = Math.max(n[0], 0), b = Math.min(n[1], mul(pt(dm.layers), N)[1]);
  const kMin = Math.max(0, Math.floor(a / N[1]) - 1), kMax = Math.floor(b / N[0]) + 1;
  if (!(a <= b) || kMax - kMin > 64) return hull;
  let lo = Infinity, hi = -Infinity;
  for (let k = kMin; k <= Math.min(kMax, dm.layers - 1); k++) {
    // f = n − k·N over the part of the box on layer k, kept in [0, N].
    const f: I = [Math.max(0, sub(pt(a), mul(pt(k), N))[0]), Math.min(N[1], sub(pt(b), mul(pt(k), N))[1])];
    if (!(f[0] <= f[1])) continue;
    const z = k % 2 === 0 ? mul(f, d) : mul(sub(N, f), d);
    lo = Math.min(lo, z[0]); hi = Math.max(hi, z[1]);
  }
  if (!(lo <= hi)) return hull;
  return [Math.max(hull[0], lo - d[1] / 2), Math.min(hull[1], hi + d[1] / 2)];
}
/**
 * Each declared fleet angle over a run's certified segments: the largest fleet angle (degrees),
 * enclosed ([greatest lower bound, greatest upper bound] over the segments), with its limit. Null for a
 * chain that does not compile.
 */
export function fleetAngles(chain: PlanarChain, segments: readonly ChainSegment[]): { readonly id: string; readonly joint: string; readonly limit: number; readonly angle: I }[] | null {
  const c = compile(chain);
  if ("halt" in c) return null;
  const out: { id: string; joint: string; limit: number; angle: I }[] = [];
  for (const cp of chain.couplings ?? []) for (const t of cp.terms) {
    const dm = t.drum ? drumOf(t.drum) : null, fl = t.drum?.fleet ? fleetOf(chain, t.joint, t.drum.fleet) : null;
    if (!dm || !fl) continue;
    const span = sqrtI(add(sqr(sub(pt(fl.S[0]), pt(fl.C[0]))), sqr(sub(pt(fl.S[1]), pt(fl.C[1])))));
    const rho = add(mul(add(dm.D, dm.d), pt(0.5)), mul(pt(dm.layers - 1), dm.d));
    const runLo = sub(sub(span, rho), pt(fl.r))[0], runHi = span[1];
    let lo = 0, hi = 0;
    for (const seg of segments) {
      const v = seg.joints[t.joint]!, z = fleetZ(dm, add(dm.w, mul(v, recip(pt(360)))));
      const far = Math.max(Math.abs(z[0] - fl.z), Math.abs(z[1] - fl.z)), near = z[0] <= fl.z && fl.z <= z[1] ? 0 : Math.min(Math.abs(z[0] - fl.z), Math.abs(z[1] - fl.z));
      const up = runLo > 0 ? Math.atan(far / runLo) * (1 + 1e-12) : Math.PI / 2;
      lo = Math.max(lo, Math.atan(near / runHi) * (1 - 1e-12)); hi = Math.max(hi, up);
    }
    out.push({ id: cp.id, joint: t.joint, limit: fl.limit, angle: [lo * 180 / Math.PI, Math.min(90, hi * 180 / Math.PI * (1 + 1e-12))] });
  }
  return out;
}
/** Rope wound on a drum over n turns (an interval) and its slope dL/dn there, both enclosed (see the header). */
export function drumWound(dm: { D: I; d: I; N: I }, n: I): { len: I; slope: I } {
  const { D, d, N } = dm, half = (a: number, b: number) => mul(add(pt(a), pt(b)), pt(0.5));
  // ℓk(n) at point values: a line through layer k's arc, ≤ L everywhere (L is the max of them).
  const piece = (k: number, x: number, Np: number, Dp: number, dp: number): I => {
    const h = half(Dp, dp), base = add(mul(pt(k), h), mul(pt(dp), pt((k * (k - 1)) / 2)));
    return mul(TAU_I, add(mul(pt(Np), base), mul(sub(pt(x), mul(pt(k), pt(Np))), add(h, mul(pt(k), pt(dp))))));
  };
  const rho = (k: number): I => add(mul(add(D, d), pt(0.5)), mul(pt(k), d));
  let lo = Infinity, hi = -Infinity;
  if (n[0] < 0) {
    // Below the anchor only layer 0's line: 2π·n·(D + d)/2.
    const a = mul(TAU_I, mul([n[0], Math.min(n[1], 0)], rho(0)));
    lo = a[0]; hi = a[1];
  }
  let kMin = 0, kMax = 0;
  if (n[1] >= 0) {
    const a = Math.max(n[0], 0), b = n[1];
    kMin = Math.max(0, Math.floor(a / N[1]));
    if (kMin > 0 && mul(pt(kMin), pt(N[1]))[1] > a) kMin--;
    kMax = Math.max(0, Math.floor(b / N[0]));
    if (mul(pt(kMax + 1), pt(N[0]))[0] <= b) kMax++;
    lo = Math.min(lo, piece(kMin, a, N[1], D[0], d[0])[0]);
    for (const k of [kMax - 2, kMax - 1, kMax]) if (k >= 0) hi = Math.max(hi, piece(k, b, N[0], D[1], d[1])[1]);
    if (n[0] < 0) kMin = 0;
  }
  return { len: [lo, hi], slope: mul(TAU_I, [rho(kMin)[0], rho(kMax)[1]]) };
}
/** A friction drive on one of the coupling's leg's sheaves (see the header). */
export interface ChainTraction {
  /** The drive sheave: an index into the leg's sheaves (default 0). */
  readonly sheave?: number;
  /** Declared friction between rope and groove (an interval for a range): never proven. */
  readonly mu: Ratio;
  /** The body at the leg's `a` end and at its `b` end: the slide it hangs on, and its mass (any unit). */
  readonly a: { readonly on: string; readonly mass: Ratio };
  readonly b: { readonly on: string; readonly mass: Ratio };
  /** Each end body's acceleration along its slide is under this many g (0 ≤ a < 1). */
  readonly maxAccelG: number;
  /** The no-slip coupling that turns the drive with the rope: it may name an end's slide. */
  readonly drive?: string;
}
/** The sign a coupling's force may take, and for pull or push its gravity-loaded body (see the header). */
export interface ChainForce {
  readonly carries: "pull" | "push" | "both"; readonly on?: string; readonly maxAccelG?: number;
  /** A hinged body (on names an R joint): its centre of gravity in its own frame, its radius of gyration
   * about the hinge (mm) and the most angular acceleration it sees (rad/s²), in place of maxAccelG. */
  readonly centre?: P2; readonly gyration?: number; readonly maxAngAccel?: number;
  /** With sheave efficiencies (see the header): the leg end the winch hauls (default a), the body's mass (any unit)
   * and the most line pull allowed (that unit times g), for linePulls and a requirement row. */
  readonly line?: "a" | "b"; readonly mass?: Ratio; readonly maxPull?: number;
}
export interface PlanarChain {
  readonly ground: string;
  readonly links: readonly ChainLink[];
  readonly joints: readonly ChainJoint[];
  /** Fixed-ratio rows between joint values (gears, racks, screws) or legs (ropes). Default none. */
  readonly couplings?: readonly ChainCoupling[];
  /** Measured lengths, for ropes. Default none. */
  readonly legs?: readonly ChainLeg[];
  /** The joint whose value is driven. Its range is in degrees (R, and H: the screw's angle) or length units (P, C).
   * With `drivers`, it must name drivers[0].joint. */
  readonly driver: string;
  /**
   * Several joints driven together along a straight path in driver space: joint k from `from` to
   * `to` (its own units, as for `driver`) while the run's t goes 0 → 1. The run's from/to are then
   * t, within [0, 1]. One driver row each, so a chain with that many degrees of freedom is square.
   * Absent: `driver` alone drives, and the run's from/to are its values.
   */
  readonly drivers?: readonly ChainDriver[];
}
/** One driven joint on a straight path in driver space: its value at t is from + t·(to − from). */
export interface ChainDriver { readonly joint: string; readonly from: number; readonly to: number }
/** A guess at each moving link's pose at the start: it picks the assembly branch. */
export interface Pose { readonly x: number; readonly y: number; readonly deg: number }
export interface ChainRun {
  readonly from: number;
  readonly to: number;
  readonly start: Readonly<Record<string, Pose>>;
  /** Smallest driver step tried before halting. Default 1e-5 of the range. */
  readonly minStep?: number;
  readonly budget?: number;
  /** Largest driver step: caps how wide each segment's enclosures get. Default: the whole range. */
  readonly maxStep?: number;
}
export interface LinkPoseBox { readonly x: I; readonly y: I; readonly deg: I; readonly box: { readonly x: I; readonly y: I } }
export interface ChainSegment {
  readonly from: number;
  readonly to: number;
  /** The enclosure K of u = (x, y, φ rad) per moving link, in link order. */
  readonly u: readonly I[];
  readonly poses: Readonly<Record<string, LinkPoseBox>>;
  readonly joints: Readonly<Record<string, I>>;
  /** Leg lengths, when the chain has legs. */
  readonly legs?: Readonly<Record<string, I>>;
  /** The box X where the root is unique, and the re-certified root at `to`. */
  readonly box: readonly I[];
  readonly end: readonly I[];
}
/** driver-turns-back: never returned by certifyChain; a bind that passFold proved is a fold of the driver. */
export type ChainHalt = "bind-or-unresolved" | "driver-turns-back" | "branch-not-joined" | "end-stop" | "segment-budget" | "start-not-assembled" | "not-square"
  | "wrap-slack-at-stop" | "wrap-tension-undeclared" | "wrap-off-sheave" | "wrap-sign-unproven" | "wrap-traction-slip" | "wrap-drum-overfull" | "wrap-drum-empty" | "wrap-run-crosses-sheave" | "wrap-sheave-clash" | "off-track" | "track-kink" | "force-closed-contact" | "pressure-angle" | "cam-lift-off" | "cam-jump";
export type ChainProof =
  | { readonly state: "certified"; readonly segments: readonly ChainSegment[] }
  | { readonly state: "not-proven"; readonly reason: ChainHalt; readonly detail: string; readonly certifiedTo: number; readonly segments: readonly ChainSegment[];
      /** wrap-traction-slip: the traction margin over the box that failed (hi < 1: it slips there). */
      readonly tractionMargin?: I };

/** Interval forward-mode: a value and its gradient over the n unknowns. */
interface D { readonly v: I; readonly d: readonly I[] }
const dConst = (v: I, n: number): D => ({ v, d: Array<I>(n).fill(ZERO) });
const dAdd = (a: D, b: D): D => ({ v: add(a.v, b.v), d: a.d.map((x, i) => add(x, b.d[i]!)) });
const dSub = (a: D, b: D): D => ({ v: sub(a.v, b.v), d: a.d.map((x, i) => sub(x, b.d[i]!)) });
const dMul = (a: D, b: D): D => ({ v: mul(a.v, b.v), d: a.d.map((x, i) => add(mul(a.v, b.d[i]!), mul(b.v, x))) });
const dScale = (a: D, k: number): D => ({ v: mul(pt(k), a.v), d: a.d.map((x) => mul(pt(k), x)) });
const dScaleI = (a: D, k: I): D => ({ v: mul(k, a.v), d: a.d.map((x) => mul(k, x)) });
const dCos = (a: D): D => { const s = neg(sinI(a.v)); return { v: cosI(a.v), d: a.d.map((x) => mul(s, x)) }; };
const dSin = (a: D): D => { const c = cosI(a.v); return { v: sinI(a.v), d: a.d.map((x) => mul(c, x)) }; };
const dSqrt = (a: D): D => { const v = sqrtI(a.v), h = mul(pt(0.5), recip(v)); return { v, d: a.d.map((x) => mul(h, x)) }; };
const dRecip = (a: D): D => { const v = recip(a.v), k = neg(sqr(v)); return { v, d: a.d.map((x) => mul(k, x)) }; };
const dAtan = (a: D): D => { const k = recip(add(pt(1), sqr(a.v))); return { v: atanI(a.v), d: a.d.map((x) => mul(k, x)) }; };
/** A rope from A round a sheave (centre C, radius r, σ = +1 ccw) to B: its length, and what must hold
 * for that length to be the rope's: tA², tB² > 0 (ends outside), den > 0 (γ < 2π), β > 0 (it touches). */
function wrapped(A: readonly [D, D], B: readonly [D, D], C: readonly [D, D], r: I, sigma: number) {
  const n = A[0].d.length;
  const ax = dSub(A[0], C[0]), ay = dSub(A[1], C[1]), bx = dSub(B[0], C[0]), by = dSub(B[1], C[1]);
  const a2 = dAdd(dMul(ax, ax), dMul(ay, ay)), b2 = dAdd(dMul(bx, bx), dMul(by, by)), r2 = dConst(sqr(r), n);
  const ta2 = dSub(a2, r2), tb2 = dSub(b2, r2), tA = dSqrt(ta2), tB = dSqrt(tb2);
  const dot = dAdd(dMul(ax, bx), dMul(ay, by)), cross = dSub(dMul(ax, by), dMul(ay, bx));
  const den = dSub(dMul(dSqrt(a2), dSqrt(b2)), dot), rInv = recip(r);
  const gamma = dAdd(dConst(PI_I, n), dScale(dAtan(dMul(dScale(cross, -sigma), dRecip(den))), 2));
  const beta = dSub(dSub(gamma, dAtan(dScaleI(tA, rInv))), dAtan(dScaleI(tB, rInv)));
  return { len: dAdd(dAdd(tA, tB), dScaleI(beta, r)), ta2: ta2.v, tb2: tb2.v, den: den.v, beta: beta.v };
}
/** A rope from A over sheaves S1 … Sn in a row to B (see the header): its length, every quantity that
 * must be > 0 for that length to be the rope's, and each sheave's wrap β. */
function wrappedMany(A: readonly [D, D], B: readonly [D, D], S: readonly { readonly C: readonly [D, D]; readonly r: I; readonly sigma: number }[], runsClear = false) {
  const n = A[0].d.length;
  const nodes = [{ C: A, r: ZERO, sigma: 0 }, ...S, { C: B, r: ZERO, sigma: 0 }];
  const runs: { Dx: D; Dy: D; d: D; T: D; e: I }[] = [], checks: I[] = [], betas: I[] = [];
  let len = dConst(ZERO, n);
  for (let k = 0; k + 1 < nodes.length; k++) {
    const p = nodes[k]!, q = nodes[k + 1]!;
    const Dx = dSub(q.C[0], p.C[0]), Dy = dSub(q.C[1], p.C[1]), d2 = dAdd(dMul(Dx, Dx), dMul(Dy, Dy));
    const e = sub(mul(pt(p.sigma), p.r), mul(pt(q.sigma), q.r)), T2 = dSub(d2, dConst(sqr(e), n));
    checks.push(T2.v);
    const T = dSqrt(T2);
    runs.push({ Dx, Dy, d: dSqrt(d2), T, e });
    len = dAdd(len, T);
  }
  for (let i = 1; i + 1 < nodes.length; i++) {
    const { r, sigma } = nodes[i]!, a = runs[i - 1]!, b = runs[i]!;
    // Previous − Ci = −a.D, next − Ci = b.D: σ·cross = σ·((−a)×b) and (−a)·b = −dot. Near γ = 0 or 2π
    // (the two within 90°) the form above cancels, so there, when σ·cross has one sign over the box,
    // γ = 2·atan(σ·cross/(|a||b| + (−a)·b)), plus 2π where σ·cross < 0. Both are exact; each needs its denominator > 0.
    const sc = dScale(dSub(dMul(a.Dy, b.Dx), dMul(a.Dx, b.Dy)), sigma), dot = dAdd(dMul(a.Dx, b.Dx), dMul(a.Dy, b.Dy)), ab = dMul(a.d, b.d);
    const inDen = dSub(a.d, dConst(mul(pt(sigma), a.e), n)), outDen = dAdd(b.d, dConst(mul(pt(sigma), b.e), n));
    const near = dot.v[1] < 0 && (sc.v[0] > 0 || sc.v[1] < 0), den = near ? dSub(ab, dot) : dAdd(ab, dot);
    checks.push(den.v, inDen.v, outDen.v);
    const gamma = near
      ? dAdd(dConst(sc.v[1] < 0 ? mul(pt(2), PI_I) : ZERO, n), dScale(dAtan(dMul(sc, dRecip(den))), 2))
      : dAdd(dConst(PI_I, n), dScale(dAtan(dMul(dScale(sc, -1), dRecip(den))), 2));
    const beta = dSub(dSub(gamma, dScale(dAtan(dMul(a.T, dRecip(inDen))), 2)), dScale(dAtan(dMul(b.T, dRecip(outDen))), 2));
    checks.push(beta.v);
    betas.push(beta.v);
    len = dAdd(len, dScaleI(beta, r));
  }
  // Each run's distance² to every other sheave, less that sheave's r²: must be > 0 (see the header).
  const clear: { run: number; sheave: number; v: I }[] = [];
  for (let k = 0; runsClear && k < runs.length; k++) {
    const { Dx, Dy, T, e } = runs[k]!, P = nodes[k]!, inv = recip(add(sqr(Dx.v), sqr(Dy.v)));
    for (let j = 1; j + 1 < nodes.length; j++) {
      if (j === k || j === k + 1) continue;
      const Gx = sub(nodes[j]!.C[0].v, P.C[0].v), Gy = sub(nodes[j]!.C[1].v, P.C[1].v);
      const dot = add(mul(Gx, Dx.v), mul(Gy, Dy.v)), cr = sub(mul(Dx.v, Gy), mul(Dy.v, Gx));
      const along = mul(add(mul(T.v, dot), mul(e, cr)), inv);
      const across = add(mul(sub(mul(T.v, cr), mul(e, dot)), inv), mul(pt(P.sigma), P.r));
      const past = Math.max(0, -along[1], along[0] - T.v[1]);
      clear.push({ run: k, sheave: j - 1, v: sub(add(sqr(across), sqr(pt(past))), sqr(nodes[j]!.r)) });
    }
  }
  return { len, checks, betas, clear };
}

interface Traction { readonly id: string; readonly leg: ChainLeg; readonly sheave: number; readonly mu: I; readonly A: number; readonly ends: readonly { readonly sx: number; readonly ux: I; readonly uy: I; readonly mass: I }[] }
/** A slide-loaded coupling with sheave efficiencies: its one leg, the hauling end, the body's link, the unit slide direction, A, the mass. */
interface Eta { readonly leg: ChainLeg; readonly line: "a" | "b"; readonly link: string; readonly ux: I; readonly uy: I; readonly A: number; readonly mass: I | null; readonly maxPull?: number }
interface Compiled {
  readonly n: number;
  readonly moving: readonly string[];
  readonly index: ReadonlyMap<string, number>;
  readonly driver: ChainJoint;
  /** With `drivers`: each driven joint and its path in driver space; θ is then t. Null for one driver. */
  readonly drivers: readonly { readonly joint: ChainJoint; readonly from: number; readonly to: number }[] | null;
  /** F(u; θ) with gradient in u. θ is radians for an R driver. With `drivers`, ts (when given) is
   * each driver's own t, in drivers order, in place of the one θ: a cell of a paving. */
  readonly eval: (u: readonly I[], theta: I, ts?: readonly I[], valuesOnly?: boolean) => readonly D[];
  /** The same, with every joint's value (degrees for R) and the driver's row. */
  readonly full: (u: readonly I[], theta: I) => { readonly eqs: readonly D[]; readonly values: ReadonlyMap<string, D>; readonly driverRow: number };
  readonly corners: ReadonlyMap<string, readonly P2[]>;
  /** Box radius per unknown for a unit r: the chain's length scale for x and y, 1 for φ. */
  readonly scale: readonly number[];
  /** P joints that hold a rope taut: reaching their stops means slack. */
  readonly hanging: ReadonlySet<string>;
  /** Force-sign witnesses: the coupling's row (counted from the end), the body's x and y slots, the
   * slide's direction, and the sign d̂y·G must have (−1 pull, +1 push). */
  readonly signs: readonly { readonly id: string; readonly back: number; readonly sx: number; readonly sy: number; readonly dir: P2; readonly want: 1 | -1; readonly eta?: Eta }[];
  /** Friction drives: the leg, its drive sheave's index, μ, A, and each end's x slot, unit slide direction and mass. */
  readonly tractions: readonly Traction[];
  /** Hinged force-sign witnesses: the row (from the end), the body's x slot, the hinge H, the centre c on the body, k²α/g, and −1 pull or +1 push. */
  readonly hinges: readonly { readonly id: string; readonly back: number; readonly sx: number; readonly H: P2; readonly c: P2; readonly B: number; readonly want: 1 | -1 }[];
  /** Some path joint has play, a screw lash or a lead tolerance, or a sheave a radius tolerance: its roots are bands, so boxes are grown per unknown (see grow). */
  readonly band: boolean;
  /** Path joints: the compiled path and the slot of s in u. */
  readonly paths: ReadonlyMap<string, { readonly path: CompiledPath; readonly slot: number; readonly e: I }>;
  /** Screw joints: the slot of ψ (degrees) in u, the lead and the lash band. */
  readonly screws: ReadonlyMap<string, { readonly slot: number; readonly lead: I; readonly lash: I }>;
}

function compile(chain: PlanarChain, travel = 0): Compiled | { readonly halt: ChainHalt; readonly detail: string } {
  const bad = (detail: string, halt: ChainHalt = "not-square") => ({ halt, detail });
  const moving = chain.links.map((l) => l.id).filter((id) => id !== chain.ground);
  const index = new Map(moving.map((id, k) => [id, k]));
  const pathJoints = chain.joints.filter((j): j is PathJoint => j.kind === "C");
  const screwJoints = chain.joints.filter((j): j is ScrewJoint => j.kind === "H");
  const n = 3 * moving.length + pathJoints.length + screwJoints.length;
  const driver = chain.joints.find((j) => j.id === chain.driver);
  if (!driver) return bad(`no driver joint "${chain.driver}"`);
  let drivers: { joint: ChainJoint; from: number; to: number }[] | null = null;
  if (chain.drivers !== undefined) {
    const ds = chain.drivers;
    if (!Array.isArray(ds) || !ds.length || ds[0]?.joint !== chain.driver || new Set(ds.map((d) => d.joint)).size !== ds.length)
      return bad(`drivers must list distinct joints, the first being the driver "${chain.driver}"`);
    drivers = [];
    for (const d of ds) {
      const j = chain.joints.find((x) => x.id === d.joint);
      if (!j || !Number.isFinite(d.from) || !Number.isFinite(d.to)) return bad(`driver ${d.joint} names no joint or has no finite from and to`);
      drivers.push({ joint: j, from: d.from, to: d.to });
    }
  }
  const known = (id: string) => id === chain.ground || index.has(id);
  for (const j of chain.joints) if (!known(j.a) || !known(j.b) || j.a === j.b) return bad(`joint ${j.id} names an unknown or repeated link`);
  const paths = new Map<string, { path: CompiledPath; slot: number; e: I }>();
  for (const [k, j] of pathJoints.entries()) {
    if (j.closure !== "form" && !j.hold) return bad(`${j.id} is held by a spring, gravity or one rail: lift-off is not modelled`, "force-closed-contact");
    const holdBad = j.closure === "form" ? (j.hold ? "a form-closed joint takes no hold" : null) : camHoldProblem(chain, j);
    if (holdBad) return bad(`${j.id}: ${holdBad}`, "force-closed-contact");
    const kink = pathKink(j.path, j.closed);
    if (kink !== null) return bad(`${j.id}'s path turns a corner after piece ${kink}`, "track-kink");
    const path = compilePath(j.path, j.closed);
    if (!path || ![...j.point].every(Number.isFinite)) return bad(`${j.id} has a malformed path piece or point`);
    if (j.pressure && !(j.pressure.maxDeg > 0 && j.pressure.maxDeg < 90 && Math.hypot(j.pressure.along[0], j.pressure.along[1]) > 0)) return bad(`${j.id}'s pressure limit needs 0 < maxDeg < 90 and a direction`);
    // Every offset in the band must stay inside every arc: |e|·|κ| < 1 keeps the offset curve smooth.
    const e = playBand(j.play), kap = path.curvature([0, path.total[1]]);
    if (!e || !(Math.max(Math.abs(e[0]), Math.abs(e[1])) * Math.max(Math.abs(kap[0]), Math.abs(kap[1])) < 1)) return bad(`${j.id}'s play must be at least 0, or a band lo ≤ hi, and less than every arc's radius`);
    paths.set(j.id, { path, slot: 3 * moving.length + k, e });
  }
  // Screws: ψ after every path's s, in joint order (the checker lays u out the same way).
  const screws = new Map<string, { slot: number; lead: I; lash: I }>();
  for (const [k, j] of screwJoints.entries()) {
    const lash = lashBand(j.lash);
    if (!ratioOk(j.lead, true) || !lash || !(Math.hypot(j.line.dir[0], j.line.dir[1]) > 0) || ![...j.line.at, ...j.point].every(Number.isFinite))
      return bad(`${j.id} needs a finite nonzero lead, a lash of at least 0 (or a band lo ≤ hi) and a slide direction`);
    screws.set(j.id, { slot: 3 * moving.length + pathJoints.length + k, lead: asI(j.lead), lash });
  }
  const legs = chain.legs ?? [];
  for (const l of legs) {
    if (!known(l.a) || !known(l.b) || chain.joints.some((j) => j.id === l.id) || ![...l.at, ...l.to].every(Number.isFinite)) return bad(`leg ${l.id} names an unknown link or reuses a joint id`);
    if (l.over !== undefined && (Array.isArray(l.over) ? !l.over.length : !l.over) || !sheavesOf(l).every((o) => o && known(o.link) && Array.isArray(o.center) && [...o.center].every(Number.isFinite) && ratioOk(o.radius, true) && asI(o.radius)[0] > 0 && (o.turn === "cw" || o.turn === "ccw")))
      return bad(`leg ${l.id}'s sheave needs a known link, a finite centre, a radius > 0 and a turn (cw or ccw)`);
    if (!sheavesOf(l).every(etaOk)) return bad(`leg ${l.id}'s sheave efficiency must lie in (0, 1]`);
  }
  const isLeg = (id: string) => legs.some((l) => l.id === id);
  const couplings = chain.couplings ?? [];
  const hanging = new Set<string>();
  const signs: { id: string; back: number; sx: number; sy: number; dir: P2; want: 1 | -1; eta?: Eta }[] = [];
  const tractions: Traction[] = [];
  const hinges: Compiled["hinges"][number][] = [];
  for (const [k, c] of couplings.entries()) {
    if (!c.terms.length || !c.terms.every((t) => ratioOk(t.ratio, true) && (chain.joints.some((j) => j.id === t.joint) || isLeg(t.joint))) ||
      new Set(c.terms.map((t) => t.joint)).size !== c.terms.length || !ratioOk(c.offset ?? 0, false)) return bad(`coupling ${c.id} needs distinct known joints or legs with finite nonzero ratios`);
    for (const t of c.terms) if (t.drum !== undefined && (chain.joints.find((j) => j.id === t.joint)?.kind !== "R" || !drumOf(t.drum)))
      return bad(`coupling ${c.id}: a drum winds on a hinge and needs diameter, rope and turnsPerLayer > 0, whole layers ≥ 1 and wound ≥ 0`);
    for (const t of c.terms) if (t.drum?.fleet !== undefined && !fleetOf(chain, t.joint, t.drum.fleet))
      return bad(`coupling ${c.id}: a drum's fleet needs its hinge on the ground, a finite sheave centre, radius ≥ 0, axial and a limit in (0°, 90°)`);
    if (c.traction !== undefined) {
      const t = c.traction, why = (m: string) => bad(`coupling ${c.id}'s traction ${m}`, "wrap-traction-slip");
      const leg = c.terms.length === 1 ? legs.find((l) => l.id === c.terms[0]!.joint) : undefined;
      if (!t || !leg || !(asI(c.terms[0]!.ratio)[0] > 0) || c.force !== undefined || c.taut !== undefined || leg.a === leg.b) return why("needs one leg term with a positive ratio between two bodies, and no taut or force beside it");
      const list = sheavesOf(leg), at = t.sheave ?? 0;
      if (!Number.isInteger(at) || at < 0 || at >= list.length) return why("names no sheave of its leg");
      if (!ratioOk(t.mu, false) || !(asI(t.mu)[0] >= 0)) return why("needs a declared μ ≥ 0");
      if (!(typeof t.maxAccelG === "number" && t.maxAccelG >= 0 && t.maxAccelG < 1)) return why("needs maxAccelG (0 ≤ a < 1)");
      const drive = t.drive === undefined ? undefined : couplings.find((o) => o.id === t.drive);
      if (t.drive !== undefined && (!drive || drive === c)) return why(`names no other coupling ${t.drive} as its drive`);
      const ends: Traction["ends"][number][] = [];
      for (const [side, link] of [[t.a, leg.a], [t.b, leg.b]] as const) {
        const body = chain.joints.find((j) => j.id === side?.on);
        const isDriven = (id: string) => id === chain.driver || (chain.drivers ?? []).some((d) => d.joint === id);
        if (!side || !body || body.kind !== "P" || body.a !== chain.ground || body.b !== link || isDriven(body.id) || (body.stops?.min === undefined && body.stops?.max === undefined)
          || !ratioOk(side.mass, true) || !(asI(side.mass)[0] > 0)) return why(`end ${side?.on}: an undriven ground slide with a stop carrying the leg's end, and a mass > 0`);
        // Only the rope holds the body along its slide: no other joint, leg or sheave on it, and no coupling but this and its drive.
        const alone = chain.joints.every((j) => j === body || (j.a !== link && j.b !== link))
          && legs.every((l) => (l === leg ? !list.some((o) => o.link === link) : l.a !== link && l.b !== link && !sheavesOf(l).some((o) => o.link === link)))
          && couplings.every((o) => o === c || o === drive || o.terms.every((q) => q.joint !== body.id && q.joint !== leg.id));
        if (!alone) return why(`end ${body.id}: the body must be held along its slide by this rope alone`);
        const len = sqrtI(add(sqr(pt(body.line.dir[0])), sqr(pt(body.line.dir[1])))), inv = recip(len);
        hanging.add(body.id);
        ends.push({ sx: 3 * index.get(link)!, ux: mul(pt(body.line.dir[0]), inv), uy: mul(pt(body.line.dir[1]), inv), mass: asI(side.mass) });
      }
      tractions.push({ id: c.id, leg, sheave: at, mu: asI(t.mu), A: t.maxAccelG, ends });
      continue;
    }
    if (c.force !== undefined) {
      const f = c.force;
      if (f.carries === "both" && f.on === undefined && f.maxAccelG === undefined && !c.taut) continue;
      if (f.carries !== "pull" && f.carries !== "push") return bad(`coupling ${c.id}'s force carries pull, push or both (both with nothing else)`);
      const body = chain.joints.find((j) => j.id === f.on), want = f.carries === "pull" ? -1 : 1;
      if (body?.kind === "R" && f.centre !== undefined) {
        const why = (m: string) => bad(`coupling ${c.id}'s ${f.carries} on hinge ${body.id} ${m}`, "wrap-sign-unproven");
        const driven = body.id === chain.driver || (chain.drivers ?? []).some((d) => d.joint === body.id);
        if (body.a !== chain.ground || driven || (body.stops?.min === undefined && body.stops?.max === undefined) || c.taut) return why("needs an undriven hinge on the ground with a stop, and no taut");
        const myLegs = c.terms.filter((t) => isLeg(t.joint)), link = body.b;
        const alone = chain.joints.every((j) => j === body || (j.a !== link && j.b !== link))
          && legs.every((l) => (l.a !== link && l.b !== link && !sheavesOf(l).some((o) => o.link === link)) || myLegs.some((t) => t.joint === l.id))
          && couplings.every((o, m) => m === k || o.terms.every((t) => t.joint !== body.id && !myLegs.some((q) => q.joint === t.joint)));
        if (!alone || !myLegs.length || !myLegs.every((t) => asI(t.ratio)[0] > 0)) return why("needs its body held about the hinge by this coupling's legs alone, each with a positive ratio");
        if (myLegs.some((t) => sheavesOf(legs.find((l) => l.id === t.joint)!).some((o) => o.efficiency !== undefined)) || f.line !== undefined || f.mass !== undefined || f.maxPull !== undefined)
          return why("with sheave efficiencies or a line pull: not modelled on a hinge");
        const k2 = f.gyration, al = f.maxAngAccel;
        if (!(Array.isArray(f.centre) && f.centre.length === 2 && f.centre.every(Number.isFinite)) || !(typeof k2 === "number" && Number.isFinite(k2) && k2 >= 0)
          || !(typeof al === "number" && Number.isFinite(al) && al >= 0) || f.maxAccelG !== undefined) return why("needs a finite centre, gyration ≥ 0 and maxAngAccel ≥ 0 (and no maxAccelG)");
        hanging.add(body.id);
        hinges.push({ id: c.id, back: couplings.length - k, sx: 3 * index.get(link)!, H: [body.at.a[0], body.at.a[1]], c: [f.centre[0], f.centre[1]],
          B: mul(mul(sqr(pt(k2)), pt(al)), recip(pt(9780)))[1], want });
        continue;
      }
      const len = body?.kind === "P" ? Math.hypot(body.line.dir[0], body.line.dir[1]) : 0;
      const driven = (id: string) => id === chain.driver || (chain.drivers ?? []).some((d) => d.joint === id);
      const myLegs = c.terms.filter((t) => isLeg(t.joint));
      // Only this coupling's legs may hold the body along its slide: no other joint, leg or coupling term.
      const alone = body && chain.joints.every((j) => j === body || (j.a !== body.b && j.b !== body.b))
        && legs.every((l) => (l.a !== body.b && l.b !== body.b && !sheavesOf(l).some((o) => o.link === body.b)) || myLegs.some((t) => t.joint === l.id))
        && couplings.every((o, m) => m === k || o.terms.every((t) => t.joint !== body.id && !myLegs.some((q) => q.joint === t.joint)));
      if (!body || body.kind !== "P" || body.a !== chain.ground || driven(body.id) || (body.stops?.min === undefined && body.stops?.max === undefined) || (c.taut && c.taut.hangsOn !== body.id))
        return bad(`coupling ${c.id}'s ${f.carries} needs on: an undriven slide on the ground with a stop`, "wrap-sign-unproven");
      if (!alone || !myLegs.length || !myLegs.every((t) => asI(t.ratio)[0] > 0))
        return bad(`coupling ${c.id}: the body on ${body.id} must be held along its slide by this coupling's legs alone, each with a positive ratio`, "wrap-sign-unproven");
      const g = f.maxAccelG;
      if (!(typeof g === "number" && g >= 0 && g < 1 && g * len * (1 + 1e-12) < Math.abs(body.line.dir[1])))
        return bad(`coupling ${c.id}: maxAccelG (0 ≤ a < 1) must be declared and below the slide's vertical share, or gravity may not load it`, "wrap-sign-unproven");
      hanging.add(body.id);
      const slot = 3 * index.get(body.b)!;
      // Sheave efficiencies, or a line pull asked for: one leg of ratio 1, its run tensions read (see the header).
      const myLeg = myLegs.length === 1 ? legs.find((l) => l.id === myLegs[0]!.joint) : undefined;
      let eta: Eta | undefined;
      if (myLegs.some((t) => sheavesOf(legs.find((l) => l.id === t.joint)!).some((o) => o.efficiency !== undefined)) || f.line !== undefined || f.mass !== undefined || f.maxPull !== undefined) {
        const r = asI(myLegs[0]!.ratio);
        if (!myLeg || myLegs.length !== 1 || r[0] !== 1 || r[1] !== 1 || (f.line !== undefined && f.line !== "a" && f.line !== "b")
          || (f.mass !== undefined && (!ratioOk(f.mass, true) || !(asI(f.mass)[0] > 0))) || (f.maxPull !== undefined && !(Number.isFinite(f.maxPull) && f.maxPull > 0)) || (f.maxPull !== undefined && f.mass === undefined))
          return bad(`coupling ${c.id}: sheave efficiencies and a line pull need one leg term of ratio 1, line a or b, a mass > 0 and maxPull > 0 with it`, "wrap-sign-unproven");
        const inv = recip(sqrtI(add(sqr(pt(body.line.dir[0])), sqr(pt(body.line.dir[1])))));
        eta = { leg: myLeg, line: f.line ?? "a", link: body.b, ux: mul(pt(body.line.dir[0]), inv), uy: mul(pt(body.line.dir[1]), inv), A: g, mass: f.mass === undefined ? null : asI(f.mass), ...(f.maxPull !== undefined ? { maxPull: f.maxPull } : {}) };
      }
      signs.push({ id: c.id, back: couplings.length - k, sx: slot, sy: slot + 1, dir: [body.line.dir[0], body.line.dir[1]], want, ...(eta ? { eta } : {}) });
      continue;
    }
    if (!c.terms.some((t) => isLeg(t.joint)) && !c.taut) continue;
    const hang = chain.joints.find((j) => j.id === c.taut?.hangsOn);
    if (!hang || hang.kind !== "P" || (hang.stops?.min === undefined && hang.stops?.max === undefined))
      return bad(`rope ${c.id} names no hanging body on a slide with a stop to keep it taut`, "wrap-tension-undeclared");
    hanging.add(hang.id);
  }
  const rows = 2 * chain.joints.length + screwJoints.length + (drivers?.length ?? 1) + couplings.length;
  if (rows !== n) return bad(`${n} unknowns but ${rows} equations: not a ${drivers ? `${drivers.length}-input` : "one-input"} chain`);
  const corners = new Map<string, P2[]>();
  const note = (id: string, p: P2) => { if (id !== chain.ground) corners.set(id, [...(corners.get(id) ?? []), p]); };
  for (const j of chain.joints) {
    if (j.kind === "R") { note(j.a, j.at.a); note(j.b, j.at.b); } else if (j.kind === "P" || j.kind === "H") { note(j.a, j.line.at); note(j.b, j.point); } else note(j.b, j.point);
  }
  for (const l of chain.links) if (l.corners?.length && l.id !== chain.ground) corners.set(l.id, [...l.corners]);
  const evaluate = (u: readonly I[], theta: I, ts?: readonly I[], valuesOnly = false): D[] => {
    // F(m) needs no derivatives: the same equations with zero-width gradients give the same values.
    const width = valuesOnly ? 0 : n;
    const v = (i: number): D => ({ v: u[i]!, d: Array.from({ length: width }, (_, k) => (k === i ? ONE : ZERO)) });
    const frames = new Map<string, { x: D; y: D; phi: D; c: D; s: D }>();
    for (const [id, k] of index) {
      const phi = v(3 * k + 2);
      frames.set(id, { x: v(3 * k), y: v(3 * k + 1), phi, c: dCos(phi), s: dSin(phi) });
    }
    const c0 = (x: number) => dConst(pt(x), width);
    const world = (id: string, p: P2): [D, D] => {
      const f = frames.get(id);
      if (!f) return [c0(p[0]), c0(p[1])];
      return [dAdd(f.x, dSub(dScale(f.c, p[0]), dScale(f.s, p[1]))), dAdd(f.y, dAdd(dScale(f.s, p[0]), dScale(f.c, p[1])))];
    };
    /** A point given in a's frame by duals (a path point that moves with s). */
    const worldD = (id: string, gx: D, gy: D): [D, D] => {
      const f = frames.get(id);
      if (!f) return [gx, gy];
      return [dAdd(f.x, dSub(dMul(f.c, gx), dMul(f.s, gy))), dAdd(f.y, dAdd(dMul(f.s, gx), dMul(f.c, gy)))];
    };
    const angle = (id: string) => frames.get(id)?.phi ?? c0(0);
    const dirOf = (id: string, d: P2): [D, D] => {
      const f = frames.get(id);
      if (!f) return [c0(d[0]), c0(d[1])];
      return [dSub(dScale(f.c, d[0]), dScale(f.s, d[1])), dAdd(dScale(f.s, d[0]), dScale(f.c, d[1]))];
    };
    const eqs: D[] = [];
    const values = new Map<string, D>();
    let driverRow = -1;
    /** The driver row's target for j, in solver units (radians for R), or null if j isn't driven.
     * One driver: θ. Several: from + θ·(to − from), θ being t, or each driver's own t from ts. */
    const target = (j: ChainJoint): I | null => {
      if (!drivers) return j === driver ? theta : null;
      const k = drivers.findIndex((x) => x.joint === j), d = drivers[k];
      if (!d) return null;
      const v = add(pt(d.from), mul(ts ? ts[k]! : theta, sub(pt(d.to), pt(d.from))));
      return j.kind === "R" ? mul(v, DEG_TO_RAD) : v;
    };
    for (const j of chain.joints) {
      const tgt = target(j);
      const rel = dSub(angle(j.b), angle(j.a));
      if (j.kind === "C") {
        const { path, slot, e } = paths.get(j.id)!;
        const s = v(slot), [px, py] = path.at(s.v), [tx, ty] = path.tangent(s.v);
        // With play e ∈ [lo, hi]: Γ(s) + e·n(s), whose s-derivative is (1 − e·κ)·Γ′(s).
        const off = e[0] !== 0 || e[1] !== 0, f = off ? sub(pt(1), mul(e, path.curvature(s.v))) : pt(1);
        const gx = off ? add(px, mul(e, neg(ty))) : px, gy = off ? add(py, mul(e, tx)) : py, fx = mul(tx, f), fy = mul(ty, f);
        const [ax, ay] = worldD(j.a, { v: gx, d: s.d.map((x) => mul(x, fx)) }, { v: gy, d: s.d.map((x) => mul(x, fy)) });
        const [bx, by] = world(j.b, j.point);
        eqs.push(dSub(ax, bx), dSub(ay, by));
        if (tgt) driverRow = eqs.length, eqs.push(dSub(s, dConst(tgt, width)));
        values.set(j.id, s);
      } else if (j.kind === "R") {
        const [ax, ay] = world(j.a, j.at.a), [bx, by] = world(j.b, j.at.b);
        eqs.push(dSub(ax, bx), dSub(ay, by));
        if (tgt) driverRow = eqs.length, eqs.push(dSub(rel, dConst(tgt, width)));
        values.set(j.id, dScaleI(rel, RAD_TO_DEG));
      } else {
        const len = Math.hypot(j.line.dir[0], j.line.dir[1]);
        const [dx, dy] = dirOf(j.a, [j.line.dir[0] / len, j.line.dir[1] / len]);
        const [qx, qy] = world(j.a, j.line.at), [px, py] = world(j.b, j.point);
        const vx = dSub(px, qx), vy = dSub(py, qy);
        eqs.push(dSub(dMul(dx, vy), dMul(dy, vx)));
        eqs.push(dSub(rel, dConst(mul(pt(j.angleDeg ?? 0), DEG_TO_RAD), width)));
        const travel = dAdd(dMul(dx, vx), dMul(dy, vy));
        if (j.kind === "H") {
          // 360·(travel − e) − lead·ψ = 0: every constant exact, so no 1/360 to round.
          const { slot, lead, lash } = screws.get(j.id)!, psi = v(slot);
          eqs.push(dSub(dSub(dScale(travel, 360), dScaleI(psi, lead)), dConst(mul(pt(360), lash), width)));
          if (tgt) driverRow = eqs.length, eqs.push(dSub(psi, dConst(tgt, width)));
          values.set(j.id, psi);
          continue;
        }
        if (tgt) driverRow = eqs.length, eqs.push(dSub(travel, dConst(tgt, width)));
        values.set(j.id, travel);
      }
    }
    for (const l of legs) {
      if (Array.isArray(l.over)) {
        values.set(l.id, wrappedMany(world(l.a, l.at), world(l.b, l.to), sheavesOf(l).map((o) => ({ C: world(o.link, o.center), r: asI(o.radius), sigma: o.turn === "ccw" ? 1 : -1 }))).len);
        continue;
      }
      if (l.over) {
        const o = l.over as ChainSheave;
        values.set(l.id, wrapped(world(l.a, l.at), world(l.b, l.to), world(o.link, o.center), asI(o.radius), o.turn === "ccw" ? 1 : -1).len);
        continue;
      }
      const [ax, ay] = world(l.a, l.at), [bx, by] = world(l.b, l.to);
      const dx = dSub(bx, ax), dy = dSub(by, ay), sq = dAdd(dMul(dx, dx), dMul(dy, dy));
      const len = sqrtI(sq.v), half = mul(pt(0.5), recip(len));
      values.set(l.id, { v: len, d: sq.d.map((x) => mul(half, x)) });
    }
    for (const c of couplings) {
      let row = dConst(neg(asI(c.offset ?? 0)), width);
      for (const t of c.terms) {
        const v = values.get(t.joint)!, dm = t.drum ? drumOf(t.drum) : null;
        if (!dm) { row = dAdd(row, dScaleI(v, asI(t.ratio))); continue; }
        // The rope wound on: n = wound + θ°/360 turns; its slope per degree is 2π·ρk/360 over the layers reached.
        const per = recip(pt(360)), w = drumWound(dm, add(dm.w, mul(v.v, per))), k = mul(w.slope, per);
        row = dAdd(row, dScaleI({ v: w.len, d: v.d.map((x) => mul(x, k)) }, asI(t.ratio)));
      }
      eqs.push(row);
    }
    // Several driver rows: no single row is "the" driver's (chainSlope declines).
    last = { values, driverRow: drivers ? -1 : driverRow };
    return eqs;
  };
  let last: { values: ReadonlyMap<string, D>; driverRow: number } = { values: new Map(), driverRow: -1 };
  const full = (u: readonly I[], theta: I) => { const eqs = evaluate(u, theta); return { eqs, ...last }; };
  // Boxes grow in r for φ (radians) and r·L for x and y, so a chain drawn in mm certifies
  // with the same steps as one drawn in m. L is the largest joint coordinate in the chain,
  // or, for a slide driver, the largest driver value the run reaches (a slide on a line
  // through the origin has no other length in it).
  let L = travel;
  for (const j of chain.joints) {
    for (const p of j.kind === "R" ? [j.at.a, j.at.b] : j.kind === "P" || j.kind === "H" ? [j.line.at, j.point] : [j.point]) L = Math.max(L, Math.abs(p[0]), Math.abs(p[1]));
    if (j.kind === "C") for (const q of j.path) L = Math.max(L, ...(q.kind === "line" ? [...q.from, ...q.to] : [q.center[0], q.center[1]]).map((x) => Math.abs(x) + (q.kind === "arc" ? q.radius : 0)));
  }
  const len = Math.max(1, L);
  const scale = Array.from({ length: n }, (_, i) => (i < 3 * moving.length && i % 3 === 2 ? 1 : len));
  // ψ in degrees moves 360/|lead| times the nut's travel: its box radius follows, so a box that
  // holds the nut's travel holds the screw's angle.
  for (const q of screws.values()) scale[q.slot] = (360 * len) / Math.min(Math.abs(q.lead[0]), Math.abs(q.lead[1]));
  const band = [...paths.values()].some((q) => q.e[0] < q.e[1]) || [...screws.values()].some((q) => q.lash[0] < q.lash[1] || q.lead[0] < q.lead[1])
    || legs.some((l) => sheavesOf(l).some((o) => asI(o.radius)[0] < asI(o.radius)[1]))
    || couplings.some((c) => c.terms.some((t) => t.drum && [t.drum.diameter, t.drum.rope, t.drum.turnsPerLayer, t.drum.wound ?? 0].some((x) => asI(x)[0] < asI(x)[1])));
  return { n, moving, index, driver, drivers, eval: evaluate, full, corners, scale, hanging, signs, tractions, hinges, paths, screws, band };
}

/** Driver values (degrees for R) as an interval in solver units. */
const driverI = (c: Compiled, lo: number, hi: number): I => (c.drivers ? [lo, hi] : c.driver.kind === "R" ? mul([lo, hi], DEG_TO_RAD) : [lo, hi]);
const driverF = (c: Compiled, t: number) => (c.drivers ? t : c.driver.kind === "R" ? (t * Math.PI) / 180 : t);

/**
 * Gaussian elimination with partial pivoting, once for every right-hand side (each column is
 * overwritten with its solution). Every column sees the same pivots, multipliers and operation
 * order as a single solve of it would, so each result is bit for bit what solve gives.
 */
function solveColumns(A: number[][], columns: number[][]): number[][] | null {
  const n = A.length, M = A.map((row) => row.slice());
  for (let col = 0; col < n; col++) {
    let p = col;
    for (let r = col + 1; r < n; r++) if (abs(M[r]![col]!) > abs(M[p]![col]!)) p = r;
    if (!(abs(M[p]![col]!) > 1e-300)) return null;
    [M[col], M[p]] = [M[p]!, M[col]!];
    for (const b of columns) [b[col], b[p]] = [b[p]!, b[col]!];
    for (let r = col + 1; r < n; r++) {
      const f = M[r]![col]! / M[col]![col]!;
      for (let k = col; k < n; k++) M[r]![k]! -= f * M[col]![k]!;
      for (const b of columns) b[r]! -= f * b[col]!;
    }
  }
  for (const x of columns) {
    for (let r = n - 1; r >= 0; r--) {
      let v = x[r]!;
      for (let k = r + 1; k < n; k++) v -= M[r]![k]! * x[k]!;
      x[r] = v / M[r]![r]!;
    }
    if (!x.every(isFin)) return null;
  }
  return columns;
}

function solve(A: number[][], b: number[]): number[] | null {
  return solveColumns(A, [b.slice()])?.[0] ?? null;
}

function floatJ(c: Compiled, u: readonly number[], theta: number, ts?: readonly number[]) {
  const eqs = c.eval(u.map(pt), pt(theta), ts?.map(pt));
  return { F: eqs.map((e) => mid(e.v)), J: eqs.map((e) => e.d.map(mid)) };
}

/** Untrusted float Newton, warm-started on the branch. */
function newton(c: Compiled, theta: number, u0: readonly number[], ts?: readonly number[]): number[] | null {
  let u = [...u0];
  for (let it = 0; it < 60; it++) {
    const { F, J } = floatJ(c, u, theta, ts);
    const step = solve(J, F);
    if (!step) return null;
    u = u.map((x, i) => x - step[i]!);
    if (Math.max(...step.map(Math.abs)) < 1e-15 * Math.max(1, ...u.map(Math.abs))) break;
  }
  const { F } = floatJ(c, u, theta, ts);
  return u.every(Number.isFinite) && Math.max(...F.map(Math.abs)) < 1e-9 ? u : null;
}

function inverse(A: number[][]): number[][] | null {
  const n = A.length;
  const cols = solveColumns(A, Array.from({ length: n }, (_, k) => Array.from({ length: n }, (_, i) => (i === k ? 1 : 0))));
  return cols && Array.from({ length: n }, (_, i) => cols.map((col) => col[i]!));
}

/** Y·F(m, Θ), once per (m, Θ, Y): every box tried around the same m reuses it. F(m) is value-only. */
function computeYF(c: Compiled, theta: I, m: readonly number[], Y: readonly (readonly number[])[], ts?: readonly I[]): I[] {
  const n = c.n, Fm = c.eval(m.map(pt), theta, ts, true).map((e) => e.v), yf: I[] = [];
  for (let i = 0; i < n; i++) {
    const yi = Y[i]!;
    let acc: I = ZERO;
    for (let k = 0; k < n; k++) acc = add(acc, mul(pt(yi[k]!), Fm[k]!));
    yf.push(acc);
  }
  return yf;
}

/**
 * Contract the proven enclosure: every root in X lies in K(X′) ∩ X′ for any X′ ⊆ X holding it,
 * so iterating from K ∩ X stays an enclosure and shrinks quadratically. K itself is first-order
 * in X, which matters when an unknown (a path's s) sweeps a long way over a short segment.
 */
function tighten(c: Compiled, theta: I, K: readonly I[], X: readonly I[], Y: readonly (readonly number[])[], ts?: readonly I[], passes = 3): I[] {
  let z: I[] = K.map((k, i) => [max(k[0], X[i]![0]), min(k[1], X[i]![1])]);
  for (let pass = 0; pass < passes; pass++) {
    const m = z.map(mid);
    const next = krawczyk(c, theta, m, computeYF(c, theta, m, Y, ts), z, Y, false, ts);
    if (!next) break;
    const met: I[] = next.map((k, i) => [max(k[0], z[i]![0]), min(k[1], z[i]![1])]);
    if (met.some((x) => !(x[0] <= x[1]))) break;
    // A pass that changes nothing would repeat itself exactly: stop.
    const same = met.every((x, i) => Object.is(x[0], z[i]![0]) && Object.is(x[1], z[i]![1]));
    z = met;
    if (same) break;
  }
  return z;
}

/**
 * K(X) over θ, given yf = Y·F(m, Θ) (computeYF). Strict (the proof): null unless K ⊂ int X. Not
 * strict: the image, for contraction. X − m holds 0 whenever m ∈ X, and adding an interval that
 * holds 0 never narrows an outward-rounded sum, so when m − yf is already not inside X[i] no K is:
 * a strict call can stop before evaluating J(X). The arithmetic order is the one-shot form's.
 */
function krawczyk(c: Compiled, theta: I, m: readonly number[], yf: readonly I[], X: readonly I[], Y: readonly (readonly number[])[], strict = true, ts?: readonly I[]): I[] | null {
  const n = c.n;
  const base = yf.map((y, i) => sub(pt(m[i]!), y));
  if (strict && X.every((x, i) => x[0] <= m[i]! && m[i]! <= x[1]) && !base.every((b, i) => inside(b, X[i]!))) return null;
  const JX = c.eval(X, theta, ts).map((e) => e.d);
  const dx = X.map((x, j) => sub(x, pt(m[j]!)));
  const K: I[] = [];
  for (let i = 0; i < n; i++) {
    const yi = Y[i]!;
    let acc: I = base[i]!;
    for (let j = 0; j < n; j++) {
      let cij: I = i === j ? ONE : ZERO;
      for (let k = 0; k < n; k++) cij = sub(cij, mul(pt(yi[k]!), JX[k]![j]!));
      acc = add(acc, mul(cij, dx[j]!));
    }
    if (strict && !inside(acc, X[i]!)) return null;
    K.push(acc);
  }
  return K;
}

const box = (m: readonly number[], r: number, scale: readonly number[]): I[] => m.map((x, i) => [x - r * scale[i]!, x + r * scale[i]!]);

/**
 * ε-inflation for band roots (a roller with play): a uniform box wide enough for the band in one
 * unknown is far too wide in the others. Grow X to the hull of X and its Krawczyk image, plus a
 * tenth, a few times, and keep the first X whose image lies strictly inside it. Any such X proves
 * a unique root there, so the choice of X only affects whether a proof is found.
 */
function grow(c: Compiled, theta: I, m: readonly number[], yf: readonly I[], X0: readonly I[], Y: readonly (readonly number[])[], ts?: readonly I[]): { X: I[]; K: I[] } | null {
  let X = X0.map((x) => [x[0], x[1]] as I);
  for (let k = 0; k < 6; k++) {
    const K = krawczyk(c, theta, m, yf, X, Y, false, ts);
    if (!K || !K.every((x) => isFin(x[0]) && isFin(x[1]))) return null;
    X = X.map((x, i) => { const lo = min(x[0], K[i]![0]), hi = max(x[1], K[i]![1]), w = 0.1 * (hi - lo) + 1e-12 * (1 + abs(m[i]!)); return [lo - w, hi + w] as I; });
    const K2 = krawczyk(c, theta, m, yf, X, Y, true, ts);
    if (K2) return { X, K: K2 };
  }
  return null;
}

/**
 * Band chains (play, lash, a lead tolerance): a box only proves a root once it is about as wide as
 * the band, so climbing the radius ladder from 1e-9 retries grow on every rung below that, the bulk
 * of the time. Remember the rung that last worked for this compiled chain and start two rungs below
 * it. The starting box only decides whether and how fast a proof is found: every box the ladder
 * accepts still passes the same Krawczyk test, so soundness is untouched.
 */
const rungs = new WeakMap<Compiled, { segment: number; point: number }>();
function remember(c: Compiled, kind: "segment" | "point", r: number): void {
  const h = rungs.get(c) ?? { segment: 0, point: 0 };
  rungs.set(c, { ...h, [kind]: r });
}

/** The root at one driver value, in a tiny box strictly inside `within`. */
function pointRoot(c: Compiled, t: number, guess: readonly number[], within: readonly I[]): I[] | null {
  const m = newton(c, driverF(c, t), guess);
  if (!m) return null;
  const Y = inverse(floatJ(c, m, driverF(c, t)).J);
  if (!Y) return null;
  const theta = driverI(c, t, t), yf = computeYF(c, theta, m, Y);
  // Up to the segment box itself: with an interval ratio or offset the end root is a band.
  const hint = c.band ? rungs.get(c) : undefined;
  for (let r = hint ? Math.max(1e-12, hint.point / 16) : 1e-12; r < 0.5; r *= 4) {
    const X = box(m, r, c.scale);
    if (!X.every((x, i) => inside(x, within[i]!))) return null;
    const K = krawczyk(c, theta, m, yf, X, Y);
    if (K) { if (c.band) remember(c, "point", r); return K; }
    const g = c.band ? grow(c, theta, m, yf, X, Y) : null;
    if (g && g.X.every((x, i) => inside(x, within[i]!))) { remember(c, "point", r); return g.K; }
  }
  return null;
}

const MARGIN = 2 ** -36;
const publish = (u: readonly I[], X: readonly I[]): I[] => u.map((x, i) => {
  const w = MARGIN * Math.max(1, Math.abs(x[0]), Math.abs(x[1])), b = X[i]!;
  return [Math.max(b[0], x[0] - w), Math.min(b[1], x[1] + w)] as I;
});

function certifySegment(c: Compiled, lo: number, hi: number, endAt: number, m: readonly number[], joinAt: readonly I[] | undefined) {
  const theta = driverI(c, lo, hi);
  const Y = inverse(floatJ(c, m, driverF(c, (lo + hi) / 2)).J);
  if (!Y) return null;
  let unjoined = false;
  const yf = computeYF(c, theta, m, Y);
  const hint = c.band ? rungs.get(c) : undefined;
  for (let r = hint ? Math.max(1e-9, hint.segment / 16) : 1e-9; r < 0.5; r *= 4) {
    let X = box(m, r, c.scale), K = krawczyk(c, theta, m, yf, X, Y);
    if (!K && c.band) { const g = grow(c, theta, m, yf, X, Y); if (g) ({ X, K } = g); }
    if (!K) continue;
    if (c.band) remember(c, "segment", r);
    // Same branch: the previous root at the shared value must lie in this box, where the root is unique.
    if (joinAt && !joinAt.every((e, i) => inside(e, X[i]!))) { unjoined = true; continue; }
    const end = pointRoot(c, endAt, m, X);
    // Publish with a margin: widening an enclosure is always sound, and near a fold the checker's
    // own contraction settles a hair (≈2^-39) from ours; 2^-36 relative keeps it inside.
    if (end) return { K: publish(tighten(c, theta, K, X, Y), X), X, end: publish(end, X) };
  }
  return unjoined ? "unjoined" as const : null;
}

function readSegment(chain: PlanarChain, c: Compiled, from: number, to: number, K: I[], X: I[], end: I[]): ChainSegment {
  const pose = (id: string) => {
    const k = c.index.get(id);
    return k === undefined ? { x: ZERO, y: ZERO, phi: ZERO } : { x: K[3 * k]!, y: K[3 * k + 1]!, phi: K[3 * k + 2]! };
  };
  const poses: Record<string, LinkPoseBox> = {};
  for (const id of c.moving) {
    const p = pose(id), cs = cosI(p.phi), sn = sinI(p.phi);
    let bx: I | null = null, by: I | null = null;
    for (const q of c.corners.get(id) ?? [[0, 0] as P2]) {
      const wx = add(p.x, sub(mul(cs, pt(q[0])), mul(sn, pt(q[1]))));
      const wy = add(p.y, add(mul(sn, pt(q[0])), mul(cs, pt(q[1]))));
      bx = bx ? [Math.min(bx[0], wx[0]), Math.max(bx[1], wx[1])] : wx;
      by = by ? [Math.min(by[0], wy[0]), Math.max(by[1], wy[1])] : wy;
    }
    poses[id] = { x: p.x, y: p.y, deg: mul(p.phi, RAD_TO_DEG), box: { x: bx!, y: by! } };
  }
  const joints: Record<string, I> = {};
  const legs: Record<string, I> = {};
  for (const l of chain.legs ?? []) {
    const a = pose(l.a), b = pose(l.b);
    const w = (p: typeof a, q: P2): [I, I] => {
      const cs = cosI(p.phi), sn = sinI(p.phi);
      return [add(p.x, sub(mul(cs, pt(q[0])), mul(sn, pt(q[1])))), add(p.y, add(mul(sn, pt(q[0])), mul(cs, pt(q[1]))))];
    };
    if (l.over) { legs[l.id] = sheaveAt(c, K, l).len.v; continue; }
    const [ax, ay] = w(a, l.at), [bx, by] = w(b, l.to), dx = sub(bx, ax), dy = sub(by, ay);
    legs[l.id] = sqrtI(add(mul(dx, dx), mul(dy, dy)));
  }
  for (const j of chain.joints) {
    const a = pose(j.a), b = pose(j.b);
    if (j.kind === "C") { joints[j.id] = K[c.paths.get(j.id)!.slot]!; continue; }
    if (j.kind === "H") { joints[j.id] = K[c.screws.get(j.id)!.slot]!; continue; }
    if (j.kind === "R") { joints[j.id] = mul(sub(b.phi, a.phi), RAD_TO_DEG); continue; }
    const len = Math.hypot(j.line.dir[0], j.line.dir[1]), d: P2 = [j.line.dir[0] / len, j.line.dir[1] / len];
    const w = (p: typeof a, q: P2): [I, I] => {
      const cs = cosI(p.phi), sn = sinI(p.phi);
      return [add(p.x, sub(mul(cs, pt(q[0])), mul(sn, pt(q[1])))), add(p.y, add(mul(sn, pt(q[0])), mul(cs, pt(q[1]))))];
    };
    const ca = cosI(a.phi), sa = sinI(a.phi);
    const dx = sub(mul(ca, pt(d[0])), mul(sa, pt(d[1]))), dy = add(mul(sa, pt(d[0])), mul(ca, pt(d[1])));
    const [px, py] = w(b, j.point), [qx, qy] = w(a, j.line.at);
    joints[j.id] = add(mul(dx, sub(px, qx)), mul(dy, sub(py, qy)));
  }
  return { from, to, u: K, poses, joints, ...(chain.legs?.length ? { legs } : {}), box: X, end };
}

/** A sheave leg over a pose enclosure u, in plain intervals. */
function sheaveAt(c: Compiled, u: readonly I[], l: ChainLeg) {
  const w = (id: string, q: P2): [D, D] => {
    const k = c.index.get(id);
    if (k === undefined) return [dConst(pt(q[0]), 0), dConst(pt(q[1]), 0)];
    const x = u[3 * k]!, y = u[3 * k + 1]!, cs = cosI(u[3 * k + 2]!), sn = sinI(u[3 * k + 2]!);
    return [dConst(add(x, sub(mul(cs, pt(q[0])), mul(sn, pt(q[1])))), 0), dConst(add(y, add(mul(sn, pt(q[0])), mul(cs, pt(q[1])))), 0)];
  };
  if (Array.isArray(l.over)) return wrappedMany(w(l.a, l.at), w(l.b, l.to), sheavesOf(l).map((o) => ({ C: w(o.link, o.center), r: asI(o.radius), sigma: o.turn === "ccw" ? 1 : -1 })), true);
  const o = l.over as ChainSheave, s = wrapped(w(l.a, l.at), w(l.b, l.to), w(o.link, o.center), asI(o.radius), o.turn === "ccw" ? 1 : -1);
  return { len: s.len, checks: [s.ta2, s.tb2, s.den, s.beta], betas: [s.beta], clear: [] };
}

/** A point on a link over the enclosure u, in plain intervals. */
function worldAt(c: Compiled, u: readonly I[], id: string, q: P2): [I, I] {
  const k = c.index.get(id);
  if (k === undefined) return [pt(q[0]), pt(q[1])];
  const cs = cosI(u[3 * k + 2]!), sn = sinI(u[3 * k + 2]!);
  return [add(u[3 * k]!, sub(mul(cs, pt(q[0])), mul(sn, pt(q[1])))), add(u[3 * k + 1]!, add(mul(sn, pt(q[0])), mul(cs, pt(q[1]))))];
}
/** One axle: the same link and centre. */
const sameAxle = (a: { link: string; center: P2 }, b: { link: string; center: P2 }) => a.link === b.link && a.center[0] === b.center[0] && a.center[1] === b.center[1];
/** Sheave discs apart across the chain, and every run of every leg clear of the other legs' sheaves (see the header). */
function acrossLegs(chain: PlanarChain, c: Compiled, u: readonly I[]): [ChainHalt, string] | null {
  const legs = chain.legs ?? [];
  const all: { leg: string; k: number; o: ChainSheave; C: [I, I]; r: I }[] = [];
  for (const l of legs) for (const [k, o] of sheavesOf(l).entries()) if (!all.some((q) => sameAxle(q.o, o))) all.push({ leg: l.id, k, o, C: worldAt(c, u, o.link, o.center), r: asI(o.radius) });
  if (!all.length) return null;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const p = all[i]!, q = all[j]!, gap = sub(add(sqr(sub(q.C[0], p.C[0])), sqr(sub(q.C[1], p.C[1]))), sqr(add(p.r, q.r)));
    if (!(gap[0] > 0)) return ["wrap-sheave-clash", `${p.leg}'s sheave ${p.k} and ${q.leg}'s sheave ${q.k} may touch`];
  }
  for (const l of legs) {
    const own = sheavesOf(l), others = all.filter((q) => !own.some((o) => sameAxle(o, q.o)));
    if (!others.length) continue;
    const nodes = [{ link: l.a, p: l.at, C: worldAt(c, u, l.a, l.at), r: ZERO, s: 0 }, ...own.map((o) => ({ link: o.link, p: o.center, C: worldAt(c, u, o.link, o.center), r: asI(o.radius), s: o.turn === "ccw" ? 1 : -1 })),
      { link: l.b, p: l.to, C: worldAt(c, u, l.b, l.to), r: ZERO, s: 0 }];
    for (let k = 0; k + 1 < nodes.length; k++) {
      const P = nodes[k]!, Q = nodes[k + 1]!, Dx = sub(Q.C[0], P.C[0]), Dy = sub(Q.C[1], P.C[1]), d2 = add(sqr(Dx), sqr(Dy));
      const e = sub(mul(pt(P.s), P.r), mul(pt(Q.s), Q.r)), T = sqrtI(sub(d2, sqr(e))), inv = recip(d2);
      const becket = (n: typeof P, q: (typeof others)[number]) => n.s === 0 && q.o.link === n.link && Math.hypot(n.p[0] - q.o.center[0], n.p[1] - q.o.center[1]) <= q.r[1];
      for (const q of others) {
        if (becket(P, q) || becket(Q, q)) continue;
        const Gx = sub(q.C[0], P.C[0]), Gy = sub(q.C[1], P.C[1]);
        const dot = add(mul(Gx, Dx), mul(Gy, Dy)), cr = sub(mul(Dx, Gy), mul(Dy, Gx));
        const along = mul(add(mul(T, dot), mul(e, cr)), inv), side = add(mul(sub(mul(T, cr), mul(e, dot)), inv), mul(pt(P.s), P.r));
        const past = Math.max(0, -along[1], along[0] - T[1]);
        if (!(sub(add(sqr(side), sqr(pt(past))), sqr(q.r))[0] > 0)) {
          const end = (n: number) => (n === 0 ? "its start" : n > own.length ? "its end" : `sheave ${n - 1}`);
          return ["wrap-run-crosses-sheave", `${l.id}'s run from ${end(k)} to ${end(k + 1)} may cut through ${q.leg}'s sheave ${q.k}`];
        }
      }
    }
  }
  return null;
}

/** Every sheave leg wraps its sheave, and every stated force sign holds, over the enclosure u. */
/** e^x over an interval: increasing; Math.exp is within an ulp or two, so each end is widened by 8 ulps. */
const expI = (x: I): I => [Math.exp(x[0]) * (1 - 8 * Number.EPSILON), Math.exp(x[1]) * (1 + 8 * Number.EPSILON)];
/** A friction drive over the enclosure u: each end's tension (units of g), the drive sheave's wrap, and the
 * margin min(e^{μβ}·Tb/Ta, e^{μβ}·Ta/Tb), null when a tension is not proven > 0. */
function tractionAt(c: Compiled, u: readonly I[], q: Traction): { T: I[]; beta: I; margin: I | null; slackEnd: "a" | "b" } {
  const L = c.full(u, ZERO).values.get(q.leg.id)!, beta = sheaveAt(c, u, q.leg).betas[q.sheave]!;
  const T = q.ends.map((e) => {
    const G = add(mul(L.d[e.sx]!, e.ux), mul(L.d[e.sx + 1]!, e.uy));
    return mul(neg(mul(e.mass, add(e.uy, [-q.A, q.A]))), recip(G));
  });
  const [Ta0, Tb0] = T as [I, I];
  if (!(Ta0[0] > 0 && Tb0[0] > 0)) return { T, beta, margin: null, slackEnd: Ta0[0] > 0 ? "b" : "a" };
  // Through the idlers between each end and the drive sheave, every way the rope may run (see the header).
  const list = sheavesOf(q.leg), lossy = list.some((o) => o.efficiency !== undefined);
  const Ta = lossy ? mul(Ta0, etaShare(list, 0, q.sheave)) : Ta0, Tb = lossy ? mul(Tb0, etaShare(list, q.sheave + 1, list.length)) : Tb0;
  const E = expI(mul(q.mu, beta)), r1 = mul(E, mul(Tb, recip(Ta))), r2 = mul(E, mul(Ta, recip(Tb)));
  return { T, beta, margin: [Math.min(r1[0], r2[0]), Math.min(r1[1], r2[1])], slackEnd: "a" };
}

/**
 * Each friction drive's traction margin over a run's certified segments: the least over the run of
 * min(e^{μβ}·T_b/T_a, e^{μβ}·T_a/T_b), enclosed ([least lower bound, least upper bound]). ≥ 1 is no
 * slip. Null for a chain that does not compile or a segment where a tension is not proven > 0.
 */
export function tractionMargins(chain: PlanarChain, segments: readonly ChainSegment[]): { readonly id: string; readonly mu: I; readonly margin: I; readonly beta: I }[] | null {
  const c = compile(chain);
  if ("halt" in c) return null;
  const out: { id: string; mu: I; margin: I; beta: I }[] = [];
  for (const q of c.tractions) {
    let lo = Infinity, hi = Infinity, b: I | null = null;
    for (const seg of segments) {
      const t = tractionAt(c, seg.u, q);
      if (!t.margin) return null;
      lo = Math.min(lo, t.margin[0]); hi = Math.min(hi, t.margin[1]);
      b = b ? [Math.min(b[0], t.beta[0]), Math.max(b[1], t.beta[1])] : t.beta;
    }
    out.push({ id: q.id, mu: q.mu, margin: [lo, hi], beta: b ?? [NaN, NaN] });
  }
  return out;
}

/** A hinged body over the enclosure u: Gφ = ∂(row)/∂φ turning about H, and M = cx − Hx ± k²α/g (see the header). */
function hingeMoment(row: D, u: readonly I[], q: Compiled["hinges"][number]): { G: I; M: I } {
  const x = u[q.sx]!, y = u[q.sx + 1]!, phi = u[q.sx + 2]!, cs = cosI(phi), sn = sinI(phi);
  const G = add(add(mul(row.d[q.sx]!, neg(sub(y, pt(q.H[1])))), mul(row.d[q.sx + 1]!, sub(x, pt(q.H[0])))), row.d[q.sx + 2]!);
  const M = add(sub(add(x, sub(mul(cs, pt(q.c[0])), mul(sn, pt(q.c[1])))), pt(q.H[0])), [-q.B, q.B]);
  return { G, M };
}

/** S = Σ c_k·w_k over the enclosure u: how the leg's run tensions, as shares of the hauling end's, pull its body along the slide (see the header). */
function runPull(c: Compiled, u: readonly I[], q: Eta, hoist = false): I {
  const list = sheavesOf(q.leg), m = list.length;
  const nodes = [{ link: q.leg.a, C: worldAt(c, u, q.leg.a, q.leg.at), r: ZERO, s: 0 }, ...list.map((o) => ({ link: o.link, C: worldAt(c, u, o.link, o.center), r: asI(o.radius), s: o.turn === "ccw" ? 1 : -1 })),
    { link: q.leg.b, C: worldAt(c, u, q.leg.b, q.leg.to), r: ZERO, s: 0 }];
  let S: I = ZERO;
  for (let k = 0; k <= m; k++) {
    const P = nodes[k]!, Q = nodes[k + 1]!, side = (P.link === q.link ? 1 : 0) - (Q.link === q.link ? 1 : 0);
    if (!side) continue;
    const Dx = sub(Q.C[0], P.C[0]), Dy = sub(Q.C[1], P.C[1]), d2 = add(sqr(Dx), sqr(Dy));
    const e = sub(mul(pt(P.s), P.r), mul(pt(Q.s), Q.r)), T = sqrtI(sub(d2, sqr(e))), inv = recip(d2);
    // u = (T·D + e·D⊥)/|D|², D⊥ = (−Dy, Dx): the run's unit direction from P to Q.
    const ux0 = mul(sub(mul(T, Dx), mul(e, Dy)), inv), uy0 = mul(add(mul(T, Dy), mul(e, Dx)), inv);
    // |u| = 1: a component of one sign is also ±√(1 − other²), which is tight where the run lies near an axis.
    const unit = (a: I, b: I): I => {
      if (!(a[0] > 0 || a[1] < 0)) return a;
      const r = sqrtI(sub(pt(1), sqr(b)));
      return a[0] > 0 ? [Math.max(a[0], r[0]), Math.min(a[1], r[1])] : [Math.max(a[0], -r[1]), Math.min(a[1], -r[0])];
    };
    const ux = unit(ux0, uy0), uy = unit(uy0, ux0);
    const w = mul(pt(side), add(mul(ux, q.ux), mul(uy, q.uy)));
    S = add(S, mul(w, q.line === "a" ? etaShare(list, 0, k, hoist) : etaShare(list, k, m, hoist)));
  }
  return S;
}
/**
 * Each slide-loaded coupling with a declared mass: its line pull F = m·(d̂y + [−A, A])/S at the hauling end while hoisting, enclosed over a
 * run's certified segments ([least lower bound, greatest upper bound]), with maxPull. Units: the mass's unit times g. Null for a
 * chain that does not compile or a segment where S may vanish.
 */
export function linePulls(chain: PlanarChain, segments: readonly ChainSegment[]): { readonly id: string; readonly pull: I; readonly maxPull?: number }[] | null {
  const c = compile(chain);
  if ("halt" in c) return null;
  const out: { id: string; pull: I; maxPull?: number }[] = [];
  for (const q of c.signs) {
    if (!q.eta?.mass) continue;
    let lo = Infinity, hi = -Infinity;
    for (const seg of segments) {
      const S = runPull(c, seg.u, q.eta, true);
      if (!(S[0] > 0 || S[1] < 0)) return null;
      const F = mul(mul(q.eta.mass, add(q.eta.uy, [-q.eta.A, q.eta.A])), recip(S));
      lo = Math.min(lo, F[0]); hi = Math.max(hi, F[1]);
    }
    out.push({ id: q.id, pull: [lo, hi], ...(q.eta.maxPull !== undefined ? { maxPull: q.eta.maxPull } : {}) });
  }
  return out;
}
/** The force-closed cams' quasi-static hold, for the move's assumption (cam-quasi-static): null when none is declared. */
export function camQuasiStatic(chain: PlanarChain): { readonly id: string; readonly statement: string; readonly weighted: boolean } | null {
  const held = chain.joints.filter((j): j is PathJoint => j.kind === "C" && j.closure === "force" && j.hold !== undefined);
  if (!held.length) return null;
  const by = (h: CamHold) => [h.spring && "spring", h.weight && `weight (g ${h.g})`].filter(Boolean).join(" and ");
  const iv = (x: Ratio) => (typeof x === "number" ? `${x}` : `[${x[0]}, ${x[1]}]`);
  const named = held.map((j) => j.hold!.speed
    ? `${j.id}: cam at ω ${iv(j.hold!.speed.omega)}°/s, α ${iv(j.hold!.speed.alpha ?? 0)}°/s², the follower's declared mass its only inertia, held by its ${by(j.hold!)}`
    : `${j.id}: driver under ${j.hold!.maxSpeed} per second, held by its ${by(j.hold!)}`);
  const dynamic = held.some((j) => j.hold!.speed);
  return { id: dynamic ? "cam-follower-inertia" : "cam-quasi-static", weighted: held.some((j) => j.hold!.weight), statement: `Each force-closed roller is held on its cam by its declared spring and weight alone: below a declared driver speed the follower's inertia is neglected (quasi-static); at a declared cam speed the follower's own mass is its only inertia (the spring's mass is neglected); the contact and the follower's joint are frictionless (declared, not proven): ${named.join("; ")}.` };
}
/** The declared sheave efficiencies, for the move's assumption: null when none is declared. */
export function sheaveEfficiencies(chain: PlanarChain): { readonly id: string; readonly statement: string } | null {
  const named = (chain.legs ?? []).flatMap((l) => sheavesOf(l).flatMap((o, k) => (o.efficiency === undefined ? [] : [`${l.id} sheave ${k}: η ${typeof o.efficiency === "number" ? o.efficiency : `[${o.efficiency[0]}, ${o.efficiency[1]}]`}`])));
  if (!named.length) return null;
  return { id: "rope-sheave-efficiency", statement: `Each sheave with a declared efficiency changes the rope's tension across it by at most that factor under load, whichever way the rope runs (bearing and bending losses, declared, not proven): ${named.join("; ")}.` };
}

function ropeHit(chain: PlanarChain, c: Compiled, u: readonly I[]): [ChainHalt, string, I?] | null {
  for (const cp of chain.couplings ?? []) for (const t of cp.terms) {
    const dm = t.drum ? drumOf(t.drum) : null;
    if (!dm) continue;
    const n = add(dm.w, mul(c.full(u, ZERO).values.get(t.joint)!.v, recip(pt(360)))), cap = mul(pt(dm.layers), pt(dm.N[0]))[0];
    if (!(n[1] <= cap)) return ["wrap-drum-overfull", `${cp.id}'s drum on ${t.joint} ${n[0] > mul(pt(dm.layers), pt(dm.N[1]))[1] ? "is" : "may be"} over-full: up to ${n[1]} turns, ${dm.layers} layers of ${dm.N[0]} hold ${dm.layers * dm.N[0]}`];
    if (!(n[0] >= 0)) return ["wrap-drum-empty", `${cp.id}'s drum on ${t.joint} may pay out past its anchor (${n[0]} turns)`];
  }
  for (const l of chain.legs ?? []) {
    if (!l.over) continue;
    const at = sheaveAt(c, u, l);
    if (!at.checks.every((x) => x[0] > 0)) return ["wrap-off-sheave", `${l.id}'s rope may leave its sheave (an end inside it, a full turn, or no wrap)`];
    const cut = at.clear.find((q) => !(q.v[0] > 0));
    const end = (k: number) => (k === 0 ? "its start" : k > sheavesOf(l).length ? "its end" : `sheave ${k - 1}`);
    if (cut) return ["wrap-run-crosses-sheave", `${l.id}'s run from ${end(cut.run)} to ${end(cut.run + 1)} may cut through sheave ${cut.sheave}`];
  }
  const across = acrossLegs(chain, c, u);
  if (across) return across;
  for (const q of c.tractions) {
    const t = tractionAt(c, u, q);
    if (!t.margin) return ["wrap-sign-unproven", `${q.id}'s rope may go slack at its ${t.slackEnd} end`];
    if (!(t.margin[0] >= 1)) return ["wrap-traction-slip", `${q.id}'s rope ${t.margin[1] < 1 ? "slips" : "may slip"} on its drive sheave: margin e^(μβ)·T_slack/T_tight in [${t.margin[0]}, ${t.margin[1]}]`, t.margin];
  }
  if (!c.signs.length && !c.hinges.length) return null;
  const eqs = c.eval(u, ZERO);
  for (const q of c.hinges) {
    const { G, M } = hingeMoment(eqs[eqs.length - q.back]!, u, q);
    const ok = q.want < 0 ? (M[0] > 0 && G[1] < 0) || (M[1] < 0 && G[0] > 0) : (M[0] > 0 && G[0] > 0) || (M[1] < 0 && G[1] < 0);
    if (!ok) return ["wrap-sign-unproven", `${q.id} may not ${q.want < 0 ? "pull" : "push"} here: ${M[0] <= 0 && M[1] >= 0 ? "its weight's lever about the hinge may be within k²α/g of zero (near or over the hinge)" : "its moment arm about the hinge may change sign"}`];
  }
  for (const q of c.signs) {
    if (q.eta) {
      const S = mul(runPull(c, u, q.eta), pt(Math.sign(q.dir[1])));
      if (!(q.want < 0 ? S[0] > 0 : S[1] < 0)) return ["wrap-sign-unproven", `${q.id} may not ${q.want < 0 ? "pull" : "push"} here (its run tensions read through the sheaves' efficiencies)`];
      continue;
    }
    const row = eqs[eqs.length - q.back]!, G = add(mul(row.d[q.sx]!, pt(q.dir[0])), mul(row.d[q.sy]!, pt(q.dir[1])));
    const s = mul(G, pt(Math.sign(q.dir[1])));
    if (!(q.want < 0 ? s[1] < 0 : s[0] > 0)) return ["wrap-sign-unproven", `${q.id} may not ${q.want < 0 ? "pull" : "push"} here`];
  }
  return null;
}

/** Why a force-closed joint's hold can't be read (see CamHold), or null. */
function camHoldProblem(chain: PlanarChain, j: PathJoint): string | null {
  const h = j.hold!, on = chain.joints.find((x) => x.id === h?.on);
  const fin = (p: unknown) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
  if (h.cam !== "left" && h.cam !== "right") return "the hold must name the cam's side, left or right of the path";
  if (!on || (on.kind !== "R" && on.kind !== "P") || on.a !== chain.ground || on.b !== j.b || on.id === chain.driver || (chain.drivers ?? []).some((d) => d.joint === on.id))
    return "the hold's follower joint must be an undriven hinge or slide from the ground to the roller's body";
  if (!chain.joints.every((x) => x === j || x === on || (x.a !== j.b && x.b !== j.b))) return "the follower may carry no other joint";
  if ((chain.couplings ?? []).some((cp) => cp.terms.some((t) => t.joint === on.id || t.joint === j.id))) return "the follower's joints may not be coupled";
  if ((chain.legs ?? []).some((l) => l.a === j.b || l.b === j.b || sheavesOf(l).some((o) => o.link === j.b))) return "the follower may carry no rope";
  const e = playBand(j.play);
  if (!e || e[0] !== 0 || e[1] !== 0) return "a force-closed roller sits on its cam: it takes no play";
  const sp = h.spring, w = h.weight;
  if (!sp && !w) return "the hold needs a spring, a weight or both";
  if (sp && !(ratioOk(sp.rate, false) && ratioOk(sp.preload, false) && (sp.from === undefined || Number.isFinite(sp.from)) && fin(sp.at) && fin(sp.dir) && Math.hypot(sp.dir[0], sp.dir[1]) > 0))
    return "the spring needs a finite rate and preload, a point and a direction";
  if (w && !(ratioOk(w.mass, false) && asI(w.mass)[0] > 0 && fin(w.centre) && typeof h.g === "number" && Number.isFinite(h.g) && h.g > 0))
    return "the weight needs a mass above 0, a centre and g above 0";
  const sd = h.speed;
  if (!sd) return typeof h.maxSpeed === "number" && Number.isFinite(h.maxSpeed) && h.maxSpeed > 0 ? null : "the hold needs a maxSpeed above 0, or a speed";
  const drv = chain.joints.find((x) => x.id === chain.driver);
  if (on.kind !== "P" || chain.drivers !== undefined || drv?.kind !== "R" || drv.a !== chain.ground || drv.b !== j.a) return "a speed needs a slide follower on a cam turned by the one hinge driver";
  const m = sd.mass ?? w?.mass;
  if (!ratioOk(sd.omega, false) || (sd.alpha !== undefined && !ratioOk(sd.alpha, false)) || m === undefined || !ratioOk(m, false) || !(asI(m)[0] > 0)) return "the speed needs a finite ω and α and a mass above 0";
  return null;
}
/**
 * A force-closed roller over the enclosure u (see CamHold): D = n·w(r) and Q, so that N·D = −Q.
 * v is the roller's arc length, q the follower joint's value, both enclosed.
 */
function camHoldAt(chain: PlanarChain, c: Compiled, u: readonly I[], j: PathJoint, v: I, q: I): { D: I; Q: I; dyn?: I } {
  const h = j.hold!, on = chain.joints.find((x) => x.id === h.on)! as FollowerJoint;
  const { path } = c.paths.get(j.id)!, ka = c.index.get(j.a), kb = c.index.get(j.b)!;
  const fa = ka === undefined ? ZERO : u[3 * ka + 2]!;
  const [tx, ty] = path.tangent(v), ca = cosI(fa), sa = sinI(fa);
  const wtx = sub(mul(ca, tx), mul(sa, ty)), wty = add(mul(sa, tx), mul(ca, ty));
  // Away from the cam's solid: the right normal (ty, −tx) when the cam is on the left.
  const nx = h.cam === "left" ? wty : neg(wty), ny = h.cam === "left" ? neg(wtx) : wtx;
  const pose = { x: u[3 * kb]!, y: u[3 * kb + 1]!, phi: u[3 * kb + 2]! }, wr = followerVel(on, onBody(pose, j.point));
  const D = add(mul(nx, wr[0]), mul(ny, wr[1])), Q = holdLoad(h, on, pose, q);
  if (!h.speed || on.kind !== "P") return { D, Q };
  // With inertia: N·D + Q = m·q̈, so N > 0 needs m·q̈ − Q and D of one strict sign (see camJump).
  const sd = h.speed, drv = chain.joints.find((x) => x.id === chain.driver) as Extract<ChainJoint, { kind: "R" }>;
  const { q1, q2 } = camJump(path, v, fa, drv.at.b, on.line.dir);
  const om = mul(asI(sd.omega), DEG_TO_RAD), al = mul(asI(sd.alpha ?? 0), DEG_TO_RAD);
  const acc = add(mul(q2, sqr(om)), mul(q1, al)), m = asI(sd.mass ?? h.weight!.mass);
  return { D, Q, dyn: sub(Q, mul(m, acc)) };
}
/**
 * A slide follower's lift q against its cam's angle θ (radians), first and second derivatives, over an
 * enclosure: the roller at Γ(s) in the cam's frame, ρ = Γ(s) − c (c the cam's pivot on the cam), t the
 * path's tangent, n = J·t its left normal, κ its curvature, e = R(−θ)·d̂ the slide's direction in the
 * cam's frame. The roller's world point is the pivot plus R(θ)·ρ and also r0 + d̂·q, so
 * ρ′ = −J·ρ + e·q′ = t·s′. Its normal part gives q′ = n·Jρ / n·e and its tangent part s′ = −t·Jρ + t·e·q′;
 * differentiating once more, ρ″ = κ·n·s′² + t·s″ = −J·ρ′ − J·e·q′ + e·q″, whose normal part gives
 *   q″ = (κ·s′² + s′ + (n·J·e)·q′) / (n·e).
 * Every term is an interval over the enclosure, so q″ is enclosed wherever n·e excludes 0 (the
 * pressure angle stays below 90°, which Krawczyk already needs).
 */
function camJump(path: CompiledPath, v: I, theta: I, pivot: P2, dir: P2): { q1: I; q2: I } {
  const [gx, gy] = path.at(v), [tx, ty] = path.tangent(v), kap = path.curvature(v);
  const nx = neg(ty), ny = tx, rx = sub(gx, pt(pivot[0])), ry = sub(gy, pt(pivot[1]));
  const inv = recip(sqrtI(add(sqr(pt(dir[0])), sqr(pt(dir[1]))))), dx = mul(pt(dir[0]), inv), dy = mul(pt(dir[1]), inv);
  const c = cosI(theta), sn = sinI(theta), ex = add(mul(c, dx), mul(sn, dy)), ey = sub(mul(c, dy), mul(sn, dx));
  // J·ρ = (−ρy, ρx), J·e = (−ey, ex).
  const ne = add(mul(nx, ex), mul(ny, ey)), ine = recip(ne);
  const q1 = mul(add(mul(nx, neg(ry)), mul(ny, rx)), ine);
  const s1 = add(neg(add(mul(tx, neg(ry)), mul(ty, rx))), mul(add(mul(tx, ex), mul(ty, ey)), q1));
  const nJe = add(mul(nx, neg(ey)), mul(ny, ex));
  const q2 = mul(add(add(mul(kap, sqr(s1)), s1), mul(nJe, q1)), ine);
  return { q1, q2 };
}
type FollowerJoint = Extract<ChainJoint, { kind: "R" | "P" }>;
type BodyPose = { readonly x: I; readonly y: I; readonly phi: I };
/** A point of the follower in the world, the follower at pose. */
function onBody(pose: BodyPose, p: P2): [I, I] {
  const cs = cosI(pose.phi), sn = sinI(pose.phi);
  return [add(pose.x, sub(mul(cs, pt(p[0])), mul(sn, pt(p[1])))), add(pose.y, add(mul(sn, pt(p[0])), mul(cs, pt(p[1]))))];
}
/** w(p): the velocity of world point p per unit of the follower's value (d̂ on a slide; about H per radian on a hinge). */
function followerVel(on: FollowerJoint, p: [I, I]): [I, I] {
  if (on.kind === "P") {
    const inv = recip(sqrtI(add(sqr(pt(on.line.dir[0])), sqr(pt(on.line.dir[1])))));
    return [mul(pt(on.line.dir[0]), inv), mul(pt(on.line.dir[1]), inv)];
  }
  return [sub(pt(on.at.a[1]), p[1]), sub(p[0], pt(on.at.a[0]))];
}
/** Q: the hold's spring and weight as a generalized force on the follower's value (see CamHold). */
function holdLoad(h: CamHold, on: FollowerJoint, pose: BodyPose, q: I): I {
  let Q: I = ZERO;
  if (h.spring) {
    const sp = h.spring, inv = recip(sqrtI(add(sqr(pt(sp.dir[0])), sqr(pt(sp.dir[1]))))), dx = mul(pt(sp.dir[0]), inv), dy = mul(pt(sp.dir[1]), inv);
    const cb = cosI(pose.phi), sb = sinI(pose.phi), sx = sub(mul(cb, dx), mul(sb, dy)), sy = add(mul(sb, dx), mul(cb, dy));
    const F = add(asI(sp.preload), mul(asI(sp.rate), sub(q, pt(sp.from ?? 0)))), wa = followerVel(on, onBody(pose, sp.at));
    Q = add(Q, mul(F, add(mul(sx, wa[0]), mul(sy, wa[1]))));
  }
  if (h.weight) Q = sub(Q, mul(mul(asI(h.weight.mass), pt(h.g!)), followerVel(on, onBody(pose, h.weight.centre))[1]));
  return Q;
}
/**
 * A planned break of contact (a ratchet pawl dropping off a tooth's tip, an escapement's pallet, a
 * detent): between two contact modes the follower of `joint` is free, held only by its hold. It is
 * driven from value `from` to value `to` (its value as the source mode leaves it and as the target
 * mode takes it up) when Q, the hold's generalized force, has the sign of to − from over the whole
 * swing [from, to] (a hull: the follower's pose is a function of its own value alone). Quasi-static, as
 * the hold: the fall's duration is not bounded here. Returns Q's enclosure and whether it drives, or
 * null when the joint has no hold the solver can read.
 */
export function camReengages(chain: PlanarChain, joint: string, from: number, to: number): { readonly load: I; readonly driven: boolean } | null {
  const j = chain.joints.find((x): x is PathJoint => x.id === joint && x.kind === "C");
  if (!j || j.closure !== "force" || !j.hold || camHoldProblem(chain, j) || !Number.isFinite(from) || !Number.isFinite(to) || from === to) return null;
  const on = chain.joints.find((x) => x.id === j.hold!.on)! as FollowerJoint, q: I = [Math.min(from, to), Math.max(from, to)];
  let pose: BodyPose;
  if (on.kind === "R") {
    const phi = mul(q, DEG_TO_RAD), H: [I, I] = [pt(on.at.a[0]), pt(on.at.a[1])], b = onBody({ x: ZERO, y: ZERO, phi }, on.at.b);
    pose = { x: sub(H[0], b[0]), y: sub(H[1], b[1]), phi };
  } else {
    const phi = mul(pt(on.angleDeg ?? 0), DEG_TO_RAD), [dx, dy] = followerVel(on, [ZERO, ZERO]), b = onBody({ x: ZERO, y: ZERO, phi }, on.point);
    pose = { x: sub(add(pt(on.line.at[0]), mul(dx, q)), b[0]), y: sub(add(pt(on.line.at[1]), mul(dy, q)), b[1]), phi };
  }
  const load = holdLoad(j.hold, on, pose, q);
  return { load, driven: to > from ? load[0] > 0 : load[1] < 0 };
}
/** N = −Q/D > 0 throughout: Q and D strictly of opposite signs. */
const pushes = ({ D, Q }: { D: I; Q: I }) => (Q[1] < 0 && D[0] > 0) || (Q[0] > 0 && D[1] < 0);

function stopHit(chain: PlanarChain, c: Compiled, seg: ChainSegment): [ChainHalt, string, I?] | null {
  const phiOf = (id: string): I => { const k = c.index.get(id); return k === undefined ? ZERO : seg.u[3 * k + 2]!; };
  for (const j of chain.joints) {
    const v = seg.joints[j.id]!, s = j.stops;
    if (j.kind === "C") {
      const { path } = c.paths.get(j.id)!;
      if (!j.closed && !(v[0] >= 0 && v[1] <= path.total[0])) return ["off-track", `${j.id}'s roller may run off the end of its path`];
      if (j.pressure) {
        // cos(pressure angle) = |t × d|: t the path's world tangent, d b's world sliding direction.
        const [tx, ty] = path.tangent(v), fa = phiOf(j.a), fb = phiOf(j.b);
        const ca = cosI(fa), sa = sinI(fa), cb = cosI(fb), sb = sinI(fb);
        const len = Math.hypot(j.pressure.along[0], j.pressure.along[1]), ax = j.pressure.along[0] / len, ay = j.pressure.along[1] / len;
        const wtx = sub(mul(ca, tx), mul(sa, ty)), wty = add(mul(sa, tx), mul(ca, ty));
        const wdx = sub(mul(cb, pt(ax)), mul(sb, pt(ay))), wdy = add(mul(sb, pt(ax)), mul(cb, pt(ay)));
        const cross = sub(mul(wtx, wdy), mul(wty, wdx)), least = cross[0] > 0 ? cross[0] : cross[1] < 0 ? -cross[1] : 0;
        if (!(least >= Math.cos(j.pressure.maxDeg * Math.PI / 180) * (1 + 1e-12))) return ["pressure-angle", `${j.id}'s pressure angle may pass ${j.pressure.maxDeg}°`];
      }
      const held = j.closure === "force" && j.hold ? camHoldAt(chain, c, seg.u, j, v, seg.joints[j.hold.on]!) : null;
      if (held && !pushes(held))
        return ["cam-lift-off", `${j.id}'s roller may lift off: its ${[j.hold!.spring && "spring", j.hold!.weight && "weight"].filter(Boolean).join(" and ")} may not hold it on the cam here`];
      if (held?.dyn && !pushes({ D: held.D, Q: held.dyn }))
        return ["cam-jump", `${j.id}'s roller may jump off its cam at ω ${JSON.stringify(j.hold!.speed!.omega)}°/s: the follower's inertia may beat its spring and weight here`];
    }
    const why = (end: string, at: number): [ChainHalt, string] => c.hanging.has(j.id)
      ? ["wrap-slack-at-stop", `${j.id}'s hanging body may land on its ${end} stop ${at}: the rope may go slack`]
      : ["end-stop", `${j.id} may reach its ${end} stop ${at}`];
    if (s?.min !== undefined && !(v[0] >= s.min)) return why("min", s.min);
    if (s?.max !== undefined && !(v[1] <= s.max)) return why("max", s.max);
  }
  return ropeHit(chain, c, seg.u);
}

/** The length a run's drivers reach, for the box scale: a slide driver's range is a length; a screw
 * driver's is degrees, lead/360 of a length each; a hinge's none. */
function driverTravel(chain: PlanarChain, run?: { readonly from: number; readonly to: number }): number {
  const lengthOf = (id: string, reach: number) => {
    const dj = chain.joints.find((j) => j.id === id);
    return dj?.kind === "P" || dj?.kind === "C" ? reach
      : dj?.kind === "H" && ratioOk(dj.lead, true) ? (reach * Math.max(Math.abs(asI(dj.lead)[0]), Math.abs(asI(dj.lead)[1]))) / 360 : 0;
  };
  return chain.drivers || !run
    ? Math.max(0, ...(chain.drivers ?? []).map((d) => lengthOf(d.joint, Math.max(Math.abs(d.from), Math.abs(d.to)))).filter(Number.isFinite))
    : lengthOf(chain.driver, Math.max(Math.abs(run.from), Math.abs(run.to)));
}

/** The float start guess: link poses from `start`, each path's s and each screw's ψ derived from them.
 * screwAt(j) is a driven screw's start value (degrees), or null when the screw isn't driven. */
function startGuess(chain: PlanarChain, c: Compiled, start: Readonly<Record<string, Pose>>, screwAt: (j: ScrewJoint) => number | null): number[] {
  const guess = c.moving.flatMap((id) => {
    const p = start[id];
    return p ? [p.x, p.y, (p.deg * Math.PI) / 180] : [NaN, NaN, NaN];
  });
  // Each path's s starts nearest the roller's start position, seen in the path's own frame.
  for (const j of chain.joints) {
    if (j.kind !== "C") continue;
    const pa = start[j.a] ?? { x: 0, y: 0, deg: 0 }, pb = start[j.b] ?? { x: 0, y: 0, deg: 0 };
    const tb = pb.deg * Math.PI / 180, ta = pa.deg * Math.PI / 180;
    const wx = pb.x + Math.cos(tb) * j.point[0] - Math.sin(tb) * j.point[1], wy = pb.y + Math.sin(tb) * j.point[0] + Math.cos(tb) * j.point[1];
    const lx = Math.cos(ta) * (wx - pa.x) + Math.sin(ta) * (wy - pa.y), ly = -Math.sin(ta) * (wx - pa.x) + Math.cos(ta) * (wy - pa.y);
    guess[c.paths.get(j.id)!.slot] = nearestS(c.paths.get(j.id)!.path, [lx, ly]);
  }
  // Each screw's ψ starts at the driver value if it drives, else where the nut's start travel puts it.
  for (const j of chain.joints) {
    if (j.kind !== "H") continue;
    const { slot, lead, lash } = c.screws.get(j.id)!;
    const driven = screwAt(j);
    if (driven !== null) { guess[slot] = driven; continue; }
    const pa = start[j.a] ?? { x: 0, y: 0, deg: 0 }, pb = start[j.b] ?? { x: 0, y: 0, deg: 0 };
    const ta = pa.deg * Math.PI / 180, tb = pb.deg * Math.PI / 180, len = Math.hypot(j.line.dir[0], j.line.dir[1]);
    const qx = pa.x + Math.cos(ta) * j.line.at[0] - Math.sin(ta) * j.line.at[1], qy = pa.y + Math.sin(ta) * j.line.at[0] + Math.cos(ta) * j.line.at[1];
    const px = pb.x + Math.cos(tb) * j.point[0] - Math.sin(tb) * j.point[1], py = pb.y + Math.sin(tb) * j.point[0] + Math.cos(tb) * j.point[1];
    const dx = (Math.cos(ta) * j.line.dir[0] - Math.sin(ta) * j.line.dir[1]) / len, dy = (Math.sin(ta) * j.line.dir[0] + Math.cos(ta) * j.line.dir[1]) / len;
    guess[slot] = (360 * (dx * (px - qx) + dy * (py - qy) - mid(lash))) / mid(lead);
  }
  return guess;
}

/** Certify the branch that starts at `run.start` from `run.from` to `run.to` (either direction). */
export function certifyChain(chain: PlanarChain, run: ChainRun): ChainProof {
  const segments: ChainSegment[] = [];
  const halt = (reason: ChainHalt, detail: string, at: number, margin?: I): ChainProof => ({ state: "not-proven", reason, detail, certifiedTo: at, segments, ...(margin ? { tractionMargin: margin } : {}) });
  const c = compile(chain, driverTravel(chain, run));
  if ("halt" in c) return halt(c.halt, c.detail, run.from);
  // Several drivers: the run's from/to are t on the declared path, which ends at 0 and 1.
  if (c.drivers && !(run.from >= 0 && run.from <= 1 && run.to >= 0 && run.to <= 1)) return halt("not-square", "with drivers, the run's from and to are t in [0, 1]", run.from);
  const guess = startGuess(chain, c, run.start, (j) => {
    const dv = c.drivers?.find((d) => d.joint === j);
    return dv ? dv.from + run.from * (dv.to - dv.from) : !c.drivers && j.id === chain.driver ? run.from : null;
  });
  let u = guess.every(Number.isFinite) ? newton(c, driverF(c, run.from), guess) : null;
  if (!u) return halt("start-not-assembled", "float Newton found no closed pose near the start guess", run.from);
  const span = Math.abs(run.to - run.from), dir = Math.sign(run.to - run.from);
  const minStep = run.minStep ?? span * 1e-5, budget = run.budget ?? 4096;
  const maxStep = run.maxStep && run.maxStep > 0 ? run.maxStep : span;
  let at = run.from, step = Math.min(span, maxStep), failure: [ChainHalt, string, I?] = ["bind-or-unresolved", ""];
  while (dir !== 0 && at !== run.to) {
    if (segments.length >= budget) return halt("segment-budget", `${budget} segments`, at);
    const next = dir > 0 ? Math.min(run.to, at + step) : Math.max(run.to, at - step);
    const m = newton(c, driverF(c, (at + next) / 2), u);
    const prev = segments.at(-1);
    const got = m && certifySegment(c, Math.min(at, next), Math.max(at, next), next, m, prev?.end);
    let seg: ChainSegment | null = null;
    if (got === "unjoined") failure = ["branch-not-joined", "a box closed the loop but did not hold the previous segment's end"];
    else if (!m || !got) failure = ["bind-or-unresolved", "no Krawczyk box closed the loop with J nonsingular"];
    else {
      seg = readSegment(chain, c, at, next, got.K, got.X, got.end);
      const stop = stopHit(chain, c, seg);
      if (stop) { failure = stop; seg = null; }
    }
    if (!seg) {
      if (step / 2 < minStep) return halt(failure[0], failure[1] || "unresolved", at, failure[2]);
      step /= 2;
      continue;
    }
    segments.push(seg);
    u = seg.end.map(mid);
    at = next;
    step = Math.min(step * 2, maxStep);
  }
  return { state: "certified", segments };
}


const mag = (x: I) => Math.max(Math.abs(x[0]), Math.abs(x[1]));
/**
 * The rate d(value of `output`)/d(driver) over a certified segment, in output units per
 * driver unit (degrees for R), enclosed for every driver value in it. With u on the curve,
 * J·u' = e·k (the driver row reads value − θ, k = π/180 for an R driver), so u' = Y·e·k +
 * (I − Y·J)·u' over the segment's K. When ‖I − Y·J‖ < 1 (a weighted ∞-norm) that fixed point
 * is enclosed in a box of weighted radius ‖Y·e·k‖/(1 − ‖I − Y·J‖) and tightened by a few passes. A sign that holds
 * over the segment proves the output monotone there; a sign change between segments
 * brackets a fold of the output (a toggle's dead centre). Null if it can't be enclosed.
 */
const compiledFor = new WeakMap<PlanarChain, ReturnType<typeof compile>>();
export function chainSlope(chain: PlanarChain, seg: ChainSegment, output: string): I | null {
  // Compiled once per chain object. The weights it carries only shape the norm; any positive
  // weights give a sound enclosure.
  let c = compiledFor.get(chain);
  if (!c) { c = compile(chain); compiledFor.set(chain, c); }
  if ("halt" in c) return null;
  const theta = driverI(c, Math.min(seg.from, seg.to), Math.max(seg.from, seg.to));
  const { eqs, values, driverRow } = c.full(seg.u, theta);
  const outD = values.get(output);
  if (!outD || driverRow < 0 || eqs.length !== c.n) return null;
  const n = c.n, A = eqs.map((e) => e.d);
  const Y = inverse(A.map((row) => row.map(mid)));
  if (!Y) return null;
  const k = c.driver.kind === "R" ? DEG_TO_RAD : pt(1);
  const z = Y.map((row) => mul(pt(row[driverRow]!), k));
  const E = Y.map((row, i) => Array.from({ length: n }, (_, j) => {
    let acc: I = pt(i === j ? 1 : 0);
    for (let l = 0; l < n; l++) acc = sub(acc, mul(pt(row[l]!), A[l]![j]!));
    return acc;
  }));
  // Weighted ∞-norm (weights: the chain's length scale for x, y; 1 for angles), so mm and radians
  // don't swamp each other: ‖E‖ = max_i Σ_j |E_ij|·w_j / w_i.
  const w = c.scale;
  const rho = Math.max(...E.map((row, i) => row.reduce((t, x, j) => t + (mag(x) * w[j]!) / w[i]!, 0))) * (1 + 1e-12) + 1e-300;
  if (!(rho < 1)) return null;
  const R = (Math.max(...z.map((x, i) => mag(x) / w[i]!)) / (1 - rho)) * (1 + 1e-9) + 1e-300;
  let V: I[] = Array.from({ length: n }, (_, i) => [-R * w[i]!, R * w[i]!] as I);
  for (let pass = 0; pass < 6; pass++) {
    V = V.map((v, i) => {
      let acc = z[i]!;
      for (let j = 0; j < n; j++) acc = add(acc, mul(E[i]![j]!, V[j]!));
      return [Math.max(v[0], acc[0]), Math.min(v[1], acc[1])] as I;
    });
    if (V.some((v) => !(v[0] <= v[1]))) return null;
  }
  let slope: I = pt(0);
  for (let j = 0; j < n; j++) slope = add(slope, mul(outD.d[j]!, V[j]!));
  return slope;
}

/*
 * A paving of a box of driver space. With `drivers` (k of them) each driver k gets its own
 * parameter t_k ∈ [0, 1], value_k = from_k + t_k·(to_k − from_k): the box is [from_k, to_k] on
 * every axis, and the straight run of certifyChain is its diagonal. The box is cut into a grid of
 * cells, and each cell T (a box of t) gets the same parametric Krawczyk test as a segment, with F and
 * J evaluated over the whole cell (every driver row over its own interval) and Y = J(m, mid T)⁻¹:
 *
 *   K = m − Y·F(m, T) + (I − Y·J(X, T))(X − m) ⊂ int X
 *
 * proves that for every t in T the chain closes at exactly one pose in X, with J nonsingular. A cell
 * that fails is bisected across its widest axis down to minWidth, where it is listed Not proven
 * with its reason, never guessed. Joining cells into one branch is the segment join in more
 * dimensions: two cells that share a face are on the same branch when one's root enclosure over the
 * shared face (its box contracted over that face) lies inside the other's uniqueness box. The cells
 * certified are those joined, face to face, to the cell holding the start; every pair of them that
 * shares a face must join (a branch that comes back changed around a hole would not), and any that
 * can't be joined is Not proven (branch-not-joined). So the certified cells carry one continuous root
 * branch over their union, unique in each cell's box. Grid and minWidth are powers of two so every
 * cell edge is an exact float and neighbours share edges exactly.
 */

export interface PaveRun {
  /** A guess at each moving link's pose at `at`: it picks the assembly branch. */
  readonly start: Readonly<Record<string, Pose>>;
  /** Where in t the start guess is, one value in [0, 1] per driver. Default all 0 (every driver at its from). */
  readonly at?: readonly number[];
  /** Cells per axis to begin with, a power of two. Default 4. */
  readonly grid?: number;
  /** Smallest cell width in t, a power of two no wider than 1/grid. Default 1/256. */
  readonly minWidth?: number;
  /** Most cells tried (Krawczyk attempts). Default 20000. */
  readonly budget?: number;
}
export interface PaveCellCertified {
  readonly state: "certified";
  /** The cell: one t interval per driver, in drivers order. */
  readonly t: readonly I[];
  /** The enclosure of u over the whole cell, and the box X where the root is unique. */
  readonly u: readonly I[];
  readonly box: readonly I[];
  readonly poses: Readonly<Record<string, LinkPoseBox>>;
  readonly joints: Readonly<Record<string, I>>;
  readonly legs?: Readonly<Record<string, I>>;
}
export type PaveHalt = ChainHalt | "cell-budget";
export interface PaveCellOpen { readonly state: "not-proven"; readonly t: readonly I[]; readonly reason: PaveHalt; readonly detail: string }
export type PaveCell = PaveCellCertified | PaveCellOpen;
export interface ChainPaving {
  /** certified: every cell is, on one branch. not-proven: some cells are not (listed with reasons), or nothing could start. */
  readonly state: "certified" | "not-proven";
  /** The whole box, cell by cell: certified and Not proven cells tile [0, 1]^k. Empty when nothing could start. */
  readonly cells: readonly PaveCell[];
  /** The certified cell holding the start's root, or −1 (then the largest joined set was kept). */
  readonly seed: number;
  /** Shared faces between certified cells, every one proven to join. */
  readonly joins: number;
  readonly attempts: number;
  /** Why nothing could start, when cells is empty. */
  readonly reason?: ChainHalt;
  readonly detail?: string;
}
/** A caller's own test of a certified cell (an obstacle test): keep it, or split it while it is wider than minWidth. */
export type PaveJudge = (cell: PaveCellCertified, pose: (link: string) => { readonly x: I; readonly y: I; readonly phi: I }) => "keep" | "split";

/**
 * The cell's Krawczyk box. First ε-inflation from the point m (X ← hull(X, K(X)) plus a tenth), as grow
 * does for band chains: a cell moves some unknowns far more than others (a crank's pinned pivot not
 * at all), and a box shaped by K keeps J(X) tight where a uniform one would not. It stops once K runs
 * away from X. Then uniform boxes, as certifySegment's ladder, from the size inflation reached: a
 * root that curves a long way over the cell (an arm turning tens of degrees) wants a rounder box.
 * Any box that passes proves the cell; the choice only decides whether and how fast.
 */
function certifyCell(c: Compiled, ts: readonly I[], m: readonly number[]): { K: I[]; X: I[] } | null {
  const Y = inverse(floatJ(c, m, 0, ts.map(mid)).J);
  if (!Y) return null;
  let X = box(m, 1e-12, c.scale);
  const yf = computeYF(c, ZERO, m, Y, ts);
  const done = (K: I[], X: I[]) => ({ K: publish(tighten(c, ZERO, K, X, Y, ts), X), X });
  for (let it = 0; it < 8; it++) {
    const K = krawczyk(c, ZERO, m, yf, X, Y, false, ts);
    if (!K || !K.every((x) => isFin(x[0]) && isFin(x[1]))) break;
    const runaway = it > 1 && K.some((x, i) => x[1] - x[0] > 4 * (X[i]![1] - X[i]![0]) + 1e-12 * (1 + abs(m[i]!)));
    X = X.map((x, i) => { const lo = min(x[0], K[i]![0]), hi = max(x[1], K[i]![1]), w = 0.1 * (hi - lo) + 1e-12 * (1 + abs(m[i]!)); return [lo - w, hi + w] as I; });
    if (runaway) break;
    const K2 = krawczyk(c, ZERO, m, yf, X, Y, true, ts);
    if (K2) return done(K2, X);
  }
  const reached = Math.max(...X.map((x, i) => Math.max(m[i]! - x[0], x[1] - m[i]!) / c.scale[i]!));
  for (let r = Math.max(1e-9, reached); r < 0.5; r *= 4) {
    const B = box(m, r, c.scale), K = krawczyk(c, ZERO, m, yf, B, Y, true, ts);
    if (K) return done(K, B);
  }
  return null;
}

/**
 * Whole turns: shifting link angles by 2π leaves every loop equation as it was (they read φ through
 * cos and sin) except the rows linear in φ: a slide's or screw's held angle, a driven hinge, and the
 * values a stop or a coupling reads. So links tied by any of those turn together, and the ground's
 * class never turns. Returns each moving link's class (the ground's class is "ground"'s own).
 */
export function turnClasses(chain: PlanarChain): Map<string, string> {
  const up = new Map<string, string>(chain.links.map((l) => [l.id, l.id]));
  const find = (x: string): string => { let r = x; while (up.get(r) !== r) r = up.get(r)!; return r; };
  const join = (a: string, b: string) => { const ra = find(a), rb = find(b); if (ra !== rb) up.set(ra === find(chain.ground) ? rb : ra, ra === find(chain.ground) ? ra : rb); };
  const coupled = new Set((chain.couplings ?? []).flatMap((c) => c.terms.map((t) => t.joint)));
  const driven = new Set([chain.driver, ...(chain.drivers ?? []).map((d) => d.joint)]);
  for (const j of chain.joints) {
    if (!up.has(j.a) || !up.has(j.b)) continue;
    if (j.kind !== "R" || driven.has(j.id) || coupled.has(j.id) || j.stops) join(j.a, j.b);
  }
  return new Map([...up.keys()].map((id) => [id, find(id)]));
}

/** A face cut into n pieces along each of its free axes; the last piece ends exactly at the face's end. */
export function facePieces(face: readonly I[], n: number): I[][] {
  let out: I[][] = [[]];
  for (const iv of face) {
    const parts: I[] = iv[0] === iv[1] ? [iv] : Array.from({ length: n }, (_, i) => [i === 0 ? iv[0] : iv[0] + ((iv[1] - iv[0]) * i) / n, i === n - 1 ? iv[1] : iv[0] + ((iv[1] - iv[0]) * (i + 1)) / n] as I);
    out = out.flatMap((head) => parts.map((p) => [...head, p]));
  }
  return out;
}

/** Where two cells meet: the shared face (one axis pinned at the shared edge), or null if they share no face. */
export function paveFace(a: readonly I[], b: readonly I[]): I[] | null {
  let pinned = -1;
  const face: I[] = [];
  for (let d = 0; d < a.length; d++) {
    const A = a[d]!, B = b[d]!;
    if (A[1] === B[0] || B[1] === A[0]) {
      if (pinned >= 0) return null;
      pinned = d;
      face.push(A[1] === B[0] ? [A[1], A[1]] : [A[0], A[0]]);
      continue;
    }
    const lo = Math.max(A[0], B[0]), hi = Math.min(A[1], B[1]);
    if (!(lo < hi)) return null;
    face.push([lo, hi]);
  }
  return pinned >= 0 ? face : null;
}

/**
 * Certify one root branch over every cell of a paving of the drivers' box (see above). Cells are
 * tried outward from the start, each warm-started from a float root found in a neighbour, walked
 * across in Newton steps no longer than the cell. A judge (an obstacle test) may ask for a certified cell to be split.
 */
export function paveChain(chain: PlanarChain, run: PaveRun, judge?: PaveJudge): ChainPaving {
  const fail = (reason: ChainHalt, detail: string): ChainPaving => ({ state: "not-proven", cells: [], seed: -1, joins: 0, attempts: 0, reason, detail });
  if (!chain.drivers?.length) return fail("not-square", "a paving needs drivers: each is one axis of the box");
  const c = compile(chain, driverTravel(chain));
  if ("halt" in c) return fail(c.halt, c.detail);
  const k = c.drivers!.length, grid = run.grid ?? 4, minWidth = run.minWidth ?? 1 / 256, budget = run.budget ?? 20000;
  const pow2 = (x: number) => x > 0 && Number.isFinite(x) && 2 ** Math.round(Math.log2(x)) === x;
  if (!Number.isInteger(grid) || !pow2(grid) || !pow2(minWidth) || minWidth > 1 / grid || !(budget > 0))
    return fail("not-square", "grid must be a power of two, minWidth a power of two no wider than 1/grid, budget positive");
  const at = run.at ?? Array<number>(k).fill(0);
  if (at.length !== k || !at.every((x) => x >= 0 && x <= 1)) return fail("not-square", `at must give ${k} values of t in [0, 1]`);
  const guess = startGuess(chain, c, run.start, (j) => {
    const i = c.drivers!.findIndex((d) => d.joint === j), dv = c.drivers![i];
    return dv ? dv.from + at[i]! * (dv.to - dv.from) : null;
  });
  const u0 = guess.every(Number.isFinite) ? newton(c, 0, guess, at) : null;
  if (!u0) return fail("start-not-assembled", "float Newton found no closed pose near the start guess");

  const cells: PaveCell[] = [];
  let attempts = 0;
  const poseIn = (u: readonly I[]) => (link: string) => {
    const i = c.index.get(link);
    return i === undefined ? { x: ZERO, y: ZERO, phi: ZERO } : { x: u[3 * i]!, y: u[3 * i + 1]!, phi: u[3 * i + 2]! };
  };
  /** Float continuation from a neighbour's root to this cell's centre. */
  const follow = (fromT: readonly number[], fromU: readonly number[], toT: readonly number[], width: number) => {
    // Steps no longer than the cell's width, at most four.
    const n = Math.min(4, Math.max(1, Math.ceil(Math.max(...fromT.map((a, i) => Math.abs(toT[i]! - a))) / width)));
    let u: number[] | null = [...fromU];
    for (let s = 1; s <= n && u; s++) u = newton(c, 0, u, fromT.map((a, i) => a + (s / n) * (toT[i]! - a)));
    return u;
  };
  type Root = { T: readonly number[]; U: readonly number[] };
  /** Try a cell from guess g; returns a float root found inside it (its centre's, or a part's), or null. */
  const tryCell = (t: I[], g: Root): Root | null => {
    const tc = t.map(mid), width = Math.max(...t.map((x) => x[1] - x[0]));
    if (attempts >= budget) { cells.push({ state: "not-proven", t, reason: "cell-budget", detail: `${budget} cells tried` }); return null; }
    attempts++;
    const m = follow(g.T, g.U, tc, width), here: Root | null = m ? { T: tc, U: m } : null;
    let why: [PaveHalt, string] = ["bind-or-unresolved", "no Krawczyk box closed the loop with J nonsingular over the cell"];
    const got = m && certifyCell(c, t, m);
    if (got) {
      const seg = readSegment(chain, c, 0, 0, got.K, got.X, []), stop = stopHit(chain, c, seg);
      if (stop) why = [stop[0], stop[1]];
      else {
        const cell: PaveCellCertified = { state: "certified", t, u: seg.u, box: seg.box, poses: seg.poses, joints: seg.joints, ...(seg.legs ? { legs: seg.legs } : {}) };
        if (!judge || width <= minWidth || judge(cell, poseIn(cell.u)) === "keep") { cells.push(cell); return here; }
        why = ["bind-or-unresolved", "split for the judge"];
      }
    }
    if (width <= minWidth) { cells.push({ state: "not-proven", t, reason: why[0], detail: why[1] }); return here; }
    const d = t.reduce((best, x, i) => (x[1] - x[0] > t[best]![1] - t[best]![0] ? i : best), 0), half = (t[d]![0] + t[d]![1]) / 2;
    const lo = t.map((x, i) => (i === d ? [x[0], half] as I : x)), hi = t.map((x, i) => (i === d ? [half, x[1]] as I : x));
    // The half nearer the guess first; the other follows on from the nearest root found so far.
    const [a, b] = g.T[d]! <= half ? [lo, hi] : [hi, lo];
    const ra = tryCell(a!, here ?? g), rb = tryCell(b!, here ?? ra ?? g);
    return here ?? rb ?? ra;
  };
  // Grid cells outward from the one holding the start, breadth first over shared faces, each warm-started
  // from a root found inside a neighbour already tried (never one carried from across a hole).
  const idx = (cellAt: readonly number[]) => cellAt.reduce((a, x) => a * grid + x, 0);
  const nbrsOf = (g: readonly number[]) => [...Array(k).keys()].flatMap((d) => [-1, 1].map((s) => g.map((x, i) => (i === d ? x + s : x)))).filter((nb) => nb.every((x) => x >= 0 && x < grid));
  const startCell = at.map((x) => Math.min(grid - 1, Math.floor(x * grid)));
  const local = new Map<number, Root | null>(), queued = new Set([idx(startCell)]);
  const queue: number[][] = [startCell];
  let stall = 0;
  for (let q = 0; q < queue.length; q++) {
    const g = queue[q]!, nb = nbrsOf(g);
    if (local.has(idx(g))) continue;
    const from = q === 0 ? { T: at, U: u0 } : nb.map((x) => local.get(idx(x))).find((r) => r) ?? null;
    const t = g.map((x) => [x / grid, (x + 1) / grid] as I);
    if (!from && attempts < budget && nb.some((x) => !local.has(idx(x))) && stall <= queue.length - q) {
      // No neighbour has a root yet, but one is still to be tried: come back after the others.
      stall++;
      queue.push(g);
      continue;
    }
    stall = 0;
    if (from) local.set(idx(g), tryCell(t, from));
    else {
      // Nothing left that could reach it.
      cells.push(attempts >= budget ? { state: "not-proven", t, reason: "cell-budget", detail: `${budget} cells tried` }
        : { state: "not-proven", t, reason: "start-not-assembled", detail: "no neighbouring cell found a closed pose to start from" });
      local.set(idx(g), null);
    }
    for (const x of nb) if (!queued.has(idx(x))) { queued.add(idx(x)); queue.push(x); }
  }

  // Joins: every pair of certified cells sharing a face, proven or not. A cell retried below is
  // replaced by null, so indices stay put.
  const slots: (PaveCell | null)[] = cells;
  // A neighbour's root may be this one's turned by whole turns (around a hole a free bar winds once):
  // each turn class takes one shift, the ground's none, so the shifted root is a root with the same read values.
  const classes = turnClasses(chain), groundClass = classes.get(chain.ground)!, TWO_PI = mul(pt(2), [Math.PI * (1 - 4e-16), Math.PI * (1 + 4e-16)] as I);
  const turned = (z: readonly I[], b: readonly I[]): I[] | null => {
    const shift = new Map<string, number>([[groundClass, 0]]);
    for (const [id, k] of c.index) {
      const want = Math.round((mid(b[3 * k + 2]!) - mid(z[3 * k + 2]!)) / (2 * Math.PI)), cls = classes.get(id)!;
      if ((shift.get(cls) ?? want) !== want) return null;
      shift.set(cls, want);
    }
    return z.map((x, i) => {
      const id = c.moving[Math.floor(i / 3)];
      return i < 3 * c.moving.length && i % 3 === 2 && shift.get(classes.get(id!)!) ? add(x, mul(pt(shift.get(classes.get(id!)!)!), TWO_PI)) : x;
    });
  };
  const joinedOver = (a: PaveCellCertified, b: PaveCellCertified, face: readonly I[]) => {
    const fits = (z: readonly I[]) => { const w = turned(z, b.box); return !!w && w.every((x, i) => x[0] <= x[1] && inside(x, b.box[i]!)); };
    // The whole cell's enclosure holds the roots on the face; failing that, contract it over the face.
    if (fits(a.u)) return true;
    const Y = inverse(floatJ(c, a.u.map(mid), 0, face.map(mid)).J);
    if (!Y) return false;
    let z: I[] = [...a.u];
    for (let i = 0; i < 6; i++) { z = tighten(c, ZERO, z, a.box, Y, face, 1); if (fits(z)) return true; }
    return false;
  };
  // Same branch along the whole face: on each piece, one cell's roots inside the other's box. Finer
  // pieces give tighter enclosures when one cell's box hugs its roots closely (ε-inflation).
  const joined = (a: PaveCellCertified, b: PaveCellCertified, face: readonly I[]) =>
    [1, 2, 4, 8].some((n) => facePieces(face, n).every((f) => joinedOver(a, b, f) || joinedOver(b, a, f)));
  const certAt = (i: number) => { const x = slots[i]; return x?.state === "certified" ? x : null; };
  const edges = new Map<number, { to: number; ok: boolean }[]>();
  const link = (fresh: readonly number[]) => {
    const isNew = new Set(fresh);
    for (const i of fresh) if (certAt(i) && !edges.has(i)) edges.set(i, []);
    for (const i of fresh) {
      const a = certAt(i);
      if (!a) continue;
      for (let j = 0; j < slots.length; j++) {
        const b = certAt(j);
        if (!b || j === i || (isNew.has(j) && j < i)) continue;
        const face = paveFace(a.t, b.t);
        if (!face) continue;
        const ok = joined(a, b, face);
        edges.get(i)!.push({ to: j, ok });
        edges.get(j)!.push({ to: i, ok });
      }
    }
  };
  link(slots.map((_, i) => i));
  const nbrs = (i: number) => (edges.get(i) ?? []).filter((e) => certAt(e.to));
  // The seed: a certified cell holding `at` whose box holds the start's root.
  let seed = slots.findIndex((x) => x?.state === "certified" && x.t.every((iv, d) => iv[0] <= at[d]! && at[d]! <= iv[1]) && x.box.every((b, n) => b[0] <= u0[n]! && u0[n]! <= b[1]));
  const found = seed >= 0;
  const component = (from: number) => {
    const dist = new Map<number, number>([[from, 0]]), order = [from];
    for (let q = 0; q < order.length; q++) for (const e of nbrs(order[q]!)) {
      if (e.ok && !dist.has(e.to)) { dist.set(e.to, dist.get(order[q]!)! + 1); order.push(e.to); }
    }
    return dist;
  };
  /** The kept cells: the seed's joined set, less, while two kept cells share a face that does not join, the one further out. */
  const settle = () => {
    if (!found) {
      // No cell holds the start's root: keep the largest joined set (reported with seed −1).
      let best = new Map<number, number>();
      const seen = new Set<number>();
      for (let i = 0; i < slots.length; i++) if (certAt(i) && !seen.has(i)) { const d = component(i); for (const x of d.keys()) seen.add(x); if (d.size > best.size) best = d; }
      seed = [...best.keys()][0] ?? -1;
    }
    const live = new Set<number>(seed >= 0 ? component(seed).keys() : []);
    for (;;) {
      const dist = seed >= 0 ? component(seed) : new Map<number, number>();
      for (const i of [...live]) if (!dist.has(i)) live.delete(i);
      let drop = -1;
      for (const i of live) for (const e of nbrs(i)) if (!e.ok && live.has(e.to)) {
        const far = dist.get(i)! >= dist.get(e.to)! ? i : e.to;
        if (drop < 0 || dist.get(far)! > dist.get(drop)!) drop = far;
      }
      if (drop < 0) return live;
      live.delete(drop);
      // Cut the dropped cell's joins, so what hangs only on it is dropped too.
      for (const e of edges.get(drop)!) e.ok = false;
      for (const e of nbrs(drop)) for (const back of edges.get(e.to)!) if (back.to === drop) back.ok = false;
    }
  };
  let live = settle();
  // Repair: a cell certified on another branch (Newton walked across a fold) beside a kept cell is
  // tried again from that kept cell's root, layer by layer. Each region at most once.
  const retried = new Set<string>();
  for (;;) {
    const redo = slots.flatMap((x, i) => {
      if (x?.state !== "certified" || live.has(i) || retried.has(JSON.stringify(x.t))) return [];
      const kept = nbrs(i).find((e) => live.has(e.to));
      return kept ? [[i, kept.to] as const] : [];
    });
    if (!redo.length) break;
    const before = slots.length;
    for (const [i, n] of redo) {
      const x = slots[i]!, from = certAt(n)!;
      retried.add(JSON.stringify(x.t));
      for (const e of edges.get(i) ?? []) edges.set(e.to, (edges.get(e.to) ?? []).filter((back) => back.to !== i));
      edges.delete(i);
      slots[i] = null;
      tryCell(x.t.map((iv) => [iv[0], iv[1]] as I), { T: from.t.map(mid), U: from.u.map(mid) });
    }
    link(slots.map((_, i) => i).slice(before));
    live = settle();
  }
  let joins = 0;
  for (const i of live) for (const e of nbrs(i)) if (e.ok && live.has(e.to) && e.to > i) joins++;
  const index = new Map<number, number>(), out: PaveCell[] = [];
  for (const [i, x] of slots.entries()) {
    if (!x) continue;
    index.set(i, out.length);
    out.push(x.state === "certified" && !live.has(i)
      ? { state: "not-proven", t: x.t, reason: "branch-not-joined", detail: "certified alone, but not joined face to face to the start's branch" } : x);
  }
  return {
    state: out.every((x) => x.state === "certified") ? "certified" : "not-proven", cells: out,
    seed: found ? index.get(seed)! : -1, joins, attempts,
  };
}
