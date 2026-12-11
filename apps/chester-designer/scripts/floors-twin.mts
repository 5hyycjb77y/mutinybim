// 519 Chester floors twin: the floors as installed (Nov 2026), on top of the exterior twin.
//   node --import tsx apps/chester-designer/scripts/floors-twin.mts [in.model.json] [out.model.json]
// Reads CHESTER-REAL/model/exterior/chester-exterior.model.json (never writes it) and writes
// CHESTER-REAL/model/floors/chester-floors.model.json plus floors-twin.report.json. Re-runnable: same input, same output.
//
// What's down (the installer's invoice, Nov 2026; Mike's photo and note): Mercier Red Oak Pro, engineered, 5 in boards,
// ½ in thick, a smoky medium-brown stain, glued down on the slab, in the living, family, hall, entry and bedrooms (and
// their closets), all running ONE direction through every room. Which direction isn't known: this assumes along the
// house's long axis (east–west), and says so. The wet rooms (main bathroom, ensuite, laundry) are grey sheet vinyl for
// now, a temporary cover while the reno is on, with a reducer strip at each oak edge. The kitchen stays bare slab, as it is today. Every change is a kernel command through house.apply(), checked by Mutiny.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parts, units } from "@permitzip/bim-script";
import { boot, House } from "../src/house";

const here = path.dirname(fileURLToPath(import.meta.url));
const shared = path.resolve(here, "../../../..", "CHESTER-REAL", "model");
const args = process.argv.slice(2).filter(a => !a.startsWith("--"));
const inFile = args[0] ?? path.join(shared, "exterior", "chester-exterior.model.json");
const outFile = args[1] ?? path.join(shared, "floors", "chester-floors.model.json");

// ── The floors. Mutiny's catalogue has no red oak, no stain and no board direction, and no vinyl: the closest
// materials stand in, and what's really there rides along as values on each floor (DESIGNER-ASKS F-01, F-02). ──
const OAK = { material: "architecture.wood_oak", thicknessIn: 0.5 };
// Grey sheet vinyl: the catalogue has no vinyl; a plain smooth grey enamel is the closest look (no grout grid, no veining).
const VINYL = { material: "plumbing_gas.equipment_enamel_grey", thicknessIn: 0.125 };
const WET = [ // the wet rooms, each with its door to the oak; grey sheet vinyl laid as a temporary cover during the reno
  { floor: "FF-BATH", door: "BATH", name: "main bathroom" },
  { floor: "FF-ENSUITE", door: "ENS", name: "ensuite" },
  { floor: "FF-LAUNDRY", door: "LAUN", name: "laundry" },
];
const SLAB = { material: "architecture.concrete_slab" };
const BOARD_DIRECTION_DEG = 0; // east–west, along the house's long axis: an ASSUMPTION until someone looks
const OAK_ROOMS = ["FF-LIVING-DINING", "FF-FAMILY", "FF-ENTRY-HALL", "FF-COAT-CLOSET", "FF-PRIMARY-BEDROOM", "FF-W-I-C-", "FF-BEDROOM"];
const OAK_WORDS = "Mercier Red Oak Pro, engineered, 5 in boards, 1/2 in, smoky medium-brown stain, glued down on the slab";

await boot();
const h = new House(JSON.parse(fs.readFileSync(inFile, "utf8")));
const els = () => Object.values(h.raw.elements) as any[];
const floor = (mark: string) => els().find(e => e.kind === "slab" && e.values?.mark === mark);
const log: string[] = [], refused: string[] = [];
const go = (what: string, commands: object[], touched: string[]) => {
  const r = h.apply(commands, `floors: ${what}`, touched);
  (r.ok ? log : refused).push(`${what}: ${r.ok ? "landed" : `REFUSED ${r.error ?? ""} ${(r.problems ?? []).map(p => p.message).join("; ")}`}`);
};

// A finish floor's top sits this far over the level: thinner flooring keeps its underside on the slab.
const onSlab = (floors: any[], thicknessIn: number) => floors.filter(f => f.placement).map(f => ({ type: "set_element_placement", elementId: f.id, placement: { ...f.placement, offsetMm: Math.round(thicknessIn * 254) / 10 } }));
const oak = OAK_ROOMS.map(floor).filter(Boolean);
go(`engineered red oak in ${oak.length} rooms`, [
  { type: "set_element_values", elementIds: oak.map(e => e.id), values: { "material.id": OAK.material, "chester.floor_finish": OAK_WORDS, "chester.board_direction_deg": BOARD_DIRECTION_DEG, "chester.board_direction_note": "assumed: along the house's long axis (east-west); one direction through every room; check on site", "chester.floor_source": "installer's invoice, Nov 2026" } },
  { type: "set_element_thickness", elementIds: oak.map(e => e.id), thicknessMm: OAK.thicknessIn * 25.4 },
  ...onSlab(oak, OAK.thicknessIn),
], oak.map(e => e.id));

const wet = WET.map(w => ({ ...w, el: floor(w.floor) })).filter(w => w.el);
go(`grey sheet vinyl in ${wet.map(w => w.name).join(", ")} (temporary, reno)`, [
  { type: "set_element_values", elementIds: wet.map(w => w.el.id), values: { "material.id": VINYL.material, "chester.floor_finish": "grey sheet vinyl: temporary (reno); reducer strip at the oak edge", "chester.floor_status": "temporary (reno)" } },
  { type: "set_element_thickness", elementIds: wet.map(w => w.el.id), thicknessMm: VINYL.thicknessIn * 25.4 },
  ...onSlab(wet.map(w => w.el), VINYL.thicknessIn),
], wet.map(w => w.el.id));

const kit = floor("FF-KITCHEN");
if (kit) go("bare slab in the kitchen, as it is", [
  { type: "set_element_values", elementIds: [kit.id], values: { "material.id": SLAB.material, "chester.floor_finish": "bare concrete slab (as it is today); the oak later is Mike's call" } },
], [kit.id]);

// A reducer strip across each wet room's doorway, on the vinyl side of the wall, stepping down from the oak.
const insideRing = (p: { x: number; y: number }, ring: { x: number; y: number }[]) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if ((ring[i].y > p.y) !== (ring[j].y > p.y) && p.x < (ring[j].x - ring[i].x) * (p.y - ring[i].y) / (ring[j].y - ring[i].y) + ring[i].x) c = !c;
  return c;
};
const STRIP = 1.75 * 25.4; // mm, strip width across the threshold
const level = els().find(e => e.kind === "level")?.id;
const reducers: string[] = [];
for (const w of wet) {
  const door = els().find(e => e.kind === "opening" && e.mark === w.door), wall = door && h.el(door.hostId) as any;
  if (!door || !wall) { refused.push(`reducer at the ${w.name}: no door ${w.door}`); continue; }
  const len = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y), nx = -(wall.end.y - wall.start.y) / len, ny = (wall.end.x - wall.start.x) / len;
  const off = wall.thickness / 2 + STRIP / 2 + 2, ring = w.el.outline;
  const side = insideRing({ x: door.position.x + nx * off, y: door.position.y + ny * off }, ring) ? 1 : -1;
  const mark = `F-REDUCER-${w.door}`, id = `part-f-reducer-${w.door.toLowerCase()}`;
  const old = els().filter(e => e.kind === "part" && e.mark === mark).map(e => e.id);
  const b = parts.part("Reducer strip", { type: `Oak-to-vinyl reducer at the ${w.name} door`, category: "generic" } as any);
  b.box({ length: units.in(1.75), width: units.mm(door.width), height: units.in(OAK.thicknessIn) }, { material: OAK.material } as any);
  const rot = Math.atan2(ny, nx) * 180 / Math.PI; // the strip's length (x) runs across the wall, its width along the door
  go(`reducer at the ${w.name} door`, [...(old.length ? [{ type: "delete_elements", ids: old }] : []),
    { type: "place_part", partId: id, typeId: `chester.floors.reducer-${w.door.toLowerCase()}`, partType: b.build(), levelId: level, position: { x: door.position.x + nx * off * side, y: door.position.y + ny * off * side }, rotationDeg: Math.round(rot), mark }], [id]);
  reducers.push(mark);
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify({ ...h.raw, revision: 0 }));
const report = { input: path.basename(inFile), output: outFile, oakRooms: oak.map(e => e.values.mark), vinylRooms: wet.map(w => w.floor), reducers, boardDirectionDeg: BOARD_DIRECTION_DEG, boardDirection: "ASSUMED east-west (long axis)", log, refused, problemsAfter: h.check().map(p => p.message) };
fs.writeFileSync(path.join(path.dirname(outFile), "floors-twin.report.json"), JSON.stringify(report, null, 2));
for (const l of [...log, ...refused]) console.log(" ", l);
console.log(`problems after: ${report.problemsAfter.length}`); for (const p of report.problemsAfter) console.log("   ", p);
console.log(`wrote ${outFile}`);
if (refused.length) process.exit(1);
