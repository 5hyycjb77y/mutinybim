// node --import tsx apps/chester-designer/scripts/smoke.ts <model.json>: the house kit end to end, no browser.
import fs from "node:fs";
import { boot, House, partTypeFor } from "../src/house";
import { fitPiece } from "../src/fit";
await boot();
const h = new House(JSON.parse(fs.readFileSync(process.argv[2], "utf8")));
let t = performance.now(); const p0 = h.check(); console.log("check", (performance.now() - t).toFixed(1), "ms", p0.length, "problems"); p0.slice(0, 6).forEach(p => console.log(" ", p.severity, p.message));
console.log("rooms", h.rooms().map(r => `${r.name} ${r.area.toFixed(1)}`).join(", "));
const sofa = h.find("F-SOFA")!; console.log("sofa", sofa.name, sofa.at, sofa.turn);
const bad = h.apply(h.moveCommands(sofa.id, { x: h.find("F-DINING")!.at.x, y: h.find("F-DINING")!.at.y }), "move", [sofa.id]);
console.log("onto dining:", bad.ok, bad.problems?.map(p => p.message));
const ok = h.apply(h.moveCommands(sofa.id, { x: sofa.at.x + 0.05 }), "move", [sofa.id]); console.log("nudge:", ok.ok, ok.problems?.map(p => p.message));
const def = partTypeFor("Sofa", "box", 2.13, 0.97, 0.86, 0.6);
t = performance.now(); const r = await fitPiece(h, def, "Living / dining", [0.97, 2.13]);
console.log("fit", r.fits.length, "of", r.tried, "in", r.ms, "ms best", r.best);
if (r.best) console.log("place", h.place(def, r.best.at, r.best.turn).ok);
const wall = h.walls()[0]; console.log("paint", h.setValues([wall.id], { "material.interior_id": "architecture.plaster_warm" }, "paint").ok);
