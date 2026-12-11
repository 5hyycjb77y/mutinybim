// 519 Chester: the living-room sliding bookcases (design riff), on top of the floors twin.
//   node --import tsx apps/chester-designer/scripts/bookcases-twin.mts [in.model.json] [out-dir]
// Reads CHESTER-REAL/model/floors/chester-floors.model.json (never writes it) and writes, in CHESTER-REAL/model/bookcases/:
//   chester-bookcases.model.json      option 1 (Mike's): two biparting 12 in leaves on wheels, top track for tip only
//   chester-bookcases-A.model.json    option A: the same, 8½ in shallow leaves
//   chester-bookcases-B.model.json    option B: two hidden-pivot bookcase doors in the opening
//   chester-bookcases-C.model.json    option C: fixed built-ins anchored to studs + two light panels on the hall side
//   bookcases-twin.report.json        what landed, Mutiny's clash check per option, swing samples for B, the move plan,
//                                     weights and tip numbers (the move/travel checks run in bookcases-travel.mts)
// Every leaf parks OPEN. Every change is a kernel command through house.apply(), checked by Mutiny.
// A generic part takes no free values (the kernel refuses chester.* keys on gen.generic_model), so each part's story
// (stand-in, hardware, role) rides in the report's partNotes instead of on the element (DESIGNER-ASKS, bookcases lane).
//
// ── Dimensions (inches; source: model = read from the baked model, photo = estimated from Mike's photos, design = our
// choice, tape = needs a tape on site). The full table, with notes, is ROOM in src/bookcases.ts and BOOKCASES.md. ──
//   opening 48 w × 84 h (model; photos look 60–72 w: TAPE)   casing 3.5 face (photo) × 0.75 proud (tape)
//   free wall: street side 48, family-room side 37.4 (model)  baseboard 3.5 × 0.5 (tape)   ceiling 96 (model)
//   receptacle: family-room side, 14.5 from the jamb, 14 up (photo)   switch: street side, 7.5 from jamb, 48 up (design)
//   option 1 leaf 28.5 w × 12 d × 88 h (design), 1 in off the wall (design), 4 wheels 3 × 1.25 (design), rail ¼ (design)
//   option A leaf 28.5 × 8.5 × 88; option B leaf 23.5 × 9 × 83.5 pivot; option C units 36 / 30 × 12 × 88, panels 28.5 × 1.25
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { boot, House } from "../src/house";
import { IN, mm, ROOM, option1Leaf, leafMass, tipCheck, TIP_LOADS, stopLiftG, pivotHeadLb, bookFeet, leafPartType, boxPartType, boxesPartType, type LeafSpec } from "../src/bookcases";

const here = path.dirname(fileURLToPath(import.meta.url));
const shared = path.resolve(here, "../../../..", "CHESTER-REAL", "model");
const args = process.argv.slice(2).filter(a => !a.startsWith("--"));
const inFile = args[0] ?? path.join(shared, "floors", "chester-floors.model.json");
const outDir = args[1] ?? path.join(shared, "bookcases");
const base = JSON.parse(fs.readFileSync(inFile, "utf8"));
await boot();

// ── Where things are, read from the model ──
const els0 = Object.values(base.elements) as any[];
const door = els0.find(e => e.kind === "opening" && e.mark === "LIV");
const wall = base.elements[door.hostId];
const living = els0.find(e => e.kind === "slab" && e.values?.mark === "FF-LIVING-DINING");
const level = els0.find(e => e.kind === "level").id;
const WALL_X = wall.start.x + wall.thickness / 2; // the living-room face (the living room is east of this wall)
const HALL_X = wall.start.x - wall.thickness / 2;
const OPEN_Y = door.position.y, HALF = door.width / 2, JAMB_F = OPEN_Y - HALF, JAMB_B = OPEN_Y + HALF; // F: street side, B: family-room side
const OAK = living.placement?.offsetMm ?? living.thickness; // finished floor top
const RAIL = OAK + mm(0.25);
const OPEN_H = door.height;
const CAS = mm(ROOM.casingWidth.inches), CAS_T = mm(ROOM.casingProud.inches);
const cornerB = els0.filter(e => e.kind === "wall" && Math.abs(e.start.y - e.end.y) < 1 && Math.min(e.start.x, e.end.x) < WALL_X && Math.max(e.start.x, e.end.x) > WALL_X && e.start.y > JAMB_B)
  .map(e => e.start.y - e.thickness / 2).sort((a, b) => a - b)[0];
console.log(`opening LIV: ${Math.round(door.width)} × ${Math.round(OPEN_H)} mm (${(door.width / IN).toFixed(1)} × ${(OPEN_H / IN).toFixed(1)} in), living face x=${WALL_X}, jambs y=${JAMB_F.toFixed(1)}/${JAMB_B.toFixed(1)}, oak top ${OAK} mm, family-room wall face y=${cornerB?.toFixed(1)}`);

type Placed = { id: string; mark: string; name: string; type: any; at: { x: number; y: number }; turn?: number; values?: Record<string, unknown> };
const vals = (v: Record<string, unknown>) => Object.fromEntries(Object.entries(v).map(([k, x]) => [`chester.bookcases.${k}`, x]));

// ── The room's own bits near the opening (stand-ins, sized from photos/typical; tape list) ──
function context(opts: { hallCasing?: boolean; plug?: boolean; recessed?: boolean } = {}): Placed[] {
  const out: Placed[] = [];
  const leg = boxPartType("Door casing leg (dark stain)", ROOM.casingProud.inches, ROOM.casingWidth.inches, ROOM.openingHeight.inches - OAK / IN, "architecture.walnut_wood", OAK / IN);
  const head = boxPartType("Door casing head (dark stain)", ROOM.casingProud.inches, door.width / IN + 2 * ROOM.casingWidth.inches, ROOM.casingWidth.inches, "architecture.walnut_wood", ROOM.openingHeight.inches);
  const sides: [number, string][] = [[WALL_X + CAS_T / 2, "LIV"], ...(opts.hallCasing ? [[HALL_X - CAS_T / 2, "HALL"] as [number, string]] : [])];
  for (const [x, side] of sides) {
    out.push({ id: `part-bc-casing-${side.toLowerCase()}-f`, mark: `BC-CASING-${side}-F`, name: "casing leg", type: leg, at: { x, y: JAMB_F - CAS / 2 }, values: vals({ standin: "casing: 3.5 in face from photos, 0.75 in proud (tape)" }) });
    out.push({ id: `part-bc-casing-${side.toLowerCase()}-b`, mark: `BC-CASING-${side}-B`, name: "casing leg", type: leg, at: { x, y: JAMB_B + CAS / 2 } });
    out.push({ id: `part-bc-casing-${side.toLowerCase()}-h`, mark: `BC-CASING-${side}-H`, name: "casing head", type: head, at: { x, y: OPEN_Y } });
  }
  const bb = (len: number) => boxPartType(`Baseboard ${Math.round(len / IN)} in`, ROOM.baseProud.inches, len / IN, ROOM.baseHeight.inches, "architecture.powder_coat_white", OAK / IN);
  const fStart = wall.start.y + 76.2, fLen = JAMB_F - CAS - fStart, bEnd = (cornerB ?? JAMB_B + 900), bLen = bEnd - (JAMB_B + CAS);
  out.push({ id: "part-bc-base-f", mark: "BC-BASE-F", name: "baseboard", type: bb(fLen), at: { x: WALL_X + mm(ROOM.baseProud.inches) / 2, y: fStart + fLen / 2 } });
  out.push({ id: "part-bc-base-b", mark: "BC-BASE-B", name: "baseboard", type: bb(bLen), at: { x: WALL_X + mm(ROOM.baseProud.inches) / 2, y: JAMB_B + CAS + bLen / 2 } });
  const ry = JAMB_B + mm(ROOM.receptacleFromJamb.inches), rz = ROOM.receptacleHeight.inches + OAK / IN;
  if (opts.recessed) {
    out.push({ id: "part-bc-receptacle", mark: "BC-RECEPT", name: "recessed receptacle", type: boxPartType("Recessed receptacle (plug sits inside the wall)", 0.05, 6.5, 6.5, "architecture.powder_coat_white", rz - 3.25),
      at: { x: WALL_X + mm(0.025), y: ry }, values: vals({ fix: "recessed (clock-style / TV-box) receptacle: the plug sits behind the wall face" }) });
  } else {
    out.push({ id: "part-bc-receptacle", mark: "BC-RECEPT", name: "receptacle", type: boxPartType("Duplex receptacle plate", 0.25, 2.75, 4.5, "architecture.powder_coat_white", rz - 2.25), at: { x: WALL_X + mm(0.125), y: ry },
      values: vals({ standin: "low receptacle right of the opening (from the living room); spot from photos, tape" }) });
    if (opts.plug !== false) out.push({ id: "part-bc-plug", mark: "BC-PLUG", name: "a plug in the receptacle", type: boxPartType("Plug (cord cap) in the receptacle", ROOM.plugProud.inches - 0.25, 1.5, 1.75, "architecture.charcoal_metal", rz - 0.875),
      at: { x: WALL_X + mm(0.25 + (ROOM.plugProud.inches - 0.25) / 2), y: ry }, values: vals({ standin: "a lamp or TV plug, 1.5 in proud (typical cord cap)" }) });
  }
  out.push({ id: "part-bc-switch", mark: "BC-SWITCH", name: "light switch", type: boxPartType("Switch plate", 0.25, 2.75, 4.5, "architecture.powder_coat_white", ROOM.switchHeight.inches + OAK / IN - 2.25),
    at: { x: WALL_X + mm(0.125), y: JAMB_F - mm(ROOM.switchFromJamb.inches) }, values: vals({ standin: "ASSUMED: living-room switch beside the opening at 48 in; where is it? tape" }) });
  return out;
}

// ── Sliding hardware: ledger + valance on the wall/header, a top channel with stops, two floor rails ──
const STANDOFF = 1; // in, leaf back off the wall face
function slideHardware(id: string, x0: number, sign: 1 | -1, depth: number, from: number, to: number, stops: number[], side: string): Placed[] {
  // x0: the wall face; sign: +1 into the living room, −1 into the hall; depth: carcass depth; from/to: y span of the track.
  const len = (to - from) / IN, cy = (from + to) / 2, pinX = STANDOFF + depth / 2, wheelX = depth / 2 - 1 - 0.625;
  const t = (lx: number) => lx; // readability
  const boxes: [number, number, number, number, number, number, string][] = [
    [sign * 0.75, 0, 88.5 + OAK / IN, t(1.5), len, 5.5, "architecture.wood_oak"], // ledger, lagged to studs and the header
    [sign * (STANDOFF + depth + 0.5) / 2, 0, 90 + OAK / IN, STANDOFF + depth + 0.5, len, 0.75, "architecture.powder_coat_white"], // valance / soffit
    [sign * (pinX - 0.4375), 0, 88.5 + OAK / IN, 0.125, len, 1.5, "architecture.brushed_stainless"], // channel flanges (slot 0.75 in)
    [sign * (pinX + 0.4375), 0, 88.5 + OAK / IN, 0.125, len, 1.5, "architecture.brushed_stainless"],
  ];
  for (const sy of stops) boxes.push([sign * pinX, (sy - cy) / IN, 88.5 + OAK / IN, 0.75, 0.75, 1.5, "architecture.charcoal_metal"]); // hard stops, rubber faced
  const track = boxesPartType(`Top guide track ${Math.round(len)} in (${side})`, boxes);
  const rails = boxesPartType(`Floor rails ${Math.round(len)} in, ¼ in, ramped (${side})`, [-1, 1].map(s => [sign * (STANDOFF + depth / 2 + s * wheelX), 0, OAK / IN, 1.5, len, 0.25, "architecture.brushed_stainless"] as [number, number, number, number, number, number, string]));
  return [
    { id: `part-bc-${id}-track`, mark: `BC-${id.toUpperCase()}-TRACK`, name: "top guide track", type: track, at: { x: x0, y: cy }, values: vals({
      role: "tip restraint only: captured guide pins in a channel on a ledger lagged to the studs and the header; never the ceiling (trusses)",
      soft_close: "dampers at both ends of travel", stops: "rubber-faced hard stops in the channel", cable: "flat cable carrier for the TV cord along the track" }) },
    { id: `part-bc-${id}-rails`, mark: `BC-${id.toUpperCase()}-RAILS`, name: "floor rails", type: rails, at: { x: x0, y: cy }, values: vals({
      role: "wheels run on the rails, not the oak; ¼ in aluminium flat bar, ramped edges, screwed through the oak into the slab", trip: "crosses the walk line through the opening" }) },
  ];
}

// ── The options ──
interface Mover { partId: string; mark: string; kind: "slide" | "swing"; axis: [number, number, number]; travelMm: number; label: string }
interface Option { key: string; file: string; title: string; parts: Placed[]; movers: Mover[]; leaves: { spec: LeafSpec; partId: string; pivot?: { offsetIn: number; spanIn: number } }[]; context: Placed[]; notes: string[] }

function slidingOption(key: string, title: string, depth: number, booksPerFt: [number, number] | undefined, file: string): Option {
  const front = { ...option1Leaf(`${key}-F`, { tv: true, depth, booksPerFt }), bumper: 1 as const };
  const back = { ...option1Leaf(`${key}-B`, { depth, booksPerFt }), bumper: -1 as const };
  const W = mm(front.width), x = WALL_X + mm(STANDOFF + depth / 2);
  const fPark = JAMB_F - CAS - W / 2, bPark = JAMB_B + CAS + W / 2; // parked open: the casing shows
  const fClosed = OPEN_Y - mm(0.25) - W / 2, bClosed = OPEN_Y + mm(0.25) + W / 2;
  const from = fPark - W / 2 - mm(2), to = bPark + W / 2 + mm(2);
  // Stops: the outer pins sit 3 mm off the end stops when parked; the inner pins meet a centre stop 3 mm past closed.
  const pin = mm(front.pins.fromEnd - front.pins.size / 2), half = mm(0.375); // pin's outer face from the leaf end
  const stops = [fPark - W / 2 + pin - 3 - half, bPark + W / 2 - pin + 3 + half];
  const centreFrom = fClosed + W / 2 - pin + 3 + half, centreTo = bClosed - W / 2 + pin - 3 - half;
  const nStops = Math.max(1, Math.ceil((centreTo - centreFrom) / mm(0.75)) + 1); // ¾ in blocks, first and last exactly 3 mm off
  for (let i = 0; i < nStops; i++) stops.push(nStops === 1 ? (centreFrom + centreTo) / 2 : centreFrom + (centreTo - centreFrom) * i / (nStops - 1));
  const k = key.toLowerCase();
  const leafVals = (s: LeafSpec) => vals({ option: key, leaf: s.label, width_in: s.width, depth_in: s.depth, height_in: s.height, wheels: "4 fixed polyurethane 3 × 1.25 in, on the rails", lock: "foot floor lock, open and closed", bumper: "rubber at the meeting edge", standoff_in: STANDOFF });
  return {
    key, file, title,
    parts: [
      ...slideHardware(k, WALL_X, 1, depth, from, to, stops, `option ${key}`),
      { id: `part-bc-${k}-front`, mark: `BC-${key}-FRONT`, name: `${front.label}`, type: leafPartType(front, { floorZ: OAK, railTop: RAIL }), at: { x, y: fPark }, values: leafVals(front) },
      { id: `part-bc-${k}-back`, mark: `BC-${key}-BACK`, name: `${back.label}`, type: leafPartType(back, { floorZ: OAK, railTop: RAIL }), at: { x, y: bPark }, values: leafVals(back) },
    ],
    movers: [
      { partId: `part-bc-${k}-front`, mark: `BC-${key}-FRONT`, kind: "slide", axis: [0, 1, 0], travelMm: fClosed - fPark, label: "street-side leaf (TV), parked → closed" },
      { partId: `part-bc-${k}-back`, mark: `BC-${key}-BACK`, kind: "slide", axis: [0, -1, 0], travelMm: bPark - bClosed, label: "family-room-side leaf, parked → closed" },
    ],
    leaves: [{ spec: front, partId: `part-bc-${k}-front` }, { spec: back, partId: `part-bc-${k}-back` }],
    context: context(), notes: [],
  };
}

function pivotOption(): Option {
  // Two hidden-pivot bookcase doors IN the opening, backs flush with the hall face, swinging into the living room.
  const gap = 0.25, w = (ROOM.openingWidth.inches - 3 * gap) / 2, d = 9;
  const mk = (id: string): LeafSpec => {
    const s = option1Leaf(id, { depth: d, booksPerFt: [14, 18] });
    const h = ROOM.openingHeight.inches - OAK / IN - 0.25, panels = [3.5, 15.5, 28.5, 41.5, 54.5, 67.5, h - 0.75]; // ¼ in under the head
    return { ...s, label: "pivot leaf", width: Math.floor(w * 4) / 4, height: h, bottom: 0.5, panels, shelves: panels.slice(0, 6).map(z => z + 0.75), hardwareLb: 18, tv: undefined };
  };
  const f = mk("B-F"), b = mk("B-B");
  const front = HALL_X + mm(d); // leaf front face, in the living room
  const pf = { x: d / 2, y: -f.width / 2 }, pb = { x: d / 2, y: b.width / 2 }; // pivot corner in each leaf's own frame
  const pivVals = vals({ option: "B", hardware: "heavy-duty floor + head pivot (hidden bookcase door hardware), rated for the loaded leaf", swing: "into the living room, 90°", lock: "magnetic catch + a latch at the head" });
  return {
    key: "B", file: "chester-bookcases-B.model.json", title: "Option B: two hidden-pivot bookcase doors",
    parts: [
      { id: "part-bc-b-front", mark: "BC-B-FRONT", name: "pivot leaf", type: leafPartType(f, { floorZ: OAK, pivot: pf }), at: { x: front, y: JAMB_F + mm(gap) }, values: pivVals },
      { id: "part-bc-b-back", mark: "BC-B-BACK", name: "pivot leaf", type: leafPartType(b, { floorZ: OAK, pivot: pb }), at: { x: front, y: JAMB_B - mm(gap) }, values: pivVals },
    ],
    movers: [
      { partId: "part-bc-b-front", mark: "BC-B-FRONT", kind: "swing", axis: [0, 0, -1], travelMm: 90, label: "street-side pivot leaf, closed → open 90°" },
      { partId: "part-bc-b-back", mark: "BC-B-BACK", kind: "swing", axis: [0, 0, 1], travelMm: 90, label: "family-room-side pivot leaf, closed → open 90°" },
    ],
    leaves: [{ spec: f, partId: "part-bc-b-front", pivot: { offsetIn: Math.hypot(d / 2, f.width / 2), spanIn: f.height } }, { spec: b, partId: "part-bc-b-back", pivot: { offsetIn: Math.hypot(d / 2, b.width / 2), spanIn: b.height } }],
    context: context(), notes: ["B parks CLOSED in its model (the doors live in the opening); open = swung 90° into the room"],
  };
}

function fixedOption(): Option {
  // Fixed built-ins anchored to studs on the living side; two light panels slide on a barn track on the HALL side.
  const unit = (id: string, width: number, tv: boolean): LeafSpec => ({ ...option1Leaf(id, { tv }), width, label: tv ? "fixed unit with the TV" : "fixed unit", hardwareLb: 10 });
  const uf = unit("C-F", 36, true), ub = unit("C-B", 30, false);
  const set = mm(ROOM.baseProud.inches + 0.125); // backs ⅝ in off the wall, just over the baseboard
  const x = WALL_X + set + mm(12) / 2;
  const fixedVals = vals({ option: "C", anchor: "screwed to studs through a back rail at top and bottom; cannot tip", receptacle: "behind the family-room-side unit: bring it through the unit (box extender) or move it" });
  // Panels: 28.5 × 1.25 in, ~22 lb each (light frame + fabric or slats), hung from a barn track on the hall side.
  const pw = 28.5, pd = 1.25, ph = 87, PW = mm(pw);
  const panelType = boxesPartType("Light sliding panel 28.5 × 87 in (hall side)", [
    [0, 0, OAK / IN + 0.75, pd, pw, ph, "architecture.fabric_boucle"],
    [0, 0, OAK / IN + 0.75, pd + 0.25, pw, 2, "architecture.wood_oak"], [0, 0, OAK / IN + ph - 1.25, pd + 0.25, pw, 2, "architecture.wood_oak"],
    [0, -pw / 2 + 1, OAK / IN + 0.75, pd + 0.25, 2, ph, "architecture.wood_oak"], [0, pw / 2 - 1, OAK / IN + 0.75, pd + 0.25, 2, ph, "architecture.wood_oak"],
    [0, -pw / 2 + 4, OAK / IN + ph + 0.75, 0.5, 0.5, 1.5, "architecture.brushed_stainless"], [0, pw / 2 - 4, OAK / IN + ph + 0.75, 0.5, 0.5, 1.5, "architecture.brushed_stainless"],
  ]);
  const px = HALL_X - mm(STANDOFF + pd / 2); // turned 180°, so its front faces the hall
  const fPark = JAMB_F - CAS - PW / 2, bPark = JAMB_B + CAS + PW / 2, fClosed = OPEN_Y - mm(0.25) - PW / 2, bClosed = OPEN_Y + mm(0.25) + PW / 2;
  const from = fPark - PW / 2 - mm(2), to = bPark + PW / 2 + mm(2), cy = (from + to) / 2, len = (to - from) / IN;
  const track = boxesPartType(`Barn track ${Math.round(len)} in (hall side)`, [
    [0.375, 0, 88.5 + OAK / IN, 0.75, len, 5.5, "architecture.wood_oak"],
    [STANDOFF + pd / 2 - 0.4375, 0, 87.75 + OAK / IN + 0.75 + 0.1, 0.125, len, 1.25, "architecture.charcoal_metal"],
    [STANDOFF + pd / 2 + 0.4375, 0, 87.75 + OAK / IN + 0.75 + 0.1, 0.125, len, 1.25, "architecture.charcoal_metal"],
    [STANDOFF + pd / 2, 0, 90 + OAK / IN, 1.25, len, 0.375, "architecture.charcoal_metal"],
  ]);
  const panelVals = vals({ option: "C", panel: "light frame + fabric or slats, ~22 lb", guide: "floor guide at the jamb, no rail across the walkway" });
  return {
    key: "C", file: "chester-bookcases-C.model.json", title: "Option C: fixed built-ins + light sliding panels (hall side)",
    parts: [
      { id: "part-bc-c-front", mark: "BC-C-FRONT", name: "fixed unit with the TV", type: leafPartType(uf, { floorZ: OAK, fixed: true }), at: { x, y: JAMB_F - CAS - mm(36 + 0.0625) / 2 - mm(0.0625) / 2 }, values: fixedVals },
      { id: "part-bc-c-back", mark: "BC-C-BACK", name: "fixed unit", type: leafPartType(ub, { floorZ: OAK, fixed: true }), at: { x, y: JAMB_B + CAS + mm(30 + 0.125) / 2 }, values: fixedVals },
      { id: "part-bc-c-track", mark: "BC-C-TRACK", name: "barn track (hall side)", type: track, at: { x: HALL_X, y: cy }, turn: 180, values: vals({ role: "barn track on a ledger lagged to the studs and the header, hall side" }) },
      { id: "part-bc-c-panel-f", mark: "BC-C-PANEL-F", name: "sliding panel", type: panelType, at: { x: px, y: fPark }, turn: 180, values: panelVals },
      { id: "part-bc-c-panel-b", mark: "BC-C-PANEL-B", name: "sliding panel", type: panelType, at: { x: px, y: bPark }, turn: 180, values: panelVals },
    ],
    // Turned 180°: the part's own +y is the world's −y.
    movers: [
      { partId: "part-bc-c-panel-f", mark: "BC-C-PANEL-F", kind: "slide", axis: [0, -1, 0], travelMm: fClosed - fPark, label: "street-side panel (hall), parked → closed" },
      { partId: "part-bc-c-panel-b", mark: "BC-C-PANEL-B", kind: "slide", axis: [0, 1, 0], travelMm: bPark - bClosed, label: "family-room-side panel (hall), parked → closed" },
    ],
    leaves: [{ spec: uf, partId: "part-bc-c-front" }, { spec: ub, partId: "part-bc-c-back" }],
    context: context({ hallCasing: true }), notes: ["the fixed units' wheels/rail stand-ins are a plinth here (the builder's leaf); they don't move"],
  };
}

const OPTIONS: Option[] = [
  slidingOption("1", "Option 1 (Mike's): biparting 12 in leaves on wheels, top track for tip only", 12, undefined, "chester-bookcases.model.json"),
  slidingOption("A", "Option A: biparting shallow 8½ in leaves", 8.5, [14, 18], "chester-bookcases-A.model.json"),
  pivotOption(),
  fixedOption(),
];

fs.mkdirSync(outDir, { recursive: true });
const report: any = { input: path.basename(inFile), room: { openingMm: [door.width, OPEN_H], wallFaceX: WALL_X, hallFaceX: HALL_X, jambs: [JAMB_F, JAMB_B], oakTopMm: OAK, familyWallFaceY: cornerB }, dims: ROOM, options: [] };
const ids = (h: House) => new Set(Object.keys(h.raw.elements));

for (const opt of OPTIONS) {
  const h = new House(structuredClone(base));
  const log: string[] = [], refused: string[] = [];
  const all = [...opt.context, ...opt.parts];
  const before = h.check().map(p => p.message);
  for (const p of all) {
    const r = h.apply([{ type: "place_part", partId: p.id, typeId: `chester.bookcases.${p.id.replace(/^part-bc-/, "")}`, partType: p.type, levelId: level, position: p.at, rotationDeg: p.turn ?? 0, mark: p.mark }], `bookcases ${opt.key}: ${p.name}`, [p.id], { allowNew: true });
    (r.ok ? log : refused).push(`${p.mark}: ${r.ok ? "landed" : `REFUSED ${r.error ?? ""}`}${r.problems?.length ? ` (new: ${r.problems.map(q => q.message).join("; ")})` : ""}`);
  }
  const after = h.check().filter(p => !before.includes(p.message));
  // Swing samples for B (Moves V1 checks straight slides only): turn each leaf in 10° steps and run Mutiny's clash check.
  const swing: any[] = [];
  for (const mv of opt.movers.filter(m => m.kind === "swing")) {
    for (let a = 0; a <= mv.travelMm; a += 10) {
      const ran = h.run([{ type: "rotate_elements", ids: [mv.partId], angleDeg: a * mv.axis[2] }]);
      if ("error" in ran) { swing.push({ partId: mv.partId, deg: a, error: ran.error }); continue; }
      const probs = h.check(ran.state).filter(p => !before.includes(p.message) && p.ids.includes(mv.partId));
      swing.push({ partId: mv.partId, deg: a, contacts: probs.map(p => p.message) });
    }
  }
  const leaves = opt.leaves.map(l => {
    const books = leafMass(l.spec, "high"), low = leafMass(l.spec, "low"), empty = leafMass(l.spec, "empty");
    const tips = opt.key === "C" || opt.key === "B" ? [] : [books, empty].flatMap(m => TIP_LOADS(l.spec).map(t => ({ case: m === books ? "full (high book load)" : "empty (books out)", ...tipCheck(l.spec, m, t) })));
    return {
      partId: l.partId, label: l.spec.label, sizeIn: [l.spec.width, l.spec.depth, l.spec.height], bookFt: bookFeet(l.spec), booksPerFt: l.spec.booksPerFt,
      weightLb: { low: low.lb, high: books.lb, empty: empty.lb }, comIn: { fromBack: books.x, up: books.z }, breakdown: books.parts,
      perWheelLb: opt.key === "1" || opt.key === "A" ? Math.round(books.lb / 4) : undefined,
      stopLiftG: opt.key === "1" || opt.key === "A" ? stopLiftG(l.spec, books) : undefined,
      pivotHeadLb: l.pivot ? pivotHeadLb(books, l.pivot.offsetIn, l.pivot.spanIn) : undefined,
      tips,
    };
  });
  const out = path.join(outDir, opt.file);
  fs.writeFileSync(out, JSON.stringify({ ...h.raw, revision: 0 }));
  // Fix variants for the move check: the receptacle with nothing plugged in, and a recessed receptacle.
  const variants: Record<string, string> = {};
  if (opt.key === "1" || opt.key === "A") for (const [tag, ctx] of [["noplug", context({ plug: false })], ["recessed", context({ recessed: true })]] as const) {
    const hv = new House(structuredClone(base));
    for (const p of [...ctx, ...opt.parts]) hv.apply([{ type: "place_part", partId: p.id, typeId: `chester.bookcases.${p.id.replace(/^part-bc-/, "")}`, partType: p.type, levelId: level, position: p.at, rotationDeg: p.turn ?? 0, mark: p.mark }], "variant", [p.id], { force: true });
    const f = path.join(outDir, "variants", opt.file.replace(".model.json", `.${tag}.model.json`));
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ ...hv.raw, revision: 0 })); variants[tag] = path.relative(outDir, f);
  }
  report.options.push({ key: opt.key, title: opt.title, file: opt.file, variants, partNotes: Object.fromEntries(all.filter(p => p.values).map(p => [p.mark, Object.fromEntries(Object.entries(p.values!).map(([k, v]) => [k.replace("chester.bookcases.", ""), v]))])), notes: opt.notes, log, refused, newProblems: after.map(p => ({ severity: p.severity, message: p.message, ids: p.ids })), swing, movers: opt.movers, leaves });
  console.log(`\n${opt.title}\n  wrote ${out}  (${all.length} parts, ${refused.length} refused, ${after.length} new problems)`);
  for (const p of after) console.log(`   ! ${p.severity}: ${p.message}`);
  for (const l of leaves) console.log(`   ${l.label}: ${l.weightLb.empty}–${l.weightLb.high} lb, ${l.bookFt} ft of shelf; max top-track reaction ${Math.max(0, ...l.tips.map(t => t.trackReactionLb))} lb${l.pivotHeadLb ? `; head pivot ${l.pivotHeadLb} lb` : ""}`);
  for (const r of refused) console.log("   REFUSED", r);
}
fs.writeFileSync(path.join(outDir, "bookcases-twin.report.json"), JSON.stringify(report, null, 2));
console.log(`\nwrote ${path.join(outDir, "bookcases-twin.report.json")}`);
