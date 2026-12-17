// SPDX-License-Identifier: Apache-2.0
/**
 * Self-contact in a planar chain: where one moving link sits as seen from another.
 *
 * A certified segment (geometry/chain.ts) gives each link an independent pose enclosure. To test
 * two moving links against each other, hold link a at a fixed pose a0 (the pose its part is drawn
 * at) and carry b there by the same rigid motion that takes a's pose to a0:
 *
 *   rel = a0 ∘ (pose a)⁻¹ ∘ (pose b):  x, y = a0 + R(φa0) · R(−φa) (pb − pa),  φ = φa0 + φb − φa
 *
 * Evaluated in outward-rounded intervals over the enclosures, it holds every admissible relative
 * pose. a's solid is then exact (no pose slop at all), and only b carries the enclosure's width.
 * Pure: no kernel imports, so a Play! page can bundle it.
 */
import type { ChainSegment, Pose } from "./chain";
import { DEG_TO_RAD, add, cosI, mul, pt, sinI, sub, type I } from "./interval";

/** A pose enclosure in plane units and radians. */
export interface PoseI { readonly x: I; readonly y: I; readonly phi: I }

/** A link's pose enclosure in a segment, φ in radians; null when the segment lacks the link. */
export function linkPoseI(seg: ChainSegment, linkId: string): PoseI | null {
  const p = seg.poses[linkId];
  return p ? { x: p.x, y: p.y, phi: mul(p.deg, DEG_TO_RAD) } : null;
}

/** b's pose in the frame where a sits at a0 (plane units, degrees), over a segment. */
export function relativePose(seg: ChainSegment, a: string, b: string, a0: Pose): PoseI | null {
  const pa = linkPoseI(seg, a), pb = linkPoseI(seg, b);
  if (!pa || !pb) return null;
  const ca = cosI(pa.phi), sa = sinI(pa.phi), dx = sub(pb.x, pa.x), dy = sub(pb.y, pa.y);
  const rx = add(mul(ca, dx), mul(sa, dy)), ry = sub(mul(ca, dy), mul(sa, dx));
  const f0 = mul(pt(a0.deg), DEG_TO_RAD), c0 = cosI(f0), s0 = sinI(f0);
  return {
    x: add(pt(a0.x), sub(mul(c0, rx), mul(s0, ry))),
    y: add(pt(a0.y), add(mul(s0, rx), mul(c0, ry))),
    phi: add(f0, sub(pb.phi, pa.phi)),
  };
}

/**
 * The most any point within `reach` of a link's frame origin can sit from where the enclosure's
 * mid pose puts it: half the position width plus half the angle width times the reach.
 */
export function poseSpreadMm(pose: PoseI, reach: number): number {
  const e = 1e-9 * Math.max(1, reach);
  return Math.hypot((pose.x[1] - pose.x[0]) / 2, (pose.y[1] - pose.y[0]) / 2) + ((pose.phi[1] - pose.phi[0]) / 2) * (reach + e) + e;
}
