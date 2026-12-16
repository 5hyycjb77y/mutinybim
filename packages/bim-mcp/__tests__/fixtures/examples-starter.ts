/**
 * The "also runs on a new model" check for every showcase example, split
 * across a few test files so Jest can spread them over workers and shards.
 * One file ran all of them after the per-example checks in examples-run
 * and was the longest suite in CI (#1202).
 *
 * An example's part comes from a hash of its name, so adding an example
 * never moves the others. examples-run-starter-part-1.test.ts checks that the parts
 * cover the catalogue exactly once.
 *
 * Jest's --shard sorts files by the SHA-1 of their path and gives shard 1
 * the lower half. examples-run, scale-equivalence and assistant-scripts
 * all hash high (shard 2 of 2); these three file names hash below 0x08, so
 * they land on shard 1 and carry this load to the other job.
 */
import { resolve } from "node:path";
import type { BimElement } from "@permitzip/bim-kernel";
import { KIT_EXAMPLES, KIT_EXAMPLE_SOURCES } from "@permitzip/bim-script";
import { runExample } from "../../src/examples";

export const STARTER_PARTS = 3;

const REPO_ROOT = resolve(__dirname, "../../../..");

/** FNV-1a over the name's UTF-16 code units: stable across Node versions and machines. */
export function starterPart(name: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h % STARTER_PARTS) + 1;
}

export function starterExamples(part: number): string[] {
  return KIT_EXAMPLES.map((x) => x.name).filter((name) => starterPart(name) === part);
}

const levelNames = (elements: Readonly<Record<string, BimElement>>): { id: string; name: unknown }[] =>
  Object.values(elements)
    .filter((e) => e.kind === "level")
    .map((e) => ({ id: e.id, name: (e as unknown as Record<string, unknown>).name }));

// A new model starts with "Level 1" (starterModel, as the tool server and the hosted app make it).
// Each example makes a "Level 1" at the same height: it uses the one there rather than making a second,
// which the kernel refuses ("There is already a level named Level 1").
export function describeStarterRuns(part: number): void {
  describe("examples: every showcase script runs through the core tools", () => {
    it.each(starterExamples(part))("%s also runs on a new model, using the Level 1 it starts with", async (name) => {
      const { model: m } = await runExample(KIT_EXAMPLE_SOURCES[name] ?? "", { repoRoot: REPO_ROOT, modelId: name, start: "starter" });
      const named = levelNames(m.elements).filter((l) => l.name === "Level 1");
      expect(named.map((l) => l.id)).toEqual(["level-1"]);
    }, 120_000);
  });
}
