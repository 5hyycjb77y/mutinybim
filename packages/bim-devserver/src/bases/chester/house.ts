// SPDX-License-Identifier: Apache-2.0
/**
 * 519 Chester, stage 1 of 3: the house as it is. A one-storey 1983 house with an attached double garage, traced from
 * a listing-style floor plan and a few phone photos, then corrected room by room with the owner (see README.md).
 * Approximate: sizes are traced, not surveyed. Feet from the garage's southwest corner; x east, y north.
 * Slab on grade; hip roof at 4 in 12 (an estimate off the bath skylight shaft); painted vertical siding; two angled
 * bays on brick knee walls; a recessed porch. No site location: the base carries no town or coordinates.
 */
import { defineScript, units, building, documents, type WindowPartitioning } from "@permitzip/bim-script";

const ft = units.ft;
const at = (x: number, y: number) => ({ x: ft(x), y: ft(y) });
const H = ft(8);
const SIDING = "architecture.cedar_siding";   // closest registered stand-in for painted rough-sawn plywood
const GYP = "architecture.gypsum_partition";

export default defineScript({
  kind: "layout",
  reads: { levels: true },
  parameters: {},
  run(ctx) {
    ctx.label("519 Chester: the house as it is (walls, doors, windows, rooms, slab, hip roof, plan and section)");
    const level = building.level(ctx, { name: "Level 1", elevation: ft(0) });

    // Outside, clockwise from the northwest corner, with the family-room bay (north) and living-room bay (south).
    const pts: [number, number][] = [
      [0, 54.7], [24.9, 54.7], [26.2, 56.0], [31.4, 56.0], [32.7, 54.7], [45.9, 54.7],   // 1-5 north + patio bump (slider front, angled side lights)
      [45.9, 44.6], [47.3, 44.6], [47.3, 21.8],                                          // 6-8 kitchen east, jog, dining/living east
      [40.7, 21.8], [39.2, 20.3], [35.4, 20.3], [33.9, 21.8], [27, 21.8],                 // 9-13 living south + bay
      [27, 24.6], [20.1, 24.6], [20.1, 0], [0, 0],                                        // 14 jog, 15 porch, 16 garage east, 17 garage south (18 west closes)
    ];
    const out = building.walls(ctx, { level, closed: true, thickness: units.in(6), height: H, material: SIDING, points: pts.map(([x, y]) => at(x, y)) });

    // Brick knee wall on the outside face of the living bay, about 2 ft high (veneer, 4 in).
    const brick = (p: [number, number][]) => building.walls(ctx, { level, thickness: units.in(4), height: units.in(24), material: "architecture.brick_red", points: p.map(([x, y]) => at(x, y)) });
        brick([[40.9, 21.4], [39.4, 19.9], [35.2, 19.9], [33.7, 21.4]]);

    const w = (p: [number, number][]) => building.walls(ctx, { level, thickness: units.in(4.5), height: H, material: GYP, points: p.map(([x, y]) => at(x, y)) });
    const primaryS = w([[0, 42.7], [14.5, 42.7]]);
    const bathW = w([[14.5, 54.7], [14.5, 33.7]]);
    w([[21.3, 54.7], [21.3, 33.7]]);
    const ensS = w([[14.5, 47.8], [21.3, 47.8]]);
    w([[14.5, 42.7], [21.3, 42.7]]);
    w([[14.5, 33.7], [21.3, 33.7]]);
    const bedE = w([[10.9, 42.7], [10.9, 21.5]]);
    const laundryN = w([[10.9, 27.3], [20.1, 27.3]]);
    w([[20.1, 24.6], [20.1, 27.3]]);
    const garageN = building.walls(ctx, { level, thickness: units.in(6), height: H, material: GYP, points: [at(0, 21.5), at(20.1, 21.5)] });
    const familyS = w([[21.3, 35.9], [35.5, 35.9]]);
    const diningW = w([[35.5, 35.9], [35.5, 44.6]]);   // straight, per listing + photos (was a guessed angled wall)
    w([[35.5, 44.6], [45.9, 44.6]]);
    const entryE = w([[27, 24.6], [27, 35.9]]);
    w([[14.5, 33.7], [14.5, 31.2]]); w([[21.3, 33.7], [21.3, 31.2]]);
    const closetF = w([[14.5, 31.2], [21.3, 31.2]]);
    building.door(ctx, { wall: closetF.element(1), along: ft(3.6), width: ft(5), operation: "bifold_double", mark: "COAT" });

    // Front door in the recessed porch: 36 in 6-panel with an arched leaded light, one 14 in leaded sidelite to its east.
    building.door(ctx, { wall: out.element(15), along: ft(4.0), width: units.in(36), height: units.in(80), side: -1, external: true, mark: "FRONT" });
    building.window(ctx, { wall: out.element(15), along: ft(1.9), width: units.in(14), height: units.in(80), sill: ft(0), external: true, mark: "SIDELITE" });
    building.door(ctx, { wall: out.element(17), along: ft(10), width: ft(16), height: ft(7), operation: "overhead", side: -1, external: true, mark: "GAR" });
    building.door(ctx, { wall: out.element(18), along: ft(18.8), width: units.in(32), external: true, mark: "GAR-SIDE" });
    building.door(ctx, { wall: garageN.element(1), along: ft(17), width: units.in(32), mark: "GAR-HSE" });  // house-to-garage door

    building.door(ctx, { wall: primaryS.element(1), along: ft(12.7), width: units.in(32), mark: "PRI" });
    building.door(ctx, { wall: bathW.element(1), along: ft(9.5), width: units.in(28), mark: "WIC" });
    building.door(ctx, { wall: bathW.element(1), along: ft(18.2), width: units.in(30), mark: "BATH" });
    building.door(ctx, { wall: ensS.element(1), along: ft(3.4), width: units.in(28), mark: "ENS" });
    building.door(ctx, { wall: bedE.element(1), along: ft(8.7), width: units.in(32), mark: "BED2" });
    building.door(ctx, { wall: laundryN.element(1), along: ft(4.5), width: units.in(30), mark: "LAUN" });
    building.door(ctx, { wall: familyS.element(1), along: ft(4.3), width: units.in(32), operation: "sliding_left", mark: "FAM-POCKET" });
    building.door(ctx, { wall: diningW.element(1), along: ft(7.0), width: units.in(32), operation: "sliding_left", mark: "DIN-POCKET" });
    building.door(ctx, { wall: entryE.element(1), along: ft(6), width: ft(4), mark: "LIV" });

    // Windows. Bays: narrow double-hung in the sides, a wider unit in the front, sills on the brick at 2 ft.
    const win = (seg: number, along: number, width: number, height = 4, sill = 3, partitioning: WindowPartitioning = "double_hung") =>
      building.window(ctx, { wall: out.element(seg), along: ft(along), width: ft(width), height: ft(height), sill: ft(sill), external: true, partitioning });
    // Living bay (south): tall narrow side units, picture window in front, sills on the brick.
    win(10, 1.06, 1.5, 5, 2); win(11, 1.9, 3, 5, 2, "single"); win(12, 1.06, 1.5, 5, 2);
    // Patio bump (north): 5 ft slider in the front (photo from the entry), narrow fixed side lights.
    building.door(ctx, { wall: out.element(3), along: ft(2.6), width: ft(5), height: units.in(80), operation: "sliding_double", external: true, mark: "PATIO" });
    win(2, 0.92, 1.2, 5, 2, "single"); win(4, 0.92, 1.2, 5, 2, "single");
    win(1, 9, 5); win(1, 18, 2.5, 2, 5, "single");   // primary; ensuite high window
    win(5, 8.3, 4);                                   // kitchen
    win(18, 37, 4); win(18, 49, 4);                   // bedroom, primary (west)
    win(8, 4.6, 4); win(8, 14.6, 4);                  // dining, living (east)

    const rooms = [
      [7, 48.7, "1", "Primary bedroom"], [17.9, 51.2, "2", "Ensuite"], [17.9, 45.2, "3", "W.I.C."], [17.9, 38, "4", "Bath"],
      [5, 32, "5", "Bedroom"], [15.5, 24.4, "6", "Laundry"], [24, 33, "7", "Entry / hall"], [17.9, 32.4, "11", "Coat closet"], [28, 46, "8", "Family / kitchen"],
      [38, 29, "9", "Living / dining"], [10, 10, "10", "Garage"],
    ] as const;
    const made = rooms.map(([x, y, number, name]) => ({ number, name, id: building.spaceInWalls(ctx, { level, inside: at(x, y), number, name }) }));

    // Slab on grade under everything, and the porch slab in the recess.
    building.floor(ctx, { level, points: pts.map(([x, y]) => at(x, y)), thickness: units.in(4), material: "architecture.concrete_slab" });
    // Corner fireplace (photos + listing): brick chimney mass across the family room's SE corner, raised brick hearth.
    // The wood stove itself has no part in the kit; the hearth and chimney stand for it.
    building.walls(ctx, { level, thickness: units.in(8), height: ft(8), material: "architecture.brick_red",
      points: [at(32.6, 36.1), at(35.3, 38.8)] });
    const hearth: [number, number][] = [[30.3, 36.1], [30.68, 38.01], [31.76, 39.64], [33.39, 40.72], [35.3, 41.1], [35.3, 38.8], [32.6, 36.1]];
    building.floor(ctx, { level, points: hearth.map(([x, y]) => at(x, y)), thickness: units.in(8), material: "architecture.brick_red" });
    building.floor(ctx, { level, points: [at(20.1, 21.8), at(27, 21.8), at(27, 24.6), at(20.1, 24.6)], thickness: units.in(4), material: "civil.concrete_sidewalk" });

    // Hip roof, 4:12 (estimate), 2 ft eaves; the eave runs straight over the porch recess and the bays.
    building.roof(ctx, { level, form: "hip", slopeRise: 4 / 12, baseOffset: H, thickness: units.in(8), material: "architecture.asphalt_shingle",
      points: [at(-2, 58.2), at(49.3, 58.2), at(49.3, 19.8), at(22.1, 19.8), at(22.1, -2), at(-2, -2)] });

    const sheet = documents.sheet(ctx, { number: "A-101", name: "Main floor plan" });
    const plan = documents.planView(ctx, { level, name: "Main floor - Plan", scale: 48 });
    documents.place(ctx, sheet, plan, { x: units.mm(420), y: units.mm(300) });

    // Section north-south through the living bay and the kitchen, looking west.
    const sec = documents.sectionView(ctx, { name: "Section A - looking west", from: at(37, 62), to: at(37, 15), direction: -1, depth: ft(50), crop: { from: { x: ft(-1), y: ft(-2) }, to: { x: ft(48), y: ft(22) } } });
    const secSheet = documents.sheet(ctx, { number: "A-301", name: "Building section" });
    documents.place(ctx, secSheet, sec, { x: units.mm(420), y: units.mm(300) });

    ctx.report("Rooms", made);
  },
});
