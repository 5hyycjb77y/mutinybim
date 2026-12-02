import fs from "node:fs";
import type { MaterialLayerSet } from "@permitzip/bim-kernel";

export function stationAssemblies(): ReadonlyMap<string, MaterialLayerSet> {
  const catalog = JSON.parse(fs.readFileSync("scripts/maxx/assemblies.json", "utf8")) as Record<string, [string, number][]>;
  return new Map(Object.entries(catalog).map(([name, layers]) => {
    const id = "station." + name;
    return [id, { id, name, layers: layers.map(([materialId, thicknessMm]) => ({ materialId, thicknessMm })) }];
  }));
}
