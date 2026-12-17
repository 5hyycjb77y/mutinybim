// SPDX-License-Identifier: Apache-2.0
/**
 * Vehicle swept paths (workshop: ROLL.md, roadmap step 9). Tyres on a floor are not a joint: the
 * pose depends on the whole path. Under the stop-to-steer contract, with the low-speed single-track
 * model and its reference point at the rear-axle midpoint, every path segment is a rigid move of the
 * body: a straight is a translation, and an arc is a turn about a fixed centre (the ICR), which sits
 * on the rear-axle line at (0, ±R) in the body frame. Offtracking falls out of that geometry.
 *
 * So no unknown is solved and nothing here needs Krawczyk. Each segment is checked in closed form,
 * in outward-rounded intervals, both ways round:
 *  - each obstacle vertex (or post centre) traced in the BODY frame against each body layer, and
 *  - each body-layer corner traced in the WORLD frame against each box obstacle.
 * Two convex shapes that start apart can first meet only as a vertex of one on an edge of the
 * other, so the least of those traces is the least clearance of the move. A trace's least distance
 * to a rectangle lies at an end, an axis point or a corner-ray point (on an arc), or at the foot of
 * a corner (on a straight). Crossing an edge is also tested, as a backstop: in 200,000 random boxes
 * (13 Dec, sampled) it never caught a touch the candidate points had missed.
 *
 * Verdicts (D1–D3): Blocked needs a pose surely on the path whose point is surely inside (a post:
 * surely nearer than its radius), on exact geometry. Contact that is only possible is Not proven.
 * Less than the required clearance stays Clear on travel and gives a "short" requirement row.
 * The path itself can fail: a radius tighter than the steering lock allows, or poses that drift.
 * What this does not cover fails closed or is listed: slip, folding mirrors, a trailer against its tractor (unless trailer.againstTractor), a third trailer.
 *
 * Steering ramps (clothoids). A driver can't snap the wheel to lock, so a segment of kind "clothoid"
 * lets the reference path's curvature run linearly from k0 to k1 over its length (k = tan(steer) /
 * wheelbase, + left), the way a straight→arc join really drives. The route is still the path of the
 * rear-axle midpoint, as for straights and arcs, so the rear axle traces the clothoid itself and the
 * body's heading is the quadratic h(s) = h0 + k0·s + (k1 − k0)·s²/(2L): no tractrix ODE is left to
 * solve (that arises only for a clothoid prescribed for the FRONT axle). The front axle, at the
 * wheelbase ahead, traces the derived curve. The position is a Fresnel integral, enclosed by
 * composite Simpson on a power-of-two grid with its proven remainder (|Δ|⁵/2880 · max|g⁗|, g = cos h
 * or sin h, |g⁗| ≤ a⁴ + 6a²b + 3b² with a = max|h'|, b = |h''|), all in outward-rounded intervals.
 * Over a piece of the segment the pose is boxed by the mean value theorem: x ∈ x(sa) + [0, Δ]·cos h(S).
 * Obstacle tests then bisect (best first, branch and bound): a piece is settled when a separating
 * axis parts the shapes for every pose in its box and its vertex-distance bound is within
 * CLOTHOID_TOL_MM of the least distance reached so far; contacts are witnessed at point poses.
 * So a clothoid's least clearance is certified to within CLOTHOID_TOL_MM, not in closed form. A rear tandem is declared, not modelled: its midpoint stands in for one
 * axle (TANDEM_MIDPOINT, an assumption the caller lists).
 *
 * Trailers. A vehicle may tow one trailer on a hitch pin `hitch` mm behind its rear axle; the trailer's
 * axle follows the pin as a tractrix, the hitch angle ψ obeying dψ/ds = κ − (sin ψ − eκ cos ψ)/L_t,
 * which has no closed form once κ varies. geometry/follower.ts encloses ψ by a validated integrator
 * (a priori Picard box, second-order Taylor step, mean-value Jacobian), segment by segment. The
 * trailer's pose is then a function of the tractor's and ψ, and its layers are tested like a
 * clothoid's, by best-first bisection, to within TRAILER_TOL_MM. The jackknife limit is declared:
 * when the enclosure of ψ over a segment is not strictly inside ±maxHitchDeg the path halts there
 * (hitch-limit-exceeded once a grid pose is surely past it, else hitch-limit-unresolved), Not
 * proven like a radius under the steering lock: the rig can't drive that path, which is not a hit.
 * Tractor against trailer (trailer.againstTractor): seen from the tractor, the trailer only turns
 * about the hitch pin, its heading −ψ, so over a segment it sweeps the arc of hitch angles the
 * enclosure holds. Each trailer layer is traced against each tractor layer whose height band meets
 * it in closed form, both ways round, as on an arc segment (lower: over the hull of the segment's ψ
 * boxes, which holds every angle the rig takes); reached values and contact witnesses are taken at
 * the enclosure's grid poses. A touch witnessed there before the jackknife limit is Blocked. A
 * segment whose ψ leaves the limit still halts (Not proven) unless, before the limit, a grid pose
 * already shows the trailer folded into the cab: then that contact is Blocked, the path valid to the
 * last grid step strictly within the limit, and the segment reported as partial: its obstacles sought, by
 * bisection, up to the first fold contact (a world hit before it is the first contact).
 * A tiller (trailer.tiller: the ladder truck's rear-steered trailer) steers the trailer's axle by the
 * tillerman's declared law δ = −gain·ψ, so the trailer turns faster and its tail swings out of the
 * turn instead of cutting the corner: follower.ts encloses the tillered ODE, and the trailer's view
 * gains a sideways axle speed −σ·tan(gain·ψ). The law is the tillerman's, declared, not his skill. Or
 * the tillerman's schedule (trailer.tiller.schedule): the axle's angle δt(s) piecewise linear in route
 * length, strictly within the tiller's lock over each segment (steer-lock-exceeded / -unresolved); the
 * hitch angle then obeys dψ/ds = κ − (sin(ψ − δt) − eκ cos(ψ − δt))/(L_t cos δt) (follower.ts
 * scheduledRun; behind a front-axle clothoid, drivenRun with the schedule), the gain law at δt = −gψ.
 *
 * Front-axle clothoids (a clothoid with axle "front"). A driver steers the front wheels onto a line, and
 * the rear axle cuts inside it. With the ramp laid on the front axle's path, the body is that path's
 * follower: a trailer whose pin is the front axle (e = 0) and whose length is the wheelbase, its hitch
 * angle the steering angle δ, so dδ/ds = κ_f − sin δ / wheelbase (s along the front path). follower.ts
 * encloses δ, the body is posed from the front pose and δ like a trailer, and its layers are tested by
 * the same bisection (TRAILER_TOL_MM). The steering lock is the follower's limit: δ must stay strictly
 * within ±maxSteerDeg (steer-lock-exceeded / -unresolved). On a long front arc of radius R_f, δ settles
 * at asin(wheelbase/R_f) and the rear axle runs a circle of radius √(R_f² − wheelbase²). A trailer behind
 * a front-axle clothoid is a cascade of two followers: the tractor's rear axle follows the front path, and
 * the trailer follows the hitch, its hitch-angle ODE driven by the enclosed steering angle (the tractor
 * rolls at cos δ and turns at sin δ / wheelbase per unit of front path: follower.ts drivenRun). On a long
 * front arc the trailer settles at its steady angle on the rear radius √(R_f² − wheelbase²). Either enclosure
 * (the steering angle's or a hitch angle's) wider than TOW_DRIFT_RAD at a segment's end halts the path (pose-drift).
 *
 * Doubles (trailer.trailer: a B-train, a dolly train, a tug's baggage carts). A second trailer hangs on a pin
 * behind the first trailer's axle, which leads it as the tractor leads the first: rolling along its own
 * heading at v₁ = v cos ψ₁ + e₁ω sin ψ₁ and turning at ω₁ = (v sin ψ₁ − e₁ω cos ψ₁)/L₁ per unit fraction (v,
 * ω the tractor's), so the second hitch angle obeys dψ₂/dφ = ω₁ − (v₁ sin ψ₂ − e₂ω₁ cos ψ₂)/L₂, driven by the
 * first's enclosure (follower.ts chainedRun, trailerLead). The first may be tillered by a gain (not a schedule):
 * its steered axle then also moves sideways, u = −σ·tan gψ₁ (σ its speed along the trailer), so the second's pin
 * gains u cos ψ₂ across the second trailer (follower.ts tilleredLead): dψ₂/dφ = ω₁ − (v₁ sin ψ₂ − e₂ω₁ cos ψ₂ +
 * u cos ψ₂)/L₂. On a long arc it settles where steadySecondBehind says. Each hitch has its own declared jackknife limit and a halt names it; no segment is
 * partial with doubles. The second's layers are swept like the first's; with trailer.trailer.againstTrailer
 * they are traced against the first's (in its frame the second turns about the pin, closed form as for the
 * tractor), and with trailer.trailer.againstTractor against the tractor's, by bisection over both angles. On
 * a long arc each axle runs a smaller circle about the ICR: R₁ = √(R² + e₁² − L₁²), R₂ = √(R₁² + e₂² − L₂²).
 * Reversing a double is unstable (backwards each follower's F_ψ > 0: the enclosure's Jacobian grows, as the
 * real angles do), so a reversing segment is Not proven (hitch-limit-unresolved) unless trailer.trailer.reverse
 * declares it; then the run goes on and halts where either angle reaches its limit, its enclosure has no a
 * priori box, or it widens past TOW_DRIFT_RAD (pose-drift, naming the hitch).
 * A converter dolly (trailer.trailer.dolly: an A-dolly, as a road train is built) puts one more follower in the
 * cascade: the dolly's axle follows the drawbar pin (e₂ behind the first trailer's axle, drawbar d) and the second
 * trailer's kingpin sits on the dolly's fifth wheel (f behind its axle), so the second follows the dolly's axle as it
 * followed the first's. Three hitch angles, each with its own declared limit; a halt at the drawbar names the dolly
 * (halt.hitch "dolly"). On a long arc the dolly's axle runs R_D = √(R₁² + e₂² − d²) and the second's √(R_D² + f² − L₂²)
 * (behind a tillered first: from the geometry, steadySecondBehind). The second against the first is then bisected over
 * both angles' enclosures (no single pin to turn about).
 *
 * Obstacle boxes are axis-aligned in the world, or turned about the vertical by rotDeg about their
 * plan centre. A turned box is checked exactly, in its own frame: turning the whole plane by −rotDeg
 * about that centre is a rigid motion, so the box becomes axis-aligned there, the vehicle's moves stay
 * straights and arcs, and every distance and witness is the same. The turned pose is an outward-
 * rounded interval like any other, so nothing is lost but a few ulps.
 */
import { chainedRun, drivenRun, followerRun, scheduleOn, scheduledRun, steadyHitch, steadySteeredHitch, steadyTillerHitch, trailerLead, type FollowerRun, type FollowerSpec, type Lead, type SteerSchedule, type TillerKnot } from "./follower";
import { DEG_TO_RAD, add, atanI, cosI, mul, neg, out, pt, recip, sinI, sqr, sqrtI, sub, type I } from "./interval";

export interface VehicleLayer { readonly id: string; readonly x: readonly [number, number]; readonly y: readonly [number, number]; readonly z: readonly [number, number] }
export interface Vehicle {
  /** mm, rear axle to front axle. */
  readonly wheelbase: number;
  /** mm, wheel centre to wheel centre (reported, not swept). */
  readonly track: number;
  /** A rear tandem: two axles `spread` mm apart, centre to centre. The body frame origin and the
   * wheelbase are then measured to the tandem's midpoint, the effective rear axle (an assumption). */
  readonly tandem?: { readonly spread: number };
  readonly maxSteerDeg: number;
  /** Plan rectangles in the body frame (origin at the rear-axle midpoint, x forward, y left), each with a height band. */
  readonly layers: readonly VehicleLayer[];
  /** One towed trailer (or a tiller's rear section) on a hitch pin. */
  readonly trailer?: Trailer;
}
/** A trailer: its axle follows the hitch pin as a tractrix (geometry/follower.ts). */
export interface Trailer {
  /** mm, hitch pin behind the tractor's rear-axle midpoint (negative: ahead of it, a fifth wheel). */
  readonly hitch: number;
  /** mm, hitch pin to the trailer's axle midpoint (> 0). */
  readonly wheelbase: number;
  /** The jackknife limit: the hitch angle must stay strictly within ±maxHitchDeg (0 < it < 180). */
  readonly maxHitchDeg: number;
  /** Hitch angle at the start, degrees: tractor heading − trailer heading (+ left). Default 0. */
  readonly startHitchDeg?: number;
  /** Test the trailer's layers against the tractor's (pairs whose height bands meet) over the route. */
  readonly againstTractor?: boolean;
  /** A tillerman steers the trailer's axle δ = −gain·ψ (0 < gain ≤ 1, gain·maxHitchDeg < 90), or by a
   * schedule: δ(s) piecewise linear in route length between knots (at strictly increasing; constant before
   * the first and after the last), held strictly within ±maxSteerDeg (0 < it < 90, the tiller's lock). */
  readonly tiller?: { readonly gain: number; readonly schedule?: undefined } | { readonly gain?: undefined; readonly schedule: readonly TillerKnot[]; readonly maxSteerDeg: number };
  /** Plan rectangles in the trailer frame (origin at its axle midpoint, x towards the hitch, y left); ids
   * distinct from the tractor's. */
  readonly layers: readonly VehicleLayer[];
  /** A second trailer hitched behind this one (a B-train, a dolly train, a tug's baggage carts). This
   * trailer may then be tillered by a gain, not by a schedule. */
  readonly trailer?: SecondTrailer;
}
/** The second trailer of a double: its axle follows a pin `hitch` mm behind the FIRST trailer's axle midpoint
 * (negative: ahead of it), driven by the first trailer's enclosed heading and turn rate (follower.ts
 * chainedRun). Untillered; layer ids distinct from the tractor's and the first trailer's. */
export interface SecondTrailer {
  readonly hitch: number;
  readonly wheelbase: number;
  /** The second hitch's jackknife limit: its angle (first trailer's heading − second's) strictly within ±maxHitchDeg. */
  readonly maxHitchDeg: number;
  readonly startHitchDeg?: number;
  /** Test this trailer's layers against the tractor's (both hitch angles posed). */
  readonly againstTractor?: boolean;
  /** Test this trailer's layers against the first trailer's (it turns about its pin there). */
  readonly againstTrailer?: boolean;
  /** Reversing a double is unstable (each follower diverges backwards): a reversing segment is Not proven
   * unless this is declared, and even then the path halts where the enclosure of the hitch angles blows up. */
  readonly reverse?: boolean;
  readonly layers: readonly VehicleLayer[];
  /** A converter dolly (an A-dolly, as a road train is built): this trailer's front rests on a fifth wheel on a
   * dolly whose drawbar hangs on the pin `hitch` mm behind the first trailer's axle. Then `hitch` is the drawbar's
   * pin, `wheelbase` the kingpin to this trailer's axle, and maxHitchDeg / startHitchDeg are the fifth wheel's
   * angle (dolly heading − this trailer's); the drawbar has its own limit. The dolly is swept as no layers (it
   * runs under this trailer's nose). */
  readonly dolly?: ConverterDolly;
}
/** A converter dolly: its axle follows the drawbar pin as a tractrix, and the second trailer's kingpin sits on its
 * fifth wheel. */
export interface ConverterDolly {
  /** mm, drawbar pin (behind the first trailer's axle) to the dolly's axle midpoint (> 0). */
  readonly drawbar: number;
  /** mm, the fifth wheel (the second trailer's kingpin) behind the dolly's axle midpoint (negative: ahead of it). Default 0. */
  readonly fifthWheel?: number;
  /** The drawbar's jackknife limit: its angle (first trailer's heading − the dolly's) strictly within ±maxHitchDeg. */
  readonly maxHitchDeg: number;
  readonly startHitchDeg?: number;
}
/** length and deg are signed: negative is reversing. side is the way the front wheels are turned. */
export type PathSegment =
  | { readonly kind: "straight"; readonly length: number }
  | { readonly kind: "arc"; readonly radius: number; readonly side: "left" | "right"; readonly deg: number }
  /** A steering ramp: the rear-axle path's curvature runs linearly from k0 to k1 (1/mm, + left: k =
   * tan(steer) / wheelbase, so ±1/R on an arc of radius R) over `length` mm (negative reverses).
   * axle "front": the ramp is laid on the FRONT axle's path instead (how a driver steers: the front
   * wheels take the line), over `length` mm of that path, and the rear axle follows as a tractrix
   * (the steering angle is the follower's hitch angle). The wheels start at startSteerDeg (+ left), by
   * default where the previous segment left them: 0 after a straight or at the start, atan(wheelbase/R)
   * after an arc, atan(wheelbase·k1) after a rear clothoid, the end angle after a front one. */
  | { readonly kind: "clothoid"; readonly length: number; readonly k0: number; readonly k1: number; readonly axle?: "rear" | "front"; readonly startSteerDeg?: number };
export type PathObstacle =
  /** x and y are the box's spans before it is turned rotDeg (ccw, about the vertical) about their centre. */
  | { readonly id: string; readonly kind: "box"; readonly x: readonly [number, number]; readonly y: readonly [number, number]; readonly z: readonly [number, number]; readonly rotDeg?: number; readonly clearance?: number; readonly grade?: "exact" | "outer" }
  | { readonly id: string; readonly kind: "post"; readonly at: readonly [number, number]; readonly radius: number; readonly z: readonly [number, number]; readonly clearance?: number; readonly grade?: "exact" | "outer" };
export interface VehiclePath {
  readonly vehicle: Vehicle;
  readonly start: { readonly x: number; readonly y: number; readonly headingDeg: number };
  readonly segments: readonly PathSegment[];
  readonly obstacles: readonly PathObstacle[];
}
export type PathHalt = "steer-lock-exceeded" | "steer-lock-unresolved" | "pose-drift" | "path-invalid" | "hitch-limit-exceeded" | "hitch-limit-unresolved";
/** Heading h in radians; c and s are cos h and sin h, recomputed from h so they never compound. */
export interface PathPose { readonly x: I; readonly y: I; readonly h: I; readonly c: I; readonly s: I }
export interface PairResult {
  readonly layer: string; readonly obstacle: string;
  /** Certified least distance over the segment (a post: from its surface). ≤ 0 when touching can't be ruled out. */
  readonly lower: number;
  /** A distance surely reached on the segment, and where (route length, mm). */
  readonly upper: number; readonly upperAt: number;
  /** Route length of a witnessed contact pose, if any. */
  readonly contactAt: number | null;
}
export interface SegmentResult {
  readonly index: number; readonly from: number; readonly to: number;
  readonly start: PathPose; readonly end: PathPose;
  readonly pairs: readonly PairResult[];
  /** For an arc: steady-state offtracking (front-axle mid radius − rear) and the swept annulus. */
  readonly offtracking?: { readonly radius: number; readonly frontAxle: number; readonly offtrack: number; readonly inner: number; readonly outer: number; readonly sweptWidth: number };
  /** For a clothoid: the steering angle at its two ends (degrees, + left; atan(wheelbase·k)). */
  readonly steer?: { readonly fromDeg: number; readonly toDeg: number };
  /** With a trailer: the hitch angle at the two ends (midpoints of their enclosures) and the most it
   * can reach over the segment (certified: the enclosure's largest |ψ|), degrees. */
  readonly hitch?: { readonly fromDeg: number; readonly toDeg: number; readonly maxAbsDeg: number };
  /** With a trailer, on an arc: where it would settle (reported, floats): the steady hitch angle, the
   * trailer axle's radius about the ICR and its offtracking inside the tractor's rear axle (null: never settles). */
  readonly trailerSteady?: { readonly hitchDeg: number; readonly axleRadius: number; readonly offtrack: number } | null;
  /** With a second trailer: its hitch angle (first trailer's heading − second's), as hitch is the first's. */
  readonly hitch2?: { readonly fromDeg: number; readonly toDeg: number; readonly maxAbsDeg: number };
  /** With a second trailer, on an arc: where it would settle (floats). Its leader, the first trailer's axle,
   * runs the circle R₁ = √(R² + e₁² − L₁²); its axle then runs R₂ = √(R₁² + e₂² − L₂²); offtrack is R − R₂. */
  readonly trailer2Steady?: { readonly hitchDeg: number; readonly axleRadius: number; readonly offtrack: number } | null;
  /** With a converter dolly: its drawbar angle (first trailer's heading − the dolly's), as hitch is the first's. */
  readonly hitchDolly?: { readonly fromDeg: number; readonly toDeg: number; readonly maxAbsDeg: number };
  /** With a converter dolly, on an arc: where the drawbar would settle (floats) and the dolly axle's radius. */
  readonly dollySteady?: { readonly hitchDeg: number; readonly axleRadius: number } | null;
  /** With trailer.againstTractor: each trailer layer (layer) against each tractor layer (obstacle: its id). */
  readonly coupling?: readonly PairResult[];
  /** A segment the path halts in (the jackknife limit) that still carries a witnessed contact of the
   * trailer with its tractor before the limit: it runs only to `to`, the end of the hitch angle's
   * enclosure strictly within the limit; coupling lists only the pairs witnessed in contact (lower 0: no
   * clearance is claimed). Its pairs are the world's
   * obstacles sought up to `sought`, the first fold contact (past it the rig is folded into itself). */
  readonly partial?: true;
  /** On a partial segment: the route length up to which its obstacle pairs hold (the first fold contact). */
  readonly sought?: number;
}
export interface PathResult {
  readonly state: "clear" | "blocked" | "not-proven";
  readonly length: number;
  /** Route length up to which the path itself is valid (steering lock, drift). */
  readonly validTo: number;
  readonly halt?: { readonly reason: PathHalt; readonly segment: number; readonly detail?: string; readonly hitch?: 1 | 2 | "dolly" };
  readonly segments: readonly SegmentResult[];
  readonly firstContact: { readonly obstacle: string; readonly layer: string; readonly at: number; readonly grade: "exact" | "outer" } | null;
  readonly touchPossible: readonly { readonly obstacle: string; readonly layer: string; readonly segment: number; readonly from: number }[];
  /** Least clearance to each obstacle, over every layer and segment, as [certified lower, reached upper]. */
  readonly clearance: readonly { readonly obstacle: string; readonly lower: number; readonly upper: number; readonly at: number; readonly required: number }[];
}

// ---------------------------------------------------------------- interval plane geometry
type V = { readonly x: I; readonly y: I };
const V = (x: I, y: I): V => ({ x, y });
const P = (x: number, y: number): V => V(pt(x), pt(y));
const vadd = (a: V, b: V) => V(add(a.x, b.x), add(a.y, b.y));
const vsub = (a: V, b: V) => V(sub(a.x, b.x), sub(a.y, b.y));
const cross = (a: V, b: V) => sub(mul(a.x, b.y), mul(a.y, b.x));
const dot = (a: V, b: V) => add(mul(a.x, b.x), mul(a.y, b.y));
const scale = (k: I, a: V) => V(mul(k, a.x), mul(k, a.y));
/** Rotate u by the angle whose cosine and sine are c, s. */
const rot = (u: V, c: I, s: I) => V(sub(mul(c, u.x), mul(s, u.y)), add(mul(s, u.x), mul(c, u.y)));
const E_XP: V = P(1, 0), E_XN: V = P(-1, 0), E_YP: V = P(0, 1), E_YN: V = P(0, -1);
const hull = (a: I, b: I): I => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
const width = (x: I) => x[1] - x[0];
const mid = (x: I) => (x[0] + x[1]) / 2;

interface Rect { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number }
/** Distance from every point of q to r, enclosed (0 inside). */
function distRect(q: V, r: Rect): I {
  // sub(pt(a), q.x) and sub(q.x, pt(b)) written out; the same arithmetic.
  const qx0 = q.x[0], qx1 = q.x[1], qy0 = q.y[0], qy1 = q.y[1];
  const lx = out(r.x0 - qx1, r.x0 - qx0), hx = out(qx0 - r.x1, qx1 - r.x1);
  const ly = out(r.y0 - qy1, r.y0 - qy0), hy = out(qy0 - r.y1, qy1 - r.y1);
  const dx: I = [Math.max(lx[0], 0, hx[0]), Math.max(lx[1], 0, hx[1])];
  const dy: I = [Math.max(ly[0], 0, hy[0]), Math.max(ly[1], 0, hy[1])];
  const d = sqrtI(add(sqr(dx), sqr(dy)));
  return [Math.max(0, d[0]), d[1]];
}
const surelyIn = (q: V, r: Rect) => q.x[0] > r.x0 && q.x[1] < r.x1 && q.y[0] > r.y0 && q.y[1] < r.y1;
type Corners = readonly [V, V, V, V];
const corners = (r: Rect): Corners => [P(r.x0, r.y0), P(r.x1, r.y0), P(r.x1, r.y1), P(r.x0, r.y1)];

/** A traced point against a rectangle: certified least distance, a reached distance, a witness. */
interface Trace { lower: number; upper: number; upperF: number; contactF: number | null }
/** `post` > 0: the obstacle is a disc of that radius about the traced point, so contact is d < post. */
const contactAt = (q: V, d: I, r: Rect, post: number) => (post > 0 ? d[1] < post : surelyIn(q, r));

/**
 * Point P0 turning about C (dir +1 ccw, −1 cw) through the angle A (radians, an interval), against r
 * (rc: its corners). With `post` > 0 the traced point is a post's centre and the clearance is its
 * distance less the radius: the centre can cross into r between the candidate directions (each
 * candidate outside), so the edge-crossing test runs for posts too, and a crossing bounds the
 * clearance by −post (the centre on r), not 0.
 */
function arcTrace(C: V, P0: V, dir: 1 | -1, A: I, r: Rect, rc: Corners, post: number): Trace {
  const u0 = vsub(P0, C), rho2 = add(sqr(u0.x), sqr(u0.y)), rho = sqrtI(rho2);
  const n = Math.max(1, Math.ceil(A[1] / (Math.PI / 2)));
  const t: Trace = { lower: Infinity, upper: Infinity, upperF: 0, contactF: null };
  const sgn = (x: I): I => (dir > 0 ? x : neg(x));
  const rotBy = (f: I) => { const ang = mul(A, f); return rot(u0, cosI(ang), sgn(sinI(ang))); };
  const midA = mid(A);
  const fracOf = (v: V) => { // where along the arc a direction lies: reporting only
    const a = Math.atan2(dir * mid(cross(u0, v)), mid(dot(u0, v)));
    return Math.min(1, Math.max(0, (a < 0 ? a + 2 * Math.PI : a) / midA));
  };
  // The candidate directions depend on C, ρ and r only, not on the sub-arc.
  let cornerTouch = false;
  const dirs: V[] = [scale(rho, E_XP), scale(rho, E_XN), scale(rho, E_YP), scale(rho, E_YN)];
  for (const K of rc) {
    const w = vsub(K, C), len = sqrtI(add(sqr(w.x), sqr(w.y)));
    if (!(len[0] > 0)) { cornerTouch = true; continue; } // C on a corner: no direction, fail closed
    const sc = mul(rho, recip(len));
    dirs.push(scale(sc, w), scale(neg(sc), w));
  }
  /** Whether the arc from ua to ub may cross the edge line X (x = X when alongY) between lo and hi. */
  const crosses = (X: number, lo: number, hi: number, alongY: boolean, ua: V, ub: V): boolean => {
    const dd = sub(pt(X), alongY ? C.x : C.y), disc = sub(rho2, sqr(dd));
    if (disc[1] < 0) return false;
    const h = sqrtI(disc);
    for (const hh of [h, neg(h)]) {
      const v = alongY ? V(dd, hh) : V(hh, dd), q = vadd(C, v), along = alongY ? q.y : q.x;
      if (along[1] >= lo && along[0] <= hi) {
        const a = sgn(cross(ua, v)), b = sgn(cross(v, ub));
        if (a[1] >= 0 && b[1] >= 0) return true;
      }
    }
    return false;
  };
  let touch = cornerTouch, ua = u0;
  for (let k = 0; k < n; k++) {
    // ub of sub-arc k is ua of k + 1: the same rotBy(out((k + 1)/n)), computed once.
    const fb = (k + 1) / n, ub = rotBy(out(fb, fb));
    let subLower = Infinity;
    const visit = (q: V, f: number | (() => number), sure: boolean) => {
      const d = distRect(q, r), lo = d[0] - post;
      subLower = Math.min(subLower, lo);
      t.lower = Math.min(t.lower, lo);
      if (!sure) return;
      const needUpper = d[1] - post < t.upper, needContact = t.contactF === null && contactAt(q, d, r, post);
      if (!needUpper && !needContact) return;
      const at = typeof f === "number" ? f : f();
      if (needUpper) { t.upper = d[1] - post; t.upperF = at; }
      if (needContact) t.contactF = at;
    };
    visit(vadd(C, ua), k / n, true);
    visit(vadd(C, ub), fb, true);
    for (const v of dirs) {
      const a = sgn(cross(ua, v)), b = sgn(cross(v, ub));
      if (a[1] >= 0 && b[1] >= 0) visit(vadd(C, v), () => fracOf(v), a[0] > 0 && b[0] > 0);
    }
    // Crossing an edge of r between candidates (only possible contact; a witness needs a sure pose).
    // A post's centre can cross too; skip only once this sub-arc already reaches the least bound, −post.
    const subTouch = (post === 0 || subLower > -post)
      && (crosses(r.x0, r.y0, r.y1, true, ua, ub) || crosses(r.x1, r.y0, r.y1, true, ua, ub) || crosses(r.y0, r.x0, r.x1, false, ua, ub) || crosses(r.y1, r.x0, r.x1, false, ua, ub));
    if (subTouch) touch = true;
    // Certified sample poses, for a witness only. With no crossing, no corner on C and every candidate
    // beyond post, every pose of this sub-arc is apart from r: no sample can witness a contact.
    if (t.contactF === null && (cornerTouch || subTouch || !(subLower > 0))) for (let j = 1; j < 32; j++) {
      const f = (k + j / 32) / n, q = vadd(C, rotBy(out(f, f))), d = distRect(q, r);
      if (contactAt(q, d, r, post)) {
        t.contactF = f;
        // A witnessed overlap is a reached clearance too.
        if (post > 0 && d[1] - post < t.upper) { t.upper = d[1] - post; t.upperF = f; }
        break;
      }
    }
    ua = ub;
  }
  if (touch) t.lower = Math.min(t.lower, post > 0 ? -post : 0);
  return t;
}

/** Point K moving by D (straight), against r (rc: its corners). `post` as in arcTrace. */
function lineTrace(K: V, D: V, r: Rect, rc: Corners, post: number): Trace {
  const t: Trace = { lower: Infinity, upper: Infinity, upperF: 0, contactF: null };
  const visit = (q: V, f: number, sure: boolean) => {
    const d = distRect(q, r);
    t.lower = Math.min(t.lower, d[0] - post);
    if (sure && d[1] - post < t.upper) { t.upper = d[1] - post; t.upperF = f; }
    if (sure && t.contactF === null && contactAt(q, d, r, post)) t.contactF = f;
  };
  const Kend = vadd(K, D);
  visit(K, 0, true);
  visit(Kend, 1, true);
  const dd = dot(D, D);
  if (dd[0] > 0) {
    const inv = recip(dd);
    for (const Q of rc) {
      const f = mul(dot(vsub(Q, K), D), inv);
      if (f[1] < 0 || f[0] > 1) continue;
      const fc: I = [Math.max(0, f[0]), Math.min(1, f[1])];
      visit(vadd(K, scale(fc, D)), mid(fc), f[0] >= 0 && f[1] <= 1);
    }
  }
  // A segment can cross r with every candidate outside it: a post's centre as well as a corner.
  if (post === 0 || t.lower > -post) {
    // The segment meets r unless an axis separates them: x, y, or the segment's normal.
    const xs = hull(K.x, Kend.x), ys = hull(K.y, Kend.y), nrm = V(neg(D.y), D.x);
    const side = rc.map((Q) => dot(vsub(Q, K), nrm));
    const apart = xs[1] < r.x0 || xs[0] > r.x1 || ys[1] < r.y0 || ys[0] > r.y1 || side.every((s) => s[0] > 0) || side.every((s) => s[1] < 0);
    if (!apart) t.lower = Math.min(t.lower, post > 0 ? -post : 0);
  }
  // Every pose is apart from r when the bound says so and the candidates covered the segment: the
  // corner feet (dd > 0), or a D that holds 0, where K + f·D ⊆ K + D for every f in [0, 1].
  const apartAll = t.lower > 0 && (dd[0] > 0 || (D.x[0] <= 0 && D.x[1] >= 0 && D.y[0] <= 0 && D.y[1] >= 0));
  if (t.contactF === null && !apartAll) for (let j = 1; j < 32; j++) {
    const f = j / 32, q = vadd(K, scale(out(f, f), D)), d = distRect(q, r);
    if (contactAt(q, d, r, post)) {
      t.contactF = f;
      if (post > 0 && d[1] - post < t.upper) { t.upper = d[1] - post; t.upperF = f; }
      break;
    }
  }
  return t;
}

// ---------------------------------------------------------------- the path
const toWorld = (p: PathPose, b: V) => V(add(p.x, sub(mul(p.c, b.x), mul(p.s, b.y))), add(p.y, add(mul(p.s, b.x), mul(p.c, b.y))));
const toBody = (p: PathPose, w: V) => { const d = V(sub(w.x, p.x), sub(w.y, p.y)); return V(add(mul(p.c, d.x), mul(p.s, d.y)), sub(mul(p.c, d.y), mul(p.s, d.x))); };
const layerRect = (l: VehicleLayer): Rect => ({ x0: l.x[0], x1: l.x[1], y0: l.y[0], y1: l.y[1] });
const zMeets = (a: readonly [number, number], b: readonly [number, number]) => a[0] <= b[1] && b[0] <= a[1];
export const DRIFT_MM = 1e-3;

const headed = (x: I, y: I, h: I): PathPose => ({ x, y, h, c: cosI(h), s: sinI(h) });
/** The start pose as intervals. */
export function startPose(start: VehiclePath["start"]): PathPose {
  return headed(pt(start.x), pt(start.y), mul(pt(start.headingDeg), DEG_TO_RAD));
}
/** Least turning radius the steering lock allows: wheelbase / tan(lock). */
export function minRadius(v: Vehicle): I {
  const a = mul(pt(v.maxSteerDeg), DEG_TO_RAD);
  return mul(mul(pt(v.wheelbase), cosI(a)), recip(sinI(a)));
}
/** One segment's motion: the end pose, and how to trace a body point and a world point. */
function motion(p: PathPose, seg: Exclude<PathSegment, ClothoidSegment>) {
  if (seg.kind === "straight") {
    const D = V(mul(pt(seg.length), p.c), mul(pt(seg.length), p.s)), back = P(-seg.length, 0);
    return {
      end: { ...p, x: add(p.x, D.x), y: add(p.y, D.y) } as PathPose, length: Math.abs(seg.length),
      world: (K: V, r: Rect, rc: Corners, post: number) => lineTrace(K, D, r, rc, post),
      body: (Q: V, r: Rect, rc: Corners, post: number) => lineTrace(Q, back, r, rc, post),
    };
  }
  const side = seg.side === "left" ? 1 : -1, dir = (side * Math.sign(seg.deg)) as 1 | -1, R = pt(seg.radius);
  const A = mul(pt(Math.abs(seg.deg)), DEG_TO_RAD);
  const cB = P(0, side * seg.radius), C = toWorld(p, cB);
  // The rear-axle midpoint sits at −side·R·(−sin h, cos h) from the ICR, before and after; so
  // p' = p + side·R·(sin h' − sin h, cos h − cos h'). Closed form: no rotation compounds.
  const q = headed(p.x, p.y, dir > 0 ? add(p.h, A) : sub(p.h, A)), sR = pt(side * seg.radius);
  const end: PathPose = { ...q, x: add(p.x, mul(sR, sub(q.s, p.s))), y: add(p.y, mul(sR, sub(p.c, q.c))) };
  return {
    end, length: seg.radius * Math.abs(seg.deg) * Math.PI / 180,
    // A body corner turns with the body about the world ICR; a world point turns the other way about the body ICR.
    world: (K: V, r: Rect, rc: Corners, post: number) => arcTrace(C, K, dir, A, r, rc, post),
    body: (Q: V, r: Rect, rc: Corners, post: number) => arcTrace(cB, Q, (-dir) as 1 | -1, A, r, rc, post),
    R,
  };
}

/** The mean corner of a convex polygon clipped to a rectangle (Sutherland–Hodgman), or null if empty. */
function clipMean(poly: { x: number; y: number }[], r: Rect): V | null {
  let ps = poly;
  for (const [axis, bound, keepBelow] of [["x", r.x0, false], ["x", r.x1, true], ["y", r.y0, false], ["y", r.y1, true]] as const) {
    const inside = (p: { x: number; y: number }) => (keepBelow ? p[axis] <= bound : p[axis] >= bound), next: typeof ps = [];
    ps.forEach((p, i) => {
      const q = ps[(i + 1) % ps.length]!;
      if (inside(p)) next.push(p);
      if (inside(p) !== inside(q)) { const t = (bound - p[axis]) / (q[axis] - p[axis]); next.push({ x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) }); }
    });
    ps = next;
    if (!ps.length) return null;
  }
  return P(ps.reduce((s, p) => s + p.x, 0) / ps.length, ps.reduce((s, p) => s + p.y, 0) / ps.length);
}

type BoxObstacle = Extract<PathObstacle, { kind: "box" }>;
/** The obstacle's own frame: the plane turned by −rotDeg about the box's plan centre, where the box is
 * axis-aligned. Identity for an unturned box; null (fail closed) for a rotation that is not finite. */
function boxFrame(o: BoxObstacle): ((p: PathPose) => PathPose) | null {
  const deg = o.rotDeg ?? 0;
  if (!Number.isFinite(deg)) return null;
  if (deg === 0) return (p) => p;
  const t = mul(pt(deg), DEG_TO_RAD), c = cosI(t), s = sinI(t);
  const kx = pt((o.x[0] + o.x[1]) / 2), ky = pt((o.y[0] + o.y[1]) / 2);
  return (p) => {
    const dx = sub(p.x, kx), dy = sub(p.y, ky);
    return headed(add(kx, add(mul(c, dx), mul(s, dy))), add(ky, sub(mul(c, dy), mul(s, dx))), sub(p.h, t));
  };
}

/** Is a box obstacle surely apart from a layer at a pose? (separating axes: world x, y; body x, y) */
function apartAt(p: PathPose, l: VehicleLayer, o: BoxObstacle): boolean {
  const lr = layerRect(l), orr: Rect = { x0: o.x[0], x1: o.x[1], y0: o.y[0], y1: o.y[1] };
  const wc = corners(lr).map((b) => toWorld(p, b)), bc = corners(orr).map((w) => toBody(p, w));
  const sep = (vals: I[], lo: number, hi: number) => vals.every((v) => v[1] < lo) || vals.every((v) => v[0] > hi);
  return sep(wc.map((q) => q.x), orr.x0, orr.x1) || sep(wc.map((q) => q.y), orr.y0, orr.y1) || sep(bc.map((q) => q.x), lr.x0, lr.x1) || sep(bc.map((q) => q.y), lr.y0, lr.y1);
}

// ---------------------------------------------------------------- steering ramps (clothoids)
type ClothoidSegment = Extract<PathSegment, { kind: "clothoid" }>;
/** How close a clothoid pair's certified least clearance is driven to the least distance reached, mm. */
export const CLOTHOID_TOL_MM = 0.01;
/** The Fresnel quadrature's total remainder per segment is held under this, mm (grids up to 2¹⁶). */
const CLOTHOID_QUAD_MM = 1e-7;
const CLOTHOID_SAMPLES = 64, CLOTHOID_DEPTH = 40, CLOTHOID_PIECES = 6000;
const absUp = (x: I) => Math.max(Math.abs(x[0]), Math.abs(x[1]));

/** Poses along a clothoid started at p, by the fraction f ∈ [0, 1] of its length: a point pose, or a
 * box holding every pose over [fa, fb]. */
export interface ClothoidPoser { readonly N: number; readonly end: PathPose; point(f: number): PathPose; box(fa: number, fb: number): PathPose; kappa(fa: number, fb: number): I; readonly length: number }
export function clothoidPoser(p: PathPose, g: ClothoidSegment): ClothoidPoser {
  const L = pt(g.length), K0 = pt(g.k0), DK = sub(pt(g.k1), K0), half = pt(0.5);
  // In the fraction φ: h(φ) = h0 + L·(k0·φ + (k1 − k0)·φ²/2), h' = L·(k0 + (k1 − k0)·φ), h'' = L·(k1 − k0).
  const hOf = (F: I): I => add(p.h, mul(L, add(mul(K0, F), mul(mul(DK, sqr(F)), half))));
  const a = mul(pt(Math.abs(g.length)), pt(Math.max(Math.abs(g.k0), Math.abs(g.k1)))), b = mul(pt(Math.abs(g.length)), pt(absUp(DK)));
  const a2 = sqr(a), G4 = add(add(sqr(a2), mul(pt(6), mul(a2, b))), mul(pt(3), sqr(b)))[1]; // |g⁗| ≤ a⁴ + 6a²b + 3b²
  const remC = mul(pt(G4), recip(pt(2880)))[1];
  let N = 16;
  while (N < 65536 && Math.abs(g.length) * remC / N ** 4 > CLOTHOID_QUAD_MM) N *= 2;
  /** ∫ (cos h, sin h) dφ over [fa, fb] by Simpson, with its remainder. */
  const simpson = (fa: I, fb: I) => {
    const d = sub(fb, fa), m = mul(add(fa, fb), half), ha = hOf(fa), hm = hOf(m), hb = hOf(fb), w = mul(d, recip(pt(6)));
    const e = mul(mul(sqr(sqr(d)), d), pt(remC))[1], E: I = [-e, e];
    return { c: add(mul(w, add(add(cosI(ha), mul(pt(4), cosI(hm))), cosI(hb))), E), s: add(mul(w, add(add(sinI(ha), mul(pt(4), sinI(hm))), sinI(hb))), E) };
  };
  const nodes: { x: I; y: I }[] = [{ x: p.x, y: p.y }];
  for (let j = 0; j < N; j++) {
    const q = simpson(pt(j / N), pt((j + 1) / N)), n = nodes[j]!;
    nodes.push({ x: add(n.x, mul(L, q.c)), y: add(n.y, mul(L, q.s)) });
  }
  const point = (f: number): PathPose => {
    const j = Math.min(N - 1, Math.max(0, Math.floor(f * N))), n = nodes[j]!;
    if (f === j / N) return headed(n.x, n.y, hOf(pt(f)));
    if (f === 1) return headed(nodes[N]!.x, nodes[N]!.y, hOf(pt(1)));
    const q = simpson(pt(j / N), pt(f));
    return headed(add(n.x, mul(L, q.c)), add(n.y, mul(L, q.s)), hOf(pt(f)));
  };
  const box = (fa: number, fb: number): PathPose => {
    const p0 = point(fa);
    if (fa === fb) return p0;
    // Mean value theorem: x(φ) − x(fa) = L·(φ − fa)·cos h(ξ) for some ξ in [fa, φ].
    const H = hOf([fa, fb]), D = mul(L, [0, sub(pt(fb), pt(fa))[1]]);
    return headed(add(p0.x, mul(D, cosI(H))), add(p0.y, mul(D, sinI(H))), H);
  };
  const kappa = (fa: number, fb: number) => add(K0, mul(DK, [fa, fb]));
  return { N, end: point(1), point, box, kappa, length: g.length };
}

/** A box obstacle and a layer surely overlap at a (thin) pose: a witness of contact. */
function sureOverlap(pose: PathPose, l: VehicleLayer, o: BoxObstacle): boolean {
  const orr: Rect = { x0: o.x[0], x1: o.x[1], y0: o.y[0], y1: o.y[1] };
  const lr = layerRect(l), wc = corners(lr).map((b) => toWorld(pose, b));
  const bx: Rect = { x0: Math.max(orr.x0, Math.min(...wc.map((q) => q.x[0]))), x1: Math.min(orr.x1, Math.max(...wc.map((q) => q.x[1]))), y0: Math.max(orr.y0, Math.min(...wc.map((q) => q.y[0]))), y1: Math.min(orr.y1, Math.max(...wc.map((q) => q.y[1]))) };
  // Witnesses: a corner of one surely inside the other, or (two bars crossing) the centre of the
  // overlap of the layer's world box with the obstacle, surely inside both, or the mean of the
  // overlap polygon's corners (clipped in floats: only a candidate, tested in intervals).
  const centre = P((bx.x0 + bx.x1) / 2, (bx.y0 + bx.y1) / 2), mean = clipMean(wc.map((q) => ({ x: mid(q.x), y: mid(q.y) })), orr);
  return wc.some((q) => surelyIn(q, orr)) || corners(orr).some((w) => surelyIn(toBody(pose, w), lr)) ||
    (bx.x0 < bx.x1 && bx.y0 < bx.y1 && surelyIn(centre, orr) && surelyIn(toBody(pose, centre), lr)) ||
    (mean !== null && surelyIn(mean, orr) && surelyIn(toBody(pose, mean), lr));
}

const meet = (a: I, b: I): I => [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
/**
 * Where the points that matter sit over a piece of a clothoid, to second order. With s the arc length
 * and κ = dh/ds, a world point q seen from the body has b = R(−h)(q − r), so db/ds = (κ·b_y − 1, −κ·b_x);
 * a body point c in the world has w = r + R(h)c, so dw/ds = (cos h, sin h) + κ·J·R(h)c (J turns by +90°).
 * The mean value theorem then gives b(S) ⊆ b(mid) + (S − mid)·b'(box), met with the plain box
 * enclosure. Both hold in a turned obstacle's frame too (a rigid turn keeps κ and the body frame).
 */
function pieceView(box: PathPose, midP: PathPose, K: I, D: I) {
  const toBodyMV = (q: V): V => {
    const n = toBody(box, q), m = toBody(midP, q);
    return V(meet(n.x, add(m.x, mul(D, sub(mul(K, n.y), pt(1))))), meet(n.y, add(m.y, mul(D, neg(mul(K, n.x))))));
  };
  const toWorldMV = (c: V): V => {
    const n = toWorld(box, c), m = toWorld(midP, c), rc = rot(c, box.c, box.s);
    return V(meet(n.x, add(m.x, mul(D, sub(box.c, mul(K, rc.y))))), meet(n.y, add(m.y, mul(D, add(box.s, mul(K, rc.x))))));
  };
  return { toBodyMV, toWorldMV };
}
/** The second-order view of the clothoid over the fraction [a, b], in a frame (identity by default). */
export function clothoidPiece(cp: ClothoidPoser, a: number, b: number, frame: (p: PathPose) => PathPose = (p) => p) {
  const m = a / 2 + b / 2, D = mul(pt(cp.length), [sub(pt(a), pt(m))[0], sub(pt(b), pt(m))[1]]);
  return pieceView(frame(cp.box(a, b)), frame(cp.point(m)), cp.kappa(a, b), D);
}
/** A lower bound on the layer–obstacle distance over every pose of a clothoid piece (a post: from its
 * surface), or null when no separating axis (the obstacle's two, the body's two) parts them over the
 * whole piece. Disjoint convex polygons are as far apart as their nearest vertex–polygon pair, either
 * way round. Poses are in the obstacle's frame. */
function lowerOverPiece(view: ReturnType<typeof pieceView>, l: VehicleLayer, o: PathObstacle): number | null {
  const lr = layerRect(l);
  if (o.kind === "post") return distRect(view.toBodyMV(P(o.at[0], o.at[1])), lr)[0] - o.radius;
  const orr: Rect = { x0: o.x[0], x1: o.x[1], y0: o.y[0], y1: o.y[1] };
  const wc = corners(lr).map(view.toWorldMV), bc = corners(orr).map(view.toBodyMV);
  const sep = (vals: I[], lo: number, hi: number) => vals.every((v) => v[1] < lo) || vals.every((v) => v[0] > hi);
  if (!(sep(wc.map((q) => q.x), orr.x0, orr.x1) || sep(wc.map((q) => q.y), orr.y0, orr.y1) || sep(bc.map((q) => q.x), lr.x0, lr.x1) || sep(bc.map((q) => q.y), lr.y0, lr.y1))) return null;
  let lb = Infinity;
  for (const q of wc) lb = Math.min(lb, distRect(q, orr)[0]);
  for (const q of bc) lb = Math.min(lb, distRect(q, lr)[0]);
  return lb;
}
/** At a thin pose: a distance surely not exceeded (any vertex–polygon distance bounds it above, and an
 * overlap is 0), and whether contact is witnessed. */
function atThinPose(p: PathPose, l: VehicleLayer, o: PathObstacle): { upper: number; contact: boolean } {
  const lr = layerRect(l);
  if (o.kind === "post") { const q = toBody(p, P(o.at[0], o.at[1])), d = distRect(q, lr); return { upper: d[1] - o.radius, contact: contactAt(q, d, lr, o.radius) }; }
  const orr: Rect = { x0: o.x[0], x1: o.x[1], y0: o.y[0], y1: o.y[1] };
  let upper = Infinity;
  for (const b of corners(lr)) upper = Math.min(upper, distRect(toWorld(p, b), orr)[1]);
  for (const w of corners(orr)) upper = Math.min(upper, distRect(toBody(p, w), lr)[1]);
  const contact = sureOverlap(p, l, o);
  return { upper: contact ? Math.min(0, upper) : upper, contact };
}

/** One layer against one obstacle over a clothoid: best-first bisection of the fraction. */
function clothoidTrace(cp: ClothoidPoser, frame: (p: PathPose) => PathPose, l: VehicleLayer, o: PathObstacle): Trace {
  return bisectTrace((f) => frame(cp.point(f)), (a, b) => clothoidPiece(cp, a, b, frame), l, o, CLOTHOID_TOL_MM);
}
/** Best-first bisection of a segment's fraction: thin poses for reached values and witnesses, a
 * second-order view of each piece for its certified lower bound, settled to within tol mm. */
function bisectTrace(pointAt: (f: number) => PathPose, pieceAt: (a: number, b: number) => ReturnType<typeof pieceView>, l: VehicleLayer, o: PathObstacle, tol: number): Trace {
  const t: Trace = { lower: Infinity, upper: Infinity, upperF: 0, contactF: null };
  const look = (f: number) => {
    const r = atThinPose(pointAt(f), l, o);
    if (r.upper < t.upper) { t.upper = r.upper; t.upperF = f; }
    if (r.contact && (t.contactF === null || f < t.contactF)) t.contactF = f;
  };
  for (let k = 0; k <= CLOTHOID_SAMPLES; k++) look(k / CLOTHOID_SAMPLES);
  // A binary heap of pieces by lower bound (null: unseparated, first).
  type Piece = { a: number; b: number; depth: number; lb: number };
  const heap: Piece[] = [];
  const push = (pc: Piece) => {
    heap.push(pc);
    for (let i = heap.length - 1; i > 0;) { const j = (i - 1) >> 1; if (heap[j]!.lb <= heap[i]!.lb) break; [heap[i], heap[j]] = [heap[j]!, heap[i]!]; i = j; }
  };
  const pop = (): Piece => {
    const top = heap[0]!, last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) { const a = 2 * i + 1, b = a + 1; let m = i; if (a < heap.length && heap[a]!.lb < heap[m]!.lb) m = a; if (b < heap.length && heap[b]!.lb < heap[m]!.lb) m = b; if (m === i) break; [heap[i], heap[m]] = [heap[m]!, heap[i]!]; i = m; }
    }
    return top;
  };
  const piece = (a: number, b: number, depth: number): Piece => ({ a, b, depth, lb: lowerOverPiece(pieceAt(a, b), l, o) ?? -Infinity });
  for (let k = 0; k < CLOTHOID_SAMPLES; k++) push(piece(k / CLOTHOID_SAMPLES, (k + 1) / CLOTHOID_SAMPLES, 0));
  let stuck = Infinity, pieces = CLOTHOID_SAMPLES;
  while (heap.length) {
    const pc = heap[0]!;
    // Settled: every piece left is at least this far, and that is within tolerance of a reached value.
    if (pc.lb >= t.upper - tol) break;
    // Contact is witnessed: the least distance is ≤ 0 (a post's may be below 0); no need to go on.
    if (t.contactF !== null && t.upper <= 0) break;
    pop();
    const m = pc.a / 2 + pc.b / 2;
    if (pc.depth >= CLOTHOID_DEPTH || pieces >= CLOTHOID_PIECES || !(m > pc.a && m < pc.b)) { stuck = Math.min(stuck, pc.lb); continue; }
    look(m);
    push(piece(pc.a, m, pc.depth + 1)); push(piece(m, pc.b, pc.depth + 1));
    pieces += 2;
  }
  const rest = heap.length ? heap[0]!.lb : Infinity;
  t.lower = Math.min(stuck, rest);
  // An unseparated piece left open means touching can't be ruled out there.
  if (t.lower === -Infinity) t.lower = o.kind === "post" ? -o.radius : 0;
  if (t.contactF !== null) t.lower = Math.min(t.lower, o.kind === "post" ? t.upper : 0);
  return t;
}

// ---------------------------------------------------------------- the trailer
/** How close a trailer pair's certified least clearance is driven to the least distance reached, mm. */
export const TRAILER_TOL_MM = 0.1;
/** The hitch angle's enclosure may be at most this wide at a segment's end (radians), or pose-drift. */
export const TOW_DRIFT_RAD = 1e-4;
/** The leader's signed length and curvature (+ left, per signed length) over a segment, enclosed. */
export function leaderOf(seg: PathSegment): { Ls: I; k0: I; k1: I } {
  if (seg.kind === "straight") return { Ls: pt(seg.length), k0: pt(0), k1: pt(0) };
  if (seg.kind === "clothoid") return { Ls: pt(seg.length), k0: pt(seg.k0), k1: pt(seg.k1) };
  const R = pt(seg.radius), k = seg.side === "left" ? recip(R) : neg(recip(R)), L = mul(R, mul(pt(Math.abs(seg.deg)), DEG_TO_RAD));
  return { Ls: seg.deg < 0 ? neg(L) : L, k0: k, k1: k };
}
/** The trailer's pose (axle midpoint, heading) from the tractor's and the hitch angle ψ. */
export function trailerPose(p: PathPose, psi: I, tr: Pick<Trailer, "hitch" | "wheelbase">): PathPose {
  const e = pt(tr.hitch), Lt = pt(tr.wheelbase), h = sub(p.h, psi), c = cosI(h), s = sinI(h);
  return { x: sub(sub(p.x, mul(e, p.c)), mul(Lt, c)), y: sub(sub(p.y, mul(e, p.s)), mul(Lt, s)), h, c, s };
}
/**
 * The second-order view of the trailer over a piece. Per unit fraction its axle moves along its own
 * heading at σ = Ls·(cos ψ + eκ sin ψ) and turns at ω = Ls·(sin ψ − eκ cos ψ)/L_t, so a world point
 * seen from the trailer has db/dφ = (ω·b_y − σ, −ω·b_x) and a trailer point in the world dw/dφ =
 * σ·(cos h, sin h) + ω·J·R(h)c; the mean value theorem about the piece's midpoint, met with the box.
 */
function trailerView(box: PathPose, midP: PathPose, sig: I, om: I, D: I, perp?: I): ReturnType<typeof pieceView> {
  if (perp) return tillerView(box, midP, sig, om, D, perp);
  const toBodyMV = (q: V): V => {
    const n = toBody(box, q), m = toBody(midP, q);
    return V(meet(n.x, add(m.x, mul(D, sub(mul(om, n.y), sig)))), meet(n.y, add(m.y, mul(D, neg(mul(om, n.x))))));
  };
  const toWorldMV = (c: V): V => {
    const n = toWorld(box, c), m = toWorld(midP, c), rc = rot(c, box.c, box.s);
    return V(meet(n.x, add(m.x, mul(D, sub(mul(sig, box.c), mul(om, rc.y))))), meet(n.y, add(m.y, mul(D, add(mul(sig, box.s), mul(om, rc.x))))));
  };
  return { toBodyMV, toWorldMV };
}

/** The trailer's pose in the tractor's own frame at hitch angles Y: axle (−e − L_t·cos ψ, L_t·sin ψ), heading −ψ. */
export function couplingPose(tr: Pick<Trailer, "hitch" | "wheelbase">, Y: I): PathPose {
  return trailerPose(headed(pt(0), pt(0), pt(0)), Y, tr);
}
/** A tractor layer as a box obstacle in the tractor's frame. */
const tractorBox = (l: VehicleLayer): BoxObstacle => ({ id: l.id, kind: "box", x: l.x, y: l.y, z: l.z });
/**
 * The trailer against the tractor over one segment (route length `at` to `at + len`). In the tractor's
 * frame the trailer turns about the pin (−e, 0) through the hull of the segment's ψ boxes: a trailer
 * corner turns clockwise about it as ψ grows, and a tractor corner, seen from the trailer, turns
 * counter-clockwise about the pin at (L_t, 0) there. Closed-form traces from the hull's low end (two
 * convex shapes apart there first meet vertex on edge; if not surely apart, touching stays possible).
 * Reached values and witnesses: the enclosure's grid nodes, each a certified pose on the route (every
 * node when touching can't be ruled out, else every 64th and every node about the best of those).
 */
function couplingPairs(run: FollowerRun, tr: Pick<Trailer, "hitch" | "wheelbase" | "layers">, tractor: readonly VehicleLayer[], at: number, len: number): PairResult[] {
  let lo = Infinity, hi = -Infinity;
  for (const B of run.boxes) { lo = Math.min(lo, B[0]); hi = Math.max(hi, B[1]); }
  const p0 = couplingPose(tr, pt(lo)), A = sub(pt(hi), pt(lo)), pinT = P(-tr.hitch, 0), pinL = P(tr.wheelbase, 0);
  const nodes = run.nodes.map((Y) => couplingPose(tr, Y));
  const pairs: PairResult[] = [];
  for (const tl of tr.layers) for (const cl of tractor) {
    if (!zMeets(tl.z, cl.z)) continue;
    const o = tractorBox(cl), cr = layerRect(cl), tr0 = layerRect(tl);
    let lower = Infinity;
    if (A[0] > 1e-9) {
      const trc = corners(tr0), crc = corners(cr);
      for (const c of trc) lower = Math.min(lower, arcTrace(pinT, toWorld(p0, c), -1, A, cr, crc, 0).lower);
      for (const w of crc) lower = Math.min(lower, arcTrace(pinL, toBody(p0, w), 1, A, tr0, trc, 0).lower);
      if (!apartAt(p0, tl, o)) lower = Math.min(lower, 0);
    } else {
      // A hull too thin to trace as a turn (a straight tow held straight): the pose box over it, statically.
      const box = couplingPose(tr, [lo, hi]);
      lower = lowerOverPiece({ toBodyMV: (q) => toBody(box, q), toWorldMV: (c) => toWorld(box, c) }, tl, o) ?? 0;
    }
    let upper = Infinity, upperAt = at, contactAt: number | null = null;
    const look = (j: number) => {
      const r = atThinPose(nodes[j]!, tl, o), s = at + len * j / run.N;
      if (r.upper < upper) { upper = r.upper; upperAt = s; }
      return r.contact;
    };
    if (lower <= 0) { for (let j = 0; j <= run.N; j++) if (look(j)) { contactAt = at + len * j / run.N; break; } }
    else {
      // Apart throughout: no witness to seek, so a reached value from every stride-th node, then every
      // node about the best of those (the distance is a smooth function of ψ alone).
      const st = Math.max(1, run.N >> 6);
      let best = 0, bu = Infinity;
      for (let j = 0; j <= run.N; j += st) { look(j); if (upper < bu) { bu = upper; best = j; } }
      look(run.N);
      for (let j = Math.max(0, best - st); j <= Math.min(run.N, best + st); j++) look(j);
    }
    if (contactAt !== null) lower = Math.min(lower, 0);
    pairs.push({ layer: tl.id, obstacle: cl.id, lower, upper, upperAt, contactAt });
  }
  return pairs;
}

/**
 * In a segment whose hitch angle leaves the jackknife limit: the grid nodes before the first a priori
 * box not strictly within it are certified poses the rig really reaches, so a trailer–tractor contact
 * witnessed at one of them happens before the limit. Returns the pairs witnessed in contact (each at its
 * first such node) and the route length the path is valid to (that box's start), or null when none.
 */
function couplingBeforeLimit(run: FollowerRun, tr: Trailer, tractor: readonly VehicleLayer[], lim: I, at: number, len: number): { to: number; nodes: number; first: number; pairs: PairResult[] } | null {
  const jv = run.boxes.findIndex((B) => !(B[0] > -lim[0] && B[1] < lim[0]));
  if (jv < 0) return null;
  const pairs: PairResult[] = [];
  let first = jv;
  for (const tl of tr.layers) for (const cl of tractor) {
    if (!zMeets(tl.z, cl.z)) continue;
    const o = tractorBox(cl);
    for (let j = 0; j <= jv; j++) {
      const Y = run.nodes[j]!;
      if (!(Y[0] > -lim[0] && Y[1] < lim[0])) break; // a start already past the limit is no pose of the rig
      const r = atThinPose(couplingPose(tr, run.nodes[j]!), tl, o);
      if (r.contact) { const s = at + len * j / run.N; pairs.push({ layer: tl.id, obstacle: cl.id, lower: 0, upper: r.upper, upperAt: s, contactAt: s }); first = Math.min(first, j); break; }
    }
  }
  return pairs.length ? { to: at + len * jv / run.N, nodes: jv, first, pairs } : null;
}

/** trailerView with a sideways axle speed σ⊥ (a tiller): db/dφ = (ω·b_y − σ, −ω·b_x − σ⊥) and dw/dφ =
 * σ·(cos h, sin h) + σ⊥·(−sin h, cos h) + ω·J·R(h)c. */
function tillerView(box: PathPose, midP: PathPose, sig: I, om: I, D: I, perp: I): ReturnType<typeof pieceView> {
  const toBodyMV = (q: V): V => {
    const n = toBody(box, q), m = toBody(midP, q);
    return V(meet(n.x, add(m.x, mul(D, sub(mul(om, n.y), sig)))), meet(n.y, add(m.y, mul(D, neg(add(mul(om, n.x), perp))))));
  };
  const toWorldMV = (c: V): V => {
    const n = toWorld(box, c), m = toWorld(midP, c), rc = rot(c, box.c, box.s);
    return V(meet(n.x, add(m.x, mul(D, sub(sub(mul(sig, box.c), mul(perp, box.s)), mul(om, rc.y))))), meet(n.y, add(m.y, mul(D, add(add(mul(sig, box.s), mul(perp, box.c)), mul(om, rc.x))))));
  };
  return { toBodyMV, toWorldMV };
}
/** The follower spec of a trailer (its tiller's gain when it has one). */
export const followerOf = (tr: Trailer): FollowerSpec => ({ length: tr.wheelbase, offset: tr.hitch, ...(tr.tiller && tr.tiller.gain !== undefined ? { tiller: tr.tiller.gain } : {}) });
/** A tiller schedule is well formed: no gain, knots finite with at strictly increasing, 0 < maxSteerDeg < 90. */
function scheduleOk(t: NonNullable<Trailer["tiller"]>): boolean {
  if (t.gain !== undefined || !Array.isArray(t.schedule) || !t.schedule.length || !(Number.isFinite(t.maxSteerDeg) && t.maxSteerDeg! > 0 && t.maxSteerDeg! < 90)) return false;
  return t.schedule.every((k, j) => k !== null && typeof k === "object" && Number.isFinite(k.at) && Number.isFinite(k.deg) && (j === 0 || k.at > t.schedule![j - 1]!.at));
}
/** The trailer's second-order view over [a, b] behind a front-axle clothoid: the tractor rolls at v =
 * Ls·cos δ and turns at ω = Ls·sin δ / W per unit fraction, so the trailer's axle moves σ = v cos ψ +
 * eω sin ψ along it and turns at (v sin mψ − eω cos mψ)/(L_t cos gψ) (a tiller: σ⊥ = −σ·tan gψ). */
function drivenView(fr: FrontRun, t: Trailer, box: PathPose, midP: PathPose, Y: I, a: number, b: number, D: I, wheelbase: number, sch?: SteerSchedule): ReturnType<typeof pieceView> {
  const Ls = pt(fr.front.length), dl = fr.run.over(a, b), v = mul(Ls, cosI(dl)), w = mul(mul(Ls, sinI(dl)), recip(pt(wheelbase))), e = pt(t.hitch), iLt = recip(pt(t.wheelbase));
  const sig = add(mul(v, cosI(Y)), mul(mul(e, w), sinI(Y)));
  if (sch) { // scheduled δt: ω = (v sin u − eω cos u)/(L_t cos δt), u = ψ − δt; σ⊥ = σ·tan δt
    const d = sch.over(a, b), u = sub(Y, d), ic = recip(cosI(d));
    return trailerView(box, midP, sig, mul(mul(sub(mul(v, sinI(u)), mul(mul(e, w), cosI(u))), iLt), ic), D, mul(sig, mul(sinI(d), ic)));
  }
  if (t.tiller && t.tiller.gain !== undefined) {
    const G = pt(t.tiller.gain), mY = mul(add(pt(1), G), Y), gY = mul(G, Y), ic = recip(cosI(gY));
    const om = mul(mul(sub(mul(v, sinI(mY)), mul(mul(e, w), cosI(mY))), iLt), ic), perp = neg(mul(sig, mul(sinI(gY), ic)));
    return trailerView(box, midP, sig, om, D, perp);
  }
  return trailerView(box, midP, sig, mul(sub(mul(v, sinI(Y)), mul(mul(e, w), cosI(Y))), iLt), D);
}

type Poser = { point(frame: (p: PathPose) => PathPose): (f: number) => PathPose; piece(frame: (p: PathPose) => PathPose): (a: number, b: number) => ReturnType<typeof pieceView> };
/** The trailer over a segment, in a frame: its thin pose at a fraction (from the tractor's pose tp and
 * the hitch angle's run r) and the second-order view of a piece. */
function towedPoser(t: Trailer, r: FollowerRun, tp: (fa: number, fb: number) => PathPose, seg: PathSegment, frr: FrontRun | null, wheelbase: number, sch?: SteerSchedule): Poser {
  const Ls = leaderOf(seg).Ls, e = pt(t.hitch), iLt = recip(pt(t.wheelbase));
  return {
    point: (frame) => (f) => frame(trailerPose(tp(f, f), r.at(f), t)),
    piece: (frame) => (a, b) => {
      const mf = a / 2 + b / 2, D: I = [sub(pt(a), pt(mf))[0], sub(pt(b), pt(mf))[1]], Y = r.over(a, b), K = r.kappa(a, b);
      if (frr) return drivenView(frr, t, frame(trailerPose(tp(a, b), Y, t)), frame(trailerPose(tp(mf, mf), r.at(mf), t)), Y, a, b, D, wheelbase, sch);
      const sig = mul(Ls, add(cosI(Y), mul(mul(e, K), sinI(Y))));
      if (sch) { // scheduled δt: ω = Ls·(sin u − eκ cos u)/(L_t cos δt), u = ψ − δt; σ⊥ = σ·tan δt
        const d = sch.over(a, b), u = sub(Y, d), ic = recip(cosI(d));
        const om = mul(Ls, mul(mul(sub(sinI(u), mul(mul(e, K), cosI(u))), iLt), ic));
        return trailerView(frame(trailerPose(tp(a, b), Y, t)), frame(trailerPose(tp(mf, mf), r.at(mf), t)), sig, om, D, mul(sig, mul(sinI(d), ic)));
      }
      if (t.tiller && t.tiller.gain !== undefined) { // the axle steered δ = −gψ: ω = Ls·(sin mψ − eκ cos mψ)/(L_t cos gψ), σ⊥ = −σ·tan gψ
        const G = pt(t.tiller.gain), mY = mul(add(pt(1), G), Y), gY = mul(G, Y), ic = recip(cosI(gY));
        const om = mul(Ls, mul(mul(sub(sinI(mY), mul(mul(e, K), cosI(mY))), iLt), ic)), perp = neg(mul(sig, mul(sinI(gY), ic)));
        return trailerView(frame(trailerPose(tp(a, b), Y, t)), frame(trailerPose(tp(mf, mf), r.at(mf), t)), sig, om, D, perp);
      }
      const om = mul(Ls, mul(sub(sinI(Y), mul(mul(e, K), cosI(Y))), iLt));
      return trailerView(frame(trailerPose(tp(a, b), Y, t)), frame(trailerPose(tp(mf, mf), r.at(mf), t)), sig, om, D);
    },
  };
}
/** The tractor's body over a segment started at p, in a frame, for bisection (any kind): thin poses and
 * the second-order view of a piece (a straight or an arc: curvature 0 or ±1/R per signed length). */
function bodyPoser(p: PathPose, seg: PathSegment, frr: FrontRun | null): Poser {
  if (frr) return { point: (frame) => (f) => frame(frr.point(f)), piece: (frame) => (a, b) => frr.view(a, b, frame) };
  if (seg.kind === "clothoid") { const cp = clothoidPoser(p, seg); return { point: (frame) => (f) => frame(cp.point(f)), piece: (frame) => (a, b) => clothoidPiece(cp, a, b, frame) }; }
  const sp = segmentPoser(p, seg), ld = leaderOf(seg);
  return {
    point: (frame) => (f) => frame(sp(f, f)),
    piece: (frame) => (a, b) => { const m = a / 2 + b / 2; return pieceView(frame(sp(a, b)), frame(sp(m, m)), ld.k0, mul(ld.Ls, [sub(pt(a), pt(m))[0], sub(pt(b), pt(m))[1]])); },
  };
}

// ---------------------------------------------------------------- the second trailer (doubles)
/** The tractor's lead over a segment (per unit fraction): on its rear-axle path v = Ls, ω = Ls·κ; behind a
 * front-axle clothoid v = Ls·cos δ, ω = Ls·sin δ / W, δ the enclosed steering angle. */
function tractorLead(seg: PathSegment, frr: FrontRun | null, wheelbase: number): { over(fa: number, fb: number): Lead; at(phi: number): Lead } {
  const Z = pt(0);
  if (frr) {
    const Ls = pt(frr.front.length), iW = recip(pt(wheelbase));
    const of = (D: I, dD: I): Lead => { const c = cosI(D), s = sinI(D); return { v: mul(Ls, c), w: mul(mul(Ls, s), iW), dv: neg(mul(mul(Ls, s), dD)), dw: mul(mul(mul(Ls, c), dD), iW) }; };
    return { over: (fa, fb) => { const D = frr.run.over(fa, fb); return of(D, frr.run.rate(fa, fb, D)); }, at: (phi) => of(frr.run.at(phi), Z) };
  }
  const { Ls, k0, k1 } = leaderOf(seg), same = k0[0] === k1[0] && k0[1] === k1[1], DK = same ? Z : sub(k1, k0);
  const kOf = (F: I): I => (same ? k0 : add(k0, mul(DK, F)));
  return { over: (fa, fb) => ({ v: Ls, w: mul(Ls, kOf([fa, fb])), dv: Z, dw: mul(Ls, DK) }), at: (phi) => ({ v: Ls, w: mul(Ls, kOf(pt(phi))), dv: Z, dw: Z }) };
}
/** The first trailer's axle as the second's leader over a segment (follower.ts trailerLead). */
function firstTrailerLead(tr: Trailer, run: FollowerRun, T: ReturnType<typeof tractorLead>): { over(fa: number, fb: number): Lead; at(phi: number): Lead } {
  return nextLead(followerOf(tr), run, T);
}
/** A follower's axle (spec, its run) as the next one's leader, from its own leader T (follower.ts trailerLead). */
function nextLead(sp: FollowerSpec, run: FollowerRun, T: ReturnType<typeof tractorLead>): { over(fa: number, fb: number): Lead; at(phi: number): Lead } {
  return {
    over: (fa, fb) => { const Y = run.over(fa, fb); return trailerLead(sp, T.over(fa, fb), Y, run.rate(fa, fb, Y)); },
    at: (phi) => trailerLead(sp, T.at(phi), run.at(phi), pt(0)),
  };
}
/** The second trailer's pose from the tractor's and both hitch angles. */
const secondPose = (p: PathPose, Y1: I, Y2: I, t1: Trailer, t2: SecondTrailer, YD?: I): PathPose => (YD && t2.dolly ? trailerPose(trailerPose(trailerPose(p, Y1, t1), YD, dollyUnit(t2)), Y2, kingpinUnit(t2)) : trailerPose(trailerPose(p, Y1, t1), Y2, t2));
/** The dolly as a follower unit: its drawbar on the pin `hitch` behind the first trailer's axle. */
const dollyUnit = (t2: SecondTrailer) => ({ hitch: t2.hitch, wheelbase: t2.dolly!.drawbar });
/** The second trailer as the dolly's follower: its kingpin on the fifth wheel, `fifthWheel` behind the dolly's axle. */
const kingpinUnit = (t2: SecondTrailer) => (t2.dolly ? { hitch: t2.dolly.fifthWheel ?? 0, wheelbase: t2.wheelbase } : t2);
/** The second trailer over a segment, in a frame: thin poses, and the second-order view of a piece (its axle
 * rolls at σ = v₁ cos ψ₂ + e₂ω₁ sin ψ₂ along its heading and turns at (v₁ sin ψ₂ − e₂ω₁ cos ψ₂)/L₂). */
function secondPoser(t1: Trailer, t2: SecondTrailer, r1: FollowerRun, r2: FollowerRun, tp: (fa: number, fb: number) => PathPose, lead1: (fa: number, fb: number) => Lead, rD?: FollowerRun): Poser {
  const e = pt(kingpinUnit(t2).hitch), iLt = recip(pt(t2.wheelbase));
  return {
    point: (frame) => (f) => frame(secondPose(tp(f, f), r1.at(f), r2.at(f), t1, t2, rD?.at(f))),
    piece: (frame) => (a, b) => {
      const mf = a / 2 + b / 2, D: I = [sub(pt(a), pt(mf))[0], sub(pt(b), pt(mf))[1]], Y = r2.over(a, b), C = lead1(a, b);
      // Behind a tillered first trailer its axle also moves sideways (u): the pin's speed along the second is less
      // u sin ψ₂, and across it more u cos ψ₂.
      const sig = C.u ? sub(add(mul(C.v, cosI(Y)), mul(mul(e, C.w), sinI(Y))), mul(C.u, sinI(Y))) : add(mul(C.v, cosI(Y)), mul(mul(e, C.w), sinI(Y)));
      const om = mul(C.u ? add(sub(mul(C.v, sinI(Y)), mul(mul(e, C.w), cosI(Y))), mul(C.u, cosI(Y))) : sub(mul(C.v, sinI(Y)), mul(mul(e, C.w), cosI(Y))), iLt);
      return trailerView(frame(secondPose(tp(a, b), r1.over(a, b), Y, t1, t2, rD?.over(a, b))), frame(secondPose(tp(mf, mf), r1.at(mf), r2.at(mf), t1, t2, rD?.at(mf))), sig, om, D);
    },
  };
}
/** The second trailer against the tractor over a segment: in the tractor's frame its pose depends on both
 * hitch angles, so each pair is bisected over the fraction (pose boxes from both enclosures) to within
 * TRAILER_TOL_MM; reached values and witnesses at thin poses. */
function secondAgainstTractor(t1: Trailer, t2: SecondTrailer, r1: FollowerRun, r2: FollowerRun, tractor: readonly VehicleLayer[], at: number, len: number, rD?: FollowerRun): PairResult[] {
  const pose = (Y1: I, Y2: I, YD?: I) => (YD && t2.dolly ? trailerPose(trailerPose(couplingPose(t1, Y1), YD, dollyUnit(t2)), Y2, kingpinUnit(t2)) : trailerPose(couplingPose(t1, Y1), Y2, t2)), pairs: PairResult[] = [];
  for (const tl of t2.layers) for (const cl of tractor) {
    if (!zMeets(tl.z, cl.z)) continue;
    const t = bisectTrace((f) => pose(r1.at(f), r2.at(f), rD?.at(f)), (a, b) => { const box = pose(r1.over(a, b), r2.over(a, b), rD?.over(a, b)); return { toBodyMV: (q: V) => toBody(box, q), toWorldMV: (c: V) => toWorld(box, c) }; }, tl, tractorBox(cl), TRAILER_TOL_MM);
    pairs.push({ layer: tl.id, obstacle: cl.id, lower: t.lower, upper: t.upper, upperAt: at + t.upperF * len, contactAt: t.contactF === null ? null : at + t.contactF * len });
  }
  return pairs;
}
/** With a converter dolly, the second trailer against the first: in the first's frame it is posed by the drawbar
 * angle and the fifth wheel's, so each pair is bisected over the fraction (pose boxes from both enclosures). */
function dollyAgainstFirst(t2: SecondTrailer, rD: FollowerRun, r2: FollowerRun, first: readonly VehicleLayer[], at: number, len: number): PairResult[] {
  const pose = (YD: I, Y2: I) => trailerPose(trailerPose(headed(pt(0), pt(0), pt(0)), YD, dollyUnit(t2)), Y2, kingpinUnit(t2)), pairs: PairResult[] = [];
  for (const tl of t2.layers) for (const cl of first) {
    if (!zMeets(tl.z, cl.z)) continue;
    const t = bisectTrace((f) => pose(rD.at(f), r2.at(f)), (a, b) => { const box = pose(rD.over(a, b), r2.over(a, b)); return { toBodyMV: (q: V) => toBody(box, q), toWorldMV: (c: V) => toWorld(box, c) }; }, tl, tractorBox(cl), TRAILER_TOL_MM);
    pairs.push({ layer: tl.id, obstacle: cl.id, lower: t.lower, upper: t.upper, upperAt: at + t.upperF * len, contactAt: t.contactF === null ? null : at + t.contactF * len });
  }
  return pairs;
}
/** A second trailer is well formed (the first untillered or tillered by a gain; its own wheelbase, hitch, limit; ids distinct from both). */
function secondOk(tr: Trailer, veh: Vehicle): boolean {
  const t = tr.trailer!, ids = new Set([...veh.layers.map((l) => l.id), ...tr.layers.map((l) => l.id)]);
  return (tr.tiller === undefined || tr.tiller.schedule === undefined) && t !== null && typeof t === "object" && t.wheelbase > 0 && Number.isFinite(t.wheelbase) && Number.isFinite(t.hitch) && t.maxHitchDeg > 0 && t.maxHitchDeg < 180
    && Number.isFinite(t.startHitchDeg ?? 0) && [t.againstTractor, t.againstTrailer, t.reverse].every((b) => b === undefined || typeof b === "boolean")
    && (t as { tiller?: unknown }).tiller === undefined && (t as { trailer?: unknown }).trailer === undefined && Array.isArray(t.layers) && t.layers.every((l) => !ids.has(l.id))
    && (t.dolly === undefined || (t.dolly !== null && typeof t.dolly === "object" && t.dolly.drawbar > 0 && Number.isFinite(t.dolly.drawbar) && Number.isFinite(t.dolly.fifthWheel ?? 0)
      && t.dolly.maxHitchDeg > 0 && t.dolly.maxHitchDeg < 180 && Number.isFinite(t.dolly.startHitchDeg ?? 0)));
}
/**
 * Where a second trailer settles on a long arc (signed radius sR, + left: the ICR at (0, sR) in the tractor's frame)
 * behind a FIRST trailer at its steady angle ψ₁ (tillered or not; null if it never settles). Every point of the rig
 * then runs a circle about the ICR, so the second's axle Q is where its velocity lies along its heading: with the pin
 * P = A − e₂·(cos ψ₁, −sin ψ₁) behind the first's axle A = (−e₁ − L₁ cos ψ₁, L₁ sin ψ₁) and the second's heading
 * −θ (θ = ψ₁ + ψ₂), (P − C)·(cos θ, −sin θ) = L₂: ρ cos(θ + α) = L₂ with ρ = |P − C|. Of its two roots the one
 * nearest the first's heading (the trailing one); the axle's radius √(ρ² − L₂²). Floats, for reports.
 */
export function steadySecondBehind(sR: number, t1: Trailer, t2: Pick<SecondTrailer, "hitch" | "wheelbase" | "dolly">): { psi1: number; psi2: number; r2: number; psiD?: number; rD?: number } | null {
  const k = 1 / sR, sp = followerOf(t1);
  const psi1 = t1.tiller?.schedule ? null : t1.tiller ? steadyTillerHitch(sp, k) : steadyHitch(sp, k);
  if (psi1 === null) return null;
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  /** The unit behind a pin at (px, py) from the ICR, its leader turned θ0 from the tractor: its own θ and axle. */
  const settle = (px: number, py: number, th0: number, L: number) => {
    const rho = Math.hypot(px, py), alpha = Math.atan2(-py, px);
    if (!(L < rho)) return null;
    // px cos θ − py sin θ = ρ cos(θ − α') with α' = atan2(−py, px): θ = α' ± acos(L/ρ), the root nearest θ0.
    const roots = [alpha + Math.acos(L / rho), alpha - Math.acos(L / rho)].map((th) => wrap(th - th0));
    const psi = Math.abs(roots[0]!) <= Math.abs(roots[1]!) ? roots[0]! : roots[1]!, th = th0 + psi;
    return { psi, th, qx: px - L * Math.cos(th), qy: py + L * Math.sin(th), r: Math.sqrt(rho * rho - L * L) };
  };
  // The first trailer's axle (its pin's circle, or a tiller's steered axle) and the next pin behind it.
  const ax = -t1.hitch - t1.wheelbase * Math.cos(psi1), ay = t1.wheelbase * Math.sin(psi1) - sR;
  const pin = settle(ax - t2.hitch * Math.cos(psi1), ay + t2.hitch * Math.sin(psi1), psi1, t2.dolly ? t2.dolly.drawbar : t2.wheelbase);
  if (!pin || !t2.dolly) return pin && { psi1, psi2: pin.psi, r2: pin.r };
  const f = t2.dolly.fifthWheel ?? 0, sec = settle(pin.qx - f * Math.cos(pin.th), pin.qy + f * Math.sin(pin.th), pin.th, t2.wheelbase);
  return sec && { psi1, psi2: sec.psi, r2: sec.r, psiD: pin.psi, rD: pin.r };
}
/** Does a segment drive backwards (its signed length negative)? */
const reverses = (g: PathSegment) => (g.kind === "arc" ? g.deg < 0 : g.length < 0);

/** The steering angle's grid step along the front path, mm: finer than a trailer's (FOLLOWER_STEP_MM),
 * since the body's pose, not a towed one's, carries its width into every later segment. */
export const FRONT_STEP_MM = 1;
const isFront = (g: PathSegment): boolean => g.kind === "clothoid" && g.axle === "front";
/** A front-axle clothoid run: the front axle's path, the steering angle enclosed along it, and the body. */
export interface FrontRun {
  /** The front axle's pose along its clothoid (heading: the front wheels' direction of travel). */
  readonly front: ClothoidPoser;
  /** The steering angle δ (radians, + left) over the segment: the body's follower run. */
  readonly run: FollowerRun;
  /** The body (rear-axle midpoint, heading) at a fraction, or over [fa, fb]. */
  point(f: number): PathPose;
  box(fa: number, fb: number): PathPose;
  /** The second-order view of the body over [a, b], in a frame. */
  view(a: number, b: number, frame: (p: PathPose) => PathPose): ReturnType<typeof pieceView>;
  readonly end: PathPose;
}
/**
 * The body behind a front-axle clothoid started with the rear axle at p and the wheels at δ0: the front
 * axle is at the wheelbase ahead, heading h + δ0, and drives the clothoid; the body follows it as a
 * trailer on a pin at the front axle (e = 0), so per unit of front path the rear axle moves cos δ along
 * the body and the body turns sin δ / wheelbase. frontStart: the front axle's pose itself, when the
 * previous segment was a front clothoid whose wheels carry on (the same pose, enclosed without passing
 * through the body's, so widths don't compound). Null when the follower has no a priori enclosure.
 */
export function frontRun(p: PathPose, g: ClothoidSegment, veh: Pick<Vehicle, "wheelbase">, d0: I, frontStart?: PathPose): FrontRun | null {
  const W = pt(veh.wheelbase), body: Trailer = { hitch: 0, wheelbase: veh.wheelbase, maxHitchDeg: 90, layers: [] };
  const front = clothoidPoser(frontStart ?? headed(add(p.x, mul(W, p.c)), add(p.y, mul(W, p.s)), add(p.h, d0)), g);
  const run = followerRun({ length: veh.wheelbase, offset: 0 }, g.length, g.k0, g.k1, d0, FRONT_STEP_MM);
  if (!run) return null;
  const point = (f: number) => trailerPose(front.point(f), run.at(f), body);
  const box = (fa: number, fb: number) => (fa === fb ? point(fa) : trailerPose(front.box(fa, fb), run.over(fa, fb), body));
  const Ls = pt(g.length), iW = recip(W);
  const view = (a: number, b: number, frame: (p: PathPose) => PathPose) => {
    const mf = a / 2 + b / 2, D: I = [sub(pt(a), pt(mf))[0], sub(pt(b), pt(mf))[1]], Y = run.over(a, b);
    return trailerView(frame(box(a, b)), frame(point(mf)), mul(Ls, cosI(Y)), mul(Ls, mul(sinI(Y), iW)), D);
  };
  return { front, run, point, box, view, end: point(1) };
}
/** The steering angle a segment leaves the wheels at (radians, + left), for a following front clothoid. */
function steerAfter(seg: PathSegment, veh: Vehicle, fr: FrontRun | null): I {
  if (fr) return fr.run.end;
  if (seg.kind === "straight") return pt(0);
  if (seg.kind === "clothoid") return atanI(mul(pt(veh.wheelbase), pt(seg.k1)));
  const d = atanI(mul(pt(veh.wheelbase), recip(pt(seg.radius))));
  return seg.side === "left" ? d : neg(d);
}

export function checkSweptPath(path: VehiclePath): PathResult {
  return sweepPath(path).result;
}
/** The swept-path check, and each run segment's front-axle clothoid run (null for the other kinds). */
function sweepPath(path: VehiclePath): { result: PathResult; fronts: (FrontRun | null)[]; tows: (FollowerRun | null)[]; tows2: (FollowerRun | null)[]; towsD: (FollowerRun | null)[] } {
  const { vehicle: veh } = path;
  const fronts: (FrontRun | null)[] = [], tows: (FollowerRun | null)[] = [], tows2: (FollowerRun | null)[] = [], towsD: (FollowerRun | null)[] = [];
  let steer: I = pt(0); // where the front wheels are: carried into a front-axle clothoid
  const Rmin = minRadius(veh);
  let pose = startPose(path.start), at = 0, validTo = Infinity;
  let halt: PathResult["halt"];
  const segs: SegmentResult[] = [];
  const contacts: { obstacle: string; layer: string; at: number; grade: "exact" | "outer" }[] = [];
  const touchPossible: PathResult["touchPossible"][number][] = [];
  const best = new Map<string, { lower: number; upper: number; at: number }>();
  const tally = (id: string, lower: number, upper: number, uAt: number) => {
    const b = best.get(id) ?? { lower: Infinity, upper: Infinity, at: 0 };
    best.set(id, { lower: Math.min(b.lower, lower), upper: Math.min(b.upper, upper), at: upper < b.upper ? uAt : b.at });
  };
  const total = path.segments.reduce((s, g) => s + (g.kind === "arc" ? g.radius * Math.abs(g.deg) * Math.PI / 180 : Math.abs(g.length)), 0);
  const tr = veh.trailer;
  const trailerBad = tr !== undefined && !(tr.wheelbase > 0 && Number.isFinite(tr.wheelbase) && Number.isFinite(tr.hitch) && tr.maxHitchDeg > 0 && tr.maxHitchDeg < 180
    && Number.isFinite(tr.startHitchDeg ?? 0) && (tr.againstTractor === undefined || typeof tr.againstTractor === "boolean")
    && (tr.tiller === undefined || (tr.tiller !== null && (tr.tiller.schedule === undefined ? tr.tiller.gain > 0 && tr.tiller.gain <= 1 && tr.tiller.gain * tr.maxHitchDeg < 90 : scheduleOk(tr.tiller)))) && Array.isArray(tr.layers) && tr.layers.every((l) => !veh.layers.some((m) => m.id === l.id)));
  const tLayers = tr && !trailerBad ? tr.layers : [];
  let psi: I = tr && !trailerBad ? mul(pt(tr.startHitchDeg ?? 0), DEG_TO_RAD) : pt(0);
  const lim = tr ? mul(pt(tr.maxHitchDeg), DEG_TO_RAD) : pt(0);
  // A second trailer (doubles): its hitch angle is a follower of the first trailer's axle.
  const secondBad = tr !== undefined && !trailerBad && tr.trailer !== undefined && !secondOk(tr, veh);
  const t2 = tr && !trailerBad && !secondBad ? tr.trailer : undefined, t2Layers = t2 ? t2.layers : [];
  let psi2: I = t2 ? mul(pt(t2.startHitchDeg ?? 0), DEG_TO_RAD) : pt(0);
  const lim2 = t2 ? mul(pt(t2.maxHitchDeg), DEG_TO_RAD) : pt(0);
  // A converter dolly between them: its drawbar angle is one more follower in the cascade, with its own limit.
  const dl = t2?.dolly;
  let psiD: I = dl ? mul(pt(dl.startHitchDeg ?? 0), DEG_TO_RAD) : pt(0);
  const limD = dl ? mul(pt(dl.maxHitchDeg), DEG_TO_RAD) : pt(0);
  const tag = t2 ? "first hitch: " : "", one = t2 ? { hitch: 1 as const } : {};
  const frames = new Map<string, (p: PathPose) => PathPose>();
  for (const o of path.obstacles) if (o.kind === "box") {
    const f = boxFrame(o);
    if (f) frames.set(o.id, f);
    else for (const l of [...veh.layers, ...tLayers, ...t2Layers]) if (zMeets(l.z, o.z)) touchPossible.push({ obstacle: o.id, layer: l.id, segment: 0, from: 0 });
  }
  const bad = (g: PathSegment) => g.kind === "straight" ? !Number.isFinite(g.length)
    : g.kind === "clothoid" ? !(Number.isFinite(g.length) && Number.isFinite(g.k0) && Number.isFinite(g.k1) && (g.axle === undefined || g.axle === "rear" || g.axle === "front")
      && (g.startSteerDeg === undefined || (g.axle === "front" && Number.isFinite(g.startSteerDeg))))
    : !(g.radius > 0 && Number.isFinite(g.radius) && Number.isFinite(g.deg));
  const tandemBad = veh.tandem !== undefined && !(veh.tandem.spread > 0 && veh.tandem.spread < veh.wheelbase);
  // A path that starts overlapping something is blocked (or unresolved) before it moves. The traces
  // below assume the shapes start apart, so segment 0's pair carries the start's finding too: its
  // stored lower bound must not claim a clearance the start pose already lacks (path-witness.ts).
  const startHit = new Map<string, "sure" | "possible">();
  // Each layer's rectangle and corners, once (the traces below take both).
  const layer = (l: VehicleLayer, towed: boolean, second: boolean) => { const lr = layerRect(l); return { l, towed, second, lr, lc: corners(lr) }; };
  const layersOf = [...veh.layers.map((l) => layer(l, false, false)), ...tLayers.map((l) => layer(l, true, false)), ...t2Layers.map((l) => layer(l, true, true))];
  for (const o of path.obstacles) for (const { l, towed, second } of layersOf) {
    const frame = o.kind === "box" ? frames.get(o.id) : undefined;
    if (o.kind !== "box" || !frame || !zMeets(l.z, o.z)) continue;
    const pose = frame(second ? secondPose(startPose(path.start), psi, psi2, tr!, t2!, dl ? psiD : undefined) : towed ? trailerPose(startPose(path.start), psi, tr!) : startPose(path.start));
    if (apartAt(pose, l, o)) continue;
    const sure = sureOverlap(pose, l, o);
    tally(o.id, 0, sure ? 0 : Infinity, 0);
    startHit.set(`${o.id}\u0000${l.id}`, sure ? "sure" : "possible");
    if (sure) contacts.push({ obstacle: o.id, layer: l.id, at: 0, grade: o.grade ?? "exact" });
    else touchPossible.push({ obstacle: o.id, layer: l.id, segment: 0, from: 0 });
  }
  /** A partial segment's obstacle pairs over the fraction [0, hiF] (every kind by bisection), recorded like a whole segment's. */
  const seekPartial = (i: number, p: PathPose, seg: PathSegment, frr: FrontRun | null, run: FollowerRun, at0: number, len: number, hiF: number, sch?: SteerSchedule): PairResult[] => {
    const body = bodyPoser(p, seg, frr), tow = towedPoser(tr!, run, frr ? frr.box : segmentPoser(p, seg), seg, frr, veh.wheelbase, sch), out: PairResult[] = [];
    for (const o of path.obstacles) {
      const frame = o.kind === "box" ? frames.get(o.id) : (q: PathPose) => q;
      if (!frame) continue;
      for (const { l, towed } of layersOf) {
        if (!zMeets(l.z, o.z)) continue;
        const ps = towed ? tow : body, pa = ps.point(frame), pc = ps.piece(frame);
        const t = bisectTrace((f) => pa(f * hiF), (a, b) => pc(a * hiF, b * hiF), l, o, TRAILER_TOL_MM);
        const hit = i === 0 ? startHit.get(`${o.id}\u0000${l.id}`) : undefined;
        const lower = hit ? Math.min(t.lower, 0) : t.lower, upper = hit === "sure" ? 0 : t.upper, upperAt = hit === "sure" ? at0 : at0 + t.upperF * hiF * len;
        const contactAtLen = hit === "sure" ? at0 : t.contactF === null ? null : at0 + t.contactF * hiF * len;
        out.push({ layer: l.id, obstacle: o.id, lower, upper, upperAt, contactAt: contactAtLen });
        if (hit === "sure") { /* recorded by the start check */ }
        else if (contactAtLen !== null) contacts.push({ obstacle: o.id, layer: l.id, at: contactAtLen, grade: o.grade ?? "exact" });
        else if (lower <= 0 && !hit) touchPossible.push({ obstacle: o.id, layer: l.id, segment: i, from: at0 });
        tally(o.id, lower, upper, upperAt);
      }
    }
    return out;
  };
  if (tandemBad) { halt = { reason: "path-invalid", segment: 0, detail: "tandem spread must be > 0 and < wheelbase" }; validTo = 0; }
  else if (trailerBad) { halt = { reason: "path-invalid", segment: 0, detail: "trailer: wheelbase > 0, finite hitch, 0 < maxHitchDeg < 180, layer ids distinct from the tractor's" }; validTo = 0; }
  else if (secondBad) { halt = { reason: "path-invalid", segment: 0, detail: "second trailer: the first untillered or tillered by a gain; wheelbase > 0, finite hitch, 0 < maxHitchDeg < 180, no tiller, no third trailer, layer ids distinct from the tractor's and the first trailer's" }; validTo = 0; }
  else for (const [i, seg] of path.segments.entries()) {
    if (bad(seg)) { halt = { reason: "path-invalid", segment: i }; validTo = at; break; }
    if (seg.kind === "arc") {
      const R = pt(seg.radius);
      if (R[1] < Rmin[0]) { halt = { reason: "steer-lock-exceeded", segment: i, detail: `radius ${seg.radius} < ${Rmin[0].toFixed(1)}` }; validTo = at; break; }
      if (R[0] < Rmin[1]) { halt = { reason: "steer-lock-unresolved", segment: i }; validTo = at; break; }
    }
    if (seg.kind === "clothoid" && !isFront(seg)) {
      // The tighter end: 1/|k| against the least radius the lock allows.
      const kmax = Math.max(Math.abs(seg.k0), Math.abs(seg.k1)), R = recip(pt(kmax));
      if (kmax > 0 && R[1] < Rmin[0]) { halt = { reason: "steer-lock-exceeded", segment: i, detail: `radius ${1 / kmax} < ${Rmin[0].toFixed(1)}` }; validTo = at; break; }
      if (kmax > 0 && R[0] < Rmin[1]) { halt = { reason: "steer-lock-unresolved", segment: i }; validTo = at; break; }
    }
    // A front-axle clothoid: the steering angle is the body's follower angle, held within the lock.
    let fr: FrontRun | null = null;
    if (seg.kind === "clothoid" && seg.axle === "front") {
      const carry = seg.startSteerDeg === undefined, prev = fronts[i - 1];
      fr = frontRun(pose, seg, veh, carry ? steer : mul(pt(seg.startSteerDeg!), DEG_TO_RAD), carry && prev ? prev.front.end : undefined);
      if (!fr) { halt = { reason: "steer-lock-unresolved", segment: i, detail: "no a priori enclosure of the steering angle" }; validTo = at; break; }
      const lock = mul(pt(veh.maxSteerDeg), DEG_TO_RAD), rn = fr.run;
      if (!rn.boxes.every((B) => B[0] > -lock[0] && B[1] < lock[0])) {
        const j = rn.nodes.findIndex((Y) => Y[0] > lock[1] || Y[1] < -lock[1]);
        halt = j >= 0 ? { reason: "steer-lock-exceeded", segment: i, detail: `steering past ±${veh.maxSteerDeg}° by route length ${(at + Math.abs(seg.length) * j / rn.N).toFixed(1)} mm` }
          : { reason: "steer-lock-unresolved", segment: i };
        validTo = at; break;
      }
    }
    const frr = fr;
    // The trailer's hitch angle over the segment, and the jackknife limit (the path can't be driven past it).
    let run: FollowerRun | null = null, sch: SteerSchedule | undefined, run2: FollowerRun | null = null, lead1: ReturnType<typeof firstTrailerLead> | null = null, runD: FollowerRun | null = null;
    if (tr) {
      const ld = leaderOf(seg), m0len = seg.kind === "arc" ? seg.radius * Math.abs(seg.deg) * Math.PI / 180 : Math.abs(seg.length);
      // A scheduled tiller: its angle over the segment must stay strictly within its lock.
      if (tr.tiller?.schedule) {
        sch = scheduleOn(tr.tiller.schedule, at, m0len);
        const tl = mul(pt(tr.tiller.maxSteerDeg), DEG_TO_RAD), d = sch.over(0, 1);
        if (!(d[0] > -tl[0] && d[1] < tl[0])) {
          const past = (x: I) => x[0] > tl[1] || x[1] < -tl[1];
          const where = [0, 1, ...tr.tiller.schedule.filter((k) => k.at >= at && k.at <= at + m0len).map((k) => (k.at - at) / m0len)].find((f) => past(sch!.over(f, f)));
          halt = where !== undefined ? { reason: "steer-lock-exceeded", segment: i, detail: `tiller past ±${tr.tiller.maxSteerDeg}° by route length ${(at + m0len * where).toFixed(1)} mm` } : { reason: "steer-lock-unresolved", segment: i, detail: "tiller" };
          validTo = at; break;
        }
      }
      // Reversing a double: each follower diverges backwards (the jackknife grows), so it is Not proven unless declared.
      if (t2 && !t2.reverse && reverses(seg)) { halt = { reason: "hitch-limit-unresolved", segment: i, detail: "reversing with two trailers is not declared (trailer.trailer.reverse): a double backs unstably, each hitch angle diverging" }; validTo = at; break; }
      // Behind a front-axle clothoid the leader is itself a follower: the cascade, driven by the steering angle.
      run = frr ? drivenRun(followerOf(tr), frr.front.length, frr.run, veh.wheelbase, psi, undefined, sch)
        : sch ? scheduledRun(followerOf(tr), ld.Ls, ld.k0, ld.k1, psi, sch) : followerRun(followerOf(tr), ld.Ls, ld.k0, ld.k1, psi);
      if (!run) { halt = { reason: "hitch-limit-unresolved", segment: i, detail: `${tag}no a priori enclosure of the hitch angle`, ...one }; validTo = at; break; }
      if (!run.boxes.every((B) => B[0] > -lim[0] && B[1] < lim[0])) {
        const j = run.nodes.findIndex((Y) => Y[0] > lim[1] || Y[1] < -lim[1]);
        halt = j >= 0 ? { reason: "hitch-limit-exceeded", segment: i, detail: `${tag}hitch angle past ±${tr.maxHitchDeg}° by route length ${(at + m0len * j / run.N).toFixed(1)} mm`, ...one }
          : { reason: "hitch-limit-unresolved", segment: i, ...(t2 ? { detail: "first hitch", hitch: 1 as const } : {}) };
        validTo = at;
        // Before the limit the rig can still fold into its own cab: seek a witnessed contact there (a single trailer only).
        const pre = tr.againstTractor && !t2 ? couplingBeforeLimit(run, tr, veh.layers, lim, at, m0len) : null;
        if (pre) {
          validTo = pre.to;
          const deg = (x: number) => x * 180 / Math.PI, jv = pre.nodes, hiF = pre.first / run.N;
          // The world's obstacles, sought up to the first fold contact (past it the rig is folded into itself).
          const pairs = seekPartial(i, pose, seg, frr, run, at, m0len, hiF, sch);
          segs.push({ index: i, from: at, to: pre.to, start: pose, end: frr ? frr.point(jv / run.N) : segmentPoser(pose, seg)(jv / run.N, jv / run.N), pairs,
            hitch: { fromDeg: deg(mid(run.nodes[0]!)), toDeg: deg(mid(run.nodes[jv]!)), maxAbsDeg: deg(Math.max(absUp(run.nodes[0]!), ...run.boxes.slice(0, jv).map(absUp))) },
            coupling: pre.pairs, partial: true, sought: at + m0len * hiF });
          for (const q of pre.pairs) contacts.push({ obstacle: `tractor:${q.obstacle}`, layer: q.layer, at: q.contactAt!, grade: "exact" });
        }
        break;
      }
      // The second trailer: its leader is the first trailer's axle (a cascade), with its own jackknife limit.
      if (t2) {
        lead1 = firstTrailerLead(tr, run, tractorLead(seg, frr, veh.wheelbase));
        if (dl) {
          // The dolly follows the first trailer's axle on its drawbar; the second follows the dolly's axle on the fifth wheel.
          const sD = { length: dl.drawbar, offset: t2.hitch };
          runD = chainedRun(sD, frr ? frr.front.length : ld.Ls, lead1.over, lead1.at, psiD);
          if (!runD) { halt = { reason: "hitch-limit-unresolved", segment: i, detail: "dolly drawbar: no a priori enclosure of the hitch angle", hitch: "dolly" }; validTo = at; break; }
          if (!runD.boxes.every((B) => B[0] > -limD[0] && B[1] < limD[0])) {
            const rD = runD, j = rD.nodes.findIndex((Y) => Y[0] > limD[1] || Y[1] < -limD[1]);
            halt = j >= 0 ? { reason: "hitch-limit-exceeded", segment: i, detail: `dolly drawbar: hitch angle past ±${dl.maxHitchDeg}° by route length ${(at + m0len * j / rD.N).toFixed(1)} mm`, hitch: "dolly" }
              : { reason: "hitch-limit-unresolved", segment: i, detail: "dolly drawbar", hitch: "dolly" };
            validTo = at; break;
          }
          lead1 = nextLead(sD, runD, lead1);
        }
        run2 = chainedRun(dl ? { length: t2.wheelbase, offset: dl.fifthWheel ?? 0 } : { length: t2.wheelbase, offset: t2.hitch }, frr ? frr.front.length : ld.Ls, lead1.over, lead1.at, psi2);
        if (!run2) { halt = { reason: "hitch-limit-unresolved", segment: i, detail: "second hitch: no a priori enclosure of the hitch angle", hitch: 2 }; validTo = at; break; }
        if (!run2.boxes.every((B) => B[0] > -lim2[0] && B[1] < lim2[0])) {
          const r2 = run2, j = r2.nodes.findIndex((Y) => Y[0] > lim2[1] || Y[1] < -lim2[1]);
          halt = j >= 0 ? { reason: "hitch-limit-exceeded", segment: i, detail: `${dl ? "dolly fifth wheel" : "second hitch"}: hitch angle past ±${t2.maxHitchDeg}° by route length ${(at + m0len * j / r2.N).toFixed(1)} mm`, hitch: 2 }
            : { reason: "hitch-limit-unresolved", segment: i, detail: dl ? "dolly fifth wheel" : "second hitch", hitch: 2 };
          validTo = at; break;
        }
      }
    }
    const cp = seg.kind === "clothoid" && !frr ? clothoidPoser(pose, seg) : null;
    const tpose = run ? (frr ? frr.box : segmentPoser(pose, seg)) : null;
    const m = seg.kind === "clothoid" ? { end: frr ? frr.end : cp!.end, length: Math.abs(seg.length) } : motion(pose, seg), pairs: PairResult[] = [];
    for (const o of path.obstacles) {
      const frame = o.kind === "box" ? frames.get(o.id) : (p: PathPose) => p;
      if (!frame) continue; // a box with no finite frame: already touch-possible
      // In the obstacle's frame (identity unless it is turned) the box is axis-aligned.
      const fp = frame(pose), fm = seg.kind === "clothoid" ? null : fp === pose ? m as ReturnType<typeof motion> : motion(fp, seg);
      // The obstacle's rectangle, its corners and their body points (in this frame) are the same for every layer.
      const orr: Rect | null = o.kind === "box" ? { x0: o.x[0], x1: o.x[1], y0: o.y[0], y1: o.y[1] } : null, orc = orr && corners(orr);
      let bodyPoints: V[] | undefined, postPoint: V | undefined;
      for (const { l, towed, second, lr, lc } of layersOf) {
        if (!zMeets(l.z, o.z)) continue;
        const traces: Trace[] = [];
        if (second) {
          const tw = secondPoser(tr!, t2!, run!, run2!, tpose!, lead1!.over, runD ?? undefined);
          traces.push(bisectTrace(tw.point(frame), tw.piece(frame), l, o, TRAILER_TOL_MM));
        }
        else if (towed) {
          const tw = towedPoser(tr!, run!, tpose!, seg, frr, veh.wheelbase, sch);
          traces.push(bisectTrace(tw.point(frame), tw.piece(frame), l, o, TRAILER_TOL_MM));
        }
        else if (frr) traces.push(bisectTrace((f) => frame(frr.point(f)), (a, b) => frr.view(a, b, frame), l, o, TRAILER_TOL_MM));
        else if (!fm) traces.push(clothoidTrace(cp!, frame, l, o));
        else if (o.kind === "post") traces.push(fm.body(postPoint ??= toBody(fp, P(o.at[0], o.at[1])), lr, lc, o.radius));
        else {
          for (const w of bodyPoints ??= orc!.map((c) => toBody(fp, c))) traces.push(fm.body(w, lr, lc, 0));
          for (const b of lc) traces.push(fm.world(toWorld(fp, b), orr!, orc!, 0));
        }
        let lower = Infinity, upper = Infinity, upperAt = at, cF: number | null = null;
        for (const t of traces) {
          lower = Math.min(lower, t.lower);
          if (t.upper < upper) { upper = t.upper; upperAt = at + t.upperF * m.length; }
          if (t.contactF !== null && (cF === null || t.contactF < cF)) cF = t.contactF;
        }
        const hit = i === 0 ? startHit.get(`${o.id}\u0000${l.id}`) : undefined;
        if (hit) lower = Math.min(lower, 0);
        if (hit === "sure") { upper = 0; upperAt = at; }
        const contactAtLen = hit === "sure" ? at : cF === null ? null : at + cF * m.length;
        pairs.push({ layer: l.id, obstacle: o.id, lower, upper, upperAt, contactAt: contactAtLen });
        if (hit === "sure") { /* recorded by the start check */ }
        else if (contactAtLen !== null) contacts.push({ obstacle: o.id, layer: l.id, at: contactAtLen, grade: o.grade ?? "exact" });
        else if (lower <= 0 && !hit) touchPossible.push({ obstacle: o.id, layer: l.id, segment: i, from: at });
        tally(o.id, lower, upper, upperAt);
      }
    }
    let offtracking: SegmentResult["offtracking"];
    if (seg.kind === "arc") {
      const R = seg.radius, W = veh.wheelbase, cBy = (seg.side === "left" ? 1 : -1) * R;
      const fa = Math.hypot(R, W);
      const rs = veh.layers.flatMap((l) => corners(layerRect(l)).map((q) => Math.hypot(mid(q.x), mid(q.y) - cBy)));
      const inner = Math.min(...veh.layers.map((l) => (l.x[0] <= 0 && l.x[1] >= 0 ? Math.max(0, Math.min(Math.abs(cBy - l.y[0]), Math.abs(cBy - l.y[1]))) : Infinity)), ...rs);
      const outer = Math.max(...rs);
      offtracking = { radius: R, frontAxle: fa, offtrack: fa - R, inner, outer, sweptWidth: outer - inner };
    }
    const steerDeg = frr ? { fromDeg: mid(frr.run.nodes[0]!) * 180 / Math.PI, toDeg: mid(frr.run.end) * 180 / Math.PI } : seg.kind === "clothoid" ? { fromDeg: Math.atan(veh.wheelbase * seg.k0) * 180 / Math.PI, toDeg: Math.atan(veh.wheelbase * seg.k1) * 180 / Math.PI } : undefined;
    let hitch: SegmentResult["hitch"], trailerSteady: SegmentResult["trailerSteady"], towW = 0, coupling: PairResult[] | undefined;
    let hitch2: SegmentResult["hitch2"], trailer2Steady: SegmentResult["trailer2Steady"], towW2 = 0, hitchDolly: SegmentResult["hitchDolly"], dollySteady: SegmentResult["dollySteady"], towWD = 0;
    if (run && tr?.againstTractor) {
      coupling = couplingPairs(run, tr, veh.layers, at, m.length);
      for (const q of coupling) {
        const id = `tractor:${q.obstacle}`;
        if (q.contactAt !== null) contacts.push({ obstacle: id, layer: q.layer, at: q.contactAt, grade: "exact" });
        else if (q.lower <= 0) touchPossible.push({ obstacle: id, layer: q.layer, segment: i, from: at });
      }
    }
    if (run && run2 && t2 && (t2.againstTrailer || t2.againstTractor)) {
      // The second trailer against the first (it turns about its pin there) and against the tractor (both angles).
      const vsFirst = t2.againstTrailer ? (runD ? dollyAgainstFirst(t2, runD, run2, tr!.layers, at, m.length) : couplingPairs(run2, t2, tr!.layers, at, m.length)) : [], vsTractor = t2.againstTractor ? secondAgainstTractor(tr!, t2, run, run2, veh.layers, at, m.length, runD ?? undefined) : [];
      for (const [prefix, qs] of [["trailer", vsFirst], ["tractor", vsTractor]] as const) for (const q of qs) {
        const id = `${prefix}:${q.obstacle}`;
        if (q.contactAt !== null) contacts.push({ obstacle: id, layer: q.layer, at: q.contactAt, grade: "exact" });
        else if (q.lower <= 0) touchPossible.push({ obstacle: id, layer: q.layer, segment: i, from: at });
      }
      coupling = [...(coupling ?? []), ...vsFirst, ...vsTractor];
    }
    if (run && tr) {
      const deg = (x: number) => x * 180 / Math.PI;
      hitch = { fromDeg: deg(mid(run.nodes[0]!)), toDeg: deg(mid(run.end)), maxAbsDeg: deg(Math.max(...run.boxes.map(absUp))) };
      if (seg.kind === "arc") {
        const k = (seg.side === "left" ? 1 : -1) / seg.radius;
        if (tr.tiller?.schedule) {
          // Scheduled: where its angle is constant over the arc, the trailer settles as if steered δt there:
          // sin(ψ − δt) − eκ cos(ψ − δt) = κ·L_t·cos δt (follower.ts steadySteeredHitch); else none is reported.
          const d = sch!.over(0, 1), star = width(d) < 1e-12 ? steadySteeredHitch(followerOf(tr), k, mid(d)) : undefined;
          if (star !== undefined) trailerSteady = star === null ? null : ((rA) => ({ hitchDeg: deg(star), axleRadius: rA, offtrack: seg.radius - rA }))(Math.hypot(tr.hitch + tr.wheelbase * Math.cos(star), seg.radius * Math.sign(k) - tr.wheelbase * Math.sin(star)));
        }
        else if (tr.tiller) {
          // About the ICR (0, ±R) in the tractor's frame, the trailer axle sits at (−e − L_t cos ψ, L_t sin ψ).
          const star = steadyTillerHitch(followerOf(tr), k), rA = star === null ? 0 : Math.hypot(tr.hitch + tr.wheelbase * Math.cos(star), seg.radius * Math.sign(k) - tr.wheelbase * Math.sin(star));
          trailerSteady = star === null ? null : { hitchDeg: deg(star), axleRadius: rA, offtrack: seg.radius - rA };
        } else {
        const star = steadyHitch({ length: tr.wheelbase, offset: tr.hitch }, k), Rh2 = seg.radius ** 2 + tr.hitch ** 2 - tr.wheelbase ** 2;
        trailerSteady = star === null || !(Rh2 > 0) ? null : { hitchDeg: deg(star), axleRadius: Math.sqrt(Rh2), offtrack: seg.radius - Math.sqrt(Rh2) };
        }
      }
      // The trailer's drift is its hitch angle's: an enclosure wider than TOW_DRIFT_RAD halts the path.
      towW = width(run.end) > TOW_DRIFT_RAD ? Infinity : 0;
      psi = run.end;
    }
    if (run2 && t2 && tr) {
      const deg = (x: number) => x * 180 / Math.PI;
      hitch2 = { fromDeg: deg(mid(run2.nodes[0]!)), toDeg: deg(mid(run2.end)), maxAbsDeg: deg(Math.max(...run2.boxes.map(absUp))) };
      if (seg.kind === "arc") {
        // Each axle runs a smaller circle about the same ICR: R₁ = √(R² + e₁² − L₁²), R₂ = √(R₁² + e₂² − L₂²).
        const sg = seg.side === "left" ? 1 : -1, R1s = seg.radius ** 2 + tr.hitch ** 2 - tr.wheelbase ** 2;
        if (tr.tiller || dl) {
          // Behind a tillered first trailer, or through a dolly: from the first's steady angle, each pin's circle and each
          // unit's steady angle by geometry.
          const st = steadySecondBehind(seg.radius * sg, tr, t2);
          trailer2Steady = st && { hitchDeg: deg(st.psi2), axleRadius: st.r2, offtrack: seg.radius - st.r2 };
          if (dl) dollySteady = st && { hitchDeg: deg(st.psiD!), axleRadius: st.rD! };
        } else {
        const star = R1s > 0 ? steadyHitch({ length: t2.wheelbase, offset: t2.hitch }, sg / Math.sqrt(R1s)) : null, R2s = R1s + t2.hitch ** 2 - t2.wheelbase ** 2;
        trailer2Steady = star === null || !(R2s > 0) ? null : { hitchDeg: deg(star), axleRadius: Math.sqrt(R2s), offtrack: seg.radius - Math.sqrt(R2s) };
        }
      }
      towW2 = width(run2.end) > TOW_DRIFT_RAD ? Infinity : 0;
      psi2 = run2.end;
      if (runD) {
        hitchDolly = { fromDeg: deg(mid(runD.nodes[0]!)), toDeg: deg(mid(runD.end)), maxAbsDeg: deg(Math.max(...runD.boxes.map(absUp))) };
        towWD = width(runD.end) > TOW_DRIFT_RAD ? Infinity : 0;
        psiD = runD.end;
      }
    }
    segs.push({ index: i, from: at, to: at + m.length, start: pose, end: m.end, pairs, ...(offtracking ? { offtracking } : {}), ...(steerDeg ? { steer: steerDeg } : {}), ...(hitch ? { hitch } : {}), ...(trailerSteady !== undefined ? { trailerSteady } : {}), ...(hitch2 ? { hitch2 } : {}), ...(trailer2Steady !== undefined ? { trailer2Steady } : {}), ...(hitchDolly ? { hitchDolly } : {}), ...(dollySteady !== undefined ? { dollySteady } : {}), ...(coupling ? { coupling } : {}) });
    // The steering angle's drift is its own (it never overwrites a trailer's: the checker halts on either).
    const steerW = frr && width(frr.run.end) > TOW_DRIFT_RAD ? Infinity : 0;
    steer = steerAfter(seg, veh, frr); fronts.push(frr); tows.push(run); tows2.push(run2); towsD.push(runD);
    pose = m.end; at += m.length;
    if (Math.max(width(pose.x), width(pose.y), towW, towW2, steerW, towWD) > DRIFT_MM) {
      // With doubles, say which enclosure blew up (reversing, each follower diverges).
      halt = { reason: "pose-drift", segment: i, ...(towWD && !towW && !towW2 ? { detail: `the dolly drawbar angle's enclosure is wider than ${TOW_DRIFT_RAD} rad${reverses(seg) ? ": reversing, each follower diverges" : ""}`, hitch: "dolly" as const } : t2 && (towW || towW2) ? { detail: `the ${towW2 && !towW ? "second" : "first"} hitch angle's enclosure is wider than ${TOW_DRIFT_RAD} rad${reverses(seg) ? ": reversing, each follower diverges" : ""}`, hitch: towW2 && !towW ? 2 as const : 1 as const } : {}) };
      validTo = at; break;
    }
  }
  if (validTo === Infinity) validTo = total;
  contacts.sort((a, b) => a.at - b.at);
  const exact = contacts.find((c) => c.grade === "exact" && c.at <= validTo) ?? null;
  const firstContact = exact ?? contacts.find((c) => c.at <= validTo) ?? null;
  const state = exact ? "blocked" : firstContact || touchPossible.length || halt ? "not-proven" : "clear";
  const clearance = path.obstacles.flatMap((o) => { const b = best.get(o.id); return b ? [{ obstacle: o.id, lower: b.lower, upper: b.upper, at: b.at, required: o.clearance ?? 0 }] : []; });
  return { result: { state, length: total, validTo, ...(halt ? { halt } : {}), segments: segs, firstContact, touchPossible, clearance }, fronts, tows, tows2, towsD };
}

// ---------------------------------------------------------------- offtracking over a route
/** The pose over the fraction [fa, fb] of a segment started at p (a box; thin when fa = fb). */
function segmentPoser(p: PathPose, seg: PathSegment): (fa: number, fb: number) => PathPose {
  if (seg.kind === "clothoid") { const cp = clothoidPoser(p, seg); return (fa, fb) => cp.box(fa, fb); }
  if (seg.kind === "straight") return (fa, fb) => { const D = mul(pt(seg.length), [fa, fb]); return { ...p, x: add(p.x, mul(D, p.c)), y: add(p.y, mul(D, p.s)) }; };
  const side = seg.side === "left" ? 1 : -1, dir = side * Math.sign(seg.deg), A = mul(pt(dir * Math.abs(seg.deg)), DEG_TO_RAD), sR = pt(side * seg.radius);
  return (fa, fb) => { const q = headed(p.x, p.y, add(p.h, mul(A, [fa, fb]))); return { ...q, x: add(p.x, mul(sR, sub(q.s, p.s))), y: add(p.y, mul(sR, sub(p.c, q.c))) }; };
}

/**
 * Offtracking of a whole route: how far the rear-axle midpoint ever strays from the path the
 * front-axle midpoint has driven (the vehicle is taken to have arrived straight along its start
 * heading). The SAE-style measure: on a steady arc it is the front-axle radius less the rear's.
 * Returned as a certified UPPER bound: the route is cut into pieces of at most `step` mm, each
 * rear-axle piece is boxed (clothoids by their enclosure), and for each a front-axle point chosen in
 * floats (the nearest sample) is enclosed; the farthest corner of the box from it bounds the true
 * distance for every rear point in the piece. Null when the path itself halts.
 */
export function routeOfftrack(path: Pick<VehiclePath, "vehicle" | "start" | "segments">, step = 10): { upper: number; at: number } | null {
  return offtrackOf(path, step, false);
}
/**
 * The same for the trailer's axle midpoint (a tillered one's too): how far it ever strays from the path
 * the TRACTOR's front axle drove, the whole rig's offtracking. Each piece's axle box is the trailer's
 * pose over the tractor's box and the hitch angle's enclosure over the piece. The approach (the rig came
 * in straight along its start heading) runs back far enough to reach the trailer's axle. On a long arc
 * of radius R it settles at √(R² + W²) − √(R² + e² − L_t²) (untillered; tillered, from the steady
 * tiller angle). Null when there is no trailer or the path halts.
 */
export function trailerOfftrack(path: Pick<VehiclePath, "vehicle" | "start" | "segments">, step = 10): { upper: number; at: number } | null {
  return path.vehicle.trailer ? offtrackOf(path, step, true) : null;
}
/**
 * The same for the SECOND trailer's axle midpoint (doubles): how far it strays from the tractor's front-axle
 * path. Its axle box over a piece is posed from the tractor's box and both hitch angles' enclosures. On a
 * long arc of radius R it settles at √(R² + W²) − R₂, R₂ = √(R₁² + e₂² − L₂²), R₁ = √(R² + e₁² − L₁²):
 * further in than the first trailer's. Null when there is no second trailer or the path halts.
 */
export function secondTrailerOfftrack(path: Pick<VehiclePath, "vehicle" | "start" | "segments">, step = 10): { upper: number; at: number } | null {
  return path.vehicle.trailer?.trailer ? offtrackOf(path, step, 2) : null;
}
function offtrackOf(path: Pick<VehiclePath, "vehicle" | "start" | "segments">, step: number, towed: boolean | 2): { upper: number; at: number } | null {
  const { result: run, fronts, tows, tows2, towsD } = sweepPath({ ...path, obstacles: [] });
  if (run.halt || !(step > 0)) return null;
  const W = pt(path.vehicle.wheelbase), tr = path.vehicle.trailer;
  const front = (q: PathPose) => V(add(q.x, mul(W, q.c)), add(q.y, mul(W, q.s)));
  // Front-axle samples, in floats for the search and as thin intervals for the bound.
  const fs: { x: number; y: number; at: number; q: V }[] = [];
  const s0 = run.segments[0]?.start ?? startPose(path.start), w = path.vehicle.wheelbase;
  const reach = towed === 2 && tr?.trailer ? 2 * w + Math.abs(tr.hitch) + tr.wheelbase + Math.abs(tr.trailer.hitch) + tr.trailer.wheelbase + (tr.trailer.dolly ? tr.trailer.dolly.drawbar + Math.abs(tr.trailer.dolly.fifthWheel ?? 0) : 0) : towed && tr ? 2 * w + Math.abs(tr.hitch) + tr.wheelbase : 2 * w;
  for (let k = Math.ceil(reach / step); k > 0; k--) { // the approach: the front axle came straight in
    const back = pt(k * step), q = V(sub(front(s0).x, mul(back, s0.c)), sub(front(s0).y, mul(back, s0.s)));
    fs.push({ x: mid(q.x), y: mid(q.y), at: -k * step, q });
  }
  const pieces: { box: PathPose; at: number }[] = [];
  for (const [i, sr] of run.segments.entries()) {
    const seg = path.segments[i]!, fr = fronts[i], pose = fr ? fr.box : segmentPoser(sr.start, seg), n = Math.max(1, Math.ceil((sr.to - sr.from) / step));
    // On a front-axle clothoid the front axle drives the clothoid itself.
    for (let k = 0; k <= n; k++) { const q = fr ? fr.front.point(k / n) : front(pose(k / n, k / n)); fs.push({ x: mid(q.x), y: mid(q.y), at: sr.from + (sr.to - sr.from) * k / n, q }); }
    // The trailer's axle over a piece: its pose from the tractor's box and the hitch angle over it.
    const tow = towed ? tows[i]! : null, tow2 = towed === 2 ? tows2[i]! : null, towD = towed === 2 ? towsD[i] : null;
    const axle = (a: number, b: number) => (tow2 ? secondPose(pose(a, b), tow!.over(a, b), tow2.over(a, b), tr!, tr!.trailer!, towD?.over(a, b)) : tow ? trailerPose(pose(a, b), tow.over(a, b), tr!) : pose(a, b));
    for (let k = 0; k < n; k++) pieces.push({ box: axle(k / n, (k + 1) / n), at: sr.from + (sr.to - sr.from) * k / n });
  }
  let upper = 0, at = 0;
  for (const pc of pieces) {
    const cx = mid(pc.box.x), cy = mid(pc.box.y);
    let best = fs[0]!, bd = Infinity;
    for (const f of fs) { const d = (f.x - cx) ** 2 + (f.y - cy) ** 2; if (d < bd) { bd = d; best = f; } }
    const dx = absUp(sub(best.q.x, pc.box.x)), dy = absUp(sub(best.q.y, pc.box.y));
    const u = sqrtI(add(sqr(pt(dx)), sqr(pt(dy))))[1];
    if (u > upper) { upper = u; at = pc.at; }
  }
  return { upper, at };
}
