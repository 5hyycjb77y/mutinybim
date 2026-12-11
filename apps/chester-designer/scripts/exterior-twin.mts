// 519 Chester exterior twin: the outside of the house as it stands in Mike's 11 Dec street and yard photos.
//   node --import tsx apps/chester-designer/scripts/exterior-twin.mts [in.model.json] [out.model.json]
// Reads CHESTER-REAL/model/kitchen/chester-kitchen.model.json (never writes it) and writes CHESTER-REAL/model/exterior/
// chester-exterior.model.json plus exterior-twin.report.json beside it. Re-runnable: same input, same output.
//
// What it does: re-shapes the one existing roof (it was a single hip over the bounding box of the whole L, so it also
// roofed the front lawn) into the main hip over the house, adds the garage's Dutch gable (gable roof + hipped skirt
// across the front) and the side bump-out's shed roof; resizes the bay's centre window, adds the two narrow garage
// side windows, whitens the garage and entry doors; adds parts for the gable siding, bargeboards, fascia/gutters,
// downspouts, chimney + stove flue, the garage door's raised panels, coach lights, the "519" numbers, brick veneer
// and vents, the meter, the grey box, the service mast, the heat-pump outdoor unit (with clearance zones), its
// line-set cover, the bump-out, the cedar band, fences and both gates; and site slabs for the driveway, gravel pad,
// walkway, lawn and the front bed. Mutiny's own clash report runs before and after.
//
// Units: plan positions in FEET in the house frame (+y north = away from the street, +x east); heights and sizes in
// INCHES above the floor (level 1 = 0). Every number Mike might tape is in DIM below: change it and re-run.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { executeCommand, partGeometryReady, setPartMeshProvider, withUpgradePolicy, type ModelState, type Revision } from "@permitzip/bim-kernel";
import { loadManifoldEngine, MeshCache } from "@permitzip/bim-geometry";
import { building, checks, defineScript, evaluateClashReport, parts, runScript, sliceModel, units } from "@permitzip/bim-script";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { PROTOCOL_FEATURES } from "@permitzip/bim-sync";

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// DIMENSIONS. src: "model" = read from the traced house; "photo" = estimated from the 11 Dec photos (tape it);
// "look" = a photo reading Mike should confirm by eye; "std" = a standard size assumed; "design" = a modelling choice;
// "maker" = read from the maker's published document (the heat pump: Moovair submittal / install manual, see
// CHESTER-HEATPUMP-SPECS.md beside CHESTER-REAL/), not measured on site.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
type Src = "model" | "photo" | "look" | "std" | "design" | "maker";
interface Row { key: string; value: number; unit: "ft" | "in" | "/12" | "count"; src: Src; note: string }
export const DIM_ROWS: Row[] = [
  // Roofs
  { key: "eaveZ", value: 96, unit: "in", src: "model", note: "underside of every eave = wall top (8 ft walls)" },
  { key: "roofT", value: 8, unit: "in", src: "model", note: "roof thickness, as the old roof" },
  { key: "mainPitch", value: 6, unit: "/12", src: "photo", note: "main hip pitch. Photo 2 reads 6-7:12 from the ridge height; the old model had 4:12" },
  { key: "garagePitch", value: 5, unit: "/12", src: "photo", note: "garage gable and skirt pitch (photo 2, measured in the gable's own plane: ~4.75:12)" },
  { key: "overhang", value: 2, unit: "ft", src: "photo", note: "eave overhang past the wall centrelines (info: the eave keys below set it)" },
  { key: "mainEaveS", value: 19.8, unit: "ft", src: "model", note: "main roof front eave (old roof's edge; main wall at 21.8)" },
  { key: "mainEaveN", value: 58.2, unit: "ft", src: "model", note: "main roof back eave (old roof's edge)" },
  { key: "mainEaveE", value: 49.3, unit: "ft", src: "model", note: "main roof east eave (old roof's edge)" },
  { key: "westEave", value: -2, unit: "ft", src: "model", note: "west eave, garage and house (old roof's edge)" },
  { key: "garageEaveE", value: 22.1, unit: "ft", src: "model", note: "garage roof east eave (old roof's edge)" },
  { key: "garageEaveS", value: -2, unit: "ft", src: "model", note: "garage skirt front eave (old roof's edge)" },
  { key: "gableEdgeY", value: 1.0, unit: "ft", src: "photo", note: "front edge of the garage gable (top of the skirt): the skirt rises 3 ft of run, ~15 in" },
  { key: "gableFaceSet", value: 6, unit: "in", src: "photo", note: "cedar gable triangle set back behind the bargeboards" },
  { key: "garageRoofBack", value: 29.8, unit: "ft", src: "design", note: "garage gable runs back until its ridge dies into the main hip" },
  // Chimney (photo 2: brick, metal cap, right of the ridge; sits over the wood stove)
  { key: "chimneyX", value: 32.54, unit: "ft", src: "model", note: "chimney centre = STOVE-1's x (photo puts it right of the ridge end)" },
  { key: "chimneyY", value: 38.86, unit: "ft", src: "model", note: "chimney centre = STOVE-1's y" },
  { key: "chimneyW", value: 24, unit: "in", src: "photo", note: "chimney width east-west" },
  { key: "chimneyD", value: 28, unit: "in", src: "photo", note: "chimney depth north-south" },
  { key: "chimneyAboveRidge", value: 24, unit: "in", src: "photo", note: "chimney top above the main ridge top (photo: clearly above; 2 ft is the 3-2-10 rule)" },
  { key: "flueDia", value: 6, unit: "in", src: "std", note: "stove flue (design: from the stove collar to the chimney)" },
  { key: "flueBottom", value: 40, unit: "in", src: "design", note: "flue starts here; connect to the stove's real collar height" },
  { key: "chimneyBottom", value: 150, unit: "in", src: "design", note: "brick chimney starts in the attic (the photos only show it above the roof)" },
  // Openings
  { key: "garDoorW", value: 192, unit: "in", src: "model", note: "garage door 16 ft (model; photo 2 agrees: 4 rows x 8 panels)" },
  { key: "garDoorH", value: 84, unit: "in", src: "model", note: "garage door 7 ft" },
  { key: "garDoorStile", value: 3, unit: "in", src: "photo", note: "rails and stiles between the raised panels" },
  { key: "bayCentreW", value: 42, unit: "in", src: "photo", note: "bay's big fixed centre pane (was 36): photo shows it filling the bay face" },
  { key: "bayH", value: 60, unit: "in", src: "model", note: "bay window height (sill 24 on the brick knee wall, head 84): photo 1 agrees" },
  { key: "garSideWinW", value: 18, unit: "in", src: "photo", note: "two narrow screened windows on the garage's east wall (photo 4)" },
  { key: "garSideWinH", value: 52, unit: "in", src: "photo", note: "" },
  { key: "garSideWinSill", value: 36, unit: "in", src: "photo", note: "" },
  { key: "garSideWin1Y", value: 6.5, unit: "ft", src: "photo", note: "south window, just past the meter" },
  { key: "garSideWin2Y", value: 19.0, unit: "ft", src: "photo", note: "north window, near the entry corner" },
  // Lights, numbers
  { key: "coachZ", value: 80, unit: "in", src: "photo", note: "coach light centre height (about the garage door head)" },
  { key: "coachLX", value: 1.3, unit: "ft", src: "photo", note: "left coach light on the garage front" },
  { key: "coachRX", value: 19.0, unit: "ft", src: "photo", note: "right coach light on the garage front" },
  { key: "coachEY", value: 23.0, unit: "ft", src: "photo", note: "coach light on the garage east wall by the entry (photo 4)" },
  { key: "numbersX", value: 28.6, unit: "ft", src: "photo", note: "'519' numbers, first digit, on the siding between the entry and the bay" },
  { key: "numbersZ", value: 74, unit: "in", src: "photo", note: "'5' centre height; '1' and '9' step down" },
  { key: "digitH", value: 5, unit: "in", src: "photo", note: "digit height" },
  // Brick knee wall
  { key: "brickH", value: 24, unit: "in", src: "model", note: "brick knee wall height (the bay's knee walls are 24)" },
  { key: "brickT", value: 4, unit: "in", src: "std", note: "brick veneer thickness" },
  { key: "ventW", value: 8, unit: "in", src: "photo", note: "black vents in the brick (decorative or old: the house is slab-on-grade per the inspection report, Sept 2026)" },
  { key: "ventH", value: 5, unit: "in", src: "photo", note: "" },
  { key: "ventZ", value: 9, unit: "in", src: "photo", note: "vent bottom" },
  // Service (photo 4, garage east wall)
  { key: "meterY", value: 2.7, unit: "ft", src: "photo", note: "meter centre, along the garage east wall from its front" },
  { key: "meterZ", value: 66, unit: "in", src: "photo", note: "meter centre height" },
  { key: "boxY", value: 4.0, unit: "ft", src: "photo", note: "grey box centre (main disconnect?)" },
  { key: "boxZ", value: 69, unit: "in", src: "photo", note: "grey box centre height" },
  { key: "boxW", value: 10, unit: "in", src: "photo", note: "" },
  { key: "boxH", value: 14, unit: "in", src: "photo", note: "" },
  { key: "mastTop", value: 168, unit: "in", src: "photo", note: "service mast top (photo 4: ~6 ft above the roof)" },
  { key: "mastDia", value: 2, unit: "in", src: "std", note: "rigid mast" },
  // Heat pump + bump-out (photo 5, east side yard)
  { key: "hpY1", value: 32.97, unit: "ft", src: "photo", note: "heat-pump unit, north end (the valve end): 6.4 in short of the bump-out, as the photo spaces unit, line-set cover and bump-out; the south end follows the maker's width" },
  { key: "hpW", value: 37.24, unit: "in", src: "maker", note: "outdoor unit body width, 946 mm (Moovair submittal / install manual); 40 3/4 in overall with the valve cover" },
  { key: "hpD", value: 16.14, unit: "in", src: "maker", note: "outdoor unit body depth, 410 mm (Moovair submittal / install manual)" },
  { key: "hpH", value: 31.89, unit: "in", src: "maker", note: "outdoor unit body height, 810 mm (Moovair submittal / install manual)" },
  { key: "hpFeet", value: 0.625, unit: "in", src: "maker", note: "mounting feet under the body, 15 mm (Moovair submittal drawing)" },
  { key: "hpLb", value: 168.9, unit: "count", src: "maker", note: "outdoor unit net weight, lb (76.6 kg; Moovair submittal)" },
  { key: "hpStand", value: 6, unit: "in", src: "photo", note: "the unit's pad top above grade (poly/concrete pad, Oct 2026 install; a photo estimate). The maker asks 12-24 in above grade in heating use, for snow and defrost runoff" },
  { key: "hpPadOver", value: 2, unit: "in", src: "design", note: "pad past the unit's footprint, each side" },
  { key: "hpDiscW", value: 8, unit: "in", src: "std", note: "outdoor safety disconnect, width (typical; not read off the unit)" },
  { key: "hpDiscH", value: 12, unit: "in", src: "std", note: "outdoor safety disconnect, height" },
  { key: "hpDiscZ", value: 36, unit: "in", src: "design", note: "disconnect bottom, on the wall beside the unit (south side; spot not seen)" },
  { key: "hpGap", value: 4, unit: "in", src: "photo", note: "unit back off the wall" },
  { key: "hpClearFront", value: 20, unit: "in", src: "maker", note: "front (fan discharge) minimum clearance, 50 cm (Moovair submittal / install manual)" },
  { key: "hpClearService", value: 14, unit: "in", src: "maker", note: "maker's right side (valves + electrical cover: the service side) minimum, 35 cm; on this unit the north end, toward the bump-out (Moovair submittal / install manual)" },
  { key: "hpClearSide", value: 4, unit: "in", src: "maker", note: "maker's left side (no valves) minimum, 10 cm; the south end (Moovair submittal / install manual)" },
  { key: "hpClearBack", value: 4, unit: "in", src: "maker", note: "back (to the wall) minimum, 10 cm (Moovair submittal / install manual)" },
  { key: "hpClearTop", value: 20, unit: "in", src: "maker", note: "top minimum, 50 cm (Moovair submittal / install manual)" },
  { key: "linesetW", value: 3.5, unit: "in", src: "photo", note: "white line-set cover" },
  { key: "bumpY0", value: 33.5, unit: "ft", src: "photo", note: "bump-out south face" },
  { key: "bumpW", value: 36, unit: "in", src: "photo", note: "bump-out width (north-south)" },
  { key: "bumpD", value: 18, unit: "in", src: "photo", note: "bump-out depth off the wall" },
  { key: "bumpEave", value: 84, unit: "in", src: "photo", note: "bump-out shed eave height" },
  { key: "bandH", value: 11, unit: "in", src: "photo", note: "horizontal cedar band under the east soffit, above the window heads (84)" },
  // Site
  { key: "driveFront", value: -35, unit: "ft", src: "design", note: "how far the driveway, pad and lawn run toward the street (not to scale with the lot)" },
  { key: "driveX0", value: -0.5, unit: "ft", src: "photo", note: "driveway west edge" },
  { key: "driveX1", value: 21.0, unit: "ft", src: "photo", note: "driveway east edge (lawn starts at the walkway)" },
  { key: "gravelX0", value: -13, unit: "ft", src: "photo", note: "gravel pad / west fence line" },
  { key: "crossFenceY", value: 3, unit: "ft", src: "photo", note: "fence + gate beside the garage, across the gravel pad" },
  { key: "walkX1", value: 24, unit: "ft", src: "photo", note: "walkway east edge (runs along the garage east wall to the entry)" },
  { key: "bedY", value: 17.5, unit: "ft", src: "photo", note: "lawn stops at the front bed here" },
  { key: "lawnX1", value: 62, unit: "ft", src: "design", note: "lawn east edge (not the lot line)" },
  { key: "eastFenceX", value: 58, unit: "ft", src: "photo", note: "east side-yard fence (photo 5)" },
  { key: "frontFenceY", value: 21.7, unit: "ft", src: "photo", note: "fence from the house's SE corner, in line with the main front" },
  { key: "archGateX0", value: 49.6, unit: "ft", src: "photo", note: "arched gate, west post" },
  { key: "archGateW", value: 45, unit: "in", src: "photo", note: "arched gate width" },
  { key: "westGateX0", value: -4.5, unit: "ft", src: "photo", note: "west gate in the cross fence" },
  { key: "westGateW", value: 42, unit: "in", src: "photo", note: "" },
  { key: "fenceH", value: 72, unit: "in", src: "photo", note: "fence board height" },
  { key: "archRise", value: 8, unit: "in", src: "photo", note: "arch rise at the gate centre" },
  { key: "postSpacing", value: 8, unit: "ft", src: "std", note: "fence posts" },
];
const DIM: Record<string, number> = Object.fromEntries(DIM_ROWS.map(r => [r.key, r.value]));
const D = (k: string) => { const v = DIM[k]; if (v === undefined) throw new Error(`No DIM ${k}`); return v; };
const ft = (inch: number) => inch / 12;

// Ids in the starting model (the kitchen twin), checked at run time.
const ID = {
  roof: "roof-b42f70c81a2fd3f1",
  bayCentre: "window-8ab6d3311b73ddc3",
  garDoor: "door-002a22dcd0377ff4",
  frontDoor: "door-7d0ff004f5f0c654",
  garEastWall: "wall-dfd967bf67ce1eea-16", // x 20.1, y 24.6 -> 0
  garFrontWall: "wall-dfd967bf67ce1eea-17",
  stove: "STOVE-1",
};
const WALL_T = 0.25; // ft, half of the 6 in exterior walls
const INSIDE = new Set(["X-CHIMNEY", "X-FLUE"]); // every other exterior part is flagged site

const MAT = {
  cedar: "architecture.cedar_siding", white: "architecture.powder_coat_white", brown: "civil.dark_bronze_metal",
  brick: "architecture.brick_red", black: "architecture.charcoal_metal", glass: "architecture.clear_glazing",
  grey: "architecture.painted_steel", steel: "architecture.brushed_stainless", fence: "architecture.wood_door",
  concrete: "architecture.concrete", asphalt: "civil.asphalt_paving", gravel: "civil.concrete_sidewalk",
  lawn: "civil.turf_lawn", mulch: "civil.mulch_bed", shingle: "architecture.asphalt_shingle", soffit: "architecture.stucco_white",
  amber: "architecture.brass_brushed",
};

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Pieces: each becomes one part type + one placed part. Boxes are world boxes (x, y ft; z in). Extrudes are world
// profiles: plan [x ft, y ft] between z in; side [x ft, z in] between y ft; front [y ft, z in] between x ft.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
interface WBox { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; mat?: string }
interface WExt { on: "plan" | "side" | "front"; pts: [number, number][]; from: number; to: number; mat?: string }
interface WCyl { axis: "z"; x: number; y: number; z0: number; z1: number; dia: number; mat?: string }
type Cat = "generic" | "electrical_equipment" | "electrical_device" | "lighting_fixture" | "mechanical_equipment";
interface Piece { mark: string; name: string; type: string; category: Cat; boxes?: WBox[]; exts?: WExt[]; cyls?: WCyl[];
  clear?: { id: string; name: string; purpose: string; face: "front" | "back" | "left" | "right" | "top"; depthIn: number }[] }

const EPS = 0.02; // in: every box stands this clear of its neighbours (Mutiny hulls touching solids per clash cell)
const shrink = (b: WBox): WBox => ({ ...b, x0: b.x0 + ft(EPS), x1: b.x1 - ft(EPS), y0: b.y0 + ft(EPS), y1: b.y1 - ft(EPS), z0: b.z0 + EPS, z1: b.z1 - EPS });
const bx = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, mat?: string): WBox =>
  ({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: Math.min(y0, y1), y1: Math.max(y0, y1), z0, z1, mat });

/** Splits a box along y around the given [y0, y1] gaps. */
function splitY(b: WBox, gaps: [number, number][]): WBox[] {
  let out = [b];
  for (const [g0, g1] of gaps) out = out.flatMap(p => p.y1 <= g0 || p.y0 >= g1 ? [p] : [{ ...p, y1: g0 }, { ...p, y0: g1 }].filter(q => q.y1 - q.y0 > 1e-6));
  return out;
}

function design(m: ModelState) {
  const pieces: Piece[] = [];
  const add = (p: Piece) => pieces.push(p);
  const eave = D("eaveZ"), gp = D("garagePitch") / 12, mp = D("mainPitch") / 12, RT = D("roofT");
  const W0 = D("westEave"), GE = D("garageEaveE"), GS = D("garageEaveS"), GY = D("gableEdgeY");
  const ME = D("mainEaveE"), MS = D("mainEaveS"), MN = D("mainEaveN");
  const gMid = (W0 + GE) / 2; // garage ridge x
  const gUnder = (x: number) => eave + Math.min(x - W0, GE - x) * 12 * gp; // garage gable underside at x (in)
  const mainUnder = (x: number, y: number) => eave + Math.min(x - W0, ME - x, y - MS, MN - y) * 12 * mp;
  const derived: Record<string, number> = {};

  // ── Garage gable triangle (horizontal cedar) and its bargeboards ──
  const faceY = GY + ft(D("gableFaceSet"));
  const skirtDepth = 2 * (GY - GS); // the skirt hip's outline depth: its ridge sits on gableEdgeY
  const skirtTopAt = (y: number) => eave + Math.min(y - GS, GS + skirtDepth - y) * 12 * gp + RT; // over its ridge run
  const triBase = skirtTopAt(faceY) + 1;
  const xAt = (z: number) => W0 + (z - eave) / (12 * gp); // where the gable underside reaches height z (west rake)
  const apex = gUnder(gMid) - 1;
  const xl = xAt(triBase) + 0.05, xr = GE - (xl - W0);
  derived.gableApexIn = Math.round(apex * 10) / 10; derived.gableBaseWidthFt = Math.round((xr - xl) * 100) / 100;
  const lapRows: WBox[] = [];
  for (let z = triBase + 7; z < apex - 4; z += 7) { // shadow lines of the horizontal lap boards
    const half = (apex - z) / (apex - triBase) * (xr - xl) / 2 - 0.1;
    if (half > 0.3) lapRows.push(bx(gMid - half, gMid + half, faceY - ft(0.6), faceY - ft(0.1), z, z + 0.75, MAT.cedar));
  }
  add({ mark: "X-GABLE", name: "Garage gable, horizontal cedar", type: "Rough cedar bevel siding in the gable triangle", category: "generic",
    exts: [{ on: "side", pts: [[xl, triBase], [xr, triBase], [gMid, apex]], from: faceY, to: faceY + ft(0.75), mat: MAT.cedar }], boxes: lapRows });
  const bbLo = eave + (3 + 2) * 12 * gp + 2; // start the boards just above the skirt (photo: rakes end on the skirt)
  const bxL = xAt(bbLo - 2);
  add({ mark: "X-BARGE", name: "Garage bargeboards", type: "White 1x10 bargeboards on the gable rakes", category: "generic",
    exts: [{ on: "side", pts: [[bxL, bbLo - 2], [gMid, apex - 1], [GE - (bxL - W0), bbLo - 2], [GE - (bxL - W0), bbLo + 8], [gMid, apex + 9], [bxL, bbLo + 8]], from: GY - ft(1.25), to: GY - ft(0.05), mat: MAT.white }] });

  // ── Fascia + gutters (one brown box per eave) and downspouts ──
  const gz0 = eave - 7, gz1 = eave - 0.1, gw = ft(6);
  const G: WBox[] = [
    bx(W0 - gw, W0, GS - gw, MN + gw, gz0, gz1, MAT.brown), // west: garage + house, one eave line
    bx(W0, GE + gw, GS - gw, GS, gz0, gz1, MAT.brown), // garage front (skirt)
    bx(GE, GE + gw, GS, MS, gz0, gz1, MAT.brown), // garage east, back to the main eave
    bx(GE + gw, ME, MS - gw, MS, gz0, gz1, MAT.brown), // main front
    bx(ME, ME + gw, MS - gw, MN + gw, gz0, gz1, MAT.brown), // main east
    bx(W0, ME, MN, MN + gw, gz0, gz1, MAT.brown), // main back
  ];
  add({ mark: "X-GUTTER", name: "Fascia and gutters", type: "Brown 6 in fascia + K-style gutter, all eaves", category: "generic", boxes: G });
  const ds: WBox[] = [];
  const spout = (gx: number, gy: number, wx: number, wy: number) => { // gutter point -> wall point, then down
    const s = ft(1.5), z0 = eave - 10, z1 = eave - 7.2;
    if (Math.abs(gx - wx) > 1e-6) ds.push(bx(Math.min(gx, wx) - s, Math.max(gx, wx) + s, gy - s, gy + s, z0, z1, MAT.brown));
    if (Math.abs(gy - wy) > 1e-6) ds.push(bx(wx - s, wx + s, Math.min(gy, wy) - s, Math.max(gy, wy) + s, z0 - 3, z0 - 0.05, MAT.brown));
    ds.push(bx(wx - s, wx + s, wy - s, wy + s, 0.5, z0 - 3.05, MAT.brown));
  };
  spout(W0 - gw / 2, 0.25, -WALL_T - ft(1.6), 0.25); // garage front-left (photo 3)
  spout(GE + gw / 2, 0.25, 20.1 + WALL_T + ft(1.6), 0.25); // garage front-right / SE (photos 2, 4)
  spout(GE + gw / 2, 19.2, 20.1 + WALL_T + ft(1.6), 19.2); // by the entry (photo 1)
  spout(ME + gw / 2, 22.1, 47.3 + WALL_T + ft(1.6), 22.1); // house SE corner (photo 2)
  spout(W0 - gw / 2, 54.2, -WALL_T - ft(1.6), 54.2); // back corners (not photographed)
  spout(ME + gw / 2, 54.2, 45.9 + WALL_T + ft(1.6), 54.2);
  add({ mark: "X-DOWNSPOUTS", name: "Downspouts", type: "Brown 3x2 downspouts with offsets to the wall", category: "generic", boxes: ds });

  // ── Chimney over the wood stove + flue ──
  const stove = Object.values(m.elements).find((e: any) => e.kind === "part" && e.mark === ID.stove) as any;
  const cx = stove ? stove.position.x / 304.8 : D("chimneyX"), cy = stove ? stove.position.y / 304.8 : D("chimneyY");
  derived.chimneyXFt = Math.round(cx * 100) / 100; derived.chimneyYFt = Math.round(cy * 100) / 100;
  const cw = ft(D("chimneyW")) / 2, cd = ft(D("chimneyD")) / 2;
  const ridgeTop = eave + Math.min(ME - W0, MN - MS) / 2 * 12 * mp + RT;
  const ctop = ridgeTop + D("chimneyAboveRidge");
  derived.ridgeTopIn = Math.round(ridgeTop * 10) / 10; derived.chimneyTopIn = Math.round(ctop * 10) / 10;
  derived.roofUndersideAtChimneyIn = Math.round(mainUnder(cx, cy) * 10) / 10;
  const cb = D("chimneyBottom");
  const capP = ft(2);
  add({ mark: "X-CHIMNEY", name: "Brick chimney with metal cap", type: `Brick chimney ${D("chimneyW")}x${D("chimneyD")} in, top ${(ctop / 12).toFixed(1)} ft`, category: "generic",
    boxes: [bx(cx - cw, cx + cw, cy - cd, cy + cd, cb, ctop, MAT.brick),
      ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sy]) => bx(cx + sx * (cw - ft(2)) - ft(0.75), cx + sx * (cw - ft(2)) + ft(0.75), cy + sy * (cd - ft(2)) - ft(0.75), cy + sy * (cd - ft(2)) + ft(0.75), ctop + 0.05, ctop + 5, MAT.steel)),
      bx(cx - cw - capP, cx + cw + capP, cy - cd - capP, cy + cd + capP, ctop + 5.05, ctop + 7, MAT.steel)] });
  add({ mark: "X-FLUE", name: "Stove flue (design)", type: `${D("flueDia")} in black stove pipe, stove to chimney`, category: "generic",
    cyls: [{ axis: "z", x: cx, y: cy, z0: D("flueBottom"), z1: cb - 0.05, dia: D("flueDia"), mat: MAT.black }] });

  // ── Garage door raised panels (4 rows x 8) on the outside face ──
  const gd = m.elements[ID.garDoor] as any;
  const gdx = gd.position.x / 304.8, gdW = gd.width / 25.4, gdH = gd.height / 25.4;
  const st = D("garDoorStile"), y0 = -WALL_T - ft(1.25), y1 = -WALL_T - ft(0.1);
  const gdBoxes: WBox[] = [bx(gdx - ft(gdW / 2) + ft(0.5), gdx + ft(gdW / 2) - ft(0.5), y0 + ft(0.5), y1, 0.5, gdH - 0.5, MAT.white)];
  const pw = (gdW - 9 * st) / 8, ph = (gdH - 5 * st) / 4;
  for (let c = 0; c < 8; c++) for (let r = 0; r < 4; r++) {
    const xa = gdx - ft(gdW / 2) + ft(st + c * (pw + st)), za = st + r * (ph + st);
    gdBoxes.push(bx(xa + ft(1), xa + ft(pw - 1), y0, y0 + ft(0.45), za + 1, za + ph - 1, MAT.white));
  }
  derived.garDoorPanelW = Math.round(pw * 10) / 10; derived.garDoorPanelH = Math.round(ph * 10) / 10;
  add({ mark: "X-GDOOR", name: "Garage door face", type: "16x7 white raised-panel sectional, 4 rows x 8 panels (face only; the opening draws the door)", category: "generic", boxes: gdBoxes });

  // ── Coach lights (lantern: back plate, arm, lamp box) ──
  const lantern = (mark: string, x: number, y: number, nx: number, ny: number) => {
    const z = D("coachZ"), o = (d: number) => [x + nx * ft(d), y + ny * ft(d)] as const;
    const [px, py] = o(0.6), [lx, ly] = o(4.5);
    const across = (c: number, h: number) => nx !== 0 ? [c - h, c + h] : [c - h, c + h];
    const plate = nx !== 0 ? bx(x + nx * 0.02, px, y - ft(2.5), y + ft(2.5), z - 6, z + 6, MAT.brown) : bx(x - ft(2.5), x + ft(2.5), y + ny * 0.02, py, z - 6, z + 6, MAT.brown);
    const [a0, a1] = across(nx !== 0 ? ly : lx, ft(3));
    const lamp = nx !== 0 ? bx(lx - ft(3), lx + ft(3), a0, a1, z - 5, z + 5, MAT.amber) : bx(a0, a1, ly - ft(3), ly + ft(3), z - 5, z + 5, MAT.amber);
    const roofB = { ...lamp, z0: z + 5.05, z1: z + 7, mat: MAT.brown };
    add({ mark, name: "Coach light", type: "Brown wall lantern, amber glass", category: "lighting_fixture", boxes: [plate, lamp, roofB] });
  };
  lantern("X-COACH-L", D("coachLX"), -WALL_T, 0, -1);
  lantern("X-COACH-R", D("coachRX"), -WALL_T, 0, -1);
  lantern("X-COACH-E", 20.1 + WALL_T, D("coachEY"), 1, 0);

  // ── "519" house numbers: segment digits on the main front (y face 21.55), stepping down left to right ──
  const segs: Record<string, string> = { "5": "afgcd", "1": "bc", "9": "abcdfg" };
  const dh = D("digitH"), dw = dh * 0.55, t = 0.6, fy = 21.8 - WALL_T;
  const numBoxes: WBox[] = [];
  [..."519"].forEach((ch, i) => {
    const x0 = D("numbersX") + ft(i * dw * 1.9), zc = D("numbersZ") - i * dh * 0.7, zb = zc - dh / 2;
    const seg: Record<string, [number, number, number, number]> = { // x0,x1 (in from digit left), z0,z1 (in from bottom)
      a: [0, dw, dh - t, dh], g: [0, dw, dh / 2 - t / 2, dh / 2 + t / 2], d: [0, dw, 0, t],
      f: [0, t, dh / 2, dh], e: [0, t, 0, dh / 2], b: [dw - t, dw, dh / 2, dh], c: [dw - t, dw, 0, dh / 2] };
    for (const s of segs[ch]) { const [a, b, c, d] = seg[s]; numBoxes.push(bx(x0 + ft(a), x0 + ft(b), fy - ft(0.5), fy - ft(0.05), zb + c, zb + d, MAT.white)); }
  });
  add({ mark: "X-519", name: "House numbers 519", type: "White 5 in numbers, stepped", category: "generic", boxes: numBoxes });

  // ── Brick veneer knee wall along the main front + black vents ──
  const bt = ft(D("brickT")), bH = D("brickH"), vf = fy - bt;
  const brick = [bx(26.75 - bt, 33.3, vf, fy, 0, bH, MAT.brick), bx(41.3, 47.3 + WALL_T, vf, fy, 0, bH, MAT.brick)];
  const vent = (x: number, yf: number) => bx(x - ft(D("ventW") / 2), x + ft(D("ventW") / 2), yf - ft(0.6), yf - ft(0.05), D("ventZ"), D("ventZ") + D("ventH"), MAT.black);
  const bayFace = 19.9 - ft(2); // bay knee wall centreline 19.9, 4 in thick
  add({ mark: "X-BRICK", name: "Brick knee wall veneer", type: "Red brick veneer, 24 in, under the front windows", category: "generic", boxes: brick });
  add({ mark: "X-VENTS", name: "Brick vents", type: "Black vents in the brick knee wall (decorative or old; slab-on-grade, no crawlspace)", category: "generic",
    boxes: [vent(29.6, vf), vent(37.3, bayFace), vent(44.4, vf)] });

  // ── Service on the garage east wall: meter, grey box, conduit and mast ──
  const ex = 20.1 + WALL_T; // garage east wall outside face
  const mY = D("meterY"), mZ = D("meterZ");
  add({ mark: "X-METER", name: "Electric meter", type: "Meter base 9x13 in with a glass meter", category: "electrical_equipment",
    boxes: [bx(ex + 0.005, ex + ft(4), mY - ft(4.5), mY + ft(4.5), mZ - 6.5, mZ + 6.5, MAT.grey)],
    cyls: [] , exts: [{ on: "front", pts: Array.from({ length: 16 }, (_, i) => [mY + ft(3.2 * Math.cos(i * Math.PI / 8)), mZ + 1 + 3.2 * Math.sin(i * Math.PI / 8)] as [number, number]), from: ex + ft(4.05), to: ex + ft(7.5), mat: MAT.glass }] });
  add({ mark: "X-DISC", name: "Grey box beside the meter", type: "Grey enclosure (main disconnect or panel? ask Mike)", category: "electrical_equipment",
    boxes: [bx(ex + 0.005, ex + ft(4), D("boxY") - ft(D("boxW") / 2), D("boxY") + ft(D("boxW") / 2), D("boxZ") - D("boxH") / 2, D("boxZ") + D("boxH") / 2, MAT.grey)] });
  const md = D("mastDia");
  add({ mark: "X-MAST", name: "Service mast", type: `${md} in mast up the wall and through the garage eave, weatherhead on top`, category: "electrical_equipment",
    cyls: [{ axis: "z", x: ex + ft(md / 2 + 0.3), y: mY, z0: mZ + 6.6, z1: D("mastTop"), dia: md, mat: MAT.steel }],
    boxes: [bx(ex + ft(0.3), ex + ft(md + 2.5), mY - ft(1.5), mY + ft(1.5), D("mastTop") + 0.05, D("mastTop") + 4, MAT.black)] });

  // ── East side: heat-pump outdoor unit, line-set cover, bump-out, cedar band ──
  const wx = 47.3 + WALL_T; // east wall outside face
  const hpx0 = wx + ft(D("hpGap")), hpx1 = hpx0 + ft(D("hpD")), hpy1 = D("hpY1"), hpy0 = hpy1 - ft(D("hpW")), hz0 = D("hpStand") + D("hpFeet");
  // The Oct 2026 install: a Moovair Myriad 3-ton multi-zone, outdoor unit MXHSA3652AV1, on a poly/concrete pad with an
  // outdoor disconnect beside it. Body and clearances from the maker (Moovair submittal / install manual). The fan faces
  // east (the part's front); the maker's right side (valves, electrical cover) is the north end, toward the bump-out (the
  // part's +y, so its "left" face); the maker's left side is the south end (the part's "right").
  add({ mark: "X-HP", name: "Heat pump outdoor unit (MXHSA3652AV1)", type: `Moovair Myriad MXHSA3652AV1 outdoor unit (Oct 2026), ${D("hpW")} W x ${D("hpH")} H x ${D("hpD")} D in, ${D("hpLb")} lb, on its pad (Moovair submittal / install manual)`, category: "mechanical_equipment",
    boxes: [bx(hpx0, hpx1, hpy0, hpy1, hz0, hz0 + D("hpH"), MAT.white), bx(hpx0 + ft(1), hpx1 - ft(1), hpy0 + ft(3), hpy1 - ft(3), D("hpStand"), hz0 - 0.02, MAT.black), // its feet
      bx(hpx1, hpx1 + ft(0.6), hpy0 + ft(2), hpy0 + ft(20), hz0 + 4, hz0 + D("hpH") - 4, MAT.black)], // fan grille, east face
    clear: [
      { id: "airflow", name: "Front, fan discharge: 20 in (maker)", purpose: "keep_out", face: "front", depthIn: D("hpClearFront") },
      { id: "service", name: "Valve side, service: 14 in (maker)", purpose: "service_access", face: "left", depthIn: D("hpClearService") },
      { id: "side", name: "Left side: 4 in (maker)", purpose: "keep_out", face: "right", depthIn: D("hpClearSide") },
      { id: "back", name: "Back, to the wall: 4 in (maker)", purpose: "keep_out", face: "back", depthIn: D("hpClearBack") },
      { id: "top", name: "Top: 20 in (maker)", purpose: "keep_out", face: "top", depthIn: D("hpClearTop") },
    ] });
  const po = ft(D("hpPadOver"));
  add({ mark: "X-HP-PAD", name: "Heat pump pad", type: "Poly/concrete equipment pad under the outdoor unit", category: "generic",
    boxes: [bx(Math.max(wx + 0.003, hpx0 - po), hpx1 + po, hpy0 - po, hpy1 + po, 0, D("hpStand") - 0.05, MAT.grey)] });
  add({ mark: "X-HP-DISC", name: "Heat pump disconnect", type: "Outdoor safety disconnect for the heat pump (spot and size are stand-ins)", category: "electrical_equipment",
    boxes: [bx(wx + 0.003, wx + ft(4), hpy0 - ft(6) - ft(D("hpDiscW")), hpy0 - ft(6), D("hpDiscZ"), D("hpDiscZ") + D("hpDiscH"), MAT.grey)] });
  const lsw = ft(D("linesetW")), lsy0 = hpy1 + ft(1.5), lsy1 = lsy0 + lsw;
  derived.serviceSideGapIn = Math.round((D("bumpY0") - hpy1) * 12 * 10) / 10;
  add({ mark: "X-LINESET", name: "Line-set cover", type: "White line-set cover, unit to the eave", category: "mechanical_equipment",
    boxes: [bx(wx + 0.003, wx + ft(3), lsy0, lsy1, hz0 + 8, eave - 0.5, MAT.white), bx(wx + 0.003, hpx0 + ft(2), hpy1 + 0.003, lsy0 - 0.003, hz0 + 8, hz0 + 12, MAT.white)] });
  const by0 = D("bumpY0"), by1 = by0 + ft(D("bumpW")), bxo = wx + ft(D("bumpD"));
  add({ mark: "X-BUMP", name: "Side bump-out", type: `Bump-out ${D("bumpW")} in wide, ${D("bumpD")} in deep, vertical board, own shed roof`, category: "generic",
    boxes: [bx(wx + 0.003, bxo, by0, by1, 0.5, D("bumpEave"), MAT.cedar), bx(bxo - ft(0.75), bxo, by0 + ft(1), by0 + ft(4), 0.5, D("bumpEave") - 0.05, MAT.white)] });
  const bandZ0 = eave - D("bandH");
  const bandGaps: [number, number][] = [[lsy0 - 0.05, lsy1 + 0.05], [by0 - ft(4), by1 + ft(4)]];
  const band = [0, 1].flatMap(i => splitY(bx(wx + 0.003, wx + ft(0.6 + 0.3 * i), 22.4, 44.6 + WALL_T, bandZ0 + i * D("bandH") / 2, bandZ0 + (i + 1) * D("bandH") / 2 - 0.2, MAT.cedar), bandGaps));
  add({ mark: "X-BAND", name: "Cedar band, east wall", type: "Horizontal rough cedar band under the soffit", category: "generic", boxes: band });

  // ── Fences and gates ──
  const fH = D("fenceH"), fT = ft(1), postW = ft(3.5);
  const fence = (mark: string, name: string, a: [number, number], b: [number, number], gaps: [number, number][] = []) => {
    const alongX = Math.abs(a[1] - b[1]) < 1e-9, lo = Math.min(alongX ? a[0] : a[1], alongX ? b[0] : b[1]), hi = Math.max(alongX ? a[0] : a[1], alongX ? b[0] : b[1]);
    const c = alongX ? a[1] : a[0];
    const boxes: WBox[] = [];
    const seg = (s0: number, s1: number, z0: number, z1: number, th: number, mat = MAT.fence) => boxes.push(alongX ? bx(s0, s1, c - th / 2, c + th / 2, z0, z1, mat) : bx(c - th / 2, c + th / 2, s0, s1, z0, z1, mat));
    const n = Math.max(1, Math.ceil((hi - lo) / D("postSpacing")));
    const posts = [...Array.from({ length: n + 1 }, (_, i) => lo + (hi - lo) * i / n).filter(p => !gaps.some(([g0, g1]) => p > g0 - postW && p < g1 + postW)), ...gaps.flat()];
    for (const p of [...new Set(posts.map(v => Math.round(v * 1000) / 1000))]) seg(p - postW / 2, p + postW / 2, 0.5, fH + 4, postW);
    const solid: [number, number][] = [];
    let s = lo;
    for (const [g0, g1] of [...gaps].sort((x, y) => x[0] - y[0])) { solid.push([s, g0]); s = g1; }
    solid.push([s, hi]);
    for (const [s0, s1] of solid) {
      const cuts = [...new Set(posts.filter(p => p > s0 && p < s1))].sort((x, y) => x - y);
      let q = s0;
      for (const p of [...cuts, s1]) { if (p - postW / 2 - (q + postW / 2) > 0.05) seg(q + postW / 2, p - postW / 2, 3, fH, fT); q = p; }
    }
    add({ mark, name, type: `${fH / 12} ft dark-stained board fence`, category: "generic", boxes });
  };
  const F = D("driveFront");
  fence("X-FENCE-W", "West fence (lot line side)", [D("gravelX0"), F + 10], [D("gravelX0"), MN]);
  const wg0 = D("westGateX0"), wg1 = wg0 + ft(D("westGateW"));
  fence("X-FENCE-WX", "Fence across the gravel pad", [D("gravelX0") + 0.35, D("crossFenceY")], [-WALL_T - ft(4.5), D("crossFenceY")], [[wg0, wg1]]);
  const ag0 = D("archGateX0"), ag1 = ag0 + ft(D("archGateW"));
  fence("X-FENCE-EF", "Front fence from the house corner", [47.3 + WALL_T + ft(2), D("frontFenceY")], [D("eastFenceX"), D("frontFenceY")], [[ag0, ag1]]);
  fence("X-FENCE-E", "East side-yard fence", [D("eastFenceX"), D("frontFenceY") + ft(4)], [D("eastFenceX"), MN]);
  // Gates: a flat-top gate in the west cross fence, the arched gate in the east front fence (front-view profile).
  const fy0 = D("crossFenceY");
  add({ mark: "X-GATE-W", name: "West gate", type: `${D("westGateW")} in board gate`, category: "generic",
    boxes: [bx(wg0 + postW / 2 + ft(0.5), wg1 - postW / 2 - ft(0.5), fy0 - fT / 2, fy0 + fT / 2, 3, fH, MAT.fence)] });
  const ffy = D("frontFenceY"), rise = D("archRise"), aw = ag1 - ag0 - postW - ft(1), ax0 = ag0 + postW / 2 + ft(0.5);
  const arch: [number, number][] = [[ax0, 3], [ax0 + aw, 3]];
  for (let i = 16; i >= 0; i--) { const u = i / 16; arch.push([ax0 + aw * u, fH + rise * Math.sin(Math.PI * u)]); }
  add({ mark: "X-GATE-E", name: "Arched gate", type: `${D("archGateW")} in arched-top board gate`, category: "generic",
    exts: [{ on: "side", pts: arch, from: ffy - fT / 2, to: ffy + fT / 2, mat: MAT.fence }],
    boxes: [bx(ax0 + ft(2), ax0 + aw - ft(2), ffy - fT / 2 - ft(0.8), ffy - fT / 2 - 0.003, 10, 14, MAT.fence), bx(ax0 + ft(2), ax0 + aw - ft(2), ffy - fT / 2 - ft(0.8), ffy - fT / 2 - 0.003, fH - 12, fH - 8, MAT.fence)] });

  return { pieces, derived };
}

// Site slabs (plan polygons, ft): driveway, gravel pad, walkway, lawn, front bed, side-yard grass.
function siteSlabs() {
  const F = D("driveFront"), dx0 = D("driveX0"), dx1 = D("driveX1"), gx0 = D("gravelX0"), wk1 = D("walkX1"), bed = D("bedY");
  const yF = -WALL_T; // garage front face
  return [
    { mark: "SITE-DRIVE", name: "Asphalt driveway", mat: MAT.asphalt, t: 3, pts: [[dx0, F], [dx1, F], [dx1, yF], [dx0, yF]] },
    { mark: "SITE-GRAVEL", name: "Gravel parking pad", mat: MAT.gravel, t: 3, pts: [[gx0 + 0.3, F], [dx0, F], [dx0, D("crossFenceY") - 0.3], [gx0 + 0.3, D("crossFenceY") - 0.3]] },
    { mark: "SITE-WALK", name: "Asphalt walkway to the entry", mat: MAT.asphalt, t: 3, pts: [[20.1 + WALL_T, yF], [wk1, yF], [wk1, 21.75], [20.1 + WALL_T, 21.75]] },
    { mark: "SITE-LAWN", name: "Front lawn", mat: MAT.lawn, t: 2, pts: [[dx1, F], [D("lawnX1"), F], [D("lawnX1"), bed], [wk1, bed], [wk1, yF], [dx1, yF]] },
    { mark: "SITE-BED", name: "Front bed (clipped shrubs)", mat: MAT.mulch, t: 2, pts: [[wk1, bed], [47.5, bed], [47.5, 21.15], [41.25, 21.15], [39.5, 19.55], [35.1, 19.55], [33.35, 21.15], [26.35, 21.15], [26.35, 21.75], [wk1, 21.75]] },
    { mark: "SITE-SIDEYARD", name: "East side yard (grass path)", mat: MAT.lawn, t: 2, pts: [[49.7, D("frontFenceY") + 0.2], [D("eastFenceX") - 0.2, D("frontFenceY") + 0.2], [D("eastFenceX") - 0.2, D("mainEaveN")], [49.7, D("mainEaveN")]] },
  ];
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The script
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
interface Captured { derived: Record<string, number>; changes: string[]; report?: unknown }
function makeScript(before: ModelState, out: Captured) {
  return defineScript({
    kind: "layout",
    reads: { all: true },
    parameters: {},
    run(ctx) {
      const level = ctx.model.levels().find(l => l.kind === "level")!.id;
      const el = (id: string) => (before.elements as any)[id];
      for (const id of [ID.roof, ID.bayCentre, ID.garDoor, ID.frontDoor, ID.garEastWall]) if (!el(id)) throw new Error(`Expected ${id} in the starting model`);
      const P = (x: number, y: number) => ({ x: units.ft(x), y: units.ft(y) });
      const rect = (x0: number, x1: number, y0: number, y1: number) => [P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)];
      const eave = D("eaveZ"), W0 = D("westEave"), GE = D("garageEaveE"), GS = D("garageEaveS"), GY = D("gableEdgeY");

      // ── Roofs: the old roof is one hip over the L's bounding box (49 x 60 ft, lawn included). Same id, now the main hip. ──
      const old = el(ID.roof);
      const roofVals = { "material.top_id": old.values?.["material.top_id"] ?? MAT.shingle, "material.bottom_id": old.values?.["material.bottom_id"] ?? MAT.soffit };
      ctx.edit({ type: "delete_elements", ids: [ID.roof], policy: "refuse" } as any);
      building.roof(ctx, { id: ID.roof, level, form: "hip", slopeRise: D("mainPitch") / 12, baseOffset: units.in(eave), thickness: units.in(D("roofT")), material: MAT.shingle, values: roofVals,
        points: rect(W0, D("mainEaveE"), D("mainEaveS"), D("mainEaveN")), label: "Main hip roof" } as any);
      out.changes.push(`Roof ${ID.roof}: was one ${(old.slope.rise * 12).toFixed(0)}:12 hip over the whole L's bounding box (${((Math.max(...old.outline.map((p: any) => p.x)) - Math.min(...old.outline.map((p: any) => p.x))) / 304.8).toFixed(1)} x ${((Math.max(...old.outline.map((p: any) => p.y)) - Math.min(...old.outline.map((p: any) => p.y))) / 304.8).toFixed(1)} ft, so it also roofed the front lawn east of the garage). Now the main hip only, x ${W0}..${D("mainEaveE")} y ${D("mainEaveS")}..${D("mainEaveN")} ft, ${D("mainPitch")}:12; same id.`);
      building.roof(ctx, { id: "roof-x-garage-gable", level, form: "gable", slopeRise: D("garagePitch") / 12, slopeDirectionDeg: 0, baseOffset: units.in(eave), thickness: units.in(D("roofT")), material: MAT.shingle, values: roofVals,
        points: rect(W0, GE, GY, D("garageRoofBack")), label: "Garage gable roof" } as any);
      building.roof(ctx, { id: "roof-x-garage-skirt", level, form: "hip", slopeRise: D("garagePitch") / 12, baseOffset: units.in(eave), thickness: units.in(D("roofT")), material: MAT.shingle, values: roofVals,
        points: rect(W0, GE, GS, GS + 2 * (GY - GS)), label: "Garage skirt (Dutch-gable hip)" } as any);
      const wx = 47.3 + WALL_T, bxo = wx + ft(D("bumpD")), by0 = D("bumpY0"), by1 = by0 + ft(D("bumpW"));
      building.roof(ctx, { id: "roof-x-bump", level, form: "shed", slopeRise: D("garagePitch") / 12, slopeDirectionDeg: 180, baseOffset: units.in(D("bumpEave")), thickness: units.in(4), material: MAT.shingle, values: roofVals,
        points: rect(wx + 0.01, bxo + ft(2.4), by0 - ft(3), by1 + ft(3)), label: "Bump-out shed roof" } as any);
      out.changes.push("Added roofs: garage gable (5:12, ridge north-south, ends where it dies into the main hip), the hipped skirt across the garage front (Dutch-gable look), and the bump-out's shed roof.");

      // ── Openings on the facade ──
      const bay = el(ID.bayCentre);
      const bayHost = bay.hostId, bayWall = el(bayHost);
      const along = Math.hypot(bay.position.x - bayWall.start.x, bay.position.y - bayWall.start.y);
      ctx.edit({ type: "delete_elements", ids: [ID.bayCentre], policy: "refuse" } as any);
      building.window(ctx, { id: ID.bayCentre, wall: bayHost, along: units.mm(along), width: units.in(D("bayCentreW")), height: units.in(D("bayH")), sill: units.mm(bay.values["opening.sill_mm"]),
        partitioning: "SINGLE_PANEL", external: true, material: bay.values["material.id"], mark: "BAY-C" } as any);
      out.changes.push(`Bay centre window ${ID.bayCentre}: ${(bay.width / 25.4).toFixed(0)} -> ${D("bayCentreW")} in wide (same centre, sill 24, head 84); mark BAY-C. Re-created with the same id (Mutiny has no resize for an opening).`);
      const gwall = el(ID.garEastWall); const gLen = Math.hypot(gwall.end.x - gwall.start.x, gwall.end.y - gwall.start.y) / 304.8;
      for (const [i, y] of [[1, D("garSideWin1Y")], [2, D("garSideWin2Y")]] as const) {
        building.window(ctx, { id: `window-x-gar-e${i}`, wall: ID.garEastWall, along: units.ft(gwall.start.y / 304.8 - y), width: units.in(D("garSideWinW")), height: units.in(D("garSideWinH")), sill: units.in(D("garSideWinSill")),
          partitioning: "SINGLE_PANEL", external: true, material: MAT.glass, mark: `GAR-E${i}` } as any);
      }
      out.changes.push(`Added two narrow screened windows GAR-E1, GAR-E2 (${D("garSideWinW")}x${D("garSideWinH")}, sill ${D("garSideWinSill")}) on the garage east wall (${gLen.toFixed(1)} ft) at y ${D("garSideWin1Y")} and ${D("garSideWin2Y")} ft (photo 4). The old model had no openings on that wall.`);
      ctx.edit({ type: "set_element_values", elementIds: [ID.garDoor, ID.frontDoor], values: { "material.id": MAT.white } } as any);
      out.changes.push("Garage door GAR and entry door FRONT: material white (were default). Sizes and positions kept: GAR 16x7 centred at x 10.1 matches photo 2 (piers 2.5-2.7 ft each side); FRONT 36x80 with the 14 in SIDELITE on its east side matches the glass right of the knob in photos 1-2.");

      // ── Parts ──
      const { pieces, derived } = design(before);
      out.derived = derived;
      const types: { typeId: string; definition: any }[] = [];
      const placements: { typeId: string; mark: string; x: number; y: number }[] = [];
      const I = (v: number) => units.in(v);
      for (const pc of pieces) {
        const boxes = (pc.boxes ?? []).map(shrink).filter(b => b.x1 > b.x0 && b.y1 > b.y0 && b.z1 > b.z0);
        // Part origin: centre of all its geometry in plan.
        const xs: number[] = [], ys: number[] = [];
        for (const b of boxes) { xs.push(b.x0, b.x1); ys.push(b.y0, b.y1); }
        for (const e of pc.exts ?? []) {
          if (e.on === "plan") for (const [x, y] of e.pts) { xs.push(x); ys.push(y); }
          if (e.on === "side") { for (const [x] of e.pts) xs.push(x); ys.push(e.from, e.to); }
          if (e.on === "front") { for (const [y] of e.pts) ys.push(y); xs.push(e.from, e.to); }
        }
        for (const c of pc.cyls ?? []) { xs.push(c.x); ys.push(c.y); }
        const ox = (Math.min(...xs) + Math.max(...xs)) / 2, oy = (Math.min(...ys) + Math.max(...ys)) / 2;
        const b = parts.part(pc.name, { type: pc.type, category: pc.category });
        for (const q of boxes) b.box({ length: I((q.x1 - q.x0) * 12), width: I((q.y1 - q.y0) * 12), height: I(q.z1 - q.z0) },
          { x: I(((q.x0 + q.x1) / 2 - ox) * 12), y: I(((q.y0 + q.y1) / 2 - oy) * 12), base: I(q.z0), ...(q.mat ? { material: q.mat } : {}) });
        for (const e of pc.exts ?? []) {
          const pts = e.pts.map(([u, v]) => e.on === "plan" ? [I((u - ox) * 12), I((v - oy) * 12)] : e.on === "side" ? [I((u - ox) * 12), I(v)] : [I((u - oy) * 12), I(v)]) as [any, any][];
          const [f, t] = e.on === "plan" ? [I(e.from), I(e.to)] : e.on === "side" ? [I((e.from - oy) * 12), I((e.to - oy) * 12)] : [I((e.from - ox) * 12), I((e.to - ox) * 12)];
          b.extrude(parts.polygon(pts), { on: e.on, from: f, to: t, ...(e.mat ? { material: e.mat } : {}) });
        }
        for (const c of pc.cyls ?? []) b.cylinder({ diameter: I(c.dia), length: I(c.z1 - c.z0), axis: "z" }, { x: I((c.x - ox) * 12), y: I((c.y - oy) * 12), z: I((c.z0 + c.z1) / 2), ...(c.mat ? { material: c.mat } : {}) });
        for (const z of pc.clear ?? []) b.clearance({ id: z.id, name: z.name, purpose: z.purpose, face: z.face, depth: I(z.depthIn) });
        const typeId = `chester.exterior.${pc.mark.toLowerCase()}`;
        // Outside the envelope: the placement lint's own "site" flag, so it doesn't call a fence "outside the building".
        if (!INSIDE.has(pc.mark)) b.param("site", { label: "Site (outside the building)", value: true });
        types.push({ typeId, definition: b.build() });
        placements.push({ typeId, mark: pc.mark, x: ox, y: oy });
      }
      ctx.edit({ type: "save_part_types", label: "519 Chester exterior twin (from the 11 Dec photos)", types } as any);
      for (const p of placements) ctx.edit({ type: "place_part", partId: `part-x-${p.mark.toLowerCase()}`, typeId: p.typeId, levelId: level, position: { x: p.x * 304.8, y: p.y * 304.8 }, rotationDeg: 0, mark: p.mark } as any);

      // ── Site slabs ──
      for (const s of siteSlabs()) building.floor(ctx, { id: `slab-x-${s.mark.toLowerCase()}`, level, points: s.pts.map(([x, y]) => P(x, y)), thickness: units.in(s.t), material: s.mat, values: { mark: s.mark }, label: s.name } as any);

      // ── Saved views for the renders ──
      const MM = 304.8, IN = 25.4;
      const box = (x0: number, x1: number, y0: number, y1: number, z0In: number, z1In: number) => ({
        center: { x: ((x0 + x1) / 2) * MM, y: ((y0 + y1) / 2) * MM, z: ((z0In + z1In) / 2) * IN },
        halfSize: { x: ((x1 - x0) / 2) * MM, y: ((y1 - y0) / 2) * MM, z: ((z1In - z0In) / 2) * IN }, rotationDeg: 0 });
      const cam = (eye: [number, number, number], target: [number, number, number], fovDeg: number, orthoHeightMm: number) => ({
        eye: { x: eye[0] * MM, y: eye[1] * MM, z: eye[2] * IN }, target: { x: target[0] * MM, y: target[1] * MM, z: target[2] * IN }, up: { x: 0, y: 0, z: 1 }, fovDeg, orthoHeightMm });
      const site = box(-16, 64, -36, 62, -12, 300);
      const V = [
        { viewId: "view-x-front", name: "Exterior twin - front, square-on (like photo 2)", camera: cam([23.6, -62, 66], [23.6, 20, 110], 40, 30 * MM), projection: "perspective", cropBox: site, hide: [] as string[] },
        { viewId: "view-x-front-left", name: "Exterior twin - 3/4 from the front-left", camera: cam([-9, -44, 190], [17, 12, 80], 45, 30 * MM), projection: "perspective", cropBox: site, hide: [] as string[] },
        { viewId: "view-x-east", name: "Exterior twin - east side: meter and heat pump", camera: cam([70, -8, 160], [35, 25, 60], 50, 30 * MM), projection: "perspective", cropBox: site, hide: ["part-x-x-fence-ef", "part-x-x-gate-e"] },
      ];
      for (const v of V) {
        ctx.edit({ type: "create_3d_view", viewId: v.viewId, name: v.name, camera: v.camera, projection: v.projection, cropBox: v.cropBox, cropView: true, showCropBox: false } as any);
        ctx.edit({ type: "set_view_properties", viewId: v.viewId, props: { visualStyle: "realistic", detailLevel: "fine", ...(v.hide.length ? { hiddenElementIds: v.hide } : {}) } } as any);
      }
      out.report = checks.clashReport(ctx, { types: ["hard", "clearance", "placement", "dedicated_space"], detail: "full", maxFindings: 200 });
      ctx.report("Exterior clash report", out.report as any);
      ctx.label("519 Chester: exterior twin from the street and yard photos");
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Runner
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const here = path.dirname(fileURLToPath(import.meta.url));
const shared = path.resolve(here, "../../../..", "CHESTER-REAL", "model");
const args = process.argv.slice(2).filter(a => !a.startsWith("--"));
const inFile = args[0] ?? path.join(shared, "kitchen", "chester-kitchen.model.json");
const outFile = args[1] ?? path.join(shared, "exterior", "chester-exterior.model.json");

installFirstPartyAddOns();
if (!partGeometryReady()) setPartMeshProvider(new MeshCache(await loadManifoldEngine()));
const before: ModelState = JSON.parse(fs.readFileSync(inFile, "utf8"));

const CHECK = { types: ["hard", "clearance", "placement", "dedicated_space"], detail: "full", maxFindings: 200 } as const;
const words = (m: ModelState) => (f: any) => `${f.severity} ${f.rule}: ${f.message} [${(f.elementIds ?? []).map((id: string) => (m.elements as any)[id]?.mark || id).join(", ")}]`;
const summarise = (m: ModelState) => { const r: any = evaluateClashReport(m, CHECK as any); return { total: r.total, bySeverity: r.by_severity, byRule: r.by_rule, findings: (r.findings ?? []).map(words(m)) }; };
const b4 = summarise(before);

const features = Object.values(PROTOCOL_FEATURES) as string[];
const captured: Captured = { derived: {}, changes: [] };
const script = makeScript(before, captured);
const outp = await runScript(script, { slice: sliceModel(before, script.manifest.reads, [], features), values: {}, scriptHash: "chester:exterior-twin" });
if (outp.kind !== "edits") throw new Error(`exterior-twin returned ${outp.kind}: ${JSON.stringify(outp).slice(0, 2000)}`);
let m = before;
const feat = new Set(features);
for (const batch of outp.batches) {
  const r = withUpgradePolicy(f => feat.has(f), () => executeCommand(m, batch));
  if (!r.ok) throw new Error(`${batch.type}: ${r.error.message}`);
  m = { ...r.model, revision: (m.revision + 1) as Revision };
}
const after = summarise(m);

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify({ ...m, revision: 0 })); // revision 0, like the models it stacks on
const report = { input: path.relative(shared, inFile), output: path.relative(shared, outFile), derived: captured.derived, changes: captured.changes, dims: DIM_ROWS,
  clash: { before: b4, after } };
fs.writeFileSync(path.join(path.dirname(outFile), "exterior-twin.report.json"), JSON.stringify(report, null, 2));
console.log("derived:", captured.derived);
for (const c of captured.changes) console.log(" -", c);
console.log(`clash before: ${b4.total}`); for (const f of b4.findings) console.log("   ", f);
console.log(`clash after:  ${after.total}`, after.byRule); for (const f of after.findings) console.log("   ", f);
console.log(`in-script checks.clashReport: ${(captured.report as any)?.total} finding(s)`);
console.log(`wrote ${outFile}`);
