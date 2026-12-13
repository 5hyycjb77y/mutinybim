// SPDX-License-Identifier: Apache-2.0
/**
 * checks.move kind "vehicle": a stated vehicle drives a stated stop-to-steer path past the model
 * (geometry/swept-path.ts). The model's solids become plan boxes with height bands. A solid that
 * is exactly an axis-aligned box is exact; any other is its bounding box, an outer body: its
 * clearance is still a sound lower bound, but a contact with it is only possible (Not proven).
 * Declared obstacles (bollards as posts, a gate line) can be added in the spec.
 */
import type { ModelState } from "@permitzip/bim-kernel";
import { aabbOfPoints } from "./geometry/convex";
import { composeAnswer, type Assumption, type MoveAnswer as ProofAnswer, type MoveReason, type Travel } from "./geometry/moves-answer";
import { checkSweptPath, type PathObstacle, type PathResult, type PathSegment, type Vehicle } from "./geometry/swept-path";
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
}
export interface VehicleMoveAnswer extends Pick<MoveAnswer, "state" | "coverage" | "basis" | "unresolved"> {
  kind: "vehicle";
  path: PathResult;
  unresolvedEvidence: { obstacleId: string; reason: string; travel: number }[];
  proof: ProofAnswer;
}
export const VEHICLE_MODEL: Assumption = {
  id: "vehicle-low-speed-kinematic",
  statement: "The vehicle drives the stated path as a low-speed single-track model, steering only while stopped: no tyre slip, no rolling steering changes, no driver error. This certifies the stated path for the stated vehicle, not the truck on the day.",
};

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
      obstacles.push({ id: b.pieces.length > 1 ? `${id}#${k}` : id, kind: "box", x: [min.x, max.x], y: [min.y, max.y], z: [min.z, max.z],
        clearance: spec.clearance ?? 0, grade: b.grade === "exact" && boxLike ? "exact" : "outer" });
    }
  }
  const vehicle: Vehicle = { ...spec.vehicle, layers: spec.vehicle.layers.map((l) => ({ ...l, z: [l.z[0] + g, l.z[1] + g] as const })) };
  const path = checkSweptPath({ vehicle, start: spec.start, segments: spec.segments, obstacles });
  const travel: Travel = {
    kind: "path", params: { vehicle, start: spec.start, segments: spec.segments, obstacles },
    driver: { joint: "route", unit: "len", from: 0, to: path.length }, certified: !path.halt, certifiedTo: path.validTo,
    ...(path.halt ? { halt: { reason: path.halt.reason satisfies MoveReason, detail: `segment ${path.halt.segment}${path.halt.detail ? `: ${path.halt.detail}` : ""}` } } : {}),
    segments: path.segments.map((s) => ({ index: s.index, from: s.from, to: s.to, pairs: s.pairs })),
  };
  const touch = path.touchPossible[0];
  const contact = path.firstContact
    ? { grade: path.firstContact.grade, withId: path.firstContact.obstacle, at: path.firstContact.at }
    : touch ? { grade: "outer" as const, withId: touch.obstacle, at: touch.from } : undefined;
  const proof = composeAnswer({
    travel, declared: [VEHICLE_MODEL], needs: [VEHICLE_MODEL.id], ...(contact ? { contact } : {}),
    requirements: path.clearance.filter((c) => c.required > 0).map((c) => ({ id: `clearance:${c.obstacle}`, requirement: `clearance to ${c.obstacle}`, unit: "mm", required: c.required, achieved: [c.lower, c.upper] as const })),
  });
  for (const t of path.touchPossible) unresolvedEvidence.push({ obstacleId: t.obstacle, reason: "contact-possible", travel: t.from });
  if (path.firstContact && path.firstContact.grade === "outer") unresolvedEvidence.push({ obstacleId: path.firstContact.obstacle, reason: "outer-body-contact-possible", travel: path.firstContact.at });
  const unresolved = [...new Set(unresolvedEvidence.map((e) => e.obstacleId))].sort();
  const state = proof.verdict === "blocked" ? "blocked" : proof.verdict === "clear" && !unresolved.length ? "clear" : "not-proven";
  return { kind: "vehicle", state, path, unresolved, unresolvedEvidence, coverage: [...coverage, ...massing], basis, proof };
}
