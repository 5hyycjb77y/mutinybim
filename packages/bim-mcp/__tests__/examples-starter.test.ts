/** @jest-environment node */
// Run the starter-model matrix independently so CI can schedule it alongside
// the detailed example checks. The runner still starts a fresh process per script.
import { resolve } from "node:path";
import { KIT_EXAMPLES, KIT_EXAMPLE_SOURCES } from "@permitzip/bim-script";
import { runExample } from "../src/examples";
import { withSuiteRunner } from "../testing/local-runner";

const repoRoot = resolve(__dirname, "../../..");
const runner = withSuiteRunner(repoRoot);

describe("examples: every showcase script runs through the core tools", () => {
  // A new model starts with "Level 1" (starterModel, as the tool server and the hosted app make it).
  // Each example makes a "Level 1" at the same height: it uses the one there rather than making a second,
  // which the kernel refuses ("There is already a level named Level 1").
  it.each(KIT_EXAMPLES.map((x) => x.name))("%s also runs on a new model, using the Level 1 it starts with", async (name) => {
    const { model: m, savedPartIds } = await runExample(KIT_EXAMPLE_SOURCES[name] ?? "", { repoRoot, runner, modelId: name, start: "starter" });
    if (name === "equipment-assembly") {
      expect(savedPartIds).toEqual(["example.supply-cabinet"]);
      expect(Object.values(m.elements).filter(e => e.kind === "part_type")).toHaveLength(0);
    }
    const named = Object.values(m.elements).filter(l => l.kind === "level" && l.name === "Level 1");
    expect(named.map((l) => l.id)).toEqual(["level-1"]);
  }, 120_000);
});
