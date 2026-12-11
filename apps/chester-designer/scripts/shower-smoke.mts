// node --import tsx apps/chester-designer/scripts/shower-smoke.mts <model.json>: the shower through the kernel, no browser.
import fs from "node:fs";
import { boot, House } from "../src/house";
import { derive, DEFAULTS, type ShowerDesign } from "../src/shower";
import { siteFor, landShower, showerIn, priceShower, removeShower } from "../src/shower-house";
import { showerRough } from "../src/shower-price";
await boot();
const h = new House(JSON.parse(fs.readFileSync(process.argv[2], "utf8")));
const before = h.check().length;
for (const key of ["bath", "ensuite"] as const) {
  const site = siteFor(h, key)!;
  console.log(`\n== ${site.name}`, JSON.stringify(site.rect), "doors", site.doors.map(d => `${d.side} ${(d.width / 0.0254).toFixed(0)}in`), "windows", site.windows.map(w => w.side));
  for (const [s, w] of Object.entries(site.walls)) console.log(`  ${s}: ${w!.verdict} · behind ${w!.behind || "(outside)"} · ${w!.why.slice(0, 70)}`);
  const d0 = derive(DEFAULTS[key], site);
  console.log("  default:", d0.ok ? "ok" : d0.refusals, "\n   ", d0.checks.map(c => `${c.level}: ${c.text}`).join("\n    "));
  const r = landShower(h, DEFAULTS[key], site);
  console.log("  land:", r.ok, r.error ?? "", r.problems?.map(p => p.message));
  const got = showerIn(h, key); console.log("  in house:", got?.id, "design back:", JSON.stringify(got?.design) === JSON.stringify(DEFAULTS[key]));
  const rough = showerRough(DEFAULTS[key], r.derived);
  console.log("  rough:", rough.low, "–", rough.high, "kit:", got && priceShower(h.raw, got.id, (rough.low + rough.high) / 2));
  // Change it: walk-in, bigger, a seat; land again (old part and type swapped out).
  const next: ShowerDesign = key === "bath" ? { ...DEFAULTS.bath, layout: "shower", w: 72, d: 36, glassIn: 30, bench: "end", drain: "wet" } : { ...DEFAULTS.ensuite, w: 60 };
  const r2 = landShower(h, next, site);
  console.log("  change:", r2.ok, r2.error ?? "", r2.problems?.map(p => p.message), "types:", Object.values(h.raw.elements).filter((e: any) => e.kind === "part_type" && /shower/.test(e.id)).length);
  if (!r2.ok && r2.problems) { const f = landShower(h, next, site, { force: true }); console.log("  forced:", f.ok); }
}
console.log("\nundo:", h.undo(), "bath design:", showerIn(h, "bath")?.design?.w, "ensuite:", showerIn(h, "ensuite")?.design?.w);
console.log("remove:", removeShower(h, "ensuite").ok, "problems before", before, "after", h.check().length);
// Mutiny's own check: a cabinet where you'd step out of the bath's shower.
{
  const { partTypeFor } = await import("../src/house");
  const site = siteFor(h, "bath")!, d = derive({ ...DEFAULTS.bath, layout: "shower", w: 60, d: 34, glassIn: 30 }, site);
  const spot = d.frame.toPlan(15, 34 + 10);
  removeShower(h, "bath"); const cab = h.place(partTypeFor("Cabinet", "box", 0.6, 0.4, 0.9, 0), spot, 0); console.log("\ncabinet:", cab.ok, cab.error, cab.problems?.map(p => p.message));
  const r = landShower(h, { ...DEFAULTS.bath, layout: "shower", w: 60, d: 34, glassIn: 30 }, site);
  console.log("shower with a cabinet in the way:", r.ok, r.problems?.map(p => p.message));
}
