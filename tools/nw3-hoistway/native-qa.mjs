// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {installFirstPartyAddOns} from '@permitzip/bim-first-party';
import {DEFAULT_SETTINGS,asRevision} from '@permitzip/bim-kernel';
import {PROTOCOL_FEATURES} from '@permitzip/bim-sync';
import {runScript,sliceModel,checkScriptSource} from '@permitzip/bim-script';
import script from '../../packages/bim-script/examples/nw3-hoistway.ts';
import {readFile,writeFile} from 'node:fs/promises';
installFirstPartyAddOns();
const m={modelId:'nw3-hoistway',revision:asRevision(1),elements:{},connections:[],settings:DEFAULT_SETTINGS};
const diagnostic=checkScriptSource(await readFile(new URL('../../packages/bim-script/examples/nw3-hoistway.ts',import.meta.url),'utf8'));
const r=await runScript(script,{slice:sliceModel(m,{all:true},[],Object.values(PROTOCOL_FEATURES),{}, {moveLinkInventoryComplete:true,linkedSources:[]}),values:{},scriptHash:'sha256:nw3-hoistway'});
const report=r.report[0].value, xcheck=r.report[1].value;
if(process.argv[2])await writeFile(process.argv[2],JSON.stringify(xcheck,null,2)+'\n');
console.log(JSON.stringify({diagnostic,report,xcheck},null,2));
assert.equal(report.state,'blocked');
assert.ok(report.witness);
