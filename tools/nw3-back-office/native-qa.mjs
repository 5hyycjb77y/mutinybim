// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
import def from "../../packages/bim-script/examples/nw3-back-office.ts";
import {runScript,sliceModel} from "@permitzip/bim-script";
import {DEFAULT_SETTINGS} from "@permitzip/bim-kernel";
import {PROTOCOL_FEATURES} from "@permitzip/bim-sync";
import {installFirstPartyAddOns} from "@permitzip/bim-first-party";
installFirstPartyAddOns();
const model={modelId:"nw3-back-office",revision:1,connections:[],settings:DEFAULT_SETTINGS,elements:{
  lvl1:{id:"lvl1",kind:"level",name:"Level 1",elevationMm:0,version:1,authoredRev:{}}
}};
const out=await runScript(def.default??def,{slice:sliceModel(model,{all:true},[],Object.values(PROTOCOL_FEATURES),{},{moveLinkInventoryComplete:true}),values:{},scriptHash:"sha256:nw3-back-office"});
const reports=out.report;
console.dir(reports,{depth:6});
assert.ok(reports,"native script emitted reports");
assert.deepEqual(reports.map(r=>r.value.state),["blocked","clear","clear",undefined]);
// Upper wall-side corner reaches shelf underside: .4 sin(theta)+.03 cos(theta)=.25 m.
const first=(Math.asin(.25/Math.hypot(.4,.03))-Math.atan2(.03,.4))*180/Math.PI;
const t=first*Math.PI/180,y=.5-.4*Math.cos(t)+.03*Math.sin(t);
const bracket=reports[0].value.firstContactDeg;
assert.ok(y>0&&y<.25);
assert.ok(bracket.loDeg<=first&&first<=bracket.hiDeg,JSON.stringify({first,bracket}));
assert.deepEqual(reports.at(-1).value.obstacles[0].position,{x:-32000,y:-23875});
await writeFile(process.argv[2]??"back-office-native.json",JSON.stringify({reports,analytical:{firstContactDeg:first,tipYM:y}},null,2)+"\n");

if(process.argv[3]) await writeFile(process.argv[3],JSON.stringify(reports.at(-1).value,null,2)+"\n");
