// SPDX-License-Identifier: Apache-2.0
/**
 * Planar chain templates for certifyChain. Each returns the chain and a start guess
 * that picks its assembly branch. Lengths are in whatever unit the caller uses
 * (metres in the tests); R values are degrees.
 */
import type { P2, PlanarChain, Pose } from "./chain";

export interface Template { readonly chain: PlanarChain; readonly start: Readonly<Record<string, Pose>> }
const DEG = 180 / Math.PI;

/**
 * One side of a four-fold door in plan (fold.ts's slider-crank). The jamb leaf (a)
 * turns about the jamb hinge by the driver; the second leaf (b) hangs from its free
 * edge, and a carriage at its far edge slides on the track y = e. Starts closed at 0°.
 */
export function fourFold(k: { a: number; b: number; e: number }): Template {
  const phi2 = Math.asin(k.e / k.b);
  return {
    chain: {
      ground: "frame",
      links: [{ id: "frame" }, { id: "jambLeaf" }, { id: "farLeaf" }, { id: "carriage" }],
      driver: "jamb",
      joints: [
        { id: "jamb", kind: "R", a: "frame", b: "jambLeaf", at: { a: [0, 0], b: [0, 0] } },
        { id: "fold", kind: "R", a: "jambLeaf", b: "farLeaf", at: { a: [k.a, 0], b: [0, 0] } },
        { id: "roller", kind: "R", a: "farLeaf", b: "carriage", at: { a: [k.b, 0], b: [0, 0] } },
        { id: "track", kind: "P", a: "frame", b: "carriage", line: { at: [0, k.e], dir: [1, 0] }, point: [0, 0] },
      ],
    },
    start: {
      jambLeaf: { x: 0, y: 0, deg: 0 },
      farLeaf: { x: k.a, y: 0, deg: phi2 * DEG },
      carriage: { x: k.a + k.b * Math.cos(phi2), y: k.e, deg: 0 },
    },
  };
}

/** Where a four-bar's coupler and rocker meet, on the side where the turn B → C → D is clockwise ("up" for a crank left of the rocker). */
export function fourBarPose(d: { ground: number; crank: number; coupler: number; rocker: number }, crankDeg: number) {
  const t = crankDeg / DEG, B: P2 = [d.crank * Math.cos(t), d.crank * Math.sin(t)], D: P2 = [d.ground, 0];
  const dx = D[0] - B[0], dy = D[1] - B[1], L = Math.hypot(dx, dy);
  const along = (d.coupler ** 2 - d.rocker ** 2 + L * L) / (2 * L), h = Math.sqrt(d.coupler ** 2 - along ** 2);
  const C: P2 = [B[0] + (along * dx - h * dy) / L, B[1] + (along * dy + h * dx) / L];
  return { B, C, D, couplerDeg: Math.atan2(C[1] - B[1], C[0] - B[0]) * DEG, rockerDeg: Math.atan2(C[1] - D[1], C[0] - D[0]) * DEG };
}

/**
 * A four-bar: ground pivots at (0,0) and (ground,0); the crank is driven. Each moving
 * link's frame sits at its first pivot with x towards its second.
 */
export function fourBar(d: { ground: number; crank: number; coupler: number; rocker: number }, fromDeg = 0): Template {
  const p = fourBarPose(d, fromDeg);
  return {
    chain: {
      ground: "ground",
      links: [{ id: "ground" }, { id: "crank" }, { id: "coupler" }, { id: "rocker" }],
      driver: "input",
      joints: [
        { id: "input", kind: "R", a: "ground", b: "crank", at: { a: [0, 0], b: [0, 0] } },
        { id: "crankPin", kind: "R", a: "crank", b: "coupler", at: { a: [d.crank, 0], b: [0, 0] } },
        { id: "rockerPin", kind: "R", a: "coupler", b: "rocker", at: { a: [d.coupler, 0], b: [d.rocker, 0] } },
        { id: "output", kind: "R", a: "rocker", b: "ground", at: { a: [0, 0], b: [d.ground, 0] } },
      ],
    },
    start: {
      crank: { x: 0, y: 0, deg: fromDeg },
      coupler: { x: p.B[0], y: p.B[1], deg: p.couplerDeg },
      rocker: { x: d.ground, y: 0, deg: p.rockerDeg },
    },
  };
}

/**
 * Counterbalanced roof access hatch (corpus M059), in section. The lid turns about the
 * curb hinge at the origin, closed along +x. A strut's body pivots on the curb at `body`;
 * its rod pins to the lid `pin` along the lid from the hinge. The driver is the strut's
 * length, pivot to pin. The lid's hold-open stop is `stopDeg`. Synthetic dimensions.
 */
export interface HatchDims { readonly lid: number; readonly thickness: number; readonly body: P2; readonly pin: number; readonly stopDeg: number }
export function roofHatch(h: HatchDims): Template {
  const strutDeg = Math.atan2(-h.body[1], h.pin - h.body[0]) * DEG;
  return {
    chain: {
      ground: "curb",
      links: [
        { id: "curb" },
        { id: "lid", corners: [[0, 0], [h.lid, 0], [h.lid, h.thickness], [0, h.thickness]] },
        { id: "strutBody" },
        { id: "strutRod" },
      ],
      driver: "strut",
      joints: [
        { id: "hinge", kind: "R", a: "curb", b: "lid", at: { a: [0, 0], b: [0, 0] }, stops: { max: h.stopDeg } },
        { id: "bodyPivot", kind: "R", a: "curb", b: "strutBody", at: { a: h.body, b: [0, 0] } },
        { id: "rodPin", kind: "R", a: "lid", b: "strutRod", at: { a: [h.pin, 0], b: [0, 0] } },
        { id: "strut", kind: "P", a: "strutBody", b: "strutRod", line: { at: [0, 0], dir: [1, 0] }, point: [0, 0] },
      ],
    },
    start: {
      lid: { x: 0, y: 0, deg: 0 },
      strutBody: { x: h.body[0], y: h.body[1], deg: strutDeg },
      strutRod: { x: h.pin, y: 0, deg: strutDeg },
    },
  };
}

/** Closed form for the hatch: the lid angle (degrees) at strut length L, on the opening branch. */
export function hatchLidDeg(h: HatchDims, L: number): number {
  const R0 = Math.hypot(h.body[0], h.body[1]), psi = Math.atan2(h.body[1], h.body[0]);
  return (psi + Math.acos((h.pin ** 2 + R0 ** 2 - L ** 2) / (2 * h.pin * R0))) * DEG;
}
export function hatchStrut(h: HatchDims, lidDeg: number): number {
  const t = lidDeg / DEG;
  return Math.hypot(h.pin * Math.cos(t) - h.body[0], h.pin * Math.sin(t) - h.body[1]);
}
