// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {rotor,closedFirst,presets,prove,verify,contact,readGraph,solveGraph} from './model.mjs';
const out=resolve(process.argv[2]??'evidence');
await mkdir(out,{recursive:true});
const records=[], tests=[];
for(const [key,f] of Object.entries(presets)){
 const t=performance.now(), result=prove(f), summary=result.results[0].rd.summary;
 const file=resolve(out,key+'.json');
 await writeFile(file,result.raw);
 assert(verify(await readFile(file,'utf8'),f));
 records.push({preset:key,verdict:summary.verdict,prefix:summary.verified,stop:summary.stop,witness:contact(result.results[0].w),bytes:Buffer.byteLength(result.raw),milliseconds:performance.now()-t});
 tests.push('exact JSON replay '+key);
}
assert.deepEqual(records.map(x=>x.verdict),['blocked','clear','not_proven','clear']);tests.push('three distinct verdict presets');
assert.equal(records[2].prefix,null);assert.match(records[2].stop,/exact bracket body/);
assert.equal(prove(presets.low).results.find(x=>x.key==='M078').rd.summary.verdict,'blocked');tests.push('low beam is a distinct limit failure');
assert(prove(presets.clear).results.every(x=>x.rd.summary.verdict==='clear'));tests.push('all named scopes clear in clear fixture');
for(const angle of [0,120]){
 const w=solveGraph(rotor(presets.catch,[angle,angle],3,.30));
 assert.equal(readGraph(w).summary?.verdict,'clear');
 tests.push('at least 300 mm reserve at '+angle+'°');
}
const known=closedFirst(presets.catch), native=JSON.parse(await readFile(resolve(out,'native.json'),'utf8'));
const nc=native.reports[0].value.firstContactDeg;
assert.ok(nc.loDeg<=known&&known<=nc.hiDeg,[known,nc]);
assert.equal(native.reports.at(-1).label,'xcheck');assert.deepEqual(native.diagnostic,[]);
await writeFile(resolve(out,'xcheck.json'),JSON.stringify(native.reports.at(-1).value,null,2)+'\n');
tests.push('native first-contact bracket contains independent corner/flank closed form');
const clean=prove(presets.catch).results[0].w, q=rotor(presets.catch);
const mutations={
 'fake clear': w=>w.summary.verdict='clear',
 'fake not proven':w=>w.summary.verdict='not_proven',
 'wrong named pair':w=>w.summary.failure='wrong pair',
 'fake stop':w=>w.summary.stop=null,
 'false prefix':w=>w.summary.verified=[[0,120]],
 'false leaf count':w=>w.summary.leaves++,
 'false prefix leaves':w=>w.summary.prefix++,
 'change bracket height':w=>w.request.graph.bodies[0].shape.half[2]+=.1,
 'change stroke boundary':w=>w.request.graph.drivers[0].range[1]=119,
 'change bracket centre':w=>w.request.graph.joints[1].at[0]+=.03,
 'change rotor thickness':w=>w.request.graph.bodies[1].shape.half[1]+=.01,
 'missing obstacle pair':w=>w.request.graph.pairs.shift(),
 'wrong motion schema':w=>w.schema='mutiny.spatial/2',
 'missing proof tree':w=>w.proof=[],
 'pin off range':w=>w.proof[0].right.contact.pin=[-1],
 'pin shifted before contact':w=>w.proof[0].right.contact.pin=[52],
 'contact outside obstacle':w=>w.proof[0].right.contact.point=[.30,0,2.05],
 'contact outside moving plate':w=>w.proof[0].right.contact.point[1]=.04,
 'change index of witness':w=>w.proof[0].right.contact.pair=2,
 'wrong separating plane':w=>w.proof[0].right.planes[0]=[1,0,0],
 'invalid partition':w=>w.proof[0].cut=121,
 'wrong first-driver axis':w=>w.proof[0].split=2,
 'missing inclusion':w=>w.proof[0].right.inclusion=null
};
const tamper=[];
for(const [name,mutate] of Object.entries(mutations)){
 const t=structuredClone(clean);mutate(t);const answer=readGraph(t,q);
 assert.equal(answer.status,'rejected',name);tamper.push({name,reason:answer.reason});
}
const caseA=await readFile(resolve(out,'catch.json'),'utf8');
assert.equal(verify(caseA,{...presets.catch,radiusMm:705}),false);tests.push('stale packet disagrees with live fixture');
const belt=prove(presets.clear).results.find(x=>x.key==='M080').detail.rows[0].achieved;
const exactBelt=60+.7*Math.PI;
assert(belt[0]<=exactBelt&&belt[1]>=exactBelt);tests.push('equal open-belt formula falls within sheaves interval');
console.log(JSON.stringify({records,tests,tamper,cornerFlankDeg:known,native,scopeEndpointReserveMm:300,beltClosedFormMetres:exactBelt},null,2));
