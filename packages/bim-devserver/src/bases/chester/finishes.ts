// SPDX-License-Identifier: Apache-2.0
/**
 * 519 Chester, stage 2 of 3: dressed for Realistic mode and walk mode (#882). Runs on stage 1.
 * - Exterior walls: siding outside, warm paint inside. The outer chain is drawn clockwise, so outside is each wall's
 *   left; it is said outright because the viewer's own side guess can pick the wrong face.
 * - Partitions: the painted gypsum layer set. Ceilings: flat drywall at 8 ft in every room.
 * - Roof: shingle on top, a painted soffit below (stored; the viewer draws one material today).
 * - Views: a walkthrough per main room, corner views for the narrow rooms, and five hero views.
 *
 * Not here on purpose: a floor finish per room. The kit has nowhere to keep one (#904), and thin finish slabs give
 * false exterior heat-loss findings and extra floor area.
 * Materials are registered stand-ins (no model-local materials yet, #904): cedar slats for painted rough-sawn ply,
 * warm plaster for paint.
 */
import { defineScript, units, building, rendering } from "@permitzip/bim-script";

const ft = units.ft;
const mmPt = (p: { readonly x: number; readonly y: number }) => ({ x: units.mm(p.x), y: units.mm(p.y) });

const H = ft(8);
const SIDING = "architecture.cedar_siding";
const GYPSUM = "architecture.gypsum_partition";
const WALL_PAINT = "architecture.plaster_warm";
const SHINGLE = "architecture.asphalt_shingle";
const SOFFIT = "architecture.stucco_white";
const PARTITION_SET = "architecture.int_partition_gypsum";
const EYE_FT = 1.68 / 0.3048;

/** One walkthrough per main room: [room name, look heading in degrees CCW from east]. */
const WALKS: readonly (readonly [string, number])[] = [
  ["Living / dining", 270],
  ["Family / kitchen", 0],
  ["Entry / hall", 90],
  ["Primary bedroom", 180],
  ["Bedroom", 270],
  ["Bath", 90],
  ["Ensuite", 90],
  ["Laundry", 180],
  ["Garage", 270],
];

/** A walkthrough stands at the room's centre; in the narrow rooms these corner views frame the room instead. */
const CORNERS: readonly (readonly [string, readonly [number, number], readonly [number, number]])[] = [
  ["Entry / hall", [21.0, 25.3], [25.0, 35.5]],
  ["Family / kitchen", [22.0, 37.0], [40.0, 52.0]],
  ["Bath", [20.6, 34.4], [15.0, 42.0]],
  ["Ensuite", [20.6, 48.5], [15.0, 54.3]],
  ["Laundry", [19.3, 26.6], [11.5, 22.0]],
];

const HEROES: readonly { name: string; eye: [number, number, number]; target: [number, number, number]; fovDeg: number; lightingPreset: string }[] = [
  { name: "Hero - Front (south-east)", eye: [70, -22, 6], target: [28, 26, 6], fovDeg: 45, lightingPreset: "afternoon" },
  { name: "Hero - Backyard (north-east)", eye: [68, 88, 7], target: [28, 40, 5], fovDeg: 45, lightingPreset: "morning" },
  { name: "Hero - Family room to the stove", eye: [23, 53, 5], target: [33, 38, 3], fovDeg: 60, lightingPreset: "afternoon" },
  { name: "Hero - Kitchen U", eye: [30, 46, 5.3], target: [43, 51, 3.5], fovDeg: 60, lightingPreset: "morning" },
  { name: "Hero - Living bay", eye: [44, 40, 5.3], target: [37, 21, 3.5], fovDeg: 60, lightingPreset: "afternoon" },
];

type WithValues = { readonly id: string; readonly values?: Readonly<Record<string, unknown>> };
type SpaceLike = { readonly id: string; readonly name: string; readonly bounds?: { readonly outline?: readonly { x: number; y: number }[] } };

export default defineScript({
  kind: "layout",
  reads: { levels: true, kinds: ["wall", "space", "architecture.roof", "opening"] },
  parameters: {},
  run(ctx) {
    ctx.label("519 Chester: finishes, ceilings and saved views for Realistic and walk");
    const level = "Level 1";

    const walls = ctx.model.ofKind("wall") as unknown as readonly WithValues[];
    const exterior = walls.filter((w) => w.values?.["material.id"] === SIDING).map((w) => w.id);
    const partitions = walls.filter((w) => w.values?.["material.id"] === GYPSUM).map((w) => w.id);
    rendering.setFaceMaterials(ctx, exterior, { exterior: SIDING, interior: WALL_PAINT, exteriorSide: "left" });
    rendering.setLayerSet(ctx, partitions, PARTITION_SET);

    const roofs = (ctx.model.ofKind("architecture.roof") as unknown as readonly WithValues[]).map((r) => r.id);
    if (roofs.length > 0) rendering.setFaceMaterials(ctx, roofs, { top: SHINGLE, bottom: SOFFIT });

    const ceilings: string[] = [];
    for (const s of ctx.model.ofKind("space") as unknown as readonly SpaceLike[]) {
      const outline = s.bounds?.outline ?? [];
      if (outline.length < 3) continue;
      ceilings.push(building.ceiling(ctx, { level, outline: outline.map(mmPt), height: H, space: s.id, form: "flat", material: GYPSUM }));
    }

    const views: string[] = [];
    for (const [room, look] of WALKS) {
      views.push(rendering.walkthroughPreset(ctx, { roomName: room, name: `Walk - ${room}`, lookDirectionDeg: look, lightingPreset: "afternoon" }));
    }
    for (const [room, [ex, ey], [tx, ty]] of CORNERS) {
      views.push(rendering.realisticView(ctx, { name: `Room - ${room}`, eye: [ft(ex), ft(ey), ft(EYE_FT)], target: [ft(tx), ft(ty), ft(EYE_FT - 0.6)], fovDeg: 75, level }));
    }
    for (const h of HEROES) {
      views.push(rendering.realisticView(ctx, {
        name: h.name, eye: [ft(h.eye[0]), ft(h.eye[1]), ft(h.eye[2])], target: [ft(h.target[0]), ft(h.target[1]), ft(h.target[2])], fovDeg: h.fovDeg, lightingPreset: h.lightingPreset,
      }));
    }

    ctx.report("Dressed", { exteriorWalls: exterior.length, partitions: partitions.length, roofs: roofs.length, ceilings: ceilings.length, views: views.length });
  },
});
