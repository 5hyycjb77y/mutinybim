/**
 * @jest-environment node
 *
 * Part 1 of the "also runs on a new model" check (see fixtures/examples-starter.ts),
 * and the check that the parts cover every example exactly once.
 */
import { readdirSync } from "node:fs";
import { KIT_EXAMPLES } from "@permitzip/bim-script";
import { describeStarterRuns, STARTER_PARTS, starterExamples } from "./fixtures/examples-starter";

describeStarterRuns(1);

describe("examples: the starter-model check is split without gaps", () => {
  it("every example is in exactly one part, and each part has one test file", () => {
    const parts = Array.from({ length: STARTER_PARTS }, (_, i) => starterExamples(i + 1));
    expect(parts.flat().sort()).toEqual(KIT_EXAMPLES.map((x) => x.name).sort());
    for (const part of parts) expect(part.length).toBeGreaterThan(0);
    const files = readdirSync(__dirname).filter((f) => /^examples-run-starter-part-\d+\.test\.ts$/.test(f)).sort();
    expect(files).toEqual(Array.from({ length: STARTER_PARTS }, (_, i) => `examples-run-starter-part-${i + 1}.test.ts`));
  });
});
