import fs from "node:fs";
import { assemblyThermalSummary, extractModelAnalyticalBoundaries, type ModelState } from "@permitzip/bim-kernel";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { building, type ScriptContext } from "@permitzip/bim-script";
import { bindWorking } from "../../packages/bim-script/src/working";
import { stationAssemblies } from "./station-assemblies";

installFirstPartyAddOns();
const model: ModelState = JSON.parse(fs.readFileSync(".maxx/station-0.model.json", "utf8"));
const sets = stationAssemblies();
const extracted = extractModelAnalyticalBoundaries(model, {materialLayerSets: sets});
const ctx = {} as ScriptContext;
bindWorking(ctx, {model: () => model, packs: undefined});
const audit = building.envelopeAudit(ctx);
const bay = extracted.spaces.find(s => s.spaceId === "bay")!;
const openings = bay.surfaces.flatMap(s => s.subSurfaces.map(o => o.elementId));
const allDoors = Object.values(model.elements).filter(e => e.kind === "opening").map(e=>e.id);
if (!model.settings.strictProvenance || extracted.totals.watertightCount !== extracted.spaces.length
    || !allDoors.every(id => openings.includes(id))) throw Error("Station boundary or provenance check failed: "+JSON.stringify({openings,allDoors,totals:extracted.totals}));
const surfaceLayers = Object.fromEntries(extracted.spaces.map(s => [s.spaceId, s.surfaces.map(f => [f.category,f.materialLayerSetId ?? null])]));
for (const space of extracted.spaces) {
  for (const face of space.surfaces) {
    if (!face.materialLayerSetId || !sets.has(face.materialLayerSetId)) throw Error("Missing station assembly on " + face.id);
  }
}
const summary = {totals:extracted.totals, openings, audit, surfaceLayers, assemblies:Object.fromEntries([...sets].map(([id,set])=>[id,assemblyThermalSummary(set)]))};
fs.mkdirSync("maxx-out",{recursive:true});
fs.writeFileSync("maxx-out/building.json", JSON.stringify(summary,null,2)+"\n");
fs.writeFileSync(".maxx/boundaries.json",JSON.stringify(extracted.spaces));
