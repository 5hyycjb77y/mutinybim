import fs from "node:fs";
import { assemblyThermalSummary, extractModelAnalyticalBoundaries, type MaterialLayerSet, type ModelState } from "@permitzip/bim-kernel";
import { installFirstPartyAddOns } from "@permitzip/bim-first-party";
import { building, type ScriptContext } from "@permitzip/bim-script";
import { bindWorking } from "../../packages/bim-script/src/working";

installFirstPartyAddOns();
const model: ModelState = JSON.parse(fs.readFileSync(".maxx/station-0.model.json", "utf8"));
const catalog = JSON.parse(fs.readFileSync("scripts/maxx/assemblies.json", "utf8")) as Record<string, [string, number][]>;
const sets = new Map<string, MaterialLayerSet>();
for (const [name, layers] of Object.entries(catalog)) {
  const id = "station." + name;
  sets.set(id, {id, name, layers: layers.map(([materialId,thicknessMm]) => ({materialId, thicknessMm}))});
}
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
const summary = {totals:extracted.totals, openings, audit, surfaceLayers, assemblies:Object.fromEntries([...sets].map(([id,set])=>[id,assemblyThermalSummary(set)]))};
fs.mkdirSync("maxx-out",{recursive:true});
fs.writeFileSync("maxx-out/building.json", JSON.stringify(summary,null,2)+"\n");
fs.writeFileSync(".maxx/boundaries.json",JSON.stringify(extracted.spaces));
