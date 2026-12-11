// node --import tsx apps/chester-designer/scripts/kitchen-smoke.mts <model.json | house.json>: build the kitchen, swap
// to a 36 in range, switch to flat-pack, all through house.apply() in Node, no browser. Prints what Mutiny said.
import fs from "node:fs";
import { boot, House } from "../src/house";
import { nameFurniture, plain } from "../src/words";
import { checkKitchen, swap, toLine } from "../src/kitchen";
import { kitchenCommands, nameKitchen, priceKitchen, readKitchen } from "../src/kitchen-model";

await boot();
const d = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const h = new House(d.model ?? d);
const room = h.rooms().find(r => /kitchen/i.test(r.name))!.outline;
const say = (what: string, r: { ok: boolean; error?: string; problems?: { message: string }[] }) => { nameFurniture(h); nameKitchen(h); console.log(`${what}:`, r.ok ? "landed" : "REFUSED", r.error ?? "", (r.problems ?? []).map(p => plain(h, p.message))); };
const checks = (what: string) => { const k = readKitchen(h.raw); console.log(`  checks (${what}):`); for (const f of checkKitchen(k.runs, room)) console.log(`   [${f.verdict}] ${f.words}`); };

console.log("kitchen problems before:", h.check().filter(p => p.ids.some(id => /^part-/.test(id))).length, "of", h.check().length);
let k = readKitchen(h.raw), t = performance.now();
console.log(`as it is (${k.twin ? "the measured twin" : "the photo guess"}):`, k.runs.map(r => `${r.id} ${r.length.toFixed(2)} in: ${r.items.map(i => i.model ?? `${i.kind}${+i.w.toFixed(2)}`).join(" ")}`).join(" | "));
console.log("  uppers:", Object.entries(k.ups).map(([id, u]) => `${id} ${u.length}`).join(", "));
// "Make it real cabinets": every run onto the 3 in line, exactly as the tab does it.
const real = k.runs.map(r => { const f = toLine(r, "inch"); console.log(`  to the 3 in line ${r.id}:`, f.ok, f.why ?? "", f.changed.join(" ")); return { ...r, items: f.items }; });
let c = kitchenCommands(h.raw, real, "inch");
say(`build (${c.ids.length} parts, ${(performance.now() - t).toFixed(0)} ms)`, h.apply(c.commands, "build the kitchen", c.ids));
console.log(`  holes sawn (${c.sawn.length}):`, c.sawn.map(x => `${x.mark} ${x.panel} ${x.saw} (${x.pipe})`).join("; "));
k = readKitchen(h.raw);
console.log("  read back:", k.built, k.line, k.runs.map(r => `${r.id}: ${r.items.map(i => i.model ?? `${i.kind}${i.w}`).join(" ")}`).join(" | "));
console.log("  frames:", k.runs.map(r => `${r.id} ${r.start.x.toFixed(3)},${r.start.y.toFixed(3)} ${r.dir.x},${r.dir.y} ${r.length}`).join(" | "));
console.log("  price:", JSON.stringify(priceKitchen(h.raw)));
checks("as built");

const E = k.runs.find(r => r.id === "E")!, ri = E.items.findIndex(i => i.kind === "range");
const s = swap(E, k.line, ri, { kind: "range", w: 36, model: "RNG-36-GS" });
console.log("swap to 36:", s.ok, s.changed, s.why ?? "", s.items.map(i => i.model ?? `${i.kind}${i.w}`).join(" "));
const runs2 = k.runs.map(r => (r.id === "E" ? { ...r, items: s.items } : r));
c = kitchenCommands(h.raw, runs2, k.line);
say("swap lands", h.apply(c.commands, "swap the range", c.ids));
console.log(`  holes sawn (${c.sawn.length})`);
console.log("  price:", JSON.stringify(priceKitchen(h.raw)));
checks("36 in range");

const flat = readKitchen(h.raw).runs.map(r => { const f = toLine(r, "flat"); console.log(`flat ${r.id}:`, f.ok, f.why ?? "", f.items.map(i => i.model ?? `${i.kind}${i.w}`).join(" ")); return f.ok ? { ...r, items: f.items } : r; });
c = kitchenCommands(h.raw, flat, "flat");
say("flat-pack lands", h.apply(c.commands, "flat-pack", c.ids));
console.log("  read back:", readKitchen(h.raw).runs.map(r => `${r.id}: ${r.items.map(i => i.model ?? `${i.kind}${+i.w.toFixed(2)}`).join(" ")}`).join(" | "));
console.log(`  holes sawn (${c.sawn.length})`);
const left = h.check(); console.log("problems after:", left.length, left.map(p => plain(h, p.message)));
console.log("  price:", JSON.stringify(priceKitchen(h.raw)));
console.log("undo:", h.undo(), readKitchen(h.raw).line);
