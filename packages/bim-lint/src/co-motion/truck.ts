/**
 * The departing truck as an envelope part on one prismatic joint (so it inherits the kernel's rounding terms), and
 * the fixed head over the opening. Scene frame = the door's own frame: x along the opening (0 at the west jamb
 * pivot), y into the bay (the leaves fold toward +y), z up from the floor. The truck faces -y and drives out.
 *
 * Every number carries a source tag:
 *   read             checked here against the source named in its note;
 *   READ-unverified  a public source is reported to give it, and nobody here has read that source yet;
 *   ASSUMED          chosen here, for the reason in its note.
 *
 * The design truck is a walk-in hazardous-materials truck: an SVI Trucks walk-in hazmat body on an International
 * commercial cab and chassis (Cummins L9, 380 hp; Allison EVS-3000). No fire pump or aerial device is listed. Read
 * 3 Dec 2026 on the delivery page of SVI's Canadian dealer (Safetek Emergency Vehicles):
 * https://firetrucks.ca/customer/winnipeg-fire-paramedic-service/ . Its overall length, overall height and
 * wheelbase are reported from SVI's published as-built spec sheet for the build (June 2021). That sheet sits behind
 * a bot check and has not been read here, so those figures stay READ-unverified. Inches convert at 25.4 mm.
 */
import { boxConvex, p3, type Convex } from "../geometry/convex";
import { boxPartDefinition, type BoxBody } from "./box-part";
import type { PartTypeDefinition } from "@permitzip/bim-kernel";

export type Tag = "READ-unverified" | "ASSUMED" | "read";
export interface Tagged {
  readonly value: number;
  readonly tag: Tag;
  readonly note: string;
}

/**
 * The design truck, as an envelope. Millimetres.
 *
 * The width over mirrors governs. At 2,896 mm the shallowest fold that clears it is fold_q 0.856 on the runner's
 * 0.001 grid (77.04 degrees): certified clear in the model, 1.7 mm to spare beyond the 150 mm clearance on each side;
 * real installation tolerances are not in it. The 1.7 mm is the grid rounding the exact minimum fold up (closed form;
 * the limiting step's certified margin is 1.679 mm, west fold against the mirrors, hull form). It is a margin in the
 * nominal model, not a physical tolerance: a 0.05 degree hold error (about 1.8 mm) or mirrors 2 mm wider than assumed
 * use it up, and a truck any wider than assumed needs a deeper fold. Nothing here says the door clears a real truck.
 */
export const DESIGN_TRUCK = {
  height: { value: 3912, tag: "READ-unverified", note: "overall height 12 ft 10 in (154.0 in = 3,911.6 mm), rounded up; reported from SVI's as-built spec sheet, not yet read here" },
  length: { value: 12649, tag: "READ-unverified", note: "overall length 41 ft 6 in (498.0 in = 12,649.2 mm), rounded down; reported from SVI's as-built spec sheet, not yet read here" },
  bodyWidth: { value: 2591, tag: "READ-unverified", note: "body width over the drip rails 102 in (2,590.8 mm), rounded up; reported as SVI's standard walk-in hazmat body width, not a figure published for this build" },
  mirrorSpan: { value: 2896, tag: "ASSUMED", note: "width over mirrors: none is published for this truck. 114 in (2,895.6 mm, rounded up), a width cap quoted for a different chassis, stands in. Measure the real truck: the fold, the lead and the close all follow from this number" },
  wheelbase: { value: 7874, tag: "READ-unverified", note: "wheelbase 310 in (7,874.0 mm), front axle to tandem centreline; reported from SVI's as-built spec sheet, not yet read here. Not used by this straight-run check" },
  mirrorFromFront: { value: 900, tag: "ASSUMED", note: "mirror arms start 900 mm behind the front bumper face; not published" },
  mirrorLength: { value: 400, tag: "ASSUMED", note: "mirror heads 400 mm long, front to back; not published" },
  mirrorBottom: { value: 1900, tag: "ASSUMED", note: "mirror heads from 1,900 mm above the floor; not published" },
  mirrorTop: { value: 2700, tag: "ASSUMED", note: "to 2,700 mm; below the roof, so they never meet the head; not published" },
} as const satisfies Record<string, Tagged>;

/** The departure as staged here. */
export const DISPATCH = {
  clearance: { value: 150, tag: "ASSUMED", note: "design clearance c, every side: lateral wander, sway, mirror flex; a knob, not a code value" },
  parkFront: { value: 2000, tag: "ASSUMED", note: "truck front face parked 2,000 mm inside the leaves' exterior face (they reach 1,067.5 mm into the bay)" },
  centreX: { value: 2133.5, tag: "ASSUMED", note: "truck centred on the opening (W / 2, W = 4,267 read)" },
  accel: { value: 1000, tag: "ASSUMED", note: "1.0 m/s² from rest" },
  vmax: { value: 2500, tag: "ASSUMED", note: "2.5 m/s (9 km/h) through the door" },
  headZ: { value: 4267, tag: "read", note: "head at the nominal 4,267 mm opening height (08 06 10 p355: 4267 x 4267, via fourfold-part.mjs PROXY)" },
  headDepth: { value: 500, tag: "ASSUMED", note: "head/track zone 500 mm deep above the opening" },
  headY: { value: -400, tag: "ASSUMED", note: "head from y -400 (exterior) to y 200 (bay side of the track)" },
  headY1: { value: 200, tag: "ASSUMED", note: "" },
  headOverhang: { value: 600, tag: "ASSUMED", note: "head runs 600 mm past each jamb" },
} as const satisfies Record<string, Tagged>;

export interface TruckEnvelope {
  readonly height: number;
  readonly length: number;
  readonly bodyWidth: number;
  readonly mirrorSpan: number;
  readonly mirrorFromFront: number;
  readonly mirrorLength: number;
  readonly mirrorBottom: number;
  readonly mirrorTop: number;
  /** Optional extra boxes riding on the truck (a roof feature for the red tests), in the truck's own frame: x from the centre line, y back from the front face, z up. */
  readonly extras?: ReadonlyArray<{ id: string; name: string; min: readonly [number, number, number]; max: readonly [number, number, number] }>;
}

export const DESIGN_TRUCK_ENVELOPE: TruckEnvelope = {
  height: DESIGN_TRUCK.height.value, length: DESIGN_TRUCK.length.value, bodyWidth: DESIGN_TRUCK.bodyWidth.value, mirrorSpan: DESIGN_TRUCK.mirrorSpan.value,
  mirrorFromFront: DESIGN_TRUCK.mirrorFromFront.value, mirrorLength: DESIGN_TRUCK.mirrorLength.value, mirrorBottom: DESIGN_TRUCK.mirrorBottom.value, mirrorTop: DESIGN_TRUCK.mirrorTop.value,
};

/** The truck as a part: `body` on a prismatic joint along -y (value = -slide), `mirrors` and any extras fixed to it. */
export function truckDefinition(env: TruckEnvelope, place: { centreX: number; frontY: number } = { centreX: DISPATCH.centreX.value, frontY: DISPATCH.parkFront.value }): PartTypeDefinition {
  const cx = place.centreX;
  const y0 = place.frontY;
  const bodies: BoxBody[] = [
    { id: "body", name: "Truck body", min: [cx - env.bodyWidth / 2, y0, 0], max: [cx + env.bodyWidth / 2, y0 + env.length, env.height] },
  ];
  if (env.mirrorSpan > 0) {
    bodies.push({ id: "mirrors", name: "Mirror heads", min: [cx - env.mirrorSpan / 2, y0 + env.mirrorFromFront, env.mirrorBottom], max: [cx + env.mirrorSpan / 2, y0 + env.mirrorFromFront + env.mirrorLength, env.mirrorTop] });
  }
  for (const e of env.extras ?? []) bodies.push({ id: e.id, name: e.name, min: [cx + e.min[0], y0 + e.min[1], e.min[2]], max: [cx + e.max[0], y0 + e.max[1], e.max[2]] });
  return boxPartDefinition({
    id: "co_motion_truck", name: "Design truck envelope", param: "slide", paramLabel: "Distance driven toward the exterior (mm)",
    bodies, driver: { kind: "prismatic", along: "y", scale: -1 },
    description: "Envelope only: body box plus mirror heads, every size tagged read, READ-unverified or ASSUMED, with its source (co-motion/truck.ts).",
  });
}

/** The head over the opening: a fixed box from `headZ` up, spanning the opening and past each jamb. */
export function headPieces(openingWidth: number, d: { z: number; depth: number; y0: number; y1: number; overhang: number } = {
  z: DISPATCH.headZ.value, depth: DISPATCH.headDepth.value, y0: DISPATCH.headY.value, y1: DISPATCH.headY1.value, overhang: DISPATCH.headOverhang.value,
}): Convex[] {
  return [boxConvex({ min: p3(-d.overhang, d.y0, d.z), max: p3(openingWidth + d.overhang, d.y1, d.z + d.depth) })];
}
