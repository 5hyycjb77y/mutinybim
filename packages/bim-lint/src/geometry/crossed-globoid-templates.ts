// SPDX-License-Identifier: Apache-2.0
/**
 * Declared templates for the globoidal indexer with roller hand-over (crossed-globoid.ts): corpus M271, and toy № 69
 * "The Indexer", an 8-station rotary table. Lengths mm, angles degrees (play and tolerances in arcmin).
 *
 * The rib is cut for rollers of the design radius with a declared play: its half-thickness at the pitch circle is
 *   β = p/2 − asin(ρ/L) − play/2,
 * so two design rollers straddle a crossing with `play` of free turn between them. The face's half-length F/2 sets the
 * flanks' reach: a flank is on the cam over pitch angles −90° ± asin(F/(2L)), so a side hands over cleanly when that
 * span, 2·asin(F/(2L)), exceeds one pitch, and the hand-over overlap (in g) is the excess. F = 2L·sin(p/2) is the edge:
 * the leaving and entering flanks meet the face's ends at the same instant.
 * Declared geometry computed with trig uses spatial-schema.ts's portable functions, so the bytes match on every engine.
 */
import type { GloboidRequirement, GloboidSpec } from "./crossed-globoid";
import { portableAtan2Deg, portableSinDeg } from "./spatial-schema";

export interface Indexer {
  /** Rollers (stations), 8 to 24. */
  readonly rollers: number;
  /** The rollers' pitch radius on the turret, mm. */
  readonly arm: number;
  /** The design roller radius the rib is cut for, mm. */
  readonly roller: number;
  /** The rib's play between two design rollers, arcmin. */
  readonly play: number;
  /** The cam's face (the rib's length along the cam's axis), mm. */
  readonly face: number;
  readonly law: "cycloidal" | "modified-sine";
  /** The index's share of each input turn, degrees (the index runs from 60° to 60° + this, so input 0 is in a dwell). */
  readonly index: number;
  /** One roller fitted oversized (or undersized): its index and radius, mm. */
  readonly odd?: { readonly roller: number; readonly radius: number };
  /** Input turns to prove (N turns = one turret revolution). */
  readonly turns: number;
  /** The index row's tolerance and the dwell lock band, arcmin. */
  readonly indexArcmin: number;
  readonly lockArcmin: number;
}
export const INDEXER_BASE: Indexer = { rollers: 8, arm: 60, roller: 10, play: 0.5, face: 52, law: "modified-sine", index: 120, turns: 8, indexArcmin: 1, lockArcmin: 1 };
/** The face at the edge: the span 2·asin(F/(2L)) exactly one pitch. */
export const indexerEdgeFace = (rollers: number, arm: number) => 2 * arm * portableSinDeg(180 / rollers);
export const INDEXER_PRESETS: Readonly<Record<"healthy" | "short-rib" | "oversized" | "edge", Partial<Indexer>>> = {
  healthy: {},
  // A span of 2·asin(20/60) = 38.9°, under one pitch: each side has a 6° gap with no flank.
  "short-rib": { face: 40 },
  // Roller 5 fitted 0.2 mm oversize: δ grows 0.19°, more than the play leaves; it jams as it enters, in turn 2.
  oversized: { odd: { roller: 5, radius: 10.2 } },
  edge: { face: indexerEdgeFace(8, 60) },
};
/** The rib's half-thickness for a design roller and a play, degrees. */
export function indexerRib(d: Pick<Indexer, "rollers" | "arm" | "roller" | "play">): number {
  const delta = portableAtan2Deg(d.roller, Math.sqrt(d.arm * d.arm - d.roller * d.roller));
  return 180 / d.rollers - delta - d.play / 120;
}
export function indexer(d: Indexer): GloboidSpec {
  const radii = Array.from({ length: d.rollers }, (_, j) => (d.odd && d.odd.roller === j ? d.odd.radius : d.roller));
  const to = 360 * d.turns, stroke = { from: 0, to };
  const requirements: GloboidRequirement[] = [
    { id: "held", kind: "held", stroke },
    { id: "index", kind: "index", arcmin: d.indexArcmin, stroke },
    { id: "lock", kind: "lock", arcmin: d.lockArcmin, stroke },
  ];
  // Crossing 0 at the throat's bottom at input 0: rollers 7 and 0 straddle it, a dwell.
  return { rollers: d.rollers, arm: d.arm, radii, rib: indexerRib(d), face: d.face, phase: -90, law: d.law, index: { from: 60, to: 60 + d.index }, from: 0, to, requirements };
}
