// SPDX-License-Identifier: Apache-2.0
// Fork-only experiment. Restore all marked files after each baseline invocation.
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");
const assert = require("node:assert/strict");
const root = process.cwd();
const base = "372bd5c6b5d024fad3342cc7bbcdd76e26d2ed32";
const candidate = "6fbf923324f5246932050862258cc792b40fc8e1";
const pilot = [
  "packages/bim-kernel/src/__tests__/import-layers.test.ts",
  "packages/bim-kernel/__tests__/a13-kernel-names-no-building-discipline.test.ts",
  "packages/bim-kernel/__tests__/q9-no-workflow-in-kernel.test.ts",
  "packages/bim-kernel/__tests__/g11-trade-terms-zero.test.ts",
  "packages/bim-kernel/__tests__/m12-trade-terms-drop.test.ts",
  "services/bim-authority/src/__tests__/s10-kept-state-wired.test.ts",
  "packages/bim-kernel/__tests__/k11-trade-terms-drop.test.ts",
  "packages/bim-kernel/__tests__/k10-trade-terms-drop.test.ts",
  "packages/bim-kernel/__tests__/l11-no-main-special-case.test.ts",
  "packages/bim-pack-electrical/__tests__/e12-trade-terms-drop.test.ts",
  "packages/bim-pack-electrical/__tests__/e13-trade-terms-drop.test.ts"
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
assert.equal(process.env.GITHUB_REF, "refs/heads/codex/jest-setup-pilot-1215");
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
  assert.equal(marked, original.replace(header, header + " * @mutinybim-bare-kernel\n"));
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
    if (arm === "A") for (const s of sources) fs.writeFileSync(s.file, s.original);
    const start = performance.now();
    child = spawnSync(process.execPath, args, { stdio: "inherit", env: { ...process.env,
      PILOT_BARE: JSON.stringify(arm === "B" ? pilot : []), PILOT_OBSERVATIONS: observations, PILOT_RANGES: ranges } });
    wall = Math.round(performance.now() - start);
  } finally {
    if (arm === "A") for (const s of sources) fs.writeFileSync(s.file, s.marked);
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
  assert.equal(sum("cases"), 59);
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
for (const [i, arm] of [..."ABBA"].entries()) run("isolated", arm, i, "isolated-" + i, false);
for (const [i, arm] of [..."BAAB"].entries()) {
  run("mixed", arm, i, "mixed-" + i, true);
  run("warm", arm, i, "mixed-" + i, true);
}
const summary = [];
for (const kind of ["isolated", "mixed", "warm"]) {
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
fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, [
  "## First-party setup pilot", "",
  "A is the original setup. B marks only 11 source checks. Each timed row averages two passes. Mixed adds two unmarked pack controls.",
  "", "| Selection | A wall ms | B wall ms | A pilot sum ms | B pilot sum ms | A before ms | B before ms |",
  "|---|---:|---:|---:|---:|---:|---:|",
  ...summary.map(({kind, A, B}) => "| " + [kind,A[0],B[0],A[1],B[1],A[2],B[2]].join(" | ") + " |"),
  "", "All 59 pilot cases matched by file, name, status and assertion count. Mixed controls also matched.",
  "V8 coverage adds the pack contract and first-party installation suites on both arms. All four controls retained the same PackSet ranges and execution counts.",
  "The untimed V8 comparison found " + coverage.lost + " lost source locations out of " + coverage.baseline + " hit in the baseline.",
  "", "Base " + base + " · Candidate " + candidate + " · Harness " + process.env.GITHUB_SHA,
  "Node " + process.version + " · Jest " + require("jest/package.json").version, "",
].join("\n"));
assert.equal(lost.length, 0, "Investigate lost source coverage before expanding the pilot.");
