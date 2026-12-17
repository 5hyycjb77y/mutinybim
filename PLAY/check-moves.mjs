// SPDX-License-Identifier: Apache-2.0
// node --import tsx PLAY/check-moves.mjs [output-directory]
// Run each synthetic fixture once, sequentially. No services or large sweeps.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TIER_MACHINES, tierFixture } from "../packages/bim-moves/src/geometry/tier-pave-templates.ts";
import { paveTier } from "../packages/bim-moves/src/geometry/tier-pave.ts";
import { checkTierWitness } from "../packages/bim-moves/src/geometry/tier-pave-witness.ts";
import { paveNdFixture } from "../packages/bim-moves/src/geometry/pave-nd-templates.ts";
import { paveNd } from "../packages/bim-moves/src/geometry/pave-nd.ts";
import { checkPaveNdWitness } from "../packages/bim-moves/src/geometry/pave-nd-witness.ts";
import { checkSpatialLoop, spatialLoopFixture } from "../packages/bim-moves/src/geometry/spatial-loop.ts";
import { checkSpatialLoopWitness } from "../packages/bim-moves/src/geometry/spatial-loop-witness.ts";
import { machines, run } from "./moves-model.js";

const dir = process.argv[2];
if (dir) mkdirSync(dir, { recursive: true });
const rows = [];
function measure(id, dof, solve, check) {
  const start = performance.now();
  const result = solve();
  const end = performance.now();
  const json = JSON.stringify(result.witness);
  const w = JSON.parse(json);
  const read = performance.now();
  const checked = check(w);
  const stop = performance.now();
  assert.equal(result.verdict, "clear", id);
  assert.equal(checked.verdict ?? checked.summary?.verdict, result.verdict, id);
  assert.ok(checked.ok || checked.status === "ok", id);
  const statuses = result.rows ?? [result.row];
  assert.ok(statuses.every(r => r.status === "met"), id);
  const cells = result.leaves ?? result.stats?.leaves ?? checked.cells;
  rows.push({ id, dof, kind: w.kind, cells, verdict: result.verdict, rows: statuses.map(r => r.status).join("/"),
    reader: "accepted", solveMs: +(end - start).toFixed(3), readMs: +(stop - read).toFixed(3), digest: w.digest });
  if (dir) writeFileSync(join(dir, id + ".json"), json);
}
for (const id of TIER_MACHINES) {
  const f = tierFixture(id);
  measure(id, f.drivers.length, () => paveTier(f), w => checkTierWitness(w, f));
}
for (const id of ["M087", "M128", "M147", "M186", "M247", "M280", "M281", "M360"]) {
  const f = paveNdFixture(id), request = f.joints.map(j => j.range);
  measure(id, request.length, () => paveNd(f, request), w => checkPaveNdWitness(w, { receiving: f, request }));
}
for (const [id, kind] of Object.entries({ M184: "origami", M249: "delta", M250: "stewart", M333: "sarrus", M347: "rzeppa" })) {
  const f = spatialLoopFixture(kind);
  measure(id, f.drivers.length, () => checkSpatialLoop(f), checkSpatialLoopWitness);
}
assert.equal(new Set(rows.map(r => r.id)).size, 36);
const listing = [Object.keys(rows[0]).join(","), ...rows.sort((a, b) => a.id.localeCompare(b.id)).map(r => Object.values(r).join(","))].join("\n") + "\n";
if (dir) writeFileSync(join(dir, "timings.csv"), listing);
process.stdout.write(listing);
for (const [i, machine] of machines.entries()) {
  for (const [n, preset] of machine.presets.entries()) {
    const r = run(i, preset);
    assert.ok(r.ok);
    assert.equal(r.status, ["met", "short", "not proven", "not proven"][n]);
    assert.equal(r.verdict, ["clear", "blocked", "not proven", "not proven"][n]);
    if (dir) writeFileSync(join(dir, "toy-" + (80 + i) + "-" + n + ".json"), r.json);
  }
}
