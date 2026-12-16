// Diagnostic only, never included in stock or confirmation figures.
const path = require('node:path');
const Base = require(path.resolve('node_modules/@jest/test-sequencer')).default;
const { fixed_indices, paths } = require('./stock.json');
module.exports = class FixedOrder extends Base {
  sort(tests) {
    const byName = new Map(tests.map(t => [path.relative(process.cwd(), t.path), t]));
    if (tests.length !== paths.length || paths.some(p => !byName.has(p))) {
      throw new Error('Unexpected diagnostic selection');
    }
    return fixed_indices.map(i => byName.get(paths[i]));
  }
};
