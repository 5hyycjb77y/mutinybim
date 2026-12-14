// SPDX-License-Identifier: Apache-2.0
/**
 * Two straight-line linkages as planar chains, each with its exact float pose (the closed form) for
 * tests and toys: Watt's approximate straight line (M328) and the Peaucellier–Lipkin inversor (M332).
 * Lengths in mm, driver values in degrees. Both trace a vertical line x = ox through the declared
 * origin (ox, oy): the ruler is { at: [ox, oy], dir: [0, 1] } for both.
 *
 * Watt: two equal rockers of length a, pivoted at (ox − a, oy + c/2) and (ox + a, oy − c/2), joined by a
 * coupler of length c. At the driver's 0 both rockers lie horizontal and the coupler vertical, its
 * midpoint (the coupler's frame origin, the tracer) on (ox, oy). Driver: the left rocker's hinge.
 * `tiltDeg` mounts the whole linkage turned by that angle about (ox, oy), driver values unchanged: Watt's
 * curve leaves a straight line like θ⁵ either side of the middle, so squaring it to the ruler is best
 * at the middle and worst at the ends; a small tilt trades that for a curve that crosses the ruler,
 * the deviation swinging both ways over the stroke (e.g. a = c = 100, 0.62°: it crosses near ±25°).
 *
 * Peaucellier–Lipkin: fixed pivot O, crank pivot Q = O + (r, 0), crank r, long arms L (O–A, O–B), rhombus
 * side s (A–C, C–B, A–P, B–P). C runs on a circle through O, so P = O + (L² − s²)/|OC|² · (C − O), its
 * inverse, runs on the line x = Ox + (L² − s²)/(2r) exactly. O is placed so that line is x = ox. Driver: the
 * crank's hinge at Q, 0° with C on the far side of Q from O. The cell folds flat (A = B, the arms and
 * rhombus sides in line) where |OC| = L − s: 2r·cos(θ/2) = L − s. There the chain's Jacobian is singular.
 */
import type { P2, PlanarChain, Pose } from "./chain";

export interface Template { readonly chain: PlanarChain; readonly start: Readonly<Record<string, Pose>> }
const DEG = 180 / Math.PI;
const ang = (from: P2, to: P2) => Math.atan2(to[1] - from[1], to[0] - from[0]) * DEG;

export interface WattDims { readonly a: number; readonly c: number; readonly ox?: number; readonly oy?: number; readonly tiltDeg?: number }

/** Watt's linkage posed at driver θ (degrees), float closed form: B1, B2, the midpoint M and each link's pose. Null past assembly. */
export function wattPose(d: WattDims, deg: number) {
  const ox = d.ox ?? 0, oy = d.oy ?? 0, b = (d.tiltDeg ?? 0) / DEG, t = deg / DEG + b, cb = Math.cos(b), sb = Math.sin(b);
  const at = (u: number, v: number): P2 => [ox + cb * u - sb * v, oy + sb * u + cb * v];
  const O1 = at(-d.a, d.c / 2), O2 = at(d.a, -d.c / 2);
  const B1: P2 = [O1[0] + d.a * Math.cos(t), O1[1] + d.a * Math.sin(t)];
  const dx = O2[0] - B1[0], dy = O2[1] - B1[1], L = Math.hypot(dx, dy);
  const l = (d.c * d.c - d.a * d.a + L * L) / (2 * L), h2 = d.c * d.c - l * l;
  if (!(h2 >= 0)) return null;
  const h = Math.sqrt(h2), ex = dx / L, ey = dy / L;
  // The branch with B2 on the clockwise side of B1 → O2 (the coupler hanging down from B1 at 0°).
  const B2: P2 = [B1[0] + l * ex + h * ey, B1[1] + l * ey - h * ex];
  const M: P2 = [(B1[0] + B2[0]) / 2, (B1[1] + B2[1]) / 2];
  return { O1, O2, B1, B2, M, r1: deg, cp: ang(B2, B1) - 90, r2: ang(O2, B2) - 180 - (d.tiltDeg ?? 0) };
}

/** M328 Watt's linkage. The tracer is the coupler's origin: { link: "coupler", point: [0, 0] }. */
export function wattLinkage(d: WattDims, fromDeg = 0): Template {
  const p = wattPose(d, fromDeg);
  if (!p) throw new Error("Watt's linkage does not assemble at the start");
  const { O1, O2 } = p, b = (d.tiltDeg ?? 0) / DEG, cb = Math.cos(b), sb = Math.sin(b);
  // The rockers' own frames turn with the mount, so the driver still reads 0 with the rockers square to it.
  return {
    chain: {
      ground: "frame", driver: "left",
      links: [{ id: "frame" }, { id: "leftRocker" }, { id: "coupler" }, { id: "rightRocker" }],
      joints: [
        { id: "left", kind: "R", a: "frame", b: "leftRocker", at: { a: O1, b: [0, 0] } },
        { id: "top", kind: "R", a: "leftRocker", b: "coupler", at: { a: [d.a * cb, d.a * sb], b: [0, d.c / 2] } },
        { id: "bottom", kind: "R", a: "coupler", b: "rightRocker", at: { a: [0, -d.c / 2], b: [-d.a * cb, -d.a * sb] } },
        { id: "right", kind: "R", a: "frame", b: "rightRocker", at: { a: O2, b: [0, 0] } },
      ],
    },
    start: {
      leftRocker: { x: O1[0], y: O1[1], deg: p.r1 },
      coupler: { x: p.M[0], y: p.M[1], deg: p.cp },
      rightRocker: { x: O2[0], y: O2[1], deg: p.r2 },
    },
  };
}

export interface PeaucellierDims { readonly r: number; readonly L: number; readonly s: number; readonly ox?: number; readonly oy?: number }

/** The fixed pivot O and crank pivot Q that put the traced line on x = ox. */
export function peaucellierPivots(d: PeaucellierDims): { O: P2; Q: P2; lineX: number } {
  const ox = d.ox ?? 0, oy = d.oy ?? 0, k = (d.L * d.L - d.s * d.s) / (2 * d.r);
  return { O: [ox - k, oy], Q: [ox - k + d.r, oy], lineX: ox };
}

/** The crank angle (degrees, the smallest |θ|) where the cell folds flat: 2r·cos(θ/2) = L − s. Null if it never does. */
export function peaucellierSingularDeg(d: PeaucellierDims): number | null {
  const c = (d.L - d.s) / (2 * d.r);
  return c >= 0 && c <= 1 ? 2 * Math.acos(c) * DEG : null;
}

/** Peaucellier–Lipkin posed at crank θ (degrees), float closed form. Null where the cell does not assemble. */
export function peaucellierPose(d: PeaucellierDims, deg: number) {
  const { O, Q } = peaucellierPivots(d), t = deg / DEG;
  const C: P2 = [Q[0] + d.r * Math.cos(t), Q[1] + d.r * Math.sin(t)];
  const rho = Math.hypot(C[0] - O[0], C[1] - O[1]), ux = (C[0] - O[0]) / rho, uy = (C[1] - O[1]) / rho;
  const a1 = (d.L * d.L - d.s * d.s + rho * rho) / (2 * rho), h2 = d.L * d.L - a1 * a1;
  if (!(h2 >= 0) || !(rho > 0)) return null;
  const h = Math.sqrt(h2), op = (d.L * d.L - d.s * d.s) / rho;
  const A: P2 = [O[0] + a1 * ux - h * uy, O[1] + a1 * uy + h * ux];
  const B: P2 = [O[0] + a1 * ux + h * uy, O[1] + a1 * uy - h * ux];
  const P: P2 = [O[0] + op * ux, O[1] + op * uy];
  return { O, Q, C, A, B, P };
}

/** M332 Peaucellier–Lipkin. The tracer is the origin of the rhombus side A–P: { link: "sideAP", point: [0, 0] }. */
export function peaucellier(d: PeaucellierDims, fromDeg = 0): Template {
  const p = peaucellierPose(d, fromDeg);
  if (!p) throw new Error("the Peaucellier cell does not assemble at the start");
  const { O, Q, C, A, B, P } = p, L = d.L, s = d.s;
  const R = (id: string, a: string, b: string, pa: P2, pb: P2) => ({ id, kind: "R" as const, a, b, at: { a: pa, b: pb } });
  return {
    chain: {
      ground: "frame", driver: "crank",
      links: ["frame", "crankArm", "armA", "armB", "sideAC", "sideBC", "sideAP", "sideBP"].map((id) => ({ id })),
      joints: [
        R("crank", "frame", "crankArm", Q, [0, 0]),
        R("pivotA", "frame", "armA", O, [0, 0]),
        R("pivotB", "frame", "armB", O, [0, 0]),
        R("cA", "crankArm", "sideAC", [d.r, 0], [0, 0]),
        R("cB", "crankArm", "sideBC", [d.r, 0], [0, 0]),
        R("aC", "armA", "sideAC", [L, 0], [s, 0]),
        R("bC", "armB", "sideBC", [L, 0], [s, 0]),
        R("aP", "armA", "sideAP", [L, 0], [s, 0]),
        R("bP", "armB", "sideBP", [L, 0], [s, 0]),
        R("pen", "sideAP", "sideBP", [0, 0], [0, 0]),
      ],
    },
    start: {
      crankArm: { x: Q[0], y: Q[1], deg: ang(Q, C) },
      armA: { x: O[0], y: O[1], deg: ang(O, A) },
      armB: { x: O[0], y: O[1], deg: ang(O, B) },
      sideAC: { x: C[0], y: C[1], deg: ang(C, A) },
      sideBC: { x: C[0], y: C[1], deg: ang(C, B) },
      sideAP: { x: P[0], y: P[1], deg: ang(P, A) },
      sideBP: { x: P[0], y: P[1], deg: ang(P, B) },
    },
  };
}
