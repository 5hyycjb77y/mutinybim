// node --import tsx apps/chester-designer/scripts/walls-smoke.mts <house.json>: take the demo walls out in Node, no browser.
import fs from "node:fs";
import { boot, House, beamTypeFor } from "../src/house";
import { callWalls } from "../src/walls";
import { sizeBeam } from "../src/beam";
import { priceBeam } from "../src/price";
import { OLD_WALLS } from "../src/chester";

await boot();
const d = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const h = new House(d.model ?? d);
const before = h.check().length;
console.log("rooms before:", h.rooms().map(r => `${r.name} ${(r.area * 10.764).toFixed(0)}`).join(", "));
const wallId = "wall-7f5f84a562b79546-1";
const c = callWalls(h.walls(), h.rooms()).find(x => x.id === wallId)!;
const b = sizeBeam(c.length, c.tributary!);
const s = b.pick!.section;
const def = beamTypeFor(`Beam ${s.short}`, c.length, (s.plies * s.b * 25.4) / 1000, (s.d * 25.4) / 1000);
let t = performance.now();
const r = h.takeOutWall(wallId, { def, name: `B-1` });
console.log("take out:", r.ok, r.error ?? "", r.problems?.map(p => p.message), `${(performance.now() - t).toFixed(0)} ms`);
console.log("rooms after:", h.rooms().map(r => `${r.name} ${(r.area * 10.764).toFixed(0)}`).join(", "));
console.log("beam:", r.id, JSON.stringify((h.raw.elements as any)[r.id!]?.position), "problems before/after", before, h.check().length);
console.log("ceilings:", (Object.values(h.raw.elements) as any[]).filter(e => e.kind === "ceiling").length);
console.log("price:", JSON.stringify(priceBeam(h.raw, r.id!, b)));
const old = OLD_WALLS[0];
const back = h.putWallBack(old.wall.from, old.wall.to, old.wall.thickness, old.wall.height, ["Bedroom", "Bedroom (north)"]);
console.log("put back:", back.ok, back.error ?? "", back.problems?.map(p => p.message), h.rooms().filter(r => /Bedroom/.test(r.name)).map(r => `${r.name} ${(r.area * 10.764).toFixed(0)}`));
const undo = h.undo(); console.log("undo:", undo, h.rooms().filter(r => /Bedroom/.test(r.name)).length);
