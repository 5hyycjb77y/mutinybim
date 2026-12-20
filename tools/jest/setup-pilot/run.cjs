// SPDX-License-Identifier: Apache-2.0
// Fork-only experiment. Restore all marked files after each baseline invocation.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");
const assert = require("node:assert/strict");
const root = process.cwd();
const base = "b37a4a22152a99ff06e720f072825fd7282b2c06";
const pilot = [
  "packages/bim-editor/__tests__/host-entries-light.test.ts",
  "packages/bim-kernel/__tests__/kinds-written-since.test.ts",
  "packages/bim-pack-openings/__tests__/part-number-guards.test.ts",
  "packages/bim-plugin/__tests__/t10-plugin-json-valid.test.ts",
  "packages/bim-viewer-3d/__tests__/markers.test.ts",
  "packages/bim-viewer-3d/__tests__/orientation.test.ts",
  "services/bim-authority/src/__tests__/migrations.test.ts",
  "services/bim-authority/src/__tests__/r5w-paged-boot.test.ts"
];
const extra = [
  "packages/bim-kernel/__tests__/a13-kernel-names-no-building-discipline.test.ts",
  "packages/bim-kernel/__tests__/g11-trade-terms-zero.test.ts",
  "packages/bim-kernel/__tests__/k10-trade-terms-drop.test.ts",
  "packages/bim-kernel/__tests__/k11-trade-terms-drop.test.ts",
  "packages/bim-kernel/__tests__/l11-no-main-special-case.test.ts",
  "packages/bim-kernel/__tests__/m12-trade-terms-drop.test.ts",
  "packages/bim-kernel/__tests__/q9-no-workflow-in-kernel.test.ts",
  "packages/bim-kernel/src/__tests__/import-layers.test.ts",
  "packages/bim-pack-electrical/__tests__/e12-trade-terms-drop.test.ts",
  "packages/bim-pack-electrical/__tests__/e13-trade-terms-drop.test.ts",
  "services/bim-authority/src/__tests__/s10-kept-state-wired.test.ts"
];
const controls = [
  "packages/bim-pack/__tests__/c5p-pack-harness.test.ts",
  "packages/bim-pack-architecture/__tests__/stair-arrival.test.ts",
];
const contracts = [
  "packages/bim-kernel/__tests__/c5k-pack-contract.test.ts",
  "packages/bim-first-party/__tests__/c6k-first-party-install.test.ts",
];
const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
assert.equal(process.env.GITHUB_REPOSITORY, "5hyycjb77y/mutinybim");
assert.equal(process.env.GITHUB_REF, "refs/heads/codex/1133-pilot");
assert.equal(git("rev-parse", "HEAD").trim(), process.env.GITHUB_SHA);
assert.equal(git("rev-parse","HEAD^").trim(),base);
const blank = "tools/jest/setup-pilot/installed.test.ts";
fs.writeFileSync(blank,'/** @jest-environment node */\ntest("setup only",()=>expect(true).toBe(true));\n',{flag:"wx"});
const sources = [...pilot,...extra].map(file => {
  const original = git("show",base+":"+file);
  assert.equal(fs.readFileSync(file,"utf8"),original);
  assert.ok(!original.includes("@mutinybim-bare-kernel"));
  const marked = original.replace("/** @jest-environment node */","/**\n * @jest-environment node\n */")
    .replace(" * @jest-environment node\n"," * @jest-environment node\n * @mutinybim-bare-kernel\n");
  assert.notEqual(original,marked);
  return {file,original,marked};
});
let combined=false;
const tmp = path.join(process.env.RUNNER_TEMP, "setup-pilot");
const report = path.join(tmp, "report");
fs.mkdirSync(report, { recursive: true });
const save = (name, value) => fs.writeFileSync(path.join(report, name + ".json"), JSON.stringify(value, null, 2));
const results = [];
const outcomes = new Map();
function run(kind, arm, index, cache, withControls, coverage = false) {
  const key = [kind, arm, index].join("-");
  const files = withControls ? [...pilot, ...controls, ...(coverage ? [...contracts,blank] : []), ...(combined ? extra : [])] : pilot;
  const json = path.join(tmp, key + ".json");
  const observations = path.join(tmp, key + "-packs");
  const ranges = path.join(tmp, key + "-ranges");
  const coverageDir = path.join(tmp, key + "-coverage");
  const args = ["node_modules/jest/bin/jest.js", "--ci", "--maxWorkers=2", "--workerIdleMemoryLimit=1GB",
    "--json", "--testLocationInResults", "--cacheDirectory=" + path.join(tmp, cache), "--outputFile=" + json];
  if (coverage) {
    fs.mkdirSync(observations);
    fs.mkdirSync(ranges);
    const config = require("../../../jest.config.cjs");
    args.push("--config=" + JSON.stringify({ ...config, rootDir: root,
      reporters: ["default", path.join(__dirname, "ranges.cjs")],
      setupFilesAfterEnv: [...config.setupFilesAfterEnv, path.join(__dirname, "observe.cjs")],
      coverageReporters: ["json"], coverageDirectory: coverageDir, coverageProvider: "v8" }), "--coverage");
  }
  args.push("--runTestsByPath", ...files);
  console.log("::group::" + key);
  let child, wall;
  try {
    for (const s of sources) fs.writeFileSync(s.file, (pilot.includes(s.file) ? arm === "B" : combined) ? s.marked : s.original);
    const start = performance.now();
    child = spawnSync(process.execPath, args, { stdio: "inherit", env: { ...process.env,
      PILOT_BARE: JSON.stringify(arm === "B" ? pilot : []), PILOT_OBSERVATIONS: observations, PILOT_RANGES: ranges } });
    wall = Math.round(performance.now() - start);
  } finally {
    for (const s of sources) fs.writeFileSync(s.file, s.original);
    console.log("::endgroup::");
  }
  if (child.error) throw child.error;
  assert.equal(child.status, 0, key);
  const j = JSON.parse(fs.readFileSync(json, "utf8"));
  assert.ok(j.success && j.numPassedTests === j.numTotalTests && j.numPassedTestSuites === files.length);
  const rows = j.testResults.map(r => {
    const file = path.relative(root, r.name);
    assert.equal(r.status, "passed", file);
    const tests = r.assertionResults.map(t => {
      assert.equal(t.status, "passed");
      assert.equal(t.invocations, 1);
      assert.ok(Number.isInteger(t.numPassingAsserts));
      return [t.fullName, t.status, t.numPassingAsserts];
    }).sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y)));
    if (outcomes.has(file)) assert.deepEqual(tests, outcomes.get(file), file);
    else outcomes.set(file, tests);
    const before = Math.min(...r.assertionResults.map(t => t.startAt)) - r.startTime;
    assert.ok(Number.isFinite(before) && before >= 0);
    return { file, cases: tests.length, before, duration: r.endTime - r.startTime };
  });
  assert.deepEqual(rows.map(r => r.file).sort(), [...files].sort());
  const selected = rows.filter(r => pilot.includes(r.file));
  const sum = k => selected.reduce((v, r) => v + r[k], 0);
  assert.ok(sum("cases") > 0);
  const result = { key, kind, arm, wall, pilotMs: sum("duration"), beforeMs: sum("before"),
    passed: j.numPassedTests, rows };
  results.push(result);
  save("runs", results);
  save("outcomes", Object.fromEntries(outcomes));
  console.log("PILOT", key, wall, result.pilotMs, result.beforeMs, result.passed);
  if (coverage) {
    const seen = fs.readdirSync(observations).map(f => JSON.parse(fs.readFileSync(path.join(observations, f), "utf8")));
    assert.deepEqual(seen.map(o => o.file).sort(), [...files].sort());
    save("packs-" + arm, seen);
    const bySuite = fs.readdirSync(ranges).map(f => JSON.parse(fs.readFileSync(path.join(ranges, f), "utf8")));
    save("ranges-" + arm, bySuite);
    assert.deepEqual(bySuite.map(o => o.file).sort(), [...files].sort());
    return path.join(coverageDir, "coverage-final.json");
  }
}
const read = name => JSON.parse(fs.readFileSync(path.join(report,name+".json"),"utf8"));
const index = arm => new Map(read("ranges-"+arm).map(s=>[s.file,s.ranges]));
const failures = new Set();
for (const order of ["AB","BA"]) {
  for (const arm of order) run("coverage"+order,arm,0,"coverage",true,true);
  const a=index("A"), b=index("B");
  const setup=a.get(blank);
  assert.ok(Object.keys(setup).length>100);
  const pack = arm=>read("packs-"+arm);
  const stats=[];
  for(const f of [...pilot,...controls,...contracts]) {
    const old=a.get(f), next=b.get(f), isPilot=pilot.includes(f);
    const lost=[], changed=[];
    let compared=0;
    for(const [mod,hits] of Object.entries(old)) for(const [span,n] of Object.entries(hits)) {
      const baseline=isPilot ? (setup[mod]?.[span]??0) : 0;
      if(n<=baseline) continue;
      compared++;
      const count=next[mod]?.[span]??0;
      if(!count) lost.push([mod,span,n,baseline]);
      else if(count!==n-baseline) changed.push([mod,span,n,baseline,count]);
    }
    const modules=Object.keys(next);
    const missing=Object.keys(old).filter(k=>!modules.includes(k)&&(!isPilot||!setup[k]));
    const added=modules.filter(k=>!old[k]);
    if(!isPilot) {
      assert.deepEqual(pack("A").find(s=>s.file===f),pack("B").find(s=>s.file===f));
      assert.ok(compared>0);
    }
    if(lost.length||missing.length||added.length) failures.add(f);
    console.log("AUDIT",order,f,compared,lost.length,changed.length,missing.length,added.length,modules.length);
    stats.push({f,compared,lost,changed,missing,added,modules});
  }
  save("audit-"+order,stats);
}
assert.deepEqual([...failures],[]);
for (combined of [false,true]) {
  for (const [i,arm] of [...(combined?"BAAB":"ABBA")].entries()) {
    const mode=combined?"combined":"mixed";
    run(mode,arm,i,mode+i,true);
    run(mode+"Warm",arm,i,mode+i,true);
  }
}
git("diff","--exit-code","--",...pilot,...extra);
