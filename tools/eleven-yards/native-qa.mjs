// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {installFirstPartyAddOns} from '@permitzip/bim-first-party';
import {DEFAULT_SETTINGS,asRevision} from '@permitzip/bim-kernel';
import {PROTOCOL_FEATURES} from '@permitzip/bim-sync';
import {runScript,sliceModel,checkScriptSource} from '@permitzip/bim-script';
import script from '../../packages/bim-script/examples/eleven-yards.ts';
import {readFile} from 'node:fs/promises';
installFirstPartyAddOns();
const m={modelId:'eleven-yards',revision:asRevision(1),elements:{},connections:[],settings:DEFAULT_SETTINGS};
const diagnostic=checkScriptSource(await readFile(new URL('../../packages/bim-script/examples/eleven-yards.ts',import.meta.url),'utf8'));
const result=await runScript(script,{slice:sliceModel(m,{all:true},[],Object.values(PROTOCOL_FEATURES),{}, {moveLinkInventoryComplete:true,linkedSources:[]}),values:{},scriptHash:'sha256:eleven-yards'});
const [report,repair,xcheck,packedRepair,packedXcheck]=result.report.map(x=>x.value);
assert.equal(report.state,"blocked");assert.equal(report.deployed.state,"clear");assert.equal(report.stowed.state,"clear");assert.equal(repair.state,"clear");assert.equal(packedRepair.state,"clear");
assert.equal(packedXcheck.obstacles[0].length,1800);assert.ok(packedRepair.minimumClearance.lowerMm>158);
console.log(JSON.stringify({report,repair,xcheck,packedRepair,packedXcheck,diagnostic},null,2));
