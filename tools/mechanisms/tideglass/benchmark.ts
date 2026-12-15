// SPDX-License-Identifier: Apache-2.0
// node --import tsx tools/mechanisms/tideglass/benchmark.ts [--receipts]
import { problem, run, sample, stations } from "./engine";
import { strict as assert } from "node:assert";

const records = new Map<string, ReturnType<typeof run>["witness"]>();
const lines = ["# Tideglass replay timings", "",
  "One run per preset. Time covers fixture generation, solve, JSON replay and verified range inspection. Playback samples are outside the timer.",
  "", "| Study | Verdict | Reader | Verified cells / total | Proof bytes | ms | Stop |", "| --- | --- | --- | ---: | ---: | ---: | --- |"];
for (const [i, station] of stations.entries()) {
  for (const [preset, expected] of ["clear", "blocked", "not_proven"].entries()) {
    const start = performance.now();
    const { witness, reader } = run(problem(i, preset));
    const ms = performance.now() - start;
    const { verdict, leaves, prefix, stop, failure } = witness.summary;
    assert.equal(reader, "ok");
    assert.equal(verdict, expected);
    assert.equal(!!failure, verdict === "blocked");
    assert.equal(!!stop, verdict !== "clear");
    assert.equal(sample(witness, 1).known, verdict === "clear");
    assert.ok(ms < 2000, station.title + " exceeded 2 seconds");
    records.set(String(110 + i) + "-" + verdict, witness);
    const bytes = Buffer.byteLength(JSON.stringify(witness));
    lines.push(`| № ${110 + i} · ${station.title} | ${verdict} | ${reader} | ${prefix} / ${leaves} | ${bytes} | ${ms.toFixed(2)} | ${stop ?? "—"} |`);
  }
}
console.log(process.argv.includes("--receipts") ? JSON.stringify(Object.fromEntries(records)) : lines.join("\n"));
