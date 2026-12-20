// SPDX-License-Identifier: Apache-2.0
// Fork-only experiment. A and B differ only in the two Jest lookup bindings.
const {execFileSync}=require("node:child_process");
const fs=require("node:fs"), path=require("node:path"), assert=require("node:assert/strict");
const base="2a6e368cd04ad69c7af09e5e3d5ab49babb5e52a";
assert.equal(process.env.GITHUB_REPOSITORY,"5hyycjb77y/mutinybim");
assert.equal(process.env.GITHUB_REF,"refs/heads/codex/1055-jest-numeric-check");
assert.equal(execFileSync("git",["rev-parse","HEAD^"],{encoding:"utf8"}).trim(),base);
const config=require("../../../jest.config.cjs");
assert.equal(config.sandboxInjectedGlobals,undefined);
const dir=path.join(process.env.RUNNER_TEMP,"numeric-pilot"),report=path.join(dir,"report");
fs.mkdirSync(report,{recursive:true});
const files=["kernel/__tests__/rigid-contact","kernel/__tests__/part-solved-turn-sweep",
  "lint/__tests__/convex-box","lint/__tests__/convex-distance","formula/__tests__/formula-perf",
  "pack-civil/__tests__/swept-path-terrain","first-party/__tests__/showcase-travel-contact",
  "units/__tests__/c5u-section-properties"].map(f=>"packages/bim-"+f+".test.ts");
const rows=[];
let reference;
for(const [i,arm] of [..."ABBA"].entries())for(const temp of ["cold","warm"]){
  const file=path.join(dir,i+temp+".json");
  const options={...config,rootDir:process.cwd(),...(arm==="B"?{sandboxInjectedGlobals:["Math","Number"]}:{})};
  const started=performance.now();
  execFileSync(process.execPath,["node_modules/jest/bin/jest.js","--ci","--runInBand","--json","--outputFile="+file,
    "--config="+JSON.stringify(options),"--cacheDirectory="+path.join(dir,"cache"+i),"--runTestsByPath",...files],{stdio:"inherit"});
  const wall=Math.round(performance.now()-started),r=JSON.parse(fs.readFileSync(file));
  assert.ok(r.success && r.numTotalTests===r.numPassedTests && r.numPassedTestSuites===files.length);
  const tests=r.testResults.flatMap(t=>t.assertionResults.map(a=>{
    assert.ok(a.status==="passed" && a.invocations===1 && Number.isInteger(a.numPassingAsserts));
    return [path.relative(process.cwd(),t.name),a.fullName,a.status,a.numPassingAsserts];
  })).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if(reference)assert.deepEqual(tests,reference);else reference=tests;
  const durations=Object.fromEntries(r.testResults.map(t=>[path.basename(t.name),t.endTime-t.startTime]));
  const row={i,arm,temp,wall,cases:tests.length,assertions:tests.reduce((n,t)=>n+t[3],0),durations};
  rows.push(row);console.log("NUMERIC",JSON.stringify(row));
  fs.writeFileSync(path.join(report,"results.json"),JSON.stringify({base,rows,reference},null,2));
}
for (const env of ["node","jsdom"]){
  const probe=path.join(__dirname,"identity-"+env+".test.js");
  fs.writeFileSync(probe,"/** @jest-environment "+env+" */\ntest('globals match the test realm',()=>{ expect(Math).toBe(globalThis.Math); expect(Number).toBe(globalThis.Number); const fn=jest.spyOn(Math,'hypot');try{expect(globalThis.Math.hypot(3,4)).toBe(5);expect(fn).toHaveBeenCalledTimes(1)}finally{fn.mockRestore()} });",{flag:"wx"});
  for (const names of [[],["Math","Number"]])execFileSync(process.execPath,["node_modules/jest/bin/jest.js","--ci","--runInBand","--config="+JSON.stringify({...config,rootDir:process.cwd(),sandboxInjectedGlobals:names}),"--runTestsByPath",probe],{stdio:"inherit"});
}
