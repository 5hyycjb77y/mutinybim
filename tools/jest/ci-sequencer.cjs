const path = require("node:path");
const Sequencer = require("@jest/test-sequencer").default;

// In the two-job matrix the three longest suites repeatedly hash to the same
// shard. Split off the kernel workload only while that collision persists.
// Keep Jest's ordering, timing cache and assignment of every other test.
const heavy = new Set([
  "packages/bim-kernel/__tests__/scale-equivalence.test.ts",
  "packages/bim-mcp/__tests__/examples-run.test.ts",
  "apps/mutinybim-web/__tests__/assistant-scripts.test.ts",
]);

module.exports = class CiSequencer extends Sequencer {
  shard(tests, options) {
    const selected = super.shard(tests, options);
    if (options.shardCount !== 2) return selected;
    const named = new Map();
    for (const test of tests) {
      const name = path.relative(test.context.config.rootDir, test.path).split(path.sep).join("/");
      if (!heavy.has(name)) continue;
      if (named.has(name)) return selected; // multi-project ambiguity
      named.set(name, test);
    }
    if (named.size !== heavy.size) return selected;
    const kernel = named.get("packages/bim-kernel/__tests__/scale-equivalence.test.ts");
    const here = new Set(selected);
    const count = [...named.values()].filter(test => here.has(test)).length;
    if (count === heavy.size) return selected.filter(test => test !== kernel);
    if (count === 0) return [...selected, kernel];
    return selected;
  }
};
