// SPDX-License-Identifier: Apache-2.0
// From the repository root, run with Node 22 after npm ci. All geometry is invented.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { gzipSync } from "node:zlib";

const source = resolve("benchmarks/station-9");
const cli = resolve("node_modules/tsx/dist/cli.mjs");
const temp = mkdtempSync(join(tmpdir(), "collinear-review-"));
const point = (x, y) => ({ x, y });

try {
  copyFileSync(join(source, "run.mts"), join(temp, "run.mts"));
  symlinkSync(resolve("node_modules"), join(temp, "node_modules"), "dir");
  const answers = JSON.parse(readFileSync(join(source, "answers.json"), "utf8"));
  const elements = {};
  function add(id, kind, properties) {
    elements[id] = { id, kind, version: 1, authoredRev: {}, ...properties };
  }

  const levelId = "fixture-level";
  add(levelId, "level", { name: "Fixture", elevationMm: 0 });
  const joins = Array.from({ length: 6 }, (_, i) => point(3000 * i, 0));
  const corners = [joins[0], joins[5], point(15000, 6000), point(0, 6000)];
  const outline = [...joins, ...corners.slice(2)];
  const doors = [];
  for (let i = 0; i < outline.length; i++) {
    const start = outline[i];
    const end = outline[(i + 1) % outline.length];
    const hostId = `fixture-wall-${i}`;
    add(hostId, "wall", {
      start, end, height: 3000, thickness: 200, wallType: "Exterior",
      partition: { level: "Fixture", zone: "Fixture", discipline: "architecture" },
      placement: { kind: "line", levelId, start, end, startOffsetMm: 0, endOffsetMm: 0,
                   lateral: "center", vertical: "bottom" },
    });
    if (i < 5) {
      const mark = `fixture-door-${i}`;
      doors.push({ mark, widthMm: 1000, heightMm: 2000 });
      add(mark, "opening", { mark, openingType: "door", hostId, width: 1000, height: 2000,
                             offset: 1500, position: point(start.x + 1500, 0) });
    }
  }
  add("room", "space", { number: "fixture", name: "Fixture", levelId, origin: { kind: "drawn" },
                         ceilingHeightMm: 3000, bounds: { kind: "outline", outline: corners } });
  answers.answers["bay.space"].value = { number: "fixture", name: "Fixture" };
  answers.answers["bay.doors"].value = doors;
  const model = { modelId: "collinear-review", revision: 0, connections: [], settings: {}, elements };
  // Only the two predicates under review are selected. The recorded expectations are preserved.
  const ids = ["bay.doors-in-envelope", "bay.net-wall-area"];
  answers.checks = answers.checks.filter(c => ids.includes(c.id));
  for (const [label, vertices, outcome, exit] of [
    ["four corners", corners, "XFAIL", 0], ["explicit joins", outline, "XPASS", 2],
  ]) {
    elements.room.bounds.outline = vertices;
    const gz = gzipSync(JSON.stringify(model));
    writeFileSync(join(temp, "fixture.gz"), gz);
    answers.export.file = "fixture.gz";
    answers.export.sha256 = createHash("sha256").update(gz).digest("hex");
    answers.export.elements = Object.keys(elements).length;
    answers.export.kinds = { level: 1, wall: 8, opening: 5, space: 1 };
    writeFileSync(join(temp, "answers.json"), JSON.stringify(answers));
    const result = spawnSync(process.execPath, [cli, join(temp, "run.mts"), "--json", join(temp, "result.json")],
                             { encoding: "utf8" });
    assert.equal(result.status, exit, result.stderr);
    const { results } = JSON.parse(readFileSync(join(temp, "result.json"), "utf8"));
    assert.deepEqual(results.map(r => r.id), ids);
    assert.deepEqual(results.map(r => r.outcome), [outcome, outcome]);
    console.log(label, "exit", result.status, ...results.map(r => r.id + "=" + r.outcome));
    console.log(results[0].detail.split(" (")[0], results[1].detail.split(" |")[0]);
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
