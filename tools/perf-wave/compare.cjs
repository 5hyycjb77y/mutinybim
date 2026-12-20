// Fork-only A/B harness. Keep this branch separate from PR branches.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const tmp = process.env.RUNNER_TEMP;
const file="packages/bim-kernel/__tests__/c5s-network-after.test.ts";
const other=file.replace("network-after","changeset-carry");
const read = path => fs.readFileSync(path, "utf8");
const candidate = read(file);
const baseline = execFileSync("git", ["show", "HEAD^:"+file], {encoding:"utf8"});
assert.notEqual(candidate,baseline);
const served = {A: baseline, B: candidate};
const report = line => {console.log(line); fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,line+"\n\n")};
const run = (label, paths, args=[]) => {
  const out = tmp+"/out.json";
  execFileSync("/usr/bin/time", ["-f", "%e %M", "-o", tmp+"/metrics", "node", "node_modules/jest/bin/jest.js", "--maxWorkers=2","--workerIdleMemoryLimit=1GB","--json","--outputFile="+out,...args,"--runTestsByPath",...paths],{stdio:"inherit"});
  const cases=JSON.parse(read(out)).testResults.find(t=>t.name.endsWith(file)).assertionResults;
  report(label+" network "+JSON.stringify(cases.map(t=>[t.title,t.duration,t.numPassingAsserts])));
  const rows = JSON.parse(read(out)).testResults.flatMap(t=>t.assertionResults.filter(a=>a.status==="passed").map(a=>[t.name.split("/").pop(),a.fullName,a.numPassingAsserts])).sort();
  assert(rows.length && rows.every(r=>Number.isInteger(r[2])));
  const [s,kb] = read(tmp+"/metrics").trim().split(" ").map(Number);
  report([label, rows.length+" tests", rows.reduce((n,r)=>n+r[2],0)+" assertions", s+" s", kb+" KiB peak RSS"].join(" | "));
  const totals = {};
  for (const [source, title, n] of rows) {
    const key = source + "/" + title.replace(/ \(seed (1|9|77)\)$/, "");
    totals[key]=(totals[key]||0)+n;
  }
  assert.equal(cases.length, label.endsWith("B") ? 7 : 3);
  if (label.endsWith("B")) for(const family of ["full-BIM XS","demo"]) {
    const chain = cases.filter(t=>t.title.startsWith(family+":"));
    assert.deepEqual(chain.map(t=>t.title.match(/seed (\d+)/)[1]),["1","9","77"]);
    for (const t of chain) assert.ok(t.duration < 20000, JSON.stringify(t));
  }
  return {s,kb,rows:totals};
};
let ref;
const times = {A:[],B:[]};
for (const [i,arm] of [..."ABABBA"].entries()) {
  fs.writeFileSync(file, served[arm]);
  const result = run((i<2?"cold ":"warm ")+arm,[file,other],["--cacheDirectory="+tmp+"/cache-"+arm]);
  ref ??= result.rows;
  assert.deepEqual(result.rows,ref);
  if(i>=2) times[arm].push(result.s);
}
report("Warm seconds (A baseline, B candidate) "+JSON.stringify(times));


for(const arm of ["A","B"]) {
  for(const [label,alter] of Object.entries({missing:"undefined",unexpected:"x === undefined ? {} : x",identity:"x === undefined ? x : {...x}", shared:"x.length === 0 ? [id] : x", distinct:"x.length ? [...x,id] : x"})){
    const row = label==="shared" || label==="distinct";
    const expression = row ? "got.children(id)" : "got.connectionAt(id, end)";
    const source=served[arm].replace(expression,"((x)=>("+alter+"))("+expression+")");
    assert.notEqual(source,served[arm]);
    fs.writeFileSync(file,source);
    const out=tmp+"/fault.json";
    const result=require("node:child_process").spawnSync("node",["node_modules/jest/bin/jest.js","--runInBand","--json","--outputFile="+out,"--testNamePattern=demo: chains","--runTestsByPath",file],{encoding:"utf8"});
    assert.equal(result.status,1,result.stderr);
    const fail=JSON.parse(read(out)).testResults[0].assertionResults.filter(t=>t.status==="failed");
    assert.equal(fail.length,arm==="A"?1:3);
    const msg=fail[0].failureMessages.join("\n");
    assert.match(msg,row?/toEqual/:/toBe/);
    assert.match(msg,/expectSame/);
    report(arm+" "+label+" rejected at "+msg.split("\n").find(x=>x.includes("expectSame")).trim());
  }
}
fs.writeFileSync(file,candidate);
report("All comparisons passed.");
