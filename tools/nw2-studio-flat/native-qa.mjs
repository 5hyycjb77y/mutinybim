// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
import def from "../../packages/bim-script/examples/nw2-studio-flat.ts";
import {runScript,sliceModel} from "@permitzip/bim-script";
import {DEFAULT_SETTINGS} from "@permitzip/bim-kernel";
import {PROTOCOL_FEATURES} from "@permitzip/bim-sync";
import {installFirstPartyAddOns} from "@permitzip/bim-first-party";
installFirstPartyAddOns();
const model={modelId:"nw2-studio-flat",revision:1,connections:[],settings:DEFAULT_SETTINGS,elements:{
  lvl1:{id:"lvl1",kind:"level",name:"Level 1",elevationMm:0,version:1,authoredRev:{}}
}};
const out=await runScript(def.default??def,{slice:sliceModel(model,{all:true},[],Object.values(PROTOCOL_FEATURES),{},{moveLinkInventoryComplete:true}),values:{},scriptHash:"sha256:nw2-studio-flat"});
const reports=out.report;
console.dir(reports,{depth:6});
assert.ok(reports,"native script emitted reports");
assert.deepEqual(reports.map(r=>r.value.state),["blocked","clear","clear"]);
// Closed form: the outside bed tip first reaches the shade bottom:
// .4 + 2 sin(theta) + .15 cos(theta) = 1.8 m. Its x lies inside the shade.
const first=(Math.asin(1.4/Math.hypot(2,.15))-Math.atan2(.15,2))*180/Math.PI;
const x=2*Math.cos(first*Math.PI/180)-.15*Math.sin(first*Math.PI/180);
const bracket=reports[0].value.firstContactDeg;
assert.ok(x>1.1&&x<1.5);
assert.ok(bracket.loDeg<=first&&first<=bracket.hiDeg);
await writeFile(process.argv[2]??"studio-flat-native.json",JSON.stringify({reports,analytical:{firstContactDeg:first,tipXM:x}},null,2)+"\n");
