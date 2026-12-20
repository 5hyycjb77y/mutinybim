// SPDX-License-Identifier: Apache-2.0
// Fork-only experiment. Restore all marked files after each baseline invocation.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");
const assert = require("node:assert/strict");
const root = process.cwd();
const base="b140e7c2c6989f97e7b2e443710442fe6073c3d4";
const candidate="ae2c6365991550e94ca1376190bf925fd6995379";
const pilot=["packages/bim-editor/__tests__/host-entries-light.test.ts"];
const controls=["packages/bim-pack-electrical/__tests__/feeder-proposal-installed.test.ts"];
const contracts=["packages/bim-kernel/__tests__/c5k-pack-contract.test.ts","packages/bim-first-party/__tests__/c6k-first-party-install.test.ts"];
const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
assert.equal(process.env.GITHUB_REPOSITORY, "5hyycjb77y/mutinybim");
assert.equal(process.env.GITHUB_REF, "refs/heads/codex/1133-host-compare");
assert.equal(git("rev-parse", "HEAD").trim(), process.env.GITHUB_SHA);
assert.deepEqual(git("diff", "--name-only", base, candidate).trim().split("\n").sort(), [...pilot].sort());
for (const f of git("diff", "--name-only", candidate, "HEAD").trim().split("\n")) {
  assert.ok(f === ".github/workflows/ci.yml" || f.startsWith("tools/jest/setup-pilot/"), f);
}
const sources = pilot.map(file => {
  const original = git("show", base + ":" + file);
  const marked = fs.readFileSync(file, "utf8");
  const header = " * @jest-environment node\n";
  assert.ok(original.includes(header) && !original.includes("@mutinybim-bare-kernel"));
  assert.equal(marked, original.replace(header, " * @mutinybim-bare-kernel\n" + header));
  return { file, original, marked };
});
const tmp = path.join(process.env.RUNNER_TEMP, "setup-pilot");
const report = path.join(tmp, "report");
fs.mkdirSync(report, { recursive: true });
const save = (name, value) => fs.writeFileSync(path.join(report, name + ".json"), JSON.stringify(value, null, 2));
const results = [];
const outcomes = new Map();
function run(kind, arm, index, cache, withControls, coverage = false) {
  const key = [kind, arm, index].join("-");
  const files = withControls ? [...pilot, ...controls, ...(coverage ? contracts : [])] : pilot;
  const json = path.join(tmp, key + ".json");
  const observations = path.join(tmp, key + "-packs");
  const ranges = path.join(tmp, key + "-ranges");
  const coverageDir = path.join(tmp, key + "-coverage");
  const args = ["node_modules/jest/bin/jest.js", "--ci", "--runInBand", "--testSequencer="+path.join(__dirname,"order.cjs"),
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
    if (arm === "A") for (const s of sources) fs.writeFileSync(s.file, s.original);
    const start = performance.now();
    child = spawnSync(process.execPath, args, { stdio: "inherit", env: { ...process.env,
      HOST_LAST: String(Number(index>=2)), PILOT_BARE: JSON.stringify(arm === "B" ? pilot : []), PILOT_OBSERVATIONS: observations, PILOT_RANGES: ranges } });
    wall = Math.round(performance.now() - start);
  } finally {
    if (arm === "A") for (const s of sources) fs.writeFileSync(s.file, s.marked);
    console.log("::endgroup::");
  }
  if (child.error) throw child.error;
  assert.equal(child.status, 0, key);
  const j = JSON.parse(fs.readFileSync(json, "utf8"));
  assert.ok(j.success && j.numPassedTests === j.numTotalTests && j.numPassedTestSuites === files.length);
  if(withControls && !coverage) {
    const order = j.testResults.map(t=>path.relative(root,t.name));
    console.log("ORDER",key,order.join(","));
    assert.deepEqual(order,index>=2?[...controls,...pilot]:[...pilot,...controls]);
  }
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
    if(file===pilot[0] || file===controls[0]) assert.equal(tests.reduce((sum,t)=>sum+t[2],0),file===pilot[0]?8:38);
    const before = Math.min(...r.assertionResults.map(t => t.startAt)) - r.startTime;
    assert.ok(Number.isFinite(before) && before >= 0);
    return { file, cases: tests.length, before, duration: r.endTime - r.startTime };
  });
  assert.deepEqual(rows.map(r => r.file).sort(), [...files].sort());
  const selected = rows.filter(r => pilot.includes(r.file));
  const sum = k => selected.reduce((v, r) => v + r[k], 0);
  assert.equal(sum("cases"), 6);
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
// First run each selection with a new cache. Repeat mixed with its own
// warmed cache to measure the steady cost with ordinary pack consumers.
for (const [i, arm] of [..."ABBA"].entries()) {
  run("isolated", arm, i, "isolated-" + i, false);
  run("warmIsolated", arm, i, "isolated-" + i, false);
}
for (const [i, arm] of [..."BAAB"].entries()) {
  run("mixed", arm, i, "mixed-" + i, true);
  run("warm", arm, i, "mixed-" + i, true);
}
const summary = [];
for (const kind of ["isolated", "warmIsolated", "mixed", "warm"]) {
  const values = ["A","B"].map(arm => {
    const records = results.filter(r => r.kind === kind && r.arm === arm);
    assert.equal(records.length, 2);
    return ["wall","pilotMs","beforeMs"].map(k => (records[0][k] + records[1][k]) / 2);
  });
  summary.push({ kind, A: values[0], B: values[1] });
}
save("means", summary);
console.log("MEANS", JSON.stringify(summary));
const hits = file => {
  const set = new Set();
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const [absolute, rec] of Object.entries(data)) {
    const name = path.relative(root, absolute);
    if (!/^(packages|services|apps)\//.test(name) || name.includes("/node_modules/") || name.includes("/__tests__/")) continue;
    for (const [type, map] of [["s","statementMap"], ["f","fnMap"], ["b","branchMap"]]) {
      for (const [id, counts] of Object.entries(rec[type])) {
        const item = rec[map][id];
        for (const [i, n] of [counts].flat().entries()) {
          if (n <= 0) continue;
          const span = type === "s" ? item : type === "f" ? item.decl : item.locations[i];
          set.add(JSON.stringify([name, type, span.start, span.end, i]));
        }
      }
    }
  }
  assert.ok(set.size > 0);
  return set;
};
const a = hits(run("coverage", "A", 0, "cov-A", true, true));
const b = hits(run("coverage", "B", 1, "cov-B", true, true));
const lost = [...a].filter(x => !b.has(x)).map(x => JSON.parse(x));
const coverage = { baseline: a.size, candidate: b.size, lost: lost.length, added: [...b].filter(x => !a.has(x)).length };
save("coverage", { ...coverage, lostLocations: lost });
console.log("COVERAGE", JSON.stringify(coverage));
const rangesFor = arm => new Map(JSON.parse(fs.readFileSync(path.join(report, "ranges-" + arm + ".json"), "utf8"))
  .map(o => [o.file, o.ranges]));
const rawA = rangesFor("A");
const rawB = rangesFor("B");
for (const f of pilot) {
  assert.ok(rawA.get(f).length > 0, f);
  assert.equal(rawB.get(f).length, 0, f);
}
for (const f of [...controls, ...contracts]) {
  assert.ok(rawA.get(f).some(s => s.functions.some(fn => fn.name === "items")), f);
  assert.deepEqual(rawB.get(f), rawA.get(f), "PackSet per-suite V8 ranges or call counts changed: " + f);
}
git("diff", "--exit-code", "--", ...pilot);
assert.equal(lost.length,0);
assert.equal(coverage.added,0);
console.log("PASS host and electrical controls with matching assertion counts and PackSet calls");
