/** @jest-environment node */
// @mutinybim-bare-kernel
import path from "node:path";
import config from "../../../jest.config.cjs";
import Sequencer from "../sequencer.cjs";
const JestSequencer = require("@jest/test-sequencer").default;
const rootDir = path.resolve(__dirname, "../../..");

const scale = "packages/bim-kernel/__tests__/scale-equivalence.test.ts";
const examples = "packages/bim-mcp/__tests__/examples-run.test.ts";
const assistant = "apps/mutinybim-web/__tests__/assistant-scripts.test.ts";
const heavy = [scale, examples, assistant];
// These three sort ahead of the heavy suites in Jest's default hash partition.
const others = ["other-0.test.ts", "other-2.test.ts", "other-6.test.ts"];

function partition(SequencerClass, paths, shardCount) {
  const tests = paths.map(file => ({ path: path.join(rootDir, file), context: { config: { rootDir } } }));
  const sequencer = new SequencerClass();
  return Array.from({ length: shardCount }, (_, i) =>
    sequencer.shard(tests, { shardIndex: i + 1, shardCount })
      .map(test => path.relative(rootDir, test.path).split(path.sep).join("/")),
  );
}

it("moves scale-equivalence and examples when the three collide on shard 2, retaining every file exactly once", () => {
  const paths = [...heavy, ...others];
  const [first, second] = partition(JestSequencer, paths, 2);
  expect(second).toEqual(expect.arrayContaining(heavy));
  const shards = partition(Sequencer, paths, 2);
  expect(shards.flat().sort()).toEqual([...paths].sort());
  expect(shards).toEqual([[...first, scale, examples], second.filter(file => file !== scale && file !== examples)]);
  expect(config.testSequencer).toBe("<rootDir>/tools/jest/sequencer.cjs");
  expect(Sequencer.prototype.sort).toBe(JestSequencer.prototype.sort);
});

it.each([
  ["already split", heavy, 2],
  ["all on shard 1", [...heavy, "other-1.test.ts", "other-13.test.ts"], 2],
  ["examples filtered out", [...others, scale, assistant], 2],
  ["assistant filtered out", [...others, scale, examples], 2],
  ["scale filtered out", [...others, examples, assistant], 2],
  ["one shard", [...heavy, ...others], 1],
  ["three shards", [...heavy, ...others], 3],
  ["empty selection", [], 2],
])("keeps the default partition with %s", (_case, paths, count) => {
  expect(partition(Sequencer, paths, count)).toEqual(partition(JestSequencer, paths, count));
});

const movesSlow = [
  ["packages/bim-moves/__tests__/diaphragm.test.ts", 1478],
  ["packages/bim-moves/__tests__/pave-chain.test.ts", 1135],
  ["packages/bim-moves/__tests__/move-vehicle-front-trailer.test.ts", 552],
  ["packages/bim-moves/__tests__/move-vehicle-dolly.test.ts", 438],
  ["packages/bim-moves/__tests__/path-deviation.test.ts", 358],
  ["packages/bim-moves/__tests__/move-handoff-suitcase.test.ts", 265],
  ["packages/bim-moves/__tests__/chain-fleet-witness.test.ts", 256],
  ["packages/bim-moves/__tests__/chain-efficiency.test.ts", 230],
  ["packages/bim-moves/__tests__/move-vehicle-tiller-double.test.ts", 226],
];
const movesLight = Array.from({ length: 12 }, (_, i) => `packages/bim-moves/__tests__/light-${i}.test.ts`);
const seconds = Object.fromEntries(movesSlow);

it("deals the slow Moves suites onto the lighter shard, keeping every file exactly once", () => {
  const paths = [...movesSlow.map(([file]) => file), ...movesLight];
  const shards = partition(Sequencer, paths, 2);
  expect(shards.flat().sort()).toEqual([...paths].sort());
  const load = shards.map(files => files.reduce((sum, file) => sum + (seconds[file] ?? 0), 0));
  // 1478 + 438 + 265 + 230 against 1135 + 552 + 358 + 256 + 226.
  expect(load).toEqual([2411, 2527]);
  expect(shards[0]).toContain("packages/bim-moves/__tests__/diaphragm.test.ts");
  expect(shards[1]).toContain("packages/bim-moves/__tests__/pave-chain.test.ts");
  // The light suites keep Jest's own partition.
  const jest = partition(JestSequencer, paths, 2);
  for (const i of [0, 1]) expect(shards[i].filter(file => file.includes("/light-"))).toEqual(jest[i].filter(file => file.includes("/light-")));
});

it.each([
  ["one slow Moves suite", [movesSlow[0][0], ...movesLight], 2],
  ["three Moves shards", [...movesSlow.map(([file]) => file), ...movesLight], 3],
])("leaves the Moves split alone with %s", (_case, paths, count) => {
  expect(partition(Sequencer, paths, count)).toEqual(partition(JestSequencer, paths, count));
});

