import assert from "node:assert/strict";
import {installFirstPartyAddOns} from "@permitzip/bim-first-party";
import {DEFAULT_SETTINGS,asRevision,executeCommand,withUpgradePolicy} from "@permitzip/bim-kernel";
import {PROTOCOL_FEATURES} from "@permitzip/bim-sync";
import {runScript,sliceModel,checkScriptOutput} from "@permitzip/bim-script";
import {replay,prove} from "./receipt.ts";
import {presets} from "./model.ts";

const { default: script }=await import(process.argv[2] ?? new URL("../../packages/bim-script/examples/nw2-hatchway.ts", import.meta.url).href);
installFirstPartyAddOns();
const model={modelId:"nw2-hatch-test",revision:asRevision(1),elements:{},connections:[],settings:DEFAULT_SETTINGS};
const out=await runScript(script,{slice:sliceModel(model,{all:true},[],Object.values(PROTOCOL_FEATURES),{},{moveLinkInventoryComplete:true,linkedSources:[]}),scriptHash:"sha256:nw2-hatchway",values:{}});
const saved=checkScriptOutput(model,out,{features:Object.values(PROTOCOL_FEATURES),pictures:false});
assert.ok(saved.ok,JSON.stringify(saved).slice(0,1000));
let applied=model;
withUpgradePolicy(f=>Object.values(PROTOCOL_FEATURES).includes(f),()=>{
 for(const batch of out.batches)for(const command of batch.commands){
  const edited=executeCommand(applied,command);
  assert.ok(edited.ok,JSON.stringify(edited).slice(0,1000));
  applied={...edited.model,revision:asRevision(applied.revision+1)};
 }
});
const [closed,open,whole]=(out.report??[]).map(x=>x.value);
assert.ok((out.edits??out.commands??out.batches??[]).length>0,Object.keys(out).join(","));
assert.equal(closed.state,"clear"); assert.equal(open.state,"clear");assert.equal(whole.state,"blocked");
const r=replay(prove(presets.blocked),presets.blocked);
assert.equal(r.status,"ok");assert.ok(whole.firstContactDeg?.loDeg>=r.summary.lidPrefixDeg&&whole.firstContactDeg?.hiDeg<=r.summary.lidWitness.angleDeg);
console.log(JSON.stringify({reports:out.report,validatedPartIds:Object.values(applied.elements).filter(e=>e.kind==="part").map(e=>e.id),independentBracketDeg:[r.summary.lidPrefixDeg,r.summary.lidWitness.angleDeg]},null,2));
