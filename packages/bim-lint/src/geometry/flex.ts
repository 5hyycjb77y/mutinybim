// SPDX-License-Identifier: Apache-2.0
/**
 * FLEX parts as outer envelopes (Moves workshop: flex-bounding-envelopes.md).
 *
 * A fabric curtain, a coiled shade or a belt span has no shape we can certify, so we never
 * solve one. Each flexible part is replaced, per certified chain segment, by a convex region
 * built from declared limits that holds every shape the part can take while they hold:
 *
 *  - BAND (a span between two anchors): every point lies within `dev` of the chord, and the
 *    chord lies in the hull of the anchor boxes, so hull(A ∪ B) grown by dev + thick/2 holds it.
 *  - COIL (a roll on a drum): cross-section area is conserved, so the roll fits in a disc of
 *    R = √(coreR² + L·t(1+g)/π) + t(1+g) about the axis (one layer added for the leading
 *    edge). L is the wound length: `woundMax`, or less where a joint says how much is out.
 *
 * Discs are written as circumscribed octagons. Every step is in outward-rounded intervals.
 * An envelope can clear (it is graded "outer") but never witnesses a contact.
 */
import { add, mul, pt, sqrtI, sub, cosI, sinI, type I } from "./interval";

type P2 = readonly [number, number];
/** A declared limit: a finite non-negative value, its unit and where it comes from. */
export interface FlexLimit { readonly value: number; readonly unit: "mm" | "ratio"; readonly source: string }
interface FlexBase {
  readonly id: string;
  /** The part's extent across the chain's plane (plane w, mm). */
  readonly w: readonly [number, number];
  /** Obstacles the part is carried by and may touch (its drum, its head box). Listed on the answer. */
  readonly carriedBy?: readonly string[];
}
export interface FlexBand extends FlexBase {
  readonly template: "BAND";
  readonly a: { readonly link: string; readonly at: P2 };
  readonly b: { readonly link: string; readonly at: P2 };
  readonly limits: { readonly dev?: FlexLimit; readonly thick?: FlexLimit };
}
export interface FlexCoil extends FlexBase {
  readonly template: "COIL";
  readonly axis: { readonly link: string; readonly at: P2 };
  readonly limits: { readonly coreR?: FlexLimit; readonly thick?: FlexLimit; readonly loose?: FlexLimit; readonly woundMax?: FlexLimit };
  /** Wound length = base + ratio · value(joint), capped by woundMax: what a slide pays out. */
  readonly wound?: { readonly joint: string; readonly base: number; readonly ratio: number };
}
export type FlexPart = FlexBand | FlexCoil;

export const FLEX_REQUIRED: Record<FlexPart["template"], readonly string[]> = {
  BAND: ["dev", "thick"],
  COIL: ["coreR", "thick", "loose", "woundMax"],
};

/** The first missing or invalid limit, as a reason; null when every required limit is good. */
export function flexLimitProblem(part: FlexPart): string | null {
  const limits = part.limits as Record<string, FlexLimit | undefined>;
  for (const key of FLEX_REQUIRED[part.template]) {
    const l = limits[key];
    if (!l || typeof l.source !== "string" || !l.source.trim()) return `flex-limit-undeclared:${key}`;
    if (!Number.isFinite(l.value) || l.value < 0) return `flex-limit-invalid:${key}`;
  }
  if (!(limits.thick!.value > 0)) return "flex-limit-invalid:thick";
  if (part.w.length !== 2 || !part.w.every(Number.isFinite) || !(part.w[1] > part.w[0])) return "flex-limit-invalid:w";
  return null;
}

/** A pose enclosure in radians, as the chain segments give (after conversion). */
export interface PoseBox { readonly x: I; readonly y: I; readonly phi: I }
const pointBox = (pose: PoseBox | null, at: P2): [I, I] => {
  if (!pose) return [pt(at[0]), pt(at[1])]; // the ground link: a fixed point
  const c = cosI(pose.phi), s = sinI(pose.phi);
  return [add(pose.x, sub(mul(c, pt(at[0])), mul(s, pt(at[1])))), add(pose.y, add(mul(s, pt(at[0])), mul(c, pt(at[1]))))];
};
const ONE_OVER_PI: I = [0.31830988618379064, 0.3183098861837907];
const OCT = 1 / Math.cos(Math.PI / 8) * (1 + 1e-12);

/** Octagons of radius r (upper bound) about each corner of a point box. */
function grown([x, y]: [I, I], r: number): [number, number][] {
  const out: [number, number][] = [], R = r * OCT + 1e-9 * Math.max(1, r);
  for (const cx of x) for (const cy of y) for (let k = 0; k < 8; k++) {
    const a = (k + 0.5) * Math.PI / 4;
    out.push([cx + R * Math.cos(a) + Math.sign(Math.cos(a)) * 1e-9 * Math.max(1, Math.abs(cx)), cy + R * Math.sin(a) + Math.sign(Math.sin(a)) * 1e-9 * Math.max(1, Math.abs(cy))]);
  }
  return out;
}
/** Convex hull, counter-clockwise (monotone chain). */
export function hull2(points: readonly [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: readonly number[], a: readonly number[], b: readonly number[]) => (a[0]! - o[0]!) * (b[1]! - o[1]!) - (a[1]! - o[1]!) * (b[0]! - o[0]!);
  const half = (pts: [number, number][]) => {
    const h: [number, number][] = [];
    for (const q of pts) { while (h.length >= 2 && cross(h[h.length - 2]!, h[h.length - 1]!, q) <= 0) h.pop(); h.push(q); }
    h.pop(); return h;
  };
  return [...half(p), ...half([...p].reverse())];
}

/** The coil's outer radius for a wound-length interval. */
export function coilRadius(part: FlexCoil, wound: I): number {
  const { coreR, thick, loose } = part.limits;
  const layer = mul(pt(thick!.value), add(pt(1), pt(loose!.value)));
  const L: I = [0, Math.min(Math.max(0, wound[1]), part.limits.woundMax!.value)];
  return add(sqrtI(add(mul(pt(coreR!.value), pt(coreR!.value)), mul(mul(L, layer), ONE_OVER_PI))), layer)[1];
}

/** The envelope's outline in plane (u, v) over one segment. `joints` gives joint value enclosures. */
export function flexOutline(part: FlexPart, poseOf: (link: string) => PoseBox | null, joints: Readonly<Record<string, I>>): [number, number][] {
  if (part.template === "BAND") {
    const r = part.limits.dev!.value + part.limits.thick!.value / 2;
    return hull2([...grown(pointBox(poseOf(part.a.link), part.a.at), r), ...grown(pointBox(poseOf(part.b.link), part.b.at), r)]);
  }
  const wv = part.wound ? joints[part.wound.joint] : undefined;
  const wound: I = part.wound && wv ? add(pt(part.wound.base), mul(pt(part.wound.ratio), wv)) : [0, part.limits.woundMax!.value];
  return hull2(grown(pointBox(poseOf(part.axis.link), part.axis.at), coilRadius(part, wound)));
}

/** Declared limits as plain statements, for the answer's assumes list (D1). */
export function flexAssumptions(part: FlexPart): { id: string; statement: string; source: string }[] {
  const limits = part.limits as Record<string, FlexLimit | undefined>;
  const rows = FLEX_REQUIRED[part.template].map((key) => {
    const l = limits[key]!;
    return { id: `flex:${part.id}:${key}`, statement: `${part.id} (${part.template}) ${key} ≤ ${l.value}${l.unit === "mm" ? " mm" : ""}.`, source: l.source };
  });
  for (const o of part.carriedBy ?? []) rows.push({ id: `flex:${part.id}:carried-by:${o}`, statement: `${part.id} is carried by ${o}; touching it is expected and not checked.`, source: "declared on the move" });
  return rows;
}
