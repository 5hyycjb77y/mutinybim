// SPDX-License-Identifier: Apache-2.0
// A = proposed Jest globals. B = same config, plus local Infinity in four modules.
const assert = require("node:assert/strict");
const { execFileSync: run } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const git = (...args) => run("git", args, { encoding: "utf8" }).trim();
assert.equal(process.env.GITHUB_REPOSITORY, "5hyycjb77y/mutinybim");
assert.equal(process.env.GITHUB_REF, "refs/heads/codex/1055-moves-bindings-check");
assert.equal(git("rev-parse", "HEAD^^"), "317ade4d6d6a5e40cb8a109030db7743cd0bb404");
assert.deepEqual(require("../../jest.config.cjs").sandboxInjectedGlobals, ["Math", "Number"]);
const file = process.argv[2];
assert.ok(["pave-chain", "move-vehicle-front-trailer", "diaphragm", "move-vehicle-dolly"].includes(file));
const dir = path.join(process.env.RUNNER_TEMP, "binding-results");
fs.mkdirSync(dir);
// Jest injects Math and Number as wrapper parameters. Do not redeclare them.
const original = require("./patch.json");
const binding = "const { Math, Number, Infinity } = globalThis;";
assert.equal(original.split(binding).length - 1, 4);
const patch = original.replaceAll(binding, "const { Infinity } = globalThis;");
const modules = ["diaphragm-witness", "path-witness", "pave-chain-witness", "pave-chain"]
  .map(name => "packages/bim-moves/src/geometry/" + name + ".ts").sort();
const rows = [];
let reference;
for (const [i, arm] of [..."ABBA"].entries()) {
  if (i === 1 || i === 3) run("git", i === 1 ? ["apply", "-"] : ["apply", "-R", "-"], { input: patch });
  assert.deepEqual(git("diff", "--name-only", "HEAD").split("\n").filter(Boolean).sort(), arm === "A" ? [] : modules);
  const report = path.join(dir, i + "-" + arm + ".json");
  const start = performance.now();
  run(process.execPath, ["node_modules/jest/bin/jest.js", "--ci", "--runInBand",
    "--cacheDirectory=" + path.join(process.env.RUNNER_TEMP, "cache-" + i),
    "--json", "--outputFile=" + report, "--runTestsByPath",
    "packages/bim-moves/__tests__/" + file + ".test.ts"], { stdio: "inherit" });
  const ms = Math.round(performance.now() - start);
  const results = JSON.parse(fs.readFileSync(report));
  assert.ok(results.success && results.numPassedTestSuites === 1 && results.numTotalTests > 0);
  assert.equal(results.numPassedTests, results.numTotalTests);
  const tests = results.testResults[0].assertionResults.map(t => [t.fullName, t.status, t.numPassingAsserts]);
  if (reference) assert.deepEqual(tests, reference);
  else reference = tests;
  const row = { file, i, arm, ms, cases: tests.length, assertions: tests.reduce((n, t) => n + t[2], 0) };
  rows.push(row);
  console.log("BINDINGS", JSON.stringify(row));
  fs.writeFileSync(path.join(dir, "summary.json"), JSON.stringify({ rows, reference }, null, 2));
}
