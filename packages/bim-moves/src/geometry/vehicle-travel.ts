// SPDX-License-Identifier: Apache-2.0
/**
 * The travel a vehicle swept path hands to the Moves answer (moves-answer.ts composeAnswer): the path's params,
 * its route-length driver, where it is certified to, its halt, and its stored segments. move-vehicle.ts builds its
 * answer from this, and the baggage handoff (conveyor.ts) builds the same travel from a bare swept-path run, so a
 * handoff names the very vehicle proof it consumed by that travel's digest (travelDigestOf).
 */
import type { MoveReason, Travel } from "./moves-answer";
import type { PathResult, VehiclePath } from "./swept-path";

export function vehicleTravel(params: VehiclePath, path: PathResult): Travel {
  return {
    kind: "path", params, driver: { joint: "route", unit: "len", from: 0, to: path.length }, certified: !path.halt, certifiedTo: path.validTo,
    ...(path.halt ? { halt: { reason: path.halt.reason satisfies MoveReason, detail: `segment ${path.halt.segment}${path.halt.detail ? `: ${path.halt.detail}` : ""}` } } : {}),
    segments: path.segments.map((s) => ({ index: s.index, from: s.from, to: s.to, pairs: s.pairs, ...(s.coupling ? { coupling: s.coupling } : {}), ...(s.partial ? { partial: true, sought: s.sought } : {}) })),
  };
}
