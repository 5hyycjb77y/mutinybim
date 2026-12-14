// SPDX-License-Identifier: Apache-2.0
/**
 * The spatial witness envelope: one schema, `mutiny.spatial/1`, for every 3D tier of Moves, told apart by `kind`.
 * Planar witnesses (chain.ts, moves-answer.ts) are not spatial and are untouched.
 *
 *   schema          "mutiny.spatial/1". The checkers import nothing from here: each keeps the literal string.
 *   kind            "lift" (tier W, lift.ts), "crossed" (tier M, crossed.ts), "carried" (tier K, carried.ts).
 *                   A checker refuses a witness of another kind (reason "kind").
 *   travel          the kinematic proof alone. It holds the reference pose that names the branch, and may hold a
 *                   stored preconditioner Y per segment (any float Y is sound: a strict Krawczyk test refuses a bad
 *                   one, Pro §3). Where they sit inside travel is the tier's own and stays put, so travelDigest
 *                   bytes did not move when the envelope was unified:
 *                     lift     travel.reference {at, poses}; travel.precond (per segment, a matrix or null)
 *                     crossed  travel.spec.reference (degrees per body); travel.segments[i].bodies[j].y
 *   travelDigest    sha256 of travel's canonical JSON. Editing an obstacle leaves it unchanged.
 *   obstacles       bodies or pieces, obstacles or walls, the claims per cell or segment, verdict, stop.
 *   obstacleDigest  sha256 of obstacles' canonical JSON.
 *   digest          sha256 of the canonical JSON of the whole envelope without `digest` (tier extras included,
 *                   e.g. lift's `assumes` and `arithmetic`).
 * Digests are written `sha256:<hex>`; canonical JSON sorts keys and drops undefined.
 *
 * Legacy, accepted and reported as "legacy schema":
 *   crossed  `mutiny.witness.spatial/1` with no `digest` (written before 14 Dec 2026). Its travelDigest and
 *            obstacleDigest are checked as before; a `digest`, if present, is checked too.
 *   lift     `mutiny.spatial/1` with no `obstacleDigest` (written before 14 Dec 2026); `digest` covers the rest.
 */
export const SPATIAL_SCHEMA = "mutiny.spatial/1" as const;
/** Older schema strings a checker still reads, for witnesses already written. */
export const LEGACY_SPATIAL_SCHEMAS = ["mutiny.witness.spatial/1"] as const;
export type SpatialKind = "lift" | "crossed" | "carried";

export interface SpatialEnvelope<K extends SpatialKind = SpatialKind, T = unknown, O = unknown> {
  readonly schema: typeof SPATIAL_SCHEMA;
  readonly kind: K;
  readonly travel: T;
  readonly travelDigest: string;
  readonly obstacles: O;
  readonly obstacleDigest: string;
  readonly digest: string;
}
