// node --test tools/jest/ci-sequencer.test.cjs
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const Default = require("@jest/test-sequencer").default;
const Candidate = require("./ci-sequencer.cjs");
const rootDir = path.resolve(__dirname, "../..");
const entry = name => ({ path: path.join(rootDir, name), context: { config: { rootDir } } });
const kernel = entry("packages/bim-kernel/__tests__/scale-equivalence.test.ts");
const examples = entry("packages/bim-mcp/__tests__/examples-run.test.ts");
const assistant = entry("apps/mutinybim-web/__tests__/assistant-scripts.test.ts");
const other = Array.from({length: 600}, (_, i) => entry("other/" + i + ".test.ts"));
function partition(Impl, tests, n) {
  return Array.from({length: n}, (_, i) => new Impl().shard(tests, {shardCount: n, shardIndex: i + 1}));
}
test("splits a collision without dropping, duplicating, or moving unrelated tests", () => {
  const all = [kernel, examples, assistant, ...other];
  const before = partition(Default, all, 2);
  assert.ok(before.some(batch => [kernel, examples, assistant].every(t => batch.includes(t))));
  const after = partition(Candidate, all, 2);
  assert.equal(after.flat().length, all.length);
  assert.deepEqual(new Set(after.flat()), new Set(all));
  assert.ok(after.some(batch => batch.includes(kernel) && !batch.includes(assistant) && !batch.includes(examples)));
  assert.deepEqual(after.map(batch => batch.filter(t => t !== kernel)), before.map(batch => batch.filter(t => t !== kernel)));
  assert.deepEqual(partition(Candidate, [...all].reverse(), 2), after);
});
test("keeps default partitions for focused, already split, ambiguous and other matrix sizes", () => {
  for (const [files, n] of [[[kernel, examples, ...other], 2], [[kernel, examples, assistant], 2],
    [[kernel, examples, assistant, {...kernel}, ...other], 2], [[kernel, examples, assistant, ...other], 3]]) {
    assert.deepEqual(partition(Candidate, files, n), partition(Default, files, n));
  }
});
