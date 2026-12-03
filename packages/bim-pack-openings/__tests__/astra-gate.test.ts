/** @jest-environment node */
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { runPackLint } from "@permitzip/bim-pack";
import { RULE_IDS } from "../src";
import { buildGateModel, GATE_DOORS, wallOf } from "./fixtures/made-up-openings";
import { apply, openingsSet, setValues } from "./helpers/model";

it.failing("RED on ec7950a4: the matrix must count four independently demonstrated single-field edits", () => {
  const set = openingsSet();
  const fixed = apply(set, buildGateModel(set), GATE_DOORS.flatMap((d) => d.fix ?? []));
  const findings = (m: typeof fixed) => runPackLint(m, set).filter((f) => f.rule.startsWith("openings."));
  expect(findings(fixed)).toEqual([]);
  const witnessed: string[] = [];
  for (const id of ["D-C5", "D-C6"]) {
    const wall = wallOf(id);
    for (const [rule, ids, edit] of [
      [RULE_IDS.closingLatching, [id], setValues([id], { "arch.fire_rating": "45 min" })],
      [RULE_IDS.ratingNotChecked, [id, wall], setValues([wall], { "arch.fire_rating": "test text" })],
    ] as const) {
      expect(findings(apply(set, fixed, [edit])).map((f) => [f.rule, f.elementIds])).toEqual([[rule, ids]]);
      witnessed.push(`${id} × ${rule}`);
    }
  }

  // The existing gate exposes its per-cell verdicts in its verbose Jest output.
  const result = spawnSync(process.execPath, [
    require.resolve("jest/bin/jest"), "--ci", "--runInBand", "--verbose", "--silent=false",
    "--runTestsByPath", join(__dirname, "gate.test.ts"), "--testNamePattern", "the wider matrix",
  ], { cwd: join(__dirname, "../../.."), encoding: "utf8", env: { ...process.env, FORCE_COLOR: "0" } });
  if (result.error) throw result.error;
  const output = result.stdout + result.stderr;
  if (result.status !== 0) throw new Error(output);
  const passed = new Set(output.split("\n").map((line) => line.trim()).filter((line) => line.endsWith(": ok")));
  expect(witnessed.filter((cell) => !passed.has(`${cell}: ok`))).toEqual([]);
});
