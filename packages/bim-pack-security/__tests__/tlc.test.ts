/**
 * @jest-environment node
 * @mutinybim-bare-kernel
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { abstractCounter, abstractAllocation, abstractRestoration, emitSafetyTla, exploreStates } from "@permitzip/bim-pack-security";

const jar = process.env.TLA_JAR;
const check = jar ? test : test.skip;

check.each(["counter", "egress", "allocation"] as const)("TLC exhausts the independent %s specification", fixture => {
  const { moduleName, cfg, tla } = emitSafetyTla(fixture);
  const dir = mkdtempSync(join(tmpdir(), "mutinybim-security-tlc-"));
  try {
    writeFileSync(join(dir, moduleName + ".cfg"), cfg);
    writeFileSync(join(dir, moduleName + ".tla"), tla);
    const run = spawnSync("java", ["-XX:+UseParallelGC", "-cp", resolve(jar!), "tlc2.TLC", "-workers", "1",
      "-config", moduleName + ".cfg", moduleName + ".tla"], { cwd: dir, encoding: "utf8", timeout: 30_000 });
    if (run.error) throw run.error;
    expect(run.status).toBe(0);
    const result = fixture === "counter" ? exploreStates(abstractCounter) : fixture === "allocation" ? exploreStates(abstractAllocation) : exploreStates(abstractRestoration);
    expect(result.complete).toBe(true);
    expect(result.properties.every(property => property.status === "pass")).toBe(true);
    // These fixtures have a single initial state and one Next disjunct for each event.
    expect(run.stdout).toContain((result.labelledEdges + 1) + " states generated, " + result.states + " distinct states found, 0 states left on queue.");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
