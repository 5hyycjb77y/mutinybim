// Fork-only A/B harness. Keep this branch separate from PR branches.
const fs = require("node:fs");
const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const tmp = process.env.RUNNER_TEMP;
const graph = process.argv[2] === "1129";
const file = graph ? "packages/bim-pack-door-detailer/__tests__/graph.test.ts" : "packages/bim-ifc/__tests__/import-inline-accessories.test.ts";
const other = graph ? file.replace("/graph.", "/canonical.") : file.replace("inline-accessories", "fitting-params");
const read = path => fs.readFileSync(path, "utf8");
const candidate = read(file);
const baseline = execFileSync("git", ["show", "HEAD^:"+file], {encoding:"utf8"});
assert.notEqual(candidate,baseline);
const served = {A: baseline, B: candidate};
const report = line => {console.log(line); fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,line+"\n\n")};
const run = (label, paths, args=[]) => {
  const out = tmp+"/out.json";
  execFileSync("/usr/bin/time", ["-f", "%e %M", "-o", tmp+"/metrics", "node", "node_modules/jest/bin/jest.js", "--runInBand","--json","--outputFile="+out,...args,"--runTestsByPath",...paths],{stdio:"inherit"});
  const rows = JSON.parse(read(out)).testResults.flatMap(t=>t.assertionResults.filter(a=>a.status==="passed").map(a=>[t.name.split("/").pop(),a.fullName,a.numPassingAsserts])).sort();
  assert(rows.length && rows.every(r=>Number.isInteger(r[2])));
  const [s,kb] = read(tmp+"/metrics").trim().split(" ").map(Number);
  report([label, rows.length+" tests", rows.reduce((n,r)=>n+r[2],0)+" assertions", s+" s", kb+" KiB peak RSS"].join(" | "));
  return {s,kb,rows};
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
const select = pattern => ["--testNamePattern="+pattern];
const focus = graph ? "MAG-1" : "what can't come in stays linked";
for (const arm of ["A","B"]) {
  let src = served[arm];
  if (graph) {
    src=src.replace("canonicalFromExploration, explore,", "canonicalFromExploration, explore as realExplore,")+
      "\nfunction explore(spec) { if(spec.actions.some(a=>a.name==='ExitByButton')) count++; return realExplore(spec); }\nlet count=0; afterAll(()=>expect(count).toBe("+(arm==="A"?36:12)+"));\n";
  } else {
    src=src.replace('const model = freshShowcase("inline-accessories-less");','exportsMade++; const model = freshShowcase("inline-accessories-less");')
      .replace("const read = readIfcSource(", "readsMade++; const read = readIfcSource(")+
      "\nlet exportsMade=0, readsMade=0; afterAll(()=>expect([exportsMade,readsMade]).toEqual(["+(arm==="A"?4:1)+",4]));\n";
  }
  fs.writeFileSync(file,src);
  run("operation counts "+arm,[file],select(focus));
}
fs.writeFileSync(file,candidate);
const selected=ref.filter(r=>r[0]===file.split("/").pop() && r[1].includes(focus));
const shuffled=run("shuffled B",[file],[...select(focus),"--randomize","--seed=1129"]);
assert.deepEqual(shuffled.rows,selected);
for (const name of graph ? ["design","button-bypassed","fire-wrong-side","rex-wrong-input","sensor-fail-secure","unequal-timers"] :
  ["file names no make","only one of its faces","extra unconnected third","two joins sit"]) {
  const one=run("isolated "+name,[file],select(focus+".*"+(graph?" "+name+":":name)));
  assert.deepEqual(one.rows,selected.filter(r=>r[1].includes(graph?" "+name+":":name)));
}
if(graph) {
  fs.writeFileSync(file,candidate + '\nit("retry after exploration failure",()=>{const o=OPENINGS.find(o=>o.id==="MAG-1");const c=o.cases[0]; const k=constantsOf(o,c);const bad={...o,model:{...o.model,spec(){throw Error("deliberate")}}};expect(()=>original(bad,c,k)).toThrow("deliberate");expect(magSummaries.has(c)).toBe(false);const ok=original(o,c,k);expect(ok.sha256).toBe(tlcSha(o,c.short));expect(Object.isFrozen(ok)).toBe(true);expect(original(o,c,k)).toBe(ok)});\n');
  run("retry after failure",[file],select("retry after exploration failure"));
}
fs.writeFileSync(file,candidate.replaceAll("it.each(o.cases.map(", "it.each([...o.cases].reverse().map("));
const reversed=run("reversed cases",[file],select(focus));
assert.deepEqual(reversed.rows,selected);
fs.writeFileSync(file,candidate);
report("All comparisons passed.");
