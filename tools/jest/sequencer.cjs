const path = require("node:path");
const JestSequencer = require("@jest/test-sequencer").default;

const scale = "packages/bim-kernel/__tests__/scale-equivalence.test.ts";
const examples = "packages/bim-mcp/__tests__/examples-run.test.ts";
const assistant = "apps/mutinybim-web/__tests__/assistant-scripts.test.ts";

// The slowest Moves suites, in seconds, from the opt-in Moves job on CI (17 Dec 2026).
// Jest's hash put the two longest on the same Moves shard, which then ran at the
// 45-minute limit while the other took 17 minutes.
const MOVES_SECONDS = {
  "packages/bim-moves/__tests__/diaphragm.test.ts": 1478,
  "packages/bim-moves/__tests__/pave-chain.test.ts": 1135,
  "packages/bim-moves/__tests__/move-vehicle-front-trailer.test.ts": 552,
  "packages/bim-moves/__tests__/move-vehicle-dolly.test.ts": 438,
  "packages/bim-moves/__tests__/path-deviation.test.ts": 358,
  "packages/bim-moves/__tests__/move-handoff-suitcase.test.ts": 265,
  "packages/bim-moves/__tests__/chain-fleet-witness.test.ts": 256,
  "packages/bim-moves/__tests__/chain-efficiency.test.ts": 230,
  "packages/bim-moves/__tests__/move-vehicle-tiller-double.test.ts": 226,
};

const relative = test => path.relative(test.context.config.rootDir, test.path).split(path.sep).join("/");

/**
 * Two shards: deal the slow Moves suites longest first onto the lighter shard.
 * Everything else keeps Jest's partition. Both runners get the same answer.
 */
function balanceMoves(tests, selected, first) {
  const slow = tests.filter(test => MOVES_SECONDS[relative(test)] !== undefined);
  if (slow.length < 2) return selected;
  const seconds = test => MOVES_SECONDS[relative(test)];
  slow.sort((a, b) => seconds(b) - seconds(a) || relative(a).localeCompare(relative(b)));
  const load = [0, 0];
  const onFirst = new Set();
  for (const test of slow) {
    const i = load[0] <= load[1] ? 0 : 1;
    load[i] += seconds(test);
    if (i === 0) onFirst.add(test);
  }
  const isSlow = new Set(slow);
  return [...selected.filter(test => !isSlow.has(test)), ...slow.filter(test => onFirst.has(test) === first)];
}

// These three long suites have repeatedly timed out together on shard 2 (#1202).
// Let Jest own hashing and sorting. Only separate them when that collision recurs.
module.exports = class TestSequencer extends JestSequencer {
  shard(tests, options) {
    const selected = this.coreShard(tests, options);
    return options.shardCount === 2 ? balanceMoves(tests, selected, options.shardIndex === 1) : selected;
  }

  coreShard(tests, options) {
    const selected = super.shard(tests, options);
    if (options.shardCount !== 2) return selected;

    // Both runners must make the same decision, including for filtered test runs.
    const first = options.shardIndex === 1;
    const onFirst = new Set(first ? selected : []);
    const second = first ? tests.filter(test => !onFirst.has(test)) : selected;
    const byPath = new Map(second.map(test => [
      path.relative(test.context.config.rootDir, test.path).split(path.sep).join("/"),
      test,
    ]));
    if (!byPath.has(scale) || !byPath.has(examples) || !byPath.has(assistant)) return selected;
    // The full example replay now takes longer than scale and assistant combined.
    // Keep it away from the assistant suite. The first runner has spare capacity.
    const move = [byPath.get(scale), byPath.get(examples)];
    return first ? [...selected, ...move] : selected.filter(test => !move.includes(test));
  }
};
