import { DEFAULT_SETTINGS, GEOMETRY_SOLID_PROGRAM_2_FEATURE, type ModelState } from "@permitzip/bim-kernel";
import {runScript,sliceModel} from "@permitzip/bim-script";
const imported=await import(process.argv[2]??"../../packages/bim-script/examples/nw2-plant-room.ts");
const script=imported.default.default??imported.default;
const m:ModelState={modelId:"nw2-plant-room-native",revision:1 as ModelState["revision"],connections:[],settings:DEFAULT_SETTINGS,elements:{}};
const result=await runScript((script as any).default??script,{slice:sliceModel(m,{all:true},[],[GEOMETRY_SOLID_PROGRAM_2_FEATURE],{}, {moveLinkInventoryComplete:true,linkedSources:[]}),scriptHash:"sha256:nw2-plant-room",values:{}});
console.log(JSON.stringify(result,null,2));
