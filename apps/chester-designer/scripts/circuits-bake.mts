// Fold an exported circuit map into a COPY of the house as Mutiny electrical elements, and run Mutiny's own electrical
// check and panel schedule on it. Never touches an existing model file.
//   node --import tsx apps/chester-designer/scripts/circuits-bake.mts <map.json | note-for-mike.json> [--model <model.json>] [--out <dir>]
// Defaults: the model is CHESTER-REAL/model/chester-dressed.model.json; the output folder is CHESTER-REAL/model/circuits/
// (chester-circuits.model.json + circuits.report.json).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONNECTED_LOAD_ONLY, ElectricalLoadEngine, electricalCheck, panelSchedule } from "@permitzip/bim-pack-electrical";
import { boot, House } from "../src/house";
import { circuitReport, houseLoad, parseMap } from "../src/circuits";
import { circuitCommands } from "../src/circuits-model";

const here = path.dirname(fileURLToPath(import.meta.url));
const shared = path.resolve(here, "../../../..", "CHESTER-REAL");
const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const mapFile = process.argv[2];
if (!mapFile || mapFile.startsWith("--")) { console.error("usage: circuits-bake.mts <map.json> [--model <model.json>] [--out <dir>]"); process.exit(2); }
const modelFile = arg("model") ?? path.join(shared, "model", "chester-dressed.model.json");
const out = arg("out") ?? path.join(shared, "model", "circuits");
const outModel = path.resolve(out, "chester-circuits.model.json");
if (path.resolve(modelFile) === outModel) throw new Error("The output would overwrite the input model; pick another --out.");

const map = parseMap(fs.readFileSync(mapFile, "utf8"));
await boot();
const house = new House(JSON.parse(fs.readFileSync(modelFile, "utf8")));
const level = Object.values(house.raw.elements).find((e: any) => e.kind === "level") as any;
const garage = house.rooms().find(r => /garage/i.test(r.name));
const panelAt = garage ? { x: garage.centre.x, y: garage.centre.y } : { x: 0, y: 0 };
// Anything not placed on the plan (the heat pump outside) goes just outside the garage's east side.
const outsideAt = garage ? { x: Math.max(...garage.outline.map(p => p.x)) + 0.6, y: garage.centre.y } : { x: -1, y: -1 };

const baked = circuitCommands(map, level.id, panelAt, outsideAt);
const ran = house.run(baked.commands);
if ("error" in ran) { console.error(`Mutiny refused the map: ${ran.error}`); process.exit(1); }
const state = ran.state;

const engine = new ElectricalLoadEngine(CONNECTED_LOAD_ONLY);
const checks = electricalCheck(engine, state);
const schedule = panelSchedule(state.elements, baked.panelId) as any;
const load = houseLoad(map);
const circuits = map.breakers.map(b => circuitReport(map, b.id)!).map(r => ({ slot: r.breaker.slot, label: r.breaker.label, amps: r.breaker.amps, poles: r.breaker.poles, devices: r.count, watts: r.watts, pct: Math.round(r.pct * 100), flags: r.flags.map(f => `${f.level}: ${f.words}`) }));
const report = {
  note: "Design check — your electrician decides. Field map from the Circuits tab, folded into a copy of the house.",
  from: { map: path.basename(mapFile), mapSavedAt: map.savedAt, model: path.basename(modelFile) },
  counts: { breakers: map.breakers.length, devices: map.devices.length, mapped: map.devices.filter(d => d.breaker).length, commands: baked.commands.length },
  skipped: baked.skipped,
  mutiny: { check: checks.map(c => ({ kind: c.kind, severity: c.severity, message: c.message })), schedule: schedule ? { circuits: (schedule.circuits ?? []).map((c: any) => ({ positions: c.positions, description: c.description, loadVa: c.loadVa ?? c.va ?? c.connectedVa })) } : null },
  app: { houseLoad: load, circuits },
};
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(outModel, JSON.stringify(state));
fs.writeFileSync(path.join(out, "circuits.report.json"), JSON.stringify(report, null, 2));
console.log(`baked ${map.devices.length} devices and ${map.breakers.length - baked.skipped.length} circuits into ${path.relative(process.cwd(), outModel)}`);
console.log(`Mutiny's electrical check: ${checks.length ? checks.map(c => `\n  [${c.severity}] ${c.message}`).join("") : "nothing"}`);
console.log(`house load (CEC 8-200, design estimate): ${load.amps} A of ${load.serviceA} A`);
