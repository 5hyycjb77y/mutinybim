/**
 * The departure scene: Station 9's proxy door (or any door part with `fold_q`), the design truck's envelope on its prismatic
 * joint, and the fixed head. Plus the projected aperture of the proxy door in closed form (fourfold-part.mjs
 * `projected_area_m2`, read): a projected aperture, not a flow area.
 */
import type { ParamValue, PartTypeDefinition } from "@permitzip/bim-kernel";
import type { CoMotionScene } from "./certificate";
import { DISPATCH, DESIGN_TRUCK_ENVELOPE, headPieces, truckDefinition, type TruckEnvelope } from "./truck";
import type { Staging } from "./search";

export interface ProxyValues {
  readonly opening_width: number;
  readonly leaf_height: number;
  readonly leaf_thickness: number;
  readonly seal_gap: number;
  readonly fold_limit: number;
}

/** Projected clear area (m²) at fold_q, the proxy's closed form. */
export function proxyAreaM2(v: ProxyValues): (q: number) => number {
  return (q: number) => {
    const th = (v.fold_limit * q * Math.PI) / 180;
    const clear = Math.max(0, (v.opening_width - v.seal_gap) * (1 - Math.cos(th)) - 2 * v.leaf_thickness * Math.sin(th));
    return (v.leaf_height * clear) / 1e6;
  };
}

/** Projected clear width (mm) at fold_q (vehicle passage between the leaves, at the track). */
export function proxyClearWidth(v: ProxyValues, q: number): number {
  const th = (v.fold_limit * q * Math.PI) / 180;
  return Math.max(0, (v.opening_width - v.seal_gap) * (1 - Math.cos(th)) - 2 * v.leaf_thickness * Math.sin(th));
}

export interface DepartureOptions {
  readonly door: PartTypeDefinition;
  readonly doorValues?: Readonly<Record<string, ParamValue>>;
  readonly openingWidth?: number;
  readonly envelope?: TruckEnvelope;
  readonly clearanceMm?: number;
  readonly frontY?: number;
  readonly centreX?: number;
  readonly head?: boolean;
}

export function departureScene(o: DepartureOptions): CoMotionScene {
  const W = o.openingWidth ?? 4267;
  return {
    door: { label: "door", def: o.door, values: o.doorValues ?? {}, param: "fold_q" },
    truck: { label: "truck", def: truckDefinition(o.envelope ?? DESIGN_TRUCK_ENVELOPE, { centreX: o.centreX ?? W / 2, frontY: o.frontY ?? DISPATCH.parkFront.value }), values: {}, param: "slide" },
    fixed: o.head === false ? [] : [{ id: "head", name: "Head over the opening", pieces: headPieces(W) }],
    clearanceMm: o.clearanceMm ?? DISPATCH.clearance.value,
  };
}

/** The staging for a departure: ASSUMED truck motion, the clock step, and the slide at which the truck is past everything. */
export function departureStaging(areaM2: (q: number) => number, o: { dt?: number; envelope?: TruckEnvelope; frontY?: number; clearanceMm?: number } = {}): Staging {
  const env = o.envelope ?? DESIGN_TRUCK_ENVELOPE;
  const frontY = o.frontY ?? DISPATCH.parkFront.value;
  const c = o.clearanceMm ?? DISPATCH.clearance.value;
  // Rear face passes the head's exterior face (y = headY) by the clearance, plus a metre.
  const exitSlideMm = frontY + env.length - DISPATCH.headY.value + c + 1000;
  return { accelMmS2: DISPATCH.accel.value, vmaxMmS: DISPATCH.vmax.value, dt: o.dt ?? 0.05, exitSlideMm, areaM2 };
}
