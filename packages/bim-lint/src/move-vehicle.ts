// SPDX-License-Identifier: Apache-2.0
/**
 * checks.move kind "vehicle": a stated vehicle drives a stated stop-to-steer path past the model
 * (geometry/swept-path.ts). The model's solids become plan boxes with height bands. A solid that
 * is exactly a box, axis-aligned or turned about the vertical (a diagonal bollard row, an angled
 * kerb), is exact; any other is its bounding box, an outer body: its clearance is still a sound
 * lower bound, but a contact with it is only possible (Not proven).
 * Declared obstacles (bollards as posts, a gate line, turned boxes) can be added in the spec.
 */
import type { ModelState } from "@permitzip/bim-kernel";
import type { P3 } from "./geometry/convex";
import { aabbOfPoints } from "./geometry/convex";
import { composeAnswer, type Assumption, type MoveAnswer as ProofAnswer, type MoveReason, type Travel } from "./geometry/moves-answer";
import { checkSweptPath, routeOfftrack, secondTrailerOfftrack, trailerOfftrack, type PathObstacle, type PathResult, type PathSegment, type Vehicle } from "./geometry/swept-path";
import { chainMoveScene, type MoveAnswer, type MoveLink } from "./moves";

export interface VehicleMove {
  kind: "vehicle";
  vehicle: Vehicle;
  /** Rear-axle midpoint, world mm; heading in degrees from +x. */
  start: { x: number; y: number; headingDeg: number };
  segments: readonly PathSegment[];
  /** Obstacles declared in the spec, in world mm (bollards as posts). */
  obstacles?: readonly PathObstacle[];
  /** Required clearance to model solids, mm (default 0). */
  clearance?: number;
  /** Height of the floor the vehicle drives on; layer heights are above it (default 0). */
  groundZ?: number;
  /** Also report the whole route's offtracking (routeOfftrack: a certified upper bound on how far the
   * rear-axle midpoint strays from the front axle's path, the tractor's), at this step in mm (true: 10).
   * As { step?, trailer: true }: the trailer's axle's too (trailerOfftrack, against the tractor's front axle), and with
   * a second trailer its axle's (secondTrailerOfftrack): one bound per unit. */
  offtrack?: boolean | number | { readonly step?: number; readonly trailer?: boolean };
}
export interface VehicleMoveAnswer extends Pick<MoveAnswer, "state" | "coverage" | "basis" | "unresolved"> {
  kind: "vehicle";
  path: PathResult;
  unresolvedEvidence: { obstacleId: string; reason: string; travel: number }[];
  proof: ProofAnswer;
  /** With spec.offtrack: the route's offtracking, certified upper bound (mm) and where (route length); null when the path halts. */
  offtrack?: { upper: number; at: number } | null;
  /** With spec.offtrack { trailer: true } and a trailer: the trailer axle's offtracking from the tractor's front-axle path, the same way. */
  trailerOfftrack?: { upper: number; at: number } | null;
  /** The same with a second trailer: its axle's offtracking from the tractor's front-axle path. */
  secondTrailerOfftrack?: { upper: number; at: number } | null;
}
export const VEHICLE_MODEL: Assumption = {
  id: "vehicle-low-speed-kinematic",
  statement: "The vehicle drives the stated path as a low-speed single-track model, steering only while stopped: no tyre slip, no rolling steering changes, no driver error. This certifies the stated path for the stated vehicle, not the truck on the day.",
};

export const STEER_RAMP: Assumption = {
  id: "vehicle-steer-ramp",
  statement: "The one exception to stopping to steer: across each clothoid segment the steering turns while rolling, as declared, so that the rear-axle path's curvature (tan of the steering angle over the wheelbase) runs linearly with distance. A driver turning the wheel at a steady rate ramps the angle itself instead (on a ramp from 0 to 30° the two differ by about 1.1° at mid-ramp). This certifies the declared ramp, not how fast a driver can turn the wheel.",
};

export const FRONT_STEER_RAMP: Assumption = {
  id: "vehicle-front-steer-ramp",
  statement: "Across each front-axle clothoid the steering turns while rolling so that the FRONT axle's path has the declared curvature, linear with distance along it: the driver holds the front wheels on the line. The rear axle follows as the single-track model's tractrix (no slip), and the steering angle that takes must stay within the lock. This certifies the declared line, not how a driver judges it.",
};

export const TANDEM_MIDPOINT: Assumption = {
  id: "vehicle-tandem-midpoint",
  statement: "A rear tandem steers as one effective axle at its midpoint: the body frame and wheelbase are measured to it. The tandem's own scrub, which in practice pulls the path a little wider than this, is not modelled.",
};

export const TRAILER_FOLLOWER: Assumption = {
  id: "vehicle-trailer-follower",
  statement: "The trailer turns freely on one hitch pin and its axle rolls without slip, so it follows as a tractrix of the hitch (no closed form: its hitch angle is enclosed by a validated integrator). A tandem trailer axle is taken at its midpoint. The jackknife limit is the declared hitch-angle limit; tractor and trailer are not checked against each other.",
};

/** The same assumption when the trailer is checked against its tractor (trailer.againstTractor). */
export const TRAILER_FOLLOWER_COUPLED: Assumption = {
  id: "vehicle-trailer-follower",
  statement: "The trailer turns freely on one hitch pin and its axle rolls without slip, so it follows as a tractrix of the hitch (no closed form: its hitch angle is enclosed by a validated integrator). A tandem trailer axle is taken at its midpoint. The jackknife limit is the declared hitch-angle limit; the trailer's layers are checked against the tractor's whose height bands meet, as rigid plan boxes turning about the pin (a fifth wheel's deck or a cab's sloped back must be drawn as layers to be seen).",
};

/** A tiller steered by a declared schedule (trailer.tiller.schedule) instead of the gain law. */
export const TILLER_SCHEDULE: Assumption = {
  id: "vehicle-tiller-schedule",
  statement: "The trailer's rear axle is steered exactly as the declared schedule says, its angle piecewise linear in route length between the knots, within the declared tiller lock: no lag, no error. This certifies the declared schedule, not the tillerman on the day.",
};

export const TILLER_LAW: Assumption = {
  id: "vehicle-tiller-law",
  statement: "The trailer's rear axle is steered by the declared tillerman law, δ = −gain·ψ (the hitch angle), at every instant: no lag, no anticipation, no error. This certifies the declared law, not the tillerman on the day.",
};

/** A second trailer (trailer.trailer: a B-train, a dolly train, a tug's carts). */
export const SECOND_TRAILER: Assumption = {
  id: "vehicle-second-trailer",
  statement: "The second trailer turns freely on one pin behind the first trailer's axle and its axle rolls without slip, so it follows the first trailer's axle as a tractrix, its hitch angle enclosed by the same validated integrator, driven by the first's enclosed heading and turn rate. Each hitch has its own declared jackknife limit. A dolly's own drawbar pivot is modelled only when declared (trailer.trailer.dolly); else draw a dolly as the second trailer.",
};

/** A converter dolly (trailer.trailer.dolly: an A-dolly). */
export const CONVERTER_DOLLY: Assumption = {
  id: "vehicle-converter-dolly",
  statement: "The second trailer's kingpin turns freely on the dolly's fifth wheel, and the dolly turns freely on its drawbar pin behind the first trailer's axle; the dolly's axle and the second's roll without slip. So the dolly follows the first trailer's axle and the second follows the dolly's, each angle enclosed by the same validated integrator, each with its own declared limit. The dolly itself is not swept (it runs under the second trailer's nose); a dolly that is steered or self-tracking is not modelled.",
};

/** Reversing a double, declared (trailer.trailer.reverse). */
export const DOUBLE_REVERSE: Assumption = {
  id: "vehicle-double-reverse",
  statement: "The double reverses along the stated path with no correction at either hitch. Backwards each hitch angle diverges (the jackknife grows on its own), so this certifies only how the declared path plays out from the declared start angles; the check halts where either angle reaches its limit or its enclosure blows up.",
};

/** A piece that is a box turned about the vertical: 8 points on two heights, over the same 4 plan
 * corners, which form a rectangle. Returns its spans in its own frame (about the plan centre) and
 * the turn, with the half-sizes rounded out by the tolerance so the stated box holds every point.
 * The tolerance is relative, of the same order as the axis-aligned test's. */
export function turnedBox(points: readonly P3[], eps = 1e-9) {
  if (points.length !== 8) return null;
  const zs = points.map((p) => p.z), z0 = Math.min(...zs), z1 = Math.max(...zs);
  let mag = 1;
  for (const p of points) mag = Math.max(mag, Math.abs(p.x), Math.abs(p.y), Math.abs(p.z));
  const tol = eps * mag, near = (a: number, b: number) => Math.abs(a - b) <= tol;
  if (!(z1 - z0 > tol) || !points.every((p) => near(p.z, z0) || near(p.z, z1))) return null;
  const plan: { x: number; y: number; lo: number; hi: number }[] = [];
  for (const p of points) {
    let q = plan.find((c) => near(c.x, p.x) && near(c.y, p.y));
    if (!q) plan.push((q = { x: p.x, y: p.y, lo: 0, hi: 0 }));
    if (near(p.z, z0)) q.lo++; else q.hi++;
  }
  if (plan.length !== 4 || !plan.every((c) => c.lo === 1 && c.hi === 1)) return null;
  const kx = plan.reduce((s, c) => s + c.x, 0) / 4, ky = plan.reduce((s, c) => s + c.y, 0) / 4;
  plan.sort((a, b) => Math.atan2(a.y - ky, a.x - kx) - Math.atan2(b.y - ky, b.x - kx));
  const e = plan.map((c, i) => ({ x: plan[(i + 1) % 4]!.x - c.x, y: plan[(i + 1) % 4]!.y - c.y }));
  const len = e.map((v) => Math.hypot(v.x, v.y));
  if (len.some((l) => !(l > tol))) return null;
  // A rectangle: each corner square, opposite sides equal.
  for (let i = 0; i < 4; i++) if (Math.abs(e[i]!.x * e[(i + 1) % 4]!.x + e[i]!.y * e[(i + 1) % 4]!.y) > tol * (len[i]! + len[(i + 1) % 4]!)) return null;
  if (!near(len[0]!, len[2]!) || !near(len[1]!, len[3]!)) return null;
  const t = Math.atan2(e[0]!.y, e[0]!.x), c = Math.cos(t), s = Math.sin(t);
  let a = 0, b = 0;
  for (const p of plan) { a = Math.max(a, Math.abs(c * (p.x - kx) + s * (p.y - ky))); b = Math.max(b, Math.abs(-s * (p.x - kx) + c * (p.y - ky))); }
  a += tol; b += tol;
  return { x: [kx - a, kx + a] as const, y: [ky - b, ky + b] as const, z: [z0, z1] as const, rotDeg: t * 180 / Math.PI };
}

export function checkVehicleMove(model: ModelState, spec: VehicleMove, links: readonly MoveLink[]): VehicleMoveAnswer {
  const { obstacleBodies, basis, note, massing, coverage } = chainMoveScene(model, { partId: "" }, links, []);
  const unresolvedEvidence: VehicleMoveAnswer["unresolvedEvidence"] = [];
  const g = spec.groundZ ?? 0, eps = 1e-9;
  const obstacles: PathObstacle[] = [...(spec.obstacles ?? [])];
  for (const [id, b] of obstacleBodies) {
    coverage.push({ id, grade: b.grade, reason: note(id, b.reason) });
    if (b.grade === "unknown") { unresolvedEvidence.push({ obstacleId: id, reason: b.reason, travel: 0 }); continue; }
    if (b.grade === "reference") continue;
    for (const [k, piece] of b.pieces.entries()) {
      const { min, max } = aabbOfPoints(piece.points);
      const on = (v: number, lo: number, hi: number) => Math.abs(v - lo) <= eps * Math.max(1, Math.abs(lo)) || Math.abs(v - hi) <= eps * Math.max(1, Math.abs(hi));
      const boxLike = piece.points.length === 8 && piece.points.every((p) => on(p.x, min.x, max.x) && on(p.y, min.y, max.y) && on(p.z, min.z, max.z));
      const pid = b.pieces.length > 1 ? `${id}#${k}` : id, turned = !boxLike && b.grade === "exact" ? turnedBox(piece.points, eps) : null;
      if (turned) obstacles.push({ id: pid, kind: "box", ...turned, clearance: spec.clearance ?? 0, grade: "exact" });
      else obstacles.push({ id: pid, kind: "box", x: [min.x, max.x], y: [min.y, max.y], z: [min.z, max.z],
        clearance: spec.clearance ?? 0, grade: b.grade === "exact" && boxLike ? "exact" : "outer" });
    }
  }
  const lift = (ls: Vehicle["layers"]) => ls.map((l) => ({ ...l, z: [l.z[0] + g, l.z[1] + g] as const }));
  const t2 = spec.vehicle.trailer?.trailer;
  const vehicle: Vehicle = { ...spec.vehicle, layers: lift(spec.vehicle.layers), ...(spec.vehicle.trailer ? { trailer: { ...spec.vehicle.trailer, layers: lift(spec.vehicle.trailer.layers ?? []), ...(t2 ? { trailer: { ...t2, layers: lift(t2.layers ?? []) } } : {}) } } : {}) };
  const path = checkSweptPath({ vehicle, start: spec.start, segments: spec.segments, obstacles });
  const travel: Travel = {
    kind: "path", params: { vehicle, start: spec.start, segments: spec.segments, obstacles },
    driver: { joint: "route", unit: "len", from: 0, to: path.length }, certified: !path.halt, certifiedTo: path.validTo,
    ...(path.halt ? { halt: { reason: path.halt.reason satisfies MoveReason, detail: `segment ${path.halt.segment}${path.halt.detail ? `: ${path.halt.detail}` : ""}` } } : {}),
    segments: path.segments.map((s) => ({ index: s.index, from: s.from, to: s.to, pairs: s.pairs, ...(s.coupling ? { coupling: s.coupling } : {}), ...(s.partial ? { partial: true, sought: s.sought } : {}) })),
  };
  const assumed = [VEHICLE_MODEL, ...(spec.segments.some((g) => g.kind === "clothoid" && g.axle !== "front") ? [STEER_RAMP] : []), ...(spec.segments.some((g) => g.kind === "clothoid" && g.axle === "front") ? [FRONT_STEER_RAMP] : []), ...(spec.vehicle.tandem ? [TANDEM_MIDPOINT] : []), ...(spec.vehicle.trailer ? [spec.vehicle.trailer.againstTractor ? TRAILER_FOLLOWER_COUPLED : TRAILER_FOLLOWER] : []), ...(spec.vehicle.trailer?.tiller ? [spec.vehicle.trailer.tiller.schedule ? TILLER_SCHEDULE : TILLER_LAW] : []), ...(t2 ? [SECOND_TRAILER] : []), ...(t2?.dolly ? [CONVERTER_DOLLY] : []), ...(t2?.reverse && spec.segments.some((g) => (g.kind === "arc" ? g.deg < 0 : g.length < 0)) ? [DOUBLE_REVERSE] : [])];
  const touch = path.touchPossible[0];
  const contact = path.firstContact
    ? { grade: path.firstContact.grade, withId: path.firstContact.obstacle, at: path.firstContact.at }
    : touch ? { grade: "outer" as const, withId: touch.obstacle, at: touch.from } : undefined;
  const proof = composeAnswer({
    travel, declared: assumed, needs: assumed.map((a) => a.id), ...(contact ? { contact } : {}),
    requirements: path.clearance.filter((c) => c.required > 0).map((c) => ({ id: `clearance:${c.obstacle}`, requirement: `clearance to ${c.obstacle}`, unit: "mm", required: c.required, achieved: [c.lower, c.upper] as const })),
  });
  for (const t of path.touchPossible) unresolvedEvidence.push({ obstacleId: t.obstacle, reason: "contact-possible", travel: t.from });
  if (path.firstContact && path.firstContact.grade === "outer") unresolvedEvidence.push({ obstacleId: path.firstContact.obstacle, reason: "outer-body-contact-possible", travel: path.firstContact.at });
  const unresolved = [...new Set(unresolvedEvidence.map((e) => e.obstacleId))].sort();
  const state = proof.verdict === "blocked" ? "blocked" : proof.verdict === "clear" && !unresolved.length ? "clear" : "not-proven";
  const ot = spec.offtrack, route = { vehicle, start: spec.start, segments: spec.segments };
  const step = ot === true ? 10 : typeof ot === "number" ? ot : ot ? ot.step ?? 10 : 10;
  const offtrack = ot ? { offtrack: routeOfftrack(route, step), ...(typeof ot === "object" && ot.trailer && vehicle.trailer ? { trailerOfftrack: trailerOfftrack(route, step), ...(vehicle.trailer.trailer ? { secondTrailerOfftrack: secondTrailerOfftrack(route, step) } : {}) } : {}) } : {};
  return { kind: "vehicle", state, path, unresolved, unresolvedEvidence, coverage: [...coverage, ...massing], basis, proof, ...offtrack };
}
