// SPDX-License-Identifier: Apache-2.0
/**
 * 519 Chester, stage 3 of 3: the furniture as it stands in the owner's photos, and the kitchen U, each piece with the
 * clearance a designer holds (leg room, chair pull-out, oven and fridge doors, the wood stove's keep-out), then the
 * clash report. Runs on stage 1. Kitchen sizes are standard-size guesses until measured. Coordinates in feet, same
 * frame (+y north). A part's front faces +x at rotation 0.
 */
import { defineScript, units, parts, equipment, checks } from "@permitzip/bim-script";

const ft = units.ft;
const inch = units.in;
const at = (x: number, y: number) => ({ x: ft(x), y: ft(y) });

type Zone = { id: string; name: string; face: "front" | "back" | "left" | "right"; depthIn: number };
type Extra = { L: number; W: number; H: number; x?: number; y?: number; base?: number };
type Piece = { typeId: string; name: string; type: string; L: number; W: number; H: number; zones?: Zone[]; extra?: Extra[] };

const PIECES: Piece[] = [
  { typeId: "chester.sofa.84", name: "Sofa", type: "84 in, green velvet", L: 36, W: 84, H: 32,
    zones: [{ id: "legroom", name: "Leg room", face: "front", depthIn: 18 }] },
  { typeId: "chester.side.20", name: "Side table", type: "Nesting, 20 in", L: 20, W: 20, H: 24 },
  { typeId: "chester.coffee.48", name: "Coffee table", type: "48 x 24 in, turned legs", L: 24, W: 48, H: 17 },
  { typeId: "chester.tubchair", name: "Tub chair", type: "30 in, brown", L: 30, W: 30, H: 30,
    zones: [{ id: "legroom", name: "Leg room", face: "front", depthIn: 18 }] },
  { typeId: "chester.dining.60", name: "Dining table", type: "60 x 36 in", L: 36, W: 60, H: 30,
    zones: [
      { id: "chairs-f", name: "Chair pull-out", face: "front", depthIn: 36 },
      { id: "chairs-b", name: "Chair pull-out", face: "back", depthIn: 36 },
    ] },
  // Kitchen U: sizes are standard-size guesses until measured. Counters 36 in, 24 in deep.
  // Sink run across the north window wall, with the countertop dishwasher sitting on it at the peninsula end.
  { typeId: "chester.kitchen.sinkrun", name: "Sink run", type: "Oak base cabinets, laminate top, double sink, 98 in", L: 24, W: 98, H: 36,
    extra: [{ L: 18, W: 22, H: 18, y: -36, base: 36 }] },
  // Range leg down the east wall, from the corner: exposed end of the blind-corner base, range, drawers, fridge.
  { typeId: "chester.kitchen.blind", name: "Blind-corner base", type: "Oak, exposed 12 in", L: 24, W: 12, H: 36 },
  { typeId: "chester.kitchen.range", name: "Range", type: "30 in slide-in electric, hood over", L: 26, W: 30, H: 36,
    extra: [{ L: 18, W: 30, H: 6, x: -4, base: 60 }],
    zones: [{ id: "oven", name: "Oven door", face: "front", depthIn: 20 }] },
  { typeId: "chester.kitchen.drawers", name: "Drawer base", type: "Oak, 4 drawers, 18 in", L: 24, W: 18, H: 36 },
  { typeId: "chester.kitchen.fridge", name: "Fridge", type: "Top-freezer, 30 x 66 in", L: 30, W: 30, H: 66,
    zones: [{ id: "door", name: "Door swing", face: "front", depthIn: 30 }] },
  // Peninsula: the open leg of the U, facing the family room (curved end drawn square: no arc in a box part).
  { typeId: "chester.kitchen.peninsula", name: "Peninsula", type: "Oak base, laminate top, curved end, 72 in", L: 24, W: 72, H: 36 },
  { typeId: "chester.tree", name: "Christmas tree", type: "Pencil, 30 in", L: 30, W: 30, H: 84 },
  { typeId: "chester.woodstove", name: "Wood stove", type: "Free-standing, existing", L: 24, W: 26, H: 30,
    // Floor-protector keep-outs, 18 in front and 8 in at the sides (unchecked against the stove's listing).
    zones: [
      { id: "b365-front", name: "Combustibles keep-out (front)", face: "front", depthIn: 18 },
      { id: "b365-left", name: "Combustibles keep-out (side)", face: "left", depthIn: 8 },
      { id: "b365-right", name: "Combustibles keep-out (side)", face: "right", depthIn: 8 },
    ] },
];

// Placement read off the photos: sofa on the west wall facing east, side table at its north end, coffee table in
// front, tub chair across, dining table toward the kitchen, the kitchen U, tree beside the hearth, stove on the hearth
// facing the room (north-west).
const PLACE: { typeId: string; mark: string; x: number; y: number; rot: number }[] = [
  { typeId: "chester.sofa.84", mark: "F-SOFA", x: 23.0, y: 44.0, rot: 0 },
  { typeId: "chester.side.20", mark: "F-SIDE", x: 22.4, y: 48.6, rot: 0 },
  { typeId: "chester.coffee.48", mark: "F-COFFEE", x: 27.0, y: 44.0, rot: 0 },
  { typeId: "chester.tubchair", mark: "F-CHAIR", x: 30.8, y: 44.0, rot: 180 },
  { typeId: "chester.dining.60", mark: "F-DINING", x: 30.0, y: 50.5, rot: 90 },
  // Kitchen U. Inside faces taken as north y 54.45, east x 45.65 (walls drawn on their centre lines).
  { typeId: "chester.kitchen.sinkrun", mark: "K-SINK", x: 41.57, y: 53.45, rot: -90 },
  { typeId: "chester.kitchen.blind", mark: "K-BLIND", x: 44.65, y: 51.95, rot: 180 },
  { typeId: "chester.kitchen.range", mark: "K-RANGE", x: 44.57, y: 50.20, rot: 180 },
  { typeId: "chester.kitchen.drawers", mark: "K-DRAWERS", x: 44.65, y: 48.20, rot: 180 },
  { typeId: "chester.kitchen.fridge", mark: "K-FRIDGE", x: 44.40, y: 46.20, rot: 180 },
  { typeId: "chester.kitchen.peninsula", mark: "K-PENINSULA", x: 36.48, y: 51.45, rot: 0 },
  { typeId: "chester.tree", mark: "F-TREE", x: 33.9, y: 42.6, rot: 0 },
  { typeId: "chester.woodstove", mark: "STOVE-1", x: 32.54, y: 38.86, rot: 135 },
];

export default defineScript({
  kind: "layout",
  reads: { levels: true, kinds: ["wall", "opening", "slab", "space", "part", "part_type"] },
  parameters: {},
  run(ctx) {
    const level = ctx.model.levels().find((l) => l.kind === "level")!.id;
    const types = PIECES.map((p) => {
      const b = parts.part(p.name, { type: p.type, category: "generic" });
      b.box({ length: inch(p.L), width: inch(p.W), height: inch(p.H) });
      for (const e of p.extra ?? []) b.box({ length: inch(e.L), width: inch(e.W), height: inch(e.H) }, { x: inch(e.x ?? 0), y: inch(e.y ?? 0), base: inch(e.base ?? 0) });
      for (const z of p.zones ?? []) {
        b.clearance({ id: z.id, name: z.name, purpose: p.typeId === "chester.woodstove" ? "combustible" : "keep_out", face: z.face, depth: inch(z.depthIn), fromFloor: true });
      }
      return { typeId: p.typeId, definition: b.build() };
    });
    ctx.edit({ type: "save_part_types", label: "Family room furniture (from photos)", types });
    for (const p of PLACE) {
      equipment.place(ctx, { level, type: p.typeId, at: at(p.x, p.y), rotationDeg: p.rot, mark: p.mark });
    }
    const report = checks.clashReport(ctx, {
      types: ["hard", "clearance", "placement", "dedicated_space"],
      detail: "compact",
    });
    ctx.report("Family room clash report", report);
    ctx.label("519 Chester: furniture and kitchen from the photos, with clearances");
  },
});
