// 519 Chester kitchen twin: the kitchen U as it stands in Mike's 11 Dec photos, with the new dishwasher rough-in detailed.
//   node --import tsx apps/chester-designer/scripts/kitchen-twin.mts [in.model.json] [out.model.json]
// Reads CHESTER-REAL/model/chester-dressed.model.json (never writes it) and writes CHESTER-REAL/model/kitchen/
// chester-kitchen.model.json plus kitchen-twin.report.json beside it. Re-runnable: same input, same output.
//
// What it does: removes the six symbol-only K-* boxes, builds every cabinet as real panels (sides, decks, face frames,
// toe kicks, shelves; doors are off for painting, so every bay is open), the counters (the peninsula's curved end is a
// real arc), sink, range, hood, fridge, uppers, soffit, luminous ceiling, electrical boxes, the existing sink waste and
// floor copper, and the NEW dishwasher supply and drain hose. Every pipe that crosses a cabinet panel gets a hole cut
// in that panel at the crossing (hole saw size per run), and each crossing is reported as a penetration point.
// Then Mutiny's own clash report runs on the whole house, before and after.
//
// Units: plan positions in FEET in the house frame (+y north, +x east); heights and sizes in INCHES above the floor.
// Every number Mike might tape-measure is in DIM below: change it and re-run.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { executeCommand, partGeometryReady, setPartMeshProvider, withUpgradePolicy, type ModelState, type Revision } from "@permitzip/bim-kernel";
import { loadManifoldEngine, MeshCache } from "@permitzip/bim-geometry";
import { checks, defineScript, evaluateClashReport, parts, routes, runScript, sliceModel, units } from "@permitzip/bim-script";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { PROTOCOL_FEATURES } from "@permitzip/bim-sync";
import { TWIN_TAG, packFrame, type Frame, type TwinTag } from "../src/kitchen-model";

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// DIMENSIONS. src: "model" = read from the traced house; "photo" = estimated from the 11 Dec photos (tape it);
// "std" = a standard size assumed (tape it); "design" = a choice for the new work (change freely); "taped" = Mike's
// tape in the kitchen, 11 Dec (these beat the photos and the traced walls).
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
type Src = "model" | "photo" | "std" | "design" | "derived" | "taped";
// Mike's tape, 11 Dec. Along the north (sink) wall, from the east wall going west: 89 in to the peninsula counter's
// kitchen edge, 116 in to its family-room edge (a 27 in top), 131 in to the end of the breakfast bar. The east (range)
// wall: 121 in end to end. Read from the west end instead, 89 in would land past the window's centre, so the east
// reading is the one that fits.
const TAPE = { toCounter: 89, toCounterFar: 116, toBarEnd: 131, rangeWall: 121 };
const NORTH_FACE = 54.45, EAST_FACE = 45.65, OLD_SOUTH_FACE = 44.7875, COUNTER_LIP = 1.5;
interface Row { key: string; value: number; unit: "ft" | "in"; src: Src; note: string }
export const DIM_ROWS: Row[] = [
  // Frame (from the house model)
  { key: "tapeToCounter", value: TAPE.toCounter, unit: "in", src: "taped", note: "north wall, east wall to the peninsula counter's kitchen edge" },
  { key: "tapeToCounterFar", value: TAPE.toCounterFar, unit: "in", src: "taped", note: "north wall, east wall to the peninsula counter's family-room edge (27 in top)" },
  { key: "tapeToBarEnd", value: TAPE.toBarEnd, unit: "in", src: "taped", note: "north wall, east wall to the end of the breakfast bar (15 in past the top; modelled flush, height not taped)" },
  { key: "tapeRangeWall", value: TAPE.rangeWall, unit: "in", src: "taped", note: "east (range) wall, end to end (the traced walls gave 115.95)" },
  { key: "northFace", value: NORTH_FACE, unit: "ft", src: "model", note: "inside face of the north (window) wall" },
  { key: "eastFace", value: EAST_FACE, unit: "ft", src: "model", note: "inside face of the east wall" },
  { key: "southFace", value: NORTH_FACE - TAPE.rangeWall / 12, unit: "ft", src: "taped", note: "inside face of the kitchen's south partition: moved 5.05 in south from the traced 44.79 ft so the range wall is the taped 121 in" },
  { key: "windowCentre", value: 41.0, unit: "ft", src: "model", note: "north window centre (re-read from the model each run)" },
  { key: "peninsulaKitchenFace", value: EAST_FACE - (TAPE.toCounter + COUNTER_LIP) / 12, unit: "ft", src: "taped", note: "peninsula's kitchen (east) cabinet face: the taped counter edge less the 1.5 in lip (the old K-PENINSULA box had 37.48, 7.5 in further west)" },
  { key: "ceiling", value: 96, unit: "in", src: "model", note: "ceiling height (8 ft)" },
  // Base cabinets
  { key: "baseBox", value: 34.5, unit: "in", src: "std", note: "base cabinet box height" },
  { key: "counterT", value: 1.5, unit: "in", src: "photo", note: "laminate top thickness (top at 36 in)" },
  { key: "baseDepth", value: 24, unit: "in", src: "std", note: "base cabinet depth incl. face frame" },
  { key: "counterDepth", value: 25.5, unit: "in", src: "std", note: "counter depth (1.5 in front overhang)" },
  { key: "toeH", value: 4, unit: "in", src: "photo", note: "toe kick height" },
  { key: "toeSet", value: 3, unit: "in", src: "std", note: "toe kick setback" },
  { key: "panel", value: 0.75, unit: "in", src: "std", note: "cabinet side / deck / shelf thickness" },
  { key: "stile", value: 1.5, unit: "in", src: "photo", note: "face-frame stile and rail width" },
  // North run (west to east)
  { key: "sinkBaseW", value: 48, unit: "in", src: "photo", note: "sink base width, centred on the window" },
  { key: "westBayShelf", value: 16, unit: "in", src: "photo", note: "west-end bay shelf height (pull it for the work)" },
  { key: "sinkW", value: 33, unit: "in", src: "std", note: "double-bowl drop-in sink, width" },
  { key: "sinkD", value: 22, unit: "in", src: "std", note: "sink front-to-back" },
  { key: "sinkSetback", value: 2, unit: "in", src: "photo", note: "sink rim back from the counter front" },
  { key: "bowlW", value: 14.25, unit: "in", src: "std", note: "each bowl, inside width" },
  { key: "bowlD", value: 18, unit: "in", src: "std", note: "each bowl, front-to-back" },
  { key: "bowlDeep", value: 8, unit: "in", src: "std", note: "bowl depth (bottom at 28 in)" },
  // East leg (north to south)
  { key: "eastCornerHidden", value: 24, unit: "in", src: "std", note: "corner square behind the north run" },
  { key: "rangeW", value: 30, unit: "in", src: "photo", note: "slide-in electric range" },
  { key: "rangeD", value: 26, unit: "in", src: "std", note: "range depth (stands 2 in proud)" },
  { key: "drawerW", value: 24, unit: "in", src: "photo", note: "4-drawer base (photo shows 24, not the old 18)" },
  { key: "fridgeW", value: 29.5, unit: "in", src: "photo", note: "top-freezer fridge width" },
  { key: "fridgeD", value: 30, unit: "in", src: "std", note: "fridge depth incl. doors" },
  { key: "fridgeH", value: 67, unit: "in", src: "photo", note: "fridge height" },
  { key: "fridgeGap", value: 0.25, unit: "in", src: "design", note: "gap fridge-to-wall and fridge-to-drawer base" },
  // Peninsula (north to south)
  { key: "peninsulaLen", value: 72, unit: "in", src: "photo", note: "peninsula cabinet run" },
  { key: "penCorner", value: 24, unit: "in", src: "std", note: "blind corner module under the north run's west end" },
  { key: "dwBayW", value: 24, unit: "in", src: "photo", note: "dishwasher bay clear width" },
  { key: "dwBayH", value: 34.5, unit: "in", src: "photo", note: "dishwasher bay clear height (no cabinet floor)" },
  { key: "endPanel", value: 0.75, unit: "in", src: "photo", note: "oak veneer end panel on ply (the bay's back)" },
  { key: "overhangWest", value: TAPE.toBarEnd - TAPE.toCounter - COUNTER_LIP - 24, unit: "in", src: "taped", note: "top past the end panel to the family room: the 27 in top's 1.5 in plus the 15 in breakfast bar" },
  { key: "overhangSouth", value: 1.5, unit: "in", src: "photo", note: "counter past the cabinets at the south end" },
  { key: "endRadius", value: 12, unit: "in", src: "photo", note: "curved south-west corner of the peninsula top" },
  { key: "corbelDeep", value: 8, unit: "in", src: "photo", note: "corbel projection under the overhang" },
  // Uppers
  { key: "upperDepth", value: 12, unit: "in", src: "std", note: "upper depth" },
  { key: "upperBottom", value: 54, unit: "in", src: "photo", note: "upper bottoms above the floor" },
  { key: "upperTop", value: 84, unit: "in", src: "photo", note: "upper tops; drywall soffit above" },
  { key: "upperNW", value: 30, unit: "in", src: "photo", note: "two-shelf open unit left of the window" },
  { key: "upperNE", value: 18, unit: "in", src: "photo", note: "unit right of the window" },
  { key: "upperE18", value: 18, unit: "in", src: "photo", note: "east wall unit south of the corner" },
  { key: "upperPlates", value: 24, unit: "in", src: "photo", note: "plates and glasses unit over the drawer base" },
  { key: "overHoodBottom", value: 66, unit: "in", src: "photo", note: "short two-bay unit over the hood" },
  { key: "overFridgeBottom", value: 72, unit: "in", src: "photo", note: "short unit over the fridge" },
  { key: "valanceH", value: 6, unit: "in", src: "photo", note: "oak scalloped valance over the window" },
  { key: "soffitDepth", value: 13, unit: "in", src: "photo", note: "soffit (bulkhead) depth from the wall" },
  { key: "hoodD", value: 18, unit: "in", src: "std", note: "under-cabinet hood depth" },
  { key: "hoodH", value: 6, unit: "in", src: "std", note: "hood height (under the over-hood unit)" },
  // Appliances and lights
  { key: "dwW", value: 23.5, unit: "in", src: "std", note: "new 24 in built-in dishwasher body width" },
  { key: "dwBodyD", value: 20.75, unit: "in", src: "design", note: "modelled body depth: leaves the 2 in service chase behind it" },
  { key: "dwToeH", value: 4.5, unit: "in", src: "std", note: "space under the DW tub (supply and drain run here)" },
  { key: "tempDwW", value: 21.6, unit: "in", src: "photo", note: "TEMPORARY Danby countertop DW" },
  { key: "tempDwD", value: 19.7, unit: "in", src: "photo", note: "" },
  { key: "tempDwH", value: 17.2, unit: "in", src: "photo", note: "" },
  { key: "lightW", value: 48, unit: "in", src: "photo", note: "luminous ceiling box, east-west" },
  { key: "lightL", value: 72, unit: "in", src: "photo", note: "luminous ceiling box, north-south" },
  { key: "lightT", value: 4, unit: "in", src: "photo", note: "luminous ceiling box depth" },
  // Existing plumbing (photo 3, 4)
  { key: "riserX", value: 40.0, unit: "ft", src: "photo", note: "copper riser with the gate valve, in the sink base's left bay" },
  { key: "riserOff", value: 0.6, unit: "in", src: "photo", note: "existing floor copper, centre off the back wall" },
  { key: "floorCuZ", value: 1.5, unit: "in", src: "photo", note: "existing floor copper centreline height" },
  { key: "gateValveZ", value: 12, unit: "in", src: "photo", note: "existing gate valve" },
  { key: "stubY", value: 51.55, unit: "ft", src: "photo", note: "existing 3/8 stub in the DW bay (north of bay centre)" },
  { key: "stubZ", value: 20, unit: "in", src: "photo", note: "existing stub's brass compression elbow" },
  { key: "trapArmZ", value: 16, unit: "in", src: "photo", note: "trap arm into the wall" },
  { key: "contWasteZ", value: 19, unit: "in", src: "photo", note: "continuous waste across to the tee" },
  { key: "trapBottomZ", value: 12, unit: "in", src: "photo", note: "P-trap bottom" },
  { key: "wyeX", value: 39.45, unit: "ft", src: "photo", note: "wye with cleanout on the trap arm" },
  { key: "trapArmTurnX", value: 39.25, unit: "ft", src: "photo", note: "trap arm turns north into the wall here" },
  { key: "jbY", value: 52.2, unit: "ft", src: "photo", note: "metal junction box, lower right of the bay's back panel" },
  { key: "jbZ", value: 12, unit: "in", src: "photo", note: "junction box centre height" },
  // NEW dishwasher rough-in (design)
  { key: "stopZ", value: 15.75, unit: "in", src: "design", note: "new 1/4-turn dual-outlet stop on the hot riser (DW outlet height)" },
  { key: "supplyOff", value: 1.25, unit: "in", src: "design", note: "new 3/8 supply, centre off the back faces" },
  { key: "supplyZ", value: 9.5, unit: "in", src: "design", note: "new supply height through the cabinets: 6 in over the DW 90 (Mutiny's shortest 3/8 copper leg is 5-15/16 in)" },
  { key: "dwElbowZ", value: 3, unit: "in", src: "design", note: "DW 90 elbow at the bay's rear-left (low, under the tub; check the DW install guide)" },
  { key: "dwElbowFromSouth", value: 2, unit: "in", src: "design", note: "DW 90 elbow, off the bay's south side" },
  { key: "drainOff", value: 1.6, unit: "in", src: "design", note: "drain hose, centre off the back faces" },
  { key: "drainZ", value: 13, unit: "in", src: "design", note: "drain hose height through the cabinets (above the supply)" },
  { key: "dwDrainOutZ", value: 2.5, unit: "in", src: "design", note: "drain hose leaves the DW under the tub" },
  { key: "highLoopZ", value: 33.5, unit: "in", src: "design", note: "high loop, fastened under the counter" },
  { key: "branchZ", value: 26, unit: "in", src: "design", note: "DW branch tailpiece nipple on the left bowl" },
  { key: "holeSupply", value: 0.75, unit: "in", src: "design", note: "hole saw for the 3/8 supply" },
  { key: "holeDrain", value: 1.5, unit: "in", src: "design", note: "hole saw for the drain hose (passes the hose cuff)" },
  { key: "holeExisting", value: 1.0, unit: "in", src: "photo", note: "existing hole for the floor copper" },
  { key: "stockHose", value: 72, unit: "in", src: "std", note: "stock DW drain hose (typical 6 ft)" },
  // Electrical
  { key: "recepZ", value: 44, unit: "in", src: "photo", note: "backsplash receptacles" },
  { key: "nwBoxX", value: 36.1, unit: "ft", src: "photo", note: "uncovered box at upper height, far left of photo 1" },
  { key: "nwBoxZ", value: 55, unit: "in", src: "photo", note: "" },
  { key: "switchZ", value: 48, unit: "in", src: "photo", note: "switch box beside the pocket door" },
];
const DIM: Record<string, number> = Object.fromEntries(DIM_ROWS.map(r => [r.key, r.value]));
const D = (k: string) => { const v = DIM[k]; if (v === undefined) throw new Error(`No DIM ${k}`); return v; };
const ft = (inch: number) => inch / 12;

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Geometry helpers. A WBox is a world box: x, y in feet, z in inches.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
interface WBox { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; mat?: string; name?: string }
type Pt = [number, number, number]; // x ft, y ft, z in
interface Run {
  id: string; name: string; kind: string; status: "NEW" | "EXISTING" | "TEMPORARY";
  material: "copper" | "pe" | "abs" | "pex"; nominalIn: number; odIn: number; holeIn: number; pts: Pt[]; note: string;
}
interface Hole { run: string; axis: "x" | "y"; at: number /* ft, the panel plane */; u: number /* ft along the panel */; z: number; d: number /* in */ }
interface Penetration { run: string; piece: string; panel: string; x: number; y: number; z: number; holeIn: number }

const MAT = {
  oak: "architecture.wood_oak", ply: "architecture.wood_oak", top: "architecture.quartz_counter", kick: "architecture.charcoal_metal",
  steel: "architecture.brushed_stainless", white: "architecture.powder_coat_white", enamel: "architecture.equipment_enamel",
  drywall: "architecture.gypsum_partition", brass: "architecture.brass_brushed", glass: "architecture.clear_glazing",
  black: "architecture.charcoal_metal",
};

/** Cut square holes (hole-saw stand-ins) out of a thin panel box wherever a run crosses it; returns the pieces. */
function cutHoles(b: WBox, holes: Hole[]): WBox[] {
  const thinX = (b.x1 - b.x0) * 12 <= 1.01, thinY = (b.y1 - b.y0) * 12 <= 1.01;
  const mine = holes.filter(h => (h.axis === "x" && thinX && h.at >= b.x0 - 1e-6 && h.at <= b.x1 + 1e-6 && h.u > b.y0 && h.u < b.y1 && h.z > b.z0 && h.z < b.z1)
    || (h.axis === "y" && thinY && h.at >= b.y0 - 1e-6 && h.at <= b.y1 + 1e-6 && h.u > b.x0 && h.u < b.x1 && h.z > b.z0 && h.z < b.z1));
  if (!mine.length) return [b];
  const ax = mine[0].axis; // panel normal
  const u0 = ax === "x" ? b.y0 : b.x0, u1 = ax === "x" ? b.y1 : b.x1;
  const us = [...new Set([u0, u1, ...mine.flatMap(h => [Math.max(u0, h.u - ft(h.d / 2)), Math.min(u1, h.u + ft(h.d / 2))])])].sort((a, c) => a - c);
  const zs = [...new Set([b.z0, b.z1, ...mine.flatMap(h => [Math.max(b.z0, h.z - h.d / 2), Math.min(b.z1, h.z + h.d / 2)])])].sort((a, c) => a - c);
  const out: WBox[] = [];
  for (let i = 0; i + 1 < us.length; i++) {
    let start: number | null = null;
    for (let j = 0; j + 1 < zs.length; j++) {
      const um = (us[i] + us[i + 1]) / 2, zm = (zs[j] + zs[j + 1]) / 2;
      const inHole = mine.some(h => Math.abs(um - h.u) < ft(h.d / 2) && Math.abs(zm - h.z) < h.d / 2);
      if (!inHole && start === null) start = zs[j];
      if ((inHole || j + 2 === zs.length) && start !== null) {
        const end = inHole ? zs[j] : zs[j + 1];
        if (end - start > 1e-6) out.push(ax === "x" ? { ...b, y0: us[i], y1: us[i + 1], z0: start, z1: end } : { ...b, x0: us[i], x1: us[i + 1], z0: start, z1: end });
        start = null;
      }
    }
  }
  return out;
}

/** Holes where runs cross thin vertical panels: every axis-aligned horizontal leg of every run, against every panel. */
function holesFor(runs: Run[], panels: { piece: string; box: WBox }[]): { holes: Hole[]; pens: Penetration[] } {
  const holes: Hole[] = [], pens: Penetration[] = [];
  for (const r of runs) {
    if (r.holeIn <= 0) continue;
    for (let i = 0; i + 1 < r.pts.length; i++) {
      const [a, b] = [r.pts[i], r.pts[i + 1]];
      if (Math.abs(a[2] - b[2]) > 1e-6) continue; // vertical legs don't cross side panels here
      const alongX = Math.abs(a[1] - b[1]) < 1e-9, alongY = Math.abs(a[0] - b[0]) < 1e-9;
      for (const { piece, box } of panels) {
        if (box.z0 >= a[2] || box.z1 <= a[2]) continue;
        if (alongX && (box.x1 - box.x0) * 12 <= 1.01 && a[1] > box.y0 && a[1] < box.y1) {
          const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]), xc = (box.x0 + box.x1) / 2;
          if (xc > lo && xc < hi) { holes.push({ run: r.id, axis: "x", at: xc, u: a[1], z: a[2], d: r.holeIn }); pens.push({ run: r.id, piece, panel: box.name ?? "panel", x: xc, y: a[1], z: a[2], holeIn: r.holeIn }); }
        }
        if (alongY && (box.y1 - box.y0) * 12 <= 1.01 && a[0] > box.x0 && a[0] < box.x1) {
          const lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]), yc = (box.y0 + box.y1) / 2;
          if (yc > lo && yc < hi) { holes.push({ run: r.id, axis: "y", at: yc, u: a[0], z: a[2], d: r.holeIn }); pens.push({ run: r.id, piece, panel: box.name ?? "panel", x: a[0], y: yc, z: a[2], holeIn: r.holeIn }); }
        }
      }
    }
  }
  return { holes, pens };
}

const EPS = 0.02; // in
const shrink = (b: WBox): WBox => ({ ...b, x0: b.x0 + ft(EPS), x1: b.x1 - ft(EPS), y0: b.y0 + ft(EPS), y1: b.y1 - ft(EPS), z0: b.z0 + EPS, z1: b.z1 - EPS });
const runLength = (r: Run) => r.pts.slice(1).reduce((s, p, i) => { const q = r.pts[i]; return s + Math.hypot((p[0] - q[0]) * 12, (p[1] - q[1]) * 12, p[2] - q[2]); }, 0);

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Cabinet builder: local frame a = across the face (left to right, standing in front), b = depth from the face, z up.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
type Facing = "S" | "W" | "E";
interface CabFrame { facing: Facing; left: number /* ft: world x (S) or y (W, E) of the cabinet's left end */; front: number /* ft: world y (S) or x (W, E) of the face */ }
function toWorld(f: CabFrame, a0: number, a1: number, b0: number, b1: number, z0: number, z1: number, mat?: string, name?: string): WBox {
  const A0 = ft(a0), A1 = ft(a1), B0 = ft(b0), B1 = ft(b1);
  if (f.facing === "S") return { x0: f.left + A0, x1: f.left + A1, y0: f.front + B0, y1: f.front + B1, z0, z1, mat, name };
  if (f.facing === "W") return { x0: f.front + B0, x1: f.front + B1, y0: f.left - A1, y1: f.left - A0, z0, z1, mat, name };
  return { x0: f.front - B1, x1: f.front - B0, y0: f.left + A0, y1: f.left + A1, z0, z1, mat, name };
}
interface BaseOpts { width: number; leftSide?: boolean; rightSide?: boolean; deck?: boolean; back?: boolean; shelves?: number[]; stiles?: boolean; bottomRail?: boolean; topRail?: boolean; falseFronts?: number; kick?: boolean; height?: number; depth?: number }
function baseCab(f: CabFrame, o: BaseOpts): WBox[] {
  const W = o.width, Dp = o.depth ?? D("baseDepth"), H = o.height ?? D("baseBox"), p = D("panel"), s = D("stile"), toe = D("toeH"), set = D("toeSet");
  const out: WBox[] = [];
  const side = (a0: number, nm: string) => {
    out.push(toWorld(f, a0, a0 + p, p, Dp, toe, H, MAT.oak, nm));
    out.push(toWorld(f, a0, a0 + p, set + p, Dp, 0, toe, MAT.oak, nm + " (below deck)"));
  };
  if (o.leftSide !== false) side(0, "left side");
  if (o.rightSide !== false) side(W - p, "right side");
  if (o.deck !== false) out.push(toWorld(f, p, W - p, p, Dp - (o.back ? 0.25 : 0), toe, toe + p, MAT.ply, "deck"));
  if (o.back) out.push(toWorld(f, p, W - p, Dp - 0.25, Dp, toe, H, MAT.ply, "back"));
  for (const z of o.shelves ?? []) out.push(toWorld(f, p, W - p, p, Dp - 0.25 - (o.back ? 0.25 : 0), z, z + p, MAT.ply, "shelf"));
  if (o.stiles !== false) { out.push(toWorld(f, 0, s, 0, p, toe, H, MAT.oak, "stile")); out.push(toWorld(f, W - s, W, 0, p, toe, H, MAT.oak, "stile")); }
  if (o.bottomRail !== false) out.push(toWorld(f, s, W - s, 0, p, toe, toe + s, MAT.oak, "bottom rail"));
  if (o.topRail !== false) out.push(toWorld(f, s, W - s, 0, p, H - s, H, MAT.oak, "top rail"));
  if (o.falseFronts) {
    const n = o.falseFronts, gap = 0.125, w = (W - 2 * s - (n + 1) * gap) / n;
    for (let i = 0; i < n; i++) out.push(toWorld(f, s + gap + i * (w + gap), s + gap + i * (w + gap) + w, -p, 0, H - s - 5.5, H - s - 0.25, MAT.oak, "false drawer front"));
  }
  if (o.kick !== false) out.push(toWorld(f, 0, W, set, set + 0.5, 0, toe, MAT.kick, "toe kick"));
  return out;
}
interface UpperOpts { width: number; bottom?: number; top?: number; shelves?: number; leftSide?: boolean; rightSide?: boolean }
function upperCab(f: CabFrame, o: UpperOpts): WBox[] {
  const W = o.width, Dp = D("upperDepth"), p = D("panel"), s = D("stile"), z0 = o.bottom ?? D("upperBottom"), z1 = o.top ?? D("upperTop");
  const out: WBox[] = [];
  if (o.leftSide !== false) out.push(toWorld(f, 0, p, p, Dp, z0, z1, MAT.oak, "side"));
  if (o.rightSide !== false) out.push(toWorld(f, W - p, W, p, Dp, z0, z1, MAT.oak, "side"));
  out.push(toWorld(f, p, W - p, p, Dp - 0.25, z0, z0 + p, MAT.ply, "bottom"));
  out.push(toWorld(f, p, W - p, p, Dp - 0.25, z1 - p, z1, MAT.ply, "top"));
  out.push(toWorld(f, p, W - p, Dp - 0.25, Dp, z0, z1, MAT.ply, "back"));
  const n = o.shelves ?? 2;
  for (let i = 1; i <= n; i++) { const z = z0 + ((z1 - z0) * i) / (n + 1); out.push(toWorld(f, p, W - p, p + 0.5, Dp - 0.25, z, z + p, MAT.ply, "shelf")); }
  out.push(toWorld(f, 0, s, 0, p, z0, z1, MAT.oak, "stile"), toWorld(f, W - s, W, 0, p, z0, z1, MAT.oak, "stile"));
  out.push(toWorld(f, s, W - s, 0, p, z0, z0 + s, MAT.oak, "rail"), toWorld(f, s, W - s, 0, p, z1 - s, z1, MAT.oak, "rail"));
  return out;
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The kitchen
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
interface Piece { tag?: TwinTag; mark: string; name: string; type: string; category: "generic" | "plumbing_fixture" | "electrical_device" | "lighting_fixture" | "pipe_accessory" | "mechanical_equipment"; boxes: WBox[]; extrude?: { pts: [number, number][]; z0: number; z1: number; mat: string }; clear?: { id: string; name: string; face: "front" | "back" | "left" | "right"; depthIn: number }[] }

function design(windowCentre: number, win: { sill: number; head: number; width: number }) {
  const N = D("northFace"), E = D("eastFace"), S = D("southFace"), PK = D("peninsulaKitchenFace");
  const bd = ft(D("baseDepth")), p = D("panel"), H = D("baseBox"), top = H + D("counterT");
  const ep = ft(D("endPanel"));
  const PW = PK - bd; // peninsula family-room face (back of the end panel)
  const backP = PW + ep; // inside face of the end panel (the bay's back)
  const sinkL = windowCentre - ft(D("sinkBaseW") / 2), sinkR = windowCentre + ft(D("sinkBaseW") / 2);
  const derived: Record<string, number> = {};
  derived.westEndBay = (sinkL - PK) * 12;
  derived.neRegion = (E - sinkR) * 12;

  // East leg, from the south wall up.
  const fr0 = S + ft(D("fridgeGap")), fr1 = fr0 + ft(D("fridgeW"));
  const dr0 = fr1 + ft(D("fridgeGap")), dr1 = dr0 + ft(D("drawerW"));
  const rg0 = dr1, rg1 = rg0 + ft(D("rangeW"));
  derived.eastBlindExposed = (N - rg1) * 12 - D("eastCornerHidden");
  derived.eastLegNeeded = D("eastCornerHidden") + 12 + D("rangeW") + D("drawerW") + 30;
  derived.eastLegAvailable = (N - S) * 12;
  const eastFront = E - bd;

  // Peninsula modules, north to south.
  const pc0 = N - ft(D("penCorner")); // corner module y [pc0, N]
  const bay1 = pc0, bay0 = bay1 - ft(D("dwBayW")); // DW bay clear between panel faces
  const pb1 = bay0, pb0 = N - ft(D("peninsulaLen")); // base module
  derived.penBaseW = (pb1 - pb0) * 12;

  const pieces: Piece[] = [];
  const add = (pc: Piece) => pieces.push(pc);

  // North run (faces south). The sink base has no deck (cabinet floors removed, slab showing) and false drawer fronts.
  const northFront = N - bd;
  add({ mark: "K-SINKBASE", name: "Sink base", type: "48 in oak face-frame sink base, 2 door bays (doors off), 2 false fronts, no floor", category: "generic",
    boxes: baseCab({ facing: "S", left: sinkL, front: northFront }, { width: D("sinkBaseW"), deck: false, falseFronts: 2 })
      .concat([toWorld({ facing: "S", left: sinkL, front: northFront }, D("sinkBaseW") / 2 - D("stile") / 2, D("sinkBaseW") / 2 + D("stile") / 2, 0, p, D("toeH"), H, MAT.oak, "centre stile")]) });
  add({ mark: "K-WESTBAY", name: "West-end bay", type: `Open bay ${derived.westEndBay.toFixed(1)} in, doors off, one shelf, opens into the NW blind corner`, category: "generic",
    boxes: baseCab({ facing: "S", left: PK, front: northFront }, { width: derived.westEndBay, leftSide: false, rightSide: false, shelves: [D("westBayShelf")] }) });
  add({ mark: "K-NEOPEN", name: "North run, NE open end", type: `Open ${(derived.neRegion - D("baseDepth")).toFixed(1)} in in front of the NE corner`, category: "generic",
    boxes: baseCab({ facing: "S", left: sinkR, front: northFront }, { width: derived.neRegion - D("baseDepth"), leftSide: false, rightSide: false }) });

  // East leg (faces west): blind corner (corner square + exposed blind), range, drawer base, fridge.
  const blindF: CabFrame = { facing: "W", left: N, front: eastFront };
  const blindW = (N - rg1) * 12;
  add({ mark: "K-EBLIND", name: "Blind-corner base (east leg)", type: `Oak blind corner ${blindW.toFixed(1)} in, ${derived.eastBlindExposed.toFixed(1)} in exposed`, category: "generic",
    boxes: baseCab(blindF, { width: blindW, leftSide: false, shelves: [16], stiles: false, bottomRail: false, topRail: false, kick: false })
      .concat([toWorld(blindF, D("eastCornerHidden"), D("eastCornerHidden") + D("stile"), 0, p, D("toeH"), H, MAT.oak, "stile"), toWorld(blindF, blindW - D("stile"), blindW, 0, p, D("toeH"), H, MAT.oak, "stile"),
        toWorld(blindF, D("eastCornerHidden"), blindW, 0, p, D("toeH"), D("toeH") + D("stile"), MAT.oak, "bottom rail"), toWorld(blindF, D("eastCornerHidden"), blindW, 0, p, H - D("stile"), H, MAT.oak, "top rail"),
        toWorld(blindF, D("eastCornerHidden"), blindW, D("toeSet"), D("toeSet") + 0.5, 0, D("toeH"), MAT.kick, "toe kick")]) });
  const rangeBody: WBox = { x0: E - ft(D("rangeD")), x1: E - ft(0.25), y0: rg0 + ft(0.0625), y1: rg1 - ft(0.0625), z0: 0, z1: top, mat: MAT.steel, name: "range body" };
  add({ mark: "K-RANGE", name: "Range", type: "30 in slide-in electric range (existing)", category: "mechanical_equipment",
    boxes: [rangeBody, { x0: rangeBody.x0 - ft(0.75), x1: rangeBody.x0, y0: rangeBody.y0 + ft(1), y1: rangeBody.y1 - ft(1), z0: 31, z1: 33, mat: MAT.black, name: "control panel" }],
    clear: [{ id: "oven", name: "Oven door", face: "back", depthIn: 20 }] });
  add({ mark: "K-DRAWERS", name: "Drawer base", type: "24 in oak 4-drawer base", category: "generic",
    boxes: baseCab({ facing: "W", left: dr1, front: eastFront }, { width: D("drawerW"), shelves: [], back: true })
      .concat([0, 1, 2, 3].map(i => toWorld({ facing: "W", left: dr1, front: eastFront }, D("stile"), D("drawerW") - D("stile"), -p, 0, D("toeH") + D("stile") + i * 7, D("toeH") + D("stile") + i * 7 + 6.75, MAT.oak, "drawer front"))) });
  const fridge: WBox = { x0: E - ft(D("fridgeD")), x1: E - ft(0.5), y0: fr0, y1: fr1, z0: 0, z1: D("fridgeH"), mat: MAT.steel, name: "fridge" };
  add({ mark: "K-FRIDGE", name: "Fridge", type: "Top-freezer, ~30 x 30 x 67 in (existing)", category: "mechanical_equipment", boxes: [fridge],
    clear: [{ id: "door", name: "Door swing", face: "back", depthIn: 30 }] });

  // Peninsula (faces east). Oak end panel (the family-room face, the bay's back) runs the full length on a black kick.
  add({ mark: "K-PENPANEL", name: "Peninsula end panel", type: "Oak veneer on ply, black kick, family-room face", category: "generic",
    boxes: [{ x0: PW, x1: backP, y0: pb0, y1: N, z0: D("toeH"), z1: H, mat: MAT.oak, name: "oak end panel" }, { x0: PW + ft(0.25), x1: backP, y0: pb0, y1: N, z0: 0, z1: D("toeH"), mat: MAT.kick, name: "black kick" }] });
  const penF = (y: number): CabFrame => ({ facing: "E", left: y, front: PK });
  add({ mark: "K-PENCORNER", name: "Peninsula blind corner", type: "24 in blind corner under the north run's west end; open to the west-end bay", category: "generic",
    boxes: baseCab(penF(pc0), { width: D("penCorner"), rightSide: false, depth: D("baseDepth") - D("endPanel"), stiles: false, bottomRail: false, topRail: false, kick: false }) });
  // The DW bay is the space between the corner's south side and the base's north side: no floor, no rails.
  add({ mark: "K-PENBASE", name: "Peninsula base", type: `${derived.penBaseW.toFixed(1)} in base, doors off, one shelf`, category: "generic",
    boxes: baseCab(penF(pb0), { width: derived.penBaseW, depth: D("baseDepth") - D("endPanel"), shelves: [16] }) });

  // Counters. North counter with the sink cut-out, east counters either side of the range, peninsula with its curved end.
  const cf = N - ft(D("counterDepth")); // north counter front
  const sinkY1 = cf + ft(D("sinkSetback") + D("sinkD")), sinkY0 = cf + ft(D("sinkSetback"));
  const sx0 = windowCentre - ft(D("sinkW") / 2), sx1 = windowCentre + ft(D("sinkW") / 2);
  const cut = { x0: sx0 + ft(0.75), x1: sx1 - ft(0.75), y0: sinkY0 + ft(0.75), y1: sinkY1 - ft(0.75) };
  const pTopE = PK + ft(1.5);
  add({ mark: "K-TOP-N", name: "Counter, north run", type: "Laminate top 25.5 in, sink cut-out", category: "generic", boxes: [
    { x0: pTopE, x1: E, y0: cut.y1, y1: N, z0: H, z1: top, mat: MAT.top, name: "top behind sink" },
    { x0: pTopE, x1: E, y0: cf, y1: cut.y0, z0: H, z1: top, mat: MAT.top, name: "top in front of sink" },
    { x0: pTopE, x1: cut.x0, y0: cut.y0, y1: cut.y1, z0: H, z1: top, mat: MAT.top, name: "top left of sink" },
    { x0: cut.x1, x1: E, y0: cut.y0, y1: cut.y1, z0: H, z1: top, mat: MAT.top, name: "top right of sink" },
  ] });
  const ecf = E - ft(D("counterDepth"));
  add({ mark: "K-TOP-E", name: "Counter, east leg", type: "Laminate top either side of the range", category: "generic", boxes: [
    { x0: ecf, x1: E, y0: rg1, y1: cf, z0: H, z1: top, mat: MAT.top, name: "top, corner side" },
    { x0: ecf, x1: E, y0: dr0, y1: dr1, z0: H, z1: top, mat: MAT.top, name: "top, drawer base" },
  ] });
  const tW = PW - ft(D("overhangWest")), tS = pb0 - ft(D("overhangSouth")), R = ft(D("endRadius"));
  const arc: [number, number][] = [];
  for (let i = 0; i <= 8; i++) { const t = Math.PI + (Math.PI / 2) * (i / 8); arc.push([tW + R + R * Math.cos(t), tS + R + R * Math.sin(t)]); }
  add({ mark: "K-TOP-P", name: "Counter, peninsula", type: "Laminate top, 10 in overhang to the family room, curved south-west end", category: "generic", boxes: [],
    extrude: { pts: [[tW, N], ...arc, [pTopE - ft(1), tS], [pTopE, tS + ft(1)], [pTopE, N]], z0: H, z1: top, mat: MAT.top } });
  for (const [i, y] of [pb0 + ft(4), (pb0 + N) / 2, N - ft(6)].entries()) {
    add({ mark: `K-CORBEL-${i + 1}`, name: "Corbel", type: "Oak corbel under the family-room overhang", category: "generic",
      boxes: [{ x0: PW - ft(D("corbelDeep")), x1: PW, y0: y - ft(0.75), y1: y + ft(0.75), z0: H - 10, z1: H, mat: MAT.oak, name: "corbel" }] });
  }

  // Sink and faucet.
  const bowlY0 = (sinkY0 + sinkY1) / 2 - ft(D("bowlD") / 2), bowlY1 = bowlY0 + ft(D("bowlD"));
  const lb0 = windowCentre - ft(0.375 + D("bowlW")), lb1 = windowCentre - ft(0.375), rb0 = windowCentre + ft(0.375), rb1 = rb0 + ft(D("bowlW"));
  const bowlBottom = top - D("bowlDeep");
  add({ mark: "K-SINK", name: "Sink", type: "Double-bowl stainless drop-in 33 x 22 in, single-lever faucet + side spray", category: "plumbing_fixture", boxes: [
    { x0: sx0, x1: sx1, y0: sinkY0, y1: sinkY1, z0: top, z1: top + 0.3, mat: MAT.steel, name: "rim" },
    { x0: lb0, x1: lb1, y0: bowlY0, y1: bowlY1, z0: bowlBottom, z1: top, mat: MAT.steel, name: "left bowl" },
    { x0: rb0, x1: rb1, y0: bowlY0, y1: bowlY1, z0: bowlBottom, z1: top, mat: MAT.steel, name: "right bowl" },
    { x0: windowCentre - ft(1), x1: windowCentre + ft(1), y0: sinkY1 - ft(1.75), y1: sinkY1 - ft(0.25), z0: top + 0.3, z1: top + 9, mat: MAT.steel, name: "faucet body" },
    { x0: windowCentre - ft(0.4), x1: windowCentre + ft(0.4), y0: sinkY1 - ft(8), y1: sinkY1 - ft(1.75), z0: top + 7.5, z1: top + 8.5, mat: MAT.steel, name: "spout" },
    { x0: windowCentre + ft(4), x1: windowCentre + ft(5), y0: sinkY1 - ft(1.5), y1: sinkY1 - ft(0.5), z0: top + 0.3, z1: top + 4, mat: MAT.steel, name: "side spray" },
  ] });
  const ldX = (lb0 + lb1) / 2, rdX = (rb0 + rb1) / 2, dY = (bowlY0 + bowlY1) / 2;

  // Range hood.
  add({ mark: "K-HOOD", name: "Range hood", type: "30 in under-cabinet hood", category: "mechanical_equipment",
    boxes: [{ x0: E - ft(D("hoodD")), x1: E, y0: rg0, y1: rg1, z0: D("overHoodBottom") - D("hoodH"), z1: D("overHoodBottom"), mat: MAT.white, name: "hood" }] });

  // Uppers (doors off: open shelves), valance, soffits.
  const uD = ft(D("upperDepth")), winL = windowCentre - 2, winR = windowCentre + 2;
  const nwX1 = winL - ft(1.25), nwX0 = nwX1 - ft(D("upperNW"));
  const neX0 = winR + ft(1.75), cornerX0 = E - uD, neX1 = cornerX0;
  add({ mark: "U-NW", name: "Upper, left of window", type: "30 in two-shelf open unit (doors off)", category: "generic", boxes: upperCab({ facing: "S", left: nwX0, front: N - uD }, { width: D("upperNW") }) });
  add({ mark: "U-NE", name: "Upper, right of window", type: `${((neX1 - neX0) * 12).toFixed(1)} in open unit (doors off)`, category: "generic", boxes: upperCab({ facing: "S", left: neX0, front: N - uD }, { width: (neX1 - neX0) * 12 }) });
  add({ mark: "U-CORNER", name: "Upper, NE corner", type: "12 x 12 in corner unit (doors off)", category: "generic", boxes: upperCab({ facing: "S", left: cornerX0, front: N - uD }, { width: 12, rightSide: false }) });
  add({ mark: "U-VALANCE", name: "Valance", type: "Oak scalloped valance across the window", category: "generic",
    boxes: [{ x0: nwX1, x1: neX0, y0: N - uD, y1: N - uD + ft(0.75), z0: D("upperTop") - D("valanceH"), z1: D("upperTop"), mat: MAT.oak, name: "valance" }] });
  const eF = (yTop: number): CabFrame => ({ facing: "W", left: yTop, front: E - uD });
  const e18Top = N - uD, e18Bot = e18Top - ft(D("upperE18"));
  add({ mark: "U-E18", name: "Upper, east wall by the corner", type: "18 in open unit (doors off)", category: "generic", boxes: upperCab(eF(e18Top), { width: D("upperE18") }) });
  derived.eastUpperFiller = (e18Bot - rg1) * 12;
  if (derived.eastUpperFiller > 0.1) add({ mark: "U-FILLER", name: "Upper filler", type: `${derived.eastUpperFiller.toFixed(1)} in filler`, category: "generic",
    boxes: [{ x0: E - uD, x1: E - uD + ft(0.75), y0: rg1, y1: e18Bot, z0: D("upperBottom"), z1: D("upperTop"), mat: MAT.oak, name: "filler" }] });
  add({ mark: "U-HOOD", name: "Upper over the hood", type: "30 in short two-bay unit", category: "generic", boxes: upperCab(eF(rg1), { width: D("rangeW"), bottom: D("overHoodBottom"), shelves: 0 }) });
  add({ mark: "U-PLATES", name: "Upper, plates and glasses", type: "24 in open unit (doors off)", category: "generic", boxes: upperCab(eF(dr1), { width: D("drawerW") }) });
  derived.overFridgeW = (dr0 - S) * 12 - 0.25;
  add({ mark: "U-FRIDGE", name: "Upper over the fridge", type: `${derived.overFridgeW.toFixed(1)} in short unit`, category: "generic", boxes: upperCab(eF(dr0), { width: derived.overFridgeW, bottom: D("overFridgeBottom"), shelves: 0 }) });
  const sd = ft(D("soffitDepth")), ceil = D("ceiling") - 0.1;
  add({ mark: "K-SOFFIT", name: "Soffit", type: "Drywall bulkhead over the uppers", category: "generic", boxes: [
    { x0: PW, x1: E, y0: N - sd, y1: N, z0: D("upperTop"), z1: ceil, mat: MAT.drywall, name: "north soffit" },
    { x0: E - sd, x1: E, y0: S, y1: N - sd, z0: D("upperTop"), z1: ceil, mat: MAT.drywall, name: "east soffit" },
  ] });
  // Luminous ceiling: centred over the floor inside the U, clear of the soffits.
  const lx = (PK + (E - bd)) / 2, ly = (S + 1 + N - sd) / 2;
  add({ mark: "K-LIGHT", name: "Luminous ceiling", type: "Fluorescent box light, diffuser panels", category: "lighting_fixture",
    boxes: [{ x0: lx - ft(D("lightW") / 2), x1: lx + ft(D("lightW") / 2), y0: ly - ft(D("lightL") / 2), y1: ly + ft(D("lightL") / 2), z0: ceil - D("lightT"), z1: ceil, mat: MAT.glass, name: "light box" }] });

  // Appliances: the new DW in the bay, and the TEMPORARY countertop DW on the NW counter.
  const dwFront = PK, dwBack = dwFront - ft(D("dwBodyD")), dwMid = (bay0 + bay1) / 2;
  add({ mark: "DW-1", name: "Dishwasher (NEW)", type: "24 in built-in DW, hardwired, 3/8 supply, 5/8 drain hose", category: "plumbing_fixture",
    boxes: [{ x0: dwBack, x1: dwFront, y0: dwMid - ft(D("dwW") / 2), y1: dwMid + ft(D("dwW") / 2), z0: D("dwToeH"), z1: D("dwBayH") - 0.25, mat: MAT.steel, name: "tub and door" }],
    clear: [{ id: "door", name: "DW door open", face: "front", depthIn: 27 }] });
  const tdx0 = PW + ft(4), tdy1 = N - ft(0.75);
  add({ mark: "DW-TEMP", name: "TEMPORARY countertop dishwasher", type: "TEMPORARY Danby countertop DW 21.6 x 19.7 x 17.2 in, fill hose to the faucet", category: "plumbing_fixture",
    boxes: [{ x0: tdx0, x1: tdx0 + ft(D("tempDwW")), y0: tdy1 - ft(D("tempDwD")), y1: tdy1, z0: top, z1: top + D("tempDwH"), mat: MAT.white, name: "TEMPORARY countertop DW" }] });

  // Electrical boxes (thin: plate on the wall face, or the box on the bay's back panel).
  const plateOnEast = (y: number, z: number): WBox => ({ x0: E - ft(0.25), x1: E, y0: y - ft(1.4), y1: y + ft(1.4), z0: z - 2.25, z1: z + 2.25, mat: MAT.white, name: "plate" });
  add({ mark: "E-R1", name: "Receptacle, left of range", type: "Duplex receptacle, backsplash (existing)", category: "electrical_device", boxes: [plateOnEast(rg1 + ft(4), D("recepZ"))] });
  add({ mark: "E-R2", name: "Receptacle, range-fridge", type: "Duplex receptacle over the drawer base (existing)", category: "electrical_device", boxes: [plateOnEast(dr0 + ft(5), D("recepZ"))] });
  add({ mark: "E-BOX-NW", name: "Box, no cover plate", type: "Device box, NO COVER PLATE (open wiring: make safe)", category: "electrical_device",
    boxes: [{ x0: D("nwBoxX") - ft(1), x1: D("nwBoxX") + ft(1), y0: N - ft(0.25), y1: N, z0: D("nwBoxZ") - 1.5, z1: D("nwBoxZ") + 1.5, mat: MAT.steel, name: "box, no plate" }] });
  add({ mark: "E-SW-POCKET", name: "Switch box, no plate", type: "Switch box by the pocket door, NO COVER PLATE", category: "electrical_device",
    boxes: [{ x0: 35.5 - ft(2.25) - ft(0.25), x1: 35.5 - ft(2.25), y0: 44.35 + (S - OLD_SOUTH_FACE) - ft(1), y1: 44.35 + (S - OLD_SOUTH_FACE) + ft(1), z0: D("switchZ") - 1.5, z1: D("switchZ") + 1.5, mat: MAT.steel, name: "box, no plate" }] });
  add({ mark: "E-JB-DW", name: "DW junction box", type: "Metal octagon JB, red-jacketed cable (gauge unread), DW hardwire point (existing)", category: "electrical_device",
    boxes: [{ x0: backP, x1: backP + ft(1), y0: D("jbY") - ft(2), y1: D("jbY") + ft(2), z0: D("jbZ") - 2, z1: D("jbZ") + 2, mat: MAT.steel, name: "octagon box" }] });

  // ── Plumbing ────────────────────────────────────────────────────────────────────────────────────────────────────────
  const yWall = (offIn: number) => N - ft(offIn), xPen = (offIn: number) => backP + ft(offIn);
  const riserY = yWall(D("riserOff")), riserX = D("riserX");
  const stubX = xPen(D("riserOff"));
  const runs: Run[] = [];
  runs.push({ id: "kx-cu", name: "Existing floor copper (service and condition unknown)", kind: "domestic_cold_water", status: "EXISTING", material: "copper", nominalIn: 0.5, odIn: 0.625, holeIn: D("holeExisting"),
    note: "1/2 copper along the back wall at the floor from the sink riser to the NW corner, rising in the DW bay to a 3/8 stub with a brass compression elbow. Live? hot or cold? Test before relying on it.",
    pts: [[riserX, riserY, D("gateValveZ") - 0.5], [riserX, riserY, D("floorCuZ")], [stubX, riserY, D("floorCuZ")], [stubX, D("stubY"), D("floorCuZ")], [stubX, D("stubY"), D("stubZ")]] });
  const tailTop = bowlBottom - 0.1, branchBot = D("contWasteZ") + 1; // the new branch tailpiece runs from the bowl strainer down into the tee
  runs.push({ id: "kx-cw", name: "Existing continuous waste (right bowl)", kind: "sanitary", status: "EXISTING", material: "abs", nominalIn: 1.5, odIn: 1.9, holeIn: 0, note: "Right bowl tailpiece, elbow, across into the tee under the left bowl.",
    pts: [[rdX, dY, tailTop], [rdX, dY, D("contWasteZ")], [ldX + ft(1.25), dY, D("contWasteZ")]] });
  runs.push({ id: "kx-arm", name: "Existing trap arm", kind: "sanitary", status: "EXISTING", material: "abs", nominalIn: 1.5, odIn: 1.9, holeIn: 0, note: "1-1/2 ABS trap arm west to the wye with cleanout, then into the wall at ~16 in.",
    pts: [[ldX - ft(4.5), dY, D("trapArmZ")], [D("trapArmTurnX"), dY, D("trapArmZ")], [D("trapArmTurnX"), N - ft(0.05), D("trapArmZ")]] });
  // NEW supply: dual-outlet stop on the hot riser, down, west along the back wall, through the corridor into the bay.
  const sY = yWall(D("supplyOff")), sX = xPen(D("supplyOff"));
  const elbowY = bay0 + ft(D("dwElbowFromSouth"));
  runs.push({ id: "kn-sup", name: "NEW DW supply 3/8 (hot)", kind: "domestic_hot_water", status: "NEW", material: "copper", nominalIn: 0.375, odIn: 0.5, holeIn: D("holeSupply"),
    note: "From the new dual-outlet stop's 3/8 compression outlet: down to 5.5 in, west along the back wall through the sink base side, the west-end bay and the NW blind corner, through the corner's side panel into the bay, to a DW 90 at the rear-left at 3 in.",
    pts: [[riserX - ft(0.85), sY, D("stopZ")], [riserX - ft(0.85), sY, D("supplyZ")], [sX, sY, D("supplyZ")], [sX, elbowY, D("supplyZ")], [sX, elbowY, D("dwElbowZ") + 0.5]] });
  // NEW drain hose: from the DW pump outlet under the tub, up the rear chase, back through the corridor, up to the high loop, down to the branch tailpiece.
  const hY = yWall(D("drainOff")), hX = xPen(D("drainOff"));
  const hoseRiserY = bay0 + ft(0.85);
  const loopX = sinkL + ft(D("panel") + 4.5);
  const nippleY = dY + ft(1.6 / 2 + 0.75);
  runs.push({ id: "kn-drn", name: "NEW DW drain hose 5/8 (pumped)", kind: "other", status: "NEW", material: "pe", nominalIn: 0.625, odIn: 0.875, holeIn: D("holeDrain"),
    note: "From the DW pump outlet under the tub, up the rear chase, north through the corner's side panel, east along the back wall above the supply, into the sink base, up to a high loop under the counter, down to the DW branch tailpiece on the left bowl above the trap.",
    pts: [[dwBack + ft(8), hoseRiserY, D("dwDrainOutZ")], [hX, hoseRiserY, D("dwDrainOutZ")], [hX, hoseRiserY, D("drainZ")], [hX, hY, D("drainZ")], [loopX, hY, D("drainZ")], [loopX, hY, D("highLoopZ")], [ldX, hY, D("highLoopZ")], [ldX, hY, D("branchZ")], [ldX, nippleY, D("branchZ")]] });
  // TEMPORARY fill hose from the countertop DW to the faucet.
  runs.push({ id: "kt-fill", name: "TEMPORARY countertop DW fill hose", kind: "domestic_cold_water", status: "TEMPORARY", material: "pe", nominalIn: 0.5, odIn: 0.625, holeIn: 0, note: "Lies on the counter from the Danby to the faucet adapter.",
    pts: [[tdx0 + ft(D("tempDwW")) + ft(0.5), sinkY0 + ft(4), top + 0.75], [windowCentre - ft(3), sinkY0 + ft(4), top + 0.75], [windowCentre - ft(3), sinkY0 + ft(4), top + 7]] });

  // Fittings and trap as small parts (pipe accessories).
  add({ mark: "P-STOP", name: "Dual-outlet stop (NEW)", type: "1/4-turn dual-outlet stop, 1/2 sweat x 3/8 comp faucet + 3/8 comp DW outlet", category: "pipe_accessory",
    boxes: [{ x0: riserX - ft(0.6), x1: riserX + ft(0.6), y0: riserY - ft(0.6), y1: riserY + ft(0.6), z0: D("gateValveZ") + 0.4, z1: D("stopZ") + 1.2, mat: MAT.brass, name: "stop body" },
      { x0: riserX - ft(0.85) + ft(0.3), x1: riserX - ft(0.6), y0: sY - ft(0.25), y1: sY + ft(0.25), z0: D("stopZ") - 0.25, z1: D("stopZ") + 0.25, mat: MAT.brass, name: "DW outlet" }] });
  add({ mark: "P-GATE", name: "Gate valve (existing)", type: "Brass gate valve with handwheel (existing; replace with the dual stop above it, or keep as a shutoff)", category: "pipe_accessory",
    boxes: [{ x0: riserX - ft(0.5), x1: riserX + ft(0.5), y0: riserY - ft(1.5), y1: riserY + ft(0.5), z0: D("gateValveZ") - 0.5, z1: D("gateValveZ") + 0.4, mat: MAT.brass, name: "gate valve" }] });
  add({ mark: "P-BRANCH", name: "DW branch tailpiece (NEW)", type: "1-1/2 in x 8 in DW branch tailpiece, 5/8 side nipple", category: "pipe_accessory",
    boxes: [{ x0: ldX - ft(0.8), x1: ldX + ft(0.8), y0: dY - ft(0.8), y1: dY + ft(0.8), z0: branchBot, z1: tailTop, mat: MAT.white, name: "tailpiece" },
      { x0: ldX - ft(0.3), x1: ldX + ft(0.3), y0: dY + ft(0.8), y1: nippleY, z0: D("branchZ") - 0.3, z1: D("branchZ") + 0.3, mat: MAT.white, name: "nipple (faces the wall)" }] });
  add({ mark: "P-TRAP", name: "P-trap (existing)", type: "1-1/2 ABS P-trap with continuous-waste tee", category: "pipe_accessory",
    boxes: [{ x0: ldX - ft(0.95), x1: ldX + ft(1.2), y0: dY - ft(0.95), y1: dY + ft(0.95), z0: D("trapBottomZ") + 3.2, z1: D("contWasteZ") + 1, mat: MAT.black, name: "tee" },
      { x0: ldX - ft(4.5), x1: ldX + ft(0.95), y0: dY - ft(0.95), y1: dY + ft(0.95), z0: D("trapBottomZ"), z1: D("trapArmZ") - 0.96, mat: MAT.black, name: "trap bend" }] });
  add({ mark: "P-WYE", name: "Wye with cleanout (existing)", type: "1-1/2 ABS wye, cleanout cap", category: "pipe_accessory",
    boxes: [{ x0: D("wyeX") - ft(1.5), x1: D("wyeX") + ft(1.5), y0: dY - ft(1.0), y1: dY + ft(1.0), z0: D("trapArmZ") + 1.0, z1: D("trapArmZ") + 4.5, mat: MAT.black, name: "cleanout" }] });
  add({ mark: "P-DW90", name: "DW 90 elbow (NEW)", type: "3/8 comp x 3/4 GHT dishwasher 90", category: "pipe_accessory",
    boxes: [{ x0: sX - ft(0.35), x1: sX + ft(1.5), y0: elbowY - ft(0.35), y1: elbowY + ft(0.35), z0: D("dwElbowZ") - 0.35, z1: D("dwElbowZ") + 0.49, mat: MAT.brass, name: "DW 90" }] });
  add({ mark: "P-STUB", name: "Existing stub elbow", type: "Brass compression elbow on the existing 3/8 stub (live unknown)", category: "pipe_accessory",
    boxes: [{ x0: stubX - ft(0.4), x1: stubX + ft(0.9), y0: D("stubY") - ft(0.4), y1: D("stubY") + ft(0.4), z0: D("stubZ"), z1: D("stubZ") + 1.0, mat: MAT.brass, name: "elbow" }] });

  // ── The Kitchen tab's view of the twin ──────────────────────────────────────────────────────────────────────────────
  // Each run as the tab draws it (start in metres, lengths in inches along it, out from its wall), and where each piece
  // it may replace stands in it. The pieces it keeps (the sink and its plumbing, the end panel, the corbels, the
  // soffit, the light, the boxes) carry no tag. The north run's 74 in is the peninsula's kitchen face to the east leg's
  // front: the walls give 98 in to the east wall, and the east leg's blind corner takes the last 24 in.
  const m = (f: number) => Math.round(f * 304.8) / 1000, i2 = (v: number) => Math.round(v * 100) / 100;
  const frames: Record<string, Frame> = {
    N: { id: "N", name: "Sink wall", start: { x: m(PK), y: m(N) }, dir: { x: 1, y: 0 }, front: { x: 0, y: -1 }, length: i2((E - bd - PK) * 12), cornerAdd: { start: D("baseDepth"), end: D("baseDepth") }, fillerAt: "start", uppers: true,
      window: { from: i2((windowCentre - ft(win.width / 2) - PK) * 12), to: i2((windowCentre + ft(win.width / 2) - PK) * 12), sill: win.sill, head: win.head },
      anchors: [{ kind: "sink", at: i2((windowCentre - PK) * 12) }],
      sinkCut: { from: i2((cut.x0 - PK) * 12), to: i2((cut.x1 - PK) * 12), out0: i2((N - cut.y1) * 12), out1: i2((N - cut.y0) * 12) } },
    E: { id: "E", name: "Range wall", start: { x: m(E), y: m(N) }, dir: { x: 0, y: -1 }, front: { x: -1, y: 0 }, length: i2((N - S) * 12), fillerAt: "end", uppers: true },
    P: { id: "P", name: "Peninsula", start: { x: m(backP), y: m(N) }, dir: { x: 0, y: -1 }, front: { x: 1, y: 0 }, length: D("peninsulaLen"), depth: D("baseDepth") - D("endPanel"), fillerAt: "end", uppers: false,
      overhangBack: D("overhangWest") + D("endPanel"), anchors: [{ kind: "dw", at: D("penCorner") + D("dwBayW") / 2 }] },
  };
  const along = (run: "N" | "E" | "P", worldFt: number) => i2(run === "N" ? (worldFt - PK) * 12 : (N - worldFt) * 12);
  const item = (mark: string, run: "N" | "E" | "P", kind: NonNullable<TwinTag["item"]>["kind"], from: number, w: number, model?: string) => { const pc = pieces.find(p => p.mark === mark)!; pc.tag = { replace: true, run: packFrame(frames[run]), item: { kind, from: i2(from), w: i2(w), ...(model ? { model } : {}) } }; };
  const upper = (mark: string, run: "N" | "E", kind: "wall" | "hood", a: number, b: number, bottom: number, top: number, depth: number) => { const pc = pieces.find(p => p.mark === mark)!; pc.tag = { replace: true, upper: { run, kind, from: Math.min(a, b), to: Math.max(a, b), bottom, top, depth } }; };
  const gone = (mark: string) => { const pc = pieces.find(p => p.mark === mark); if (pc) pc.tag = { replace: true }; };
  item("K-WESTBAY", "N", "base", 0, derived.westEndBay);
  item("K-SINKBASE", "N", "sink", derived.westEndBay, D("sinkBaseW"));
  item("K-NEOPEN", "N", "base", derived.westEndBay + D("sinkBaseW"), derived.neRegion - D("baseDepth"));
  item("K-EBLIND", "E", "blind", 0, blindW);
  item("K-RANGE", "E", "range", along("E", rg1), D("rangeW"), "RNG-30-SI");
  item("K-DRAWERS", "E", "drawers", along("E", dr1), D("drawerW"));
  item("K-FRIDGE", "E", "fridge", along("E", dr0), (dr0 - S) * 12, "REF-30-TF");
  item("K-PENCORNER", "P", "corner", 0, D("penCorner"));
  item("DW-1", "P", "dw", D("penCorner"), D("dwBayW"), "DW-24-BI");
  item("K-PENBASE", "P", "base", D("penCorner") + D("dwBayW"), derived.penBaseW);
  upper("U-NW", "N", "wall", along("N", nwX0), along("N", nwX1), D("upperBottom"), D("upperTop"), D("upperDepth"));
  upper("U-NE", "N", "wall", along("N", neX0), along("N", neX1), D("upperBottom"), D("upperTop"), D("upperDepth"));
  upper("U-CORNER", "E", "wall", 0, 12, D("upperBottom"), D("upperTop"), D("upperDepth"));
  upper("U-E18", "E", "wall", along("E", e18Top), along("E", e18Bot), D("upperBottom"), D("upperTop"), D("upperDepth"));
  upper("U-HOOD", "E", "wall", along("E", rg1), along("E", rg0), D("overHoodBottom"), D("upperTop"), D("upperDepth"));
  upper("K-HOOD", "E", "hood", along("E", rg1), along("E", rg0), D("overHoodBottom") - D("hoodH"), D("overHoodBottom"), D("hoodD"));
  upper("U-PLATES", "E", "wall", along("E", dr1), along("E", dr0), D("upperBottom"), D("upperTop"), D("upperDepth"));
  upper("U-FRIDGE", "E", "wall", along("E", dr0), along("E", dr0) + derived.overFridgeW, D("overFridgeBottom"), D("upperTop"), D("upperDepth"));
  for (const mk of ["U-VALANCE", "U-FILLER", "K-TOP-N", "K-TOP-E", "K-TOP-P"]) gone(mk);

  return { pieces, runs, derived, bay: { x0: backP, x1: PK, y0: bay0, y1: bay1 }, sink: { ldX, rdX, dY } };
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The script: delete the old K-* boxes, save types, place parts, route pipes, run Mutiny's clash report.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const OLD = ["K-SINK", "K-BLIND", "K-RANGE", "K-DRAWERS", "K-FRIDGE", "K-PENINSULA"];
function makeScript(windowCentre: number, win: { sill: number; head: number; width: number }, out: { pens: Penetration[]; runs: Run[]; derived: Record<string, number>; report?: unknown; moved?: string[] }) {
  return defineScript({
    kind: "layout",
    reads: { all: true },
    parameters: {},
    run(ctx) {
      const level = ctx.model.levels().find(l => l.kind === "level")!.id;
      const old = ctx.model.ofKind("part").filter((e: any) => OLD.includes(e.mark ?? "")) as any[];
      const oldTypes = [...new Set(old.map(e => e.typeId))];
      if (old.length) ctx.edit({ type: "delete_elements", ids: old.map(e => e.id), policy: "refuse" } as any);
      const stillUsed = new Set((ctx.model.ofKind("part") as any[]).map(e => e.typeId));
      const deadTypes = oldTypes.filter(t => !stillUsed.has(t));
      if (deadTypes.length) ctx.edit({ type: "delete_elements", ids: deadTypes, policy: "refuse" } as any);

      // The tape says the range wall is 121 in: the kitchen's south partition moves south to suit (never an outside wall).
      const dy = (D("southFace") - OLD_SOUTH_FACE) * 304.8;
      const part = (ctx.model.ofKind("wall") as any[]).find(w => Math.abs(w.start.y - 44.6 * 304.8) < 5 && Math.abs(w.end.y - 44.6 * 304.8) < 5 && Math.min(w.start.x, w.end.x) < 36 * 304.8 && Math.max(w.start.x, w.end.x) > 45 * 304.8);
      if (part && Math.abs(dy) > 0.5) {
        // The pocket door in the wall it tees into slides south with it, or it would run past that wall's new end.
        const pocket = (ctx.model.ofKind("opening") as any[]).find(o => o.mark === "DIN-POCKET");
        if (pocket) ctx.edit({ type: "move_elements", ids: [pocket.id], delta: { x: 0, y: dy } } as any);
        ctx.edit({ type: "move_elements", ids: [part.id], delta: { x: 0, y: dy } } as any);
        out.moved = [`wall ${part.id} (the kitchen/dining partition): ${(dy / 25.4).toFixed(2)} in (south)`, ...(pocket ? [`DIN-POCKET (the pocket door in the wall it tees into): ${(dy / 25.4).toFixed(2)} in (south)`] : [])];
      }
      const { pieces, runs, derived } = design(windowCentre, win);
      const panels = pieces.flatMap(pc => pc.boxes.map(box => ({ piece: pc.mark, box })));
      const found = holesFor(runs, panels);
      // --no-holes: the same model with the cabinet sides left whole, to prove the clash report sees the pipes in them.
      const holes = process.argv.includes("--no-holes") ? [] : found.holes, pens = found.pens;
      out.pens = pens; out.runs = runs; out.derived = derived;

      const types: { typeId: string; definition: any }[] = [];
      const placements: { typeId: string; mark: string; x: number; y: number }[] = [];
      for (const pc of pieces) {
        // Every box stands 0.5 mm clear of its neighbours: Mutiny hulls each connected solid per 450 mm cell for clash,
        // so touching panels would read as a solid cabinet (see DESIGNER-ASKS). Apart, each panel is its own piece.
        const boxes = pc.boxes.flatMap(b => cutHoles(b, holes)).map(shrink).filter(b => b.x1 > b.x0 && b.y1 > b.y0 && b.z1 > b.z0);
        const env = boxes[0] ?? (pc.extrude ? { x0: Math.min(...pc.extrude.pts.map(p => p[0])), x1: Math.max(...pc.extrude.pts.map(p => p[0])), y0: Math.min(...pc.extrude.pts.map(p => p[1])), y1: Math.max(...pc.extrude.pts.map(p => p[1])), z0: pc.extrude.z0, z1: pc.extrude.z1 } : null);
        if (!env) continue;
        const ox = (env.x0 + env.x1) / 2, oy = (env.y0 + env.y1) / 2;
        // A piece the Kitchen tab may replace says where it stands in its run (src/kitchen-model.ts reads it back).
        const b = parts.part(pc.name, { type: pc.type, category: pc.category, ...(pc.tag ? { description: TWIN_TAG + JSON.stringify(pc.tag) } : {}) } as any);
        for (const bx of boxes) {
          b.box({ length: units.in((bx.x1 - bx.x0) * 12), width: units.in((bx.y1 - bx.y0) * 12), height: units.in(bx.z1 - bx.z0) },
            { x: units.in(((bx.x0 + bx.x1) / 2 - ox) * 12), y: units.in(((bx.y0 + bx.y1) / 2 - oy) * 12), base: units.in(bx.z0), ...(bx.mat ? { material: bx.mat } : {}) });
        }
        if (pc.extrude) {
          const prof = parts.polygon(pc.extrude.pts.map(([x, y]) => [units.in((x - ox) * 12), units.in((y - oy) * 12)] as [any, any]));
          b.extrude(prof, { on: "plan", from: units.in(pc.extrude.z0), to: units.in(pc.extrude.z1), material: pc.extrude.mat });
        }
        for (const z of pc.clear ?? []) b.clearance({ id: z.id, name: z.name, purpose: "keep_out", face: z.face, depth: units.in(z.depthIn), fromFloor: true });
        const typeId = `chester.kitchen2.${pc.mark.toLowerCase()}`;
        types.push({ typeId, definition: b.build() });
        placements.push({ typeId, mark: pc.mark, x: ox, y: oy });
      }
      ctx.edit({ type: "save_part_types", label: "519 Chester kitchen twin (from the 11 Dec photos)", types } as any);
      for (const p of placements) {
        ctx.edit({ type: "place_part", partId: `part-kt-${p.mark.toLowerCase()}`, typeId: p.typeId, levelId: level, position: { x: p.x * 304.8, y: p.y * 304.8 }, rotationDeg: 0, mark: p.mark } as any);
      }
      for (const r of runs) {
        routes.along(ctx, {
          level, domain: "pipe", size: routes.pipe(units.in(r.nominalIn), r.material as any), height: units.in(r.pts[0][2]),
          system: { id: `sys-${r.id}`, kind: r.kind as any, name: r.name } as any,
          points: r.pts.map(([x, y, z]) => ({ x: units.ft(x), y: units.ft(y), height: units.in(z) })),
          ...(r.kind === "sanitary" ? { slope: { rise: units.in(0.25), per: units.ft(1) } } : {}),
          id: r.id,
        } as any);
      }
      // Saved views for the renders: the kitchen plan, a 3D of the U, and the dishwasher corridor cut open.
      const MM = 304.8, IN = 25.4;
      const box = (x0: number, x1: number, y0: number, y1: number, z0In: number, z1In: number) => ({
        center: { x: ((x0 + x1) / 2) * MM, y: ((y0 + y1) / 2) * MM, z: ((z0In + z1In) / 2) * IN },
        halfSize: { x: ((x1 - x0) / 2) * MM, y: ((y1 - y0) / 2) * MM, z: ((z1In - z0In) / 2) * IN }, rotationDeg: 0 });
      const cam = (eye: Pt, target: Pt, fovDeg: number, orthoHeightMm: number) => ({
        eye: { x: eye[0] * MM, y: eye[1] * MM, z: eye[2] * IN }, target: { x: target[0] * MM, y: target[1] * MM, z: target[2] * IN }, up: { x: 0, y: 0, z: 1 }, fovDeg, orthoHeightMm });
      const V = [
        { viewId: "view-kt-plan", name: "Kitchen twin - plan (cut at 40 in)", camera: cam([40.4, 49.6, 600], [40.4, 49.62, 0], 30, 11.5 * MM), projection: "orthographic", cropBox: box(33.5, 46.2, 44.2, 55.2, -1, 40), hide: [] as string[], style: "shaded_edges" },
        { viewId: "view-kt-plan-30", name: "Kitchen twin - rough-in plan (cut at 30 in)", camera: cam([38.2, 52.2, 600], [38.2, 52.22, 0], 30, 5.2 * MM), projection: "orthographic", cropBox: box(35.0, 41.6, 49.8, 55.0, -1, 30), hide: [] as string[], style: "shaded_edges" },
        { viewId: "view-kt-u", name: "Kitchen twin - 3D of the U", camera: cam([33.2, 43.6, 150], [41.0, 51.0, 30], 45, 14 * MM), projection: "perspective", cropBox: box(33.0, 46.2, 44.5, 55.2, -1, 91), hide: [] as string[], style: "realistic" },
        { viewId: "view-kt-corridor", name: "Kitchen twin - DW corridor cutaway", camera: cam([43.2, 46.0, 150], [37.9, 52.4, 10], 40, 8 * MM), projection: "perspective", cropBox: box(35.2, 41.4, 50.2, 54.8, -1, 34.3), hide: ["part-kt-dw-1", "part-kt-k-sink", "part-kt-k-top-n", "part-kt-k-top-p"], style: "shaded_edges" },
      ];
      for (const v of V) {
        ctx.edit({ type: "create_3d_view", viewId: v.viewId, name: v.name, camera: v.camera, projection: v.projection, cropBox: v.cropBox, cropView: true, showCropBox: false } as any);
        ctx.edit({ type: "set_view_properties", viewId: v.viewId, props: { visualStyle: v.style, detailLevel: "fine", ...(v.hide.length ? { hiddenElementIds: v.hide } : {}) } } as any);
      }
      out.report = checks.clashReport(ctx, { types: ["hard", "clearance", "placement", "dedicated_space"], detail: "full", maxFindings: 100 });
      ctx.report("Kitchen clash report", out.report as any);
      ctx.label("519 Chester: kitchen twin with the new dishwasher rough-in");
    },
  });
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Runner
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const here = path.dirname(fileURLToPath(import.meta.url));
const shared = path.resolve(here, "../../../..", "CHESTER-REAL", "model");
const args = process.argv.slice(2).filter(a => !a.startsWith("--"));
const inFile = args[0] ?? path.join(shared, "chester-dressed.model.json");
const outFile = args[1] ?? path.join(shared, "kitchen", process.argv.includes("--no-holes") ? "chester-kitchen.no-holes.model.json" : "chester-kitchen.model.json");

installFirstPartyAddOns();
if (!partGeometryReady()) setPartMeshProvider(new MeshCache(await loadManifoldEngine()));

const before: ModelState = JSON.parse(fs.readFileSync(inFile, "utf8"));
const win = Object.values(before.elements).find((e: any) => e.kind === "opening" && e.openingType === "window" && Math.abs(e.position.y / 304.8 - 54.7) < 0.3 && e.position.x / 304.8 > 37 && e.position.x / 304.8 < 45.6) as any;
if (!win) throw new Error("No north kitchen window found in the model.");
const windowCentre = win.position.x / 304.8;
const winSize = { sill: Math.round((win.values?.["opening.sill_mm"] ?? 914.4) / 25.4 * 100) / 100, head: Math.round(((win.values?.["opening.sill_mm"] ?? 914.4) + (win.height ?? 1219.2)) / 25.4 * 100) / 100, width: Math.round((win.width ?? 1219.2) / 25.4 * 100) / 100 };

const CHECK = { types: ["hard", "clearance", "placement", "dedicated_space"], detail: "full", maxFindings: 100 } as const;
const KITCHEN = { x0: 34.0, x1: 46.0, y0: 44.5, y1: 55.0 };
const inKitchen = (m: ModelState, ids: readonly string[]) => ids.some(id => {
  const e: any = (m.elements as any)[id]; if (!e) return false;
  const p = e.position ?? e.start ?? e.points?.[0]; if (!p) return false;
  const x = p.x / 304.8, y = p.y / 304.8; return x >= KITCHEN.x0 && x <= KITCHEN.x1 && y >= KITCHEN.y0 && y <= KITCHEN.y1;
});
const summarise = (m: ModelState) => {
  const r: any = evaluateClashReport(m, CHECK as any);
  const kitchen = (r.findings ?? []).filter((f: any) => inKitchen(m, f.elementIds ?? []));
  return { total: r.total, bySeverity: r.by_severity, byRule: r.by_rule, kitchen };
};
const b4 = summarise(before);

const features = Object.values(PROTOCOL_FEATURES) as string[];
const captured: { pens: Penetration[]; runs: Run[]; derived: Record<string, number>; report?: unknown; moved?: string[] } = { pens: [], runs: [], derived: {} };
const script = makeScript(windowCentre, winSize, captured);
const outp = await runScript(script, { slice: sliceModel(before, script.manifest.reads, [], features), values: {}, scriptHash: "chester:kitchen-twin" });
if (outp.kind !== "edits") throw new Error(`kitchen-twin returned ${outp.kind}: ${JSON.stringify(outp).slice(0, 2000)}`);
let m = before;
const feat = new Set(features);
for (const batch of outp.batches) {
  const r = withUpgradePolicy(f => feat.has(f), () => executeCommand(m, batch));
  if (!r.ok) throw new Error(`${batch.type}: ${r.error.message}`);
  m = { ...r.model, revision: (m.revision + 1) as Revision };
}
const after = summarise(m);

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify({ ...m, revision: 0 })); // revision 0, like the dressed house it starts from

const words = (f: any) => `${f.severity} ${f.rule}: ${f.message}`;
const lengths = captured.runs.map(r => ({ id: r.id, name: r.name, status: r.status, lengthIn: Math.round(runLength(r) * 10) / 10, lengthFt: Math.round(runLength(r) / 12 * 100) / 100 }));
const report = {
  input: path.basename(inFile), output: outFile, windowCentreFt: windowCentre, moved: captured.moved ?? [],
  derived: Object.fromEntries(Object.entries(captured.derived).map(([k, v]) => [k, Math.round(v * 100) / 100])),
  dims: DIM_ROWS, lengths,
  penetrations: captured.pens.map(p => ({ ...p, x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 })),
  clash: { before: { total: b4.total, bySeverity: b4.bySeverity, kitchen: b4.kitchen.map(words) }, after: { total: after.total, bySeverity: after.bySeverity, kitchen: after.kitchen.map(words) } },
};
fs.writeFileSync(path.join(path.dirname(outFile), "kitchen-twin.report.json"), JSON.stringify(report, null, 2));
console.log(`window centre x ${windowCentre.toFixed(3)} ft`);
console.log("moved:", captured.moved ?? []);
console.log("derived:", report.derived);
for (const l of lengths) console.log(`  ${l.status.padEnd(9)} ${l.name}: ${l.lengthIn} in (${l.lengthFt} ft)`);
console.log(`penetrations (${captured.pens.length}):`);
for (const p of report.penetrations) console.log(`  ${p.run} through ${p.piece} ${p.panel} at x ${p.x} y ${p.y} z ${p.z} in, hole ${p.holeIn} in`);
console.log(`clash before: ${b4.total} total, ${b4.kitchen.length} in the kitchen`); for (const f of b4.kitchen) console.log("   ", words(f));
console.log(`clash after:  ${after.total} total, ${after.kitchen.length} in the kitchen`); for (const f of after.kitchen) console.log("   ", words(f));
const inScript: any = captured.report;
console.log(`in-script checks.clashReport (whole model after the edits): ${inScript?.total} finding(s)`);
console.log(`wrote ${outFile}`);
