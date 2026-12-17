// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {installFirstPartyAddOns} from '@permitzip/bim-first-party';
import {DEFAULT_SETTINGS,asRevision} from '@permitzip/bim-kernel';
import {PROTOCOL_FEATURES} from '@permitzip/bim-sync';
import {runScript,sliceModel,checkScriptSource} from '@permitzip/bim-script';
import script from '../../packages/bim-script/examples/nw3-sky-ring.ts';
import {readFile} from 'node:fs/promises';
installFirstPartyAddOns();
const m={modelId:'nw3-sky-ring',revision:asRevision(1),elements:{},connections:[],settings:DEFAULT_SETTINGS};
const diagnostic=checkScriptSource(await readFile(new URL('../../packages/bim-script/examples/nw3-sky-ring.ts',import.meta.url),'utf8'));
const result=await runScript(script.default ?? script,{slice:sliceModel(m,{all:true},[],Object.values(PROTOCOL_FEATURES),{}, {moveLinkInventoryComplete:true,linkedSources:[]}),values:{},scriptHash:'sha256:nw3-sky-ring'});
const report=result.report[0].value;
assert.equal(report.state,'blocked');
assert.ok(report.firstContactDeg,JSON.stringify(report));
console.log(JSON.stringify({report,xcheck:result.report[1].value,diagnostic},null,2));
