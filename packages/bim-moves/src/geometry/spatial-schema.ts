// SPDX-License-Identifier: Apache-2.0
/**
 * The spatial witness envelope: one schema, `mutiny.spatial/2`, for every 3D tier of Moves and the planar readings,
 * told apart by `kind`. Chain and moves-answer witnesses are not spatial and are untouched.
 *
 *   schema          "mutiny.spatial/2". The checkers import nothing from here: each keeps the literal string.
 *   kind            "lift" (tier W, lift.ts), "crossed" (tier M, crossed.ts), "carried" (tier K, carried.ts),
 *                   "reading" (the S/E planar readings, readings.ts). A checker refuses another kind ("kind").
 *   travel          the kinematic proof alone, with the reference pose that names the branch and an optional stored
 *                   preconditioner Y per segment (any float Y is sound: a strict Krawczyk test refuses a bad one).
 *   obstacles       the claims made against the travel: bodies or pieces, obstacles or walls, the claims per cell or
 *                   segment, verdict, stop. For a reading, the requirement rows (a reading declares no obstacles).
 *   travelDigest, obstacleDigest, digest, storedDigest: below.
 *
 * Digests: one rule, so every engine writes the same digests for the same question and answer (14 Dec 2026).
 *   Every value in a witness is one of two sorts.
 *     declared  the question and its answer: what was declared (a chain, an axis, a stroke, a wall, a requirement),
 *               the travel's state, certifiedTo and halt reason, the verdict, the stop reason, the verified and clear
 *               ranges, each row's status and verified range, which pair a contact is between. Copied from the
 *               question, or got from it by + − × ÷ (IEEE 754 rounds those alike on every engine) and the answer.
 *     stored    the proof as laid out and everything computed through Math.sin, cos, atan2 and the like, which
 *               ECMA-262 leaves to the engine (they differ by an ulp between V8 builds): segments and cells with their
 *               enclosures, float poses, separating axes, preconditioners, frames, rates, a row's pieces, a
 *               contact's cell and point, and free text (halt and stop details) that may quote such numbers. An
 *               engine whose trig differs may lay the proof out differently (a cell split one level deeper) and
 *               still give the same answer. Written once by the solver and never recomputed by anyone.
 *   travelDigest    sha256 of the travel's declared view: the travel with its stored paths left out.
 *   obstacleDigest  sha256 of the obstacle part's declared view, the same way.
 *   digest          sha256 of the envelope without travel, obstacles and the two seals: schema, kind, both part
 *                   digests and the tier's declared extras (assumes, arithmetic). The witness's name for the
 *                   question and its answer; the same on every engine that reaches that answer.
 *   storedDigest    sha256 of the whole envelope as written (without digest and storedDigest): every stored number,
 *                   hashed exactly as written. It seals the bytes; two engines may write different proofs of the same
 *                   answer, and both are proofs, so it is never a cache key.
 *   Each checker keeps its own copy of the stored-path table and re-derives all four from the witness as written. It
 *   never hashes a number it computed: it re-derives its enclosures in its own arithmetic and tests them against
 *   the stored ones (containment), and decides clearance and contact from its own.
 *   Why not canonicalise floats (round them to a grid) before hashing? Rounding is a step function: two engines'
 *   values an ulp apart still land either side of a grid line now and then, so it cannot promise equal digests;
 *   and a digest over rounded numbers no longer binds the bytes the checker reads (an edit below the grid passes).
 *   Leaving stored values out of the declared digests, and sealing them as written, has neither fault. Two engines
 *   still write different declared digests when their answers differ (a clear prefix ending one cell apart at a
 *   resolution edge): then the answers differ, and so should the names.
 *   Declared geometry a template computes with trig (an axis at β, a column at −30°) uses the portable functions
 *   below, so the declared bytes are the same on every engine too.
 * Digests are written `sha256:<hex>`; canonical JSON sorts keys and drops undefined. Path tables write array
 * indices as `[]`.
 *
 * Legacy, accepted and reported as "legacy schema":
 *   `mutiny.spatial/1` (round 14, 14 Dec 2026): travelDigest, obstacleDigest and digest over every number as
 *            written, engine trig included; no storedDigest. Checked as written then. A reading had no envelope.
 *   crossed  `mutiny.witness.spatial/1` with no `digest` (written before round 14).
 *   lift     `mutiny.spatial/1` with no `obstacleDigest` (written before round 14).
 */
export const SPATIAL_SCHEMA = "mutiny.spatial/2" as const;
/** Older schema strings a checker still reads, for witnesses already written. */
export const LEGACY_SPATIAL_SCHEMAS = ["mutiny.spatial/1", "mutiny.witness.spatial/1"] as const;
export type SpatialKind = "lift" | "crossed" | "carried" | "reading" | "tier-pave" | "pave-nd" | "spatial-loop";

export interface SpatialEnvelope<K extends SpatialKind = SpatialKind, T = unknown, O = unknown> {
  readonly schema: typeof SPATIAL_SCHEMA;
  readonly kind: K;
  readonly travel: T;
  readonly travelDigest: string;
  readonly obstacles: O;
  readonly obstacleDigest: string;
  readonly storedDigest: string;
  readonly digest: string;
}

// --- portable trig, for declared geometry ------------------------------------------------------------------------
// From + − × ÷ alone, so every engine gets the same bytes. Within a few ulps of the true value; exact at multiples
// of 90°. Templates use these for the geometry they declare; solvers and checkers keep their own interval trig.
const PI = 3.141592653589793;
/** [sin, cos] of an angle in degrees. */
export function portableSinCosDeg(deg: number): [number, number] {
  if (!Number.isFinite(deg)) return [NaN, NaN];
  let x = deg % 360;
  if (x < 0) x += 360;
  const q = Math.round(x / 90), r = (x - 90 * q) * (PI / 180), r2 = r * r;
  let s = 1, c = 1;
  for (let k = 9; k >= 1; k--) s = 1 - (r2 / ((2 * k) * (2 * k + 1))) * s;
  for (let k = 9; k >= 1; k--) c = 1 - (r2 / ((2 * k - 1) * (2 * k))) * c;
  s *= r;
  switch (q % 4) {
    case 0: return [s, c];
    case 1: return [c, -s];
    case 2: return [-s, -c];
    default: return [-c, s];
  }
}
export const portableSinDeg = (deg: number) => portableSinCosDeg(deg)[0];
export const portableCosDeg = (deg: number) => portableSinCosDeg(deg)[1];
/** atan in radians. */
export function portableAtan(x: number): number {
  if (Number.isNaN(x)) return NaN;
  if (x < 0) return -portableAtan(-x);
  if (x > 1) return PI / 2 - portableAtan(1 / x);
  const S3 = 1.7320508075688772;
  let off = 0;
  if (x > 0.2679491924311227) { x = (x * S3 - 1) / (x + S3); off = PI / 6; }
  const x2 = x * x;
  let sum = 0;
  for (let k = 15; k >= 0; k--) sum = 1 / (2 * k + 1) - x2 * sum;
  return off + x * sum;
}
/** atan2 in degrees. */
export function portableAtan2Deg(y: number, x: number): number {
  if (x > 0) return (portableAtan(y / x) * 180) / PI;
  if (x < 0) return (portableAtan(y / x) * 180) / PI + (y >= 0 ? 180 : -180);
  return y > 0 ? 90 : y < 0 ? -90 : 0;
}
